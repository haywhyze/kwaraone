// Demo estimates in naira. Apply only to sample rides. Listings with a
// published price keep the original amount and basis, in either direction.
const rates = {
	keke: { low: 60, high: 80, seats: 3 },
	cab: { low: 80, high: 100, seats: 4 },
	okada: { low: 100, high: 150, seats: 1 },
};
export type PaidMode = keyof typeof rates;
export type Hire = "shared" | "charter" | null;
export const SAMPLE_DATE = "2026-12-19";

export function sampleFare(mode: PaidMode, metres: number, charter = false) {
	const { low, high, seats } = rates[mode];
	const price = (rate: number) => Math.ceil(metres * rate / 50_000) * 50;
	const floor = Math.max(200, price(low));
	const whole = charter && mode !== "okada";
	const multiplier = whole ? seats : 1;
	return {
		min: floor * multiplier,
		max: Math.max(floor + 50, price(high)) * multiplier,
		basis: mode === "okada" ? "whole vehicle" : whole ? "charter, whole vehicle" : "shared seat",
	};
}

export function range(low: number, high: number) {
	return "₦" + low.toLocaleString("en-NG") + " to ₦" + high.toLocaleString("en-NG");
}
