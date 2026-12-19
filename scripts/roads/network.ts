// Offline only. The Worker reads the compiled legs, never the full road graph.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { pop, push, type Entry } from "../../src/lib/road-queue.ts";

type Tags = Record<string, string>;
type Extract = {
	timestamp: string;
	nodes: [number, number, number, Tags?][];
	ways: [number, number[], Tags, string][];
};
export type Mode = "walk" | "okada" | "keke" | "cab" | "ride";
export type Point = { lat: number; lng: number };
type Road = { id: number; name: string; tags: Tags; major: boolean; blocked: boolean };
export type Vertex = Point & {
	id: number; tags: Tags; edges: Edge[]; major: Set<number>; restricted: boolean;
};
type Edge = { to: Vertex; road: Road; metres: number; reverse: boolean };

export function distance(a: Point, b: Point) {
	return Math.hypot((b.lat - a.lat) * 111195, (b.lng - a.lng) * 109970);
}

// Amadu and Amodu are the spellings on the two stretches in OSM.
// Include the intervening circles at Sulu Gambari and Pipeline.
const restrictedCircles = new Set([203930261, 220501591]);
export function restrictedRoad(name: string, id: number) {
	return /^a[hm]*[ao]du bello (way|road)\b/i.test(name) || restrictedCircles.has(id);
}

// Older motorcycle-only business routes. Conservative exclusions for mapped
// names and the Government House core, not a claim of a surveyed GRA boundary.
function historicOkada(road: Road, at: Point) {
	if (at.lat >= 8.478 && at.lat <= 8.494 && at.lng >= 4.565 && at.lng <= 4.586) return true;
	return /^(murtala|muritala|abdul ?aziz attah|umar saro|fate road|obb?o road|new yidi|[sz]ulu gambari|iloff?a|offa road|olfa road|lajorin)\b/i.test(road.name);
}

export function readNetwork() {
	const raw: Extract = JSON.parse(gunzipSync(readFileSync("supabase/seed/osm/ilorin-roads.json.gz")).toString());
	const nodes = new Map<number, Vertex>();
	for (const [id, lat, lon, tags = {}] of raw.nodes) {
		nodes.set(id, { id, lat: lat / 1e7, lng: lon / 1e7, tags, edges: [], major: new Set(), restricted: false });
	}
	const circles: number[][] = [];
	for (const [id, ids, tags, name] of raw.ways) {
		const major = /^(motorway|trunk|primary|secondary|tertiary)(?:_link)?$/.test(tags.highway!);
		const road = { id, tags, name, major, blocked: restrictedRoad(name, id) };
		if (tags.junction === "roundabout") circles.push(ids);
		for (let i = 1; i < ids.length; i++) {
			const a = nodes.get(ids[i - 1]!)!;
			const b = nodes.get(ids[i]!)!;
			if (road.blocked) a.restricted = b.restricted = true;
			if (major) {
				a.major.add(b.id);
				b.major.add(a.id);
			}
			const metres = distance(a, b);
			a.edges.push({ to: b, road, metres, reverse: false });
			b.edges.push({ to: a, road, metres, reverse: true });
		}
	}
	return { nodes, circles, timestamp: raw.timestamp, ways: raw.ways.length };
}

function access(t: Tags, mode: Mode) {
	const override = mode === "walk" ? t.foot : mode === "okada" ? t.motorcycle : mode === "cab" ? t.taxi ?? t.psv ?? t.motorcar : t.motorcar;
	const value = override ?? (mode !== "walk" ? t.motor_vehicle ?? t.vehicle : undefined) ?? t.access;
	if (value && !/^(yes|permissive|designated|official|public)$/.test(value)) return false;
	if (t.barrier && !value && !/^(cattle_grid|toll_booth|entrance)$/.test(t.barrier)) return false;
	return true;
}

// Sample moving speeds in km/h. Avoid shortcuts across parking courts and
// prefer the main network for shared vehicles. Walking ignores car one-ways.
const speeds: Record<string, number> = {
	motorway: 50, trunk: 32, primary: 26, secondary: 23, tertiary: 21, unclassified: 16, residential: 13, living_street: 9, service: 7,
};
export function speed(from: Vertex, edge: Edge, mode: Mode) {
	const { road, reverse, to } = edge;
	const t = road.tags;
	const kind = t.highway!.replace(/_link$/, "");
	if (!access(t, mode) || !access(from.tags, mode) || !access(to.tags, mode) || t.area === "yes") return 0;
	const oneway = t["oneway:" + (mode === "walk" ? "foot" : mode === "okada" ? "motorcycle" : mode === "cab" ? "taxi" : "motorcar")] ?? (mode === "walk" ? "no" : t.oneway ?? (t.junction === "roundabout" || kind === "motorway" ? "yes" : "no"));
	if (reverse ? /^(yes|1|true)$/.test(oneway) : oneway === "-1") return 0;
	if (mode !== "cab" && mode !== "ride" && (kind === "motorway" || t.motorroad === "yes")) return 0;
	if (mode === "walk") return speeds[kind] || /^(footway|path|pedestrian|steps|track)$/.test(kind) ? 4.5 : 0;
	// Exclude shared nodes too: KWARTMA prohibits crossing the corridor.
	if ((mode === "keke" || mode === "okada") && (road.blocked || from.restricted || to.restricted)) return 0;
	if (mode === "okada" && (historicOkada(road, from) || historicOkada(road, to))) return 0;
	const limit = Number.parseInt(t.maxspeed ?? "", 10) || 60;
	const rough = /^(dirt|unpaved|sand|earth|gravel)$/.test(t.surface ?? "");
	return Math.min(limit, speeds[kind] ?? 0, rough ? 10 : mode === "keke" ? 22 : mode === "okada" ? 30 : 45);
}

