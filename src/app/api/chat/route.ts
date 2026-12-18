import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { buildSystemPrompt, todayInKwara } from "@/lib/agent/prompt";
import { TOOLS, runTool } from "@/lib/agent/tools";
import { createLLMClient, getModel } from "@/lib/llm";

export const dynamic = "force-dynamic";

// The reply streams as newline-delimited JSON events:
//   {"type":"text","text":"..."}   a chunk of reply text
//   {"type":"sample"}              the reply uses sample rows
//   {"type":"error","message":"..."}
//   {"type":"done"}
export type ChatEvent = { type: "text"; text: string } | { type: "sample" } | { type: "error"; message: string } | { type: "done" };

const ChatRequest = z.object({
	messages: z
		.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(2000) }))
		.min(1)
		.max(40),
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

	let client: Anthropic;
	try {
		client = createLLMClient();
	} catch (err) {
		console.error(err);
		return Response.json({ error: "The assistant isn't set up yet." }, { status: 503 });
	}

	const messages: Anthropic.MessageParam[] = history.map((m) => ({ role: m.role, content: m.content }));
	const system = buildSystemPrompt(todayInKwara());
	const encoder = new TextEncoder();

	const body = new ReadableStream<Uint8Array>({
		async start(controller) {
			const send = (event: ChatEvent) => controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
			let wroteText = false;
			let sentSample = false;

			try {
				for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
					const stream = client.messages.stream(
						{
							model: getModel(),
							max_tokens: 8000,
							cache_control: { type: "ephemeral" },
							system,
							tools: TOOLS,
							output_config: { effort: "low" },
							messages,
						},
						{ signal: request.signal },
					);

					let startedThisRound = false;
					stream.on("text", (delta) => {
						if (!startedThisRound && wroteText) send({ type: "text", text: "\n\n" });
						startedThisRound = true;
						wroteText = true;
						send({ type: "text", text: delta });
					});

					const message = await stream.finalMessage();

					if (message.stop_reason === "refusal") {
						send({ type: "text", text: (wroteText ? "\n\n" : "") + "Sorry, I can't help with that one." });
						break;
					}
					const toolUses = message.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
					if (message.stop_reason !== "tool_use" || toolUses.length === 0) break;

					// Append the whole assistant turn (thinking blocks included) unchanged.
					messages.push({ role: "assistant", content: message.content });
					const results = await Promise.all(
						toolUses.map(async (tool): Promise<Anthropic.ToolResultBlockParam> => {
							const outcome = await runTool(tool.name, tool.input);
							if (outcome.usedSample && !sentSample) {
								sentSample = true;
								send({ type: "sample" });
							}
							return { type: "tool_result", tool_use_id: tool.id, content: outcome.content, is_error: outcome.isError };
						}),
					);
					messages.push({ role: "user", content: results });
				}
				if (!wroteText) send({ type: "text", text: "Sorry, I couldn't finish that. Please try again." });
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
		headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
	});
}
