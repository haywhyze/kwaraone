import "server-only";

import { bestGuide } from "@/lib/guides";
import { isUrgent } from "@/lib/health";
import { matchArea } from "@/lib/areas";
import { sayLine } from "@/lib/sample-label";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Job 11: government offices and emergency numbers.
// Offices are OpenStreetMap features (listings job 'offices', supabase/seed/govoffices.csv), each with
// the words it handles. No phone numbers or hours for offices: OSM has none we trust.
// Emergency numbers: only numbers an official page lists, each with that page and the date it was checked.

export type OfficesInput = { query: string; area?: string; said?: string };
export type OfficesResult = { data: Record<string, unknown>; usedSample: boolean };

export type EmergencyNumber = { number: string; for: string; source_url: string; checked_on: string; published?: string; only_when?: RegExp };

/** Official numbers only, each with the official page that lists it. Add a number here only with such a page. */
export const EMERGENCY_NUMBERS: EmergencyNumber[] = [
	{
		number: "112",
		for: "National emergency number: police, fire service, ambulance and road safety; free from any network",
		source_url: "https://www.ncc.gov.ng/node/1397",
		checked_on: "2026-12-19",
	},
	{
		number: "0703 206 9501 or 0812 527 5046",
		for: "Kwara State Police Command hotline, from a Police Command statement of 5 June 2025 (may have changed)",
		source_url: "https://kwarastate.gov.ng/press_releases/the-kwara-police-command-%e2%80%8e/",
		checked_on: "2026-12-19",
		published: "2025-06-05",
		only_when: /\b(police|robber\w*|thie[fv]\w*|theft|stolen|kidnap\w*|attack\w*|fight\w*|security|armed|cult\w*)\b/i,
	},
];

type OfficeRow = {
	title: string;
	area: string;
	lat: number | null;
	lng: number | null;
	attrs: { street: string | null; osm_ref: string; handles: string[]; guide: string | null };
	source: string | null;
	observed_on: string | null;
};

type GuideRow = { topic: string; keywords: string[]; where_to_go: string | null; source_url: string | null; checked_on: string | null };

function words(text: string): string[] {
	return text
		.toLowerCase()
		.replace(/['’]/g, "")
		.replace(/[^a-z0-9]+/g, " ")
		.split(" ")
		.filter(Boolean)
		.map((w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w));
}

/** Each handle whose words all appear scores its word count. */
function score(asked: Set<string>, handles: string[]): number {
	let s = 0;
	for (const h of handles) {
		const hw = words(h);
		if (hw.length && hw.every((w) => asked.has(w))) s += hw.length;
	}
	return s;
}

/** Asking for an emergency number or line, or describing an emergency. */
export function wantsEmergency(text: string): boolean {
	return (
		isUrgent(text) ||
		/\b(fire|fire ?service|fire ?fighters?|burning|dey burn|ambulance|emergency|112|rescue|robbers?|armed|kidnap\w*|help line|helpline)\b/i.test(text) ||
		/\b(number|line|call)\b.*\b(police|fire|ambulance|emergency)\b|\b(police|fire|ambulance|emergency)\b.*\b(number|line|call)\b/i.test(text)
	);
}

function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
	const r = Math.PI / 180;
	const x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r);
	const y = (b.lat - a.lat) * r;
	return Math.round(Math.sqrt(x * x + y * y) * 6371 * 10) / 10;
}

async function logDemand(text: string) {
	const { error } = await createSupabaseAdminClient().from("demand").insert({ job: "offices", text: text.slice(0, 500) });
	if (error) console.error("offices: log demand failed", error.message);
}

function emergencyBlock(text: string) {
	const numbers = EMERGENCY_NUMBERS.filter((n) => !n.only_when || n.only_when.test(text));
	return {
		numbers: numbers.map((n) => ({ number: n.number, for: n.for })),
		say: numbers
			.map((n) => `${n.number === "112" ? "Emergency number 112" : `Police hotline ${n.number}`}: source ${n.source_url}${n.published ? `, published ${n.published}` : ""}, checked ${n.checked_on}.`)
			.join(" "),
	};
}

