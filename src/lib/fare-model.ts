// Demo estimates only. Published fares retain their quoted amount and basis.
const rates = {
	keke: { firstKm: 150, seats: 3 },
	cab: { firstKm: 150, seats: 4 },
	okada: { firstKm: 200, seats: 1 },
};
export type PaidMode = keyof typeof rates;
export type Hire = "shared" | "charter" | null;
export const SAMPLE_DATE = "2026-12-19";
const retention = 0.8;

// Each new kilometre costs 80% of the previous one's price. Sum the
// geometric series, then charge the last fraction at that kilometre's rate.
// Each boarding includes the first kilometre. Walking is priced separately.
export function distancePrice(firstKm: number, metres: number) {
	const km = Math.max(1, metres / 1000);
	const full = Math.floor(km);
	const next = retention ** full;
	return firstKm * ((1 - next) / (1 - retention) + (km - full) * next);
}

export function roundFareUp(amount: number) {
	const step = amount > 500 ? 100 : 50;
	return Math.ceil(amount / step) * step;
}

export function sampleFare(mode: PaidMode, metres: number, charter = false) {
	const { firstKm, seats } = rates[mode];
	const estimate = distancePrice(firstKm, metres);
	const whole = charter && mode !== "okada";
	const multiplier = whole ? seats : 1;
	// Price the whole ride before rounding. Keep at least one price step
	// between the endpoints when the ₦50 allowance rounds into the same band.
	const min = roundFareUp(estimate * multiplier);
	return {
		min,
		max: roundFareUp(Math.max((estimate + 50) * multiplier, min + 50)),
		basis: mode === "okada" ? "whole vehicle" : whole ? "charter, whole vehicle" : "shared seat",
	};
}

export function range(low: number, high: number) {
	return "₦" + low.toLocaleString("en-NG") + " to ₦" + high.toLocaleString("en-NG");
}

export function sampleTotalRange(low: number, high: number) {
	const min = roundFareUp(low);
	const max = roundFareUp(high);
	return range(min, max) + (min !== low || max !== high ? " (rounded up)" : "");
}
