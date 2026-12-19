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
