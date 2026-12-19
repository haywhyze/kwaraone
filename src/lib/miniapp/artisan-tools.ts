import { authorLabel, signReview } from "@/lib/auth/types";
import "server-only";

import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { ToolOutcome } from "@/lib/agent/tools";
import { allowedActions, findTransition, getMiniApp } from "@/lib/miniapps";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
	MiniAppError,
	createRequest,
	getOwnedRequest,
	getProvider,
	listRequestsForProvider,
	moveRequest,
	providerRatings,
	providerReviews,
	reviewRequest,
	type Offering,
	type Provider,
} from "@/lib/miniapp/server";
import type { MiniAppContext } from "@/lib/miniapp/tools";

// Named tools for the artisans mini app ('artisan' in lib/miniapps.ts). They sit on the same kit
// helpers as the generic tools, so every move still goes through move_request() and is logged.

export const ARTISAN_RESIDENT_TOOLS = ["find_artisan", "request_job", "accept_quote", "review"];
export const ARTISAN_PROVIDER_TOOLS = ["list_my_jobs", "send_quote", "update_job"];
const ALL = new Set([...ARTISAN_RESIDENT_TOOLS, ...ARTISAN_PROVIDER_TOOLS]);

export function isArtisanTool(name: string): boolean {
	return ALL.has(name);
}

const APP = "artisan";

export const TRADES = ["plumber", "electrician", "mechanic", "tailor", "carpenter", "ac_repair", "vulcaniser"] as const;
type Trade = (typeof TRADES)[number];

/** Words people use for each trade, in English and Pidgin. */
const TRADE_WORDS: Record<Trade, string[]> = {
	plumber: ["plumb", "pipe", "tap", "leak", "water", "toilet", "tank", "drain"],
	electrician: ["electric", "wiring", "wire", "socket", "light", "bulb", "nepa", "switch", "fuse"],
	mechanic: ["mechanic", "car", "engine", "motor", "brake", "vehicle", "gear"],
	tailor: ["tailor", "sew", "cloth", "agbada", "native", "fashion", "dress", "alter"],
	carpenter: ["carpent", "wood", "door", "furniture", "chair", "table", "hinge", "cabinet", "joiner"],
	ac_repair: ["ac", "a/c", "aircon", "air con", "air-con", "air condition", "cooling", "fridge"],
	vulcaniser: ["vulcan", "vulcaniz", "vulcanis", "tyre", "tire", "puncture", "wheel", "flat"],
};

function toTrade(text: string): Trade | null {
	const t = text.toLowerCase().trim().replace(/\s+/g, " ");
	if ((TRADES as readonly string[]).includes(t)) return t as Trade;
	for (const trade of TRADES) {
		if (TRADE_WORDS[trade].some((w) => (w.length <= 2 ? new RegExp(`\\b${w}\\b`).test(t) : t.includes(w)))) return trade;
	}
	return null;
}

const tradeLabel = (t: string) => (t === "ac_repair" ? "AC repair" : t);

function money(n: number | null | undefined): string | null {
	return n == null ? null : `₦${Number(n).toLocaleString("en-NG")}`;
}
function ok(data: object, usedSample = false): ToolOutcome {
	return { content: JSON.stringify({ ok: true, ...data }), isError: false, usedSample };
}
function refuse(message: string): ToolOutcome {
	return { content: JSON.stringify({ ok: false, message }), isError: false, usedSample: false };
}
function needConfirm(summary: string): ToolOutcome {
	return refuse(`Not done yet. Confirm with the person in one line first: "${summary} Shall I go ahead?" Then call again with confirmed: true.`);
}
/** A time as people in Kwara read it, e.g. "Sat 19 Dec, 09:00". */
function lagosTime(iso: string): string {
	return new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}
function ratingText(r: { average: number | null; count: number }): string {
	return r.count ? `${r.average} out of 5 from ${r.count} review${r.count === 1 ? "" : "s"}` : "no reviews yet";
}

// ---- Tool definitions ----

const confirmed = {
	type: "boolean",
	description: "True only after the person said yes to your one-line confirmation in this conversation. Leave false the first time.",
} as const;
const codeProp = { type: "string", description: "Job code, e.g. RQ-4821." } as const;

