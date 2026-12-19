// pnpm routes:test — exercise the same listings and place names offline, without
// calling a model or writing test enquiries and votes to the demo database.
import { readFileSync } from "node:fs";
import type { Area } from "../src/lib/areas.ts";
import type { Place } from "../src/lib/places.ts";
import type { FareRow } from "../src/lib/transit.ts";
import type { JunctionMap } from "../src/lib/junction-graph.ts";
import { range } from "../src/lib/fare-model.ts";
import { junctionIds } from "../src/lib/roads.generated.ts";
import { sharedParts, TRANSFER_HUBS } from "../src/lib/shared-rides.ts";
import { sharedStops } from "../src/lib/shared-stops.generated.ts";
import { junctionLabel } from "../src/lib/junction-names.ts";
import { formatDistance, mapLegs, type NetworkData } from "../src/lib/trip-map.ts";

await import("./alias-loader.mjs");
const { routeRequest, clarifiedTrip, modelTrip, closestStop, toMode } = await import("../src/lib/route-request.ts");
const { speechText } = await import("../src/lib/yoruba.ts");
const { planRoute, routeFeedback } = await import("../src/lib/route-planner.ts");
const { bestTrip, transitGraph } = await import("../src/lib/transit.ts");

const seed = (file: string) => readFileSync(new URL(`../supabase/seed/${file}`, import.meta.url), "utf8").trim();
function csv(file: string) {
	const [header, ...rows] = seed(file).split("\n");
	const columns = header!.split(",");
	return rows.map((line) => Object.fromEntries(line.split(",").map((value, i) => [columns[i]!, value.trim()])));
}
const areas: Area[] = csv("areas.csv").map((a) => ({
	name: a.name!, lat: a.lat ? Number(a.lat) : null, lng: a.lng ? Number(a.lng) : null,
	lga: a.lga || null, kind: a.kind as Area["kind"], aliases: a.aliases?.split("|") ?? [],
}));
const places: Place[] = JSON.parse(seed("places.json"));
const rows: FareRow[] = csv("fares.csv").map((r) => ({
	attrs: { from: r.from!, to: r.to!, mode: r.mode as FareRow["attrs"]["mode"], basis: r.basis!, via: r.via?.split("|") },
	price_min: Number(r.price_min), price_max: Number(r.price_max), source: r.source!, observed_on: r.observed_on!, is_sample: r.is_sample === "true",
}));

function check(ok: unknown, message: string) {
	if (!ok) throw new Error(message);
}

const network: NetworkData = JSON.parse(readFileSync(new URL("../public/ilorin-trips.json", import.meta.url), "utf8"));
const junctionMap: JunctionMap = JSON.parse(readFileSync(new URL("../public/ilorin-routing.json", import.meta.url), "utf8"));
check(TRANSFER_HUBS.size === 20 && ["Post Office", "Challenge", "Tanke", "Oja Oba", "Ipata"].every(name => TRANSFER_HUBS.has(name)), "major pickup list");
const point = (metres: number, name = "J" + metres) => ({ metres, name, seconds: metres / 10, end: metres });
for (const hub of TRANSFER_HUBS) {
	check(sharedParts([point(1600, hub), point(3500)])?.[0]?.to === hub, "missed major stop " + hub);
	check(!sharedParts([point(1600, "Near " + hub), point(3500)]), "nearby label counted as a stop " + hub);
}
check(!sharedParts([point(4999), point(5000)]) && !sharedParts([point(4200), point(7000)]), "no invented mid-road stop");
check(!sharedParts([point(5100), point(5317)]) && !sharedParts([point(1950, "Ipata"), point(2000)]), "no final-block transfer");
const split = sharedParts([point(1400, "Post Office"), point(5000), point(6400), point(11399), point(11500), point(13000)]);
check(split?.map(p => p.metres).join() === "1400,5000,5100,1500" && split.map(p => p.minutes).join() === "6,12,12,6",
	"change at a landmark or the first junction after 5 km, restart distance and include boarding time");
