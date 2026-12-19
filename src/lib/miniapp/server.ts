import "server-only";

import { splitReview } from "@/lib/auth/types";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getMiniApp, type MiniApp, type Role } from "@/lib/miniapps";

// Server helpers for the mini-app kit. Everything here runs with the service role, so each
// helper checks ownership itself. resident_session is never selected into a return value.

export type Provider = {
	id: string;
	miniapp: string;
	name: string;
	area: string | null;
	contact_label: string | null;
	verified: boolean;
	is_sample: boolean;
};

export type Offering = {
	id: string;
	provider_id: string;
	miniapp: string;
	title: string;
	price_min: number | null;
	price_max: number | null;
	unit: string | null;
	attributes: Record<string, unknown>;
	is_sample: boolean;
};

export type RequestRow = {
	code: string;
	miniapp: string;
	provider_id: string;
	offering_id: string | null;
	status: string;
	quote_amount: number | null;
	scheduled_at: string | null;
	attributes: Record<string, unknown>;
	/** Stars (1 to 5) and one line, once the resident has reviewed the request. */
	rating?: number | null;
	review?: string | null;
	created_at: string;
	updated_at: string;
};

export type RequestEvent = { created_at: string; actor: Role; kind: string; text: string | null; data?: Record<string, unknown> | null };

/** Request columns that are safe to return to any caller. */
const REQUEST_COLUMNS = "code, miniapp, provider_id, offering_id, status, quote_amount, scheduled_at, attributes, rating, review, created_at, updated_at";
const PROVIDER_COLUMNS = "id, miniapp, name, area, contact_label, verified, is_sample";
const OFFERING_COLUMNS = "id, provider_id, miniapp, title, price_min, price_max, unit, attributes, is_sample";

export class MiniAppError extends Error {}

function db() {
	return createSupabaseAdminClient();
}

