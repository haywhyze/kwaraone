import "server-only";

import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { matchArea } from "@/lib/areas";
import { todayInKwara } from "@/lib/agent/prompt";
import { createRequest, type Offering, type Provider } from "@/lib/miniapp/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { ToolOutcome } from "@/lib/agent/tools";
import type { MiniAppContext } from "@/lib/miniapp/tools";

// Event hall booking (mini app 'hall'). Sample halls only: made-up names, sizes and price ranges
// (supabase/seed/halls.sql). A resident asks for a date; the hall owner accepts or declines in
// /manage. KwaraOne takes no payment and holds no deposit: the price is agreed with the owner.

const APP = "hall";
/** Said once with every list of halls: they are made up, and nobody checked them. */
const SAMPLE_SAY = "These are sample halls with made-up names, sizes and prices, not checked (source: sample, written 2026-12-19).";
export const HALL_TOOL_NAMES = ["find_hall", "request_hall"];

type HallRow = Provider & { lat: number | null; lng: number | null; offerings: Pick<Offering, "id" | "title" | "price_min" | "price_max" | "unit" | "attributes" | "is_sample">[] };
type Hall = { id: string; name: string; area: string | null; lat: number | null; lng: number | null; is_sample: boolean; offeringId: string | null; capacity: number | null; priceMin: number | null; priceMax: number | null; unit: string | null; features: string | null };

const db = () => createSupabaseAdminClient();
const ok = (data: Record<string, unknown>, usedSample = false): ToolOutcome => ({ content: JSON.stringify({ ok: true, ...data }), isError: false, usedSample });
const refuse = (message: string): ToolOutcome => ({ content: JSON.stringify({ ok: false, message }), isError: false, usedSample: false });
const money = (n: number | null) => (n == null ? null : `₦${Number(n).toLocaleString("en-NG")}`);
const clean = (s: string) => s.toLowerCase().replace(/\(sample\)/g, "").replace(/\s+/g, " ").trim();

function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
	const r = Math.PI / 180;
	const x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r);
	const y = (b.lat - a.lat) * r;
	return Math.round(Math.sqrt(x * x + y * y) * 6371 * 10) / 10;
}

async function halls(): Promise<Hall[]> {
	const { data, error } = await db()
		.from("providers")
		.select("id, miniapp, name, area, lat, lng, contact_label, verified, is_sample, offerings(id, title, price_min, price_max, unit, attributes, is_sample)")
		.eq("miniapp", APP);
	if (error) throw error;
	return ((data ?? []) as HallRow[]).map((p) => {
		const o = p.offerings[0];
		const capacity = Number(o?.attributes?.capacity);
		return {
			id: p.id,
			name: p.name,
			area: p.area,
			lat: p.lat,
			lng: p.lng,
			is_sample: p.is_sample,
			offeringId: o?.id ?? null,
			capacity: Number.isFinite(capacity) && capacity > 0 ? capacity : null,
			priceMin: o?.price_min ?? null,
			priceMax: o?.price_max ?? null,
			unit: o?.unit ?? null,
			features: typeof o?.attributes?.features === "string" ? o.attributes.features : null,
		};
	});
}

function view(h: Hall, distanceKm?: number | null) {
	return {
		id: h.id,
		name: h.name,
		area: h.area,
		...(distanceKm != null ? { distance_km: distanceKm } : {}),
		seats_up_to: h.capacity,
		price_range: [money(h.priceMin), money(h.priceMax)].filter(Boolean).join("–") || null,
		price_unit: h.unit,
		...(h.features ? { features: h.features } : {}),
		is_sample: h.is_sample,
	};
}

const FindInput = z.object({
	area: z.string().trim().max(100).optional(),
	guests: z.coerce.number().int().positive().max(100_000).optional(),
	name: z.string().trim().max(100).optional(),
});
const RequestInput = z.object({
	hall: z.string().trim().min(2).max(120),
	date: z.string().trim().min(3).max(40),
	guests: z.coerce.number().int().positive().max(100_000),
	event: z.string().trim().min(2).max(120),
	confirmed: z.boolean().optional(),
});

