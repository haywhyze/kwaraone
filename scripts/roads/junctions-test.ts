import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { distance, search, speed, type Vertex } from "./network.ts";
import { junctionIds } from "../../src/lib/roads.generated.ts";
import { pinNames } from "../../src/lib/junction-names.generated.ts";
import { junctionLabel } from "../../src/lib/junction-names.ts";
import { stops } from "./stops.ts";
import { junctionIndex } from "../../src/lib/junctions.generated.ts";
import { junctionPath, type JunctionMap } from "../../src/lib/junction-graph.ts";
import { mapLegs } from "../../src/lib/trip-map.ts";

export function checkJunctions(nodes: Map<number, Vertex>) {
	const data: JunctionMap = JSON.parse(readFileSync("public/ilorin-routing.json", "utf8"));
	const { names, roads, graph, version } = data;
	assert.deepEqual({ names, roads, graph, version }, junctionIndex);
	assert.equal(new Set(names).size, 553);
	const pins = Object.entries(junctionIds).map(([code, name]) => ({
		vertex: nodes.get(Number(code.slice(1)))!, index: names.indexOf(name),
	}));
	assert(pins.every(p => p.vertex && p.index >= 0));
	const directory = stops();
	const places = new Map([...directory.points, ...directory.landmarks]);
	assert.deepEqual(Object.keys(pinNames).sort(), Object.keys(junctionIds).sort());
	for (const [code, stop] of Object.entries(junctionIds)) {
		const [name, metres, side] = pinNames[code]!;
		if (stop !== code) {
			assert.equal(junctionLabel(code), stop);
			continue;
		}
		const point = nodes.get(Number(code.slice(1)))!;
		const reference = places.get(name)!;
		assert(reference && side);
		assert.equal(metres, Math.round(distance(point, reference)));
		assert.equal(metres, Math.round(Math.min(...[...places.values()].map(p => distance(point, p)))));
		assert.equal(junctionLabel(code).startsWith("Near "), metres <= 750);
		for (const yo of [true, false]) assert(junctionLabel(code, yo).includes(name) && !/J\d{6,}/.test(junctionLabel(code, yo)));
	}
	console.log("PASS every pin uses its stop name or the closest mapped landmark");

	// Resolve the exported coordinates independently. Several OSM vertices
	// can round to the same point, so retain every matching vertex.
	const coords = new Map<string, Vertex[]>();
	for (const v of nodes.values()) {
		const key = [+v.lat.toFixed(6), +v.lng.toFixed(6)].join(",");
		if (!coords.has(key)) coords.set(key, []);
		coords.get(key)!.push(v);
	}
	const points = data.coords.map(c => coords.get(c.join(","))!);
	const endpoints = new Map<number, number>();
	function endpoint(stop: number, coord: number) {
		if (!endpoints.has(stop)) endpoints.set(stop, coord);
		assert.equal(endpoints.get(stop), coord);
	}
	for (const mode of ["cab", "keke", "okada", "walk"] as const) {
		for (const [from, links] of graph[mode].entries()) {
			for (const [to, ms, mm, id] of links) {
				const path = data.shapes[id]!;
				assert(from !== to && ms > 0 && mm > 0 && path.length >= 2);
				endpoint(from, path[0]!);
				endpoint(to, path.at(-1)!);
				for (let i = 1; i < path.length; i++) {
					const next = points[path[i]!]!;
					assert(points[path[i - 1]!]!.some(v => v.edges.some(e => next.includes(e.to) && speed(v, e, mode) > 0)),
						`Illegal ${mode} segment on shape ${id} at ${i}`);
				}
			}
		}
	}
	for (const { vertex, index } of pins) assert(points[endpoints.get(index)!]!.includes(vertex));
	console.log("PASS every junction polyline follows allowed segments and joins at the correct stop");

	// Independent breadth-first search from each pin on all 181,690 OSM
	// nodes. Compare every directed pair, including unreachable returns.
	const ids = new Map([...nodes.keys()].map((id, i) => [id, i]));
	const expected = { cab: 228962, keke: 204757, okada: 160854 };
	for (const mode of ["cab", "keke", "okada"] as const) {
		const offsets = new Uint32Array(nodes.size + 1);
		const edges: number[] = [];
		let pos = 0;
		for (const v of nodes.values()) {
			offsets[pos++] = edges.length;
			for (const e of v.edges) if (speed(v, e, mode) > 0) edges.push(ids.get(e.to.id)!);
		}
		offsets[pos] = edges.length;
		const seen = new Uint16Array(nodes.size);
		const queue = new Uint32Array(nodes.size);
		let count = 0;
		for (const [i, start] of pins.entries()) {
			const mark = i + 1;
			const first = ids.get(start.vertex.id)!;
			seen[first] = mark;
			queue[0] = first;
			let tail = 1;
			for (let head = 0; head < tail; head++) {
				const here = queue[head]!;
				for (let j = offsets[here]!; j < offsets[here + 1]!; j++) {
					const next = edges[j]!;
					if (seen[next] === mark) continue;
					seen[next] = mark;
					queue[tail++] = next;
				}
			}
			const compact = new Set([start.index]);
			for (const at of compact) for (const [next] of graph[mode][at]!) compact.add(next);
			for (const end of pins) {
				if (start === end) continue;
				const reachable = seen[ids.get(end.vertex.id)!] === mark;
				assert.equal(compact.has(end.index), reachable, `${mode} ${names[start.index]} to ${names[end.index]}`);
				if (reachable) count++;
			}
		}
		assert.equal(count, expected[mode]);
		console.log("PASS", mode, count, "reachable pairs match the full road network");
	}

	// For both directions, compare a multi-link path with a single search
	// of the full extract. Boarding time should be counted only once.
	for (const [a, b, mode] of [
		["J1818779405", "J3460498828", "cab"], ["J3460498828", "J1818779405", "cab"],
		["J1818779405", "J3460498828", "keke"], ["J3460498828", "J1818779405", "keke"],
		["J1818779405", "J937788438", "okada"], ["J3460498828", "J5582380489", "walk"],
	] as const) {
		const from = nodes.get(+a.slice(1))!, to = nodes.get(+b.slice(1))!;
		const raw = search(from, mode, new Set([to]))(to)!;
		const start = names.indexOf(junctionIds[a]!), end = names.indexOf(junctionIds[b]!);
		const result = junctionPath(data, start, end, mode)!;
		assert(result.shapes.length > 1);
		const [leg] = mapLegs(`${version}-j${start}.${end}.${mode}`, data)!;
		assert.deepEqual([leg!.metres, leg!.minutes], [raw.metres, raw.minutes]);
	}
	for (const suffix of ["0.0.cab", "999.3.keke", "1.2.okada.c", "0.1.walk.c", "1.2.bus", "0.1.cab.5", "1.2.cab.c.c"]) {
		assert.equal(mapLegs(version + "-j" + suffix, data), null);
	}
	assert.equal(mapLegs("000000000000-j0.1.cab", data), null);
	assert.equal(mapLegs(version + "-j" + names.indexOf("J3460498828") + ".0.okada", data), null);
	console.log("PASS junction distances, durations, mode restrictions and stale or invalid map links");
}