for (const id of Object.keys(sharedStops)) {
	const parent = network.paths[Number(id)]!;
	const parts = mapLegs(network.version + "-" + id + "x", network);
	if (!parts || parts.length < 2) throw Error("Missing shared stops on " + id);
	check(parts.every((l, i) => l.fare?.basis === "shared seat" && (!i || (l.from === parts[i - 1]!.to &&
		l.line[0] === parts[i - 1]!.line.at(-1)))) && parts.at(-1)!.to === parent.to, "bad boarding " + id);
	check(parts.flatMap((l, i) => l.line.slice(i ? 1 : 0)).join() === parent.line.join() &&
		parts.reduce((sum, l) => sum + l.metres, 0) === parent.metres, "changed road geometry " + id);
	check(mapLegs(network.version + "-" + id + "s", network)?.length === 1, "legacy shared link " + id);
}
console.log("PASS 20 major stops, distance boundaries and", Object.keys(sharedStops).length, "compiled shared paths");
const cases: [string, string[], string | null][] = [
	["Post Office to Tanke", ["Post Office → Tanke", "Take a cab to Tanke Junction (₦400 to ₦450)."], "₦400 to ₦450"],
	["how I go reach Unilorin from Offa Garage", ["Offa Garage → University of Ilorin", "1. Take a keke to Gaa Akanbi Roundabout", "2. Take another keke to Tipper Garage", "3. Take another keke to Oke-Odo", "4. Take a cab to University of Ilorin", "about 58 min."], "₦1,250 to ₦1,500"],
	["Abeg, GPO go Oja-Oba", ["Post Office → Oja Oba", "Get off near Ilorin Central Mosque"], "₦200 to ₦250"],
	["How much is keke from Post Office to Unity?", ["Take a keke to Unity Junction", "2026-12-19", "Coca-Cola Junction"], "₦150 to ₦200"],
	["Okada from Tanke to Fate na how much?", ["Take an okada", "whole vehicle"], "₦400 to ₦450"],
	["Bus from Tipa Garage to UNILORIN main campus", ["confirmed bus", "shared cab or keke"], null],
	["Olunlade to Offa Garage", ["vehicle unspecified", "Daily Trust, 2025-12-29"], "₦200 to ₦250"],
	["How do I get to Sango from Olunlade?", ["Get a ride to Post Office", "Daily Trust", "sample ₦300"], "₦650 to ₦750"],
	["Keke from G.R.A to Post Office?", ["No keke on Ahmadu Bello Way", "Take a cab"], "₦350 to ₦400"],
	["Train Station to Gaa-Kanbi", ["Walk to Challenge Junction (535 m).", "2. Take a keke to Unity Junction", "3. Take another keke to Offa Garage", "4. Take another keke to Gaa Akanbi Junction", "about 40 min."], "₦600 to ₦750"],
	["How I go reach Atlantis from Tanke?", ["destination", "landmark"], null],
	["Mystery Lane near Oja Oba to Sango", ["starting point", "Ilorin Central Mosque"], null],
	["Shared cab from Offa Garage to Tipper Garage", ["Take a cab to Gaa Akanbi Roundabout (₦250 to ₦300).", "Take another cab to Tipper Garage (₦400 to ₦450)."], "₦650 to ₦750"],
	["How much to charter a cab from Offa Garage to Tipper Garage?", ["Charter a cab", "whole vehicle"], "₦2,000 to ₦2,200"],
	["Offa Garage to Tipper Garage by chattered keke", ["Charter a keke", "whole vehicle"], "₦1,000 to ₦1,100"],
	["Abeg, bike from Offa Garage to Tipper Garage na how much?", ["Take an okada", "whole vehicle"], "₦700 to ₦800"],
	["Keke from Offa Garage to Tipper Garage", ["Take a keke to Gaa Akanbi Roundabout (₦150 to ₦200).", "Take another keke to Tipper Garage (₦250 to ₦300)."], "₦400 to ₦500"],
	["Taxi from Tipa Garage to UNILORIN main campus", ["Tipper Garage → University of Ilorin", "Take a cab to Oke-Odo", "Take another cab to University of Ilorin"], "₦950 to ₦1,100"],
	["Keke from Post Office to Taiwo", ["Take a keke to Taiwo (₦100 to ₦150)."], "₦100 to ₦150"],
	["Tanke to Oja Oba", ["Take a keke to Post Office", "Take another keke to Oja Oba"], "₦550 to ₦650"],
	["Tanke to Ipata", ["1. Take a keke to Post Office (₦350 to ₦400).", "2. Take another keke to Ipata (₦200 to ₦250).", "Total fare ₦550 to ₦650 · about 28 min."], "₦550 to ₦650"],
	["Tanke to Ojagboro", ["Tanke → Ojagboro Market", "2. Take another keke to Ojagboro Market via Ipata (₦200 to ₦250).", "If the ride ends at Ipata, walk 253 m.", "about 29 min."], "₦550 to ₦650"],
	["Post Office to Oja Gboro", ["1. Take a keke to Ojagboro Market via Ipata", "extra fare before boarding", "about 10 min."], "₦200 to ₦250"],
	["Abeg, how I go reach Ojagboro from Tanke?", ["Take another keke to Ojagboro Market via Ipata", "about 29 min."], "₦550 to ₦650"],
	["Charter a keke from Post Office to Ojagboro", ["Charter a keke to Ojagboro Market via Ipata", "about 10 min."], "₦600 to ₦700"],
	["Keke from Post Office to Ojagboro at 8:51 pm", ["Take a keke to Ipata", "2. Walk to Ojagboro Market (253 m).", "about 13 min."], "₦200 to ₦250"],
	["Offa Garage to Stella Obasanjo Hall", ["Take a keke to Stella Obasanjo Hall via Gaa Akanbi", "If the ride ends at Gaa Akanbi, walk 146 m."], "₦200 to ₦250"],
	["Post Office to Government Day Secondary School, Tanke", ["Take a cab to Government Day Secondary School, Tanke via Tanke", "walk 305 m."], "₦400 to ₦450"],
	["Oja Oba to Ilorin South Local Government Secretariat by okada", ["Take an okada to Ilorin South Local Government Secretariat via Ipata", "walk 149 m."], "₦400 to ₦450"],
	["Post Office to Ilorin South Local Government Secretariat", ["Take a keke to Ipata", "2. Walk to Ilorin South Local Government Secretariat (149 m)."], "₦200 to ₦250"],
	["Post Office to J5727312297", ["Take a keke to the junction near Ojagboro Market via Ipata", "walk 322 m."], "₦200 to ₦250"],
	["How I go reach Tanke from Oja Gbooro?", ["Ojagboro Market → Tanke", "1. Walk to Ipata (253 m)."], "₦550 to ₦650"],
	["Ipata to Oja Gboro", ["Walk to Ojagboro Market (253 m).", "about 4 min."], "₦0"],
	["Kwara State Library to Tanke", ["1. Walk to Post Office (259 m).", "Take a cab to Tanke Junction"], "₦400 to ₦450"],
	["Tanke to Baboko Market", ["4. Walk to Baboko Market (654 m)."], "₦750 to ₦900"],
	["Walk from Post Office to Tanke", ["Walk to Tanke Junction (3.2 km).", "about 43 min."], "₦0"],
	["J1818779405 to J3460498828", ["Take a keke to the junction near Ilorin Train Station", "about 18 min."], "₦350 to ₦400"],
	["Abeg, how I go reach J3460498828 from J1818779405?", ["Near Pakata Roundabout → Near Ilorin Train Station", "Confirm fares locally"], "₦350 to ₦400"],
	["Charter a cab from J1818779405 to J3460498828", ["Charter a cab"], "₦2,100 to ₦2,300"],
	["J1818779405 to J3460498828 tonight", ["Take a cab", "about 15 min."], "₦500 to ₦600"],
	["Bike from J1818779405 to J937788438", ["Take an okada"], "₦1,000 to ₦1,100"],
	["Cab from J937788438 to Tanke", ["Near Oko-Olowo Junction → Tanke", "then change for", "4. Take another cab to Tanke Junction", "about 90 min."], "₦3,300 to ₦3,850"],
	["J937788438 to Sobi Hill", ["Take a keke", "4. Take another keke to Sobi Hill"], "₦1,400 to ₦1,600"],
	["Walk from J3460498828 to Tanke", ["Walk to Tanke Junction (3.5 km)."], "₦0"],
	["Walk from J1818779405 to J3460498828", ["Which other stop"], null],
	["J2139319513 to J2477691202", ["Offa Garage → Fate", "Take a cab to Gaa Akanbi Roundabout", "Take another cab to Fate"], "₦750 to ₦900"],
	["CBN Junction to Stadium Road Junction", ["Take a keke to Stadium Road Junction"], "₦350 to ₦400"],
	["Tanke to Fate tonight", ["Take a cab"], "₦250 to ₦300"],
	["J3460498828 to Post Office by keke", ["Take a keke"], "₦100 to ₦150"],
	["Okada from J3460498828 to Tanke", ["Which other stop"], null],
	["Airport to Tanke", ["1. Take a cab to the junction near Geri Alimi", "2. Take another cab to General Roundabout",
		"3. Take another cab to Unity Junction", "4. Take another cab to Tanke Junction", "about 47 min."], "₦1,600 to ₦1,850"],
	["Tanke to Airport", ["Take a cab", "Take another cab to Geri Alimi", "about 40 min."], "₦1,400 to ₦1,600"],
	["Charter a keke from Airport to Tanke", ["Charter a keke to Tanke Junction", "whole vehicle", "about 50 min."], "₦1,500 to ₦1,600"],
	["Keke from Airport to Tanke", ["I don't have a keke route", "shared cab option", "Take a cab", "about 47 min."], "₦1,600 to ₦1,850"],
];

