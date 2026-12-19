import assert from "node:assert/strict";
import { checkJunctions } from "./junctions-test.ts";
import { checkPickups } from "./pickups-test.ts";
import { readFileSync } from "node:fs";
import { readNetwork, restrictedRoad, speed, continuesOnMainRoad, type Vertex } from "./network.ts";
import { junctionIds, roadIndex, roadVersion, stopAliases, accessWalks, continuations } from "../../src/lib/roads.generated.ts";
import { mapLegs, type NetworkData } from "../../src/lib/trip-map.ts";
import { placeStopLabels } from "../../src/lib/trip-markers.ts";

// Rounded screen coordinates from the 360 px trip overview. The walk
// button zooms in far enough to put both numbers back on the route.
for (const anchors of [
	[[109, 352], [113, 352], [150, 308], [169, 286], [205, 286], [251, 277]],
	[[103, 246], [103, 259], [260, 273]],
	[[45, 48], [45, 48], [45, 48], [310, 284]],
]) {
	const points = anchors.map(([x, y]) => ({ x: x!, y: y! }));
	const original = structuredClone(points);
	const labels = placeStopLabels(points);
	assert.deepEqual(points, original);
	assert.equal(labels.length, points.length);
	assert.deepEqual(labels.at(-1), points.at(-1));
	for (const [i, a] of labels.entries()) {
		assert(a.x >= 15 && a.x <= 345 && a.y >= 15);
		for (const b of labels.slice(i + 1)) assert(Math.hypot(a.x - b.x, a.y - b.y) >= 33);
	}
}
const overview = [{ x: 312, y: 142 }, { x: 155, y: 129 }, { x: 49, y: 76 }];
const arrival = placeStopLabels(overview, 360, true)[2]!;
assert(arrival.x >= 68 || arrival.y >= 108);
const topRight = { x: 308, y: 48 };
assert(placeStopLabels([topRight], 360, true)[0]!.y >= 74);
assert.equal(placeStopLabels([topRight], 360, false)[0], topRight);
const focusedWalk = [{ x: 120, y: 318 }, { x: 250, y: 323 }];
assert.deepEqual(placeStopLabels(focusedWalk), focusedWalk);
console.log("PASS crowded trip markers, coincident stops and zoomed-in walk");

const data: NetworkData = JSON.parse(readFileSync("public/ilorin-trips.json", "utf8"));
const { pins, stops, restricted } = JSON.parse(readFileSync("public/ilorin-junctions.json", "utf8")) as {
	restricted: [[number, number], [number, number]][];
	pins: [number, number, number, string | null, string][]; stops: [string, number, number][];
};
const { nodes, circles, ways } = readNetwork();
checkPickups(nodes, stops);
assert.equal(ways, 22374);
assert.equal(data.version, roadVersion);
assert.equal(Object.keys(roadIndex).length, data.paths.length);
const mapped = new Set(pins.map(([id]) => id));
for (const v of nodes.values()) {
	if (v.major.size >= 3 && v.lat >= 8.38 && v.lat <= 8.61 && v.lng >= 4.43 && v.lng <= 4.73) assert(mapped.has(v.id));
}
for (const circle of circles) assert(circle.some(id => mapped.has(id)));
assert.equal(pins.length, 483);
assert.equal(stops.length, 85);
assert.equal(Object.keys(junctionIds).length, 479);
for (const [id, , , label] of pins) {
	assert.equal(junctionIds["J" + id] ?? null, label);
	if (!label) assert(nodes.get(id)!.edges.every(e => e.road.tags.highway!.startsWith("motorway")));
	else if (!stopAliases[label]) assert(roadIndex[[label, accessWalks[label], "walk"].join("|")]);
}
for (const [name] of stops) assert(data.paths.some(p => p.from === name && p.to !== name));
console.log("PASS all major forks, roundabouts, boarding points and map codes");

