// Compile actual directed paths once, off the Workers request path.
// pnpm roads:build or pnpm roads:test (recompute and compare every path).
import { readFileSync, writeFileSync } from "node:fs";
import { readNetwork, search, distance, speed, viaBello, continuesOnMainRoad, type Mode, type Vertex } from "./network.ts";
import { createHash } from "node:crypto";
import { sampleCorridors } from "../../src/lib/sample-corridors.ts";
import { stops } from "./stops.ts";
import { buildJunctions, roadNames } from "./junctions.ts";
import { buildPickups } from "./pickups.ts";
import { TRANSFER_HUBS, sharedParts, type RidePart, type RidePoint } from "../../src/lib/shared-rides.ts";

const { nodes, circles, timestamp, ways } = readNetwork();
const { fares, points, core, landmarks } = stops();
const check = process.argv.includes("--check");
const vertices = [...nodes.values()];
function connected(mode: Mode) {
	function visit(inbound: boolean) {
		const seen = new Set([nodes.get(2139320331)!]); // Unity
		for (const v of seen) for (const e of v.edges) {
			if (seen.has(e.to)) continue;
			const allowed = inbound ? speed(e.to, { ...e, reverse: !e.reverse, to: v }, mode) : speed(v, e, mode);
			if (allowed) seen.add(e.to);
		}
		return seen;
	}
	const out = visit(false);
	const back = visit(true);
	return new Set(vertices.filter(v => out.has(v) && back.has(v)));
}

const motor = connected("cab");
const keke = connected("keke");
const okada = connected("okada");
const anchors = new Map<string, Vertex>();
const aliases: Record<string, string[]> = {};
const labels = new Map<Vertex, string>();
function addStop(name: string, anchor: Vertex, spellings: string[]) {
	const other = labels.get(anchor);
	if (other) {
		aliases[other]!.push(name, ...spellings);
		return;
	}
	labels.set(anchor, name);
	anchors.set(name, anchor);
	aliases[name] = spellings;
}
for (const [name, point] of points) {
	let near = Infinity;
	let chosen: Vertex | undefined;
	const needsBike = fares.some(f => f.mode === "okada" && (f.from === name || f.to === name));
	for (const v of motor) {
		if (Math.abs(point.lat - v.lat) > 0.009) continue;
		if (core.has(name) && (!keke.has(v) || (needsBike && !okada.has(v)))) continue;
		const d = distance(point, v);
		if (d < near) { near = d; chosen = v; }
	}
	// A university polygon centre is not a boarding point. Use the nearest connected
	// campus road and tell users the map shows approximate boarding points.
	if (!chosen || near > (name === "University of Ilorin" ? 850 : 220)) throw Error("No boarding point: " + name);
	addStop(name, chosen, point.aliases);
}
const named = new Map(anchors);
const major = vertices.filter(v => v.major.size >= 3 && v.lat >= 8.38 && v.lat <= 8.61 && v.lng >= 4.43 && v.lng <= 4.73);
const junctions = new Set(major);
for (const circle of circles) {
	if (circle.some(id => junctions.has(nodes.get(id)!))) continue;
	const id = circle.find(id => motor.has(nodes.get(id)!)) ?? circle[0]!;
	junctions.add(nodes.get(id)!);
}
const junctionIds: Record<string, string> = {};
for (const v of junctions) {
	// Keep divided carriageways distinct. Don't guess an everyday name for
	// unnamed forks. The map exposes their OSM node code for exact lookup.
	const code = "J" + v.id;
	if (!motor.has(v) || v.edges.every(e => e.road.tags.highway?.startsWith("motorway"))) continue;

	const existing = labels.get(v);
	if (!existing) addStop(code, v, []);
	junctionIds[code] = existing ?? code;
}

type Path = NonNullable<ReturnType<ReturnType<typeof search>>>;
type Request = { from: string; to: string; mode: Mode; via?: string };
const services: (Request & { path: Path })[] = [];
const requests: Request[] = [];
function both(from: string, to: string, mode: Mode) {
	requests.push({ from, to, mode }, { from: to, to: from, mode });
}
for (const f of fares) {
	if (f.via) {
		if (f.via !== "Ahmadu Bello Way" || f.from !== "Post Office" || f.to !== "GRA") throw Error("Review new via road");
		if (f.mode === "cab") {
			const post = anchors.get(f.from)!, gra = anchors.get(f.to)!;
			services.push({ from: f.from, to: f.to, mode: "cab", path: viaBello(post, gra, nodes.get(2296178351)!) },
				{ from: f.to, to: f.from, mode: "cab", path: viaBello(gra, post, nodes.get(5579984202)!) });
		}
		continue;
	}
	both(f.from!, f.to!, f.mode as Mode);
}
for (const [from, to, mode] of sampleCorridors) both(from, to, mode);