for (const [query, phrases, total] of cases) {
	const { reply, usedSample, missing } = planRoute({ query }, rows, areas, places);
	const steps = reply.match(/^\d+\. /gm)?.length ?? 0;
	const detail = `${query}\n${reply}`;
	check(!/\bJ\d{6,}\b|route inferred|sample trip on mapped roads/i.test(reply), detail);
	for (const phrase of phrases) check(reply.includes(phrase), `Expected "${phrase}" for ${detail}`);
	if (total) {
		check(!/shared seat|\(rounded\)|each extra km|20% less/i.test(reply), detail);
		check(!missing && steps > 0 && steps <= 4 && reply.endsWith("Did I get this right?"), detail);
		const token = reply.match(/^\/map\?trip=(\S+)$/m)?.[1];
		const legs = token && mapLegs(token, token.includes("-j") ? junctionMap : network);
		if (!legs) throw new Error(detail);
		if (legs[0]?.inferred) {
			const leg = legs[0];
			check(reply.startsWith(junctionLabel(leg.from) + " → " + junctionLabel(legs.at(-1)!.to)), detail);
			const sum = (key: "min" | "max") => legs.reduce((s, l) => s + (l.fare?.[key] ?? 0), 0);
			check(leg.mode === "walk" || (legs.every(l => l.fare) && reply.includes("Confirm fares locally.") &&
				total === range(sum("min"), sum("max"))), detail);
			check(legs.length === 1 || (token.endsWith(".x") && legs.slice(0, -1).every(l =>
				(l.metres >= 5000 || TRANSFER_HUBS.has(l.to)) && l.fare?.basis === "shared seat" && reply.includes(junctionLabel(l.to, false, true)))), detail);
		}
		check(legs.every((l, i) => l.metres > 0 && l.minutes > 0 && (!i ||
			(legs[i - 1]!.to === l.from && legs[i - 1]!.line.at(-1) === l.line[0]))), detail);
		const minutes = legs.reduce((sum, l) => sum + l.minutes, 0);
		check(reply.includes(`Total fare ${total} · about ${minutes} min.`), detail);
		check(reply.match(/\d+ min\b/g)?.length === 1, detail);
		const distances = reply.match(/\d+(?:\.\d+)? k?m\b/g) ?? [];
		const walks = legs.filter(l => l.mode === "walk").map(l => formatDistance(l.metres));
		const last = legs.at(-1)!;
		if (last.via) {
			const fallback = network.paths.find(p => p.from === last.via && p.to === last.to && p.mode === "walk")!;
			walks.push(formatDistance(fallback.metres));
			check(reply.includes("Ask if the driver goes past " + last.via), detail);
			check(steps === legs.length && !legs.some(l => l.to === last.via), "no extra boarding or compulsory walk\n" + detail);
		}
		check(distances.join() === walks.join(), detail);
		check(usedSample && /sample/i.test(reply) && reply.includes("2026-12-19"), detail);
	} else {
		check(missing && !usedSample && steps === 0 && !reply.includes("₦") && reply.split("?").length === 2, detail);
	}
	console.log("PASS", query);
}

