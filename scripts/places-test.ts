// Offline checks for the places layer: the seed data and the area matcher, with no database or model.
//   pnpm places:test
// 1. Data rules: every place has a source, a date and a confidence; nothing is placed without a published
//    point; no name collides with an area or another place; no contact details.
// 2. Regression: every example phrase in lib/jobs.ts and the area phrases from earlier briefs resolve to
//    the same area with the places layer as without it.
// 3. New phrases (English and Pidgin) that name landmarks resolve to the right area.
import { readFileSync } from "node:fs";

await import("./alias-loader.mjs");
const { findArea, findPlaceMention, normalise } = await import("../src/lib/areas.ts");
const { landmarksNear } = await import("../src/lib/places.ts");
const { JOBS } = await import("../src/lib/jobs.ts");
type Area = import("../src/lib/areas.ts").Area;
type Place = import("../src/lib/places.ts").Place;

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const num = (v: string | undefined) => (v ? Number(v) : null);
const [header, ...lines] = read("../supabase/seed/areas.csv").trim().split("\n");
const cols = header!.split(",");
const areas: Area[] = lines.map((line) => {
	const v = Object.fromEntries(line.split(",").map((c, i) => [cols[i]!, c.trim()]));
	return { name: v.name!, lga: v.lga || null, lat: num(v.lat), lng: num(v.lng), kind: (v.kind || "area") as Area["kind"], aliases: v.aliases ? v.aliases.split("|") : [] };
});
const places = JSON.parse(read("../supabase/seed/places.json")) as (Place & { coord_source: string | null; note: string | null })[];

let failed = 0;
let passed = 0;
const check = (ok: boolean, label: string, detail = "") => {
	if (ok) passed++;
	else {
		failed++;
		console.log(`FAIL  ${label}${detail ? `  (${detail})` : ""}`);
	}
};

// ---- 1. Data rules ----
const areaLabels = new Map(areas.flatMap((a) => [a.name, ...a.aliases].map((l) => [normalise(l).replace(/ /g, ""), a.name] as const)));
const areaNames = new Set(areas.map((a) => a.name));
const seen = new Map<string, string>();
for (const p of places) {
	check(/^https:\/\/\S+$/.test(p.source_url ?? ""), `${p.name}: has a source URL`);
	check(/^\d{4}-\d{2}-\d{2}$/.test(p.checked_on ?? ""), `${p.name}: has a checked date`);
	check(["high", "medium", "low"].includes(p.confidence), `${p.name}: confidence`);
	check((p.lat == null) === (p.lng == null), `${p.name}: lat and lng together`);
	check((p.lat == null) === (p.confidence === "low"), `${p.name}: low exactly when it has no point`);
	check(p.lat == null || Boolean(p.coord_source), `${p.name}: a point names where it came from`);
	check(p.lat == null || (p.lat > 8.3 && p.lat < 8.8 && p.lng! > 4.4 && p.lng! < 4.75), `${p.name}: point is around Ilorin`);
	check(p.nearest_area == null || areaNames.has(p.nearest_area), `${p.name}: nearest_area is a mapped area`, String(p.nearest_area));
	check(!/\d{7,}|@|\+234|\b0[789]\d{9}\b/.test([p.name, ...p.aliases, p.note ?? ""].join(" ")), `${p.name}: no phone or email`);
	for (const label of [p.name, ...p.aliases]) {
		const key = normalise(label).replace(/ /g, "");
		check(key.length >= 3, `${p.name}: alias "${label}" is long enough`);
		check(!areaLabels.has(key), `${p.name}: "${label}" is not already an area name`, areaLabels.get(key));
		check(!seen.has(key) || seen.get(key) === p.name, `${p.name}: "${label}" is not another place's name`, seen.get(key));
		seen.set(key, p.name);
	}
}

// ---- 2. Regression: existing phrases resolve as before ----
const existing: [string, string | null][] = [
	["tanke", "Tanke"],
	["gaa-akanbi", "Gaa Akanbi"],
	["pothole for offa garage road", "Offa Garage"],
	["tankee", "Tanke"],
	["ojaoba", "Oja Oba"],
	["Post Office roundabout", "Post Office"],
	["Challenge", "Challenge"],
	["Tanke junction", "Tanke"],
	["near Unity roundabout", "Unity"],
	["Pharmacy near Tanke", "Tanke"],
	["Where I fit see clinic for Fate?", "Fate"],
	["Hospital close to Offa Garage", "Offa Garage"],
	["I wan sell my fridge for Tanke", "Tanke"],
	["I need sales girl for my shop for Taiwo", "Taiwo"],
	["House to rent for Fate under 300k", "Fate"],
	["How many reports for Ilorin South this week?", null],
	["Bus to Lagos from Ilorin, which park?", null],
	["Who dey sell used phone?", null],
	["How I go get NIN?", null],
];
for (const [text, want] of existing) {
	const got = findArea(text, areas, places);
	check((got?.name ?? null) === want && !got?.place, `existing: "${text}" -> ${want}`, `got ${got?.name ?? null}`);
}
// Job examples that name a landmark now resolve to it; these four are the only ones allowed to change.
// (Before the places layer the first matched nothing useful: "there" was read as a typo of Shere, i.e. Share.)
const improved = new Map<string, string>([
	["Is there flood on Asa Dam road?", "Asa Dam Road"],
	["What time is Jumat prayer at the central mosque?", "Oja Oba"],
	["How much is school fees at Government Secondary School?", "Maraba"],
	["Wetin be fees for Kwara Poly?", "Kwara State Polytechnic"],
]);
for (const text of JOBS.flatMap((j) => j.examples)) {
	const before = findArea(text, areas)?.name ?? null;
	const after = findArea(text, areas, places);
	if (improved.has(text)) check(after?.name === improved.get(text) && Boolean(after?.place), `job example now placed: "${text}" -> ${improved.get(text)}`, `got ${after?.name ?? null}`);
	else check((after?.name ?? null) === before && !after?.place, `job example unchanged: "${text}" -> ${before}`, `got ${after?.name ?? null}`);
}

