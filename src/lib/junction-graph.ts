import type { PaidMode } from "./fare-model.ts";
import { pop, push, type Entry } from "./road-queue.ts";
import { sharedParts, type RidePoint } from "./shared-rides.ts";
import { pickupStops } from "./pickups.generated.ts";

const pickups = new Set(pickupStops);

export type JunctionMode = PaidMode | "walk";
export type Link = [to: number, milliseconds: number, millimetres: number, shape: number];
export type JunctionIndex = {
	version: string;
	names: string[];
	roads: Record<string, string>;
	graph: Record<JunctionMode, Link[][]>;
};
export type JunctionMap = JunctionIndex & {
	timestamp: string;
	coords: [number, number][];
	shapes: number[][];
};

// The server and map use the same weights, ordering and tie handling.
// The links are road segments, not passenger transfers or fare boundaries.
export function junctionPath(index: JunctionIndex, from: number, to: number, mode: JunctionMode) {
	const links = index.graph[mode];
	if (from === to || !links?.[from] || !links[to]) return null;
	const best = new Float64Array(links.length).fill(Infinity);
	const previous = new Int32Array(links.length).fill(-1);
	const chosen: Link[] = [];
	const heap: Entry<number>[] = [{ node: from, cost: 0 }];
	best[from] = 0;
	while (heap.length) {
		const { node, cost: elapsed } = pop(heap);
		if (elapsed !== best[node]) continue;
		if (node === to) break;
		for (const edge of links[node]!) {
			const [next, ms] = edge;
			const cost = elapsed + ms;
			if (cost >= best[next]!) continue;
			best[next] = cost;
			previous[next] = node;
			chosen[next] = edge;
			push(heap, { node: next, cost });
		}
	}
	if (previous[to] === -1) return null;
	const route: Link[] = [];
	let mm = 0;
	for (let node = to; node !== from; node = previous[node]!) {
		const edge = chosen[node]!;
		route.push(edge);
		mm += edge[2];
	}
	const metres = Math.round(mm / 1000);
	if (mode === "walk" && metres > 5000) return null;
	const minutes = Math.max(1, Math.ceil(best[to]! / 60000) + (mode === "walk" ? 0 : 3));
	route.reverse();
	return { shapes: route.map(edge => edge[3]), route, metres, minutes };
}

// Keep the actual chosen links, including their direction. Searching again
// between transfer points could produce a different road or a different fare.
export function junctionParts(index: JunctionIndex, route: Link[]) {
	let mm = 0, ms = 0;
	const points: RidePoint[] = [];
	for (const [i, [node, time, distance]] of route.entries()) {
		mm += distance;
		ms += time;
		const name = index.names[node]!;
		if (i === route.length - 1 || /^J\d+$/.test(name) || pickups.has(name)) {
			points.push({ name, end: i + 1, metres: mm / 1000, seconds: ms / 1000 });
		}
	}
	return sharedParts(points);
}
