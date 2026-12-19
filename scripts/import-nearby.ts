// One-off: pulls one kind of place in the Ilorin area from OpenStreetMap (one Overpass query) and
// writes supabase/seed/<set>.csv. Commit the CSV; nothing in the app calls Overpass.
// Data © OpenStreetMap contributors, ODbL.
//   node scripts/import-nearby.ts schools
// Keeps named places only. Never keeps phone numbers, fees, prices, opening times or other details.
import { readFileSync, writeFileSync } from "node:fs";

const BBOX = "8.30,4.40,8.62,4.75"; // south, west, north, east: Ilorin and the towns around it

type Tags = Record<string, string>;
type SetConfig = {
	amenities: string[];
	/** The kind to store, or null to leave the place out. name is already cut at the first comma. */
	kindOf: (tags: Tags, name: string) => string | null;
	kinds: string[];
};

const TERTIARY = /\b(university|polytechnics?|college of|open university|institute|study cent(re|er))\b/i;
const SECONDARY = /\b(secondary|high school|grammar|college|j\.?s\.?s|s\.?s\.?s|g\.?s\.?s|gdjss|comprehensive)\b/i;
const PRIMARY = /\b(primary|priamry|pry|nursery|basic|l\.?g\.?e\.?a|kindergarten|early years)\b/i;
const SCHOOLISH = /\b(schools?|academy|college|university|polytechnics?|institute|cent(re|er)|g\.?s\.?s|j\.?s\.?s|gdjss|secondary)\b/i;

const SETS: Record<string, SetConfig> = {
	// Level comes from the OSM tag (university, college) or, for amenity=school, from the name:
	// OSM has no isced:level tags in Ilorin. A name that doesn't say the level is kept as "school".
	schools: {
		amenities: ["school", "kindergarten", "college", "university"],
		kinds: ["primary", "secondary", "tertiary", "school"],
		kindOf: (t, name) => {
			if (!SCHOOLISH.test(name)) return null;
			if (t.amenity === "university" || t.amenity === "college" || TERTIARY.test(name)) return "tertiary";
			if (t.amenity === "kindergarten" || PRIMARY.test(name)) return "primary";
			if (SECONDARY.test(name)) return "secondary";
			return "school";
		},
	},
};

// A fuel station's name must say it is one: some OSM names here are only an address near a station.
const FUELISH = /\b(fuel\w*|filling|petrol\w*|oil|station|energy|nnpc|total|conoil|bovas|rain ?oil|oando|eterna|mobil|ardova|mrs|gas)\b/i;
SETS.fuel = { amenities: ["fuel"], kinds: ["fuel"], kindOf: (_t, name) => (FUELISH.test(name) ? "fuel" : null) };

const set = process.argv[2] ?? "";
const config = SETS[set];
if (!config) throw new Error(`Usage: node scripts/import-nearby.ts <${Object.keys(SETS).join("|")}>`);

const QUERY = `[out:json][timeout:90];(nwr["amenity"~"^(${config.amenities.join("|")})$"](${BBOX}););out center tags;`;
const MIRRORS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://overpass.private.coffee/api/interpreter"];
type Element = { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Tags };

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

const ROAD = /\b(road|rd|street|st|way|avenue|ave|close|crescent|expressway)\b/i;
/** Many Ilorin names were imported as "Name, Street, Town, Nigeria": keep the name, and the street if there is one. */
function splitName(raw: string): { name: string; street: string } {
	const parts = raw.split(";")[0]!.split(",").map((p) => p.trim()).filter(Boolean);
	return { name: (parts[0] ?? raw).replace(/[.\s]+$/, ""), street: parts.slice(1).find((p) => ROAD.test(p)) ?? "" };
}
/** Not a bare address: "28a University Rd", "AbdulAzeez Attah Road". */
const isAddress = (name: string) => /^\d/.test(name) || /\b(road|rd|street|plaza)$/i.test(name);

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
const seen = new Set<string>();
const rows = (await fetchOverpass())
	.filter((e) => e.tags?.name || e.tags?.brand)
	.map((e) => {
		const t = e.tags!;
		const lat = e.lat ?? e.center?.lat;
		const lng = e.lon ?? e.center?.lon;
		const { name, street } = splitName(t.name ?? t.brand!);
		return {
			name: cell(name),
			kind: isAddress(name) ? "" : (config.kindOf(t, name) ?? ""),
			lat: lat?.toFixed(6) ?? "",
			lng: lng?.toFixed(6) ?? "",
			area: lat != null && lng != null ? nearestArea(lat, lng) : "",
			street: cell(t["addr:street"] || street),
			osm_ref: `${e.type}/${e.id}`,
			source: "OpenStreetMap",
			observed_on: today,
		};
	})
	.filter((r) => r.kind && r.lat && r.lng && !seen.has(r.osm_ref) && seen.add(r.osm_ref))
	// The same place mapped twice (names starting with the same two words, within 300 m): keep the one with a street.
	.sort((a, b) => Number(Boolean(b.street)) - Number(Boolean(a.street)) || a.name.length - b.name.length)
	.filter((r, i, all) => !all.slice(0, i).some((o) => sameStart(o.name, r.name) && km(+o.lat, +o.lng, +r.lat, +r.lng) < 0.3))
	.sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));

const cols = ["name", "kind", "lat", "lng", "area", "street", "osm_ref", "source", "observed_on"] as const;
writeFileSync(new URL(`../supabase/seed/${set}.csv`, import.meta.url), [cols.join(","), ...rows.map((r) => cols.map((c) => r[c]).join(","))].join("\n") + "\n");
console.error(`Wrote ${rows.length} places: ${config.kinds.map((k) => `${rows.filter((r) => r.kind === k).length} ${k}`).join(", ")}.`);
