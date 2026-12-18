import { z } from "zod";
import { listOffices } from "@/lib/officer";
import { clearOfficerCookie, officerPasscodeMatches, setOfficerCookie } from "@/lib/session";

export const dynamic = "force-dynamic";

/** The offices to choose from, and whether officer sign-in is set up (OFFICER_PASSCODE). */
export async function GET() {
	return Response.json({ offices: await listOffices(), ready: Boolean(process.env.OFFICER_PASSCODE) }, { headers: { "Cache-Control": "no-store" } });
}

const Login = z.object({ office: z.string().trim().min(1).max(200), passcode: z.string().min(1).max(200) });

export async function POST(request: Request) {
	const parsed = Login.safeParse(await request.json().catch(() => null));
	if (!parsed.success) return Response.json({ error: "Choose an office and enter the passcode." }, { status: 400 });
	if (!process.env.OFFICER_PASSCODE) return Response.json({ error: "Officer sign-in isn't set up yet." }, { status: 503 });
	if (!officerPasscodeMatches(parsed.data.passcode)) return Response.json({ error: "That passcode isn't right." }, { status: 401 });
	if (!(await listOffices()).includes(parsed.data.office)) return Response.json({ error: "Unknown office." }, { status: 400 });
	await setOfficerCookie(parsed.data.office);
	return Response.json({ ok: true });
}

export async function DELETE() {
	await clearOfficerCookie();
	return Response.json({ ok: true });
}
