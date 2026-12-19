import { submitReportUpdate } from "@/lib/report-updates";
import { getOfficerReports } from "@/lib/officer";
import { getOfficerOffice } from "@/lib/session";

export const dynamic = "force-dynamic";

/** The signed-in office's reports for /officer. */
export async function GET() {
	const office = await getOfficerOffice();
	if (!office) return Response.json({ error: "Please sign in." }, { status: 401 });
	const reports = await getOfficerReports(office);
	return Response.json({ office, reports, minutes: Math.max(1, Number(process.env.FOLLOWUP_MINUTES) || 2880) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
	const office = await getOfficerOffice();
	if (!office) return Response.json({ error: "Please sign in." }, { status: 401 });
	return submitReportUpdate(request, { office });
}
