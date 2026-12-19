import { FEEDBACK_JOB } from "@/lib/fares";
import { getJob, isLive } from "@/lib/jobs";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// What people asked KwaraOne for that it couldn't answer yet, per job, over the last 30 days.
// Counts only: the words people typed stay private.
const DAYS = 30;

export async function GET() {
	const checkedAt = new Date();
	const since = new Date(checkedAt.getTime() - DAYS * 86_400_000).toISOString();
	const { data, error } = await createSupabaseAdminClient().from("demand").select("job").neq("job", FEEDBACK_JOB).gte("created_at", since).limit(10000);
	if (error) {
		console.error("demand failed", error);
		return Response.json({ error: "Couldn't load requests." }, { status: 500 });
	}
	const counts = new Map<string, number>();
	for (const r of data ?? []) counts.set(r.job, (counts.get(r.job) ?? 0) + 1);
	const jobs = [...counts.entries()]
		.map(([id, count]) => {
			const job = getJob(id);
			return { id, title: job?.title ?? "Something else", live: job ? isLive(job) : false, count };
		})
		.sort((a, b) => b.count - a.count || a.title.localeCompare(b.title));
	return Response.json({ days: DAYS, checkedAt: checkedAt.toISOString(), total: data?.length ?? 0, jobs }, { headers: { "Cache-Control": "public, max-age=300" } });
}
