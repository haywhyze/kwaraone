import "server-only";

import { commentItems, mergeItems, reportItems, requestItems, type CommentFeed, type InboxItem, type ReportFeed, type RequestFeed } from "@/lib/inbox-items";
import { STATUS } from "@/lib/report-lifecycle";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// The resident's inbox, built on each load from rows that already exist. Nothing is stored for
// it: no table, no trigger. Read and unread live on the device.
//   reports   followed_reports() for reports this resident follows, and report_private + report_events
//             for reports they filed (filing does not make you a follower): officer updates and reopenings
//   bookings  requests + request_events: what the artisan, teacher, clinic or hall did
//   board     board_comments on this resident's board_posts, written by someone else
//   listings  nothing yet: buy and sell, harvest, rent and jobs have no way to ask a seller a
//             question inside KwaraOne, so there are no replies to show. When that exists, add a
//             fourth source here that returns InboxItem rows of kind "listing".
// Only ever called with the caller's own session; no other resident's session or details leave it.

const db = () => createSupabaseAdminClient();

async function reports(session: string): Promise<ReportFeed[]> {
	const { data, error } = await db().rpc("followed_reports", { p_session: session });
	if (error) {
		if (error.code !== "PGRST202") console.error("inbox: reports failed", error.message);
		return [];
	}
	return (data ?? []) as ReportFeed[];
}

/** Reports this resident filed. Same events as followed_reports(): what the office did, and reopenings. */
async function filed(session: string): Promise<ReportFeed[]> {
	const mine = await db().from("report_private").select("report_id").eq("reporter_session", session).order("created_at", { ascending: false }).limit(30);
	if (mine.error || !mine.data?.length) {
		if (mine.error) console.error("inbox: filings failed", mine.error.message);
		return [];
	}
	const { data, error } = await db()
		.from("reports")
		.select("code, summary, is_sample, report_events(id, kind, stage_label, created_at, text, actor)")
		.in("id", [...new Set(mine.data.map((m) => m.report_id as string))]);
	if (error) {
		console.error("inbox: filed reports failed", error.message);
		return [];
	}
	type Row = { code: string; summary: string; is_sample: boolean; report_events: { id: number; kind: string; stage_label: string | null; created_at: string; text: string | null; actor: string }[] };
	return ((data ?? []) as unknown as Row[]).map((r) => ({
		code: r.code,
		summary: r.summary,
		is_sample: r.is_sample,
		updates: r.report_events.filter((e) => e.actor === "officer" || e.kind === "reopened").map((e) => ({ id: e.id, kind: e.kind, stage_label: e.stage_label, created_at: e.created_at, note: e.text })),
	}));
}

async function requests(session: string): Promise<RequestFeed[]> {
	const { data, error } = await db()
		.from("requests")
		.select("code, miniapp, providers(name, is_sample), request_events(created_at, actor, kind, text)")
		.eq("resident_session", session)
		.order("updated_at", { ascending: false })
		.limit(20);
	if (error) {
		console.error("inbox: requests failed", error.message);
		return [];
	}
	type Row = { code: string; miniapp: string; providers: { name: string; is_sample: boolean } | null; request_events: RequestFeed["events"] };
	return ((data ?? []) as unknown as Row[]).map((r) => ({ code: r.code, miniapp: r.miniapp, provider_name: r.providers?.name ?? "", is_sample: !!r.providers?.is_sample, events: r.request_events }));
}

async function comments(session: string): Promise<CommentFeed[]> {
	const posts = await db().from("board_posts").select("id, body").eq("session", session).neq("status", "removed").order("created_at", { ascending: false }).limit(30);
	// 42P01 / PGRST205: the board tables are not there yet.
	if (posts.error || !posts.data?.length) {
		if (posts.error && !["42P01", "PGRST205"].includes(posts.error.code)) console.error("inbox: board posts failed", posts.error.message);
		return [];
	}
	const byKey = new Map(posts.data.map((p) => [`post:${p.id as string}`, p as { id: string; body: string }]));
	const { data, error } = await db()
		.from("board_comments")
		.select("id, item_key, author, body, is_sample, created_at, session")
		.in("item_key", [...byKey.keys()])
		.eq("status", "visible")
		.order("created_at", { ascending: false })
		.limit(60);
	if (error) {
		console.error("inbox: board comments failed", error.message);
		return [];
	}
	return (data ?? [])
		.filter((c) => c.session !== session)
		.map((c) => {
			const post = byKey.get(c.item_key as string)!;
			return { id: c.id as string, post_id: post.id, post_body: post.body, author: c.author as string, body: c.body as string, is_sample: !!c.is_sample, created_at: c.created_at as string };
		});
}

export type Inbox = { items: InboxItem[]; topics: string[] };

export async function inboxFor(session: string): Promise<Inbox> {
	const [followed, mine, req, com] = await Promise.all([reports(session), filed(session), requests(session), comments(session)]);
	const rep = [...followed, ...mine];
	return {
		items: mergeItems(reportItems(rep, (kind) => STATUS[kind as keyof typeof STATUS] ?? kind), requestItems(req), commentItems(com)),
		// Realtime topics that already exist: a ping on one means "load the inbox again".
		topics: [...new Set([...rep.map((r) => `rep:${r.code}`), ...req.map((r) => `req:${r.code}`)])].slice(0, 20),
	};
}