async function findHall(input: z.infer<typeof FindInput>): Promise<ToolOutcome> {
	const all = await halls();
	if (!all.length) return ok({ halls: [], message: "No halls listed yet. Say so plainly and call log_demand with job hallbooking." });
	const wanted = input.name ? clean(input.name) : "";
	const named = wanted ? all.filter((h) => clean(h.name).includes(wanted)) : [];
	const pool = named.length ? named : all;
	const fits = input.guests ? pool.filter((h) => h.capacity != null && h.capacity >= input.guests!) : pool;
	const area = input.area ? await matchArea(input.area) : null;
	const here = area && area.lat != null && area.lng != null ? { lat: area.lat, lng: area.lng } : null;
	const dist = (h: Hall) => (here && h.lat != null && h.lng != null ? km(here, { lat: h.lat, lng: h.lng }) : null);
	// Nearest first when an area is known; otherwise the smallest hall that fits, so nobody pays for empty seats.
	const sorted = [...fits].sort((a, b) => (here ? (dist(a) ?? 1e9) - (dist(b) ?? 1e9) : 0) || (a.capacity ?? 0) - (b.capacity ?? 0));
	const usedSample = all.some((h) => h.is_sample);

	if (!sorted.length) {
		const biggest = [...pool].sort((a, b) => (b.capacity ?? 0) - (a.capacity ?? 0))[0]!;
		return ok(
			{
				halls: [],
				biggest_hall: view(biggest, dist(biggest)),
				message: `No listed hall seats ${input.guests} people. Say so plainly, give the biggest one, and call log_demand with job hallbooking.`,
				say: SAMPLE_SAY,
			},
			usedSample,
		);
	}
	return ok(
		{
			...(input.guests ? { guests: input.guests } : {}),
			...(area ? { near: area.name } : input.area ? { area_note: `KwaraOne doesn't know "${input.area}" yet, so these are not sorted by distance.` } : {}),
			...(wanted && !named.length ? { note: `No hall named "${input.name}". These are the halls listed.` } : {}),
			halls: sorted.slice(0, 4).map((h) => view(h, dist(h))),
			message:
				"List each hall: name, area, how many people it seats, the price range with its unit, and distance if given. The prices are ranges, not quotes: the hall owner gives the real price. KwaraOne takes no payment or deposit. To book, ask for the date, the number of guests and the kind of event if missing, then call request_hall. Don't write the sample line yourself; it is added to the end of your reply.",
			say: SAMPLE_SAY,
		},
		usedSample,
	);
}

