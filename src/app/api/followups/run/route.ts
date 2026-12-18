import { MINIAPPS } from "@/lib/miniapps";
import { nudgeStuckRequests } from "@/lib/miniapp/server";
import { chaseReports } from "@/lib/officer";
import { getOfficerOffice, getProviderId } from "@/lib/session";

export const dynamic = "force-dynamic";

// Follow-ups (system design §7). Called every minute by the cron Worker (workers/cron) with
// CRON_SECRET in an x-cron-secret header (Authorization: Bearer also works), by an open
// provider console or /officer every 30 seconds, and by their "Run follow-ups now" buttons.
// Mini apps: requests stuck in one non-final state past FOLLOWUP_MINUTES get one 'nudge' event
// per state change. Reports: reports still 'new' past FOLLOWUP_MINUTES get one 'chased' event;
// a unique key on (report, chase number) means two runs at once write one chase.
// FOLLOWUP_MINUTES defaults to 2880 (two days); set it to 2 for the demo.
function timingSafeEqual(a: string, b: string): boolean {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
	return diff === 0;
}

export async function POST(request: Request) {
	const secret = process.env.CRON_SECRET;
	const given = request.headers.get("x-cron-secret") ?? request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
	const fromCron = Boolean(secret) && timingSafeEqual(given, secret!);
	if (!fromCron && !(await getProviderId()) && !(await getOfficerOffice())) return Response.json({ error: "Not allowed" }, { status: 401 });

	const minutes = Math.max(1, Number(process.env.FOLLOWUP_MINUTES) || 2880);
	const [nudged, chased] = await Promise.all([nudgeStuckRequests(minutes, MINIAPPS), chaseReports(minutes)]);
	return Response.json({ ok: true, minutes, nudged, chased });
}
