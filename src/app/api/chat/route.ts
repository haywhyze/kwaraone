import { getIdentity, signInLink } from "@/lib/auth/server";
import { readsAsYoruba, YORUBA_FEEDBACK, YORUBA_PROMPT, type SpeechTicket } from "@/lib/yoruba";
import { issueSpeech } from "@/lib/voice-server";
import { MAX_PICKUP_WALK } from "@/lib/pickup";
import { pickupStops } from "@/lib/pickups.generated";
import { recordRouteFeedback } from "@/lib/fares";
import { fixLabelLines } from "@/lib/sample-label";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { buildSystemPrompt, todayInKwara } from "@/lib/agent/prompt";
import { TOOLS, runTool } from "@/lib/agent/tools";
import { getProviders, markUnavailable, shouldFallBack } from "@/lib/llm";
import { getMiniAppChat, isMiniAppTool, runMiniAppTool } from "@/lib/miniapp/chat";

export const dynamic = "force-dynamic";

// The reply streams as newline-delimited JSON events:
//   {"type":"text","text":"..."}   a chunk of reply text
//   {"type":"filed","code":"KW-…"}   a confirmed filing, for optional evidence uploads
//   {"type":"sample"}              the reply uses sample rows
//   {"type":"error","message":"..."}
//   {"type":"done"}
export type ChatEvent = { type: "speech"; ticket: SpeechTicket } | { type: "filed"; code: string } | { type: "text"; text: string; pickup?: boolean } | { type: "sample" } | { type: "error"; message: string } | { type: "done" };

const ChatRequest = z.object({
	language: z.literal("yo").optional(),
	messages: z
		.array(z.object({
			role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(2000),
			pickup: z.strictObject({
				stop: z.enum(pickupStops),
				metres: z.number().int().min(0).max(MAX_PICKUP_WALK),
			}).optional(),
		}))
		.min(1)
		.max(40),
	role: z.enum(["resident", "provider"]).optional(),
});

const MAX_TOOL_ROUNDS = 6;
const HISTORY_LIMIT = 20;

