import { pop, push, type Entry } from "../../src/lib/road-queue.ts";
import { MAX_PICKUP_WALK, type PickupNetwork } from "../../src/lib/pickup.ts";
import { speed, type Vertex } from "./network.ts";

// Run one backwards search offline. Following next from any point walks
// *towards* its nearest boarding stop, respecting pedestrian one-ways.
export function buildPickups(vertices: Vertex[], boarding: Set<Vertex>, labels: Map<Vertex, string>, timestamp: string): PickupNetwork {
	const stops = [...boarding].map(v => labels.get(v)!);
	const queue: Entry<Vertex>[] = [...boarding].map(node => ({ node, cost: 0 }));
	const best = new Map([...boarding].map(v => [v, 0]));
	const next = new Map<Vertex, Vertex>();
	while (queue.length) {
		const { node, cost } = pop(queue);
		if (cost !== best.get(node)) continue;
		for (const e of node.edges) {
			const metres = cost + e.metres;
			if (metres > MAX_PICKUP_WALK || metres >= (best.get(e.to) ?? Infinity)) continue;
			if (!speed(e.to, { ...e, to: node, reverse: !e.reverse }, "walk")) continue;
			best.set(e.to, metres);
			next.set(e.to, node);
			push(queue, { node: e.to, cost: metres });
		}
	}

	// Include nearby disconnected streets too. A point on one of those
	// streets must not snap across a wall or river to a reachable path.
	const ids = new Map<Vertex, number>();
	const nodes: PickupNetwork["nodes"] = [];
	function index(v: Vertex) {
		if (!ids.has(v)) {
			ids.set(v, nodes.length);
			nodes.push([v.lat, v.lng, null]);
		}
		return ids.get(v)!;
	}
	const hubs = [...boarding];
	for (const v of vertices) {
		for (const e of v.edges) {
			if (!speed(v, e, "walk")) continue;
			if (!best.has(v) && !best.has(e.to)) {
				// A segment within snapping range of a valid walk must fall
				// inside this bounding box expanded by the segment length.
				const radius = (MAX_PICKUP_WALK + 100 + e.metres) / 109970;
				if (!hubs.some(h => Math.abs(h.lat - v.lat) <= radius && Math.abs(h.lng - v.lng) <= radius)) continue;
			}
			nodes[index(v)]!.push(index(e.to));
		}
	}
	for (const [v, id] of ids) {
		const toward = next.get(v);
		if (toward) nodes[id]![2] = ids.get(toward)!;
		else if (boarding.has(v)) nodes[id]![2] = -1 - hubs.indexOf(v);
	}
	return { timestamp, stops, nodes };
}