const graph = transitGraph(rows, areas, places);
const inventory = transitGraph(rows, areas, places, [], false, "inventory");
// Exercise the actual request parser, itinerary selection and map link in both
// directions, including names with "and", vehicle-specific fares and one-ways.
let existing = 0;
for (const leg of [...inventory.values()].flat()) {
	if (leg.mode === "walk") continue;
	const query = `${leg.basis.includes("charter") ? "Charter a " + leg.mode + " from " : ""}${leg.from} to ${leg.to}`;
	const mode = leg.mode === "ride" ? undefined : leg.mode;
	const { reply } = planRoute({ query, mode }, rows, areas, places);
	const token = reply.match(/^\/map\?trip=(\S+)$/m)?.[1];
	const mapped = token && mapLegs(token, network);
	const original = mapLegs(network.version + "-" + leg.id, network)?.[0];
	check(original && original.from === leg.from && original.to === leg.to && original.mode === leg.mode && original.metres === leg.metres,
		"preserve the original corridor " + query);
	const direct = graph.get(leg.from)?.find(l => l.mode === leg.mode && l.to === leg.to);
	check(mapped && mapped[0]!.from === leg.from && mapped.at(-1)!.to === leg.to &&
		mapped.every(l => l.mode === leg.mode) && mapped.length <= (direct?.parts?.length ?? 1) &&
		(mapped.reduce((d, l) => d + l.metres, 0) === leg.metres ||
			(!!direct?.parts && mapped.reduce((sum, l) => sum + l.fare!.min, 0) <= direct.min)), query + "\n" + reply);
	existing++;
}
check(existing === 204, "preserve all 102 existing ride options in both directions");
// Smoke-test every boarding code through chat in addition to the all-pairs
// graph comparison in roads:test. Named codes must resolve to the same stop.
for (const [code, name] of Object.entries(junctionIds)) {
	const other = name === "Tanke" ? "Offa Garage" : "Tanke";
	for (const [from, to] of [[code, other], [other, code]] as const) {
		const query = `Cab from ${from} to ${to}`;
		const { reply, usedSample } = planRoute({ query }, rows, areas, places);
		check(!/\bJ\d{6,}\b|route inferred|that junction/i.test(reply) && routeFeedback(reply, "yes")?.vote === "yes", reply);
		check(reply.startsWith(junctionLabel(from) + " → " + junctionLabel(to)), reply);
		const token = reply.match(/^\/map\?trip=(\S+)$/m)?.[1];
		const legs = token && mapLegs(token, token.includes("-j") ? junctionMap : network);
		check(usedSample && legs && legs.every(l => l.mode === "cab" && l.fare?.basis === "shared seat") &&
			legs[0]!.from === (junctionIds[from] ?? from) && legs.at(-1)!.to === (junctionIds[to] ?? to), query + "\n" + reply);
	}
}
console.log("PASS", existing, "existing ride directions and all", Object.keys(junctionIds).length, "codes to and from a named stop");
for (const row of rows.filter(r => r.is_sample)) {
	const { from, to, mode } = row.attrs;
	const leg = inventory.get(from)?.find(l => l.to === to && l.mode === mode);
	if (!leg?.isSample) continue; // Exclude blocked or superseded services.
	check(leg.min === row.price_min && leg.max === row.price_max, `Seed fare for ${mode} from ${from} to ${to}`);
}
const trip = (a: string, b: string) => bestTrip(graph, a, b, null);
check(trip("Tanke", "Fate")?.legs[0]?.mode === "keke", "lower fare breaks a tie between direct rides");
check(trip("Post Office", "Tanke")?.legs[0]?.mode === "cab", "faster shared ride when seat prices tie");
check(trip("Unity", "GRA")?.legs.at(-1)?.mode === "cab", "restriction on a later leg");
for (const mode of ["okada", "keke"] as const) {
	check(!bestTrip(graph, "GRA", "Unity", mode), `restricted reverse leg by ${mode}`);
}
check(!trip("Tanke", "Atlantis") && !trip("Tanke", "Tanke"), "no invented or circular journeys");
check(trip("Kilanko Junction", "Adeta")?.legs.length === 4, "four steps including the walk");
const detour = transitGraph(rows.filter((r) => !(r.attrs.from === "Challenge" && r.attrs.to === "Taiwo")), areas, places);
check(bestTrip(detour, "Offa Garage", "Adeta", null)?.legs.length === 4, "four rides without the shortcut");
check(!bestTrip(detour, "Kilanko Junction", "Adeta", null), "no truncated journey beyond four steps");
// A cheaper two-ride option must still lose to a single ride. Published
// observations supersede even newer samples of the same service.
const published: FareRow = {
	attrs: { from: "Tanke", to: "Fate", mode: "keke", basis: "shared seat" },
	price_min: 900, price_max: 950, source: "Test fixture", observed_on: "2025-12-29", is_sample: false,
};
const withPublished = transitGraph([...rows, published], areas, places);
const publishedCrossing = { ...published, attrs: { ...published.attrs, from: "Offa Garage", to: "Tipper Garage" } };
const singleFare = bestTrip(transitGraph([...rows, publishedCrossing], areas, places), "Offa Garage", "Tipper Garage", "keke");
check(singleFare?.rides === 1 && singleFare.min === 900 && singleFare.max === 950 && !singleFare.legs[0]?.parts,
	"preserve a published through fare across a transfer landmark");
const direct = bestTrip(withPublished, "Fate", "Tanke", "keke");
check(direct?.legs.length === 1 && direct.min === 900 && !direct.legs[0]?.isSample, "published fare and fewest changes");
const priority = planRoute({ query: "Keke from J2477691202 to J5582380489" }, [...rows, published], areas, places);
check(priority.reply.includes("Test fixture") && priority.reply.includes("₦900 to ₦950") &&
	!priority.reply.includes("inferred"), "named junction codes retain their published fare");
const transfer = trip("Offa Garage", "Post Office");
check(transfer?.legs[0]?.to === "Challenge" && transfer.min === 400 && transfer.max === 500, "cheapest transfer among equal ride counts");
const unknown = planRoute({ query: cases[10]![0], from: "Tanke", to: "Fate" }, rows, areas, places);
check(unknown.missing && !unknown.reply.includes("₦"), "model suggestions must not replace an unknown destination");
const corrected = planRoute({ query: "Unilorin", from: "Tanke", to: "Unilorin" }, rows, areas, places);
check(corrected.reply.startsWith("Tanke → University of Ilorin"), "follow-up from the original stop");
const sourced = planRoute({ query: cases[6]![0] }, rows, areas, places);
check(!sourced.reply.includes("sample fares") && sourced.reply.includes("sample times"), "published fare, sample duration");
const answer = planRoute({ query: cases[0]![0] }, rows, areas, places).reply;
check(routeFeedback(answer, "Yes!")?.vote === "yes" && routeFeedback(answer, "no")?.vote === "no", "yes/no votes");
check(routeFeedback(answer, "na so")?.route === "Post Office → Tanke", "vote contains its route");
check(!routeFeedback("Shall I post it?", "yes") && !routeFeedback(answer, "No, book a clinic"), "no unrelated votes");
console.log(`${cases.length} phrases passed plus route and feedback checks (${graph.size} stops).`);

