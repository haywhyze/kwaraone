import { OfficerError, getOfficerReports, officerAct, uploadFixPhoto } from "@/lib/officer";
import { getOfficerOffice } from "@/lib/session";

export const dynamic = "force-dynamic";

/** The signed-in office's reports for /officer. */
export async function GET() {
	const office = await getOfficerOffice();
	if (!office) return Response.json({ error: "Please sign in." }, { status: 401 });
	const reports = await getOfficerReports(office);
	return Response.json({ office, reports, minutes: Math.max(1, Number(process.env.FOLLOWUP_MINUTES) || 2880) }, { headers: { "Cache-Control": "no-store" } });
}

/** Mark seen or fixed. Form data: code, action ('seen' | 'fixed'), note?, photo? (fixed only). */
export async function POST(request: Request) {
	const office = await getOfficerOffice();
	if (!office) return Response.json({ error: "Please sign in." }, { status: 401 });
	const form = await request.formData().catch(() => null);
	const code = String(form?.get("code") ?? "").toUpperCase();
	const action = String(form?.get("action") ?? "");
	const note = String(form?.get("note") ?? "").trim().slice(0, 500) || null;
	const photo = form?.get("photo");
	if (!/^KW-\d{4,6}$/.test(code) || (action !== "seen" && action !== "fixed")) return Response.json({ error: "Invalid request." }, { status: 400 });
	try {
		const photoUrl = action === "fixed" && photo instanceof File && photo.size > 0 ? await uploadFixPhoto(code, photo) : null;
		await officerAct(office, code, action, note, photoUrl);
		return Response.json({ ok: true });
	} catch (err) {
		if (err instanceof OfficerError) return Response.json({ error: err.message }, { status: err.status });
		console.error("officer action failed", err);
		return Response.json({ error: "That didn't save. Try again." }, { status: 500 });
	}
}
