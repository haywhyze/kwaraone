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

export function sampleFare(mode: PaidMode, metres: number, charter = false) {
	const { firstKm, seats } = rates[mode];
	// Round the complete ride once. Allow ₦50 above the estimate per seat
	// (or per bike) for the displayed sample range.
	const estimate = Math.round(distancePrice(firstKm, metres) / 10) * 10;
	const whole = charter && mode !== "okada";
	const multiplier = whole ? seats : 1;
	return {
		min: estimate * multiplier,
		max: (estimate + 50) * multiplier,
		basis: mode === "okada" ? "whole vehicle" : whole ? "charter, whole vehicle" : "shared seat",
	};
}

export function range(low: number, high: number) {
	return "₦" + low.toLocaleString("en-NG") + " to ₦" + high.toLocaleString("en-NG");
}