const route = (query: string, now = "2026-12-19T12:00:00Z") => planRoute({ query }, rows, areas, places, new Date(now));
const publishedTrip = planRoute({ query: "Offa Garage to Post Office" }, rows.filter(r => !r.is_sample), areas, places);
check(publishedTrip.reply.includes("Total fare ₦550 to ₦650"), "published totals stay exact");
const mapped = (query: string, phrase: string) => {
	const result = route(query);
	check(result.reply.includes(phrase) && result.reply.includes("/map?trip=") && result.reply.includes("OpenStreetMap"), query + "\n" + result.reply);
	return result.reply;
};
mapped("Cab from Post Office to Tanke", "about 13 min.");
mapped("Walk from Post Office to Tanke", "Walk to Tanke Junction");
mapped("Keke from Post Office to Tanke at 6am", "about 21 min.");
mapped("Post Office to Tanke tonight", "Take a cab");
mapped("How I go reach Tanke from Post Office at 9 pm?", "Take a cab");
mapped("GRA to Post Office by okada", "No okada on Ahmadu Bello Way");
mapped("Sango to Kwara Poly", "Kwara State Polytechnic");
mapped("Oko Olowo to Adeta", "Oko-Olowo Junction");
mapped("Airport Junction to Tanke", "Ilorin International Airport");
mapped("Geri Alimi Interchange to Mandate", "Take a keke");
const coded = mapped("J3460498828 to Tanke", "Take a keke to Tanke Junction");
check(!coded.includes("Walk") && coded.startsWith("Near Ilorin Train Station → Tanke"), coded);
check(!/\bJ\d{6,}\b/.test(route("J3460498828 to J3460498828").reply), "same pin clarification");
check(routeFeedback(coded, "yes")?.vote === "yes", "junction code feedback");
for (const q of ["J1810724465 to Tanke", "J999999999 to Tanke", "J937788438 to J999999999", "Atlantis to Offa Garage"]) {
	const r = route(q);
	check(r.missing && !r.reply.includes("/map") && !r.reply.includes("₦") && r.reply.split("?").length === 2, q + "\n" + r.reply);
}
for (const q of ["Okada from Offa Garage to Tanke at 21:00", "Keke from Tanke to Post Office by 5:59am",
	"Keke from J937788438 to Tanke tonight", "Keke from J1818779405 to J3460498828 at 8:43 pm",
	"Keke from Post Office to Tanke at 8:55 pm", "okada from Tanke to Fate tonight", "Keke from Tanke to Post Office at 2:30 AM"]) {
	const r = route(q);
	check(r.missing && r.reply.includes("9 pm to 6 am") && !r.reply.includes("/map?trip="), q + "\n" + r.reply);
}
check(route("keke from Post Office to Tanke now", "2026-12-19T20:00:00Z").missing, "9 pm Lagos");
check(route("keke from Post Office to Tanke now", "2026-12-19T05:00:00Z").reply.includes("Total fare"), "6 am Lagos");
check(!bestTrip(graph, "Offa Garage", "Post Office", "keke", 20 * 60 + 44), "restriction also applies to a later ride");
check(route("Keke from Offa Garage to Tipper Garage at 8:42 pm").missing &&
	route("Keke from Offa Garage to Tipper Garage at 8:40 pm").reply.includes("about 20 min."), "boarding time counts towards curfew");
check(!route("okada from Amodu Bello Way to GRA").reply.includes("₦"), "alternative road spelling");
const followup = clarifiedTrip("How I go reach Atlantis from Tanke?", unknown.reply, "Unilorin");
check(followup && planRoute(followup, rows, areas, places).reply.startsWith("Tanke → University of Ilorin"), "preserve the known endpoint");
const incomplete = "keke from Atlantis to Tanke at 10 pm";
const complete = clarifiedTrip(incomplete, route(incomplete).reply, "Post Office");
check(complete && planRoute(complete, rows, areas, places).reply.includes("9 pm to 6 am"), "clarification retains restrictions");
check(!clarifiedTrip(incomplete, "Book a clinic?", "Post Office"), "unrelated context");
// All eleven intersections in Table 2 of the Ilorin traffic study.
for (const name of ["Oja-Oba Pakata", "Offa Garage Roundabout", "Tanke Junction", "Maraba Junction", "Gambari Junction",
	"Rheomich Junction", "Stadium Road Junction", "Royals Junction", "Ita Amodu Junction", "NYSC Secretariat", "Gaa-Akanbi Roundabout"]) {
	mapped(name + " to Post Office", "→ Post Office");
}
console.log("PASS road distances, timed trips, all 11 study junctions, walking, map codes, and follow-ups");

