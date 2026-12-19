import { inboxFor } from "@/lib/inbox";
import { getResidentSession } from "@/lib/session";

export const dynamic = "force-dynamic";

/** The caller's own updates, newest first. No session yet means nothing to show. */
export async function GET() {
	const headers = { "Cache-Control": "private, no-store" };
	const session = await getResidentSession();
	if (!session) return Response.json({ items: [], topics: [] }, { headers });
	try {
		return Response.json(await inboxFor(session), { headers });
	} catch (err) {
		console.error("inbox failed", err);
		return Response.json({ error: "Couldn’t load your updates." }, { status: 500, headers });
	}
}