const v: Vertex = { id: 1, lat: 8.5, lng: 4.5, edges: [], tags: {}, restricted: false, major: new Set() };
const e = { to: { ...v, id: 2 }, road: { id: 1, name: "", major: true, blocked: false, tags: { highway: "primary" } }, metres: 20, reverse: false };
function segment(tags: Record<string, string>, reverse = false) {
	return { ...e, reverse, road: { ...e.road, tags: { ...e.road.tags, ...tags } } };
}
assert(!speed(v, segment({ oneway: "yes" }, true), "cab"));
assert(!speed(v, segment({ oneway: "-1" }), "keke"));
assert(speed(v, segment({ oneway: "-1" }, true), "keke"));
assert(!speed(v, segment({ junction: "roundabout" }, true), "cab"));
assert(speed(v, segment({ oneway: "yes" }, true), "walk"));
assert(!speed(v, segment({ "oneway:foot": "yes" }, true), "walk"));
assert(!speed(v, segment({ access: "private" }), "walk"));
assert(!speed(v, segment({ motorcycle: "no" }), "okada"));
assert(!speed(v, segment({ highway: "footway" }), "keke"));
assert(!speed(v, segment({ highway: "motorway" }), "walk"));
assert(!speed(v, segment({ highway: "motorway" }), "okada"));
assert(!speed(v, segment({ highway: "motorway" }), "keke"));
assert(speed(v, segment({ highway: "footway" }), "walk"));
assert(speed(v, segment({ highway: "residential" }), "cab") < speed(v, e, "cab"));
assert(!speed(v, { ...e, road: { ...e.road, name: "Murtala Muhammad Road" } }, "okada"));
for (const name of ["Ahmadu Bello Way", "Amadu Bello Way", "Amodu Bello way", "Ahmadu Bello Road"]) assert(restrictedRoad(name, 0));
for (const mode of ["keke", "okada"] as const) {
	assert(!speed({ ...v, restricted: true }, e, mode));
	assert(!speed(v, { ...e, to: { ...e.to, restricted: true } }, mode));
	assert(!speed(v, { ...e, road: { ...e.road, blocked: true } }, mode));
}
assert(speed({ ...v, restricted: true }, e, "cab"));
console.log("PASS one-way streets, vehicle access, walking, road classes and banned crossings");

// A synthetic corridor with no transit names or known OSM IDs. Changing a
// way ID at a junction is fine if the named road continues straight ahead.
const start: Vertex = { ...v, edges: [] };
const hub: Vertex = { ...v, id: 2, lng: v.lng + 0.002, edges: [] };
const end: Vertex = { ...v, id: 3, lng: v.lng + 0.003, edges: [] };
const approach = { ...e.road, name: "Test Road" };
const extension = { ...approach, id: 9 };
start.edges.push({ ...e, road: approach, to: hub });
hub.edges.push({ ...e, road: extension, to: end });
const continues = () => continuesOnMainRoad([start, hub], [start, hub, end], "keke");
assert(continues());
extension.name = "Side Road";
assert(!continues());
extension.name = approach.name;
extension.blocked = true;
assert(!continues());
extension.blocked = false;
end.lng = v.lng + 0.001;
assert(!continues());
end.lng = v.lng + 0.003;
assert(!continuesOnMainRoad([start, hub], [start, end], "keke"));
assert(!continuesOnMainRoad([start, hub], [start, hub, end], "walk"));

