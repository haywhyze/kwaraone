import { getIdentity } from "@/lib/auth/server";
import { addComment, addPost, BoardError, flagPost, getFeed, likeCard, SignInNeeded } from "@/lib/board";
import { getResidentSession, newResidentSessionCookie } from "@/lib/session";

export const dynamic = "force-dynamic";

/** One area's board: GET /api/board?area=Tanke. */
export async function GET(request: Request) {
	try {
		const area = new URL(request.url).searchParams.get("area");
		return Response.json(await getFeed(area, await getResidentSession()), { headers: { "Cache-Control": "no-store" } });
	} catch (err) {
		console.error("board feed failed", err);
		return Response.json({ error: "Couldn't load the board." }, { status: 500 });
	}
}

/** A resident's action: { action: "post" | "like" | "comment" | "flag", ... }. */
export async function POST(request: Request) {
	const input = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	if (!input || typeof input.action !== "string") return Response.json({ error: "Bad request." }, { status: 400 });
	const headers = new Headers({ "Cache-Control": "no-store" });
	let session = await getResidentSession();
	if (!session) {
		const fresh = newResidentSessionCookie();
		session = fresh.id;
		headers.append("Set-Cookie", fresh.header);
	}
	try {
		if (input.action === "post") await addPost({ area: input.area, kind: input.kind, body: input.body }, session, await getIdentity());
		else if (input.action === "like") await likeCard(input.key, session);
		else if (input.action === "comment") await addComment(input.key, input.body, session, await getIdentity());
		else if (input.action === "flag") await flagPost(input.key);
		else return Response.json({ error: "Bad request." }, { status: 400 });
		return Response.json({ ok: true }, { headers });
	} catch (err) {
		if (err instanceof SignInNeeded) return Response.json({ error: err.message, signIn: true }, { status: 401, headers });
		if (err instanceof BoardError) return Response.json({ error: err.message }, { status: 400, headers });
		console.error("board action failed", err);
		return Response.json({ error: "That didn't go through. Try again in a moment." }, { status: 500, headers });
	}
}
