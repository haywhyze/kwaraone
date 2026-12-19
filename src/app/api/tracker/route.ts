import { getTrackerStats } from "@/lib/tracker";

// Public report tracker counts per local government. Counts and categories only: no summaries
// of residents' words, no offices, nothing from report_private.
export async function GET() {
	try {
		return Response.json(await getTrackerStats(), { headers: { "Cache-Control": "public, max-age=60" } });
	} catch (err) {
		console.error("tracker failed", err);
		return Response.json({ error: "Couldn't load the tracker." }, { status: 500 });
	}
}
