import { sampleFare } from "./fare-model.ts";
import { junctionParts, junctionPath, type JunctionMap, type JunctionMode } from "./junction-graph.ts";
import { priceParts, type RidePart } from "./shared-rides.ts";
import { sharedStops } from "./shared-stops.generated.ts";

export const FEEDBACK_QUESTION = "Did I get this right?";

// Only versioned path IDs and the sample fare basis travel through chat. Never draw coordinates from
// the query string or silently reinterpret a link after a network refresh.
export const tripToken = /^[a-f0-9]{12}-(?:\d{1,5}[scx]?(?:\.\d{1,5}[scx]?){0,3}|j\d{1,3}\.\d{1,3}\.(?:(?:cab|keke)(?:\.[cx])?|okada|walk))$/;
export type Coordinate = [number, number];
export type RoadPath = {
	from: string;
	to: string;
	via?: string;
	mode: "cab" | "keke" | "okada" | "walk" | "ride";
	metres: number;
	minutes: number;
	kinds: string[];
	line: number[];
};
export type NetworkData = {
	timestamp: string; version: string; coords: Coordinate[]; paths: RoadPath[];
	previousVersions?: Record<string, number>;
};
export type MapLeg = RoadPath & {
	points: Coordinate[];
	fare?: ReturnType<typeof sampleFare>;
	inferred?: boolean;
};

// x marks shared transfers. Existing single-ride links retain their original prices.
export function mapId(leg: { id: number | string; mode: RoadPath["mode"]; isSample: boolean; basis: string; parts?: RidePart[] }) {
	if (typeof leg.id === "string") throw Error("A junction trip has its own map token");
	if (!leg.isSample || leg.mode === "ride" || leg.mode === "walk") return String(leg.id);
	return leg.id + (leg.parts ? "x" : leg.basis.includes("charter") ? "c" : "s");
}

function splitMapLeg(leg: MapLeg, parts?: RidePart[]): MapLeg[] | null {
	if (!parts || (leg.mode !== "cab" && leg.mode !== "keke") ||
		parts.at(-1)?.to !== leg.to || parts.at(-1)?.end !== leg.line.length - 1) return null;
	return priceParts(leg.from, leg.mode, parts).map(({ from, to, via, minutes, metres, end, min, max, basis }, i) => {
		const start = parts[i - 1]?.end ?? 0;
		return { ...leg, from, to, via, minutes, metres, fare: { min, max, basis },
			line: leg.line.slice(start, end + 1), points: leg.points.slice(start, end + 1) };
	});
}
// Inferred trips carry only a pair of stop indices, a mode and fare basis.
// Recompute the same path on the phone. Never accept link IDs or prices from a URL.
function inferredLeg(token: string, network: JunctionMap): MapLeg[] | null {
	if (!token.startsWith(network.version + "-j")) return null;
	const [a, b, name, basis] = token.slice(network.version.length + 2).split(".");
	const mode = name as JunctionMode;
	const path = junctionPath(network, Number(a), Number(b), mode);
	if (!path) return null;
	const line: number[] = [];
	const ends: number[] = [];
	for (const id of path.shapes) {
		const shape = network.shapes[id];
		if (!shape || shape.length < 2 || (line.length && shape[0] !== line.at(-1))) return null;
		for (let i = line.length ? 1 : 0; i < shape.length; i++) line.push(shape[i]!);
		ends.push(line.length - 1);
	}
	const points = line.map(i => network.coords[i]!);
	if (points.some(p => !p || !p.every(Number.isFinite))) return null;
	const fare = mode === "walk" ? undefined : sampleFare(mode, path.metres, basis === "c");
	const from = network.names[Number(a)]!, to = network.names[Number(b)]!;
	const leg: MapLeg = {
		from, to, mode, fare,
		inferred: true,
		metres: path.metres, minutes: path.minutes, kinds: [], line, points,
	};
	if (basis !== "x") return [leg];
	const parts = junctionParts(network, path.route)?.map(p => ({ ...p, end: ends[p.end - 1]! }));
	return splitMapLeg(leg, parts);
}
export function mapLegs(token: string, network: NetworkData | JunctionMap): MapLeg[] | null {
	if (!tripToken.test(token)) return null;
	if ("graph" in network) return inferredLeg(token, network);
	if (token.includes("-j")) return null;
	const [version, ids] = token.split("-");
	const limit = version === network.version ? network.paths.length : network.previousVersions?.[version!];
	if (!limit) return null;
	const legs: MapLeg[] = [];
	for (const id of ids!.split(".")) {
		const basis = id.match(/[scx]$/)?.[0];
		const index = Number.parseInt(id, 10);
		if (index >= limit) return null;
		const path = network.paths[index];
		const last = legs.at(-1);
		if (!path || path.line.length < 2 || legs.some(l => l.from === path.to)) return null;
		if (last && (last.to !== path.from || last.line.at(-1) !== path.line[0])) return null;
		const points = path.line.map(i => network.coords[i]!);
		if (points.some(p => !p || !p.every(Number.isFinite))) return null;
		if (basis === "x") {
			const parts = splitMapLeg({ ...path, points }, sharedStops[index]);
			if (!parts) return null;
			legs.push(...parts);
			continue;
		}
		let fare;
		if (basis) {
			if (path.mode === "walk" || path.mode === "ride" || (basis === "c" && path.mode === "okada")) return null;
			fare = sampleFare(path.mode, path.metres, basis === "c");
		}
		legs.push({ ...path, points, fare });
	}
	return legs;
}

export function formatDistance(metres: number) {
	return metres < 1000 ? metres + " m" : (metres / 1000).toFixed(1) + " km";
}
