import { getResidentSession, newResidentSessionCookie } from "@/lib/session";
import { reportActions, publicTimeline, submitReportUpdate } from "@/lib/report-updates";
import { reminderDeadline, type ReportEvent } from "@/lib/report-lifecycle";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** A report and its activity log for /r/[code]. Public fields only: never raw text or sessions. */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
	const code = (await params).code.toUpperCase();
	if (!/^KW-\d{4,6}$/.test(code)) return Response.json({ error: "Not a report code." }, { status: 400 });

	// One query, so the status and the log always come from the same moment.
	const { data, error } = await createSupabaseAdminClient()
		.from("reports")
		.select(
			"id, code, category, summary, area, lga, office, status, report_count, created_at, updated_at, seen_at, reopened_at, fixed_at, fix_note, fix_photo_url, is_sample, lat, offices(source), report_events(*)",
		)
		.eq("code", code)
		.maybeSingle();
	if (error) return Response.json({ error: "Couldn't load this report." }, { status: 500 });
	if (!data) return Response.json({ error: "No report with that code." }, { status: 404 });

	const { id, lat, offices, report_events, reopened_at, ...rest } = data as typeof data & { offices: { source: string | null } | null; report_events: ReportEvent[] };
	const events = publicTimeline(report_events);
	const minutes = Math.max(1, Number(process.env.FOLLOWUP_MINUTES) || 2880);
	const reminderDueAt = reminderDeadline(rest.status, reopened_at ?? rest.created_at, events, minutes);
	const session = await getResidentSession();
	const actions = await reportActions(id, code, session, rest.status === "fixed");
	// Establish a private session for shared links before the first tap. The
	// follow itself never accepts an identity from a request body or URL.
	const fresh = !session && actions.followButton ? newResidentSessionCookie() : null;
	return Response.json(
		{ report: { ...rest, pinned: lat != null, office_source: offices?.source ?? null }, events, reminderDueAt, serverTime: Date.now(), ...actions },
		{ headers: { "Cache-Control": "private, no-store", ...(fresh && { "Set-Cookie": fresh.header }) } },
	);
}

export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
	const session = await getResidentSession();
	if (!session) return Response.json({ error: "Use the browser you reported from." }, { status: 401 });
	return submitReportUpdate(request, { session, code: (await params).code.toUpperCase() });
}
