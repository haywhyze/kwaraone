import type { Identity } from "@/lib/auth/types";
import "server-only";

import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { ToolOutcome } from "@/lib/agent/tools";
import {
	MINIAPPS,
	PROVIDER_TOOLS,
	RESIDENT_TOOLS,
	allowedActions,
	findTransition,
	getMiniApp,
	miniAppsFor,
	type MiniApp,
} from "@/lib/miniapps";
import {
	MiniAppError,
	createRequest,
	findProviders,
	getOwnedRequest,
	getProvider,
	listOfferings,
	listRequestsForProvider,
	listRequestsForResident,
	moveRequest,
	saveOffering,
} from "@/lib/miniapp/server";
import {
	ARTISAN_PROMPT,
	ARTISAN_PROVIDER_PROMPT,
	ARTISAN_PROVIDER_TOOLS,
	ARTISAN_RESIDENT_TOOLS,
	artisanToolDefinitions,
	isArtisanTool,
	runArtisanTool,
} from "@/lib/miniapp/artisan-tools";
import { TUTOR_TOOL_NAMES, runTutorTool, tutorToolDefinitions } from "@/lib/miniapp/tutor";
import { CLINIC_TOOL_NAMES, clinicToolDefinitions, runClinicTool } from "@/lib/miniapp/clinic-tools";
import { HALL_TOOL_NAMES, hallToolDefinitions, runHallTool } from "@/lib/miniapp/hall-tools";

// Generic mini-app tools (system design §18). Each reads the mini app's states and actions
// from lib/miniapps.ts, so a basic mini app needs no new code. Every action the agent takes
// is logged in request_events with actor 'agent' by create_request / move_request.

export type ChatRole = "resident" | "provider";
export type MiniAppContext = {
	role: ChatRole;
	residentSession: string;
	providerId?: string | null;
	/** The agent's previous reply in this conversation, so a tool can check it asked for confirmation. */
	lastAssistant?: string;
	/** The signed-in resident (demo identity) and where to send a signed-out one. */
	identity?: Identity | null;
	signInUrl?: string;
};

const ALL_TOOL_NAMES = new Set([...RESIDENT_TOOLS, ...PROVIDER_TOOLS, ...ARTISAN_RESIDENT_TOOLS, ...ARTISAN_PROVIDER_TOOLS, ...TUTOR_TOOL_NAMES, ...CLINIC_TOOL_NAMES, ...HALL_TOOL_NAMES]);

/** Tool names a role gets from the mini apps it can use. */
function toolNamesFor(role: ChatRole): Set<string> {
	return new Set(miniAppsFor(role).flatMap((m) => (role === "resident" ? m.residentTools : m.providerTools)));
}

export function isMiniAppTool(name: string): boolean {
	return ALL_TOOL_NAMES.has(name);
}

function miniappIds(role: ChatRole): [string, ...string[]] {
	const ids = miniAppsFor(role).map((m) => m.id);
	return (ids.length ? ids : ["demo"]) as [string, ...string[]];
}

const confirmedProp = {
	type: "boolean",
	description:
		"True only after the person said yes to your one-line confirmation in this conversation. Leave false the first time.",
} as const;