const groups = new Map<string, Request[]>();
for (const r of requests) {
	const key = r.from + "|" + r.mode;
	if (!groups.has(key)) groups.set(key, []);
	groups.get(key)!.push(r);
}
for (const group of groups.values()) {
	const { from, mode } = group[0]!;
	const route = search(anchors.get(from)!, mode, new Set(group.map(r => anchors.get(r.to)!)));
	for (const r of group) {
		const path = route(anchors.get(r.to)!);
		if (!path) throw Error("No legal road path " + JSON.stringify(r));
		services.push({ ...r, path });
	}
}

// Direct walks up to 5 km are available on request. For a new landmark
// without a service, attach only its nearest short walk to a known hub.
const accessWalks: Record<string, string> = {};
const served = new Set([...requests, ...services].map(r => r.from));
for (const [from, origin] of named) {
	const nearby = [...named].filter(([, end]) => origin !== end && distance(origin, end) <= 5000);
	const walk = search(origin, "walk", new Set(nearby.map(([, v]) => v)), 4000);
	let shortest = 800;
	for (const [to, v] of nearby) {
		const path = walk(v);
		if (!path) continue;
		if (!served.has(from) && core.has(to) && path.metres <= shortest) {
			accessWalks[from] = to;
			shortest = path.metres;
		}
		if (!requests.some(r => r.mode === "walk" && r.from === from && r.to === to)) services.push({ from, to, mode: "walk", path });
	}
	if (!served.has(from) && !accessWalks[from]) throw Error("Missing boarding connection " + from);
}

// Preserve walking access for unnamed intersections. Check both directions
// segment by segment below. Motorway-only forks remain map-only.
const anonymous = [...anchors].filter(([name]) => !named.has(name));
const nearest = search([...named].filter(([name]) => served.has(name)).map(([, v]) => v), "walk", new Set(anonymous.map(([, v]) => v)));
for (const [from, v] of anonymous) {
	const path = nearest(v);
	if (!path) {
		delete junctionIds[from];
		continue;
	}
	const to = labels.get(path.path[0]!)!;
	accessWalks[from] = to;
	services.push({ from: to, to: from, mode: "walk", path },
		{ from, to, mode: "walk", path: { ...path, path: [...path.path].reverse() } });
}

// Keep walking-only landmarks out of the motorised junction graph.
const routing = buildJunctions(anchors, timestamp);

// Append landmark walks after the existing paths so saved trip IDs stay
// stable. Only snap to the connected pedestrian network and compute both
// directions independently. Never turn proximity into a vehicle service.
const baseCount = services.length;
const pedestrian = connected("walk");
const boarding = new Set(services.filter(s => s.mode !== "walk").map(s => anchors.get(s.from)!));
for (const hub of TRANSFER_HUBS) {
	if (!boarding.has(anchors.get(hub)!)) throw Error("Missing shared ride pickup: " + hub);
}
const candidates = new Map<string, Vertex>();
for (const [name, point] of landmarks) {
	if (point.lat < 8.38 || point.lat > 8.61 || point.lng < 4.43 || point.lng > 4.73) continue;
	let best = 120;
	for (const v of pedestrian) {
		if (Math.abs(v.lat - point.lat) > 0.0011) continue;
		const d = distance(point, v);
		if (d < best) { candidates.set(name, v); best = d; }
	}
}
const approach = search([...boarding], "walk", new Set(candidates.values()), 4000);
for (const [name, v] of candidates) {
	const inbound = approach(v);
	if (!inbound) continue;
	const hub = inbound.path[0]!;
	const outbound = search(v, "walk", new Set([hub]), 4000)(hub);
	if (!outbound) continue;
	const stop = labels.get(hub)!;
	anchors.set(name, v);
	aliases[name] = landmarks.get(name)!.aliases;
	accessWalks[name] = stop;
	services.push({ from: stop, to: name, mode: "walk", path: inbound }, { from: name, to: stop, mode: "walk", path: outbound });
}

