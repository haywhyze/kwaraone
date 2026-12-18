import "server-only";

import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { ToolOutcome } from "@/lib/agent/tools";
import { matchArea } from "@/lib/areas";
import { allowedActions, findTransition, getMiniApp } from "@/lib/miniapps";
import { runArtisanTool } from "@/lib/miniapp/artisan-tools";
import { MiniAppError, createRequest, getOwnedRequest, getProvider, moveRequest, reviewRequest, type Offering, type Provider } from "@/lib/miniapp/server";
import type { MiniAppContext } from "@/lib/miniapp/tools";
import {
	LEVEL_LABEL,
	addDays,
	dayLabel,
	fitWishes,
	formatSlots,
	formatWindows,
	lagosDate,
	lagosInstant,
	nextOccurrence,
	normLevel,
	normSubject,
	occurrences,
	parseWindows,
	parseWishes,
	readSlots,
	readWindows,
	type Level,
	type Slot,
	type Subject,
} from "@/lib/miniapp/lessons";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// Lesson teachers ('tutor'). Tools for parents and teachers, and the data behind the teacher
// console. Bookings are kit requests; each lesson is a request_event written by record_lesson().

const APP = "tutor";
const db = () => createSupabaseAdminClient();

/** Tools this module answers. "review" works for any mini app with a review step. */
export const TUTOR_TOOL_NAMES = ["find_teacher", "book_lesson", "review", "list_my_lessons", "mark_held", "mark_missed", "set_availability"];

export type Booking = {
	code: string;
	status: string;
	scheduled_at: string | null;
	updated_at: string;
	student: string;
	subject: string;
	level: string;
	day_time: string;
	slots: Slot[];
	starts_on: string | null;
	marks: Map<string, { held: boolean; note: string | null; homework: string | null }>;
};

export type Lesson = {
	code: string;
	date: string;
	day: string;
	time: string | null;
	at: string | null;
	student: string;
	subject: string;
	level: string;
	status: "upcoming" | "due" | "held" | "missed";
	note: string | null;
	homework: string | null;
};

// ---- Reading the teacher's book ----

type Row = {
	code: string;
	status: string;
	scheduled_at: string | null;
	updated_at: string;
	attributes: Record<string, unknown>;
	request_events: { kind: string; data: Record<string, unknown> | null }[];
};

function toBooking(r: Row): Booking {
	const a = r.attributes;
	const marks: Booking["marks"] = new Map();
	for (const e of r.request_events) {
		if ((e.kind === "lesson_held" || e.kind === "lesson_missed") && typeof e.data?.lesson_date === "string") {
			marks.set(e.data.lesson_date, { held: e.kind === "lesson_held", note: (e.data.note as string) ?? null, homework: (e.data.homework as string) ?? null });
		}
	}
	return {
		code: r.code,
		status: r.status,
		scheduled_at: r.scheduled_at,
		updated_at: r.updated_at,
		student: String(a.student_first_name ?? "Student"),
		subject: String(a.subject ?? ""),
		level: String(a.level ?? ""),
		day_time: String(a.day_time ?? ""),
		slots: readSlots(a.slots),
		starts_on: typeof a.starts_on === "string" ? a.starts_on : null,
		marks,
	};
}

async function bookings(providerId: string, statuses: string[]): Promise<Booking[]> {
	const { data, error } = await db()
		.from("requests")
		.select("code, status, scheduled_at, updated_at, attributes, request_events(kind, data)")
		.eq("provider_id", providerId)
		.eq("miniapp", APP)
		.in("status", statuses)
		.order("created_at", { ascending: true })
		.limit(200);
	if (error) throw error;
	return ((data ?? []) as Row[]).map(toBooking);
}

