import { sampleFare } from "./fare-model.ts";

export const CHANGE_AFTER_METRES = 5000;
// Canonical boarding names, including Tanke Junction ("Tanke"). Only an
// actual stop on the path qualifies, never a nearby pin's display label.
export const TRANSFER_HUBS: ReadonlySet<string> = new Set([
	"Post Office", "Challenge", "Tanke", "Oja Oba", "Ipata",
	"Unity", "Taiwo", "Offa Garage", "Geri Alimi", "Tipper Garage",
	"Sango", "Maraba", "Mandate", "Adeta", "Gaa Akanbi Roundabout",
	"Oke-Odo", "General Roundabout", "Fate", "Oja Tuntun", "Oko-Olowo Junction",
]);
export type RidePoint = { name: string; end: number; metres: number; seconds: number };
export type RidePart = { to: string; end: number; metres: number; minutes: number; via?: string };

// Points follow the exact directed path. Each holds cumulative distance and
// driving time, plus an offset in the path (line vertex or junction link).
// Treat pins within 100 m of either endpoint as the same intersection.
export function sharedParts(points: RidePoint[], via?: string): RidePart[] | undefined {
	const last = points.at(-1);
	if (!last) return;
	const parts: RidePart[] = [];
	let metres = 0, seconds = 0;
	for (const point of points) {
		// A conditional same-road extension keeps its walking fallback.
		if (point === last || point.name === via) break;
		const distance = point.metres - metres;
		const remaining = last.metres - point.metres;
		if (distance < 100 || remaining < 100) continue;
		// Avoid a new minimum fare just for the last block at an unnamed fork.
		if (!TRANSFER_HUBS.has(point.name) && (distance < CHANGE_AFTER_METRES || remaining < 250)) continue;
		parts.push(part(point));
		metres = point.metres;
		seconds = point.seconds;
	}
	if (!parts.length) return;
	parts.push({ ...part(last), via });
	return parts;

	function part(point: RidePoint): RidePart {
		return {
			to: point.name, end: point.end,
			metres: Math.round(point.metres) - Math.round(metres),
			minutes: 3 + Math.ceil((point.seconds - seconds) / 60),
		};
	}
}

export function priceParts(from: string, mode: "cab" | "keke", parts: RidePart[]) {
	return parts.map((part, i) => ({
		...part, via: part.via, mode, from: i ? parts[i - 1]!.to : from, ...sampleFare(mode, part.metres),
	}));
}