// Check the exported polylines independently of the speed predicate.
const forbidden = new Set<string>();
for (const node of nodes.values()) {
	if (node.restricted) forbidden.add([+node.lat.toFixed(6), +node.lng.toFixed(6)].join(","));
}
assert(forbidden.size > 20);
assert(restricted.length > 20);
type Point = [number, number];
function side(a: Point, b: Point, c: Point) {
	return Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
}
for (const [id, path] of data.paths.entries()) {
	assert.deepEqual(roadIndex[[path.from, path.to, path.mode].join("|")], [id, path.metres, path.minutes]);
	assert(path.kinds.length && path.metres > 0 && path.minutes > 0);
	const [leg] = mapLegs(roadVersion + "-" + id, data)!;
	const touchesBello = leg!.points.some(p => forbidden.has(p.join(",")));
	if (path.mode === "okada" || path.mode === "keke") {
		assert(!touchesBello);
		// Also detect crossings without a shared OSM vertex.
		for (let i = 1; i < leg!.points.length; i++) {
			const a = leg!.points[i - 1]!, b = leg!.points[i]!;
			for (const [c, d] of restricted) {
				assert(!(side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0));
			}
		}
	}
	if (path.mode === "cab" && [path.from, path.to].includes("GRA")) assert(touchesBello);
}
const key = (s: string) => roadIndex[s]![0];
const keke = key("Post Office|Tanke|keke");
const cab = key("Post Office|Tanke|cab");
assert(data.paths[keke]!.metres > data.paths[cab]!.metres);
assert.notEqual(data.paths[keke]!.metres, data.paths[key("Tanke|Post Office|keke")]!.metres);
const good = roadVersion + "-" + keke + "." + key("Tanke|University of Ilorin|cab");
assert.equal(mapLegs(good, data)?.length, 2);
assert.equal(mapLegs("8a2c37f2d18f-29s.8s", data)?.at(-1)?.to, "Ipata");
const market = key("Ipata|Ojagboro Market|walk");
assert.equal(mapLegs("8a2c37f2d18f-29s.8s." + market, data), null);
assert.equal(mapLegs(roadVersion + "-29s.8s." + market, data)?.at(-1)?.metres, 253);
assert.equal(mapLegs("8d28575d5ba5-29s.8s." + market, data)?.at(-1)?.metres, 253);
for (const path of data.paths.slice(data.previousVersions!["8a2c37f2d18f"], data.previousVersions!["8d28575d5ba5"])) {
	assert.equal(path.mode, "walk");
	assert(path.metres <= 5000);
	assert(roadIndex[[path.to, path.from, "walk"].join("|")]);
}
const onward = key("Post Office|Ojagboro Market|keke");
assert.equal(mapLegs("8d28575d5ba5-29s." + onward + "s", data), null);
const direct = mapLegs(roadVersion + "-29s." + onward + "s", data)!;
assert.equal(direct.length, 2);
const ride = direct[1]!;
assert.deepEqual([ride.mode, ride.via, ride.to, ride.metres, ride.minutes], ["keke", "Ipata", "Ojagboro Market", 2142, 10]);
assert.deepEqual([ride.fare?.min, ride.fare?.max], [200, 250]);
assert.equal(ride.line.at(-1), data.paths[market]!.line.at(-1));
assert(ride.points.some(([lat, lng]) => lat === 8.499417 && lng === 4.561797));
assert(!ride.line.includes(data.paths[market]!.line[0]!)); // no U-turn to reach the opposite carriageway
assert(!roadIndex["Ojagboro Market|Post Office|keke"]);
assert(!roadIndex["Post Office|Ilorin South Local Government Secretariat|keke"]); // would double back
for (const leg of data.paths.filter(p => p.via)) {
	assert.equal(accessWalks[leg.to], leg.via);
	assert(continuations[leg.to]?.some(([from, mode]) => from === leg.from && mode === leg.mode));
	assert(roadIndex[[leg.from, leg.via, leg.mode].join("|")]);
	assert(roadIndex[[leg.via, leg.to, "walk"].join("|")]![1] <= 1500);
}
console.log("PASS continuous keke past Ipata, one fare and both older map versions");
for (const token of ["", "javascript:alert(1)", "000000000000-1", roadVersion + "-99999", good + ".0.0.0", good + "." + keke, roadVersion + "-" + keke + "." + cab]) {
	assert.equal(mapLegs(token, data), null);
}
console.log("PASS", data.paths.length, "mapped paths, valid transfers and rejection of bad or stale links");

// Offa Garage stays on Pipeline through CBN Junction, then changes vehicles
// at Tipper Garage. Test both the selected roads and the per-seat map prices.
const taiwo = mapLegs(roadVersion + "-" + key("Post Office|Taiwo|keke") + "s", data)![0]!;
assert.deepEqual([taiwo.fare?.min, taiwo.fare?.max], [100, 150]);
const unity = mapLegs(roadVersion + "-" + key("Post Office|Unity|keke") + "s", data)![0]!;
assert.deepEqual([unity.fare?.min, unity.fare?.max], [150, 200]);
const pipeline = key("Offa Garage|Tipper Garage|keke");
const campus = key("Tipper Garage|University of Ilorin|cab");
const through = mapLegs(roadVersion + "-" + pipeline + "s." + campus + "s", data)!;
assert.equal(through.length, 2);
assert(through[0]!.points.some(([lat, lng]) => lat === 8.468237 && lng === 4.587463));
assert(!through[0]!.kinds.includes("residential"));
assert(through[0]!.metres + through[1]!.metres < 15100);
assert.deepEqual(through.map(l => [l.fare?.min, l.fare?.max]), [[350, 400], [700, 800]]);
assert.equal(mapLegs(roadVersion + "-" + pipeline + "c", data)![0]!.fare?.min, 1000);
assert.equal(mapLegs(roadVersion + "-" + key("Offa Garage|Tipper Garage|okada") + "c", data), null);
assert.equal(mapLegs(roadVersion + "-" + key("Olunlade|Offa Garage|ride") + "s", data), null);
assert.equal(mapLegs(roadVersion + "-" + key("Ilorin Train Station|Challenge|walk") + "s", data), null);
assert(!speed(v, segment({ taxi: "no" }), "cab"));
assert(!speed(v, segment({ motorcar: "no" }), "cab"));
console.log("PASS Pipeline transfer, cab access and sample map pricing");
checkJunctions(nodes);
