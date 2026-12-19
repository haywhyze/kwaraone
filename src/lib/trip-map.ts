// Only versioned path IDs travel through chat. Never draw coordinates from
// the query string or silently reinterpret a link after a network refresh.
export const tripToken = /^[a-f0-9]{12}-\d{1,5}(?:\.\d{1,5}){0,3}$/;
export type Coordinate = [number, number];
export type RoadPath = {
	from: string;
	to: string;
	mode: "bus" | "keke" | "okada" | "walk" | "ride";
	metres: number;
	minutes: number;
	kinds: string[];
	line: number[];
};
export type NetworkData = { timestamp: string; version: string; coords: Coordinate[]; paths: RoadPath[] };
export type MapLeg = RoadPath & { points: Coordinate[] };
export function mapLegs(token: string, network: NetworkData): MapLeg[] | null {
	if (!tripToken.test(token) || !token.startsWith(network.version + "-")) return null;
	const legs: MapLeg[] = [];
	for (const id of token.split("-")[1]!.split(".")) {
		const path = network.paths[Number(id)];
		const last = legs.at(-1);
		if (!path || path.line.length < 2 || legs.some(l => l.from === path.to)) return null;
		if (last && (last.to !== path.from || last.line.at(-1) !== path.line[0])) return null;
		const points = path.line.map(i => network.coords[i]!);
		if (points.some(p => !p || !p.every(Number.isFinite))) return null;
		legs.push({ ...path, points });
	}
	return legs;
}

export function formatDistance(metres: number) {
	return metres < 1000 ? metres + " m" : (metres / 1000).toFixed(1) + " km";
}