/** Lessons between two Lagos dates: weekly slots plus any extra lessons marked on other days. */
function lessonsBetween(list: Booking[], from: string, to: string, now = new Date()): Lesson[] {
	const today = lagosDate(now);
	const out: Lesson[] = [];
	for (const b of list) {
		if (b.status !== "scheduled" && b.status !== "active") continue;
		const start = b.starts_on && b.starts_on > from ? b.starts_on : from;
		const seen = new Set<string>();
		for (const o of occurrences(b.slots, start, to)) {
			seen.add(o.date);
			const mark = b.marks.get(o.date);
			out.push({
				code: b.code,
				date: o.date,
				day: dayLabel(o.date),
				time: o.time,
				at: o.at,
				student: b.student,
				subject: b.subject,
				level: b.level,
				status: mark ? (mark.held ? "held" : "missed") : o.date <= today ? "due" : "upcoming",
				note: mark?.note ?? null,
				homework: mark?.homework ?? null,
			});
		}
		for (const [date, mark] of b.marks) {
			if (seen.has(date) || date < from || date > to) continue;
			out.push({ code: b.code, date, day: dayLabel(date), time: null, at: null, student: b.student, subject: b.subject, level: b.level, status: mark.held ? "held" : "missed", note: mark.note, homework: mark.homework });
		}
	}
	return out.sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? "") || a.student.localeCompare(b.student));
}

function studentSummary(b: Booking, now = new Date()) {
	const marks = [...b.marks.entries()].sort(([a], [c]) => a.localeCompare(c));
	const last = marks.at(-1)?.[1];
	const lastHomework = [...marks].reverse().find(([, m]) => m.homework)?.[1].homework ?? null;
	const next = b.status === "requested" ? null : nextOccurrence(b.slots, now);
	return {
		code: b.code,
		student: b.student,
		subject: b.subject,
		level: b.level,
		day_time: b.day_time,
		status: b.status,
		starts_on: b.starts_on ? dayLabel(b.starts_on) : null,
		next_lesson: next ? `${dayLabel(next.date)} ${next.time}` : null,
		held: marks.filter(([, m]) => m.held).length,
		missed: marks.filter(([, m]) => !m.held).length,
		last_note: last?.note ?? null,
		last_homework: lastHomework,
	};
}

/** Everything the teacher console shows: new bookings, the next seven days, and students. */
export async function getTutorConsole(providerId: string, now = new Date()) {
	const list = await bookings(providerId, ["requested", "scheduled", "active"]);
	const today = lagosDate(now);
	const from = addDays(today, -7);
	const lessons = lessonsBetween(list, from, addDays(today, 6), now);
	const offerings = await tutorOfferings(providerId);
	return {
		today,
		pending: list.filter((b) => b.status === "requested").map((b) => studentSummary(b, now)),
		// Past lessons still to mark, then today and the next six days.
		lessons: lessons.filter((l) => l.date >= today || l.status === "due"),
		students: list.filter((b) => b.status !== "requested").map((b) => studentSummary(b, now)),
		availability: formatWindows(readWindows(offerings[0]?.attributes.availability)),
	};
}

async function tutorOfferings(providerId: string): Promise<Offering[]> {
	const { data, error } = await db()
		.from("offerings")
		.select("id, provider_id, miniapp, title, price_min, price_max, unit, attributes, is_sample, updated_at")
		.eq("provider_id", providerId)
		.eq("miniapp", APP)
		.order("created_at");
	if (error) throw error;
	return (data ?? []) as Offering[];
}

// ---- Writing ----

/**
 * Marks a lesson held or missed. Without a date it marks the latest lesson due in the last week
 * that isn't marked yet, or today if none is due (an extra lesson). Sets the next lesson time.
 */
export async function recordLesson(args: {
	providerId: string;
	code: string;
	held: boolean;
	actor: "provider" | "agent";
	date?: string;
	note?: string;
	homework?: string;
	now?: Date;
}) {
	const now = args.now ?? new Date();
	const today = lagosDate(now);
	const [b] = (await bookings(args.providerId, ["requested", "scheduled", "active", "ended", "reviewed", "declined"])).filter((x) => x.code === args.code.toUpperCase());
	if (!b) throw new MiniAppError(`No booking ${args.code} for you.`);
	if (b.status === "requested") throw new MiniAppError(`${b.code} (${b.student}) is still waiting for you to accept it.`);

	let date = args.date;
	if (date && date > today) throw new MiniAppError("You can't mark a lesson that hasn't happened yet.");
	if (!date) {
		const due = occurrences(b.slots, b.starts_on && b.starts_on > addDays(today, -6) ? b.starts_on : addDays(today, -6), today)
			.filter((o) => !b.marks.has(o.date) && Date.parse(o.at) <= now.getTime() + 3 * 3_600_000);
		date = due.at(-1)?.date ?? today;
	}
	// The next lesson is the first one after both now and the end of the marked lesson's day.
	const next = nextOccurrence(b.slots, new Date(Math.max(now.getTime(), lagosInstant(date, "23:59").getTime())));

	const { error } = await db().rpc("record_lesson", {
		p_code: b.code,
		p_provider_id: args.providerId,
		p_actor: args.actor,
		p_held: args.held,
		p_lesson_date: date,
		p_next: next?.at ?? null,
		p_note: args.note ?? null,
		p_homework: args.homework ?? null,
	});
	if (error) throw new MiniAppError(error.code === "P0001" || error.code === "P0002" ? error.message : "Could not mark the lesson.");
	return { code: b.code, student: b.student, date, day: dayLabel(date), next: next ? `${dayLabel(next.date)} ${next.time}` : null };
}