function definitions(role: ChatRole): Record<string, Anthropic.Tool> {
	const miniapp = { type: "string", enum: miniappIds(role), description: "The mini app id." } as const;
	return {
		find_providers: {
			name: "find_providers",
			description: "Find providers in a mini app, with their offerings and prices. Use before make_request.",
			input_schema: {
				type: "object",
				properties: {
					miniapp,
					query: { type: "string", description: "What they need, e.g. 'leaking tap'." },
					area: { type: "string", description: "Area in Kwara, if they gave one." },
				},
				required: ["miniapp", "query"],
			},
		},
		make_request: {
			name: "make_request",
			description:
				"Book: send the person's request to one provider. Commits the person, so confirm the provider, offering and details in one line first.",
			input_schema: {
				type: "object",
				properties: {
					miniapp,
					provider_id: { type: "string", description: "Provider id from find_providers." },
					offering_id: { type: "string", description: "Offering id from find_providers, if one fits." },
					details: { type: "string", description: "What they need, where and when, in a sentence." },
					scheduled_at: { type: "string", description: "Preferred time as ISO 8601 with +01:00, if they gave one." },
					confirmed: confirmedProp,
				},
				required: ["miniapp", "provider_id", "details", "confirmed"],
			},
		},
		my_requests: {
			name: "my_requests",
			description: "List this person's own requests with their status, quote and the actions they can take.",
			input_schema: { type: "object", properties: {} },
		},
		act_on_request: {
			name: "act_on_request",
			description:
				"Take an action on one of this person's requests (accept a quote, reschedule, cancel, review). Use an action listed by my_requests. Confirm first for actions marked commits.",
			input_schema: {
				type: "object",
				properties: {
					code: { type: "string", description: "Request code, e.g. RQ-4821." },
					action: { type: "string", description: "Action name from my_requests, e.g. accept_quote, cancel, reschedule, review." },
					note: { type: "string", description: "Short note, e.g. a review or reason." },
					scheduled_at: { type: "string", description: "New time as ISO 8601 with +01:00, for reschedule." },
					confirmed: confirmedProp,
				},
				required: ["code", "action", "confirmed"],
			},
		},
		my_queue: {
			name: "my_queue",
			description:
				"The signed-in provider's requests, oldest first, with the actions they can take. Use for 'What's on my plate today?'.",
			input_schema: {
				type: "object",
				properties: {
					miniapp,
					state: { type: "string", description: "Only requests in this state." },
				},
			},
		},
		act: {
			name: "act",
			description:
				"Take an action on one of the provider's requests: quote, accept, decline, reschedule, mark done. Use an action listed by my_queue.",
			input_schema: {
				type: "object",
				properties: {
					code: { type: "string", description: "Request code, e.g. RQ-4821." },
					action: { type: "string", description: "Action name from my_queue." },
					note: { type: "string", description: "Short note for the resident." },
					amount: { type: "number", description: "Quote amount in naira, for quote." },
					scheduled_at: { type: "string", description: "New time as ISO 8601 with +01:00, for reschedule." },
					confirmed: confirmedProp,
				},
				required: ["code", "action"],
			},
		},
		post_offering: {
			name: "post_offering",
			description: "Add a new offering (a service, slot or item) for the signed-in provider.",
			input_schema: {
				type: "object",
				properties: {
					miniapp,
					fields: {
						type: "object",
						description: "title (required), price_min, price_max (naira), unit (e.g. 'per job'), and any other details.",
						additionalProperties: { type: "string" },
					},
				},
				required: ["miniapp", "fields"],
			},
		},
		update_offering: {
			name: "update_offering",
			description: "Change one of the signed-in provider's offerings: title, price_min, price_max, unit or details.",
			input_schema: {
				type: "object",
				properties: {
					id: { type: "string", description: "Offering id from my_queue." },
					fields: { type: "object", additionalProperties: { type: "string" } },
				},
				required: ["id", "fields"],
			},
		},
	};
}

/** The mini apps a chat covers: every resident-facing one, or only the signed-in provider's own. */
function chatApps(role: ChatRole, providerMiniapp?: string): MiniApp[] {
	const apps = miniAppsFor(role);
	return role === "provider" && providerMiniapp ? apps.filter((m) => m.id === providerMiniapp) : apps;
}

/** Every registered mini app's tools for a role, added to the chat in one call. */
export function getMiniAppTools(role: ChatRole, providerMiniapp?: string): Anthropic.Tool[] {
	const apps = chatApps(role, providerMiniapp);
	if (!apps.length) return [];
	const names = new Set(apps.flatMap((m) => (role === "resident" ? m.residentTools : m.providerTools)));
	const defs = { ...definitions(role), ...artisanToolDefinitions(), ...tutorToolDefinitions(), ...clinicToolDefinitions(), ...hallToolDefinitions() };
	return [...names].filter((n) => defs[n]).map((n) => defs[n]!);
}

