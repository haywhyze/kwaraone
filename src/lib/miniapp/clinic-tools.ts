import "server-only";

import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { matchArea } from "@/lib/areas";
import { isUrgent } from "@/lib/health";
import { EMERGENCY_NUMBERS } from "@/lib/offices";
import { todayInKwara } from "@/lib/agent/prompt";
import { createRequest, type Offering, type Provider } from "@/lib/miniapp/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { ToolOutcome } from "@/lib/agent/tools";
import type { MiniAppContext } from "@/lib/miniapp/tools";

// Clinic appointments (mini app 'clinic'). Sample clinics only, with weekly slots in the
// offering's attributes: { slots: [{ day: "mon", times: ["08:00", ...] }] }. A slot is free when no
// requested or confirmed appointment holds it. Booking, rescheduling and cancelling are confirmed
// with the person first. KwaraOne gives no medical advice: urgent symptoms get the nearest
// hospital and 112, never a booking.

const APP = "clinic";
/** Said once with every list of clinics: they are made up, and nobody checked them. */
const SAMPLE_SAY = "These are sample clinics with made-up names and times, not checked (source: sample, written 2026-12-19).";
export const CLINIC_TOOL_NAMES = ["find_clinic", "book_appointment"];

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
const DAY_NAMES: Record<string, number> = {
	sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, wednesday: 3,
	thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6,
};
const HOLDING = ["requested", "confirmed"];

type Slots = { day: string; times: string[] }[];

const db = () => createSupabaseAdminClient();
const ok = (data: Record<string, unknown>, usedSample = false): ToolOutcome => ({ content: JSON.stringify({ ok: true, ...data }), isError: false, usedSample });
const refuse = (message: string): ToolOutcome => ({ content: JSON.stringify({ ok: false, message }), isError: true, usedSample: false });

function emergency() {
	const n = EMERGENCY_NUMBERS[0]!;
	return {
		urgent: true,
		say: `If it's an emergency, go to the nearest hospital now or call ${n.number}. ${n.number}: source ${n.source_url}, checked ${n.checked_on}.`,
		message:
			"This sounds urgent. Don't book and don't give medical advice. In one or two short lines tell them to go to the nearest hospital now or call 112; the emergency line with its source is added for you.",
	};
}

/** Add days to a YYYY-MM-DD date. */
function addDays(date: string, n: number): string {
	const d = new Date(`${date}T12:00:00Z`);
	d.setUTCDate(d.getUTCDate() + n);
	return d.toISOString().slice(0, 10);
}
const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();

/** "today", "tomorrow", "next friday", "fri", "2026-12-24", "24/12" -> YYYY-MM-DD (Lagos). */
export function parseDay(text: string, today = todayInKwara()): string | null {
	const t = text.toLowerCase();
	if (/\b(today|this (morning|afternoon|evening)|now)\b/.test(t)) return today;
	if (/\b(day after tomorrow|next tomorrow)\b/.test(t)) return addDays(today, 2);
	if (/\b(tomorrow|tmrw|tmr|tomoro|tomorow)\b/.test(t)) return addDays(today, 1);
	const iso = t.match(/\b(20\d\d)-(\d\d)-(\d\d)\b/);
	if (iso) return iso[0];
	const dm = t.match(/\b(\d{1,2})\/(\d{1,2})\b/);
	if (dm) {
		const year = today.slice(0, 4);
		const d = `${year}-${dm[2]!.padStart(2, "0")}-${dm[1]!.padStart(2, "0")}`;
		return d < today ? `${Number(year) + 1}${d.slice(4)}` : d;
	}
	for (const w of t.split(/[^a-z]+/)) {
		const target = DAY_NAMES[w];
		if (target === undefined) continue;
		let diff = (target - weekday(today) + 7) % 7;
		if (diff === 0) diff = 7;
		if (/\bnext week\b/.test(t)) diff += 7;
		return addDays(today, diff);
	}
	return null;
}