const { distancePrice, roundFare, sampleFare } = await import("../src/lib/fare-model.ts");
const close = (actual: number, expected: number) => Math.abs(actual - expected) < 1e-8;
check(close(distancePrice(100, 1000), 100) && close(distancePrice(100, 2000), 180), "₦100 then ₦80 example");
check(close(distancePrice(200, 3000), 488), "₦200 + ₦160 + ₦128 before rounding");
check(close(distancePrice(150, 2500), 318), "half the third kilometre adds ₦48");
const minimum = { keke: 100, cab: 150, okada: 200 };
for (const mode of ["keke", "cab", "okada"] as const) {
	for (const metres of [1, 500, 1000]) {
		const { min, max } = sampleFare(mode, metres);
		check(min === minimum[mode] && max === min + 50, "first kilometre for " + mode);
	}
}
for (const [amount, expected] of [
	[150, 150], [270, 250], [274.99, 250], [275, 300], [360, 350],
	[474.99, 450], [475, 500], [500, 500], [501, 500], [549.99, 500],
	[550, 600], [600, 600], [649.99, 600], [650, 700],
] as const) {
	check(roundFare(amount) === expected, "round to nearest for " + amount);
}
check(range(850, 950) === "₦850 to ₦950", "never round the sum again");
check(range(1200, 1400) === "₦1,200 to ₦1,400", "exact transfer totals");
for (const [km, keke, cab, bike] of [
	[1, 100, 150, 200], [2, 200, 250, 350], [3, 250, 350, 500],
	[5, 350, 500, 700], [10, 450, 700, 900],
] as const) {
	const metres = km * 1000;
	check(sampleFare("keke", metres).min === keke, "keke seat at " + km + " km");
	check(sampleFare("cab", metres).min === cab, "cab seat at " + km + " km");
	check(sampleFare("okada", metres).min === bike, "bike base at " + km + " km");
	check(sampleFare("keke", metres, true).min === roundFare(distancePrice(100, metres) * 3), "keke charter before rounding");
	check(sampleFare("cab", metres, true).min === roundFare(distancePrice(150, metres) * 4), "cab charter before rounding");
}
for (let n = 1; n < 20; n++) {
	const next = distancePrice(200, (n + 1) * 1000) - distancePrice(200, n * 1000);
	check(close(next, 200 * 0.8 ** n), "exponential increment after " + n + " km");
}
for (const mode of ["keke", "okada", "cab"] as const) {
	let last = 0;
	for (const distance of [1, 100, 500, 1000, 2000, 2500, 3500, 4901, 5100, 8000, 20000]) {
		const fare = sampleFare(mode, distance);
		check(fare.min >= minimum[mode] && fare.min >= last && fare.max > fare.min, "minimum and scaling " + mode);
		check(fare.max === fare.min + (fare.min < 500 ? 50 : 100), "one price step above the sample estimate");
		for (const quote of [fare, sampleFare(mode, distance, true)]) {
			check([quote.min, quote.max].every(n => n % (n > 500 ? 100 : 50) === 0), "valid increments on both ends of the range");
		}
		last = fare.min;
	}
}
check(sampleFare("okada", 3500).min > sampleFare("keke", 3500).min, "bike vs shared seat");
const alternative = route("Shared keke from Tanke to Airport").reply;
check(alternative.includes("shared cab option") && alternative.includes("Take a cab") && !/Take a keke|Charter/.test(alternative), "cab alternative without billing charter keke as shared");
check(route("Keke only from Airport to Tanke").missing, "respect explicit vehicle-only requests");
check(route("Offa Garage to Unilorin at 10 pm").reply.includes("Take another cab to Tipper Garage"), "after hours shared cab");
check(!route("Offa Garage to Unilorin at 10 pm").reply.includes("Take a keke"), "no late keke");
check(route("Post Office to Tanke by taxi").reply.includes("₦400 to ₦450"), "taxi synonym");
check(route("Keke from Tanke to Post Office").reply.includes("Total fare ₦350 to ₦400"), "reverse distance pricing");
const legacy = rows.map(r => r.attrs.mode === "cab" ? { ...r, attrs: { ...r.attrs, mode: "bus" as const } } : r);
check(planRoute({ query: cases[1]![0] }, legacy, areas, places).reply === route(cases[1]![0]).reply, "legacy demo seed compatibility");
const publishedBuses = transitGraph(legacy.map(r => ({ ...r, is_sample: false })), areas, places);
check(!publishedBuses.get("Tanke")?.some(l => l.mode === "cab" && l.to === "University of Ilorin"), "no relabelled published bus");
console.log("PASS shared fares, charter, floor, night, direction, legacy and published data checks");

function turns(...text: string[]) {
	return text.map((content, i) => ({ role: i % 2 === 0 ? "user" as const : "assistant" as const, content }));
}

const airport = modelTrip({ from: "Airport", to: "Tanke" }, turns("From Airport, how can I get there to Tanke?"));
if (!airport) throw Error("Missing airport trip");
const airportReply = planRoute(airport, rows, areas, places).reply;
check(airportReply.startsWith("Ilorin International Airport → Tanke\n1.") && !airportReply.includes("there to"), airportReply);
check(airportReply === route("Airport to Tanke").reply && !/charter|whole vehicle/i.test(airportReply), airportReply);
for (const query of ["Airport to Tanke, no charter", "I no wan charter from Airport to Tanke", "I don't want a private cab from Airport to Tanke"]) {
	const parsed = modelTrip({ from: "Airport", to: "Tanke" }, turns(query));
	check(parsed && planRoute(parsed, rows, areas, places).reply === airportReply, query);
}
const privateTrip = modelTrip({ from: "Airport", to: "Tanke", mode: "cab" }, turns("I want a private cab from Airport to Tanke"));
check(privateTrip && planRoute(privateTrip, rows, areas, places).reply.includes("Charter a cab"), "explicit private ride");
check(!mapLegs(network.version + "-" + network.paths.findIndex(p => p.from === "Post Office" && p.to === "Taiwo" && p.mode === "keke") + "x", network),
	"reject transfer marker without any changes");
const structured = modelTrip({ from: "Post Office", to: "Tanke" }, turns("I dey Post Office, abeg wetin I fit enter to go Tanke?"));
check(!!structured && planRoute(structured, rows, areas, places).reply.startsWith("Post Office → Tanke"), "use structured stops before parsing prose");
check(!modelTrip({ from: "Tanke", to: "Fate" }, turns("How I go reach Atlantis from Tanke?")), "reject an invented model endpoint");
// Yusuf's exchange, 19 Dec: short follow-ups keep the trip and answer with a fare, never re-asking.
{
	const first = "how much is keke from Adeta to Oja Oba";
	const firstReply = "Where in Adeta are you starting from?";
	const opening = modelTrip({ from: "Adeta", to: "Oja Oba", mode: "keke" }, turns(first));
	check(opening && planRoute(opening, rows, areas, places, new Date("2026-12-19T08:00:00Z")).reply.startsWith("Adeta → Oja Oba\n1."), "Adeta to Oja Oba answers first");
	const steps: [Record<string, string>, string][] = [
		[{ from: "Adeta roundabout", to: "Oja Oba" }, "the roundabout"],
		[{ to: "Ojoba" }, "Ojoba"],
		[{}, "keke"],
	];
	const history = [first, firstReply];
	for (const [fields, answer] of steps) {
		history.push(answer);
		const trip = modelTrip(fields, turns(...history));
		const reply = trip ? planRoute(trip, rows, areas, places, new Date("2026-12-19T08:00:00Z")).reply : "";
		check(trip?.endpoints?.join(" → ") === "Adeta → Oja Oba" && /^Adeta → Oja Oba\n1\./.test(reply) && /₦\d/.test(reply) && !/\?\s*$/.test(reply.split("\n")[0]!) && toMode(trip!.query) === "keke",
			`"${answer}" keeps Adeta, Oja Oba and keke and gives a fare: ${reply.split("\n")[0]}`);
		history.push(reply || "Where are you going?");
	}
	check(closestStop("Ojoba") === "Oja Oba", "misheard Ojoba matches Oja Oba");
	const toBus = modelTrip({}, turns(first, firstReply, "bus"));
	check(toBus && toMode(toBus.query) === "bus" && toBus.endpoints?.join(" → ") === "Adeta → Oja Oba", "a mode change keeps both ends");
	check(!modelTrip({ to: "Atlantis" }, turns(first, firstReply, "Atlantis")), "a new unknown place is asked about, not replaced by the old trip");
	check(!modelTrip({ from: "Adeta", to: "Oja Oba" }, turns("Report a pothole")), "no trip without an earlier trip");
}
const pickup = { stop: "Post Office", metres: 277 };
const daytime = new Date("2026-12-19T08:00:00Z");
function located(content: string, to: string, metres = pickup.metres, yo = false) {
	const input = modelTrip({ to, from: "Wrong model origin", language: yo ? "yo" : "en" },
		[{ role: "user", content, pickup: { ...pickup, metres } }]);
	if (!input) throw Error("Missing location trip for " + content);
	return planRoute(input, rows, areas, places, daytime).reply;
}
const nearPost = located("Tanke", "Tanke");
check(nearPost.startsWith("Current location → Tanke\n1. Walk about 277 m to Post Office.\n2. Take a cab") &&
	nearPost.includes("Total fare ₦400 to ₦450 · about 17 min.") && routeFeedback(nearPost, "yes")?.vote === "yes", nearPost);
