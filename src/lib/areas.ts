// Area lookup for every job: turn what people type ("tanke", "gaa-akanbi", "offa garage road") into a known Ilorin area.
// Areas live in the Supabase areas table (seeded from supabase/seed/areas.csv). No geocoding service.

import { createClient } from "@supabase/supabase-js";
import { requireEnv } from "@/lib/env";
import { hitOf, loadPlaces, type Place, type PlaceHit } from "@/lib/places";

/** "landmark" is a place from the places layer that has its own point but no mapped area close by. */
export type AreaKind = "area" | "market" | "ward" | "landmark";

export type Area = {
	name: string;
	lga: string | null;
	lat: number | null;
	lng: number | null;
	kind: AreaKind;
	aliases: string[];
	/** Set when the person named a landmark: the area is the landmark's nearest mapped area, the point the landmark's own. */
	place?: PlaceHit;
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

/** The best area named in the text, by area name, alias or a landmark from the places layer, or null. */
export async function matchArea(text: string): Promise<Area | null> {
	const [areas, places] = await Promise.all([loadAreas(), loadPlaces()]);
	return findArea(text, areas, places);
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

const KIND_RANK: Record<AreaKind, number> = { area: 0, market: 1, ward: 2, landmark: 3 };

type Named = { name: string; aliases: string[] };
type Match<T> = { item: T; score: number; at: number; end: number };

/** Whole-text or whole-word match: the whole text scores 1000, otherwise the length of the name found. */
function bestExact<T extends Named>(input: string, items: T[], rank: (item: T) => number): Match<T> | null {
	const compact = input.replace(/ /g, "");
	const padded = ` ${input} `;
	let best: Match<T> | null = null;
	const consider = (m: Match<T>) => {
		if (!best || m.score > best.score || (m.score === best.score && (m.at < best.at || (m.at === best.at && rank(m.item) < rank(best.item))))) best = m;
	};
	for (const item of items) {
		for (const label of [item.name, ...item.aliases]) {
			const term = normalise(label);
			if (!term) continue;
			if (term.replace(/ /g, "") === compact) consider({ item, score: 1000, at: 0, end: input.length });
			else {
				const at = padded.indexOf(` ${term} `);
				if (at >= 0) consider({ item, score: term.length, at, end: at + term.length });
			}
		}
	}
	return best;
}

/** One typo in a word or pair of words, for names of at least minLength letters. */
function bestFuzzy<T extends Named>(input: string, items: T[], rank: (item: T) => number, minLength: number): T | null {
	const words = input.split(" ");
	const chunks = [...words, ...words.slice(1).map((w, i) => `${words[i]}${w}`)].filter((c) => c.length >= minLength);
	let best: { item: T; score: number; at: number } | null = null;
	for (const item of items) {
		for (const label of [item.name, ...item.aliases]) {
			const term = normalise(label).replace(/ /g, "");
			if (term.length < minLength) continue;
			const at = chunks.findIndex((c) => withinOneEdit(c, term));
			if (at < 0) continue;
			if (!best || term.length > best.score || (term.length === best.score && (at < best.at || (at === best.at && rank(item) < rank(best.item))))) {
				best = { item, score: term.length, at };
			}
		}
	}
	return best ? (best as { item: T }).item : null;
}

/** A landmark as an area: its nearest mapped area with the landmark's own point, or itself when no area is close. Null if it can't be placed. */
function areaOfPlace(place: Place, areas: Area[]): Area | null {
	const area = place.nearest_area ? areas.find((a) => a.name === place.nearest_area) : undefined;
	if (area) return { ...area, lat: place.lat ?? area.lat, lng: place.lng ?? area.lng, place: hitOf(place) };
	if (place.lat == null || place.lng == null) return null;
	return { name: place.name, lga: null, lat: place.lat, lng: place.lng, kind: "landmark", aliases: place.aliases, place: hitOf(place) };
}

/** The landmark from the places layer named in the text (whole words, no typos), placed or not, or null. */
export function findPlaceMention(text: string, places: Place[]): Place | null {
	const input = normalise(text);
	return input ? (bestExact(input, places, () => 0)?.item ?? null) : null;
}

/**
 * Pure matcher, so it can be tested without the database.
 * 1. The whole text is a name or alias (spaces ignored, so "gaaakanbi" works).
 * 2. Otherwise the longest name or alias found as whole words inside the text ("pothole for offa garage road").
 * 3. Otherwise one typo in a word or pair of words of five letters or more ("tankee", "ojaoba").
 * Ties go to the name mentioned first, then to everyday areas over markets over wards.
 *
 * Landmarks from the places layer ("behind Kwara Poly", "Tipper Garage") are matched the same way and resolve to
 * their nearest mapped area. When the text names both an area and a landmark: if the two names overlap
 * ("Sobi Hill", "Ipata Oloje") the longer one wins; if they are apart ("Shoprite side for Tanke") the area the
 * person named wins, and the landmark only sharpens the point when it belongs to that area. A landmark that
 * can't be placed never hides an area. Typos in landmark names need seven letters or more.
 */
export function findArea(text: string, areas: Area[], places: Place[] = []): Area | null {
	const input = normalise(text);
	if (!input) return null;

	const a = bestExact(input, areas, (x) => KIND_RANK[x.kind]);
	const p = places.length ? bestExact(input, places, () => 0) : null;
	const viaPlace = p ? areaOfPlace(p.item, areas) : null;
	if (a && p) {
		const overlap = p.at < a.end && a.at < p.end;
		if (overlap) return p.score > a.score && viaPlace ? viaPlace : a.item;
		return viaPlace && viaPlace.name === a.item.name ? viaPlace : a.item;
	}
	if (a) return a.item;
	if (viaPlace) return viaPlace;

	const fuzzyArea = bestFuzzy(input, areas, (x) => KIND_RANK[x.kind], 5);
	if (fuzzyArea) return fuzzyArea;
	const fuzzyPlace = bestFuzzy(input, places, () => 0, 7);
	return fuzzyPlace ? areaOfPlace(fuzzyPlace, areas) : null;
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
