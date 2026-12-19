// A fare listing is one ride, in either direction. Even two successive kekes
// require a change: we have no evidence they are the same through service.
import { accessWalks, roadIndex } from "@/lib/roads.generated";
import { sampleCorridors } from "@/lib/sample-corridors";
import { normalise, type Area } from "@/lib/areas";
import type { Place } from "@/lib/places";

export const MODES = ["keke", "okada", "bus"] as const;
export type Mode = (typeof MODES)[number];
type Vehicle = Mode | "ride"; // Daily Trust did not identify the vehicle.

export const RESTRICTED_ROADS = [
	{
		road: "Ahmadu Bello Way",
		modes: ["keke", "okada"] as Mode[],
		source: "Kwara State, 13 Nov 2024 and KWARTMA, 5 Apr 2025",
	},
];

export type FareRow = {
	price_min: number | null;
	price_max: number | null;
	attrs: { from: string; to: string; mode: Vehicle; basis: string; via?: string[] };
	source: string | null;
	observed_on: string | null;
	is_sample: boolean;
};

export type Leg = {
	id: number;
	metres: number;
	from: string;
	to: string;
	mode: Vehicle | "walk";
	basis: string;
	min: number;
	max: number;
	minutes: number;
	isSample: boolean;
	source: string;
	date: string;
};

export const SAMPLE_DATE = "2026-12-19";
export const MAX_STEPS = 4;

type Point = { lat: number | null; lng: number | null };

export function metres(a: Point, b: Point): number {
	if (a.lat == null || a.lng == null || b.lat == null || b.lng == null) return Infinity;
	const rad = Math.PI / 180;
	const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
	const y = (b.lat - a.lat) * rad;
	return Math.hypot(x, y) * 6_371_000;
}

type Graph = Map<string, Leg[]>;
export type Preference = Mode | "walk" | null;
export const belloWay = (text: string) => /\ba[hm]*[ao]du bello (way|road|rd)\b/.test(normalise(text));

export function transitGraph(rows: FareRow[], areas: Area[], places: Place[], endpoints: string[] = [], walking = false): Graph {
	const graph: Graph = new Map();
	function add(leg: Omit<Leg, "id" | "metres" | "minutes">) {
		for (const direction of [leg, { ...leg, from: leg.to, to: leg.from }]) {
			const road = roadIndex[[direction.from, direction.to, leg.mode].join("|")];
			if (!road) continue; // No verified road geometry for this service.
			const [id, metres, minutes] = road;
			const edge = { ...direction, id, metres, minutes };
			const edges = graph.get(edge.from) ?? [];
			const previous = edges.findIndex(e => e.to === edge.to && e.mode === edge.mode);
			const old = edges[previous];
			if (!old) edges.push(edge);
			else if (old.isSample !== edge.isSample ? old.isSample : old.date < edge.date) edges[previous] = edge;
			graph.set(edge.from, edges);
		}
	}

	// Live fare rows still need a matching place in the current directory.
	const known = new Set(areas.map(a => a.name));
	for (const p of places) if (p.confidence !== "low") known.add(p.name);
	for (const row of rows) {
		const { from, to, mode, via = [], basis } = row.attrs;
		const { price_min: min, price_max: max, source, observed_on: date } = row;
		if (!known.has(from) || !known.has(to) || !source || !date || min == null || max == null || min < 0 || max < min) continue;
		if (mode !== "ride" && !MODES.includes(mode)) continue;
		if (mode !== "bus" && [from, ...via, to].some(belloWay)) continue;
		add({ from, to, mode, basis, min, max, isSample: row.is_sample, source, date });
	}
	function sample(from: string, to: string, mode: Mode | "walk", min = 0, max = 0) {
		// A restricted or incomplete listing cannot be replaced with a demo fare.
		if (mode !== "walk" && rows.some(({ attrs }) => attrs.mode === mode &&
			((attrs.from === from && attrs.to === to) || (attrs.from === to && attrs.to === from)))) return;
		add({ from, to, mode, min, max, basis: mode === "walk" ? "" : "shared seat", isSample: true, source: "sample", date: SAMPLE_DATE });
	}
	for (const link of sampleCorridors) sample(...link);
	// Keep the hundreds of junction access paths off unrelated requests.
	for (const from of endpoints) if (Object.hasOwn(accessWalks, from)) sample(from, accessWalks[from]!, "walk");
	if (walking && endpoints.length === 2) sample(endpoints[0]!, endpoints[1]!, "walk");
	return graph;
}

type Trip = { legs: Leg[]; rides: number; min: number; max: number; minutes: number; metres: number };

function cheaper(a: Trip, b: Trip): boolean {
	return (a.rides - b.rides || a.min - b.min || a.max - b.max || a.minutes - b.minutes) < 0;
}

// Minutes after Lagos midnight. A ride must finish by the start of the ban.
// Treat a report with no vehicle specified conservatively on timed journeys.
function available(leg: Leg, departure: number | null, elapsed: number) {
	if (departure == null || leg.mode === "bus" || leg.mode === "walk") return true;
	const start = (departure + elapsed) % 1440;
	return start >= 360 && start + leg.minutes <= 1260;
}

/** A walk costs a step but no change. For timed requests retain earlier
 * arrivals as well as cheaper ones, since a later transfer could be barred. */
export function bestTrip(graph: Graph, from: string, to: string, mode: Preference, departure: number | null = null): Trip | null {
	if (from === to) return null;
	let frontier: Trip[] = [{ legs: [], rides: 0, min: 0, max: 0, minutes: 0, metres: 0 }];
	let best: Trip | null = null;
	for (let step = 1; step <= MAX_STEPS && frontier.length; step++) {
		const next = new Map<string, Trip>();
		for (const path of frontier) {
			const stop = path.legs.at(-1)?.to ?? from;
			for (const leg of graph.get(stop) ?? []) {
				if (mode && leg.mode !== "walk" && leg.mode !== mode) continue;
				if (!available(leg, departure, path.minutes)) continue;
				if (leg.to === from || path.legs.some(p => p.to === leg.to)) continue;
				const trip = {
					legs: [...path.legs, leg],
					rides: path.rides + Number(leg.mode !== "walk"),
					min: path.min + leg.min,
					max: path.max + leg.max,
					minutes: path.minutes + leg.minutes,
					metres: path.metres + leg.metres,
				};
				if (best && !cheaper(trip, best)) continue;
				if (leg.to === to) { best = trip; continue; }
				const key = departure == null ? leg.to : leg.to + "|" + trip.minutes;
				if (!next.has(key) || cheaper(trip, next.get(key)!)) next.set(key, trip);
			}
		}
		frontier = [...next.values()];
	}
	return best;
}