/** A teacher's console button on a booking: accept (sets the first lesson), decline or end. */
export async function tutorAct(providerId: string, code: string, action: string, actor: "provider" | "agent" = "provider") {
	const app = getMiniApp(APP)!;
	const row = await getOwnedRequest(code, { providerId });
	if (!row || row.miniapp !== APP) throw new MiniAppError("Not your booking.");
	const t = findTransition(app, row.status, action, "provider");
	if (!t || t.needs) throw new MiniAppError(`Can't ${action} while ${row.status}.`);
	const next = action === "accept" ? nextOccurrence(readSlots(row.attributes.slots)) : null;
	return moveRequest({ code: row.code, to: t.to, action: t.action, actor, as: "provider", scheduledAt: next?.at });
}

// ---- Tool definitions ----

const confirmedProp = {
	type: "boolean",
	description: "True only after the person said yes to your one-line confirmation in this conversation. Leave false the first time.",
} as const;
const codeProp = { type: "string", description: "Booking code, e.g. RQ-4821." } as const;

export function tutorToolDefinitions(): Record<string, Anthropic.Tool> {
	return {
		find_teacher: {
			name: "find_teacher",
			description: "Find lesson teachers by subject, level and area, nearest first, with monthly prices and the days and times they're free.",
			input_schema: {
				type: "object",
				properties: {
					subject: { type: "string", description: "Maths, English, Physics, Chemistry or Yoruba." },
					level: { type: "string", description: "The class or exam, e.g. 'SS2', 'JSS1', 'WAEC'." },
					area: { type: "string", description: "Area in Ilorin, e.g. Adewole." },
					day_time: { type: "string", description: "When they want lessons, if they said, e.g. 'Tuesday and Thursday evening'." },
				},
				required: ["subject", "level"],
			},
		},
		book_lesson: {
			name: "book_lesson",
			description:
				"Book weekly lessons with one teacher for one student. Commits the parent, so confirm teacher, student, subject and days in one line first. The teacher then accepts.",
			input_schema: {
				type: "object",
				properties: {
					provider_id: { type: "string", description: "Teacher id from find_teacher, or the teacher's exact name as find_teacher gave it." },
					student_first_name: { type: "string", description: "The student's first name only." },
					subject: { type: "string" },
					level: { type: "string", description: "The class or exam, e.g. 'SS2'." },
					day_time: { type: "string", description: "Weekly days and times, e.g. 'Tue 17:00, Thu 17:00' or 'Tuesday and Thursday evening'." },
					confirmed: confirmedProp,
				},
				required: ["provider_id", "student_first_name", "subject", "level", "day_time", "confirmed"],
			},
		},
		review: {
			name: "review",
			description:
				"Review one of this person's finished requests (an artisan job done, lessons ended) with 1 to 5 stars and one line. Leave code out to use their only request waiting for a review.",
			input_schema: {
				type: "object",
				properties: {
					code: codeProp,
					stars: { type: "integer", minimum: 1, maximum: 5 },
					text: { type: "string", description: "One line in the person's words, e.g. 'Patient teacher, Tobi likes her'." },
				},
				required: ["stars"],
			},
		},
		list_my_lessons: {
			name: "list_my_lessons",
			description:
				"The signed-in teacher's lessons for today or the week (today and the next six days), each with student, subject, level, time, code and whether it was held; plus new bookings waiting for them and lessons still to mark.",
			input_schema: { type: "object", properties: { range: { type: "string", enum: ["today", "week"] } }, required: ["range"] },
		},
		mark_held: {
			name: "mark_held",
			description: "Mark a student's latest lesson as held, with an optional short note and homework. The parent sees both. Get the code from list_my_lessons.",
			input_schema: {
				type: "object",
				properties: { code: codeProp, note: { type: "string", description: "Short note on the lesson." }, homework: { type: "string", description: "Homework set, e.g. 'page 40'." } },
				required: ["code"],
			},
		},
		mark_missed: {
			name: "mark_missed",
			description: "Mark a student's latest lesson as missed. Get the code from list_my_lessons.",
			input_schema: { type: "object", properties: { code: codeProp }, required: ["code"] },
		},
		set_availability: {
			name: "set_availability",
			description: "Set the days and times the signed-in teacher is free each week. Replaces what parents see.",
			input_schema: {
				type: "object",
				properties: { days_and_times: { type: "string", description: "e.g. 'Tue 16:00-19:00, Thu 16:00-19:00, Sat 10am-1pm'." } },
				required: ["days_and_times"],
			},
		},
	};
}

