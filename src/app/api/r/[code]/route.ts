import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Event = { id: number; created_at: string; actor: string; kind: string; text: string | null };

/** A report and its activity log for /r/[code]. Public fields only: never raw text or sessions. */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
	const code = (await params).code.toUpperCase();
	if (!/^KW-\d{4,6}$/.test(code)) return Response.json({ error: "Not a report code." }, { status: 400 });

	// One query, so the status and the log always come from the same moment.
	const { data, error } = await createSupabaseAdminClient()
		.from("reports")
		.select(
			"code, category, summary, area, lga, office, status, report_count, created_at, updated_at, seen_at, fixed_at, fix_note, fix_photo_url, is_sample, lat, offices(source), report_events(id, created_at, actor, kind, text)",
		)
		.eq("code", code)
		.maybeSingle();
	if (error) return Response.json({ error: "Couldn't load this report." }, { status: 500 });
	if (!data) return Response.json({ error: "No report with that code." }, { status: 404 });

	const { lat, offices, report_events, ...rest } = data as typeof data & { offices: { source: string | null } | null; report_events: Event[] };
	const events = [...report_events]
		.sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id)
		.map(({ created_at, actor, kind, text }) => ({ created_at, actor, kind, text }));
	return Response.json(
		{ report: { ...rest, pinned: lat != null, office_source: offices?.source ?? null }, events },
		{ headers: { "Cache-Control": "no-store" } },
	);
}