/** The system-prompt section for mini apps. */
export function miniAppPrompt(role: ChatRole, providerName?: string, providerMiniapp?: string): string {
	const apps = chatApps(role, providerMiniapp);
	const hasArtisan = apps.some((m) => m.id === "artisan");
	if (!apps.length) return "";
	const list = apps
		.map((m) => {
			const actions = m.transitions.map((t) => `${t.action} (${t.from}→${t.to}, by ${t.by}${t.commits ? ", commits" : ""})`);
			return `- ${m.id}: ${m.title}. A ${m.providerNoun} handles ${m.requestNoun}s. States: ${m.states.join(", ")}. Actions: ${[...new Set(actions)].join("; ")}.`;
		})
		.join("\n");
	const extra = apps.map((m) => m.prompt?.[role]).filter(Boolean).map((line) => `- ${line}`).join("\n");
	const common = `## Mini apps: doing the job inside KwaraOne
You don't just answer about these jobs; you carry them out through the tools. Every action you take is logged for both sides.
- Before anything that commits the person (a booking, accepting a quote, cancelling, rescheduling for a resident) say in one line exactly what you'll do and ask "Shall I go ahead?". Call the tool with confirmed: true only after they say yes.
- Only state prices, names and codes that a tool returned. Say "sample" for providers or offerings marked is_sample.
- Payment happens directly between the resident and the provider; KwaraOne only records the agreed price.
- After a booking, give the request code and say they can follow it at /req/<code>.
${list || "- None live yet."}${extra ? `\n${extra}` : ""}${hasArtisan ? `\n\n${ARTISAN_PROMPT}` : ""}`;
	if (role === "provider" && providerMiniapp === "artisan") {
		return `${common}\n\n${ARTISAN_PROVIDER_PROMPT}${providerName ? `\nThe artisan's name: ${providerName}.` : ""}`;
	}
	if (role === "provider") {
		return `${common}

## You are talking to a provider${providerName ? `: ${providerName}` : ""}
They manage their own requests and offerings. For "What's on my plate today?" call my_queue and give a short summary, oldest first: code, what, status, and what they need to do next. Act for them with act, post_offering and update_offering. Do not use resident tools.`;
	}
	return common;
}

// ---- Input validation ----

const code = z.string().trim().regex(/^RQ-\d{4,6}$/i, "a code like RQ-4821").transform((s) => s.toUpperCase());
const isoTime = z.string().trim().refine((s) => !Number.isNaN(Date.parse(s)), "an ISO 8601 time").optional();
const short = z.string().trim().max(500);

const FindProvidersInput = z.object({ miniapp: z.string(), query: short.min(1), area: z.string().trim().max(100).optional() });
const MakeRequestInput = z.object({
	miniapp: z.string(),
	provider_id: z.uuid(),
	offering_id: z.uuid().optional(),
	details: short.min(3),
	scheduled_at: isoTime,
	confirmed: z.boolean().optional(),
});
const ActOnRequestInput = z.object({ code, action: z.string().trim(), note: short.optional(), scheduled_at: isoTime, confirmed: z.boolean().optional() });
const MyQueueInput = z.object({ miniapp: z.string().optional(), state: z.string().trim().optional() });
const ActInput = z.object({
	code,
	action: z.string().trim(),
	note: short.optional(),
	amount: z.coerce.number().positive().max(100_000_000).optional(),
	scheduled_at: isoTime,
	confirmed: z.boolean().optional(),
});
const FieldsInput = z.record(z.string(), z.union([z.string(), z.number()]).transform(String));
const PostOfferingInput = z.object({ miniapp: z.string(), fields: FieldsInput });
const UpdateOfferingInput = z.object({ id: z.uuid(), fields: FieldsInput });

// ---- Helpers ----

function ok(data: unknown, usedSample = false): ToolOutcome {
	return { content: JSON.stringify({ ok: true, ...((data as object) ?? {}) }), isError: false, usedSample };
}
function refuse(message: string): ToolOutcome {
	return { content: JSON.stringify({ ok: false, message }), isError: false, usedSample: false };
}

