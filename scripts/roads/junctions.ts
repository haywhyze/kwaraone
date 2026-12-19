import { createHash } from "node:crypto";
import type { JunctionIndex, JunctionMap, JunctionMode, Link } from "../../src/lib/junction-graph.ts";
import { distance, search, type Vertex } from "./network.ts";

export function roadNames(v: Vertex) {
	return [...new Set(v.edges.map(e => e.road.name).filter(Boolean))].join(" / ");
}

// Offline only. The Worker gets just costs and stop names. The map asset
// also carries each distinct road geometry, shared across vehicle modes.
export function buildJunctions(anchors: Map<string, Vertex>, timestamp: string) {
	const names = [...anchors.keys()];
	const stops = [...anchors.values()];
	const roads = Object.fromEntries([...anchors].filter(([name]) => /^J\d+$/.test(name))
		.map(([name, v]) => [name, roadNames(v)] as const).filter(([, label]) => label));
	const targets = new Set(stops);
	if (targets.size !== names.length) throw Error("Duplicate junction");
	const vertices = new Map<Vertex, number>();
	const coords: [number, number][] = [];
	const shapes: number[][] = [];
	const geometry = new Map<string, number>();
	function position(v: Vertex) {
		if (!vertices.has(v)) {
			vertices.set(v, coords.length);
			coords.push([+v.lat.toFixed(6), +v.lng.toFixed(6)]);
		}
		return vertices.get(v)!;
	}
	function links(mode: JunctionMode) {
		const result: Link[][] = [];
		for (const start of stops) {
			const route = search(start, mode, targets, mode === "walk" ? 4000 : Infinity, true);
			const outgoing: Link[] = [];
			for (const [to, end] of stops.entries()) {
				const leg = route(end);
				if (!leg) continue;
				const line = leg.path.map(position);
				const key = line.join(",");
				let id = geometry.get(key);
				if (id === undefined) {
					id = shapes.length;
					shapes.push(line);
					geometry.set(key, id);
				}
				// Round once per journey. Don't add a boarding delay or fare at
				// each intermediate junction.
				let metres = 0;
				for (let i = 1; i < leg.path.length; i++) metres += distance(leg.path[i - 1]!, leg.path[i]!);
				outgoing.push([to, Math.round(leg.seconds * 1000), Math.round(metres * 1000), id]);
			}
			result.push(outgoing);
		}
		console.log("Junction links", mode, result.reduce((sum, edges) => sum + edges.length, 0));
		return result;
	}
	const graph = { cab: links("cab"), keke: links("keke"), okada: links("okada"), walk: links("walk") };
	const version = createHash("sha256").update(JSON.stringify({ timestamp, names, roads, graph, coords, shapes })).digest("hex").slice(0, 12);
	const index: JunctionIndex = { version, names, roads, graph };
	const map: JunctionMap = { ...index, timestamp, coords, shapes };
	return { index, map };
}
