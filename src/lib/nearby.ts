import "server-only";

import { matchArea } from "@/lib/areas";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Nearest-places lookups that share one shape: rows in listings under the job's id (title = name,
// attrs.kind), loaded once from OpenStreetMap through scripts/import-nearby.ts and
// supabase/seed/<job>.csv. Each gives the nearest five to the matched area, with distance, and the
// OpenStreetMap source line. OpenStreetMap has no fees, prices, stock or times for these places, so
// each job's rules tell the agent never to state one.

type PlaceRow = {
	title: string;
	area: string | null;
	lat: number;
	lng: number;
	attrs: { kind: string; street?: string; osm_ref?: string };
	source: string | null;
	observed_on: string | null;
};

export type NearbyInput = { query: string; area?: string; said?: string };
export type NearbyResult = { data: Record<string, unknown>; usedSample: boolean };

type NearbyJob = {
	/** What one place is called, per stored kind. */
	labels: Record<string, string>;
	/** The stored kinds a question asks for; null = every kind. */
	toKinds: (text: string) => string[] | null;
	/** What KwaraOne doesn't know about these places and must never state. */
	rules: string;
	/** An extra line for the agent about the result, if any. */
	note?: (kinds: string[] | null) => string | undefined;
};

const SCHOOL_RULES =
	"KwaraOne has no school fees, ratings, results, admission dates or phone numbers for these schools. Never state or guess one, and never say a school is good, bad or better than another; say to ask at the school.";

export const NEARBY_JOBS: Record<string, NearbyJob> = {
	schools: {
		labels: { primary: "primary school", secondary: "secondary school", tertiary: "tertiary institution", school: "school (level not stated)" },
		toKinds: (text) => {
			const t = text.toLowerCase();
			const kinds: string[] = [];
			if (/\b(primary|pry|nursery|basic school|kindergarten|creche|pikin school|small pikin)\b/.test(t)) kinds.push("primary");
			if (/\b(secondary|high school|grammar|college|jss|sss?|junior sec|senior sec)\b/.test(t) && !/\bcollege of\b/.test(t)) kinds.push("secondary");
			if (/\b(universit\w*|uni|polytechnic|poly|college of|tertiary|higher institution|nce)\b/.test(t)) kinds.push("tertiary");
			return kinds.length ? kinds : null;
		},
		rules: SCHOOL_RULES,
		note: () =>
			"OpenStreetMap doesn't tag school levels in Ilorin, so primary, secondary or tertiary is read from each school's name. A school whose name doesn't say its level is listed only when no level was asked for. The list is not complete.",
	},
};

NEARBY_JOBS.fuel = {
	labels: { fuel: "filling station" },
	toKinds: () => null,
	rules:
		"KwaraOne can't see whether a station has fuel, is open, has a queue, or what its pump price is today. Never say or suggest that a station has fuel or is selling, and never state or guess a price, an opening time or a phone number. Say plainly, once, that KwaraOne can't see fuel availability or today's pump price, so they should ask someone nearby or check at the station (don't tell them to call: KwaraOne has no phone numbers).",
	note: () => "The list comes from OpenStreetMap and is not complete: a station can be missing, closed or renamed.",
};

export const isNearbyJob = (job: string) => job in NEARBY_JOBS;

function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
	const r = Math.PI / 180;
	const x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r);
	const y = (b.lat - a.lat) * r;
	return Math.round(Math.sqrt(x * x + y * y) * 6371 * 10) / 10;
}

async function logDemand(job: string, text: string) {
	const { error } = await createSupabaseAdminClient().from("demand").insert({ job, text: text.slice(0, 500) });
	if (error) console.error(`${job}: log demand failed`, error.message);
}

export async function findNearby(job: string, input: NearbyInput): Promise<NearbyResult> {
	const config = NEARBY_JOBS[job]!;
	const asked = [input.query, input.area].filter(Boolean).join(" near ");
	const kinds = config.toKinds(asked) ?? (input.said ? config.toKinds(input.said) : null);
	const place = (input.area ? await matchArea(input.area) : null) ?? (await matchArea(input.query)) ?? (input.said ? await matchArea(input.said) : null);
	if (!place) {
		return { data: { ok: true, found: false, message: `Ask which area of Ilorin they are in, or the nearest junction or landmark. ${config.rules}` }, usedSample: false };
	}
	if (place.lat == null || place.lng == null) {
		await logDemand(job, asked);
		return {
			data: { ok: true, found: false, area: place.name, message: `KwaraOne doesn't have a map point for ${place.name} yet. Ask for a nearby junction or everyday area name. Demand is already logged; don't call log_demand.` },
			usedSample: false,
		};
	}
	const here = { lat: place.lat, lng: place.lng };

	const supabase = await createSupabaseServerClient();
	const { data, error } = await supabase.from("listings").select("title, area, lat, lng, attrs, source, observed_on").eq("job", job).not("lat", "is", null);
	if (error) throw error;
	const nearest = ((data ?? []) as PlaceRow[])
		.filter((r) => !kinds || kinds.includes(r.attrs.kind))
		.map((r) => ({ ...r, distance_km: km(here, r) }))
		.sort((a, b) => a.distance_km - b.distance_km)
		.slice(0, 5);
	const what = kinds ? kinds.map((k) => config.labels[k] ?? k).join(" or ") : "any kind";

	if (!nearest.length) {
		await logDemand(job, asked);
		return { data: { ok: true, found: false, area: place.name, message: `None (${what}) on the map yet. Say so plainly. Demand is already logged; don't call log_demand.` }, usedSample: false };
	}
	const latest = nearest.map((r) => r.observed_on ?? "").sort().at(-1) || "an unknown date";
	const note = config.note?.(kinds);

	return {
		data: {
			ok: true,
			found: true,
			area: place.name,
			asked_for: what,
			places: nearest.map((r) => ({
				name: r.title,
				kind: config.labels[r.attrs.kind] ?? r.attrs.kind,
				distance_km: r.distance_km,
				near: r.area,
				...(r.attrs.street ? { street: r.attrs.street } : {}),
			})),
			...(note ? { note } : {}),
			message:
				`Give the places nearest first: name, distance in km from ${place.name}, and the street if there is one. ${config.rules} ` +
				"Say once, briefly, that KwaraOne hasn't visited these places, so they should ask locally before going. Don't write the source line yourself; it is added to the end of your reply.",
			say: `Source: OpenStreetMap contributors, taken on ${latest}.`,
		},
		usedSample: false,
	};
}