// ---- 3. New phrases: landmarks resolve to the right area ----
// [phrase, area expected, landmark expected (or null when the area alone should answer)]
const fresh: [string, string | null, string | null][] = [
	["behind Kwara Poly", "Kwara State Polytechnic", "Kwara State Polytechnic"],
	["Pharmacy near Tipper Garage", "Tanke", "Tipper Garage"],
	["Abeg I dey Geri Alimi side, any clinic dey?", "Mandate", "Geri Alimi"],
	["Pothole dey for Coca Cola junction", "Unity", "Coca-Cola Junction"],
	["House to rent near Flower Garden", "Tanke", "Flower Garden"],
	["I wan sell my fridge, I dey Sabo Oke", "Maraba", "Sabo-Oke"],
	["Light no dey for Oke Odo since yesterday", "Oke-Odo", "Oke-Odo"],
	["Who fit repair gen near Winners Chapel Adewole?", "Adewole", "Winners Chapel Adewole"],
	["Sobi Hill", "Sobi", "Sobi Hill"],
	["Na Oja Oba I dey, near Central Mosque", "Oja Oba", "Ilorin Central Mosque"],
	["Wetin be the fare from Emir's Palace go Challenge", "Challenge", null],
	["Refuse full ground for Mosalasi Ojude Oba", "Oja Oba", "Mosalasi Ojude Oba"],
	["Water pipe burst near QES", "Oja Tuntun", "Queen Elizabeth School"],
	["Tutor wey dey near Kwarapoly gate", "Kwara State Polytechnic", "Kwara State Polytechnic"],
	["I dey Tiper Garage", "Tanke", "Tipper Garage"],
	["kilanko", "Offa Garage", "Kilanko Junction"],
	// The area the person named wins over a landmark from another area, and over product names.
	["Shoprite side for Tanke", "Tanke", null],
	["Who dey sell coca cola for Tanke", "Tanke", null],
	["Rice price for Ipata", "Ipata", null],
	// A different place that shares a word with an area is not that area.
	["Spare parts for Ipata Oloje", "Okelele", "Ipata Oloje Spare Parts Market"],
	// Known by name only: not placed, so the caller still asks for the area.
	["near Harmony Estate", null, null],
	["Oko Olowo junction", null, null],
];
for (const [text, wantArea, wantPlace] of fresh) {
	const got = findArea(text, areas, places);
	check((got?.name ?? null) === wantArea && (got?.place?.name ?? null) === wantPlace, `new: "${text}" -> ${wantArea}${wantPlace ? ` via ${wantPlace}` : ""}`, `got ${got?.name ?? null} via ${got?.place?.name ?? null}`);
}
check(findPlaceMention("near Harmony Estate", places)?.confidence === "low", "Harmony Estate is known by name, low confidence");
check(findPlaceMention("who dey sell rice", places) === null, "no landmark in a plain question");
const kwaraPoly = findArea("behind Kwara Poly", areas, places);
check(kwaraPoly?.kind === "landmark" && kwaraPoly.lat != null, "Kwara Poly keeps its own point");
const tipper = findArea("Tipper Garage", areas, places);
check(tipper?.lat === 8.48301 && tipper.lga === "Ilorin South", "Tipper Garage: Tanke's LGA, the garage's own point");
const ojaOba = areas.find((a) => a.name === "Oja Oba")!;
const near = landmarksNear(ojaOba, places);
check(near.includes("Ilorin Central Mosque") && near.includes("Emir's Palace"), "near Oja Oba: Central Mosque and Emir's Palace", near.join(", "));
check(landmarksNear({ lat: null, lng: null }, places).length === 0, "no landmarks without a point");

const by = (c: string) => places.filter((p) => p.confidence === c).length;
console.log(`${places.length} places (${by("high")} high, ${by("medium")} medium, ${by("low")} low), ${areas.length} areas`);
console.log(`${passed} checks passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
