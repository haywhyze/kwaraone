// The fixed line a lookup tool hands the agent to repeat word for word with every figure, so the
// sample label, source and date never drift. Shared by fares, prices and harvest listings.

export type Sourced = { is_sample: boolean; source: string | null; observed_on: string | null };

/** "This is a sample fare, not a checked fare (source: sample, written 2026-12-18)." */
export function sayLine(kind: "fare" | "price" | "listing", row: Sourced): string {
	if (kind === "listing") {
		return row.is_sample
			? `This is a sample listing, not a real farmer's (source: sample, written ${row.observed_on ?? "undated"}).`
			: `Posted by the farmer on KwaraOne on ${row.observed_on ?? "an unknown date"}; KwaraOne has not checked it.`;
	}
	return row.is_sample
		? `This is a sample ${kind}, not a checked ${kind} (source: ${row.source ?? "sample"}, written ${row.observed_on ?? "undated"}).`
		: `Source: ${row.source ?? "unknown"}, checked on ${row.observed_on ?? "an unknown date"}.`;
}
