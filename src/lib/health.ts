import "server-only";

import { matchArea } from "@/lib/areas";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Job 7: pharmacy or clinic finder. Rows live in listings (job 'pharmacy': title = name,
// attrs.kind = pharmacy | clinic | hospital | doctors), loaded once from OpenStreetMap through
// scripts/import-osm.ts and supabase/seed/health.csv. Nearest five to the matched area.

export type HealthKind = "pharmacy" | "clinic" | "hospital" | "doctors";
type PlaceRow = {
	title: string;
	area: string | null;
	lat: number;
	lng: number;
	attrs: { kind: HealthKind; street?: string; opening_hours?: string; osm_ref?: string };
	source: string | null;
	observed_on: string | null;
};

/** said: the person's own message, so urgency is judged on their words, not the agent's query. */
export type HealthInput = { query: string; area?: string; said?: string };
export type HealthResult = { data: Record<string, unknown>; usedSample: boolean };

export const EMERGENCY_LINE = "For an emergency, go to the nearest hospital.";
const LABEL: Record<HealthKind, string> = { pharmacy: "pharmacy", clinic: "clinic", hospital: "hospital", doctors: "doctor's practice" };

/**
 * What they asked for; null = any kind. Ilorin clinics are mostly mapped as hospitals in OSM
 * ("... Clinic & Maternity" with amenity=hospital), so a clinic search takes hospitals too.
 */
export function toKinds(text: string): HealthKind[] | null {
	const t = text.toLowerCase();
	if (/\b(pharmac\w*|chemist|drug ?store|patent medicine|medicine store|drugs?)\b/.test(t)) return ["pharmacy"];
	if (/\b(hospitals?|teaching hospital|general hospital|emergency|ambulance|a ?& ?e)\b/.test(t)) return ["hospital"];
	if (/\b(clinics?|health cent(re|er)|maternity|doctors?|dokita|nurse)\b/.test(t)) return ["clinic", "doctors", "hospital"];
	return null;
}

/** Urgent: someone may be in danger now. */
export function isUrgent(text: string): boolean {
	return /\b(emergenc\w*|urgent\w*|accident|bleed\w*|blood dey|unconscious|faint\w*|collapse\w*|can'?t breathe|no fit breathe|breathing|labou?r|convuls\w*|seizure|poison\w*|snake ?bite|dying|serious|ambulance|now now|quick quick|chest pain|heart attack|stroke)\b/i.test(text);
}

function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
	const r = Math.PI / 180;
	const x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r);
	const y = (b.lat - a.lat) * r;
	return Math.round(Math.sqrt(x * x + y * y) * 6371 * 10) / 10;
}

function sourceLine(rows: PlaceRow[]): string {
	const latest = rows.map((r) => r.observed_on ?? "").sort().at(-1) || "an unknown date";
	return `Source: OpenStreetMap contributors, taken on ${latest}.`;
}

async function logDemand(text: string) {
	const { error } = await createSupabaseAdminClient().from("demand").insert({ job: "pharmacy", text: text.slice(0, 500) });
	if (error) console.error("pharmacy: log demand failed", error.message);
}

export async function findHealthPlaces(input: HealthInput): Promise<HealthResult> {
	const asked = [input.query, input.area].filter(Boolean).join(" near ");
	const kinds = toKinds(asked) ?? (input.said ? toKinds(input.said) : null);
	const urgent = isUrgent(`${asked} ${input.said ?? ""}`);
	const place = (input.area ? await matchArea(input.area) : null) ?? (await matchArea(input.query));
	// A "say" line: the chat route adds it word for word at the end of the reply.
	const emergency = urgent ? { emergency: { say: EMERGENCY_LINE } } : {};

	if (!place) {
		return { data: { ok: true, found: false, ...emergency, message: "Ask which area of Ilorin they are in, or the nearest junction or landmark. Never give any phone number, not even an emergency number." }, usedSample: false };
	}
	if (place.lat == null || place.lng == null) {
		await logDemand(asked);
		return {
			data: { ok: true, found: false, area: place.name, ...emergency, message: `KwaraOne doesn't have a map point for ${place.name} yet. Ask for a nearby junction or everyday area name. Never give any phone number, not even an emergency number. Demand is already logged; don't call log_demand.` },
			usedSample: false,
		};
	}
	const here = { lat: place.lat, lng: place.lng };

	const supabase = await createSupabaseServerClient();
	const { data, error } = await supabase.from("listings").select("title, area, lat, lng, attrs, source, observed_on").eq("job", "pharmacy").not("lat", "is", null);
	if (error) throw error;
	const all = ((data ?? []) as PlaceRow[]).map((r) => ({ ...r, distance_km: km(here, r) })).sort((a, b) => a.distance_km - b.distance_km);
	const wanted = kinds ? all.filter((r) => kinds.includes(r.attrs.kind)) : all;

	const view = (r: (typeof all)[number]) => ({
		name: r.title,
		kind: LABEL[r.attrs.kind] ?? r.attrs.kind,
		distance_km: r.distance_km,
		near: r.area,
		...(r.attrs.street ? { street: r.attrs.street } : {}),
		...(r.attrs.opening_hours ? { opening_hours: r.attrs.opening_hours } : {}),
	});
	const nearest = wanted.slice(0, 5);
	// When it's urgent and they didn't ask for a hospital, also give the nearest hospital.
	const hospital = urgent && !kinds?.includes("hospital") ? all.find((r) => r.attrs.kind === "hospital") : undefined;
	const used = [...nearest, ...(hospital ? [hospital] : [])];

	if (!nearest.length) {
		await logDemand(asked);
		return {
			data: {
				ok: true,
				found: false,
				area: place.name,
				...emergency,
				...(hospital ? { nearest_hospital: view(hospital) } : {}),
				message: `No ${kinds?.map((k) => LABEL[k]).join(" or ") ?? "health places"} on the map yet. Say so plainly. Demand is already logged; don't call log_demand.`,
				...(used.length ? { say: sourceLine(used) } : {}),
			},
			usedSample: false,
		};
	}

	return {
		data: {
			ok: true,
			found: true,
			area: place.name,
			asked_for: kinds?.map((k) => LABEL[k]).join(" or ") ?? "any health place",
			...(kinds?.includes("clinic") ? { note: "In OpenStreetMap most Ilorin clinics are mapped as hospitals, so clinics and hospitals are listed together." } : {}),
			places: nearest.map(view),
			...(hospital ? { nearest_hospital: view(hospital) } : {}),
			...emergency,
			message:
				`Give the places nearest first: name, kind, distance in km from ${place.place?.name ?? place.name}, and the street if there is one. Give opening hours only for a place that has opening_hours; never guess hours. Never give any phone number, not even an emergency number. Say once, briefly, that KwaraOne hasn't visited these places, so they should ask locally before going. ` +
				(urgent
					? "It's urgent: put the nearest hospital first and keep the reply short. Do not mention 112, 199, 767 or any other phone number: KwaraOne only gives numbers it has checked, and it has none. "
					: "") +
				"Don't write the source or emergency lines yourself; they are added to the end of your reply.",
			say: sourceLine(used),
		},
		usedSample: false,
	};
}
