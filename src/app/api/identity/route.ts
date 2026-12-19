import { boardAreas, resolveArea } from "@/lib/board";
import { clearIdentityCookie, getIdentity, identityCookie, residentRef } from "@/lib/auth/server";
import { getResidentSession, newResidentSessionCookie } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Who is signed in on this browser (name and area only), and the areas to choose a home area from. */
export async function GET() {
	return Response.json({ identity: await getIdentity(), areas: await boardAreas() }, { headers: { "Cache-Control": "no-store" } });
}

const NAME = /^[\p{L}][\p{L} .'-]{1,29}$/u;

/**
 * Demo sign-in. Takes only { name, area }: the phone number and the demo code stay in the browser
 * (src/lib/auth/demo-provider.ts), so there is nothing here to verify. A real provider would check
 * its one-time code in this handler before setting the cookie.
 */
export async function POST(request: Request) {
	const input = (await request.json().catch(() => null)) as { name?: unknown; area?: unknown } | null;
	const name = String(input?.name ?? "").replace(/\s+/g, " ").trim();
	if (!NAME.test(name)) return Response.json({ error: "Enter a display name of 2 to 30 letters." }, { status: 400 });
	if (/^resident$/i.test(name) || /sample/i.test(name)) return Response.json({ error: "Choose a different display name." }, { status: 400 });
	const area = await resolveArea(String(input?.area ?? ""));
	if (!area) return Response.json({ error: "Choose your home area." }, { status: 400 });

	const headers = new Headers({ "Cache-Control": "no-store" });
	let session = await getResidentSession();
	if (!session) {
		const fresh = newResidentSessionCookie();
		session = fresh.id;
		headers.append("Set-Cookie", fresh.header);
	}
	const cookie = await identityCookie({ name, area }, session);
	if (!cookie) return Response.json({ error: "Sign-in isn't set up yet." }, { status: 503 });
	headers.append("Set-Cookie", cookie);
	return Response.json({ name, area, verified: "demo", residentRef: await residentRef(session) }, { headers });
}

/** Sign out: clears the sign-in cookie. The anonymous resident ID stays, so reports and requests are still theirs. */
export async function DELETE() {
	return Response.json({ ok: true }, { headers: { "Set-Cookie": clearIdentityCookie(), "Cache-Control": "no-store" } });
}