export function artisanToolDefinitions(): Record<string, Anthropic.Tool> {
	return {
		find_artisan: {
			name: "find_artisan",
			description:
				"Find artisans for a trade near an area in Ilorin, with their services, rough prices and average rating. Use before request_job. Returns the nearest three, so when the resident names an artisan (\"send am to Quickfix\"), always pass name.",
			input_schema: {
				type: "object",
				properties: {
					trade: { type: "string", enum: [...TRADES], description: "The trade they need. A leaking tap is plumber; a flat tyre is vulcaniser." },
					area: { type: "string", description: "Their area in Ilorin, e.g. Adewole, Tanke." },
					name: { type: "string", description: "Part of an artisan's name, when the resident asks for a particular one." },
				},
				required: ["trade", "area"],
			},
		},
		request_job: {
			name: "request_job",
			description:
				"Send the resident's job to one artisan, who will reply with a quote. Commits the resident, so confirm the artisan, job and area in one line first.",
			input_schema: {
				type: "object",
				properties: {
					provider_id: { type: "string", description: "Artisan id from find_artisan, if you have it in this turn." },
					artisan: { type: "string", description: "Otherwise the artisan's name exactly as you gave it to the resident, e.g. 'Quickfix Plumbing (sample)'." },
					description: { type: "string", description: "What needs doing, in a short sentence, e.g. 'Leaking kitchen tap'." },
					area: { type: "string", description: "Where the job is, e.g. Adewole." },
					when: { type: "string", description: "Preferred time as ISO 8601 with +01:00, if they gave one." },
					confirmed,
				},
				required: ["description", "area", "confirmed"],
			},
		},
		accept_quote: {
			name: "accept_quote",
			description:
				"Accept the artisan's quote on one of the resident's jobs. Commits the resident to the price, so confirm the code and amount in one line first. Leave code out to use their only job waiting on a quote.",
			input_schema: { type: "object", properties: { code: codeProp, confirmed }, required: ["confirmed"] },
		},
		review: {
			name: "review",
			description: "Review a finished artisan job with 1 to 5 stars and a short text. Works only for this person's own job, booked through KwaraOne and marked done by the artisan; anything else is refused. Leave code out to use their only job waiting for a review.",
			input_schema: {
				type: "object",
				properties: {
					code: codeProp,
					stars: { type: "integer", minimum: 1, maximum: 5 },
					text: { type: "string", description: "One line in the resident's words, e.g. 'Neat work, came on time'." },
				},
				required: ["stars"],
			},
		},
		list_my_jobs: {
			name: "list_my_jobs",
			description:
				"The signed-in artisan's jobs, oldest first, with area, details, quote and what they can do next. Use for 'What's on my plate today?' and to find a job by its area.",
			input_schema: {
				type: "object",
				properties: { state: { type: "string", enum: ["requested", "quoted", "accepted", "in_progress", "done", "reviewed", "declined", "cancelled"] } },
			},
		},
		send_quote: {
			name: "send_quote",
			description: "Send (or change) the artisan's quote in naira for a job. The resident sees it at once on their job page.",
			input_schema: {
				type: "object",
				properties: { code: codeProp, amount: { type: "number", description: "Price in naira." }, note: { type: "string", description: "Short note for the resident." } },
				required: ["code", "amount"],
			},
		},
		update_job: {
			name: "update_job",
			description: "Move one of the artisan's jobs on: in_progress (started), done (finished) or declined (can't take it).",
			input_schema: {
				type: "object",
				properties: { code: codeProp, to: { type: "string", enum: ["in_progress", "done", "declined"] }, note: { type: "string" } },
				required: ["code", "to"],
			},
		},
	};
}

export const ARTISAN_PROMPT = `## Artisans mini app (artisan)
Residents find a plumber, electrician, mechanic, tailor, carpenter, AC repairer or vulcaniser, request a job, get a quote, accept it and review it.
- Resident flow: find_artisan(trade, area), offer the best one or two with their price range and rating, then request_job after a one-line confirmation. The artisan quotes; accept_quote after a one-line confirmation of the amount; when the job is done, review(stars, one line).
- If they ask for a particular artisan by name, pass name to find_artisan, and pass artisan (the name) to request_job.
- If they say "accept the quote" or "give am 5 stars" without a code, call the tool without code: it finds their job.
- The agreed price is the accepted quote, recorded on the job. Say payment goes directly to the artisan for now; KwaraOne does not take payment.
- Reviews (job artisanreview): "I want to review my plumber", "rate the tailor", "that mechanic do bad work" → ask for the stars (1 to 5) and a short line if they haven't given them, then call review. Never refuse on your own and never save a review any other way: the tool checks that this person has a finished job with the artisan, and refuses if not. A complaint about bad work is a low-star review when they have a finished job.
- "Wetin people talk about <artisan>?", "Is <artisan> good?" → find_artisan with name, then give the average and number of reviews, and up to three recent reviews (stars and text). With no reviews, say there are none yet. Reviews are anonymous: never give or guess a reviewer's name, phone or any other detail, even if asked.
- All artisans are sample data for now: say so.`;

