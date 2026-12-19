import "server-only";

import { loadAreas, matchArea, normalise, type Area } from "@/lib/areas";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { sayLine } from "@/lib/sample-label";

// Job 2: keke, okada and bus fares between Ilorin stops. Rows live in listings (job 'fares'),
// loaded from supabase/seed/fares.csv. Published fares carry source and observed_on (the publication date).

export type Mode = "keke" | "okada" | "bus";
export const MODES: Mode[] = ["keke", "okada", "bus"];
/** A published fare whose source doesn't say which vehicle: it answers a question about any mode. */
type RowMode = Mode | "ride";

/**
 * Roads a mode may not use. A route whose attrs.via names one of these roads gets no fare for that
 * mode: the tool says the mode can't take the route instead.
 */
export const RESTRICTED_ROADS: { road: string; modes: Mode[]; source: string }[] = [
	{
		road: "Ahmadu Bello Way",
		modes: ["keke", "okada"],
		source: "news reports from November 2024 and a Kwara State notice of alternative routes from April 2025",
	},
];

type FareRow = {
	title: string;
	price_min: number | null;
	price_max: number | null;
	unit: string | null;
	attrs: { from: string; to: string; mode: RowMode; basis: string; via?: string[] };
	source: string | null;
	observed_on: string | null;
	is_sample: boolean;
};

export type FareInput = { query: string; from?: string; to?: string; mode?: string };
export type FareResult = { data: Record<string, unknown>; usedSample: boolean };

const naira = (n: number | null) => (n == null ? "?" : `₦${Number(n).toLocaleString("en-NG")}`);
const same = (a: string, b: string) => normalise(a) === normalise(b);

/** "keke napep", "maruwa", "tricycle" -> keke; "achaba", "bike" -> okada; "danfo", "taxi"... -> bus. Null = any. */
export function toMode(text: string | undefined): Mode | null {
	const t = normalise(text ?? "");
	if (/\b(keke|napep|maruwa|tricycle|marwa)\b/.test(t)) return "keke";
	if (/\b(okada|achaba|bike|motorbike|motorcycle|inaga)\b/.test(t)) return "okada";
	if (/\b(bus|danfo|korope|coaster)\b/.test(t)) return "bus";
	return null;
}

/** Splits "Post Office to Unity" / "from Tanke go Fate" / "Challenge - Offa Garage" into two ends. */
export function splitRoute(text: string): [string, string] | null {
	const t = text.replace(/\b(how much|wetin be|na how much|transport|fare|keke|okada|bus|price|cost|from)\b/gi, " ");
	const parts = t.split(/\s+(?:to|go|reach|till|→|->|and)\s+|\s+-\s+|→/i).map((s) => s.trim()).filter(Boolean);
	return parts.length >= 2 ? [parts[0]!, parts.slice(1).join(" ")] : null;
}

function restriction(rows: FareRow[], mode: RowMode) {
	const via = new Set(rows.flatMap((r) => r.attrs.via ?? []).map(normalise));
	return RESTRICTED_ROADS.find((r) => (r.modes as RowMode[]).includes(mode) && via.has(normalise(r.road))) ?? null;
}

function shape(r: FareRow) {
	return {
		route: `${r.attrs.from} → ${r.attrs.to}`,
		mode: r.attrs.mode === "ride" ? "vehicle not stated in the source" : r.attrs.mode,
		basis: r.attrs.basis,
		fare: `${naira(r.price_min)}–${naira(r.price_max)} ${r.unit ?? "per trip"}`,
		source: r.source,
		date: r.observed_on,
		is_sample: r.is_sample,
		say: sayLine("fare", r),
	};
}

function metres(a: Area | undefined, b: Area | undefined): number {
	if (a?.lat == null || a.lng == null || b?.lat == null || b.lng == null) return Number.POSITIVE_INFINITY;
	const rad = Math.PI / 180;
	const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
	const y = (b.lat - a.lat) * rad;
	return Math.sqrt(x * x + y * y) * 6_371_000;
}

async function logDemand(text: string) {
	const { error } = await createSupabaseAdminClient().from("demand").insert({ job: "fares", text: text.slice(0, 500) });
	if (error) console.error("fares: log demand failed", error.message);
}

