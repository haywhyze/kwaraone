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
	};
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