// ---- Tool runners ----

const short = z.string().trim().max(300);
const code = z.string().trim().regex(/^RQ-\d{4,6}$/i, "a code like RQ-4821").transform((s) => s.toUpperCase());
const FindInput = z.object({ subject: short.min(2), level: short.min(1), area: short.optional(), day_time: short.optional() });
const BookInput = z.object({
	provider_id: short.min(2),
	student_first_name: short.min(1),
	subject: short.min(2),
	level: short.min(1),
	day_time: short.min(3),
	confirmed: z.boolean().optional(),
});
const ReviewInput = z.object({ code: code.optional(), stars: z.coerce.number().int().min(1).max(5), text: short.optional() });
const RangeInput = z.object({ range: z.enum(["today", "week"]) });
const HeldInput = z.object({ code, note: short.optional(), homework: short.optional() });
const MissedInput = z.object({ code });
const AvailabilityInput = z.object({ days_and_times: short.min(3) });

function ok(data: object, usedSample = false): ToolOutcome {
	return { content: JSON.stringify({ ok: true, ...data }), isError: false, usedSample };
}
function refuse(message: string): ToolOutcome {
	return { content: JSON.stringify({ ok: false, message }), isError: false, usedSample: false };
}
type TutorOffering = Offering & { updated_at?: string };
const money = (n: number | null) => (n == null ? null : `₦${Number(n).toLocaleString("en-NG")}`);

function offeringView(o: TutorOffering) {
	const levels = (Array.isArray(o.attributes.levels) ? o.attributes.levels : []) as Level[];
	return {
		offering_id: o.id,
		subject: String(o.attributes.subject ?? o.title),
		levels: levels.map((l) => LEVEL_LABEL[l] ?? l).join(", "),
		price: [money(o.price_min), o.price_max !== o.price_min ? money(o.price_max) : null].filter(Boolean).join("–"),
		unit: o.unit,
		listed_on: o.updated_at?.slice(0, 10) ?? null,
	};
}

function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
	const r = Math.PI / 180;
	const x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r);
	const y = (b.lat - a.lat) * r;
	return Math.round(Math.sqrt(x * x + y * y) * 6371 * 10) / 10;
}

