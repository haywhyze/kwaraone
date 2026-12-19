import "server-only";

import { publicTimeline } from "@/lib/report-updates";
import { progressLabel, type ReportEvent, type ReportStatus } from "@/lib/report-lifecycle";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// Job 1b: what an office sees, and what it can do. Server only (service role).

export type OfficerReport = {
	code: string;
	category: string;
	summary: string;
	area: string | null;
	lga: string | null;
	status: ReportStatus;
	status_label: string;
	report_count: number;
	created_at: string;
	updated_at: string;
	fix_note: string | null;
	fix_photo_url: string | null;
	is_sample: boolean;
	/** One line: what, where, how many reports, how long open. */
	line: string;
	chased: boolean;
	reopened_at: string | null;
	last_event: ReportEvent | null;
	dispute: ReportEvent | null;
};

const db = () => createSupabaseAdminClient();

/** Distinct office names, for the sign-in list. */
export async function listOffices(): Promise<string[]> {
	const { data, error } = await db().from("offices").select("name").order("name");
	if (error) throw error;
	return [...new Set((data ?? []).map((o) => o.name as string))];
}

function openFor(fromIso: string, toIso?: string | null): string {
	const mins = Math.max(0, Math.round(((toIso ? Date.parse(toIso) : Date.now()) - Date.parse(fromIso)) / 60_000));
	if (mins < 60) return `${mins} min`;
	const hours = Math.round(mins / 60);
	if (hours < 48) return `${hours} h`;
	return `${Math.round(hours / 24)} days`;
}

/** Reports on this office's list, recently updated first, each with its one-line summary and last log line. */
export async function getOfficerReports(office: string): Promise<OfficerReport[]> {
	const { data, error } = await db()
		.from("reports")
		.select("code, category, summary, area, lga, status, report_count, created_at, updated_at, fixed_at, fix_note, fix_photo_url, is_sample, reopened_at, report_events(*)")
		.eq("office", office)
		.order("updated_at", { ascending: false })
		.limit(200);
	if (error) throw error;

	return (data ?? []).map((row) => {
		const { report_events: events, fixed_at, ...r } = row as typeof row & {
			report_events: ReportEvent[];
			fixed_at: string | null;
		};
		const sorted = publicTimeline(events);
		const where = [r.area, r.lga].filter(Boolean).join(", ") || "area not placed";
		const many = r.report_count === 1 ? "1 report" : `${r.report_count} reports`;
		const age = r.status === "fixed" ? `fixed after ${openFor(r.created_at, fixed_at)}` : `open ${openFor(r.created_at)}`;
		return {
			...(r as Omit<OfficerReport, "status_label" | "line" | "chased" | "last_event" | "dispute">),
			status_label: progressLabel(r.status, sorted),
			line: `${r.summary} · ${where} · ${many} · ${age}`,
			chased: sorted.some((e) => e.kind === "chased" && (!r.reopened_at || e.created_at >= r.reopened_at)),
			dispute: r.status === "reopened" ? sorted.findLast((e) => e.kind === "reopened") ?? null : null,
			last_event: sorted.filter((e) => e.kind !== "replied").at(-1) ?? null,
		};
	});
}

/** Chase reports awaiting receipt past `minutes` (one chase each). Returns the codes chased. */
export async function chaseReports(minutes: number): Promise<string[]> {
	const { data, error } = await db().rpc("chase_reports", { p_minutes: minutes });
	if (error) throw error;
	return (data ?? []) as string[];
}
