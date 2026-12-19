import "server-only";

import { normalise } from "@/lib/areas";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Job 14: motor park departures. Like fares, but between an Ilorin park and another town: which
// park, usual departure times and the fare range. Rows live in listings (job 'motorpark'), loaded
// from supabase/seed/motorparks.csv. KwaraOne sells no tickets.

type ParkRow = {
	title: string;
	area: string | null;
	price_min: number | null;
	price_max: number | null;
	unit: string | null;
	attrs: { park: string; destination: string; vehicle: string; departures: string };
	source: string | null;
	observed_on: string | null;
	is_sample: boolean;
};

export type ParkInput = { query: string; area?: string; to?: string };
export type ParkResult = { data: Record<string, unknown>; usedSample: boolean };

/** Towns as people write them -> the destination as stored. */
const TOWNS: [RegExp, string][] = [
	[/\b(lagos|lag|eko)\b/, "Lagos"],
	[/\b(abuja|abj|fct)\b/, "Abuja"],
	[/\b(ibadan|ibd|ib)\b/, "Ibadan"],
	[/\b(ogbomosh?o|ogbo)\b/, "Ogbomoso"],
	[/\b(osh?ogbo)\b/, "Osogbo"],
	[/\b(offa)\b(?! ?garage)/, "Offa"],
	[/\b(kaduna)\b/, "Kaduna"],
	[/\b(jebba)\b/, "Jebba"],
	[/\b(mokwa)\b/, "Mokwa"],
	[/\b(oyo)\b/, "Oyo"],
	[/\b(omu[ -]?aran)\b/, "Omu-Aran"],
];

/** Parks as people say them. */
const PARKS: [RegExp, string][] = [
	[/\b(offa ?garage|offa garaj)\b/, "Offa Garage Motor Park"],
	[/\b(maraba)\b/, "Maraba Motor Park"],
	[/\b(saw ?mill|sawmill garage)\b/, "Sawmill Garage"],
];

const find = (list: [RegExp, string][], text: string) => list.find(([re]) => re.test(normalise(text)))?.[1] ?? null;
const naira = (n: number | null) => (n == null ? "?" : `₦${Number(n).toLocaleString("en-NG")}`);

/** Park rows named in no source carry this as their park: a published fare from Ilorin, park not named. */
export const UNNAMED_PARK = "Ilorin (park not named in the source)";

/** One label for the whole result: sample rows, published fares, or both. */
function sayLine(rows: ParkRow[]): string {
	const latest = (rs: ParkRow[]) => rs.map((r) => r.observed_on ?? "").sort().at(-1) || "undated";
	const samples = rows.filter((r) => r.is_sample);
	const published = rows.filter((r) => !r.is_sample);
	const sources = [...new Set(published.map((r) => r.source ?? "source unknown"))].join("; ");
	if (!published.length) return `These are sample departure times and fares, not checked ones (source: sample, written ${latest(samples)}).`;
	if (!samples.length) return `Published estimate, ${sources}, ${latest(published)}.`;
	return `Parks marked sample have sample times and fares, not checked ones (written ${latest(samples)}); the fare with no park named is a published estimate (${sources}, ${latest(published)}).`;
}

function shape(r: ParkRow) {
	return {
		park: r.attrs.park,
		near: r.area,
		destination: r.attrs.destination,
		vehicle: r.attrs.vehicle,
		departures: r.attrs.departures,
		fare: `${naira(r.price_min)}–${naira(r.price_max)} ${r.unit ?? "per seat"}`,
		is_sample: r.is_sample,
		...(r.is_sample ? {} : { published: `${r.source ?? "source unknown"}, ${r.observed_on ?? "undated"}` }),
	};
}

async function logDemand(text: string) {
	const { error } = await createSupabaseAdminClient().from("demand").insert({ job: "motorpark", text: text.slice(0, 500) });
	if (error) console.error("motorpark: log demand failed", error.message);
}

const NO_TICKETS = "KwaraOne doesn't sell tickets: say they buy the ticket at the park.";

export async function lookupMotorPark(input: ParkInput): Promise<ParkResult> {
	const asked = [input.query, input.to, input.area].filter(Boolean).join(" ");
	const destination = find(TOWNS, input.to ?? "") ?? find(TOWNS, input.query);
	const park = find(PARKS, input.area ?? "") ?? find(PARKS, input.query);

	const supabase = await createSupabaseServerClient();
	const { data, error } = await supabase
		.from("listings")
		.select("title, area, price_min, price_max, unit, attrs, source, observed_on, is_sample")
		.eq("job", "motorpark")
		.order("price_min", { ascending: true });
	if (error) throw error;
	const rows = (data ?? []) as ParkRow[];
	const towns = [...new Set(rows.map((r) => r.attrs.destination))].sort();
	const parks = [...new Set(rows.map((r) => r.attrs.park))].filter((p) => p !== UNNAMED_PARK);

	if (!destination && !park) {
		return {
			data: {
				ok: true,
				found: false,
				towns_served: towns,
				parks,
				message:
					"If they named a town that isn't in towns_served, say plainly that no park is listed for it yet, name the towns KwaraOne has, and call log_demand with job motorpark and their words. If they named no town, ask which town they are travelling to.",
			},
			usedSample: false,
		};
	}

	if (!destination) {
		const atPark = rows.filter((r) => r.attrs.park === park);
		return {
			data: {
				ok: true,
				found: atPark.length > 0,
				park,
				departures: atPark.map(shape),
				message: `List the towns ${park} serves with usual times and fares, or ask where they are going. ${NO_TICKETS}`,
				say: sayLine(atPark),
			},
			usedSample: atPark.some((r) => r.is_sample),
		};
	}

	const toTown = rows.filter((r) => normalise(r.attrs.destination) === normalise(destination));
	const matches = park ? toTown.filter((r) => r.attrs.park === park) : toTown;
	if (matches.length) {
		return {
			data: {
				ok: true,
				found: true,
				destination,
				...(park ? { park } : {}),
				departures: matches.map(shape),
				message: `Say which park${matches.length > 1 ? "s" : ""} serve${matches.length > 1 ? "" : "s"} ${destination}, with the usual departure times and the fare range per seat. Times are usual, not a timetable: early is best. ${NO_TICKETS} Don't write the sample line yourself; it is added to the end of your reply.`,
				say: sayLine(matches),
			},
			usedSample: matches.some((r) => r.is_sample),
		};
	}

	// A park that doesn't serve the town, or a town no park serves.
	await logDemand(asked);
	return {
		data: {
			ok: true,
			found: false,
			destination,
			...(park ? { park } : {}),
			demand_logged: true,
			...(park && toTown.length ? { other_parks_for_this_town: toTown.map(shape), say: sayLine(toTown) } : {}),
			towns_served: towns,
			message:
				park && toTown.length
					? `${park} has no ${destination} departures listed. Say so, then give the other park below. ${NO_TICKETS} Demand is already logged; don't call log_demand.`
					: `No park listed for ${destination} yet. Say so plainly and name the towns KwaraOne has. Demand is already logged; don't call log_demand.`,
		},
		usedSample: park ? toTown.some((r) => r.is_sample) : false,
	};
}