async function findTeacher(input: z.infer<typeof FindInput>): Promise<ToolOutcome> {
	const subject = normSubject(input.subject);
	if (!subject) return refuse(`No teachers for "${input.subject}" yet: only Maths, English, Physics, Chemistry and Yoruba. Say so and call log_demand with job tutor.`);
	const level = normLevel(input.level);
	const place = input.area ? await matchArea(input.area).catch(() => null) : null;

	const { data, error } = await db()
		.from("providers")
		.select("id, miniapp, name, area, lat, lng, contact_label, verified, is_sample, offerings(id, provider_id, miniapp, title, price_min, price_max, unit, attributes, is_sample, updated_at)")
		.eq("miniapp", APP)
		.limit(100);
	if (error) throw error;
	type P = Provider & { lat: number | null; lng: number | null; offerings: Offering[] };
	const wishes = input.day_time ? parseWishes(input.day_time) : [];

	const teaches = (o: Offering, strict: boolean) =>
		normSubject(String(o.attributes.subject ?? o.title)) === subject &&
		(!strict || !level || (Array.isArray(o.attributes.levels) && (o.attributes.levels as string[]).includes(level)));
	let rows = ((data ?? []) as P[]).filter((p) => p.offerings.some((o) => teaches(o, true)));
	const exactLevel = rows.length > 0;
	if (!rows.length) rows = ((data ?? []) as P[]).filter((p) => p.offerings.some((o) => teaches(o, false)));
	if (!rows.length) return ok({ teachers: [], message: `No ${subject} teachers listed yet. Say so plainly and call log_demand with job tutor.` });

	const teachers = rows
		.map((p) => {
			const offering = p.offerings.find((o) => teaches(o, exactLevel))!;
			const windows = readWindows(offering.attributes.availability);
			const fit = wishes.length ? fitWishes(wishes, windows) : null;
			return {
				id: p.id,
				name: p.name,
				area: p.area,
				distance_km: place?.lat != null && place.lng != null && p.lat != null && p.lng != null ? km({ lat: place.lat, lng: place.lng }, { lat: p.lat, lng: p.lng }) : null,
				verified: p.verified,
				is_sample: p.is_sample,
				...offeringView(offering),
				free: formatWindows(windows),
				fits_their_times: fit ? fit.problems.length === 0 && fit.slots.length > 0 : null,
				...(fit?.problems.length ? { why_not: fit.problems.join("; ") } : {}),
				...(fit?.slots.length && !fit.problems.length ? { suggested_day_time: formatSlots(fit.slots) } : {}),
			};
		})
		.sort((a, b) => Number(b.fits_their_times ?? 0) - Number(a.fits_their_times ?? 0) || (a.distance_km ?? 999) - (b.distance_km ?? 999) || Number(b.verified) - Number(a.verified))
		.slice(0, 5);

	return ok(
		{
			subject,
			level: level ? LEVEL_LABEL[level] : input.level,
			...(exactLevel ? {} : { note: `No teacher lists ${input.level} exactly; these teach ${subject} at other levels.` }),
			area: place ? place.name : (input.area ?? null),
			...(input.area && !place ? { area_note: "Area not recognised, so not sorted by distance." } : {}),
			teachers,
			source: "KwaraOne teacher listings",
		},
		teachers.some((t) => t.is_sample),
	);
}

