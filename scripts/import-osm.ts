// One-off: pulls pharmacies, clinics, hospitals and doctors in the Ilorin area from OpenStreetMap
// (one Overpass query: amenity=*, plus healthcare=* for places tagged only that way) and writes
// supabase/seed/health.csv. Commit the CSV; nothing in the app
// calls Overpass. Data © OpenStreetMap contributors, ODbL.
//   node scripts/import-osm.ts
// Keeps named places only. Never keeps phone numbers or other contact details.
import { readFileSync, writeFileSync } from "node:fs";

const BBOX = "8.30,4.40,8.62,4.75"; // south, west, north, east: Ilorin and the towns around it
const KINDS = ["pharmacy", "clinic", "hospital", "doctors"];
const QUERY = `[out:json][timeout:90];(nwr["amenity"~"^(${KINDS.join("|")})$"](${BBOX});nwr["healthcare"~"^(pharmacy|clinic|hospital|doctor|centre)$"](${BBOX}););out center tags;`;

/** amenity first; otherwise healthcare (doctor -> doctors, centre -> clinic). */
function kindOf(t: Record<string, string>): string | null {
	if (KINDS.includes(t.amenity ?? "")) return t.amenity!;
	const h = t.healthcare;
	if (h === "doctor") return "doctors";
	if (h === "centre") return "clinic";
	return h && KINDS.includes(h) ? h : null;
}

const ROAD = /\b(road|rd|street|st|way|avenue|ave|close|crescent|expressway)\b/i;
/** Many Ilorin names were imported as "Name, Street, Town, Nigeria": keep the name, and the street if there is one. */
function splitName(raw: string): { name: string; street: string } {
	const parts = raw.split(",").map((p) => p.trim()).filter(Boolean);
	return { name: parts[0] ?? raw, street: parts.slice(1).find((p) => ROAD.test(p)) ?? "" };
}
const MIRRORS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://overpass.private.coffee/api/interpreter"];

type Element = { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> };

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
			opening_hours: cell(t.opening_hours),
			osm_ref: `${e.type}/${e.id}`,
			source: "OpenStreetMap",
			observed_on: today,
		};
	})
	.filter((r) => r.lat && r.lng && !seen.has(r.osm_ref) && seen.add(r.osm_ref))
	// The same place mapped twice (names starting with the same two words, within 300 m): keep the one with more detail.
	.sort((a, b) => Number(Boolean(b.opening_hours || b.street)) - Number(Boolean(a.opening_hours || a.street)) || a.name.length - b.name.length)
	.filter((r, i, all) => !all.slice(0, i).some((o) => sameStart(o.name, r.name) && km(+o.lat, +o.lng, +r.lat, +r.lng) < 0.3))
	.sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));

const cols = ["name", "kind", "lat", "lng", "area", "street", "opening_hours", "osm_ref", "source", "observed_on"] as const;
const csv = [cols.join(","), ...rows.map((r) => cols.map((c) => r[c]).join(","))].join("\n") + "\n";
writeFileSync(new URL("../supabase/seed/health.csv", import.meta.url), csv);
const count = (k: string) => rows.filter((r) => r.kind === k).length;
console.error(`Wrote ${rows.length} places: ${KINDS.map((k) => `${count(k)} ${k}`).join(", ")}; ${rows.filter((r) => r.opening_hours).length} with opening hours.`);