function appFor(id: string, role: ChatRole): MiniApp | undefined {
	return miniAppsFor(role).find((m) => m.id === id);
}

function needConfirm(summary: string): ToolOutcome {
	return refuse(`Not done yet. Confirm with the person in one line first: "${summary} Shall I go ahead?" Then call again with confirmed: true.`);
}

function money(n: number | null | undefined): string | null {
	return n == null ? null : `₦${Number(n).toLocaleString("en-NG")}`;
}

function offeringFields(fields: Record<string, string>) {
	const { title, price_min, price_max, price, unit, ...rest } = fields;
	const num = (v?: string) => {
		if (v == null || v === "") return undefined;
		const n = Number(String(v).replace(/[^\d.]/g, ""));
		return Number.isFinite(n) && n > 0 ? n : undefined;
	};
	const pmin = num(price_min) ?? num(price);
	const pmax = num(price_max) ?? num(price) ?? pmin;
	return {
		...(title ? { title: title.slice(0, 120) } : {}),
		...(pmin !== undefined ? { price_min: pmin } : {}),
		...(pmax !== undefined ? { price_max: pmax } : {}),
		...(unit ? { unit: unit.slice(0, 40) } : {}),
		...(Object.keys(rest).length ? { attributes: Object.fromEntries(Object.entries(rest).map(([k, v]) => [k.slice(0, 40), String(v).slice(0, 300)])) } : {}),
	};
}

// ---- Resident tools ----

async function findProvidersTool(input: z.infer<typeof FindProvidersInput>, ctx: MiniAppContext): Promise<ToolOutcome> {
	const app = appFor(input.miniapp, ctx.role);
	if (!app) return refuse(`No mini app "${input.miniapp}".`);
	const providers = await findProviders(app.id, input.query, input.area);
	if (!providers.length) return ok({ providers: [], message: `No ${app.providerNoun}s found. Say so plainly and call log_demand.` });
	return ok(
		{
			providers: providers.map((p) => ({
				id: p.id,
				name: p.name,
				area: p.area,
				verified: p.verified,
				is_sample: p.is_sample,
				offerings: p.offerings.map((o) => ({ id: o.id, title: o.title, price: [money(o.price_min), money(o.price_max)].filter(Boolean).join("–"), unit: o.unit })),
			})),
		},
		providers.some((p) => p.is_sample),
	);
}

async function makeRequestTool(input: z.infer<typeof MakeRequestInput>, ctx: MiniAppContext): Promise<ToolOutcome> {
	const app = appFor(input.miniapp, ctx.role);
	if (!app) return refuse(`No mini app "${input.miniapp}".`);
	const provider = await getProvider(input.provider_id);
	if (!provider || provider.miniapp !== app.id) return refuse("That provider isn't in this mini app. Use find_providers.");
	if (!input.confirmed) return needConfirm(`I'll send your ${app.requestNoun} request to ${provider.name}: ${input.details}.`);
	const row = await createRequest({
		miniapp: app.id,
		providerId: provider.id,
		residentSession: ctx.residentSession,
		actor: "agent",
		details: input.details,
		offeringId: input.offering_id,
		scheduledAt: input.scheduled_at,
	});
	return ok({ code: row.code, status: row.status, provider: provider.name, follow_at: `/req/${row.code}`, message: "Booked. Give the code and the link." }, provider.is_sample);
}

async function myRequestsTool(ctx: MiniAppContext): Promise<ToolOutcome> {
	const rows = await listRequestsForResident(ctx.residentSession);
	if (!rows.length) return ok({ requests: [], message: "They have no requests yet." });
	return ok({
		requests: rows.map((r) => {
			const app = getMiniApp(r.miniapp);
			return {
				code: r.code,
				miniapp: r.miniapp,
				provider: r.provider_name,
				status: r.status,
				quote: money(r.quote_amount),
				scheduled_at: r.scheduled_at,
				details: r.attributes.details ?? null,
				actions: app ? allowedActions(app, r.status, "resident").map((t) => ({ action: t.action, label: t.label, commits: Boolean(t.commits), needs: t.needs ?? null })) : [],
				follow_at: `/req/${r.code}`,
			};
		}),
	});
}

