import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// Job 1b: what an office sees, and what it can do. Server only (service role).

export type OfficerReport = {
	code: string;
	category: string;
	summary: string;
	area: string | null;
	lga: string | null;
	status: "new" | "seen" | "in_progress" | "fixed";
	report_count: number;
	created_at: string;
	updated_at: string;
	fix_note: string | null;
	fix_photo_url: string | null;
	is_sample: boolean;
	/** One line: what, where, how many reports, how long open. */
	line: string;
	chased: boolean;
	last_event: { kind: string; text: string | null; created_at: string } | null;
};

export class OfficerError extends Error {
	constructor(
		message: string,
		public status = 400,
	) {
		super(message);
	}
}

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

/** Reports on this office's list, newest first, each with its one-line summary and last log line. */
export async function getOfficerReports(office: string): Promise<OfficerReport[]> {
	const { data, error } = await db()
		.from("reports")
		.select("code, category, summary, area, lga, status, report_count, created_at, updated_at, fixed_at, fix_note, fix_photo_url, is_sample, report_events(kind, text, created_at)")
		.eq("office", office)
		.order("created_at", { ascending: false })
		.limit(200);
	if (error) throw error;

	return (data ?? []).map((row) => {
		const { report_events: events, fixed_at, ...r } = row as typeof row & {
			report_events: { kind: string; text: string | null; created_at: string }[];
			fixed_at: string | null;
		};
		const sorted = [...events].sort((a, b) => a.created_at.localeCompare(b.created_at));
		const where = [r.area, r.lga].filter(Boolean).join(", ") || "area not placed";
		const many = r.report_count === 1 ? "1 report" : `${r.report_count} reports`;
		const age = r.status === "fixed" ? `fixed after ${openFor(r.created_at, fixed_at)}` : `open ${openFor(r.created_at)}`;
		return {
			...(r as Omit<OfficerReport, "line" | "chased" | "last_event">),
			line: `${r.summary} · ${where} · ${many} · ${age}`,
			chased: sorted.some((e) => e.kind === "chased"),
			last_event: sorted.filter((e) => e.kind !== "replied").at(-1) ?? null,
		};
	});
}

/** Upload a fix photo to the public report-photos bucket. Returns its public URL. */
export async function uploadFixPhoto(code: string, file: File): Promise<string> {
	const types: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
	const ext = types[file.type];
	if (!ext) throw new OfficerError("The photo must be a JPEG, PNG or WebP image.");
	if (file.size > 5 * 1024 * 1024) throw new OfficerError("The photo must be under 5 MB.");
	const path = `${code}/${Date.now()}.${ext}`;
	const supabase = db();
	const { error } = await supabase.storage.from("report-photos").upload(path, file, { contentType: file.type, upsert: false });
	if (error) throw new OfficerError("Couldn't upload the photo. Try again, or mark it fixed without one.", 502);
	return supabase.storage.from("report-photos").getPublicUrl(path).data.publicUrl;
}

/** Mark a report seen or fixed. Fixed also writes the plain-English reply to the resident. */
export async function officerAct(office: string, code: string, action: "seen" | "fixed", note?: string | null, photoUrl?: string | null) {
	const { error } = await db().rpc("officer_act", {
		p_code: code,
		p_office: office,
		p_action: action,
		p_note: note ?? null,
		p_photo_url: photoUrl ?? null,
	});
	if (error) {
		if (error.code === "P0001" || error.code === "P0002") throw new OfficerError(error.message, error.code === "P0002" ? 404 : 409);
		throw error;
	}
}

/** Chase reports still 'new' past `minutes` (one chase each). Returns the codes chased. */
export async function chaseReports(minutes: number): Promise<string[]> {
	const { data, error } = await db().rpc("chase_reports", { p_minutes: minutes });
	if (error) throw error;
	return (data ?? []) as string[];
}