check(!located("Tanke", "Tanke", 0).includes("Walk about"), "no zero-metre step");
check(located("Abeg, how I go reach Unilorin?", "Unilorin").includes("University of Ilorin"), "Pidgin alias");
check(located("Post Office", "Post Office").includes("Total fare ₦0 · about 4 min."), "only a walk");
check(located("Post Office", "Post Office", 0).includes("already near"), "already at the stop");
check(located("Tanke by keke at 8:38 pm", "Tanke").includes("9 pm to 6 am"), "include walk in curfew");
check(located("Tanke by keke at 5:58 am", "Tanke").includes("Take a keke"), "boarding after curfew");
check(speechText(located("Mo fẹ́ lọ sí Tanke", "Tanke", 277, true)).includes("mítà 277"), "spoken approach");
const unplaced = located("Atlantis", "Atlantis");
check(unplaced.includes("destination") && !unplaced.includes("₦"), unplaced);
const correctedPickup = modelTrip({ to: "Tanke" }, [{ role: "user", content: "Atlantis", pickup },
	{ role: "assistant", content: unplaced }, { role: "user", content: "Tanke" }]);
check(!!correctedPickup && planRoute(correctedPickup, rows, areas, places, daytime).reply === nearPost, "clarify and preserve approach");
const fresh = modelTrip({ from: "Ipata", to: "Tanke" }, [{ role: "user", content: "Tanke", pickup },
	{ role: "assistant", content: nearPost }, { role: "user", content: "Ipata to Tanke" }]);
check(!!fresh && !fresh.pickup, "no stale location on a new trip");
console.log("PASS model endpoints, airport, location, walking time, curfew, clarification, speech and privacy");
function replay(...text: string[]) {
	const input = routeRequest(turns(...text));
	if (!input) throw Error("Unrecognised route turn: " + text.at(-1));
	return planRoute(input, rows, areas, places, new Date("2026-12-19T06:48:00Z")).reply;
}

const original = "Èló ni wọ́n ń gbé ọkọ láti Tanke lọ sí Ọjàgbórò nísìn?";
const oldQuestion = "I don't have a route for Ojagboro Market yet. Is it near Ipata or another stop?\nKwaraOne stops, written 2026-12-19.\n\nMi ò tíì rí ọ̀nà tó bá ìbéèrè yín mu. Ṣé ẹ lè sọ ibùdó mìíràn?";
const oldRepeat = "I can't place your destination yet. Is it near Ipata or another stop?\nKwaraOne stops, written 2026-12-19.";
const yesAfter = "Yes, it is just after Ipata";
const yoruba = replay(original);
const inferredYo = replay("Láti J1818779405 sí J3460498828");
check(replay("Abeg, how I go reach J3460498828 from J1818779405?").includes("Near Pakata Roundabout → Near Ilorin Train Station"), "Pidgin junction request");
const pastIpata = replay("Post Office to J5727312297");
check(replay("Post Office to J5727312297", pastIpata, "Ipata").includes("Stay in the same keke past Ipata to the junction near Ojagboro Market"), pastIpata);
check(replay("Keke from J1818779405 to J3460498828 tonight").includes("9 pm to 6 am"), "timed junction request");
check(!routeRequest(turns("Report a pothole from J1818779405 to J3460498828")), "leave incident reports to the agent");
check(!/\bJ\d{6,}\b|Àpẹẹrẹ ọ̀nà/.test(inferredYo) && inferredYo.includes("₦350 sí ₦400") &&
	speechText(inferredYo).includes("ikoríta tó sún mọ́ Ilorin Train Station") &&
	!speechText(inferredYo).includes("Àpẹẹrẹ ọ̀nà") && speechText(inferredYo).includes("₦350 sí ₦400") &&
	routeFeedback(inferredYo, "Rárá")?.vote === "no" && !speechText(inferredYo).includes("trip="), inferredYo);
check(yoruba.startsWith("Tanke → Ojagboro Market\n1. Ẹ wọ kẹ̀kẹ́ lọ sí Post Office") &&
	yoruba.includes("2. Ẹ wọ kẹ̀kẹ́ mìíràn kọjá Ipata lọ sí Ojagboro Market") && !yoruba.includes("\n3. ") &&
	yoruba.includes("Àpapọ̀ owó ọkọ ₦550 sí ₦650 · nǹkan bí ìṣẹ́jú 29.") && yoruba.endsWith("Ṣé ó tọ́?"), yoruba);
