// Historical stage codes remain readable. Only the officer decides what progress to post.
export const STATUS = {
	new: "Filed",
	seen: "Received",
	received: "Received",
	investigating: "Looking into it",
	confirmed: "Confirmed by staff or agent",
	in_progress: "In progress",
	fixed: "Fixed",
	reopened: "Reopened",
};
export type ReportStatus = keyof typeof STATUS;

export type ReportEvent = {
	id: number;
	created_at: string;
	actor: "agent" | "officer" | "resident";
	kind: string;
	stage_label: string | null;
	text: string | null;
	media_url: string | null;
};

export function progressLabel(status: ReportStatus, events: ReportEvent[]) {
	return status === "in_progress" ? events.findLast((e) => e.kind === "in_progress")?.stage_label ?? STATUS.in_progress : STATUS[status];
}

export const STAGE_LIMIT = 72;
export function validStage(label: string) {
	return !!label.trim() && label.length <= STAGE_LIMIT && !/\p{Cc}/u.test(label) && !/^(fixed|filed|reopened)$/i.test(label.trim());
}

export const PHOTO_BYTES = 950_000;
export const VIDEO_BYTES = 2_000_000;
export const CLIP_SECONDS = 10;

// Match chase_reports: a dispute starts another cycle, a merge or photo does not.
export function reminderDeadline(status: ReportStatus, since: string, events: ReportEvent[], minutes: number) {
	if (status !== "new" && status !== "reopened") return null;
	const lastCycle = events.findLastIndex(e => e.kind === "reopened");
	if (events.some((e, i) => i > lastCycle && e.kind === "chased")) return null;
	return new Date(Date.parse(since) + minutes * 60_000).toISOString();
}

// A replay can only visit actual public events. The full log keeps the chat
// replies and listing notices that repeat the same action.
export function reportMoments(events: ReportEvent[]) {
	return events.filter(e => e.kind !== "replied" && e.kind !== "notified");
}

export function evidenceAt(events: ReportEvent[]) {
	const latest = events.findLast(e => e.media_url);
	if (!latest) return [];
	const before = events.findLast(e => e.actor === "resident" && e.media_url && e.id !== latest.id);
	const previousFix = events.findLast(e => e.kind === "fixed" && e.media_url && e.id !== latest.id);
	if (latest.kind === "reopened" && previousFix) return [previousFix, latest];
	if (latest.actor === "officer" && before) return [before, latest];
	return [latest];
}

// The model can paraphrase away a test label. Keep private details out of the public summary.
export function reportText(input: { summary: string; raw_text: string }, lastUser = "") {
	if (!/\bQA TEST\b/i.test(lastUser)) return input;
	const summary = input.summary.replace(/\bQA TEST\b/gi, "").replace(/^[\s:—-]+/, "");
	return { raw_text: lastUser, summary: `QA TEST — ${summary}`.slice(0, 120).trimEnd() };
}