/** Part of day or a clock time -> the slot times that fit. */
function timeFilter(text: string): (time: string) => boolean {
	const t = text.toLowerCase();
	const clock = t.match(/\b(\d{1,2})(?::(\d\d))?\s*(am|pm)?\b/);
	if (clock && (clock[2] || clock[3])) {
		let h = Number(clock[1]);
		if (clock[3] === "pm" && h < 12) h += 12;
		if (clock[3] === "am" && h === 12) h = 0;
		const want = `${String(h).padStart(2, "0")}:${clock[2] ?? "00"}`;
		return (time) => time === want;
	}
	if (/\b(morning|mornin|early)\b/.test(t)) return (time) => time < "12:00";
	if (/\b(afternoon|after ?noon)\b/.test(t)) return (time) => time >= "12:00" && time < "16:00";
	if (/\b(evening|night)\b/.test(t)) return (time) => time >= "16:00";
	return () => true;
}

function readSlots(v: unknown): Slots {
	return Array.isArray(v) ? (v as Slots).filter((s) => typeof s?.day === "string" && Array.isArray(s.times)) : [];
}

const at = (date: string, time: string) => `${date}T${time}:00+01:00`;
const dayLabel = (date: string) =>
	new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));

function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
	const r = Math.PI / 180;
	const x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r);
	const y = (b.lat - a.lat) * r;
	return Math.round(Math.sqrt(x * x + y * y) * 6371 * 10) / 10;
}

/** Times already held at a clinic on a date. */
async function heldTimes(providerIds: string[], date: string): Promise<Map<string, Set<string>>> {
	const out = new Map<string, Set<string>>();
	if (!providerIds.length) return out;
	const { data, error } = await db()
		.from("requests")
		.select("provider_id, scheduled_at")
		.eq("miniapp", APP)
		.in("provider_id", providerIds)
		.in("status", HOLDING)
		.gte("scheduled_at", at(date, "00:00"))
		.lt("scheduled_at", at(addDays(date, 1), "00:00"));
	if (error) throw error;
	for (const r of (data ?? []) as { provider_id: string; scheduled_at: string }[]) {
		const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Africa/Lagos" }).format(new Date(r.scheduled_at));
		if (!out.has(r.provider_id)) out.set(r.provider_id, new Set());
		out.get(r.provider_id)!.add(time);
	}
	return out;
}

function freeOn(slots: Slots, date: string, held: Set<string> | undefined, fits: (t: string) => boolean, today: string, nowTime: string): string[] {
	const day = DAYS[weekday(date)];
	const times = slots.find((s) => s.day === day)?.times ?? [];
	return times.filter((t) => fits(t) && !held?.has(t) && (date > today || t > nowTime));
}

function lagosNowTime(): string {
	return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Africa/Lagos" }).format(new Date());
}

type ClinicRow = Provider & { lat: number | null; lng: number | null; offerings: Offering[] };

async function clinics(): Promise<ClinicRow[]> {
	const { data, error } = await db()
		.from("providers")
		.select("id, miniapp, name, area, lat, lng, contact_label, verified, is_sample, offerings(id, provider_id, miniapp, title, price_min, price_max, unit, attributes, is_sample)")
		.eq("miniapp", APP)
		.limit(100);
	if (error) throw error;
	return (data ?? []) as ClinicRow[];
}

const money = (n: number | null) => (n == null ? null : `₦${Number(n).toLocaleString("en-NG")}`);

// ---- Tools ----

const FindInput = z.object({
	area: z.string().trim().max(100).optional(),
	day: z.string().trim().max(60).optional(),
	time: z.string().trim().max(40).optional(),
	clinic: z.string().trim().max(120).optional(),
	said: z.string().trim().max(500).optional(),
});

const BookInput = z.object({
	clinic: z.string().trim().min(2).max(120),
	day: z.string().trim().min(2).max(60),
	time: z.string().trim().regex(/^\d{1,2}:\d\d$/, "a time like 09:30"),
	first_name: z.string().trim().max(40).optional(),
	reason: z.string().trim().max(120).optional(),
	confirmed: z.boolean().optional(),
});

