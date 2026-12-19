export const STAGES = ["received", "investigating", "confirmed", "in_progress", "fixed"] as const;
export type Stage = (typeof STAGES)[number];
export type ReportStatus = "new" | "seen" | "reopened" | Stage;
export const STATUS: Record<ReportStatus, string> = {
	new: "Filed",
	seen: "Received",
	received: "Received",
	investigating: "Looking into it",
	confirmed: "Confirmed by staff or agent",
	in_progress: "Repair in progress",
	fixed: "Fixed",
	reopened: "Reopened",
};

export function nextStage(status: ReportStatus): Stage | undefined {
	if (status === "new" || status === "reopened") return "received";
	return STAGES[STAGES.indexOf(status === "seen" ? "received" : status) + 1];
}

export type ReportEvent = {
	id: number;
	created_at: string;
	actor: "agent" | "officer" | "resident";
	kind: string;
	text: string | null;
	media_url: string | null;
};

export const PHOTO_BYTES = 950_000;
export const VIDEO_BYTES = 2_000_000;
export const CLIP_SECONDS = 10;
