import { getResidentSession } from "@/lib/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET() {
	const session = await getResidentSession();
	const headers = { "Cache-Control": "private, no-store" };
	if (!session) return Response.json([], { headers });
	const { data, error } = await createSupabaseAdminClient().rpc("followed_reports", { p_session: session });
	if (error && error.code !== "PGRST202") return Response.json({ error: "Couldn’t load followed reports." }, { status: 500, headers });
	return Response.json(data ?? [], { headers });
}