async function requestHall(input: z.infer<typeof RequestInput>, ctx: MiniAppContext): Promise<ToolOutcome> {
	const all = await halls();
	const wanted = clean(input.hall);
	const exact = all.filter((h) => h.id === input.hall || clean(h.name) === wanted);
	const matches = exact.length ? exact : all.filter((h) => clean(h.name).includes(wanted));
	if (matches.length !== 1) return refuse(matches.length ? `More than one hall fits "${input.hall}": ${matches.map((h) => h.name).join(", ")}. Ask which one.` : "No hall matches that. Use find_hall first.");
	const hall = matches[0]!;

	const today = todayInKwara();
	const date = /^\d{4}-\d{2}-\d{2}$/.test(input.date) && !Number.isNaN(Date.parse(`${input.date}T10:00:00+01:00`)) ? input.date : null;
	if (!date) return refuse(`"${input.date}" is not an exact date. Pass the event day as YYYY-MM-DD. If they gave only a weekday, a month or "next month", ask for the exact date (day and month) first; don't guess it.`);
	if (date <= today) return refuse("The event date must be after today. Ask for the date again.");
	if (hall.capacity != null && input.guests > hall.capacity) {
		return refuse(`${hall.name} seats up to ${hall.capacity} people, and they have ${input.guests} guests. Say so and offer find_hall with guests ${input.guests}.`);
	}

	// One accepted booking per hall per day: don't send a request the owner would have to decline.
	const { data: taken, error } = await db()
		.from("requests")
		.select("code")
		.eq("provider_id", hall.id)
		.eq("status", "accepted")
		.gte("scheduled_at", `${date}T00:00:00+01:00`)
		.lt("scheduled_at", `${date}T23:59:59+01:00`)
		.limit(1);
	if (error) throw error;
	if (taken?.length) return refuse(`${hall.name} already has an accepted booking on ${date}. Say so and offer another date or another hall.`);

	const summary = `I'll ask ${hall.name} for ${date}: ${input.event}, about ${input.guests} guests. The hall owner accepts or declines, and no money goes through KwaraOne.`;
	if (!input.confirmed) return refuse(`Not done yet. Confirm with the person in one line first: "${summary} Shall I go ahead?" Then call again with confirmed: true.`);

	const row = await createRequest({
		miniapp: APP,
		providerId: hall.id,
		residentSession: ctx.residentSession,
		actor: "agent",
		details: `${input.event}, about ${input.guests} guests, on ${date}`,
		offeringId: hall.offeringId ?? undefined,
		scheduledAt: `${date}T10:00:00+01:00`,
		attributes: { event: input.event, guests: input.guests, date },
	});
	return ok(
		{
			code: row.code,
			status: row.status,
			hall: hall.name,
			date,
			follow_at: `/req/${row.code}`,
			message:
				"Request sent; it is not a booking until the hall owner accepts. Give the code and the link, say the owner will accept or decline and the answer shows on that page, and that the price and any payment are agreed directly with the hall. KwaraOne takes no payment or deposit.",
			say: SAMPLE_SAY,
		},
		hall.is_sample,
	);
}

export function hallToolDefinitions(): Record<string, Anthropic.Tool> {
	return {
		find_hall: {
			name: "find_hall",
			description:
				"Event halls: find sample halls in Ilorin by number of guests and area, with how many people each seats and its price range. Use before request_hall, and with name when they ask about one hall.",
			input_schema: {
				type: "object",
				properties: {
					area: { type: "string", description: "Area of Ilorin, e.g. 'GRA', if they gave one." },
					guests: { type: "number", description: "How many people, if they said." },
					name: { type: "string", description: "One hall's name, if they named it." },
				},
			},
		},
		request_hall: {
			name: "request_hall",
			description:
				"Ask a hall owner to book a hall for a date. The owner accepts or declines; no payment. Confirm in one line ending 'Shall I go ahead?' first; call with confirmed: true only after they say yes.",
			input_schema: {
				type: "object",
				properties: {
					hall: { type: "string", description: "Hall id or exact name from find_hall." },
					date: { type: "string", description: "The exact event day as YYYY-MM-DD. If they gave only a weekday or 'next month', ask for the day and month first." },
					guests: { type: "number", description: "About how many guests." },
					event: { type: "string", description: "The kind of event in a few words, e.g. 'wedding reception'." },
					confirmed: { type: "boolean", description: "True only after they said yes to your one-line confirmation." },
				},
				required: ["hall", "date", "guests", "event"],
			},
		},
	};
}

export async function runHallTool(name: string, raw: unknown, ctx: MiniAppContext): Promise<ToolOutcome | null> {
	if (!HALL_TOOL_NAMES.includes(name)) return null;
	if (ctx.role !== "resident") return refuse(`${name} is for residents.`);
	const parsed = (name === "find_hall" ? FindInput : RequestInput).safeParse(raw ?? {});
	if (!parsed.success) return refuse(`Invalid input: ${z.prettifyError(parsed.error)}`);
	return name === "find_hall" ? findHall(parsed.data as z.infer<typeof FindInput>) : requestHall(parsed.data as z.infer<typeof RequestInput>, ctx);
}
