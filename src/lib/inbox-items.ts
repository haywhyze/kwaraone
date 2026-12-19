// The inbox as plain data: what an update looks like, and how updates from reports, bookings and
// the board become one list. No imports that need a server, so scripts/inbox-test.ts can load it.
import { MINIAPPS } from "./miniapps.ts";

export type InboxKind = "report" | "booking" | "board" | "listing";
export type InboxItem = {
	/** Stable across loads, so the device can remember it was read. */
	id: string;
	kind: InboxKind;
	title: string;
	text: string;
	at: string;
	href: string;
	is_sample: boolean;
};

export type ReportFeed = { code: string; summary: string; is_sample: boolean; updates: { id: number; kind: string; stage_label: string | null; created_at: string; note: string | null }[] };
export type RequestFeed = {
	code: string;
	miniapp: string;
	provider_name: string;
	is_sample: boolean;
	events: { created_at: string; actor: string; kind: string; text: string | null }[];
};
export type CommentFeed = { id: string; post_id: string; post_body: string; author: string; body: string; is_sample: boolean; created_at: string };

export const MAX_ITEMS = 50;
export const MAX_READ_IDS = 400;

/**
 * True when a booking event is news for the resident: the provider did it, or the agent did it
 * for the provider (an action only the provider can take), or it is a reminder that the
 * booking is waiting on the resident. The resident's own moves are not news to them.
 */
export function isNewsForResident(miniapp: string, e: { actor: string; kind: string; text: string | null }): boolean {
	if (e.kind === "requested") return false;
	if (e.kind === "nudge") return /waiting on the resident/i.test(e.text ?? "");
	if (e.actor === "provider") return true;
	if (e.actor !== "agent") return false;
	const moves = MINIAPPS.find((m) => m.id === miniapp)?.transitions.filter((t) => t.action === e.kind) ?? [];
	return moves.length > 0 && moves.every((t) => t.by === "provider");
}

const short = (s: string, n = 110) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export function reportItems(reports: ReportFeed[], label: (kind: string) => string): InboxItem[] {
	return reports.flatMap((r) =>
		r.updates.map((u) => ({
			id: `rep:${r.code}:${u.id}`,
			kind: "report" as const,
			title: `Report ${r.code}: ${u.stage_label ?? label(u.kind)}`,
			text: short(u.note?.trim() || r.summary),
			at: u.created_at,
			href: `/r/${r.code}`,
			is_sample: r.is_sample,
		})),
	);
}

export function requestItems(requests: RequestFeed[]): InboxItem[] {
	return requests.flatMap((r) => {
		const noun = MINIAPPS.find((m) => m.id === r.miniapp)?.requestNoun ?? "request";
		return r.events
			.filter((e) => isNewsForResident(r.miniapp, e))
			.map((e) => ({
				id: `req:${r.code}:${e.created_at}:${e.kind}`,
				kind: "booking" as const,
				title: `${r.provider_name || "Provider"}: ${short((e.text ?? e.kind).split(" · ")[0]!, 60)}`,
				text: short(`Your ${noun} ${r.code}${e.text?.includes(" · ") ? ` · ${e.text.split(" · ").slice(1).join(" · ")}` : ""}`),
				at: e.created_at,
				href: `/req/${r.code}`,
				is_sample: r.is_sample,
			}));
	});
}

export function commentItems(comments: CommentFeed[]): InboxItem[] {
	return comments.map((c) => ({
		id: `board:${c.id}`,
		kind: "board" as const,
		title: `${c.author} commented on your post`,
		text: short(`"${c.body}" · on: ${short(c.post_body, 50)}`),
		at: c.created_at,
		href: `/board#card-post:${c.post_id}`,
		is_sample: c.is_sample,
	}));
}

/** One list, newest first. A report both filed and followed gives the same update twice: keep one. */
export function mergeItems(...groups: InboxItem[][]): InboxItem[] {
	return [...new Map(groups.flat().map((i) => [i.id, i])).values()].sort((a, b) => b.at.localeCompare(a.at)).slice(0, MAX_ITEMS);
}

export function unreadCount(items: InboxItem[], read: ReadonlySet<string>): number {
	return items.filter((i) => !read.has(i.id)).length;
}

/** The read list after marking: newest ids kept, so the device store stays small. */
export function markRead(read: string[], ids: string[]): string[] {
	return [...new Set([...ids, ...read])].slice(0, MAX_READ_IDS);
}
