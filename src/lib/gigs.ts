import "server-only";

import { matchArea } from "@/lib/areas";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// Weekend gigs for students (job 'gigs'): the weekend category of the job board. It shows
//  - the made-up sample gigs below (kept in code, so this job needs no database change), and
//  - job-board posts (listings, job 'jobs') that say weekend, Saturday or Sunday,
// and leaves out anything that mentions night work. Every sample gig is daytime, in a public place,
// with other people around. The job never asks for age, school or any ID.

export type GigResult = { data: Record<string, unknown>; usedSample: boolean };

type Gig = {
	work: string;
	kind: "tutoring" | "events" | "shop help";
	with: string;
	area: string;
	when: string;
	pay: string;
	how_to_apply: string;
	posted: string;
	is_sample: boolean;
};

const WRITTEN = "2026-12-19";

/** Made-up gigs: the businesses and people do not exist, and there are no phone numbers. */
export const SAMPLE_GIGS: Gig[] = [
	{ work: "Primary maths lesson teacher", kind: "tutoring", with: "Bright Steps Lesson Centre (sample)", area: "Tanke", when: "Saturday, 10am to 1pm", pay: "₦3,000 a session", how_to_apply: "Visit the centre on a weekday afternoon and ask for the coordinator (sample)" },
	{ work: "JSS English tutor for a small group", kind: "tutoring", with: "Sunrise Tutorial Centre (sample)", area: "Fate", when: "Sunday, 2pm to 5pm", pay: "₦3,000 a session", how_to_apply: "Drop a one-page CV at the centre's front desk (sample)" },
	{ work: "Event usher, in a team of six", kind: "events", with: "Golden Hall Events (sample)", area: "GRA", when: "Saturday, 11am to 5pm", pay: "₦5,000 for the day, with lunch", how_to_apply: "Come to the hall office on Thursday by 4pm for a short briefing (sample)" },
	{ work: "Event set-up crew (chairs and canopies)", kind: "events", with: "Royal Canopy Rentals (sample)", area: "Challenge", when: "Saturday, 8am to 12 noon", pay: "₦4,000 for the morning", how_to_apply: "Ask for the supervisor at the shop on Friday morning (sample)" },
	{ work: "Shop help at a provisions store", kind: "shop help", with: "Alafia Provisions (sample)", area: "Taiwo", when: "Saturday, 9am to 4pm", pay: "₦3,500 a day", how_to_apply: "Walk in during the week and ask for the shop owner (sample)" },
	{ work: "Bookshop sales help", kind: "shop help", with: "Campus Corner Books (sample)", area: "Unity", when: "Saturday, 10am to 5pm", pay: "₦3,500 a day", how_to_apply: "Walk in on a weekday and ask for the manager (sample)" },
].map((g) => ({ ...g, posted: WRITTEN, is_sample: true }) as Gig);

const KIND_WORDS: [Gig["kind"], RegExp][] = [
	["tutoring", /\b(tutor\w*|teach\w*|lesson|lessons|home lesson|coaching)\b/i],
	["events", /\b(event|events|usher\w*|party|parties|wedding|owambe|canopy|decor\w*|hall)\b/i],
	["shop help", /\b(shop|store|sales|sell|selling|attendant|bookshop|supermarket|provision\w*)\b/i],
];

const WEEKEND = /\b(weekend|weekends|saturday|saturdays|sunday|sundays)\b/i;
const NIGHT = /\b(night|overnight|midnight|club|bar|lounge)\b/i;

export const GIG_SAFETY_LINE = "Never pay money to get a gig. Go with a friend the first time, and tell someone at home where you will be.";

function labelLine(rows: Gig[]): string {
	const samples = rows.filter((r) => r.is_sample);
	const others = rows.filter((r) => !r.is_sample);
	const latest = (rs: Gig[]) => rs.map((r) => r.posted).sort().at(-1) || "undated";
	const line = !others.length
		? `${samples.length === 1 ? "This is a sample gig" : "These are sample gigs"}, not from real employers (source: sample, written ${latest(samples)}).`
		: !samples.length
			? `Posted by employers on KwaraOne, latest on ${latest(others)}; KwaraOne has not checked them.`
			: `Gigs marked (sample) are sample data, not from real employers (written ${latest(samples)}); the others were posted by employers on KwaraOne, latest on ${latest(others)}, and KwaraOne has not checked them.`;
	return `${line}\n${GIG_SAFETY_LINE}`;
}

/** Job-board posts that are weekend work and say nothing about nights. */
async function boardGigs(): Promise<Gig[]> {
	const { data, error } = await createSupabaseAdminClient()
		.from("listings")
		.select("title, area, attrs, observed_on, is_sample")
		.eq("job", "jobs")
		.order("created_at", { ascending: false })
		.limit(200);
	if (error) {
		console.error("gigs: job board read failed", error.message);
		return [];
	}
	return (data ?? [])
		.map((r) => ({ r, text: [r.title, ...Object.values((r.attrs ?? {}) as Record<string, string>)].join(" ") }))
		.filter(({ text }) => WEEKEND.test(text) && !NIGHT.test(text))
		.map(({ r, text }) => {
			const attrs = (r.attrs ?? {}) as Record<string, string>;
			return {
				work: r.title as string,
				kind: KIND_WORDS.find(([, re]) => re.test(text))?.[0] ?? "shop help",
				with: attrs.employer ?? "employer not named",
				area: (r.area as string | null) ?? "area not given",
				when: "weekend; ask the employer for the hours",
				pay: attrs.pay ?? "pay not given",
				how_to_apply: attrs.how_to_apply ?? "not given",
				posted: (r.observed_on as string | null) ?? "",
				is_sample: Boolean(r.is_sample),
			} satisfies Gig;
		});
}

export async function findGigs(input: { query: string; area?: string; said?: string }): Promise<GigResult> {
	const asked = [input.query, input.said].filter(Boolean).join(" ");
	const kinds = KIND_WORDS.filter(([, re]) => re.test(asked)).map(([k]) => k);
	const place = (await matchArea(input.area ?? "")) ?? (await matchArea(input.query));
	const all = [...(await boardGigs()), ...SAMPLE_GIGS];

	let rows = kinds.length ? all.filter((g) => kinds.includes(g.kind)) : all;
	let note: string | undefined;
	if (place && place.name !== "Ilorin") {
		const there = rows.filter((g) => g.area === place.name);
		if (there.length) rows = there;
		else note = `No weekend gig listed in ${place.name}. These are in other parts of Ilorin; say that first.`;
	}
	const shown = rows.slice(0, 5);
	return {
		data: {
			ok: true,
			found: true,
			category: "weekend gigs for students (job board)",
			...(kinds.length ? { kind: kinds } : { kinds_we_have: ["tutoring", "events", "shop help"] }),
			near: place?.name ?? null,
			...(note ? { note } : {}),
			gigs: shown.map(({ kind, ...g }) => ({ ...g, kind })),
			say: labelLine(shown),
			message:
				"For each gig: the work, who it is with, area, day and hours, pay and how to apply. Put (sample) after each sample gig's name if the name doesn't already say it. Never ask the person's age, school, level or any ID. End with the say line word for word; don't add a warning of your own.",
		},
		usedSample: shown.some((g) => g.is_sample),
	};
}
