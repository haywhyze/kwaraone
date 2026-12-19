import "server-only";

import { matchArea } from "@/lib/areas";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Mosque, church and event hall finder. Rows live in listings (job 'mosque': title = name,
// attrs.kind = mosque | church | hall), loaded once from OpenStreetMap through
// scripts/import-worship.ts and supabase/seed/worship.csv. Nearest five to the matched area.
// OpenStreetMap has no prayer, service or opening times for these places, so none are ever given.

export type WorshipKind = "mosque" | "church" | "hall";
type PlaceRow = {
	title: string;
	area: string | null;
	lat: number;
	lng: number;
	attrs: { kind: WorshipKind; street?: string; osm_ref?: string };
	source: string | null;
	observed_on: string | null;
};

export type WorshipInput = { query: string; area?: string; said?: string };
export type WorshipResult = { data: Record<string, unknown>; usedSample: boolean };

const LABEL: Record<WorshipKind, string> = { mosque: "mosque", church: "church", hall: "event hall" };
const NO_TIMES = "KwaraOne has no prayer, service or event times and no prices for these places. Never state or guess a time, a programme, a price or a phone number; say to ask at the place.";

/** What they asked for; null = not clear. */
export function toKinds(text: string): WorshipKind[] | null {
	const t = text.toLowerCase();
	const kinds: WorshipKind[] = [];
	if (/\b(mosques?|masjids?|masalaci|jum+a+t?|jumu'?ah?|salah|solat|tafsir|eid|yidi|pray(er)? ground)\b/.test(t)) kinds.push("mosque");
	if (/\b(church(es)?|chapel|cathedral|parish|sunday service|mass|fellowship)\b/.test(t)) kinds.push("church");
	if (/\b(halls?|event (cent(re|er)|venue|place)|venue|banquet|community cent(re|er)|town ?hall|reception)\b/.test(t)) kinds.push("hall");
	return kinds.length ? kinds : null;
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
	const { error } = await createSupabaseAdminClient().from("demand").insert({ job: "mosque", text: text.slice(0, 500) });
	if (error) console.error("worship: log demand failed", error.message);
}

export async function findWorshipPlaces(input: WorshipInput): Promise<WorshipResult> {
	const asked = [input.query, input.area].filter(Boolean).join(" near ");
	const kinds = toKinds(asked) ?? (input.said ? toKinds(input.said) : null);
	if (!kinds) {
		return { data: { ok: true, found: false, message: "Ask whether they want a mosque, a church or an event hall." }, usedSample: false };
	}
	const place = (input.area ? await matchArea(input.area) : null) ?? (await matchArea(input.query)) ?? (input.said ? await matchArea(input.said) : null);
	if (!place) {
		return { data: { ok: true, found: false, message: `Ask which area of Ilorin they are in, or the nearest junction or landmark. ${NO_TIMES}` }, usedSample: false };
	}
	if (place.lat == null || place.lng == null) {
		await logDemand(asked);
		return {
			data: { ok: true, found: false, area: place.name, message: `KwaraOne doesn't have a map point for ${place.name} yet. Ask for a nearby junction or everyday area name. Demand is already logged; don't call log_demand.` },
			usedSample: false,
		};
	}
	const here = { lat: place.lat, lng: place.lng };

	const supabase = await createSupabaseServerClient();
	const { data, error } = await supabase.from("listings").select("title, area, lat, lng, attrs, source, observed_on").eq("job", "mosque").not("lat", "is", null);
	if (error) throw error;
	const nearest = ((data ?? []) as PlaceRow[])
		.filter((r) => kinds.includes(r.attrs.kind))
		.map((r) => ({ ...r, distance_km: km(here, r) }))
		.sort((a, b) => a.distance_km - b.distance_km)
		.slice(0, 5);
	const what = kinds.map((k) => LABEL[k]).join(" or ");

	if (!nearest.length) {
		await logDemand(asked);
		return { data: { ok: true, found: false, area: place.name, message: `No ${what} on the map yet. Say so plainly. Demand is already logged; don't call log_demand.` }, usedSample: false };
	}

	return {
		data: {
			ok: true,
			found: true,
			area: place.name,
			asked_for: what,
			places: nearest.map((r) => ({
				name: r.title,
				kind: LABEL[r.attrs.kind] ?? r.attrs.kind,
				distance_km: r.distance_km,
				near: r.area,
				...(r.attrs.street ? { street: r.attrs.street } : {}),
			})),
			...(kinds.includes("hall") ? { note: "OpenStreetMap lists very few halls in Ilorin, so this list is short. KwaraOne doesn't book halls." } : {}),
			message:
				`Give the places nearest first: name, distance in km from ${place.name}, and the street if there is one. ${NO_TIMES} ` +
				"If they asked for a time, an event or a price, say plainly that KwaraOne doesn't have it. Say once, briefly, that KwaraOne hasn't visited these places, so they should ask locally before going. " +
				"Don't write the source line yourself; it is added to the end of your reply.",
			say: sourceLine(nearest),
		},
		usedSample: false,
	};
}
