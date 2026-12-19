import "server-only";

import { loadAreas } from "@/lib/areas";
import { loadPlaces } from "@/lib/places";
import { planRoute, routeFeedback, type FareInput } from "@/lib/route-planner";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { FareRow } from "@/lib/transit";

export const FEEDBACK_JOB = "route_feedback";

export async function lookupFare(input: FareInput) {
	const supabase = await createSupabaseServerClient();
	const [areas, places, { data, error }] = await Promise.all([
		loadAreas(),
		loadPlaces(),
		supabase.from("listings")
			.select("price_min, price_max, attrs, source, observed_on, is_sample")
			.eq("job", "fares")
			.order("observed_on", { ascending: false, nullsFirst: false }),
	]);
	if (error) throw error;
	const result = planRoute(input, (data ?? []) as FareRow[], areas, places);
	if (result.missing) {
		const { error } = await createSupabaseAdminClient().from("demand").insert({ job: "fares", text: input.query.slice(0, 500) });
		if (error) console.error("fares: log demand failed", error.message);
	}
	return result;
}

// The private demand table already accepts a job and text. Keep votes under
// their own key so they never inflate the unanswered-request counts.
export async function recordRouteFeedback(previous: string, answer: string, yoruba = false) {
	const feedback = routeFeedback(previous, answer);
	if (!feedback) return null;
	const { error } = await createSupabaseAdminClient().from("demand").insert({
		job: FEEDBACK_JOB, text: `${feedback.vote} | ${feedback.route}`,
	});
	if (error) {
		console.error("fares: feedback failed", error.message);
		return yoruba ? "Mi ò lè fi ìdáhùn yín pamọ́. Ẹ tún gbìyànjú." : "I couldn't save your feedback. Please try again.";
	}
	if (yoruba) return feedback.vote === "yes" ? "Ẹ ṣé fún ìmúdájú náà." : "Ẹ ṣé. Mo ti samisi ọ̀nà yìí fún àyẹ̀wò.";
	return feedback.vote === "yes" ? "Thanks for confirming the route." : "Thanks. I've marked this route for review.";
}