export async function POST(request: Request) {
	const parsed = ChatRequest.safeParse(await request.json().catch(() => null));
	if (!parsed.success) return Response.json({ error: "Invalid request" }, { status: 400 });

	// Earlier turns are replayed as text only (no thinking blocks), so the history is never edited mid-conversation.
	const history = parsed.data.messages.slice(-HISTORY_LIMIT);
	while (history.length && history[0]!.role !== "user") history.shift();
	if (history.at(-1)?.role !== "user") return Response.json({ error: "Last message must be from the user" }, { status: 400 });

	const providers = getProviders();
	if (providers.length === 0) {
		console.error("chat: no LLM provider configured (set ANTHROPIC_API_KEY, or LLM_BASE_URL + OPENROUTER_API_KEY)");
		return Response.json({ error: "The assistant isn't set up yet." }, { status: 503 });
	}

	const mini = await getMiniAppChat(parsed.data.role);
	if (!mini.ok) return Response.json({ error: mini.error }, { status: mini.status });

	const resident = mini.ctx.role === "resident";
	if (history.some(m => m.pickup && (!resident || m.role !== "user"))) {
		return Response.json({ error: "Invalid pickup" }, { status: 400 });
	}
	const messages: Anthropic.MessageParam[] = history.map(m => ({
		role: m.role, content: m.pickup ? `[Selected pickup: ${m.pickup.stop}]\n${m.content}` : m.content,
	}));
	let yoruba = resident && (parsed.data.language === "yo" || readsAsYoruba(history.at(-1)!.content));
	const system = [buildSystemPrompt(todayInKwara()), mini.prompt, yoruba && YORUBA_PROMPT].filter(Boolean).join("\n\n");
	const tools = [...TOOLS, ...mini.tools];
	const reportCtx = {
		residentSession: mini.ctx.residentSession,
		origin: new URL(request.url).origin,
		userText: history.filter((m) => m.role === "user").map((m) => m.content).join("\n"),
		lastUser: history.at(-1)?.content ?? "",
		lastAssistant: history.findLast((m) => m.role === "assistant")?.content ?? "",
		identity: await getIdentity(),
	};
	const miniCtx = { ...mini.ctx, lastAssistant: reportCtx.lastAssistant, identity: reportCtx.identity, signInUrl: signInLink(reportCtx.origin) };
	const encoder = new TextEncoder();

	const body = new ReadableStream<Uint8Array>({
		async start(controller) {
			let reply = "";
			let sample = false;
			const send = (event: ChatEvent) => {
				if (event.type === "text" && yoruba) reply += event.text;
				if (event.type === "sample") sample = true;
				controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
			};
			const ctx = { ...reportCtx, history, yoruba, onFiled: (code: string) => send({ type: "filed", code }) };
			// The fixed label lines lookup tools hand back (sample, source, date). Once a tool has
			// returned one, the rest of the reply is held back and cleaned before it is sent: any
			// label line the agent wrote itself (exact, reworded, its own "checked <date>") is taken
			// out and the exact lines are added once at the end. Lookup replies are short, so they
			// arrive in one piece rather than streamed.
			const sayLines = new Set<string>();
			let wroteText = false;
			let providerIndex = 0;

			// One model call. If it fails before any text streamed and the error is one where
			// another provider can help (out of credit, bad key, rate limit), move to the next provider.
			//
			// With hold = true, text is kept back and returned instead of streamed: the first round's
			// text is shown only if that round doesn't end in a tool call, so a reply never says the
			// same thing before and after a tool.
			async function callModel(hold: boolean): Promise<{ message: Anthropic.Message; held: string }> {
				for (;;) {
					const provider = providers[providerIndex]!;
					let startedThisRound = false;
					let held = "";
					try {
						const stream = provider.client.messages.stream(
							{
								model: provider.model,
								max_tokens: 8000,
								cache_control: { type: "ephemeral" },
								system,
								tools,
								output_config: { effort: "low" },
								messages,
							},
							{ signal: request.signal },
						);
						stream.on("text", (delta) => {
							if (hold) {
								held += delta;
								return;
							}
							if (!startedThisRound && wroteText) send({ type: "text", text: "\n\n" });
							startedThisRound = true;
							wroteText = true;
							send({ type: "text", text: delta });
						});
						return { message: await stream.finalMessage(), held };
					} catch (err) {
						const canFallBack = !startedThisRound && providerIndex < providers.length - 1 && shouldFallBack(err);
						if (!canFallBack) throw err;
						console.warn(`chat: ${provider.name} (${provider.model}) failed, falling back`, err);
						markUnavailable(provider);
						providerIndex++;
					}
				}
			}

			try {
				// Every message, including short trips and follow-ups, goes to
				// the model before any job is selected or a vote is recorded.
				for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
					const { message, held } = await callModel(round === 0 || sayLines.size > 0);

					if (message.stop_reason === "refusal") {
						send({ type: "text", text: (wroteText ? "\n\n" : "") + "Sorry, I can't help with that one." });
						break;
					}
					const previous = history.at(-2);
					if (round === 0 && resident && !history.at(-1)?.pickup && previous?.role === "assistant") {
						const yo = yoruba || previous.content.endsWith(YORUBA_FEEDBACK);
						const feedback = await recordRouteFeedback(previous.content, reportCtx.lastUser, yo);
						if (feedback) {
							yoruba = yo;
							send({ type: "text", text: feedback });
							wroteText = true;
							break;
						}
					}
					const toolUses = message.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
					if (message.stop_reason !== "tool_use" || toolUses.length === 0) {
						const text = sayLines.size > 0 ? fixLabelLines(held, [...sayLines]) : held;
						if (text) {
							send({ type: "text", text: (wroteText ? "\n\n" : "") + text });
							wroteText = true;
						}
						break;
					}

					// Append the whole assistant turn (thinking blocks included) unchanged.
					messages.push({ role: "assistant", content: message.content });
					let finalReply: string | undefined;
					let pickup: boolean | undefined;
					const results = await Promise.all(
						toolUses.map(async (tool): Promise<Anthropic.ToolResultBlockParam> => {
							const outcome = isMiniAppTool(tool.name) ? await runMiniAppTool(tool.name, tool.input, miniCtx) : await runTool(tool.name, tool.input, ctx);
							if (toolUses.length === 1) {
								finalReply = outcome.finalReply;
								pickup = outcome.pickup;
								if (outcome.yoruba && resident) yoruba = true;
							}
							for (const line of sayLinesIn(outcome.content)) sayLines.add(line);
							if (outcome.usedSample && !sample) {
								send({ type: "sample" });
							}
							return { type: "tool_result", tool_use_id: tool.id, content: outcome.content, is_error: outcome.isError };
						}),
					);
					// Preserve the planner's exact stops, totals, source lines and final question.
					if (finalReply) {
						send({ type: "text", text: finalReply, pickup });
						wroteText = true;
						break;
					}
					messages.push({ role: "user", content: results });
				}
				if (!wroteText) send({ type: "text", text: "Sorry, I couldn't finish that. Please try again." });
				if (yoruba && wroteText) {
					const ticket = await issueSpeech(mini.ctx.residentSession, reply).catch(() => null);
					if (ticket) send({ type: "speech", ticket });
				}
			} catch (err) {
				console.error("chat failed", err);
				const message =
					err instanceof Anthropic.AuthenticationError
						? "The assistant's key isn't working. Please tell the KwaraOne team."
						: err instanceof Anthropic.RateLimitError
							? "Too many people are asking right now. Please try again in a minute."
							: "Something went wrong. Please try again.";
				send({ type: "error", message });
			}
			send({ type: "done" });
			controller.close();
		},
	});

	return new Response(body, {
		headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", ...(mini.setCookie ? { "Set-Cookie": mini.setCookie } : {}) },
	});
}

/** Every "say" string in a tool result's JSON, at any depth. */
function sayLinesIn(content: string): string[] {
	const out: string[] = [];
	const walk = (v: unknown) => {
		if (Array.isArray(v)) v.forEach(walk);
		else if (v && typeof v === "object") {
			for (const [k, x] of Object.entries(v)) {
				if (k === "say" && typeof x === "string") out.push(x);
				else walk(x);
			}
		}
	};
	try {
		walk(JSON.parse(content));
	} catch {
		// not JSON: no say lines
	}
	return out;
}