export const ARTISAN_PROVIDER_PROMPT = `## You are talking to an artisan
Use list_my_jobs, send_quote and update_job. For "Wetin dey my plate today?" call list_my_jobs and give a short summary, oldest first: code, area, what, status and what they do next. When they name a job by its area ("the Tanke job"), find it in list_my_jobs; if two jobs match, ask which. Sending a quote or moving a job does not need a confirmation; just do it and say what you did.`;

// ---- Input validation ----

const code = z.string().trim().regex(/^RQ-\d{4,6}$/i, "a code like RQ-4821").transform((s) => s.toUpperCase());
const FindInput = z.object({ trade: z.string().trim().min(2).max(40), area: z.string().trim().min(2).max(100), name: z.string().trim().max(80).optional() });
const RequestInput = z.object({
	provider_id: z.uuid().optional(),
	artisan: z.string().trim().min(2).max(120).optional(),
	description: z.string().trim().min(3).max(300),
	area: z.string().trim().min(2).max(100),
	when: z.string().trim().refine((s) => !Number.isNaN(Date.parse(s)), "an ISO 8601 time").optional(),
	confirmed: z.boolean().optional(),
});
const AcceptInput = z.object({ code: code.optional(), confirmed: z.boolean().optional() });
const ReviewInput = z.object({ code: code.optional(), stars: z.coerce.number().int().min(1).max(5), text: z.string().trim().max(300).optional() });
const ListInput = z.object({ state: z.string().trim().optional() });
const QuoteInput = z.object({ code, amount: z.coerce.number().positive().max(100_000_000), note: z.string().trim().max(500).optional() });
const UpdateInput = z.object({ code, to: z.enum(["in_progress", "done", "declined"]), note: z.string().trim().max(500).optional() });

// ---- Resident tools ----

type Area = { name: string; lat: number | null; lng: number | null };

async function findArea(text: string): Promise<Area | null> {
	const { data } = await createSupabaseAdminClient().rpc("match_area", { p_text: text });
	const row = (data as Area[] | null)?.[0];
	return row ?? null;
}

function metres(a: { lat: number | null; lng: number | null }, b: { lat: number | null; lng: number | null }): number {
	if (a.lat == null || a.lng == null || b.lat == null || b.lng == null) return Number.POSITIVE_INFINITY;
	const rad = Math.PI / 180;
	const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
	const y = (b.lat - a.lat) * rad;
	return Math.sqrt(x * x + y * y) * 6_371_000;
}

