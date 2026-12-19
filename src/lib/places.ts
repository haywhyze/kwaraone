// Places layer: local place names (junctions, bus stops, schools, mosques, churches, estates) on top of the
// mapped areas. Rows live in the Supabase place_aliases table (seeded from supabase/seed/places.json), each with
// its source, the date it was checked and a confidence. The matcher that uses them is findArea in lib/areas.ts.

import { createClient } from "@supabase/supabase-js";
import { requireEnv } from "@/lib/env";

export type Confidence = "high" | "medium" | "low";

export type Place = {
	name: string;
	aliases: string[];
	kind: string;
	lat: number | null;
	lng: number | null;
	/** The mapped area it resolves to, or null when none is close or known. */
	nearest_area: string | null;
	confidence: Confidence;
	source_url: string | null;
	checked_on: string | null;
};

/** What a matched area carries when the person named a landmark and not the area itself. */
export type PlaceHit = Pick<Place, "name" | "kind" | "confidence" | "nearest_area" | "source_url" | "checked_on">;

const CACHE_MS = 10 * 60 * 1000;
const RETRY_MS = 60 * 1000;
let cache: { places: Place[]; until: number } | null = null;

/**
 * All place names, cached for ten minutes. Area lookup must keep working without them, so a failed
 * load is logged and counts as no places (tried again after a minute).
 */
export async function loadPlaces(): Promise<Place[]> {
	if (cache && Date.now() < cache.until) return cache.places;
	try {
		const supabase = createClient(
			requireEnv("SUPABASE_URL", process.env.SUPABASE_URL),
			requireEnv("SUPABASE_ANON_KEY", process.env.SUPABASE_ANON_KEY),
			{ auth: { persistSession: false } },
		);
		const { data, error } = await supabase
			.from("place_aliases")
			.select("name, aliases, kind, lat, lng, nearest_area, confidence, source_url, checked_on");
		if (error) throw new Error(error.message);
		cache = { places: data as Place[], until: Date.now() + CACHE_MS };
	} catch (err) {
		console.error("places: couldn't load place_aliases", err);
		cache = { places: [], until: Date.now() + RETRY_MS };
	}
	return cache.places;
}

export const hitOf = (p: Place): PlaceHit => ({
	name: p.name,
	kind: p.kind,
	confidence: p.confidence,
	nearest_area: p.nearest_area,
	source_url: p.source_url,
	checked_on: p.checked_on,
});

function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
	const rad = Math.PI / 180;
	const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
	const y = (b.lat - a.lat) * rad;
	return Math.sqrt(x * x + y * y) * 6371;
}

/** Well-placed landmarks (high confidence) within a kilometre of a point, nearest first, for "near X" in replies. */
export function landmarksNear(point: { lat: number | null; lng: number | null }, places: Place[], limit = 3, skip?: string): string[] {
	if (point.lat == null || point.lng == null) return [];
	const here = { lat: point.lat, lng: point.lng };
	return places
		.filter((p) => p.confidence === "high" && p.lat != null && p.lng != null && p.name !== skip)
		.map((p) => ({ name: p.name, d: km(here, { lat: p.lat!, lng: p.lng! }) }))
		.filter((p) => p.d <= 1)
		.sort((a, b) => a.d - b.d)
		.slice(0, limit)
		.map((p) => p.name);
}
