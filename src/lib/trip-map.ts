import { sampleFare } from "./fare-model.ts";
import { junctionLabel, junctionPath, type JunctionMap, type JunctionMode } from "./junction-graph.ts";

export const FEEDBACK_QUESTION = "Did I get this right?";

// Only versioned path IDs and the sample fare basis travel through chat. Never draw coordinates from
// the query string or silently reinterpret a link after a network refresh.
export const tripToken = /^[a-f0-9]{12}-(?:\d{1,5}[sc]?(?:\.\d{1,5}[sc]?){0,3}|j\d{1,3}\.\d{1,3}\.(?:(?:cab|keke)(?:\.c)?|okada|walk))$/;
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
	inferred?: { fromLabel: string; toLabel: string };
};

// s = sample seat or bike, c = sample charter. Published prices never travel in a link.
export function mapId(leg: { id: number | string; mode: RoadPath["mode"]; isSample: boolean; basis: string }) {
	if (typeof leg.id === "string") throw Error("A junction trip has its own map token");
	if (!leg.isSample || leg.mode === "ride" || leg.mode === "walk") return String(leg.id);
	return leg.id + (leg.basis.includes("charter") ? "c" : "s");
}
// Inferred trips carry only a pair of stop indices, a mode and fare basis.
// Recompute the same path on the phone. Never accept link IDs or prices from a URL.
function inferredLeg(token: string, network: JunctionMap): MapLeg[] | null {
	if (!token.startsWith(network.version + "-j")) return null;
	const [a, b, name, charter] = token.slice(network.version.length + 2).split(".");
	const mode = name as JunctionMode;
	const path = junctionPath(network, Number(a), Number(b), mode);
	if (!path) return null;
	const line: number[] = [];
	for (const id of path.shapes) {
		const shape = network.shapes[id];
		if (!shape || shape.length < 2 || (line.length && shape[0] !== line.at(-1))) return null;
		for (let i = line.length ? 1 : 0; i < shape.length; i++) line.push(shape[i]!);
	}
	const points = line.map(i => network.coords[i]!);
	if (points.some(p => !p || !p.every(Number.isFinite))) return null;
	const fare = mode === "walk" ? undefined : sampleFare(mode, path.metres, charter === "c");
	const from = network.names[Number(a)]!, to = network.names[Number(b)]!;
	return [{
		from, to, mode, fare,
		inferred: { fromLabel: junctionLabel(network, from), toLabel: junctionLabel(network, to) },
		metres: path.metres, minutes: path.minutes, kinds: [], line, points,
	}];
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
		const basis = id.match(/[sc]$/)?.[0];
		const index = Number.parseInt(id, 10);
		if (index >= limit) return null;
		const path = network.paths[index];
		const last = legs.at(-1);
		if (!path || path.line.length < 2 || legs.some(l => l.from === path.to)) return null;
		if (last && (last.to !== path.from || last.line.at(-1) !== path.line[0])) return null;
		const points = path.line.map(i => network.coords[i]!);
		if (points.some(p => !p || !p.every(Number.isFinite))) return null;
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
