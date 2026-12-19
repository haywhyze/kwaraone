// Mini apps: provider jobs done inside KwaraOne (system design §18).
// A basic mini app is a config entry here plus 3 to 5 seed providers. The generic agent tools
// (lib/miniapp/tools.ts) read everything they need from this config.
//
// No imports and no server-only code: scripts/miniapps-sql.ts loads this file directly with
// Node to generate supabase/miniapps.sql, the transition table move_request() enforces.

export type Role = "resident" | "provider" | "agent";

export type Transition = {
	/** Action name used by tools and buttons, e.g. "accept", "quote". */
	action: string;
	from: string;
	to: string;
	by: Role;
	label: string;
	/** Extra input the action needs. */
	needs?: "amount" | "scheduled_at";
	/** Commits the person (a booking, accepting a quote, cancelling): the agent confirms first. */
	commits?: boolean;
};

export type MiniApp = {
	id: string;
	title: string;
	/** What a provider is called, e.g. "artisan", "teacher". */
	providerNoun: string;
	/** What a request is called, e.g. "job", "lesson". */
	requestNoun: string;
	states: string[];
	/** States where a request is finished; follow-ups skip them. */
	finalStates: string[];
	transitions: Transition[];
	/** Tool names each side gets. The generic tools cover a basic mini app. */
	residentTools: string[];
	providerTools: string[];
	console: {
		/** States shown as columns, in order. */
		columns: string[];
		/** Provider actions shown as buttons. */
		actions: string[];
		/** "lessons": the teacher console (Today, This week, Students) instead of columns. */
		view?: "board" | "lessons";
	};
	/** Long-running states that are not stuck (e.g. lessons in progress): follow-ups skip them. */
	quietStates?: string[];
	/** Extra system-prompt lines for this mini app, per side. */
	prompt?: { resident?: string; provider?: string };
	/** Fields a posted offering uses besides title and price. */
	offeringFields?: { key: string; label: string }[];
	/** For tests only: hidden from residents' chat. */
	testOnly?: boolean;
};

export const RESIDENT_TOOLS = ["find_providers", "make_request", "my_requests", "act_on_request"];
export const PROVIDER_TOOLS = ["my_queue", "act", "post_offering", "update_offering"];

export const DEFAULT_STATES = ["requested", "accepted", "done", "reviewed", "declined", "cancelled"];
export const DEFAULT_FINAL_STATES = ["reviewed", "declined", "cancelled"];

/** The default workflow: requested, accepted, done, reviewed, plus declined and cancelled. */
export const DEFAULT_TRANSITIONS: Transition[] = [
	{ action: "accept", from: "requested", to: "accepted", by: "provider", label: "Accepted" },
	{ action: "decline", from: "requested", to: "declined", by: "provider", label: "Declined" },
	{ action: "cancel", from: "requested", to: "cancelled", by: "resident", label: "Cancelled by resident", commits: true },
	{ action: "reschedule", from: "accepted", to: "accepted", by: "provider", label: "Rescheduled", needs: "scheduled_at" },
	{ action: "reschedule", from: "accepted", to: "accepted", by: "resident", label: "Rescheduled", needs: "scheduled_at", commits: true },
	{ action: "cancel", from: "accepted", to: "cancelled", by: "resident", label: "Cancelled by resident", commits: true },
	{ action: "mark_done", from: "accepted", to: "done", by: "provider", label: "Marked done" },
	{ action: "review", from: "done", to: "reviewed", by: "resident", label: "Reviewed" },
];

export function basicMiniApp(
	base: Pick<MiniApp, "id" | "title" | "providerNoun" | "requestNoun"> & Partial<MiniApp>,
): MiniApp {
	return {
		states: DEFAULT_STATES,
		finalStates: DEFAULT_FINAL_STATES,
		transitions: DEFAULT_TRANSITIONS,
		residentTools: RESIDENT_TOOLS,
		providerTools: PROVIDER_TOOLS,
		console: { columns: ["requested", "accepted", "done"], actions: ["accept", "decline", "reschedule", "mark_done"] },
		...base,
	};
}

