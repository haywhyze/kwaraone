// Area lookup for every job: turn what people type ("tanke", "gaa-akanbi", "offa garage road") into a known Ilorin area.
// Areas live in the Supabase areas table (seeded from supabase/seed/areas.csv). No geocoding service.

import { createClient } from "@supabase/supabase-js";
import { requireEnv } from "@/lib/env";

export type AreaKind = "area" | "market" | "ward";

export type Area = {
	name: string;
	lga: string | null;
	lat: number | null;
	lng: number | null;
	kind: AreaKind;
	aliases: string[];
};

const CACHE_MS = 10 * 60 * 1000;
let cache: { areas: Area[]; at: number } | null = null;

/** All areas, cached for ten minutes. Uses the anon key, so it works on the server and in the browser. */
export async function loadAreas(): Promise<Area[]> {
	if (cache && Date.now() - cache.at < CACHE_MS) return cache.areas;
	const supabase = createClient(
		requireEnv("SUPABASE_URL", process.env.SUPABASE_URL),
		requireEnv("SUPABASE_ANON_KEY", process.env.SUPABASE_ANON_KEY),
		{ auth: { persistSession: false } },
	);
	const { data, error } = await supabase.from("areas").select("name, lga, lat, lng, kind, aliases");
	if (error) throw new Error(`Couldn't load areas: ${error.message}`);
	cache = { areas: data as Area[], at: Date.now() };
	return cache.areas;
}

/** The best area named in the text, by name or alias, or null. */
export async function matchArea(text: string): Promise<Area | null> {
	return findArea(text, await loadAreas());
}

/** "Gaa-Akanbi's" -> "gaa akanbi". */
export function normalise(text: string): string {
	return text
		.toLowerCase()
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "") // drop tone marks: Ìlọrin -> ilorin
		.replace(/['’]s\b/g, "")
		.replace(/[^a-z0-9]+/g, " ")
		.trim();
}

const KIND_RANK: Record<AreaKind, number> = { area: 0, market: 1, ward: 2 };

/**
 * Pure matcher, so it can be tested without the database.
 * 1. The whole text is a name or alias (spaces ignored, so "gaaakanbi" works).
 * 2. Otherwise the longest name or alias found as whole words inside the text ("pothole for offa garage road").
 * 3. Otherwise one typo in a word or pair of words of five letters or more ("tankee", "ojaoba").
 * Ties go to the name mentioned first, then to everyday areas over markets over wards.
 */
export function findArea(text: string, areas: Area[]): Area | null {
	const input = normalise(text);
	if (!input) return null;
	const compact = input.replace(/ /g, "");
	const padded = ` ${input} `;

	let best: { area: Area; score: number; at: number } | null = null;
	const consider = (area: Area, score: number, at = 0) => {
		const b = best as { area: Area; score: number; at: number } | null;
		if (
			!b ||
			score > b.score ||
			(score === b.score && (at < b.at || (at === b.at && KIND_RANK[area.kind] < KIND_RANK[b.area.kind])))
		) {
			best = { area, score, at };
		}
	};

	for (const area of areas) {
		for (const label of [area.name, ...area.aliases]) {
			const term = normalise(label);
			if (!term) continue;
			if (term.replace(/ /g, "") === compact) consider(area, 1000);
			else if (padded.includes(` ${term} `)) consider(area, term.length, padded.indexOf(` ${term} `));
		}
	}
	if (best) return (best as { area: Area }).area;

	const words = input.split(" ");
	const chunks = [...words, ...words.slice(1).map((w, i) => `${words[i]}${w}`)].filter((c) => c.length >= 5);
	for (const area of areas) {
		for (const label of [area.name, ...area.aliases]) {
			const term = normalise(label).replace(/ /g, "");
			if (term.length < 5) continue;
			const at = chunks.findIndex((c) => withinOneEdit(c, term));
			if (at >= 0) consider(area, term.length, at);
		}
	}
	return best ? (best as { area: Area }).area : null;
}

function withinOneEdit(a: string, b: string): boolean {
	if (Math.abs(a.length - b.length) > 1) return false;
	let i = 0;
	let j = 0;
	let edits = 0;
	while (i < a.length && j < b.length) {
		if (a[i] === b[j]) {
			i++;
			j++;
			continue;
		}
		if (++edits > 1) return false;
		if (a.length > b.length) i++;
		else if (a.length < b.length) j++;
		else {
			i++;
			j++;
		}
	}
	return edits + (a.length - i) + (b.length - j) <= 1;
}