async function findClinic(input: z.infer<typeof FindInput>, ctx: MiniAppContext): Promise<ToolOutcome> {
	if (isUrgent(input.said ?? "")) return ok(emergency());
	const today = todayInKwara();
	const date = parseDay(input.day ?? "", today) ?? (input.day ? null : today);
	if (!date) return refuse("Ask which day they want: today, tomorrow or a weekday.");
	const fits = timeFilter(input.time ?? "");
	const place = input.area ? await matchArea(input.area).catch(() => null) : null;
	const here = place?.lat != null && place.lng != null ? { lat: place.lat, lng: place.lng } : null;

	let rows = await clinics();
	if (input.clinic) {
		const want = input.clinic.toLowerCase().replace(/\(sample\)/, "").trim();
		const named = rows.filter((r) => r.name.toLowerCase().includes(want) || r.id === input.clinic);
		if (named.length) rows = named;
	}
	const held = await heldTimes(rows.map((r) => r.id), date);
	const nowTime = lagosNowTime();
	const list = rows
		.map((r) => {
			const o = r.offerings[0];
			const free = o ? freeOn(readSlots(o.attributes.slots), date, held.get(r.id), fits, today, nowTime) : [];
			return {
				id: r.id,
				name: r.name,
				area: r.area,
				is_sample: r.is_sample,
				distance_km: here && r.lat != null && r.lng != null ? km(here, { lat: r.lat, lng: r.lng }) : null,
				service: o?.title ?? "General consultation",
				fee: o ? [money(o.price_min), money(o.price_max)].filter(Boolean).join("–") || null : null,
				unit: o?.unit ?? null,
				free_times: free.slice(0, 6),
			};
		})
		.sort((a, b) => Number(b.free_times.length > 0) - Number(a.free_times.length > 0) || (a.distance_km ?? 999) - (b.distance_km ?? 999))
		.slice(0, 4);

	if (!list.some((c) => c.free_times.length)) {
		return ok({ date, day: dayLabel(date), clinics: list, say: SAMPLE_SAY, message: `No free slots on ${dayLabel(date)} for that time. Say so and offer another day or time. Don't write a source or sample line yourself; it is added for you.` }, list.some((c) => c.is_sample));
	}
	return ok(
		{
			date,
			day: dayLabel(date),
			area: place?.name ?? input.area ?? null,
			...(input.area && !place ? { area_note: "Area not recognised, so not sorted by distance." } : {}),
			clinics: list,
			say: SAMPLE_SAY,
			message:
				"Don't write a source, date or sample line yourself; it is added for you. Give up to three clinics: name with (sample), area, distance, the fee as listed, and a few free times. Ask which clinic and time they want. Don't ask about symptoms and give no medical advice. Never call a clinic or a time checked or verified.",
		},
		list.some((c) => c.is_sample),
	);
}

async function clinicByIdOrName(idOrName: string): Promise<ClinicRow | null> {
	const rows = await clinics();
	const want = idOrName.toLowerCase().replace(/\(sample\)/, "").trim();
	return rows.find((r) => r.id === idOrName) ?? rows.filter((r) => r.name.toLowerCase().includes(want)).at(0) ?? null;
}