async function actOnRequestTool(input: z.infer<typeof ActOnRequestInput>, ctx: MiniAppContext): Promise<ToolOutcome> {
	const row = await getOwnedRequest(input.code, { residentSession: ctx.residentSession });
	if (!row) return refuse(`No request ${input.code} for this person. Call my_requests.`);
	const app = getMiniApp(row.miniapp);
	if (!app) return refuse("That mini app is gone.");
	const t = findTransition(app, row.status, input.action, "resident");
	if (!t) {
		const can = allowedActions(app, row.status, "resident").map((a) => a.action);
		return refuse(`Can't ${input.action} ${row.code} while it is ${row.status}. ${can.length ? `They can: ${can.join(", ")}.` : "Nothing for them to do right now."}`);
	}
	if (t.needs === "scheduled_at" && !input.scheduled_at) return refuse("Ask what day and time they want.");
	if (t.commits && !input.confirmed) {
		const what = t.action === "accept_quote" && row.quote_amount ? `accept the quote of ${money(row.quote_amount)} for ${row.code}` : `${t.label.toLowerCase()} ${row.code}`;
		return needConfirm(`I'll ${what}.`);
	}
	const moved = await moveRequest({ code: row.code, to: t.to, action: t.action, actor: "agent", as: "resident", note: input.note, scheduledAt: input.scheduled_at });
	return ok({ code: moved.code, status: moved.status, message: `${t.label}.` });
}

// ---- Provider tools ----

async function requireProvider(ctx: MiniAppContext) {
	if (ctx.role !== "provider" || !ctx.providerId) return null;
	return getProvider(ctx.providerId);
}

async function myQueueTool(input: z.infer<typeof MyQueueInput>, ctx: MiniAppContext): Promise<ToolOutcome> {
	const provider = await requireProvider(ctx);
	if (!provider) return refuse("Not signed in as a provider. Ask them to sign in at /manage/login.");
	const app = getMiniApp(provider.miniapp);
	if (!app) return refuse("Unknown mini app.");
	const [rows, offerings] = await Promise.all([listRequestsForProvider(provider.id, input.state), listOfferings({ providerId: provider.id })]);
	const open = rows.filter((r) => !app.finalStates.includes(r.status) || input.state);
	return ok({
		provider: provider.name,
		today: new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date()),
		requests: open.map((r) => ({
			code: r.code,
			status: r.status,
			details: r.attributes.details ?? null,
			quote: money(r.quote_amount),
			scheduled_at: r.scheduled_at,
			waiting_since: r.updated_at,
			nudged: Boolean(r.nudged_at),
			actions: allowedActions(app, r.status, "provider").map((t) => ({ action: t.action, label: t.label, needs: t.needs ?? null })),
		})),
		offerings: offerings.map((o) => ({ id: o.id, title: o.title, price: [money(o.price_min), money(o.price_max)].filter(Boolean).join("–"), unit: o.unit })),
	});
}

async function actTool(input: z.infer<typeof ActInput>, ctx: MiniAppContext): Promise<ToolOutcome> {
	const provider = await requireProvider(ctx);
	if (!provider) return refuse("Not signed in as a provider.");
	const row = await getOwnedRequest(input.code, { providerId: provider.id });
	if (!row) return refuse(`No request ${input.code} in your queue. Call my_queue.`);
	const app = getMiniApp(row.miniapp)!;
	const t = findTransition(app, row.status, input.action, "provider");
	if (!t) {
		const can = allowedActions(app, row.status, "provider").map((a) => a.action);
		return refuse(`Can't ${input.action} ${row.code} while it is ${row.status}. ${can.length ? `You can: ${can.join(", ")}.` : "Nothing to do on it right now."}`);
	}
	if (t.needs === "amount" && !input.amount) return refuse("Ask how much to quote, in naira.");
	if (t.needs === "scheduled_at" && !input.scheduled_at) return refuse("Ask for the new day and time.");
	if (t.commits && !input.confirmed) return needConfirm(`I'll ${t.label.toLowerCase()} for ${row.code}.`);
	const moved = await moveRequest({ code: row.code, to: t.to, action: t.action, actor: "agent", as: "provider", note: input.note, amount: input.amount, scheduledAt: input.scheduled_at });
	return ok({ code: moved.code, status: moved.status, quote: money(moved.quote_amount), message: `${t.label}. The resident sees it on /req/${moved.code}.` });
}

