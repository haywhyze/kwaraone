// Keep published fares intact. Sample corridors can include several paid
// boardings, even when successive rides use the same kind of vehicle.
import { sampleFare, SAMPLE_DATE, type Hire } from "@/lib/fare-model";
import { accessWalks, continuations, roadIndex } from "@/lib/roads.generated";
import { sampleCorridors } from "@/lib/sample-corridors";
import { normalise, type Area } from "@/lib/areas";
import { junctionIndex } from "@/lib/junctions.generated";
import { junctionParts, junctionPath } from "@/lib/junction-graph";
import { priceParts, type RidePart } from "@/lib/shared-rides";
import { sharedStops } from "@/lib/shared-stops.generated";
import type { Place } from "@/lib/places";

export const MODES = ["keke", "okada", "cab"] as const;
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
	attrs: { from: string; to: string; mode: Vehicle | "bus"; basis: string; via?: string[] };
	source: string | null;
	observed_on: string | null;
	is_sample: boolean;
};

export type Leg = {
	parts?: ReturnType<typeof priceParts>;
	id: number | string; // compiled leg ID or the complete, versioned junction trip token
	metres: number;
	from: string;
	to: string;
	via?: string;
	mode: Vehicle | "walk";
	basis: string;
	min: number;
	max: number;
	minutes: number;
	isSample: boolean;
	source: string;
	date: string;
};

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

// A corridor stays one search edge. Charge each boarding separately before
// ranking paths and checking whether the final ride clears the curfew.
function applyTransfers(leg: Leg, stops: RidePart[] | undefined) {
	if (!stops || !leg.isSample || leg.basis !== "shared seat" || (leg.mode !== "cab" && leg.mode !== "keke")) return;
	leg.parts = priceParts(leg.from, leg.mode, stops);
	leg.min = leg.max = leg.minutes = 0;
	for (const part of leg.parts) {
		leg.min += part.min;
		leg.max += part.max;
		leg.minutes += part.minutes;
	}
}