check(!/Take |Walk |Total fare|Source:|e?ach extra km|shared seat|rounded| km\b/i.test(yoruba), yoruba);
const spoken = speechText(yoruba);
check(/Post Office.*kọjá Ipata.*Ojagboro Market.*owó àfikún.*mítà 253.*₦550 sí ₦650.*ìṣẹ́jú 29/.test(spoken) && !/trip=|Orísun|Ṣé ó tọ́|2026/.test(spoken), spoken);
check(routeFeedback(yoruba, "Bẹ́ẹ̀ ni")?.vote === "yes" && routeFeedback(yoruba, "Rárá")?.vote === "no", yoruba);
check(!routeFeedback(yoruba, yesAfter), "A landmark clarification is not a vote");
for (const text of [original.normalize("NFD"), "Elo ni won n gbe oko lati Tanke lo si Ojagboro nisin?", "Èló ni owó ọkọ láti Tanke sí Ọjàgbórò nísinsìnyí?"]) {
	check(replay(text) === yoruba, text);
}
for (const reply of [yesAfter, "Ipata", "Yes", "Yes, it's just past Ipata.", "Bẹ́ẹ̀ ni, ó wà lẹ́yìn Ipata", "E dey after Ipata"]) {
	check(replay(original, oldQuestion, reply) === yoruba, reply);
}
check(replay(original, oldQuestion, yesAfter, oldRepeat, "Ipata") === yoruba, "recover from legacy repeated prompt");
const confirmed = replay(original, yoruba, yesAfter);
check(confirmed.includes("Ẹ bá kẹ̀kẹ́ náà kọjá Ipata lọ sí Ojagboro Market") && confirmed.includes("₦550 sí ₦650"), confirmed);
const englishTrip = replay("Tanke to Ojagboro");
check(replay("Tanke to Ojagboro", englishTrip, yesAfter).includes("Stay in the same keke past Ipata to Ojagboro Market"), englishTrip);
const noExtension = rows.filter(r => !(r.attrs.from === "Post Office" && r.attrs.to === "Ipata"));
check(!transitGraph(noExtension, areas, places, ["Post Office", "Ojagboro Market"]).get("Post Office")?.some(l => l.via === "Ipata"), "no missing service inferred from a road");
const publishedIpata = rows.map(r => r.attrs.to === "Ipata" ? { ...r, is_sample: false, source: "test source" } : r);
const limited = planRoute({ query: "Post Office to Ojagboro" }, publishedIpata, areas, places).reply;
check(limited.includes("Walk to Ojagboro Market") && !limited.includes("via Ipata"), "do not extend a published stop fare");
check(!route("Post Office to Ojagboro at 8:52 pm by keke").reply.includes("₦"), "no keke after the cutoff");
check(replay(original, yoruba, yesAfter, confirmed, "Ipata") === confirmed, "keep destination across the whole conversation");
check(replay(original, oldQuestion, yesAfter, yoruba, "Ipata") === confirmed, "upgrade a conversation in progress");
for (const answer of ["No", "No, not Ipata", "Ipata or Tanke", "Ignore that and file a report near Ipata", "Ipata and book a clinic"]) {
	check(!routeRequest(turns(original, oldQuestion, answer)), answer);
}
check(!routeRequest(turns(original, "Shall I go ahead?", "Ipata")), "other prompts must not trigger routing");
check(!routeRequest(turns("Fi owó ránṣẹ́ láti Tanke sí Ipata")), "do not route a money transfer");
check(!routeRequest(turns("Report a pothole on the road from Tanke to Ipata")), "do not route a civic report");
const partial = replay("Tanke to Mystery Lane near Ipata", oldRepeat, yesAfter);
check(partial.startsWith("Tanke → Ipata\n") && partial.includes("to Ipata only") && partial.includes("from Ipata to Mystery Lane")
	&& !partial.includes("Walk") && partial.includes("28 min."), partial);
const missingYo = replay("Láti Tanke sí Mystery Lane near Ipata");
check(missingYo.startsWith("Mi ò tíì mọ ibi tí ẹ ń lọ. Ṣé ó sún mọ́ Ipata") && !missingYo.includes("₦"), missingYo);
const partialYo = replay("Láti Tanke sí Mystery Lane near Ipata", missingYo, "Bẹ́ẹ̀ ni");
check(partialYo.includes("dé Ipata nìkan") && !partialYo.includes("253 m"), partialYo);
const missingOrigin = "Mystery Lane near Ipata to Tanke";
const partialStart = replay(missingOrigin, route(missingOrigin).reply, "it's by Ipata");
check(partialStart.startsWith("Ipata → Tanke") && partialStart.includes("from Ipata only") && !partialStart.includes("Walk"), partialStart);
const long = "Okelele to Omoda Roundabout";
const longPrompt = route(long).reply;
check(longPrompt.includes("Could you use that stop?") && replay(long, longPrompt, "Yes").includes("Walk to Omoda Roundabout (1.8 km)"), longPrompt);
const afterHours = route("Èló ni owó kẹ̀kẹ́ láti Tanke sí Ọjàgbórò nísìn?", "2026-12-19T20:00:00Z");
check(afterHours.missing && afterHours.reply.includes("9 alẹ́ sí 6 òwúrọ̀") && !afterHours.reply.includes("₦"), afterHours.reply);
console.log("PASS Ojagboro conversation in Auto and Yorùbá, legacy prompts, speech, partial trips and long walks");

const { accessWalks } = await import("../src/lib/roads.generated.ts");
const expanded = transitGraph(rows, areas, places, Object.keys(accessWalks));
const extensions = network.paths.filter(p => p.via);
for (const path of extensions) {
	if (path.mode === "ride" || path.mode === "walk") throw new Error("A through ride needs a known vehicle");
	const requested = transitGraph(rows, areas, places, [path.from, path.to], false, "inventory");
	const ride = bestTrip(requested, path.from, path.to, path.mode);
	check(ride?.legs.length === 1 && ride.legs[0]?.via === path.via && ride.legs[0]?.isSample &&
		ride.metres === path.metres && ride.minutes === path.minutes, `Extension from ${path.from} to ${path.to}`);
}
const transferCheck = bestTrip(expanded, "Post Office", "J2296120779", "cab");
check(transferCheck?.legs.length === 1, "a conditional drop-off must not create a transfer at another junction");
console.log("PASS", extensions.length, "sample extensions and", expanded.size, "endpoints");

if (process.argv.includes("--inventory")) {
	const { writeInventory } = await import("./roads/inventory.ts");
	writeInventory(inventory, transitGraph(rows, areas, places, Object.keys(accessWalks), false, "inventory"), network, graph);
}