export const MINIAPPS: MiniApp[] = [
	// Test-only mini app: the default workflow plus a quote step, so tests cover every kind of move.
	basicMiniApp({
		id: "demo",
		title: "Demo services",
		providerNoun: "provider",
		requestNoun: "job",
		testOnly: true,
		states: ["requested", "quoted", "accepted", "done", "reviewed", "declined", "cancelled"],
		transitions: [
			{ action: "quote", from: "requested", to: "quoted", by: "provider", label: "Quote sent", needs: "amount" },
			{ action: "accept_quote", from: "quoted", to: "accepted", by: "resident", label: "Quote accepted", commits: true },
			{ action: "decline", from: "quoted", to: "declined", by: "resident", label: "Quote declined", commits: true },
			{ action: "cancel", from: "quoted", to: "cancelled", by: "resident", label: "Cancelled by resident", commits: true },
			...DEFAULT_TRANSITIONS,
		],
		console: {
			columns: ["requested", "quoted", "accepted", "done"],
			actions: ["quote", "accept", "decline", "reschedule", "mark_done"],
		},
		offeringFields: [{ key: "note", label: "Note" }],
	}),

	// Artisans: plumbers, electricians, mechanics and more. The artisan quotes or declines, the
	// resident accepts the quote or cancels, the artisan starts and finishes the job, and the
	// resident reviews it with 1 to 5 stars. The agreed price is the quote on the request.
	basicMiniApp({
		id: "artisan",
		title: "Find an artisan",
		providerNoun: "artisan",
		requestNoun: "job",
		states: ["requested", "quoted", "accepted", "in_progress", "done", "reviewed", "declined", "cancelled"],
		finalStates: ["reviewed", "declined", "cancelled"],
		transitions: [
			{ action: "quote", from: "requested", to: "quoted", by: "provider", label: "Quote sent", needs: "amount" },
			{ action: "quote", from: "quoted", to: "quoted", by: "provider", label: "Quote changed", needs: "amount" },
			{ action: "decline", from: "requested", to: "declined", by: "provider", label: "Declined" },
			{ action: "accept_quote", from: "quoted", to: "accepted", by: "resident", label: "Quote accepted", commits: true },
			{ action: "decline_quote", from: "quoted", to: "declined", by: "resident", label: "Quote declined", commits: true },
			{ action: "cancel", from: "requested", to: "cancelled", by: "resident", label: "Cancelled by resident", commits: true },
			{ action: "cancel", from: "quoted", to: "cancelled", by: "resident", label: "Cancelled by resident", commits: true },
			{ action: "cancel", from: "accepted", to: "cancelled", by: "resident", label: "Cancelled by resident", commits: true },
			{ action: "reschedule", from: "accepted", to: "accepted", by: "provider", label: "Rescheduled", needs: "scheduled_at" },
			{ action: "reschedule", from: "accepted", to: "accepted", by: "resident", label: "Rescheduled", needs: "scheduled_at", commits: true },
			{ action: "start", from: "accepted", to: "in_progress", by: "provider", label: "Job started" },
			{ action: "mark_done", from: "in_progress", to: "done", by: "provider", label: "Marked done" },
			{ action: "mark_done", from: "accepted", to: "done", by: "provider", label: "Marked done" },
			{ action: "review", from: "done", to: "reviewed", by: "resident", label: "Reviewed" },
		],
		residentTools: ["find_artisan", "request_job", "accept_quote", "review", "my_requests", "act_on_request"],
		providerTools: ["list_my_jobs", "send_quote", "update_job", "post_offering", "update_offering"],
		console: {
			columns: ["requested", "quoted", "accepted", "in_progress", "done"],
			actions: ["quote", "decline", "start", "mark_done", "reschedule"],
		},
		offeringFields: [{ key: "trade", label: "Trade" }],
	}),

	// Lesson teachers: a parent books weekly lessons for one student; the teacher accepts (scheduled),
	// marks each lesson held or missed with a note and homework (record_lesson), and ends the
	// lessons; the parent reviews. A booking's attributes hold the student's first name only,
	// subject, level and weekly day and time; scheduled_at holds the next lesson.
	{
		id: "tutor",
		title: "Lesson teachers",
		providerNoun: "teacher",
		requestNoun: "lesson booking",
		states: ["requested", "scheduled", "active", "ended", "reviewed", "declined"],
		finalStates: ["ended", "reviewed", "declined"],
		quietStates: ["scheduled", "active"],
		transitions: [
			{ action: "accept", from: "requested", to: "scheduled", by: "provider", label: "Lessons scheduled" },
			{ action: "decline", from: "requested", to: "declined", by: "provider", label: "Declined" },
			{ action: "cancel", from: "requested", to: "declined", by: "resident", label: "Cancelled by parent", commits: true },
			{ action: "lesson_held", from: "scheduled", to: "active", by: "provider", label: "Lesson held" },
			{ action: "lesson_held", from: "active", to: "active", by: "provider", label: "Lesson held" },
			{ action: "lesson_missed", from: "scheduled", to: "scheduled", by: "provider", label: "Lesson missed" },
			{ action: "lesson_missed", from: "active", to: "active", by: "provider", label: "Lesson missed" },
			{ action: "reschedule", from: "scheduled", to: "scheduled", by: "provider", label: "Next lesson moved", needs: "scheduled_at" },
			{ action: "reschedule", from: "active", to: "active", by: "provider", label: "Next lesson moved", needs: "scheduled_at" },
			{ action: "reschedule", from: "scheduled", to: "scheduled", by: "resident", label: "Next lesson moved", needs: "scheduled_at", commits: true },
			{ action: "reschedule", from: "active", to: "active", by: "resident", label: "Next lesson moved", needs: "scheduled_at", commits: true },
			{ action: "end", from: "scheduled", to: "ended", by: "provider", label: "Lessons ended" },
			{ action: "end", from: "active", to: "ended", by: "provider", label: "Lessons ended" },
			{ action: "end", from: "scheduled", to: "ended", by: "resident", label: "Lessons ended by parent", commits: true },
			{ action: "end", from: "active", to: "ended", by: "resident", label: "Lessons ended by parent", commits: true },
			{ action: "review", from: "ended", to: "reviewed", by: "resident", label: "Reviewed" },
		],
		residentTools: ["find_teacher", "book_lesson", "review", "my_requests", "act_on_request"],
		providerTools: ["list_my_lessons", "mark_held", "mark_missed", "set_availability", "act"],
		console: { columns: ["requested", "scheduled", "active"], actions: ["accept", "decline", "end"], view: "lessons" },
		prompt: {
			resident:
				"Lesson teachers (tutor): find_teacher needs subject and level; ask for the area if missing. Show up to three teachers with subject, levels, area, distance, monthly price and when they're free, and say which fit the parent's days and times. book_lesson takes the student's first name only: never ask for a surname, and if the parent gives a full name use only the first name. Put the weekly days and times in day_time like 'Tue 17:00, Thu 17:00', using a time inside the teacher's availability. Always confirm in one line ending 'Shall I go ahead?' before booking, even if they already said 'book', and call book_lesson with confirmed: true only after they answer yes. The teacher accepts the booking; the parent follows lessons, notes and homework at /req/<code>. Say the source and the listed_on date; never call a sample listing checked. Write plain text: no asterisks or other markdown. Earlier turns show only your replies, not the tools you called, so never apologise for not having checked.",
			provider:
				"Lesson teachers (tutor): for 'Who I teach this week?' or 'Which lesson I get tomorrow?' call list_my_lessons (range 'week' covers today and the next six days; pick out the day they asked about) and answer by day: time, student, subject, level, and the code. New bookings waiting for them are listed separately; accept or decline them with act. To mark a lesson, find the student's code with list_my_lessons, then call mark_held (with any note and homework they gave) or mark_missed. When they say a lesson was held, mark it straight away, even if no weekly lesson is due today: mark_held records it as an extra lesson today. Students are named by first name only. Write plain text: no asterisks or other markdown. Earlier turns show only your replies, not the tools you called, so never apologise for not having checked.",
		},
	},
	// Clinic appointments: a resident books a free weekly slot at a sample clinic; the clinic
	// confirms, marks the visit attended or missed. The resident can move or cancel, always after a
	// one-line confirmation. No medical advice; urgent symptoms get the nearest hospital and 112.
	{
		id: "clinic",
		title: "Clinic appointments",
		providerNoun: "clinic",
		requestNoun: "appointment",
		states: ["requested", "confirmed", "attended", "missed", "declined", "cancelled"],
		finalStates: ["attended", "missed", "declined", "cancelled"],
		quietStates: ["confirmed"],
		transitions: [
			{ action: "accept", from: "requested", to: "confirmed", by: "provider", label: "Appointment confirmed" },
			{ action: "decline", from: "requested", to: "declined", by: "provider", label: "Declined" },
			{ action: "reschedule", from: "requested", to: "requested", by: "resident", label: "Moved by resident", needs: "scheduled_at", commits: true },
			{ action: "reschedule", from: "confirmed", to: "confirmed", by: "resident", label: "Moved by resident", needs: "scheduled_at", commits: true },
			{ action: "reschedule", from: "confirmed", to: "confirmed", by: "provider", label: "Moved by clinic", needs: "scheduled_at" },
			{ action: "cancel", from: "requested", to: "cancelled", by: "resident", label: "Cancelled by resident", commits: true },
			{ action: "cancel", from: "confirmed", to: "cancelled", by: "resident", label: "Cancelled by resident", commits: true },
			{ action: "mark_attended", from: "confirmed", to: "attended", by: "provider", label: "Attended" },
			{ action: "no_show", from: "confirmed", to: "missed", by: "provider", label: "Did not come" },
		],
		residentTools: ["find_clinic", "book_appointment", "my_requests", "act_on_request"],
		providerTools: PROVIDER_TOOLS,
		console: { columns: ["requested", "confirmed"], actions: ["accept", "decline", "reschedule", "mark_attended", "no_show"] },
		prompt: {
			resident:
				"Clinic appointments (clinic): KwaraOne books visits; it never gives medical advice, never suggests a diagnosis, medicine or dose, and never asks about symptoms. If they describe anything urgent (bleeding, chest pain, can't breathe, fainting, labour, a child very ill), don't book: tell them to go to the nearest hospital now or call 112. To book: call find_clinic with their area, day and time of day, show up to three clinics marked (sample) with a few free times, then book_appointment with the clinic, the date find_clinic returned and an exact free time. Ask only for a first name if they want to give one; never a surname or any ID number. Always confirm in one line ending 'Shall I go ahead?' before booking, moving or cancelling, and call the tool with confirmed: true only after they say yes. To move an appointment: call my_requests to find it, call find_clinic with that clinic's name and the new day to get free times, ask which time if they didn't say one, confirm, then act_on_request with action reschedule and scheduled_at as YYYY-MM-DDTHH:MM:00+01:00. To cancel: act_on_request with action cancel after confirming. After booking give the code and /req/<code>. Write plain text: no asterisks or other markdown.",
		},
	},
	// Event halls: a resident asks a sample hall for a date, with the number of guests and the kind
	// of event; the hall owner accepts or declines, and marks the event held. No payment or deposit
	// goes through KwaraOne: the price is a range on the offering, agreed with the owner.
	{
		id: "hall",
		title: "Event hall booking",
		providerNoun: "hall owner",
		requestNoun: "hall booking",
		states: ["requested", "accepted", "done", "declined", "cancelled"],
		finalStates: ["done", "declined", "cancelled"],
		quietStates: ["accepted"],
		transitions: [
			{ action: "accept", from: "requested", to: "accepted", by: "provider", label: "Booking accepted" },
			{ action: "decline", from: "requested", to: "declined", by: "provider", label: "Declined" },
			{ action: "cancel", from: "requested", to: "cancelled", by: "resident", label: "Cancelled by resident", commits: true },
			{ action: "cancel", from: "accepted", to: "cancelled", by: "resident", label: "Cancelled by resident", commits: true },
			{ action: "reschedule", from: "accepted", to: "accepted", by: "provider", label: "Date moved by hall", needs: "scheduled_at" },
			{ action: "mark_done", from: "accepted", to: "done", by: "provider", label: "Event held" },
		],
		residentTools: ["find_hall", "request_hall", "my_requests", "act_on_request"],
		providerTools: PROVIDER_TOOLS,
		console: { columns: ["requested", "accepted"], actions: ["accept", "decline", "reschedule", "mark_done"] },
		offeringFields: [
			{ key: "capacity", label: "Seats up to" },
			{ key: "features", label: "What's included" },
		],
		prompt: {
			resident:
				"Event halls (hall): for 'Which hall fit 300 people?', 'How much to rent a hall in GRA?' or 'I wan book hall' call find_hall with guests and area if they gave them. Show up to four halls marked (sample): name, area, how many people it seats and the price range with its unit. The prices are ranges, never a quote; the hall owner gives the real price. To book you need the hall, the exact date (day and month), about how many guests and the kind of event: ask one short question for what is missing, and never guess a date from a weekday or 'next month'. Then confirm in one line ending 'Shall I go ahead?' and call request_hall with confirmed: true only after they say yes. A request is not a booking: the hall owner accepts or declines, and the answer shows at /req/<code>. KwaraOne takes no payment and no deposit; never ask for card or bank details. To cancel, find it with my_requests, confirm, then act_on_request with action cancel. Write plain text: no asterisks or other markdown.",
			provider:
				"Event halls (hall): for 'Any booking for my hall?' call my_queue and list each request oldest first: code, event, guests, date and status. Accept or decline with act; mark_done after the event is held. No payment goes through KwaraOne.",
		},
	},
];

export function getMiniApp(id: string): MiniApp | undefined {
	return MINIAPPS.find((m) => m.id === id);
}

export function miniAppsFor(role: "resident" | "provider"): MiniApp[] {
	return role === "resident" ? MINIAPPS.filter((m) => !m.testOnly) : MINIAPPS;
}

/** The transition an action takes from a state, for a role. */
export function findTransition(app: MiniApp, from: string, action: string, by: Role): Transition | undefined {
	return app.transitions.find((t) => t.from === from && t.action === action && t.by === by);
}

/** Actions a role can take from a state. */
export function allowedActions(app: MiniApp, from: string, by: Role): Transition[] {
	return app.transitions.filter((t) => t.from === from && t.by === by);
}
