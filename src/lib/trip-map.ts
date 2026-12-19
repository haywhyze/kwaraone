import { sampleFare } from "./fare-model.ts";

// Only versioned path IDs and the sample fare basis travel through chat. Never draw coordinates from
// the query string or silently reinterpret a link after a network refresh.
export const tripToken = /^[a-f0-9]{12}-\d{1,5}[sc]?(?:\.\d{1,5}[sc]?){0,3}$/;
export type Coordinate = [number, number];
export type RoadPath = {
	from: string;
	to: string;
	mode: "cab" | "keke" | "okada" | "walk" | "ride";
	metres: number;
	minutes: number;
	kinds: string[];
	line: number[];
};
export type NetworkData = {
	timestamp: string; version: string; coords: Coordinate[]; paths: RoadPath[];
	baseVersion?: string; baseCount?: number;
};
export type MapLeg = RoadPath & { points: Coordinate[]; fare?: ReturnType<typeof sampleFare> };

// s = sample seat or bike, c = sample charter. Published prices never travel in a link.
export function mapId(leg: { id: number; mode: RoadPath["mode"]; isSample: boolean; basis: string }) {
	if (!leg.isSample || leg.mode === "ride" || leg.mode === "walk") return String(leg.id);
	return leg.id + (leg.basis.includes("charter") ? "c" : "s");
}
export function mapLegs(token: string, network: NetworkData): MapLeg[] | null {
	if (!tripToken.test(token)) return null;
	const [version, ids] = token.split("-");
	const limit = version === network.version ? network.paths.length : version === network.baseVersion ? network.baseCount : 0;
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