// Consider destinations attached on foot to an existing ride's last stop.
// One search per origin and mode keeps this offline and direction-specific.
const walkCount = services.length;
const continuations: Record<string, [string, Mode][]> = {};
const walks = services.filter(s => s.mode === "walk" && accessWalks[s.to] === s.from && s.path.metres <= 1500);
const rideGroups = Map.groupBy(services.filter(s => s.mode !== "walk" && s.mode !== "ride"), s => s.from + "|" + s.mode);
for (const rides of rideGroups.values()) {
	const { from, mode } = rides[0]!;
	const byStop = new Map(rides.map(s => [s.to, s.path]));
	const choices = walks.filter(w => byStop.has(w.from) && w.to !== from && !byStop.has(w.to));
	if (!choices.length) continue;
	const route = search(anchors.get(from)!, mode, new Set(choices.map(w => anchors.get(w.to)!)));
	for (const { from: via, to } of choices) {
		const base = byStop.get(via)!;
		const path = route(anchors.get(to)!);
		if (path && path.metres > base.metres && continuesOnMainRoad(base.path, path.path, mode)) {
			services.push({ from, to, via, mode, path });
			(continuations[to] ??= []).push([from, mode]);
		}
	}
}

const coords: [number, number][] = [];
const ids = new Map<Vertex, number>();
function position(v: Vertex) {
	if (!ids.has(v)) {
		ids.set(v, coords.length);
		coords.push([+v.lat.toFixed(6), +v.lng.toFixed(6)]);
	}
	return ids.get(v)!;
}
const index: Record<string, [number, number, number]> = {};
const prefixes = new Map<number, number>();
const transfers: Record<number, RidePart[]> = {};
const paths = services.map(({ from, to, mode, via, path }, id) => {
	if (id === baseCount || id === walkCount) prefixes.set(id, coords.length);
	if (path.path[0] !== anchors.get(from) || path.path.at(-1) !== anchors.get(to) || !path.metres) throw Error("Bad endpoints " + from + " " + to);
	let length = 0;
	let seconds = 0;
	const points: RidePoint[] = [];
	const shared = mode === "cab" || mode === "keke";
	const kinds = new Set<string>();
	for (let i = 1; i < path.path.length; i++) {
		const a = path.path[i - 1]!, b = path.path[i]!;
		const edge = a.edges.find(e => e.to === b && speed(a, e, mode));
		if (!edge) throw Error("Disallowed or missing segment " + a.id + " " + b.id);
		kinds.add(edge.road.tags.highway!);
		length += edge.metres;
		if (shared) {
			seconds += edge.metres * 3.6 / speed(a, edge, mode);
			const name = i === path.path.length - 1 ? to : labels.get(b);
			if (name && (name === to || name === via || boarding.has(b) || junctions.has(b))) {
				points.push({ name, end: i, metres: length, seconds });
			}
		}
	}
	const parts = sharedParts(points, via);
	if (parts) transfers[id] = parts;
	if (Math.round(length) !== path.metres) throw Error("Bad distance");
	index[[from, to, mode].join("|")] = [id, path.metres, path.minutes];
	return { from, to, mode, via, metres: path.metres, minutes: path.minutes, kinds: [...kinds], line: path.path.map(position) };
});
// A previous link is safe only if the complete prefix still hashes to
// its version, and every referenced path belongs to that prefix.
function versionOf(pathCount: number, vertexCount: number) {
	return createHash("sha256").update(JSON.stringify({
		timestamp, coords: coords.slice(0, vertexCount), paths: paths.slice(0, pathCount),
	})).digest("hex").slice(0, 12);
}
const previousVersions = Object.fromEntries([...prefixes].map(([n, v]) => [versionOf(n, v), n]));
const version = versionOf(paths.length, coords.length);
const pins = [...junctions].map(v => [v.id, v.lat, v.lng, junctionIds["J" + v.id], roadNames(v)]);
// Describe the exact pin without moving it to a boarding stop. Use original
// place coordinates, before the road builder snaps them to a carriageway.
const references = [...points, ...landmarks].filter(([, p]) =>
	p.lat >= 8.38 && p.lat <= 8.61 && p.lng >= 4.43 && p.lng <= 4.73);