async function postOfferingTool(input: z.infer<typeof PostOfferingInput>, ctx: MiniAppContext): Promise<ToolOutcome> {
	const provider = await requireProvider(ctx);
	if (!provider) return refuse("Not signed in as a provider.");
	if (input.miniapp !== provider.miniapp) return refuse(`You can only post in ${provider.miniapp}.`);
	const fields = offeringFields(input.fields);
	if (!fields.title) return refuse("Ask what the offering is called.");
	const saved = await saveOffering(provider.id, fields);
	return ok({ id: saved.id, title: saved.title, message: "Posted. It shows on their console." });
}

async function updateOfferingTool(input: z.infer<typeof UpdateOfferingInput>, ctx: MiniAppContext): Promise<ToolOutcome> {
	const provider = await requireProvider(ctx);
	if (!provider) return refuse("Not signed in as a provider.");
	const saved = await saveOffering(provider.id, offeringFields(input.fields), input.id);
	return ok({ id: saved.id, title: saved.title, price: [money(saved.price_min), money(saved.price_max)].filter(Boolean).join("–"), message: "Updated." });
}

// ---- Dispatcher ----

export async function runMiniAppTool(name: string, rawInput: unknown, ctx: MiniAppContext): Promise<ToolOutcome> {
	// One review tool for every mini app: it routes artisan jobs to the artisan handler.
	if (name === "review") {
		if (ctx.role !== "resident") return refuse("review isn't available here.");
		return (await runTutorTool(name, rawInput, ctx))!;
	}
	if (isArtisanTool(name)) return runArtisanTool(name, rawInput, ctx);
	const allowed = ctx.role === "resident" ? [...RESIDENT_TOOLS, ...toolNamesFor("resident")] : [...PROVIDER_TOOLS, ...toolNamesFor("provider")];
	if (!allowed.includes(name)) return refuse(`${name} isn't available here.`);
	const parse = <T,>(schema: z.ZodType<T>) => {
		const r = schema.safeParse(rawInput ?? {});
		if (!r.success) throw new MiniAppError(`Invalid input: ${z.prettifyError(r.error)}`);
		return r.data;
	};
	try {
		const tutor = await runTutorTool(name, rawInput, ctx);
		if (tutor) return tutor;
		const clinic = await runClinicTool(name, rawInput, ctx);
		if (clinic) return clinic;
		const hall = await runHallTool(name, rawInput, ctx);
		if (hall) return hall;
		switch (name) {
			case "find_providers":
				return await findProvidersTool(parse(FindProvidersInput), ctx);
			case "make_request":
				return await makeRequestTool(parse(MakeRequestInput), ctx);
			case "my_requests":
				return await myRequestsTool(ctx);
			case "act_on_request":
				return await actOnRequestTool(parse(ActOnRequestInput), ctx);
			case "my_queue":
				return await myQueueTool(parse(MyQueueInput), ctx);
			case "act":
				return await actTool(parse(ActInput), ctx);
			case "post_offering":
				return await postOfferingTool(parse(PostOfferingInput), ctx);
			case "update_offering":
				return await updateOfferingTool(parse(UpdateOfferingInput), ctx);
		}
		return refuse(`Unknown tool ${name}.`);
	} catch (err) {
		if (err instanceof MiniAppError) return { content: JSON.stringify({ ok: false, message: err.message }), isError: true, usedSample: false };
		console.error(`mini-app tool ${name} failed`, err);
		return { content: JSON.stringify({ ok: false, message: "The tool failed. Say you couldn't do it right now." }), isError: true, usedSample: false };
	}
}

export { MINIAPPS };