export async function lookupFare(input: FareInput): Promise<FareResult> {
	const ends = input.from && input.to ? ([input.from, input.to] as [string, string]) : splitRoute(input.query);
	const mode = toMode(input.mode) ?? toMode(input.query);
	const asked = input.query;

	if (!ends) return { data: { ok: false, message: "Ask where they are going from and to." }, usedSample: false };
	const [a, b] = await Promise.all([matchArea(ends[0]), matchArea(ends[1])]);
	if (!a || !b) {
		await logDemand(asked);
		return {
			data: { ok: true, found: false, unknown_place: !a ? ends[0] : ends[1], demand_logged: true, message: `"${!a ? ends[0] : ends[1]}" isn't a place KwaraOne knows yet. Say so plainly and ask for a nearby landmark or area. Demand is already logged; don't call log_demand.` },
			usedSample: false,
		};
	}
	if (a.name === b.name) return { data: { ok: false, message: `Both ends matched ${a.name}. Ask where exactly they are going.` }, usedSample: false };

	const supabase = await createSupabaseServerClient();
	const { data, error } = await supabase
		.from("listings")
		.select("title, price_min, price_max, unit, attrs, source, observed_on, is_sample")
		.eq("job", "fares")
		.order("observed_on", { ascending: false, nullsFirst: false });
	if (error) throw error;
	const rows = (data ?? []) as FareRow[];

	// Both directions of the route count.
	const onRoute = rows.filter((r) => (same(r.attrs.from, a.name) && same(r.attrs.to, b.name)) || (same(r.attrs.from, b.name) && same(r.attrs.to, a.name)));
	const route = `${a.name} → ${b.name}`;

	if (mode) {
		const blocked = restriction(onRoute, mode);
		if (blocked) {
			const others = onRoute.filter((r) => !restriction([r], r.attrs.mode) && r.attrs.mode !== mode && r.attrs.mode !== "ride");
			return {
				data: {
					ok: true,
					route,
					mode,
					restricted: true,
					message: `${mode === "keke" ? "Keke" : "Okada"} can't take this route: it uses ${blocked.road}, where ${mode} is restricted (${blocked.source}). Give no ${mode} fare. Don't suggest a drop-off point or a way around it.${others.length ? " Offer the other mode below instead." : ""}`,
					other_modes: others.map(shape),
				},
				usedSample: others.some((r) => r.is_sample),
			};
		}
	}

	const allowed = onRoute.filter((r) => !restriction([r], r.attrs.mode));
	const matches = mode ? allowed.filter((r) => r.attrs.mode === mode || r.attrs.mode === "ride") : allowed;
	const restrictedModes = [...new Set(onRoute.filter((r) => restriction([r], r.attrs.mode)).map((r) => r.attrs.mode))];

	if (matches.length) {
		return {
			data: {
				ok: true,
				found: true,
				route,
				fares: matches.map(shape),
				...(restrictedModes.length ? { restricted_modes: restrictedModes, restricted_note: `No ${restrictedModes.join(" or ")} fare: restricted on ${RESTRICTED_ROADS[0]!.road} (${RESTRICTED_ROADS[0]!.source}).` } : {}),
				message: "Give the fare range with mode and basis (where mode is 'vehicle not stated in the source', say the source doesn't name the vehicle), then the fare's say line word for word.",
			},
			usedSample: matches.some((r) => r.is_sample),
		};
	}

	// Not there: the nearest routes that share a stop with what they asked, and log demand.
	await logDemand(asked);
	const byName = new Map((await loadAreas()).map((x) => [x.name, x]));
	const nearest = rows
		.filter((r) => !onRoute.includes(r) && !restriction([r], r.attrs.mode))
		.flatMap((r) => {
			const ends2 = [r.attrs.from, r.attrs.to];
			return [a, b].flatMap((shared) => {
				if (!ends2.some((e) => same(e, shared.name))) return [];
				const other = shared === a ? b : a;
				const far = ends2.find((e) => !same(e, shared.name))!;
				return [{ r, shared: shared.name, dist: metres(byName.get(far), other) }];
			});
		})
		.sort((x, y) => x.dist - y.dist)
		.slice(0, 2);
	return {
		data: {
			ok: true,
			found: false,
			route,
			mode: mode ?? "any",
			demand_logged: true,
			...(onRoute.length && mode ? { other_modes_on_this_route: allowed.filter((r) => onRoute.includes(r)).map(shape) } : {}),
			nearest_routes: nearest.map((n) => ({ ...shape(n.r), shares_stop: n.shared })),
			message: `No ${mode ?? ""} fare for ${route} yet. Say so plainly first.${onRoute.length && mode && allowed.some((r) => onRoute.includes(r)) ? " Then give other_modes_on_this_route: the same route by another vehicle, with its say line." : ""} Then show the nearest route below as a route that shares a stop, not as this route's fare, with its say line word for word. Demand is already logged; don't call log_demand.`,
		},
		usedSample: nearest.some((n) => n.r.is_sample),
	};
}