export async function findOffices(input: OfficesInput): Promise<OfficesResult> {
	const asked = [input.query, input.area].filter(Boolean).join(" ");
	const urgent = wantsEmergency(`${asked} ${input.said ?? ""}`);
	const askedWords = new Set(words(`${asked} ${input.said ?? ""}`));

	const supabase = await createSupabaseServerClient();
	const [{ data: offices, error }, { data: guides, error: gErr }] = await Promise.all([
		supabase.from("listings").select("title, area, lat, lng, attrs, source, observed_on").eq("job", "offices"),
		supabase.from("guides").select("topic, keywords, where_to_go, source_url, checked_on").eq("job", "howto"),
	]);
	if (error) throw error;
	if (gErr) throw gErr;

	const rows = (offices ?? []) as OfficeRow[];
	const scored = rows.map((r) => ({ r, s: score(askedWords, r.attrs.handles ?? []) })).filter((x) => x.s > 0);
	const top = scored.length ? Math.max(...scored.map((x) => x.s)) : 0;
	let matches = scored.filter((x) => x.s === top).map((x) => x.r);

	// Nearest first when they gave an area with a map point.
	const place = input.area ? await matchArea(input.area) : null;
	const here = place?.lat != null && place?.lng != null ? { lat: place.lat, lng: place.lng } : null;
	const withDistance = matches.map((r) => ({ r, d: here && r.lat != null && r.lng != null ? km(here, { lat: r.lat, lng: r.lng }) : null }));
	if (here) withDistance.sort((a, b) => (a.d ?? 1e9) - (b.d ?? 1e9));
	matches = withDistance.map((x) => x.r);

	const guideList = (guides ?? []) as GuideRow[];
	const guideTopic = matches.find((r) => r.attrs.guide)?.attrs.guide;
	const guide = (guideTopic ? guideList.find((g) => g.topic === guideTopic) : null) ?? bestGuide(asked, guideList);

	const emergency = urgent ? { emergency: emergencyBlock(`${asked} ${input.said ?? ""}`) } : {};
	const guideBlock = guide
		? {
				guide: {
					topic: guide.topic,
					where_to_go: guide.where_to_go,
					how: "Ask me for the steps (the how-to guide) if they want them.",
					say: sayLine("guide", { is_sample: false, source: guide.source_url, observed_on: guide.checked_on }),
				},
			}
		: {};

	const offices_found = withDistance.slice(0, 4).map(({ r, d }) => ({
		name: r.title,
		...(r.attrs.street ? { street: r.attrs.street } : {}),
		...(d != null ? { distance_km: d, from: place!.name } : {}),
	}));
	const osmSay = matches.length ? `Source: OpenStreetMap contributors, taken on ${matches[0]!.observed_on ?? "2026-12-19"}.` : null;

	const rules =
		"Never give a phone number except the emergency numbers in this result, and never an office phone number or opening hours (none are on file). Never ask for a NIN, BVN or any ID number. Don't write the source lines yourself; they are added to the end of your reply.";

	if (!matches.length && !guide) {
		if (!urgent) await logDemand(asked);
		return {
			data: {
				ok: true,
				found: false,
				...emergency,
				offices_we_have: rows.map((r) => r.title),
				message:
					(urgent ? "Emergency first: give 112 in the first line, and say to go to the nearest hospital if someone is hurt. " : "No office for this on file. Say so plainly, and name a few offices you do have. Demand is already logged; don't call log_demand. ") + rules,
			},
			usedSample: false,
		};
	}

	return {
		data: {
			ok: true,
			found: true,
			...emergency,
			offices: offices_found,
			...(matches.length ? {} : { no_office_on_map: "No office for this on the map yet; the guide says where to go." }),
			...guideBlock,
			...(osmSay ? { say: osmSay } : {}),
			message:
				(urgent ? "Emergency first: put 112 in the first line, then the office. Keep it short. " : "") +
				"Give each office's name and street (and distance if given); with no street, say it is on the KwaraOne map. Say once, in one short line, that hours and phone numbers are not on file, so confirm before going. If there's a guide, give where_to_go in one line and offer the step-by-step guide. " +
				rules,
		},
		usedSample: false,
	};
}