const pinNames = Object.fromEntries(Object.entries(junctionIds).map(([code, stop]) => {
	if (code !== stop) return [code, [stop, 0, ""]];
	const pin = anchors.get(code)!;
	const [name, point] = references.reduce((best, item) =>
		distance(pin, item[1]) < distance(pin, best[1]) ? item : best);
	const north = (pin.lat - point.lat) * 111195, east = (pin.lng - point.lng) * 109970;
	const side = Math.abs(north) > Math.abs(east) ? (north > 0 ? "north" : "south") : (east > 0 ? "east" : "west");
	return [code, [name, Math.round(distance(pin, point)), side]];
}));
const restricted = vertices.flatMap(v => v.edges.filter(e => !e.reverse && e.road.blocked)
	.map(e => [[v.lat, v.lng], [e.to.lat, e.to.lng]]));
const stopsOnMap = [...named].map(([name, v]) => [name, v.lat, v.lng]);
function emit(file: string, body: string) {
	if (!check) writeFileSync(file, body);
	else if (readFileSync(file, "utf8") !== body) throw Error("Stale data: " + file);
}
const pickups = buildPickups(vertices, boarding, labels, timestamp);
const pickupData = JSON.stringify(pickups) + "\n";
const pickupVersion = createHash("sha256").update(pickupData).digest("hex").slice(0, 12);
emit("public/ilorin-pickups.json", pickupData);
emit("src/lib/pickups.generated.ts", "// Generated by pnpm roads:build. © OpenStreetMap contributors, ODbL.\n" +
	"export const pickupVersion = " + JSON.stringify(pickupVersion) + ";\n" +
	"export const pickupStops = " + JSON.stringify(pickups.stops) + ";\n");
emit("public/ilorin-routing.json", JSON.stringify(routing.map) + "\n");
emit("src/lib/junctions.generated.ts", "// Generated by pnpm roads:build. © OpenStreetMap contributors, ODbL.\n" +
	'import type { JunctionIndex } from "./junction-graph.ts";\n' +
	"export const junctionIndex: JunctionIndex = " + JSON.stringify(routing.index) + ";\n");
const generated = (name: string, type: string, obj: object) =>
	"export const " + name + ": Record<string, " + type + "> = {\n" +
	Object.entries(obj).map(([k,v]) => "\t" + JSON.stringify(k) + ": " + JSON.stringify(v) + ",").join("\n") + "\n};\n";
emit("src/lib/shared-stops.generated.ts", "// Generated by pnpm roads:build. © OpenStreetMap contributors, ODbL.\n" +
	'import type { RidePart } from "./shared-rides.ts";\n' + generated("sharedStops", "RidePart[]", transfers));
emit("src/lib/junction-names.generated.ts", "// Generated by pnpm roads:build. KwaraOne stops and © OpenStreetMap contributors, ODbL.\n" +
	generated("pinNames", '[landmark: string, metres: number, side: "" | "north" | "south" | "east" | "west"]', pinNames));
emit("src/lib/roads.generated.ts", "// Generated by pnpm roads:build. © OpenStreetMap contributors, ODbL.\n" +
	"export const roadVersion = " + JSON.stringify(version) + ";\nexport const roadDate = " + JSON.stringify(timestamp.slice(0, 10)) + ";\n" +
	generated("roadIndex", "[number, number, number]", index) +
	generated("continuations", '[string, "keke" | "cab" | "okada"][]', continuations) +
	generated("accessWalks", "string", accessWalks) +
	generated("stopAliases", "string[]", Object.fromEntries(Object.entries(aliases).filter(([k]) => !/^J\d+$/.test(k)))) +
	generated("junctionIds", "string", junctionIds));
emit("public/ilorin-trips.json", JSON.stringify({ version, previousVersions, timestamp, coords, paths }) + "\n");
emit("public/ilorin-junctions.json", JSON.stringify({ timestamp, pins, stops: stopsOnMap, restricted }) + "\n");
console.log({ timestamp, ways, nodes: nodes.size, major: major.length, circles: circles.length, junctions: pins.length, routable: Object.keys(junctionIds).length, named: named.size, landmarks: (walkCount - baseCount) / 2, paths: paths.length, vertices: coords.length });