async function findArtisan(input: z.infer<typeof FindInput>): Promise<ToolOutcome> {
	const trade = toTrade(input.trade);
	if (!trade) return refuse(`No artisans for "${input.trade}". Trades: ${TRADES.map(tradeLabel).join(", ")}. If none fits, say so and call log_demand.`);
	const [{ data, error }, area] = await Promise.all([
		createSupabaseAdminClient()
			.from("providers")
			.select("id, miniapp, name, area, lat, lng, contact_label, verified, is_sample, offerings(id, title, price_min, price_max, unit, attributes, is_sample)")
			.eq("miniapp", APP),
		findArea(input.area),
	]);
	if (error) throw error;
	type Row = Provider & { lat: number | null; lng: number | null; offerings: Pick<Offering, "id" | "title" | "price_min" | "price_max" | "unit" | "attributes" | "is_sample">[] };
	const all = (data ?? []) as Row[];
	const wanted = input.name?.toLowerCase().replace(/\(sample\)/g, "").trim();
	const named = wanted ? all.filter((p) => p.name.toLowerCase().includes(wanted)) : [];
	// A named artisan is offered even outside the trade or area; otherwise the nearest in the trade.
	const inTrade = named.length ? named : all.filter((p) => p.offerings.some((o) => o.attributes?.trade === trade));
	if (!inTrade.length) return ok({ artisans: [], message: `No ${tradeLabel(trade)}s listed yet. Say so plainly and call log_demand.` });
	const here = area ?? { name: input.area, lat: null, lng: null };
	const sorted = inTrade
		.map((p) => ({ p, same: p.area?.toLowerCase() === here.name.toLowerCase(), m: metres(here, p) }))
		.sort((a, b) => Number(b.same) - Number(a.same) || a.m - b.m)
		.slice(0, 3);
	const ids = sorted.map((s) => s.p.id);
	const [ratings, reviews] = await Promise.all([providerRatings(ids), providerReviews(ids)]);
	return ok(
		{
			trade: tradeLabel(trade),
			near: area?.name ?? input.area,
			area_known: Boolean(area),
			...(wanted && !named.length ? { note: `No artisan named "${input.name}". These are the nearest ${tradeLabel(trade)}s.` } : {}),
			artisans: sorted.map(({ p, same, m }) => {
				const r = ratings.get(p.id)!;
				return {
					id: p.id,
					name: p.name,
					area: p.area,
					distance: same ? "in your area" : Number.isFinite(m) ? `about ${(m / 1000).toFixed(1)} km away` : null,
					rating: ratingText(r),
					average_rating: r.average,
					reviews: r.count,
					recent_reviews: reviews.get(p.id) ?? [],
					is_sample: p.is_sample,
					contact: p.contact_label,
					services: p.offerings.map((o) => ({ title: o.title, rough_price: [money(o.price_min), money(o.price_max)].filter(Boolean).join("–"), unit: o.unit })),
				};
			}),
			reviews_note: "Ratings and reviews come only from residents whose job was booked through KwaraOne and marked done. Give the average and the number of reviews; you may quote a recent review's stars and text. Older reviews are anonymous; a newer one may carry by (display name and home area) and phone_verified_demo: you may say 'by <name>, <area> (phone verified, demo)' exactly as given. Never guess who wrote one.",
			source: "KwaraOne artisan list (sample data), rough prices only; the artisan quotes the real price.",
		},
		inTrade.some((p) => p.is_sample),
	);
}

/** An artisan by name: exact first, then the one name containing the words (ignoring "(sample)"). */
async function artisanByName(name: string): Promise<Provider | null> {
	const { data, error } = await createSupabaseAdminClient().from("providers").select("id, miniapp, name, area, contact_label, verified, is_sample").eq("miniapp", APP);
	if (error) throw error;
	const clean = (s: string) => s.toLowerCase().replace(/\(sample\)/g, "").replace(/\s+/g, " ").trim();
	const rows = (data ?? []) as Provider[];
	const exact = rows.filter((p) => clean(p.name) === clean(name));
	const loose = exact.length ? exact : rows.filter((p) => clean(p.name).includes(clean(name)));
	return loose.length === 1 ? loose[0]! : null;
}

async function requestJob(input: z.infer<typeof RequestInput>, ctx: MiniAppContext): Promise<ToolOutcome> {
	const provider = input.provider_id ? await getProvider(input.provider_id) : input.artisan ? await artisanByName(input.artisan) : null;
	if (!provider || provider.miniapp !== APP) return refuse("No artisan matches that. Use find_artisan, with name if they asked for one.");
	if (!input.confirmed) return needConfirm(`I'll send your job to ${provider.name}: ${input.description}, in ${input.area}. They'll reply with a quote.`);
	const row = await createRequest({
		miniapp: APP,
		providerId: provider.id,
		residentSession: ctx.residentSession,
		actor: "agent",
		details: `${input.description} (${input.area})`,
		scheduledAt: input.when,
		attributes: { area: input.area },
	});
	return ok(
		{ code: row.code, status: row.status, artisan: provider.name, follow_at: `/req/${row.code}`, message: "Sent. Give the code and the link, and say the quote will show there." },
		provider.is_sample,
	);
}

