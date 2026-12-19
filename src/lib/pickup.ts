import type { Coordinate } from "./trip-map.ts";

export const MAX_PICKUP_WALK = 1500;
export const MAX_ACCURACY = 75;
const SNAP_METRES = 40;
export const walkMinutes = (metres: number) => Math.ceil(metres / 75); // same 4.5 km/h as the road builder

export type Pickup = { stop: string; metres: number };
export type PickupWalk = Pickup & { points: Coordinate[]; date: string };
export type PickupNetwork = {
	timestamp: string;
	stops: string[];
	// next is a node index, -1 minus a stop index, or null if unreachable.
	nodes: [lat: number, lng: number, next: number | null, ...outgoing: number[]][];
};

type Fix = Pick<GeolocationCoordinates, "latitude" | "longitude" | "accuracy">;
const distance = (lat: number, lng: number) => Math.hypot(lat * 111195, lng * 109970);

// Match the closest walkable street first. Project onto the segment so a
// long street doesn't add a detour to its far end. Keep both legal directions.
export function nearestPickup({ latitude, longitude, accuracy }: Fix, data: PickupNetwork): PickupWalk | null {
	if (![latitude, longitude, accuracy].every(Number.isFinite) || accuracy < 0 || accuracy > MAX_ACCURACY) return null;
	const { nodes, stops } = data;
	let gap = SNAP_METRES;
	let entries: { at: Coordinate; endpoint: number }[] = [];
	for (let i = 0; i < nodes.length; i++) {
		const a = nodes[i]!;
		for (let j = 3; j < a.length; j++) {
			const id = a[j]!, b = nodes[id]!;
			if (latitude < Math.min(a[0], b[0]) - 0.0004 || latitude > Math.max(a[0], b[0]) + 0.0004 ||
				longitude < Math.min(a[1], b[1]) - 0.0004 || longitude > Math.max(a[1], b[1]) + 0.0004) continue;
			const x = (b[1] - a[1]) * 109970, y = (b[0] - a[0]) * 111195;
			const dot = (longitude - a[1]) * 109970 * x + (latitude - a[0]) * 111195 * y;
			const t = Math.max(0, Math.min(1, dot / (x * x + y * y || 1)));
			const at: Coordinate = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
			const offset = distance(at[0] - latitude, at[1] - longitude);
			if (offset > SNAP_METRES || offset > gap + 0.001) continue;
			if (offset < gap - 0.001) entries = [];
			gap = Math.min(gap, offset);
			entries.push({ at, endpoint: t === 0 ? i : id });
		}
	}
	let best: PickupWalk | null = null;
	let shortest = Infinity;
	for (const { at, endpoint } of entries) {
		const points = [at];
		let length = 0;
		let id = endpoint;
		for (let steps = 0; id >= 0 && steps < nodes.length; steps++) {
			const [lat, lng, next] = nodes[id]!;
			if (next === null) break;
			const prev = points.at(-1)!;
			const step = distance(lat - prev[0], lng - prev[1]);
			if (step) points.push([lat, lng]);
			length += step;
			id = next;
		}
		const stop = stops[-1 - id];
		if (stop && length <= MAX_PICKUP_WALK && length < shortest) {
			shortest = length;
			best = { stop, metres: Math.round(length), points, date: data.timestamp.slice(0, 10) };
		}
	}
	return best;
}
