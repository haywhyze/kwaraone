import type { PaidMode } from "./fare-model.ts";
import { pop, push, type Entry } from "./road-queue.ts";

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

// A road name can recur at several forks. Always retain the precise code.
export function junctionLabel(index: JunctionIndex, name: string) {
	return index.roads[name] ? `${index.roads[name]} (${name})` : name;
}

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
	const shapes: number[] = [];
	let mm = 0;
	for (let node = to; node !== from; node = previous[node]!) {
		const edge = chosen[node]!;
		shapes.push(edge[3]);
		mm += edge[2];
	}
	const metres = Math.round(mm / 1000);
	if (mode === "walk" && metres > 5000) return null;
	const minutes = Math.max(1, Math.ceil(best[to]! / 60000) + (mode === "walk" ? 0 : 3));
	return { shapes: shapes.reverse(), metres, minutes };
}