/** The resident's job: by code, or their only job in `state` when no code was given. */
async function residentJob(codeIn: string | undefined, state: string, ctx: MiniAppContext) {
	if (codeIn) {
		const row = await getOwnedRequest(codeIn, { residentSession: ctx.residentSession });
		return row && row.miniapp === APP ? { row } : { error: `No artisan job ${codeIn} for this person.` };
	}
	const { data, error } = await createSupabaseAdminClient()
		.from("requests")
		.select("code")
		.eq("resident_session", ctx.residentSession)
		.eq("miniapp", APP)
		.eq("status", state)
		.order("updated_at", { ascending: false })
		.limit(3);
	if (error) throw error;
	const codes = (data ?? []).map((r) => r.code as string);
	if (!codes.length) {
		return {
			error:
				state === "quoted"
					? "They have no artisan job with a quote waiting."
					: "They have no finished artisan job to review. Only someone whose job was booked through KwaraOne and marked done by the artisan can leave a review, one review per job. Say that kindly, don't record anything, and offer to find an artisan or check their jobs with my_requests.",
		};
	}
	if (codes.length > 1) return { error: `More than one job fits: ${codes.join(", ")}. Ask which one.` };
	const row = await getOwnedRequest(codes[0]!, { residentSession: ctx.residentSession });
	return row ? { row } : { error: "Job not found." };
}

async function acceptQuote(input: z.infer<typeof AcceptInput>, ctx: MiniAppContext): Promise<ToolOutcome> {
	const found = await residentJob(input.code, "quoted", ctx);
	if ("error" in found) return refuse(found.error!);
	const { row } = found;
	if (row.status !== "quoted") return refuse(`${row.code} is ${row.status}, so there is no quote to accept.`);
	const provider = await getProvider(row.provider_id);
	if (!input.confirmed) return needConfirm(`I'll accept ${provider?.name ?? "the artisan"}'s quote of ${money(row.quote_amount)} for ${row.code}.`);
	const moved = await moveRequest({ code: row.code, to: "accepted", actor: "agent", as: "resident" });
	return ok({
		code: moved.code,
		status: moved.status,
		agreed_price: money(moved.quote_amount),
		message: "Quote accepted and the agreed price is recorded on the job. Say payment goes directly to the artisan for now, and they can follow it on the job page.",
		follow_at: `/req/${moved.code}`,
	}, Boolean(provider?.is_sample));
}

async function review(input: z.infer<typeof ReviewInput>, ctx: MiniAppContext): Promise<ToolOutcome> {
	const found = await residentJob(input.code, "done", ctx);
	if ("error" in found) return refuse(found.error!);
	const { row } = found;
	if (row.status === "reviewed") return refuse(`${row.code} already has a review. Each finished job takes one review.`);
	if (row.status !== "done") return refuse(`${row.code} is ${row.status}. Only a finished job can be reviewed: they can review it once the artisan marks it done.`);
	// Reviews carry the reviewer's display name and home area, so they need a signed-in resident (demo identity).
	if (!ctx.identity) return refuse(`They must sign in before leaving a review, so it shows their name and area. Tell them to sign in at ${ctx.signInUrl ?? "/signin"} (a demo sign-in: no SMS is sent) and then send the review again. Do not save anything yet.`);
	const saved = await reviewRequest({ code: row.code, actor: "agent", stars: input.stars, text: signReview(input.text, ctx.identity) });
	const rating = (await providerRatings([row.provider_id])).get(row.provider_id)!;
	return ok({ code: saved.code, status: saved.status, stars: saved.rating, artisan_rating_now: ratingText(rating), reviewed_as: authorLabel(ctx.identity), message: "Review saved under their display name and area. Thank them." });
}

// ---- Artisan (provider) tools ----

async function artisanFor(ctx: MiniAppContext) {
	if (ctx.role !== "provider" || !ctx.providerId) return null;
	const p = await getProvider(ctx.providerId);
	return p && p.miniapp === APP ? p : null;
}

async function listMyJobs(input: z.infer<typeof ListInput>, ctx: MiniAppContext): Promise<ToolOutcome> {
	const provider = await artisanFor(ctx);
	if (!provider) return refuse("Not signed in as an artisan. Ask them to sign in at /manage/login.");
	const app = getMiniApp(APP)!;
	const [rows, ratings] = await Promise.all([listRequestsForProvider(provider.id, input.state), providerRatings([provider.id])]);
	const jobs = rows.filter((r) => input.state || !app.finalStates.includes(r.status));
	return ok({
		artisan: provider.name,
		your_rating: ratingText(ratings.get(provider.id)!),
		today: new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date()),
		jobs: jobs.map((r) => ({
			code: r.code,
			area: r.attributes.area ?? null,
			details: r.attributes.details ?? null,
			status: r.status,
			quote: money(r.quote_amount),
			when: r.scheduled_at ? lagosTime(r.scheduled_at) : null,
			waiting_since: r.updated_at,
			next: allowedActions(app, r.status, "provider").map((t) => t.label),
		})),
	});
}

