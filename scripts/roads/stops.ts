import { readFileSync } from "node:fs";
import type { Place } from "../../src/lib/places.ts";

export function csv(name: string) {
	const [header, ...lines] = readFileSync("supabase/seed/" + name + ".csv", "utf8").trim().split("\n");
	const fields = header!.split(",");
	return lines.map(line => Object.fromEntries(line.split(",").map((value, i) => [fields[i]!, value.trim()])) as Record<string, string>);
}

// Name, latitude, longitude, evidence and local spellings. References and
// survey titles are in supabase/seed/osm/README.md. These are boarding areas,
// distinct from the general-purpose points for the campus, airport etc.
const overrides: [string, number, number, string, ...string[]][] = [
	["General Roundabout", 8.478545, 4.5353201, "OSM 13047975189", "General Hospital Roundabout"],
	["Old Shao Garage", 8.5372591, 4.5444313, "OSM 13047974772"],
	["New Shao Garage", 8.5225641, 4.5539609, "OSM 13047974808"],
	["Offa Garage Park A", 8.454927, 4.5807101, "OSM 13048286619"],
	["Oyun Bridge", 8.5281018, 4.601119, "OSM 13048283395", "Oyun"],
	["Balogun Fulani Road", 8.4992341, 4.5541067, "OSM 13047974748", "Balogun Fulani"],
	["Surulere Road", 8.4865763, 4.5393741, "OSM 13048286623", "Surulere"],
	["Olunlade", 8.436097, 4.5935109, "survey 9", "Olunlade Bus Stop", "Olunlade Junction"],
	["Geri Alimi", 8.46291, 4.520838, "survey 23", "Geri Alimi Junction", "Garin Alimi", "Gerin Alimi Junction"],
	["Ilorin International Airport", 8.435047, 4.496981, "survey 25", "Airport Junction"],
	["Kwara State Polytechnic", 8.543195, 4.634712, "survey 24", "Kwara Poly Bus Stop", "Apata Yakuba"],
	["Gaa Akanbi Roundabout", 8.4637091, 4.5821618, "survey 6", "Gaa Kanbi Roundabout"],
	["A Division", 8.4806574, 4.5630437, "survey 4", "A Division Roundabout"],
	["Sanrab", 8.4810645, 4.6156499, "survey 8", "Sanrab Junction"],
	["Chapel Junction", 8.480839, 4.6228798, "survey 11", "Chapel"],
	["Graceland", 8.448744, 4.583708, "survey 16"],
	["Pakata Roundabout", 8.497662, 4.524279, "survey 21", "Pakata"],
	["Kulende Estate Junction", 8.513586, 4.589069, "survey 27", "Kulende Junction", "Kulende Estate"],
	["Oko-Olowo Junction", 8.5322113, 4.4868569, "OSM 13682003272 and GeoNames 12220044"],
	["Omoda Roundabout", 8.50257, 4.53707, "OSM 13047974765", "Omoda"],
	["Ita-Amon Junction", 8.4975, 4.51588, "OSM 6556626778", "Ita Amon"],
	["Kwara Furniture Junction", 8.46346, 4.57127, "OSM 13082227900"],
	["Court of Appeal Junction", 8.49624, 4.58966, "OSM 13087625265"],
	["Lajorin Junction", 8.49227, 4.56688, "OSM 13093190831", "Lanjonrin Junction"],
	["Ajar Street Junction", 8.48696, 4.60994, "OSM 13077810758"],
	["Anchormed Hospital Junction", 8.4837035, 4.6019769, "OSM 13047975351"],
	["JSS Junction", 8.4438, 4.50452, "OSM 13048286666", "Gbagba Junction"],
	["Agbooba Taiwo Junction", 8.4801352, 4.5386434, "OSM 13047975344", "Agbo Oba Junction"],
	["Stadium Road Junction", 8.4792738, 4.5504407, "OSM 13047974773", "Stadium Junction"],
	["Gambari Junction", 8.5009283, 4.5555386, "OSM 13047974964", "Gambari"],
	["Royals Junction", 8.4801609, 4.5396589, "Sultan Road junction", "Sultan Road Junction", "Royal Junction"],
	["Ita Amodu", 8.48257, 4.55029, "Ita-Amodu locality", "Ita Amodu Junction"],
];
const otherNames: Record<string, string[]> = {
	"Post Office": ["Post Office Roundabout", "Freedom Park", "Post Office Junction"],
	"Tanke": ["Tanke Roundabout"], "Offa Garage": ["Offa Garage Motor Park", "Offa Garage Junction", "Offa Garage Park"],
	"Maraba": ["Maraba Junction", "Maraba Roundabout"], "Oja Oba": ["Oja Oba Pakata", "Oja Oba Pakata Roundabout", "Oja Oba Roundabout"],
	"Unity": ["Unity Roundabout"], "Fate": ["Fate Junction", "Fate Basin Roundabout"],
	"NYSC Kwara State Secretariat": ["NYSC Junction", "NYSC Secretariat Junction"],
	"Ministry of Works and Transport": ["Ministry of Works Roundabout"],
	"Pipeline Junction, Offa Garage Road": ["Roemichs Junction", "Rheomich Junction", "Roemich Junction"],
	"Tipper Garage": ["Tunde Idiagbon Flyover", "General Tunde Idiagbon Bridge", "Tanke Flyover", "Idiagbon Flyover"],
	"Afon Park": ["Afon Junction"], "Sawmill": ["Sawmill Junction"], "Taiwo": ["Taiwo Junction"],
};
export function stops() {
	const fares = csv("fares");
	const core = new Set(fares.flatMap(f => [f.from!, f.to!]));
	const places: Place[] = JSON.parse(readFileSync("supabase/seed/places.json", "utf8"));
	const points = new Map<string, { lat: number; lng: number; aliases: string[] }>();
	const areas = csv("areas");
	for (const row of areas) {
		if (!row.lat || +row.lat < 8.39 || +row.lat > 8.6 || !row.lng) continue;
		if (!core.has(row.name!) && !["Sobi", "Soludero Bus Terminal", "NYSC Kwara State Secretariat", "Ministry of Works and Transport", "Afon Park", "Kwara State Stadium", "Oja Tuntun", "Kwara State Government House", "New Kulende Market", "Ganmo Market", "General Hospital Ilorin", "Kwara State Internal Revenue Service"].includes(row.name!)) continue;
		points.set(row.name!, { lat: +row.lat, lng: +row.lng, aliases: row.aliases?.split("|").filter(Boolean) ?? [] });
	}
	for (const p of places) {
		if (p.lat == null || p.lng == null || p.confidence === "low") continue;
		if (!["roundabout", "junction", "motor_park", "bus_stop"].includes(p.kind) && !["Ilorin Train Station", "Ilorin Central Mosque", "Flower Garden", "Kwara Mall", "Sabo-Oke", "Emir's Palace", "Sobi Hill"].includes(p.name)) continue;
		points.set(p.name, { lat: p.lat, lng: p.lng, aliases: p.aliases });
	}
	for (const [name, lat, lng, , ...aliases] of overrides) {
		const existing = places.find(p => p.name === name)?.aliases ?? points.get(name)?.aliases ?? [];
		points.set(name, { lat, lng, aliases: [...existing, ...aliases] });
	}
	for (const [name, aliases] of Object.entries(otherNames)) points.get(name)!.aliases.push(...aliases);
	// Keep the separate boarding-point list above. A known place can be a
	// walking endpoint without being evidence of a vehicle service.
	const landmarks: typeof points = new Map();
	for (const row of areas) {
		if (row.lat && row.lng && row.kind !== "ward" && !points.has(row.name!)) {
			landmarks.set(row.name!, { lat: +row.lat, lng: +row.lng, aliases: row.aliases?.split("|").filter(Boolean) ?? [] });
		}
	}
	for (const p of places) {
		if (p.lat == null || p.lng == null || p.confidence === "low" || p.kind === "road" || points.has(p.name) || landmarks.has(p.name)) continue;
		landmarks.set(p.name, { lat: p.lat, lng: p.lng, aliases: p.aliases });
	}
	return { points, fares, core, landmarks };
}
