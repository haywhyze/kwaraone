// One-off: pulls named neighbourhoods, markets, motor parks and public landmarks in Ilorin from
// OpenStreetMap (one Overpass query) and writes the raw result to supabase/seed/osm/ilorin-landmarks.json.
// The curated rows go into supabase/seed/areas.csv by hand, each with its osm_ref. Nothing in the app
// calls Overpass. Data © OpenStreetMap contributors, ODbL.
//   node scripts/import-landmarks.ts
import { writeFileSync } from "node:fs";

const BBOX = "8.38,4.45,8.58,4.68"; // south, west, north, east: Ilorin
const QUERY = `[out:json][timeout:90];(
nwr["place"~"^(suburb|neighbourhood|quarter|village|hamlet)$"]["name"](${BBOX});
nwr["amenity"~"^(marketplace|bus_station|university|college|townhall|courthouse|police|post_office|stadium)$"]["name"](${BBOX});
nwr["office"="government"]["name"](${BBOX});
nwr["leisure"="stadium"]["name"](${BBOX});
nwr["aeroway"="aerodrome"]["name"](${BBOX});
nwr["public_transport"="station"]["name"](${BBOX});
nwr["healthcare"="hospital"]["name"~"Teaching|General|Specialist",i](${BBOX});
nwr["amenity"="hospital"]["name"~"Teaching|General|Specialist",i](${BBOX});
);out center tags;`;
const MIRRORS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://overpass.private.coffee/api/interpreter"];

for (let attempt = 0; attempt < 12; attempt++) {
	const url = MIRRORS[attempt % MIRRORS.length]!;
	try {
		const res = await fetch(url, {
			method: "POST",
			headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "KwaraOne seed import (one-off)" },
			body: new URLSearchParams({ data: QUERY }),
		});
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		const json = (await res.json()) as { elements: { tags?: Record<string, string> }[] };
		// Keep only what the seed needs: never contact details.
		for (const e of json.elements) {
			if (!e.tags) continue;
			for (const k of Object.keys(e.tags)) if (/phone|email|contact|website|fax|addr:/.test(k)) delete e.tags[k];
		}
		writeFileSync(new URL("../supabase/seed/osm/ilorin-landmarks.json", import.meta.url), JSON.stringify({ pulled: new Date().toISOString(), bbox: BBOX, elements: json.elements }, null, 1));
		console.log(`Wrote ${json.elements.length} elements from ${url}`);
		process.exit(0);
	} catch (err) {
		console.error(`${url}: ${(err as Error).message}`);
		await new Promise((r) => setTimeout(r, 10000 * (attempt + 1)));
	}
}
process.exit(1);