async function providerJob(codeIn: string, ctx: MiniAppContext) {
	const provider = await artisanFor(ctx);
	if (!provider) return { error: "Not signed in as an artisan." };
	const row = await getOwnedRequest(codeIn, { providerId: provider.id });
	if (!row) return { error: `No job ${codeIn} in your list. Call list_my_jobs.` };
	return { row };
}

async function sendQuote(input: z.infer<typeof QuoteInput>, ctx: MiniAppContext): Promise<ToolOutcome> {
	const found = await providerJob(input.code, ctx);
	if ("error" in found) return refuse(found.error!);
	const t = findTransition(getMiniApp(APP)!, found.row.status, "quote", "provider");
	if (!t) return refuse(`Can't quote ${found.row.code} while it is ${found.row.status}.`);
	const moved = await moveRequest({ code: found.row.code, to: t.to, actor: "agent", as: "provider", amount: input.amount, note: input.note });
	return ok({ code: moved.code, status: moved.status, quote: money(moved.quote_amount), message: `${t.label}. The resident sees it on /req/${moved.code}.` });
}

const UPDATE_ACTION: Record<"in_progress" | "done" | "declined", string> = { in_progress: "start", done: "mark_done", declined: "decline" };

async function updateJob(input: z.infer<typeof UpdateInput>, ctx: MiniAppContext): Promise<ToolOutcome> {
	const found = await providerJob(input.code, ctx);
	if ("error" in found) return refuse(found.error!);
	const app = getMiniApp(APP)!;
	const t = findTransition(app, found.row.status, UPDATE_ACTION[input.to], "provider");
	if (!t) {
		const can = allowedActions(app, found.row.status, "provider").map((a) => a.label);
		return refuse(`Can't move ${found.row.code} to ${input.to} while it is ${found.row.status}. ${can.length ? `Next: ${can.join(", ")}.` : "Nothing for you to do on it now."}`);
	}
	const moved = await moveRequest({ code: found.row.code, to: t.to, actor: "agent", as: "provider", note: input.note });
	return ok({ code: moved.code, status: moved.status, message: `${t.label}. The resident sees it on /req/${moved.code}${t.to === "done" ? " and can now review it" : ""}.` });
}

// ---- Dispatcher ----

export async function runArtisanTool(name: string, rawInput: unknown, ctx: MiniAppContext): Promise<ToolOutcome> {
	const allowed = ctx.role === "resident" ? ARTISAN_RESIDENT_TOOLS : ARTISAN_PROVIDER_TOOLS;
	if (!allowed.includes(name)) return refuse(`${name} isn't available here.`);
	const parse = <T,>(schema: z.ZodType<T>) => {
		const r = schema.safeParse(rawInput ?? {});
		if (!r.success) throw new MiniAppError(`Invalid input: ${z.prettifyError(r.error)}`);
		return r.data;
	};
	try {
		switch (name) {
			case "find_artisan":
				return await findArtisan(parse(FindInput));
			case "request_job":
				return await requestJob(parse(RequestInput), ctx);
			case "accept_quote":
				return await acceptQuote(parse(AcceptInput), ctx);
			case "review":
				return await review(parse(ReviewInput), ctx);
			case "list_my_jobs":
				return await listMyJobs(parse(ListInput), ctx);
			case "send_quote":
				return await sendQuote(parse(QuoteInput), ctx);
			case "update_job":
				return await updateJob(parse(UpdateInput), ctx);
		}
		return refuse(`Unknown tool ${name}.`);
	} catch (err) {
		if (err instanceof MiniAppError) return { content: JSON.stringify({ ok: false, message: err.message }), isError: true, usedSample: false };
		console.error(`artisan tool ${name} failed`, err);
		return { content: JSON.stringify({ ok: false, message: "The tool failed. Say you couldn't do it right now." }), isError: true, usedSample: false };
	}
}
