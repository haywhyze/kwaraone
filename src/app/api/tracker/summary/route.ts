import { asLga, getWeekSummary } from "@/lib/tracker";

// "This week" summary for one local government, written from that week's rows and cached an hour
// in tracker_summaries, so a page view costs at most one model call per local government per hour.
export async function GET(request: Request) {
	const lga = asLga(new URL(request.url).searchParams.get("lga"));
	if (!lga) return Response.json({ error: "Unknown local government." }, { status: 400 });
	try {
		return Response.json(await getWeekSummary(lga), { headers: { "Cache-Control": "public, max-age=300" } });
	} catch (err) {
		console.error("tracker summary failed", err);
		return Response.json({ lga, summary: null }, { status: 500 });
	}
}