function firstName(raw?: string): string | null {
	const word = raw?.trim().split(/\s+/)[0]?.replace(/[^\p{L}'-]/gu, "") ?? "";
	if (word.length < 2 || word.length > 30) return null;
	return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

async function bookAppointment(input: z.infer<typeof BookInput>, ctx: MiniAppContext): Promise<ToolOutcome> {
	if (isUrgent(input.reason ?? "")) return ok(emergency());
	const clinic = await clinicByIdOrName(input.clinic);
	if (!clinic) return refuse("That clinic isn't listed. Use find_clinic.");
	const today = todayInKwara();
	const date = parseDay(input.day, today);
	if (!date) return refuse("Ask which day: today, tomorrow or a weekday.");
	const time = input.time.padStart(5, "0");
	const offering = clinic.offerings[0];
	const slots = readSlots(offering?.attributes.slots);
	const held = await heldTimes([clinic.id], date);
	const free = freeOn(slots, date, held.get(clinic.id), () => true, today, lagosNowTime());
	if (!free.includes(time)) {
		return refuse(`${time} on ${dayLabel(date)} isn't free at ${clinic.name}. Free that day: ${free.slice(0, 6).join(", ") || "none"}. Ask them to pick one.`);
	}
	const name = firstName(input.first_name);
	const reason = input.reason?.slice(0, 80) || "General consultation";
	const when = `${dayLabel(date)} at ${time}`;
	const asked = /shall i go ahead/i.test(ctx.lastAssistant ?? "") && (ctx.lastAssistant ?? "").includes(time);
	if (!input.confirmed || !asked) {
		return refuse(
			`Not done yet. Confirm in one line first: "I'll book ${reason.toLowerCase()} at ${clinic.name}${clinic.is_sample ? " (sample)" : ""}, ${when}${name ? ` for ${name}` : ""}. Shall I go ahead?" Then call again with confirmed: true.`,
		);
	}
	const row = await createRequest({
		miniapp: APP,
		providerId: clinic.id,
		residentSession: ctx.residentSession,
		actor: "agent",
		offeringId: offering?.id,
		details: `${reason}${name ? ` for ${name}` : ""}`,
		scheduledAt: at(date, time),
		attributes: { ...(name ? { patient_first_name: name } : {}), reason },
	});
	return ok(
		{
			code: row.code,
			status: row.status,
			clinic: clinic.name,
			when,
			follow_at: `/req/${row.code}`,
			message:
				"Booked and sent to the clinic to confirm. Give the code and the link, and say they can ask you to move or cancel it. No medical advice.",
		},
		clinic.is_sample,
	);
}

export function clinicToolDefinitions(): Record<string, Anthropic.Tool> {
	return {
		find_clinic: {
			name: "find_clinic",
			description:
				"Clinic appointments: find sample clinics near an area with free appointment times on a day. Also use it to see free times at one clinic before moving an appointment.",
			input_schema: {
				type: "object",
				properties: {
					area: { type: "string", description: "Area of Ilorin, e.g. 'Tanke'." },
					day: { type: "string", description: "The day as they said it: 'tomorrow', 'Friday', 'next Monday', or YYYY-MM-DD." },
					time: { type: "string", description: "Part of day or time as they said it: 'morning', 'afternoon', '10am'." },
					clinic: { type: "string", description: "One clinic's name or id, to see only its free times." },
					said: { type: "string", description: "Their message, word for word." },
				},
			},
		},
		book_appointment: {
			name: "book_appointment",
			description:
				"Book a clinic appointment at a free time from find_clinic. Confirm in one line ending 'Shall I go ahead?' first; call with confirmed: true only after they say yes.",
			input_schema: {
				type: "object",
				properties: {
					clinic: { type: "string", description: "Clinic id or exact name from find_clinic." },
					day: { type: "string", description: "Day as YYYY-MM-DD (the date find_clinic returned) or as they said it." },
					time: { type: "string", description: "A free time from find_clinic, as HH:MM (24-hour)." },
					first_name: { type: "string", description: "Patient's first name only, if they gave it. Never ask for a surname or any ID number." },
					reason: { type: "string", description: "A few words they gave, e.g. 'general check-up'. Don't ask about symptoms." },
					confirmed: { type: "boolean", description: "True only after they said yes to your one-line confirmation." },
				},
				required: ["clinic", "day", "time"],
			},
		},
	};
}

export async function runClinicTool(name: string, raw: unknown, ctx: MiniAppContext): Promise<ToolOutcome | null> {
	if (!CLINIC_TOOL_NAMES.includes(name)) return null;
	if (ctx.role !== "resident") return refuse(`${name} is for residents.`);
	const schema = name === "find_clinic" ? FindInput : BookInput;
	const parsed = schema.safeParse(raw ?? {});
	if (!parsed.success) return refuse(`Invalid input: ${z.prettifyError(parsed.error)}`);
	return name === "find_clinic" ? findClinic(parsed.data as z.infer<typeof FindInput>, ctx) : bookAppointment(parsed.data as z.infer<typeof BookInput>, ctx);
}

