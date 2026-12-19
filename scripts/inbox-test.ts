// Run with node --no-warnings --test scripts/inbox-test.ts
import assert from "node:assert/strict";
import test from "node:test";
import { MAX_READ_IDS, commentItems, isNewsForResident, markRead, mergeItems, reportItems, requestItems, unreadCount } from "../src/lib/inbox-items.ts";
import { ANONYMOUS, inboxOwner, readKey } from "../src/lib/inbox-identity.ts";

const label = (k: string) => ({ in_progress: "In progress", fixed: "Fixed" })[k] ?? k;
const report = { code: "KW-5517", summary: "Blocked gutter in Tanke", is_sample: false, updates: [{ id: 7, kind: "in_progress", stage_label: null, created_at: "2026-12-19T09:00:00Z", note: "Crew sent" }] };
const job = (events: { created_at: string; actor: string; kind: string; text: string | null }[]) => ({ code: "RQ-4821", miniapp: "artisan", provider_name: "Quickfix Plumbing (sample)", is_sample: true, events });

test("a stage change on a followed report becomes one unread item linking to the report", () => {
	const items = reportItems([report], label);
	assert.equal(items.length, 1);
	assert.equal(items[0]!.title, "Report KW-5517: In progress");
	assert.equal(items[0]!.href, "/r/KW-5517");
	assert.equal(unreadCount(items, new Set()), 1);
	const more = reportItems([{ ...report, updates: [{ id: 9, kind: "fixed", stage_label: null, created_at: "2026-12-19T10:00:00Z", note: null }, ...report.updates] }], label);
	assert.equal(unreadCount(more, new Set([items[0]!.id])), 1);
	assert.equal(more[0]!.text, "Blocked gutter in Tanke");
});

test("only the provider's side of a booking is news: not the resident's own request, accept or cancel", () => {
	const events = [
		{ created_at: "2026-12-19T08:00:00Z", actor: "agent", kind: "requested", text: "Leaking tap (Adewole)" },
		{ created_at: "2026-12-19T08:05:00Z", actor: "provider", kind: "quote", text: "Quote sent · ₦5,000 · Can come tomorrow" },
		{ created_at: "2026-12-19T08:10:00Z", actor: "agent", kind: "accept_quote", text: "Quote accepted" },
		{ created_at: "2026-12-19T08:20:00Z", actor: "agent", kind: "start", text: "Job started" },
		{ created_at: "2026-12-19T08:25:00Z", actor: "agent", kind: "reschedule", text: "Rescheduled" },
		{ created_at: "2026-12-19T08:30:00Z", actor: "agent", kind: "nudge", text: "Reminder sent: still requested, waiting on the artisan." },
		{ created_at: "2026-12-19T08:40:00Z", actor: "agent", kind: "nudge", text: "Reminder sent: still quoted, waiting on the resident." },
	];
	const items = requestItems([job(events)]);
	assert.deepEqual(items.map((i) => i.id.split(":").at(-1)), ["quote", "start", "nudge"]);
	assert.equal(items[0]!.title, "Quickfix Plumbing (sample): Quote sent");
	assert.match(items[0]!.text, /RQ-4821 · ₦5,000 · Can come tomorrow/);
	assert.equal(items[0]!.href, "/req/RQ-4821");
	assert.equal(items[0]!.is_sample, true);
	assert.equal(isNewsForResident("hall", { actor: "agent", kind: "accept", text: "Booking accepted" }), true);
	assert.equal(isNewsForResident("hall", { actor: "agent", kind: "cancel", text: "Cancelled by resident" }), false);
});

test("a comment on your board post links to the post", () => {
	const items = commentItems([{ id: "c1", post_id: "p1", post_body: "Who knows a good tailor in Sango?", author: "Resident", body: "Try the one by the junction", is_sample: false, created_at: "2026-12-19T09:30:00Z" }]);
	assert.equal(items[0]!.href, "/board#card-post:p1");
	assert.match(items[0]!.title, /commented on your post/);
});

test("one list, newest first; marking read clears the count and the read list stays small", () => {
	const all = mergeItems(reportItems([report], label), requestItems([job([{ created_at: "2026-12-19T09:45:00Z", actor: "provider", kind: "quote", text: "Quote sent · ₦5,000" }])]));
	assert.deepEqual(all.map((i) => i.kind), ["booking", "report"]);
	assert.equal(mergeItems(reportItems([report], label), reportItems([report], label)).length, 1);
	assert.equal(unreadCount(all, new Set()), 2);
	const read = markRead([], all.map((i) => i.id));
	assert.equal(unreadCount(all, new Set(read)), 0);
	assert.equal(markRead(Array.from({ length: 500 }, (_, i) => `old${i}`), ["new"]).length, MAX_READ_IDS);
	assert.equal(markRead(["a"], ["a"]).length, 1);
});

test("the read list is keyed by owner, so a sign-in profile can take over later", () => {
	assert.equal(inboxOwner(), ANONYMOUS);
	assert.equal(readKey(), "kwaraone.inbox.read.v1:anon");
	assert.equal(readKey("profile-7"), "kwaraone.inbox.read.v1:profile-7");
});
