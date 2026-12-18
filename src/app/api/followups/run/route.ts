import { MINIAPPS } from "@/lib/miniapps";
import { nudgeStuckRequests } from "@/lib/miniapp/server";
import { getProviderId } from "@/lib/session";

export const dynamic = "force-dynamic";

// Follow-ups (system design §7). Called every minute by the cron Worker with CRON_SECRET,
// by an open provider console every 30 seconds, and by its "Run follow-ups now" button.
// Mini-app part: requests stuck in one non-final state past FOLLOWUP_MINUTES get one
// 'nudge' event per state change (actor 'agent'). The provider sees it on their console and
// the resident on /req/[code]. The report chase is added here when the report loop lands.
export async function POST(request: Request) {
	const secret = process.env.CRON_SECRET;
	const auth = request.headers.get("authorization");
	const fromCron = Boolean(secret) && auth === `Bearer ${secret}`;
	if (!fromCron && !(await getProviderId())) return Response.json({ error: "Not allowed" }, { status: 401 });

	const minutes = Math.max(1, Number(process.env.FOLLOWUP_MINUTES) || 2);
	const nudged = await nudgeStuckRequests(minutes, MINIAPPS);
	return Response.json({ ok: true, minutes, nudged });
}
