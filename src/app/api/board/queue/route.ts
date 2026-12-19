import { BoardError, flaggedPosts, reviewPost } from "@/lib/board";
import { getOfficerOffice } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Flagged board posts waiting for an officer. */
export async function GET() {
	const office = await getOfficerOffice();
	if (!office) return Response.json({ error: "Please sign in." }, { status: 401 });
	return Response.json({ posts: await flaggedPosts() }, { headers: { "Cache-Control": "no-store" } });
}

/** { id, decision: "restore" | "remove" }: put a flagged post back, or keep it off the board. */
export async function POST(request: Request) {
	const office = await getOfficerOffice();
	if (!office) return Response.json({ error: "Please sign in." }, { status: 401 });
	const input = (await request.json().catch(() => null)) as { id?: unknown; decision?: unknown } | null;
	try {
		const done = await reviewPost(input?.id, input?.decision, office);
		return Response.json({ ok: done }, { status: done ? 200 : 409 });
	} catch (err) {
		if (err instanceof BoardError) return Response.json({ error: err.message }, { status: 400 });
		console.error("board review failed", err);
		return Response.json({ error: "That didn't go through." }, { status: 500 });
	}
}
