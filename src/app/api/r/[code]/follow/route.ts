import { getResidentSession } from "@/lib/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function PUT(_request: Request, { params }: { params: Promise<{ code: string }> }) {
	const code = (await params).code.toUpperCase();
	if (!/^KW-\d{4,6}$/.test(code)) return Response.json({ error: "Not a report code." }, { status: 400 });
	const session = await getResidentSession();
	if (!session) return Response.json({ error: "Allow cookies and reopen this report to follow it." }, { status: 401 });
	const { error } = await createSupabaseAdminClient().rpc("follow_report", { p_code: code, p_session: session });
	if (error?.code === "P0002") return Response.json({ error: "No report with that code." }, { status: 404 });
	if (error?.code === "P0001") return Response.json({ error: "This report has already been fixed." }, { status: 409 });
	if (error) return Response.json({ error: "Couldn’t follow this report. Please try again." }, { status: 500 });
	return Response.json({ ok: true });
}