/** Keep only characters that are safe inside a PostgREST ilike pattern. */
function likeTerm(value: string): string {
	return value.replace(/[^\p{L}\p{N}\s'-]/gu, " ").trim().slice(0, 100);
}

export async function getProvider(id: string): Promise<Provider | null> {
	const { data } = await db().from("providers").select(PROVIDER_COLUMNS).eq("id", id).maybeSingle();
	return (data as Provider | null) ?? null;
}

export async function listProviders(miniapp?: string): Promise<(Provider & { offerings: number })[]> {
	let q = db().from("providers").select(`${PROVIDER_COLUMNS}, offerings(count)`).order("name");
	if (miniapp) q = q.eq("miniapp", miniapp);
	const { data, error } = await q;
	if (error) throw error;
	return (data ?? []).map((p) => {
		const { offerings, ...rest } = p as Provider & { offerings: { count: number }[] };
		return { ...rest, offerings: offerings?.[0]?.count ?? 0 };
	});
}

/** Providers in a mini app matching a free-text query (name, area or an offering title). */
export async function findProviders(miniapp: string, query: string, area?: string) {
	const { data, error } = await db()
		.from("providers")
		.select(`${PROVIDER_COLUMNS}, offerings(${OFFERING_COLUMNS})`)
		.eq("miniapp", miniapp)
		.order("verified", { ascending: false })
		.limit(20);
	if (error) throw error;
	const words = likeTerm(`${query} ${area ?? ""}`).toLowerCase().split(/\s+/).filter((w) => w.length > 2);
	const rows = (data ?? []) as (Provider & { offerings: Offering[] })[];
	const scored = rows.map((p) => {
		const hay = [p.name, p.area, ...p.offerings.map((o) => o.title)].join(" ").toLowerCase();
		return { p, score: words.filter((w) => hay.includes(w)).length };
	});
	const matched = scored.filter((s) => s.score > 0);
	return (matched.length ? matched.sort((a, b) => b.score - a.score) : scored).slice(0, 5).map((s) => s.p);
}

export async function listOfferings(filter: { providerId?: string; miniapp?: string }): Promise<Offering[]> {
	let q = db().from("offerings").select(OFFERING_COLUMNS).order("created_at");
	if (filter.providerId) q = q.eq("provider_id", filter.providerId);
	if (filter.miniapp) q = q.eq("miniapp", filter.miniapp);
	const { data, error } = await q;
	if (error) throw error;
	return (data ?? []) as Offering[];
}

export type OfferingInput = {
	title?: string;
	price_min?: number | null;
	price_max?: number | null;
	unit?: string | null;
	attributes?: Record<string, string>;
};

export async function saveOffering(providerId: string, input: OfferingInput, id?: string): Promise<Offering> {
	const provider = await getProvider(providerId);
	if (!provider) throw new MiniAppError("Provider not found.");
	if (id) {
		const { data, error } = await db()
			.from("offerings")
			.update({ ...input, updated_at: new Date().toISOString() })
			.eq("id", id)
			.eq("provider_id", providerId)
			.select(OFFERING_COLUMNS)
			.maybeSingle();
		if (error) throw error;
		if (!data) throw new MiniAppError("That offering isn't one of yours.");
		return data as Offering;
	}
	if (!input.title?.trim()) throw new MiniAppError("An offering needs a title.");
	const { data, error } = await db()
		.from("offerings")
		.insert({ ...input, provider_id: providerId, miniapp: provider.miniapp, is_sample: false })
		.select(OFFERING_COLUMNS)
		.single();
	if (error) throw error;
	return data as Offering;
}

export async function createRequest(args: {
	miniapp: string;
	providerId: string;
	residentSession: string;
	actor: Role;
	details: string;
	offeringId?: string;
	scheduledAt?: string;
	/** Extra fields kept on the request (details is added from `details`). */
	attributes?: Record<string, unknown>;
}): Promise<RequestRow> {
	const { data, error } = await db().rpc("create_request", {
		p_miniapp: args.miniapp,
		p_provider_id: args.providerId,
		p_resident_session: args.residentSession,
		p_actor: args.actor,
		p_details: args.details,
		p_offering_id: args.offeringId ?? null,
		p_scheduled_at: args.scheduledAt ?? null,
		...(args.attributes ? { p_attributes: args.attributes } : {}),
	});
	if (error) throw new MiniAppError(error.code === "P0001" ? error.message : "Could not create the request.");
	const { resident_session: _hidden, ...row } = data as RequestRow & { resident_session?: string };
	void _hidden;
	return row as RequestRow;
}

/** A request if the caller owns it: the resident who made it, or the provider it was sent to. */
export async function getOwnedRequest(code: string, owner: { residentSession?: string; providerId?: string }): Promise<RequestRow | null> {
	let q = db().from("requests").select(REQUEST_COLUMNS).eq("code", code.toUpperCase());
	if (owner.providerId) q = q.eq("provider_id", owner.providerId);
	else if (owner.residentSession) q = q.eq("resident_session", owner.residentSession);
	else return null;
	const { data } = await q.maybeSingle();
	return (data as RequestRow | null) ?? null;
}

/** Moves a request through move_request(); the database refuses moves the workflow doesn't allow. */
export async function moveRequest(args: {
	code: string;
	to: string;
	actor: Role;
	as: Role;
	note?: string;
	amount?: number;
	scheduledAt?: string;
	/** The transition's action. Needed when two moves join the same states (e.g. reschedule and lesson_held). */
	action?: string;
}): Promise<RequestRow> {
	const { data, error } = await db().rpc("move_request", {
		p_code: args.code,
		p_to: args.to,
		p_actor: args.actor,
		p_note: args.note ?? null,
		p_as: args.as,
		p_amount: args.amount ?? null,
		p_scheduled_at: args.scheduledAt ?? null,
		...(args.action ? { p_action: args.action } : {}),
	});
	if (error) throw new MiniAppError(error.code === "P0001" || error.code === "P0002" ? error.message : "Could not update the request.");
	const { resident_session: _hidden, ...row } = data as RequestRow & { resident_session?: string };
	void _hidden;
	return row as RequestRow;
}

export async function listRequestsForProvider(providerId: string, state?: string): Promise<(RequestRow & { nudged_at: string | null })[]> {
	let q = db()
		.from("requests")
		.select(`${REQUEST_COLUMNS}, request_events(kind, created_at)`)
		.eq("provider_id", providerId)
		.order("created_at", { ascending: true })
		.limit(100);
	if (state) q = q.eq("status", state);
	const { data, error } = await q;
	if (error) throw error;
	return (data ?? []).map((r) => {
		const { request_events, ...row } = r as RequestRow & { request_events: { kind: string; created_at: string }[] };
		const nudges = request_events.filter((e) => e.kind === "nudge" && e.created_at >= row.updated_at);
		return { ...row, nudged_at: nudges.at(-1)?.created_at ?? null };
	});
}

export async function listRequestsForResident(residentSession: string): Promise<(RequestRow & { provider_name: string })[]> {
	const { data, error } = await db()
		.from("requests")
		.select(`${REQUEST_COLUMNS}, providers(name)`)
		.eq("resident_session", residentSession)
		.order("created_at", { ascending: false })
		.limit(20);
	if (error) throw error;
	return (data ?? []).map((r) => {
		const { providers, ...row } = r as unknown as RequestRow & { providers: { name: string } | null };
		return { ...row, provider_name: providers?.name ?? "" };
	});
}

/** The public view of a request for /req/[code]: anyone with the code can follow it. */
export async function getRequestPage(code: string) {
	const { data, error } = await db()
		.from("requests")
		.select(`${REQUEST_COLUMNS}, providers(name, area, contact_label, is_sample), offerings(title), request_events(created_at, actor, kind, text, data)`)
		.eq("code", code.toUpperCase())
		.order("created_at", { referencedTable: "request_events", ascending: true })
		.maybeSingle();
	if (error) throw error;
	if (!data) return null;
	const { providers, offerings, request_events, ...row } = data as unknown as RequestRow & {
		providers: Pick<Provider, "name" | "area" | "contact_label" | "is_sample"> | null;
		offerings: { title: string } | null;
		request_events: RequestEvent[];
	};
	const app = getMiniApp(row.miniapp);
	const rating = (await providerRatings([row.provider_id])).get(row.provider_id) ?? { average: null, count: 0 };
	return {
		request: row,
		provider: providers ? { ...providers, rating } : null,
		offering: offerings?.title ?? null,
		events: request_events,
		miniapp: app ? { id: app.id, title: app.title, requestNoun: app.requestNoun, providerNoun: app.providerNoun } : null,
	};
}

/** Nudges requests stuck in a non-final state for more than `minutes`, once per state change. */
export async function nudgeStuckRequests(minutes: number, apps: MiniApp[]): Promise<string[]> {
	const cutoff = new Date(Date.now() - minutes * 60_000).toISOString();
	const finalStates = [...new Set(apps.flatMap((a) => a.finalStates))];
	const { data, error } = await db()
		.from("requests")
		.select("id, code, miniapp, status, updated_at, request_events(kind, created_at)")
		.lt("updated_at", cutoff)
		.not("status", "in", `(${finalStates.map((s) => `"${s}"`).join(",")})`)
		.limit(50);
	if (error) throw error;

	const nudged: string[] = [];
	for (const r of (data ?? []) as { id: string; code: string; miniapp: string; status: string; updated_at: string; request_events: { kind: string; created_at: string }[] }[]) {
		const app = getMiniApp(r.miniapp);
		if (!app || app.finalStates.includes(r.status) || app.quietStates?.includes(r.status)) continue;
		if (r.request_events.some((e) => e.kind === "nudge" && e.created_at >= r.updated_at)) continue;
		const waitingOn = app.transitions.some((t) => t.from === r.status && t.by === "provider") ? `the ${app.providerNoun}` : "the resident";
		const { error: insertError } = await db()
			.from("request_events")
			.insert({ request_id: r.id, actor: "agent", kind: "nudge", text: `Reminder sent: still ${r.status}, waiting on ${waitingOn}.` });
		if (!insertError) nudged.push(r.code);
	}
	return nudged;
}

// ---- Ratings and reviews (artisans first; any mini app with a 'review' step can use them) ----

export type Rating = { average: number | null; count: number };

/** Average stars per provider, from reviewed requests. Providers with no reviews get { average: null, count: 0 }. */
export async function providerRatings(providerIds: string[]): Promise<Map<string, Rating>> {
	const out = new Map<string, Rating>(providerIds.map((id) => [id, { average: null, count: 0 }]));
	if (!providerIds.length) return out;
	const { data, error } = await db().from("requests").select("provider_id, rating").in("provider_id", providerIds).not("rating", "is", null);
	if (error) throw error;
	const sums = new Map<string, { total: number; count: number }>();
	for (const r of (data ?? []) as { provider_id: string; rating: number }[]) {
		const s = sums.get(r.provider_id) ?? { total: 0, count: 0 };
		s.total += r.rating;
		s.count += 1;
		sums.set(r.provider_id, s);
	}
	for (const [id, s] of sums) out.set(id, { average: Math.round((s.total / s.count) * 10) / 10, count: s.count });
	return out;
}

export type ReviewLine = { stars: number; text: string | null; date: string; by?: string; phone_verified_demo?: boolean };

/**
 * The latest reviews of each provider: stars, the short text and the day. Nothing about who wrote
 * it: no name, session, contact or request code leaves this function.
 */
export async function providerReviews(providerIds: string[], perProvider = 3): Promise<Map<string, ReviewLine[]>> {
	const out = new Map<string, ReviewLine[]>(providerIds.map((id) => [id, []]));
	if (!providerIds.length) return out;
	const { data, error } = await db()
		.from("requests")
		.select("provider_id, rating, review, updated_at")
		.in("provider_id", providerIds)
		.eq("status", "reviewed")
		.not("rating", "is", null)
		.order("updated_at", { ascending: false })
		.limit(100);
	if (error) throw error;
	for (const r of (data ?? []) as { provider_id: string; rating: number; review: string | null; updated_at: string }[]) {
		const list = out.get(r.provider_id);
		if (list && list.length < perProvider) {
			const { text, author } = splitReview(r.review);
			list.push({ stars: r.rating, text, date: r.updated_at.slice(0, 10), ...(author ? { by: [author.name, author.area].filter(Boolean).join(", "), phone_verified_demo: author.verified } : {}) });
		}
	}
	return out;
}

/** Moves a request to 'reviewed' and saves the stars and line, in one transaction (review_request). */
export async function reviewRequest(args: { code: string; actor: Role; stars: number; text?: string }): Promise<RequestRow & { rating: number; review: string | null }> {
	const { data, error } = await db().rpc("review_request", {
		p_code: args.code,
		p_actor: args.actor,
		p_stars: args.stars,
		p_text: args.text ?? null,
	});
	if (error) throw new MiniAppError(error.code === "P0001" || error.code === "P0002" ? error.message : "Could not save the review.");
	const { resident_session: _hidden, ...row } = data as RequestRow & { rating: number; review: string | null; resident_session?: string };
	void _hidden;
	return row;
}
