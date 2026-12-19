// One-off: pulls mosques, churches and community halls in the Ilorin area from OpenStreetMap (one
// Overpass query) and writes supabase/seed/worship.csv. Commit the CSV; nothing in the app calls
// Overpass. Data © OpenStreetMap contributors, ODbL.
//   node scripts/import-worship.ts
// Keeps named places only. Never keeps phone numbers, service times or other details.
import { readFileSync, writeFileSync } from "node:fs";

const BBOX = "8.30,4.40,8.62,4.75"; // south, west, north, east: Ilorin and the towns around it
const QUERY = `[out:json][timeout:90];(nwr["amenity"~"^(place_of_worship|community_centre|events_venue|townhall)$"](${BBOX}););out center tags;`;
const MIRRORS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://overpass.private.coffee/api/interpreter"];

type Element = { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> };

const MOSQUE = /\b(mosque|masjid|central mosque)\b/i;
const CHURCH = /\b(church|chapel|cathedral|parish|ministr\w+|assembly|c\.?a\.?c|ecwa|baptist|anglican|catholic|c ?& ?s|umca)\b/i;

/** mosque, church or hall; null when OSM doesn't say and the name doesn't either. */
function kindOf(t: Record<string, string>): string | null {
	if (t.amenity !== "place_of_worship") return "hall";
	if (t.religion === "muslim") return "mosque";
	if (t.religion === "christian") return "church";
	if (t.religion) return null;
	if (MOSQUE.test(t.name ?? "")) return "mosque";
	if (CHURCH.test(t.name ?? "")) return "church";
	return null;
}

const ROAD = /\b(road|rd|street|st|way|avenue|ave|close|crescent|expressway)\b/i;
/** Many Ilorin names were imported as "Name, Street, Town, Nigeria": keep the name, and the street if there is one. */
function splitName(raw: string): { name: string; street: string } {
	const parts = raw.split(";")[0]!.split(",").map((p) => p.trim()).filter(Boolean);
	return { name: parts[0] ?? raw, street: parts.slice(1).find((p) => ROAD.test(p)) ?? "" };
}
/** A usable name: not a bare address ("7 Shonibare Crescent") and it says what the place is. */
function usable(name: string, kind: string): boolean {
	if (/^\d/.test(name)) return false;
	if (kind === "mosque") return MOSQUE.test(name);
	if (kind === "church") return CHURCH.test(name);
	return true;
}

async function fetchOverpass(): Promise<Element[]> {
	for (let attempt = 0; attempt < 6; attempt++) {
		const url = MIRRORS[attempt % MIRRORS.length]!;
		try {
			const res = await fetch(url, {
				method: "POST",
				headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "KwaraOne seed import (one-off)" },
				body: new URLSearchParams({ data: QUERY }),
			});
			const text = await res.text();
			if (res.ok && text.startsWith("{")) return (JSON.parse(text) as { elements: Element[] }).elements;
			console.error(`${url}: ${res.status} ${text.slice(0, 80).replace(/\s+/g, " ")}`);
		} catch (err) {
			console.error(`${url}: ${(err as Error).message}`);
		}
		await new Promise((r) => setTimeout(r, 5000 * 2 ** Math.min(attempt, 3)));
	}
	throw new Error("Overpass did not answer. Try again later.");
}

// Nearest seeded area (supabase/seed/areas.csv rows that have a point), to show "near Tanke".
const [areaHeader, ...areaLines] = readFileSync(new URL("../supabase/seed/areas.csv", import.meta.url), "utf8").trim().split("\n");
const areaCols = areaHeader!.split(",");
const areas = areaLines
	.map((l) => Object.fromEntries(l.split(",").map((v, i) => [areaCols[i]!, v])))
	.filter((a) => a.lat && a.lng && a.kind !== "ward")
	.map((a) => ({ name: a.name!, lat: Number(a.lat), lng: Number(a.lng) }));

function km(aLat: number, aLng: number, bLat: number, bLng: number): number {
	const r = Math.PI / 180;
	const x = (bLng - aLng) * r * Math.cos(((aLat + bLat) / 2) * r);
	const y = (bLat - aLat) * r;
	return Math.sqrt(x * x + y * y) * 6371;
}
function nearestArea(lat: number, lng: number): string {
	let best = { name: "", d: Infinity };
	for (const a of areas) {
		const d = km(lat, lng, a.lat, a.lng);
		if (d < best.d) best = { name: a.name, d };
	}
	return best.d <= 3 ? best.name : "";
}

const sameStart = (a: string, b: string) => a.toLowerCase().split(/\s+/).slice(0, 2).join(" ") === b.toLowerCase().split(/\s+/).slice(0, 2).join(" ");
/** CSV cell: no commas, quotes or line breaks (the loaders split on commas). */
const cell = (v: string | undefined) => (v ?? "").replace(/[,"\r\n]+/g, " ").replace(/\s+/g, " ").trim();

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());
const elements = await fetchOverpass();
const seen = new Set<string>();
const rows = elements
	.filter((e) => e.tags?.name && kindOf(e.tags))
	.map((e) => {
		const t = e.tags!;
		const lat = e.lat ?? e.center?.lat;
		const lng = e.lon ?? e.center?.lon;
		const { name, street } = splitName(t.name!);
		return {
			name: cell(name),
			kind: kindOf(t)!,
			lat: lat?.toFixed(6) ?? "",
			lng: lng?.toFixed(6) ?? "",
			area: lat != null && lng != null ? nearestArea(lat, lng) : "",
			street: cell(t["addr:street"] || street),
			osm_ref: `${e.type}/${e.id}`,
			source: "OpenStreetMap",
			observed_on: today,
		};
	})
	.filter((r) => r.lat && r.lng && usable(r.name, r.kind) && !seen.has(r.osm_ref) && seen.add(r.osm_ref))
	// The same place mapped twice (names starting with the same two words, within 300 m): keep the one with a street.
	.sort((a, b) => Number(Boolean(b.street)) - Number(Boolean(a.street)) || a.name.length - b.name.length)
	.filter((r, i, all) => !all.slice(0, i).some((o) => sameStart(o.name, r.name) && km(+o.lat, +o.lng, +r.lat, +r.lng) < 0.3))
	.sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));

const cols = ["name", "kind", "lat", "lng", "area", "street", "osm_ref", "source", "observed_on"] as const;
const csv = [cols.join(","), ...rows.map((r) => cols.map((c) => r[c]).join(","))].join("\n") + "\n";
writeFileSync(new URL("../supabase/seed/worship.csv", import.meta.url), csv);
const count = (k: string) => rows.filter((r) => r.kind === k).length;
console.error(`Wrote ${rows.length} places: ${["mosque", "church", "hall"].map((k) => `${count(k)} ${k}`).join(", ")}.`);