export function transitGraph(rows: FareRow[], areas: Area[], places: Place[], endpoints: string[] = [], walking = false, hire: Hire | "inventory" = null): Graph {
	const graph: Graph = new Map();
	function add(leg: Omit<Leg, "id" | "metres" | "minutes">) {
		const shareable = leg.mode === "cab" || leg.mode === "keke";
		const charterOnly = shareable && /charter|whole vehicle|private/i.test(leg.basis);
		if (leg.mode !== "walk" && hire !== "inventory") {
			if (charterOnly && hire !== "charter") return;
			if (hire && !shareable) return;
			// A source for one seat cannot support a whole-vehicle quote.
			if (!leg.isSample && hire === "charter" && !charterOnly) return;
		}
		const directions = leg.via ? [leg] : [leg, { ...leg, from: leg.to, to: leg.from }];
		for (const direction of directions) {
			const road = roadIndex[[direction.from, direction.to, leg.mode].join("|")];
			if (!road) continue; // No verified road geometry for this service.
			const [id, metres, minutes] = road;
			const edge = { ...direction, id, metres, minutes };
			// One-ways and vehicle restrictions can change the length on the return trip.
			if (leg.isSample && leg.mode !== "walk" && leg.mode !== "ride") {
				Object.assign(edge, sampleFare(leg.mode, metres, charterOnly || hire === "charter"), { date: SAMPLE_DATE });
				if (hire !== "inventory") applyTransfers(edge, sharedStops[id]);
			}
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
		const { from, to, via = [], basis } = row.attrs;
		// Older demo databases still have the four seed links labelled bus.
		// Only compiled sample cab paths are usable. Never relabel a published fare.
		const mode = row.is_sample && row.attrs.mode === "bus" ? "cab" : row.attrs.mode;
		if (mode === "bus") continue;
		const { price_min: min, price_max: max, source, observed_on: date } = row;
		if (!known.has(from) || !known.has(to) || !source || !date || min == null || max == null || min < 0 || max < min) continue;
		if (mode !== "ride" && !MODES.includes(mode)) continue;
		if (mode !== "cab" && [from, ...via, to].some(belloWay)) continue;
		add({ from, to, mode, basis, min, max, isSample: row.is_sample, source, date });
	}
	function sample(from: string, to: string, mode: Mode | "walk", via?: string) {
		// A restricted or incomplete listing cannot be replaced with a demo fare.
		if (mode !== "walk" && rows.some(({ attrs }) => attrs.mode === mode &&
			((attrs.from === from && attrs.to === to) || (attrs.from === to && attrs.to === from)))) return;
		add({ from, to, mode, via, min: 0, max: 0, basis: "", isSample: true, source: "sample", date: SAMPLE_DATE });
	}
	for (const link of sampleCorridors) sample(...link);
	// Offer the extension only for this destination and a usable sample
	// ride to its stop. A published fare to the stop cannot be extrapolated.
	for (const to of endpoints) {
		if (walking || !Object.hasOwn(continuations, to)) continue;
		const via = accessWalks[to]!;
		for (const [from, mode] of continuations[to]!) {
			if (graph.get(from)?.some(leg => leg.to === via && leg.mode === mode && leg.isSample && !leg.via)) {
				sample(from, to, mode, via);
			}
		}
	}
	// Keep the hundreds of junction access paths off unrelated requests.
	for (const from of endpoints) if (Object.hasOwn(accessWalks, from)) sample(from, accessWalks[from]!, "walk");
	if (walking && endpoints.length === 2) sample(endpoints[0]!, endpoints[1]!, "walk");
	return graph;
}

type Trip = { legs: Leg[]; rides: number; min: number; max: number; minutes: number; metres: number };

const terminals = new Map(junctionIndex.names.map((name, i) => [name, i]));
export const isTerminal = (name: string) => terminals.has(name);

/** Infer a sample journey on a legal directed road path. */
export function roadTrip(from: string, to: string, mode: Preference, hire: Hire, departure: number | null, listings: FareRow[]): Trip | null {
	const a = terminals.get(from), b = terminals.get(to);
	if (a === undefined || b === undefined || a === b) return null;
	let best: Trip | null = null;
	for (const vehicle of mode ? [mode] : MODES) {
		if (vehicle === "okada" && (!mode || hire)) continue;
		// Never reprice an unavailable, incomplete or charter-only listing.
		if (listings.some(row => row.attrs.mode === vehicle || (vehicle === "cab" && row.attrs.mode === "bus" && row.is_sample))) continue;
		const path = junctionPath(junctionIndex, a, b, vehicle);
		if (!path) continue;
		const { metres, minutes } = path;
		const charter = hire === "charter" && vehicle !== "walk";
		const { min, max, basis } = vehicle === "walk"
			? { min: 0, max: 0, basis: "" }
			: sampleFare(vehicle, metres, charter);
		const leg: Leg = {
			id: `${junctionIndex.version}-j${a}.${b}.${vehicle}${charter ? ".c" : ""}`,
			from, to, mode: vehicle, metres, minutes, min, max, basis,
			isSample: true, source: "sample", date: SAMPLE_DATE,
		};
		if (basis === "shared seat") {
			applyTransfers(leg, junctionParts(junctionIndex, path.route));
			if (leg.parts) leg.id += ".x";
		}
		if (!available(leg, departure, 0)) continue;
		const trip = { legs: [leg], rides: leg.parts?.length ?? Number(vehicle !== "walk"), min: leg.min, max: leg.max, metres, minutes: leg.minutes };
		if (!best || cheaper(trip, best)) best = trip;
	}
	return best;
}

function cheaper(a: Trip, b: Trip): boolean {
	return (a.rides - b.rides || a.min - b.min || a.max - b.max || a.minutes - b.minutes) < 0;
}

// Minutes after Lagos midnight. A ride must finish by the start of the ban.
// Treat a report with no vehicle specified conservatively on timed journeys.
function available(leg: Leg, departure: number | null, elapsed: number) {
	if (departure == null || leg.mode === "cab" || leg.mode === "walk") return true;
	const start = (departure + elapsed) % 1440;
	return start >= 360 && start + leg.minutes <= 1260;
}

/** A walk costs a step but no change. For timed requests retain earlier
 * arrivals as well as cheaper ones, since a later transfer could be barred. */
export function bestTrip(graph: Graph, from: string, to: string, mode: Preference, departure: number | null = null, maxSteps = MAX_STEPS): Trip | null {
	if (from === to) return null;
	let frontier: Trip[] = [{ legs: [], rides: 0, min: 0, max: 0, minutes: 0, metres: 0 }];
	let best: Trip | null = null;
	for (let step = 1; step <= maxSteps && frontier.length; step++) {
		const next = new Map<string, Trip>();
		for (const path of frontier) {
			const previous = path.legs.at(-1);
			const stop = previous?.to ?? from;
			for (const leg of graph.get(stop) ?? []) {
				// A conditional drop-off is never a transfer point.
				if (leg.via && leg.to !== to) continue;
				if (!mode && leg.mode === "okada") continue;
				if (mode && leg.mode !== "walk" && leg.mode !== mode) continue;
				if (!available(leg, departure, path.minutes)) continue;
				if (leg.to === from || path.legs.some(p => p.to === leg.to)) continue;
				// Don't tell a passenger to alight early if this very ride can
				// continue. Keep the walk when the extension would run too late.
				if (leg.mode === "walk" && leg.to === to && previous && graph.get(previous.from)?.some(ride =>
					ride.via === stop && ride.to === to && ride.mode === previous.mode &&
					available(ride, departure, path.minutes - previous.minutes))) continue;
				const trip = {
					legs: [...path.legs, leg],
					rides: path.rides + (leg.parts?.length ?? Number(leg.mode !== "walk")),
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
