// Lesson teachers: subjects, levels, weekly days and times, and lesson dates in Lagos time.
// Pure functions, no imports, so the server, the console and tests can all use them.
// Lagos is UTC+1 all year (no daylight saving), so local times are a fixed offset.

export const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export type Day = (typeof DAYS)[number];
const DAY_LABEL: Record<Day, string> = { sun: "Sun", mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat" };

/** A weekly lesson: day and start time ("17:00"). */
export type Slot = { day: Day; time: string };
/** A weekly window a teacher is free: day, from and to ("16:00" to "19:00"). */
export type Window = { day: Day; from: string; to: string };
export type Part = "morning" | "afternoon" | "evening";
/** What a parent asked for: a day, with an exact time or a part of the day, or neither. */
export type SlotWish = { day: Day; time: string | null; part: Part | null };

export const SUBJECTS = ["Maths", "English", "Physics", "Chemistry", "Yoruba"] as const;
export type Subject = (typeof SUBJECTS)[number];
export const LEVELS = ["JSS", "SSS", "WAEC"] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL_LABEL: Record<Level, string> = { JSS: "JSS", SSS: "SSS", WAEC: "WAEC prep" };

const PARTS: Record<Part, { from: number; to: number; default: string }> = {
	morning: { from: 6 * 60, to: 12 * 60, default: "09:00" },
	afternoon: { from: 12 * 60, to: 16 * 60, default: "14:00" },
	evening: { from: 16 * 60, to: 21 * 60, default: "17:00" },
};

export function normSubject(text: string): Subject | null {
	const t = text.toLowerCase();
	if (/\b(maths?|mathematics|further maths)\b/.test(t)) return "Maths";
	if (/\b(english|eng)\b/.test(t)) return "English";
	if (/\bphysics\b/.test(t)) return "Physics";
	if (/\b(chemistry|chem)\b/.test(t)) return "Chemistry";
	if (/\b(yoruba|yorùbá)\b/.test(t)) return "Yoruba";
	return null;
}

/** "SS2" -> SSS, "JSS 1" -> JSS, "WAEC" -> WAEC. Null when it isn't one of the three. */
export function normLevel(text: string): Level | null {
	const t = text.toLowerCase().replace(/\./g, "");
	if (/\b(waec|neco|ssce|gce)\b/.test(t)) return "WAEC";
	if (/\b(jss?\s*[1-3]?|js\s*[1-3]|junior)\b/.test(t)) return "JSS";
	if (/\b(sss?\s*[1-3]?|senior|secondary)\b/.test(t)) return "SSS";
	return null;
}

// ---- Times ----

const toMin = (hhmm: string) => {
	const [h, m] = hhmm.split(":").map(Number);
	return h! * 60 + m!;
};
const fromMin = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** "5pm" -> "17:00", "4:30" -> "16:30" (1 to 7 without am/pm read as afternoon or evening). */
function clock(h: number, m: number, ampm?: string): string | null {
	if (h > 23 || m > 59) return null;
	if (ampm === "pm" && h < 12) h += 12;
	else if (ampm === "am" && h === 12) h = 0;
	else if (!ampm && h >= 1 && h <= 7) h += 12;
	return fromMin(h * 60 + m);
}

type Token = { kind: "days"; days: Day[] } | { kind: "time"; from: string; to: string | null } | { kind: "part"; part: Part };

const DAY_RE = "mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?|weekdays?|weekends?";
const TIME_RE = "(\\d{1,2})(?:[:.](\\d{2}))?\\s*(am|pm)?";
const PART_RE = "morning|afternoon|evening|night";
const TOKEN_RE = new RegExp(`\\b(${DAY_RE})\\b|${TIME_RE}(?:\\s*(?:-|–|to)\\s*${TIME_RE})?|\\b(${PART_RE})\\b`, "gi");

function tokens(text: string): Token[] {
	const out: Token[] = [];
	for (const m of text.toLowerCase().matchAll(TOKEN_RE)) {
		if (m[1]) {
			const w = m[1];
			const days: Day[] = w.startsWith("weekday") ? ["mon", "tue", "wed", "thu", "fri"] : w.startsWith("weekend") ? ["sat", "sun"] : [w.slice(0, 3) as Day];
			out.push({ kind: "days", days });
		} else if (m[2]) {
			// A range's am/pm can sit on the end only: "4-6pm".
			const toAmpm = m[7];
			const from = clock(Number(m[2]), Number(m[3] ?? 0), m[4] ?? (m[5] ? toAmpm : undefined));
			const to = m[5] ? clock(Number(m[5]), Number(m[6] ?? 0), toAmpm) : null;
			if (from) out.push({ kind: "time", from, to });
		} else if (m[8]) {
			out.push({ kind: "part", part: m[8] === "night" ? "evening" : (m[8] as Part) });
		}
	}
	return out;
}

/** "Tuesday and Thursday evening" or "Tue 5pm, Thu 5:30pm" -> one wish per day. */
export function parseWishes(text: string): SlotWish[] {
	const wishes: SlotWish[] = [];
	let pending: Day[] = [];
	let last: { time: string | null; part: Part | null } | null = null;
	for (const t of tokens(text)) {
		if (t.kind === "days") {
			pending.push(...t.days);
			continue;
		}
		const value = t.kind === "time" ? { time: t.from, part: null } : { time: null, part: t.part };
		for (const day of pending) wishes.push({ day, ...value });
		pending = [];
		last = value;
	}
	for (const day of pending) wishes.push({ day, time: last?.time ?? null, part: last?.part ?? null });
	const seen = new Set<string>();
	return wishes.filter((w) => !seen.has(w.day) && seen.add(w.day));
}

/** "Tue 16:00-19:00; Sat 10am-1pm" -> windows. A single time means a two-hour window. */
export function parseWindows(text: string): Window[] {
	const windows: Window[] = [];
	let pending: Day[] = [];
	for (const t of tokens(text)) {
		if (t.kind === "days") {
			pending.push(...t.days);
			continue;
		}
		const range =
			t.kind === "time"
				? { from: t.from, to: t.to ?? fromMin(toMin(t.from) + 120) }
				: { from: fromMin(PARTS[t.part].from), to: fromMin(PARTS[t.part].to) };
		if (toMin(range.to) <= toMin(range.from)) continue;
		for (const day of pending) windows.push({ day, ...range });
		pending = [];
	}
	return sortByDay(windows);
}

function sortByDay<T extends { day: Day }>(items: T[]): T[] {
	const order = (d: Day) => (DAYS.indexOf(d) + 6) % 7; // Monday first
	return [...items].sort((a, b) => order(a.day) - order(b.day) || ("time" in a && "time" in b ? String(a.time).localeCompare(String(b.time)) : 0));
}

/**
 * Turns a parent's wishes into exact weekly slots inside a teacher's windows.
 * A wish with no time takes the start of the teacher's window that day (inside the part of the
 * day they asked for, if any). Returns the problems instead when a wish doesn't fit.
 */
export function fitWishes(wishes: SlotWish[], windows: Window[]): { slots: Slot[]; problems: string[] } {
	const slots: Slot[] = [];
	const problems: string[] = [];
	for (const w of wishes) {
		const that = windows.filter((x) => x.day === w.day);
		if (!that.length) {
			problems.push(`not free on ${DAY_LABEL[w.day]}`);
			continue;
		}
		if (w.time) {
			const t = toMin(w.time);
			if (that.some((x) => t >= toMin(x.from) && t + 60 <= toMin(x.to))) slots.push({ day: w.day, time: w.time });
			else problems.push(`not free at ${w.time} on ${DAY_LABEL[w.day]}`);
			continue;
		}
		const part = w.part ? PARTS[w.part] : null;
		const fit = that.find((x) => !part || (toMin(x.to) > part.from && toMin(x.from) < part.to));
		if (!fit) {
			problems.push(`not free on ${DAY_LABEL[w.day]} ${w.part}`);
			continue;
		}
		slots.push({ day: w.day, time: part ? fromMin(Math.max(toMin(fit.from), part.from)) : fit.from });
	}
	return { slots: sortByDay(slots), problems };
}

export function formatSlots(slots: Slot[]): string {
	return slots.map((s) => `${DAY_LABEL[s.day]} ${s.time}`).join(", ");
}
export function formatWindows(windows: Window[]): string {
	return windows.map((w) => `${DAY_LABEL[w.day]} ${w.from}–${w.to}`).join(", ");
}

// ---- Dates in Lagos ----

const OFFSET_MS = 60 * 60 * 1000;

/** Today's date in Lagos, "YYYY-MM-DD". */
export function lagosDate(at: Date = new Date()): string {
	return new Date(at.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}
export function addDays(date: string, n: number): string {
	return new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}
export function dayOf(date: string): Day {
	return DAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]!;
}
/** A Lagos date and time as a UTC instant. */
export function lagosInstant(date: string, time: string): Date {
	return new Date(Date.parse(`${date}T${time}:00Z`) - OFFSET_MS);
}
export function dayLabel(date: string): string {
	return `${DAY_LABEL[dayOf(date)]} ${Number(date.slice(8))} ${new Date(`${date}T00:00:00Z`).toLocaleString("en-GB", { month: "short", timeZone: "UTC" })}`;
}

export type Occurrence = { date: string; time: string; at: string };

/** Every lesson between two Lagos dates, inclusive, in time order. */
export function occurrences(slots: Slot[], from: string, to: string): Occurrence[] {
	const out: Occurrence[] = [];
	for (let d = from; d <= to; d = addDays(d, 1)) {
		for (const s of slots) if (s.day === dayOf(d)) out.push({ date: d, time: s.time, at: lagosInstant(d, s.time).toISOString() });
	}
	return out.sort((a, b) => a.at.localeCompare(b.at));
}

/** The first lesson that starts after `after`. */
export function nextOccurrence(slots: Slot[], after: Date = new Date()): Occurrence | null {
	const today = lagosDate(after);
	return occurrences(slots, today, addDays(today, 7)).find((o) => Date.parse(o.at) > after.getTime()) ?? null;
}

/** Keep only a valid weekly slot list from stored attributes. */
export function readSlots(value: unknown): Slot[] {
	if (!Array.isArray(value)) return [];
	return value.filter((s): s is Slot => DAYS.includes(s?.day) && /^\d{2}:\d{2}$/.test(s?.time ?? ""));
}
export function readWindows(value: unknown): Window[] {
	if (!Array.isArray(value)) return [];
	return value.filter((w): w is Window => DAYS.includes(w?.day) && /^\d{2}:\d{2}$/.test(w?.from ?? "") && /^\d{2}:\d{2}$/.test(w?.to ?? ""));
}