// One Dijkstra search serves all destinations from this hub. Multiple origins
// give the nearest connected boarding point by walking time in a single pass.
export function search(origin: Vertex | Vertex[], mode: Mode, targets: Set<Vertex>, maxSeconds = Infinity, firstStopsOnly = false) {
	const origins = Array.isArray(origin) ? origin : [origin];
	const heap: Entry<Vertex>[] = origins.map(node => ({ node, cost: 0 }));
	const best = new Map<Vertex, number>(origins.map(node => [node, 0]));
	const before = new Map<Vertex, Vertex>();
	const pending = new Set(targets);
	// For the junction graph, keep only shortest paths that reach their
	// first stop. Paths beyond stops still compete on cost, but do not
	// need to be stored. They can be composed from shorter links.
	const active = firstStopsOnly ? new Set(origins) : null;
	const reached = new Set<Vertex>();
	while (heap.length && pending.size && (!active || active.size)) {
		const { node, cost: seconds } = pop(heap);
		if (seconds !== best.get(node)) continue;
		pending.delete(node);
		const direct = active?.delete(node);
		const isStop = node !== origin && targets.has(node);
		if (direct && isStop) reached.add(node);
		for (const e of node.edges) {
			const kph = speed(node, e, mode);
			if (!kph) continue;
			const cost = seconds + e.metres * 3.6 / kph;
			if (cost > maxSeconds || cost >= (best.get(e.to) ?? Infinity)) continue;
			best.set(e.to, cost);
			before.set(e.to, node);
			if (active) {
				if (direct && !isStop) active.add(e.to);
				else active.delete(e.to);
			}
			push(heap, { node: e.to, cost });
		}
	}
	return (end: Vertex) => {
		if (!before.has(end) || (active && !reached.has(end))) return null;
		const path = [end];
		let metres = 0;
		for (let v = end; before.has(v);) {
			const previous = before.get(v)!;
			metres += distance(v, previous);
			path.push(previous);
			v = previous;
		}
		path.reverse();
		return measure(path, metres, best.get(end)!, mode);
	};
}

function measure(path: Vertex[], metres: number, seconds: number, mode: Mode) {
	const minutes = Math.max(1, Math.ceil(seconds / 60 + (mode === "walk" ? 0 : 3)));
	return { metres: Math.round(metres), minutes, seconds, path };
}

// A stop pin can be on the opposite carriageway. Require a common approach
// to within 30 m of the pin, then a short, forward extension of that road.
// A matching road class alone gives no evidence that two ways are connected.
export function continuesOnMainRoad(base: Vertex[], direct: Vertex[], mode: Mode) {
	if (mode === "walk" || mode === "ride" || base.length < 2 || base[0] !== direct[0]) return false;
	const stop = base.at(-1)!;
	let pass = -1;
	// Use the first approach. A later point close to the pin might
	// already be on the return carriageway after a U-turn.
	for (let i = 1; i < direct.length && direct[i] === base[i]; i++) {
		if (distance(stop, direct[i]!) <= 30) { pass = i; break; }
	}
	if (pass < 1 || pass >= direct.length - 1 || distance(stop, direct.at(-1)!) <= 30) return false;
	let approach: Road | undefined;
	let extra = 0;
	for (let i = pass; i < direct.length; i++) {
		const a = direct[i - 1]!, b = direct[i]!;
		const edge = a.edges.find(e => e.to === b && speed(a, e, mode));
		if (!edge || !edge.road.major || edge.road.tags.highway?.endsWith("_link") || edge.road.tags.junction === "roundabout") return false;
		if (!approach) { approach = edge.road; continue; }
		const road = edge.road;
		if (road.id !== approach.id && (!approach.name || approach.name !== road.name)) return false;
		const prev = direct[i - 2]!;
		if ((a.lat - prev.lat) * (b.lat - a.lat) + (a.lng - prev.lng) * (b.lng - a.lng) <= 0) return false;
		extra += edge.metres;
	}
	return extra <= 1500;
}

// The GRA fare row specifies a corridor. Use its correct carriageway in
// each direction and count boarding just once across the two searches.
export function viaBello(from: Vertex, to: Vertex, waypoint: Vertex) {
	if (!waypoint?.restricted) throw Error("Check Ahmadu Bello Way mapping");
	const first = search(from, "cab", new Set([waypoint]))(waypoint);
	const last = search(waypoint, "cab", new Set([to]))(to);
	if (!first || !last) throw Error("Missing Ahmadu Bello Way segment");
	const path = [...first.path.slice(0, -1), ...last.path];
	if (path.length !== new Set(path).size) throw Error("Check for a detour on the GRA route");
	const metres = path.slice(1).reduce((total, v, i) => total + distance(path[i]!, v), 0);
	return measure(path, metres, first.seconds + last.seconds, "cab");
}