function firstName(raw: string): string | null {
	const word = raw.trim().split(/\s+/)[0]?.replace(/[^\p{L}'-]/gu, "") ?? "";
	if (word.length < 2 || word.length > 30) return null;
	return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

/** A teacher by id, or by exact name: earlier turns reach the agent as text only, so the id may be gone. */
async function teacherByIdOrName(idOrName: string): Promise<Provider | null> {
	if (/^[0-9a-f-]{36}$/i.test(idOrName)) return getProvider(idOrName);
	const { data } = await db().from("providers").select("id").eq("miniapp", APP).ilike("name", idOrName.replace(/[%_]/g, "")).limit(2);
	return data?.length === 1 ? getProvider(data[0]!.id) : null;
}

async function bookLesson(input: z.infer<typeof BookInput>, ctx: MiniAppContext): Promise<ToolOutcome> {
	const provider = await teacherByIdOrName(input.provider_id);
	if (!provider || provider.miniapp !== APP) return refuse("That isn't a lesson teacher. Use find_teacher.");
	const subject = normSubject(input.subject) as Subject | null;
	if (!subject) return refuse(`Ask which subject: Maths, English, Physics, Chemistry or Yoruba.`);
	const student = firstName(input.student_first_name);
	if (!student) return refuse("Ask for the student's first name.");
	const offering = (await tutorOfferings(provider.id)).find((o) => normSubject(String(o.attributes.subject ?? o.title)) === subject);
	if (!offering) return refuse(`${provider.name} doesn't teach ${subject}. Use find_teacher.`);

	const windows = readWindows(offering.attributes.availability);
	const wishes = parseWishes(input.day_time);
	if (!wishes.length) return refuse("Ask which days of the week they want lessons.");
	const { slots, problems } = fitWishes(wishes, windows);
	if (problems.length) return refuse(`${provider.name} is ${problems.join("; ")}. They're free ${formatWindows(windows)}. Ask the parent to pick from those.`);
	const first = nextOccurrence(slots);
	if (!first) return refuse("Couldn't work out the first lesson. Ask for the days again.");

	const level = input.level.trim().replace(/\s+/g, " ").slice(0, 20);
	const dayTime = formatSlots(slots);
	// The parent's yes must answer this exact confirmation, asked in the agent's previous reply.
	const asked = /shall i go ahead/i.test(ctx.lastAssistant ?? "") && (ctx.lastAssistant ?? "").includes(student);
	if (!input.confirmed || !asked) {
		return refuse(
			`Not done yet. Confirm with the parent in one line first: "I'll book ${subject} lessons (${level}) for ${student} with ${provider.name}${provider.is_sample ? " (sample)" : ""}, ${dayTime}, starting ${dayLabel(first.date)}. Shall I go ahead?" Then call again with confirmed: true.`,
		);
	}
	const row = await createRequest({
		miniapp: APP,
		providerId: provider.id,
		residentSession: ctx.residentSession,
		actor: "agent",
		offeringId: offering.id,
		details: `${subject} lessons for ${student} (${level}), ${dayTime}`,
		scheduledAt: first.at,
		attributes: { student_first_name: student, subject, level, level_group: normLevel(level), day_time: dayTime, slots, starts_on: first.date },
	});
	return ok(
		{
			code: row.code,
			status: row.status,
			teacher: provider.name,
			first_lesson: `${dayLabel(first.date)} ${first.time}`,
			price: offeringView(offering).price,
			unit: offering.unit,
			follow_at: `/req/${row.code}`,
			message: "Booked and sent to the teacher to accept. Give the code and the link; notes and homework appear there after each lesson.",
		},
		provider.is_sample,
	);
}

/** The resident's requests that can be reviewed now, newest first. */
async function reviewable(ctx: MiniAppContext): Promise<{ code: string; miniapp: string }[]> {
	const { data, error } = await db()
		.from("requests")
		.select("code, miniapp, status")
		.eq("resident_session", ctx.residentSession)
		.order("updated_at", { ascending: false })
		.limit(20);
	if (error) throw error;
	return ((data ?? []) as { code: string; miniapp: string; status: string }[]).filter((r) => {
		const app = getMiniApp(r.miniapp);
		return app && findTransition(app, r.status, "review", "resident");
	});
}

/** One review tool for every mini app. Artisan jobs go to the artisan handler (it reports their new rating). */
async function review(input: z.infer<typeof ReviewInput>, ctx: MiniAppContext): Promise<ToolOutcome> {
	let reviewCode = input.code;
	if (!reviewCode) {
		const open = await reviewable(ctx);
		if (!open.length) return refuse("They have nothing waiting for a review. Call my_requests.");
		if (open.length > 1) return refuse(`Ask which one to review: ${open.map((r) => r.code).join(", ")}.`);
		reviewCode = open[0]!.code;
	}
	const row = await getOwnedRequest(reviewCode, { residentSession: ctx.residentSession });
	if (!row) return refuse(`No request ${reviewCode} for this person. Call my_requests.`);
	if (row.miniapp === "artisan") return runArtisanTool("review", { ...input, code: row.code }, ctx);
	const app = getMiniApp(row.miniapp);
	if (!app || !findTransition(app, row.status, "review", "resident")) {
		const can = app ? allowedActions(app, row.status, "resident").map((a) => a.action) : [];
		return refuse(`${row.code} can't be reviewed while it is ${row.status}.${can.includes("end") ? " They can end the lessons first (act_on_request with action end)." : ""}`);
	}
	const saved = await reviewRequest({ code: row.code, actor: "agent", stars: input.stars, text: input.text });
	return ok({ code: saved.code, status: saved.status, stars: saved.rating, message: "Review saved. Thank them." });
}

async function teacher(ctx: MiniAppContext) {
	if (ctx.role !== "provider" || !ctx.providerId) return null;
	const p = await getProvider(ctx.providerId);
	return p?.miniapp === APP ? p : null;
}

async function listMyLessons(input: z.infer<typeof RangeInput>, ctx: MiniAppContext): Promise<ToolOutcome> {
	const p = await teacher(ctx);
	if (!p) return refuse("Not signed in as a lesson teacher. Ask them to sign in at /manage/login.");
	const now = new Date();
	const today = lagosDate(now);
	const list = await bookings(p.id, ["requested", "scheduled", "active"]);
	const end = input.range === "today" ? today : addDays(today, 6);
	const lessons = lessonsBetween(list, addDays(today, -6), end, now);
	const view = (l: Lesson) => ({ code: l.code, day: l.day, time: l.time ?? "extra lesson", student: l.student, subject: l.subject, level: l.level, status: l.status, note: l.note, homework: l.homework });
	return ok({
		teacher: p.name,
		today: dayLabel(today),
		tomorrow: dayLabel(addDays(today, 1)),
		range: input.range === "today" ? dayLabel(today) : `${dayLabel(today)} to ${dayLabel(end)}`,
		lessons: lessons.filter((l) => l.date >= today).map(view),
		still_to_mark: lessons.filter((l) => l.date < today && l.status === "due").map(view),
		waiting_to_accept: list.filter((b) => b.status === "requested").map((b) => ({ code: b.code, student: b.student, subject: b.subject, level: b.level, day_time: b.day_time })),
		students: list.filter((b) => b.status !== "requested").map((b) => ({ code: b.code, student: b.student, subject: b.subject, level: b.level, day_time: b.day_time })),
	});
}

async function mark(input: { code: string; note?: string; homework?: string }, held: boolean, ctx: MiniAppContext): Promise<ToolOutcome> {
	const p = await teacher(ctx);
	if (!p) return refuse("Not signed in as a lesson teacher.");
	const done = await recordLesson({ providerId: p.id, code: input.code, held, actor: "agent", note: input.note, homework: input.homework });
	return ok({
		...done,
		message: `Lesson ${held ? "held" : "missed"} marked for ${done.student} (${done.day}).${done.next ? ` Next lesson ${done.next}.` : ""} The parent sees it on /req/${done.code}.`,
	});
}

async function setAvailability(input: z.infer<typeof AvailabilityInput>, ctx: MiniAppContext): Promise<ToolOutcome> {
	const p = await teacher(ctx);
	if (!p) return refuse("Not signed in as a lesson teacher.");
	const windows = parseWindows(input.days_and_times);
	if (!windows.length) return refuse("Ask which days and times, e.g. 'Tue 4-7pm, Sat 10am-1pm'.");
	const offerings = await tutorOfferings(p.id);
	if (!offerings.length) return refuse("They have no subjects listed yet.");
	for (const o of offerings) {
		const { error } = await db()
			.from("offerings")
			.update({ attributes: { ...o.attributes, availability: windows }, updated_at: new Date().toISOString() })
			.eq("id", o.id)
			.eq("provider_id", p.id);
		if (error) throw error;
	}
	return ok({ free: formatWindows(windows), message: "Saved. Parents now see these times." });
}

/** Runs a tutor tool, or returns null when the name isn't one of them. */
export async function runTutorTool(name: string, raw: unknown, ctx: MiniAppContext): Promise<ToolOutcome | null> {
	const parse = <T,>(schema: z.ZodType<T>) => {
		const r = schema.safeParse(raw ?? {});
		if (!r.success) throw new MiniAppError(`Invalid input: ${z.prettifyError(r.error)}`);
		return r.data;
	};
	switch (name) {
		case "find_teacher":
			return findTeacher(parse(FindInput));
		case "book_lesson":
			return bookLesson(parse(BookInput), ctx);
		case "review":
			return review(parse(ReviewInput), ctx);
		case "list_my_lessons":
			return listMyLessons(parse(RangeInput), ctx);
		case "mark_held":
			return mark(parse(HeldInput), true, ctx);
		case "mark_missed":
			return mark(parse(MissedInput), false, ctx);
		case "set_availability":
			return setAvailability(parse(AvailabilityInput), ctx);
	}
	return null;
}
