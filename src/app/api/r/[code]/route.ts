import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** A report and its activity log for /r/[code]. Public fields only: never raw text or sessions. */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
	const code = (await params).code.toUpperCase();
	if (!/^KW-\d{4,6}$/.test(code)) return Response.json({ error: "Not a report code." }, { status: 400 });

	const supabase = createSupabaseAdminClient();
	const { data: report, error } = await supabase
		.from("reports")
		.select("id, code, category, summary, area, lga, office, status, report_count, created_at, updated_at, seen_at, fixed_at, fix_note, is_sample, lat, offices(source)")
		.eq("code", code)
		.maybeSingle();
	if (error) return Response.json({ error: "Couldn't load this report." }, { status: 500 });
	if (!report) return Response.json({ error: "No report with that code." }, { status: 404 });

	const { data: events } = await supabase
		.from("report_events")
		.select("created_at, actor, kind, text")
		.eq("report_id", report.id)
		.order("created_at")
		.order("id");

	const { lat, offices, ...rest } = report as typeof report & { offices: { source: string | null } | null };
	const publicReport = { ...rest, id: undefined, pinned: lat != null, office_source: offices?.source ?? null };
	return Response.json(
		{ report: publicReport, events: events ?? [] },
		{ headers: { "Cache-Control": "no-store" } },
	);
}
