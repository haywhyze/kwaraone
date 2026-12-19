// A fare listing is one ride, in either direction. Even two successive kekes
// require a change: we have no evidence they are the same through service.
import { normalise, type Area } from "@/lib/areas";
import type { Place } from "@/lib/places";

export const MODES = ["keke", "okada", "bus"] as const;
export type Mode = (typeof MODES)[number];
type Vehicle = Mode | "ride"; // Daily Trust did not identify the vehicle.

export const RESTRICTED_ROADS = [
	{
		road: "Ahmadu Bello Way",
		modes: ["keke", "okada"] as Mode[],
		source: "news reports from November 2024 and a Kwara State notice of alternative routes from April 2025",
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

// Explicit demo links for landmarks missing from the fare listings. Don't turn
// proximity into a ride. Only use a link if both stops exist in the place data.
const SAMPLE_LINKS: [string, string, Mode | "walk", number, number, number][] = [
	["Tanke", "Tipper Garage", "keke", 200, 300, 10],
	["Tipper Garage", "University of Ilorin", "bus", 300, 500, 20],
	["Tipper Garage", "Oke-Odo", "keke", 200, 300, 10],
	["Oke-Odo", "University of Ilorin", "bus", 200, 300, 10],
	["Geri Alimi", "Mandate", "keke", 200, 300, 10],
	["Soludero Bus Terminal", "Post Office", "walk", 0, 0, 2],
	["Ilorin Train Station", "Challenge", "walk", 0, 0, 5],
	["Coca-Cola Junction", "Unity", "walk", 0, 0, 1],
	["Ilorin Central Mosque", "Oja Oba", "walk", 0, 0, 5],
	["Kilanko Junction", "Offa Garage", "walk", 0, 0, 7],
];

type Point = { lat: number | null; lng: number | null };

export function metres(a: Point, b: Point): number {
	if (a.lat == null || a.lng == null || b.lat == null || b.lng == null) return Infinity;
	const rad = Math.PI / 180;
	const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
	const y = (b.lat - a.lat) * rad;
	return Math.hypot(x, y) * 6_371_000;
}

// No timetable data. Sample time buckets based on straight-line distance,
// with a separate allowance for Olunlade, which has no map point.
function sampleMinutes(a: Point, b: Point): number {
	const distance = metres(a, b);
	if (!Number.isFinite(distance)) return 15;
	return 5 * Math.ceil(1 + distance / 1500);
}

type Graph = Map<string, Leg[]>;

export function transitGraph(rows: FareRow[], areas: Area[], places: Place[]): Graph {
	const points = new Map<string, Point>(areas.map((a) => [a.name, a]));
	for (const p of places) if (p.confidence !== "low" && p.lat != null) points.set(p.name, p);
	const graph: Graph = new Map();
	function add(leg: Leg) {
		if (!points.has(leg.from) || !points.has(leg.to)) return;
		for (const edge of [leg, { ...leg, from: leg.to, to: leg.from }]) {
			const edges = graph.get(edge.from) ?? [];
			const previous = edges.findIndex((e) => e.to === edge.to && e.mode === edge.mode);
			// One fare per service. Published beats sample, then take the newest date.
			if (previous < 0) edges.push(edge);
			else {
				const old = edges[previous]!;
				if (old.isSample !== edge.isSample ? old.isSample : old.date < edge.date) edges[previous] = edge;
			}
			graph.set(edge.from, edges);
		}
	}

	for (const row of rows) {
		const { from, to, mode, via = [], basis } = row.attrs;
		const a = points.get(from);
		const b = points.get(to);
		const { price_min: min, price_max: max, source, observed_on: date } = row;
		if (!a || !b || !source || !date || min == null || max == null || min < 0 || max < min) continue;
		if (mode !== "ride" && !MODES.includes(mode)) continue;
		const roads = [from, ...via, to].map(normalise);
		if (RESTRICTED_ROADS.some((r) => roads.includes(normalise(r.road)) && (mode === "ride" || r.modes.includes(mode)))) continue;
		add({ from, to, mode, basis, min, max, minutes: sampleMinutes(a, b), isSample: row.is_sample, source, date });
	}
	for (const [from, to, mode, min, max, minutes] of SAMPLE_LINKS) {
		// A restricted or incomplete listing cannot be replaced with a demo fare.
		if (rows.some(({ attrs }) => attrs.mode === mode &&
			((attrs.from === from && attrs.to === to) || (attrs.from === to && attrs.to === from)))) continue;
		add({ from, to, mode, min, max, minutes, basis: mode === "walk" ? "" : "shared seat", isSample: true, source: "sample", date: SAMPLE_DATE });
	}
	return graph;
}

type Trip = { legs: Leg[]; rides: number; min: number; max: number; minutes: number };

function cheaper(a: Trip, b: Trip): boolean {
	return (a.rides - b.rides || a.min - b.min || a.max - b.max || a.minutes - b.minutes) < 0;
}

/** Keep the best path per stop at each depth. A walk costs a step but no change.
 * Never truncate a longer journey into a plausible-looking partial answer. */
export function bestTrip(graph: Graph, from: string, to: string, mode: Mode | null): Trip | null {
	if (from === to) return null;
	let frontier = new Map<string, Trip>([[from, { legs: [], rides: 0, min: 0, max: 0, minutes: 0 }]]);
	let best: Trip | null = null;
	for (let step = 1; step <= MAX_STEPS && frontier.size; step++) {
		const next = new Map<string, Trip>();
		for (const [stop, path] of frontier) {
			for (const leg of graph.get(stop) ?? []) {
				if (mode && leg.mode !== "walk" && leg.mode !== mode) continue;
				const trip = {
					legs: [...path.legs, leg],
					rides: path.rides + Number(leg.mode !== "walk"),
					min: path.min + leg.min,
					max: path.max + leg.max,
					minutes: path.minutes + leg.minutes,
				};
				if (best && !cheaper(trip, best)) continue;
				if (leg.to === to) best = trip;
				else if (!next.has(leg.to) || cheaper(trip, next.get(leg.to)!)) next.set(leg.to, trip);
			}
		}
		frontier = next;
	}
	return best;
}
