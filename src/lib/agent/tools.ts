import "server-only";

import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { findPlaceMention, matchArea } from "@/lib/areas";
import { lookupFare } from "@/lib/fares";
import { modelTrip, type Turn } from "@/lib/route-request";
import { findHealthPlaces } from "@/lib/health";
import { healthCheck } from "@/lib/healthcheck";
import { findWorshipPlaces } from "@/lib/worship";
import { boardSummary, postFromChat } from "@/lib/board";
import { findNearby, isNearbyJob } from "@/lib/nearby";
import { findOffices } from "@/lib/offices";
import { lookupMotorPark } from "@/lib/motorpark";
import { landmarksNear, loadPlaces } from "@/lib/places";
import { lookupReps } from "@/lib/reps";
import { lookupPrice } from "@/lib/prices";
import { practiceQuestions } from "@/lib/exams";
import { findGigs } from "@/lib/gigs";
import { findHarvest, postHarvest } from "@/lib/harvest";
import { askGuide as askHowtoGuide, isGuideJob } from "@/lib/guides";
import { lookupTracker } from "@/lib/tracker";
import { findClassified, isClassified, postClassified } from "@/lib/classifieds";
import { JOB_IDS, getJob, isLive, type Job } from "@/lib/jobs";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { todayInKwara } from "@/lib/agent/prompt";
import { REPORT_TOOLS, isReportTool, runReportTool, type ReportContext } from "@/lib/agent/report-tools";

// ---- Tool definitions sent to the model ----

const jobIdSchema = { type: "string", enum: JOB_IDS, description: "The job id from the job list." } as const;

export const TOOLS: Anthropic.Tool[] = [
	{
		name: "lookup",
		description:
			"Read listings for one live lookup or post job (fares, prices, harvests, places). Returns rows with source, observed_on and is_sample.",
		input_schema: {
			type: "object",
			properties: {
				job: jobIdSchema,
				query: { type: "string", description: "What they are looking for, e.g. 'rice', 'Tanke to Post Office'." },
				area: { type: "string", description: "Area or market in Kwara, if they gave one." },
				from: { type: "string", description: "Fares only: where the trip starts, e.g. 'Post Office'." },
				language: { type: "string", enum: ["yo", "en"], description: "For fares and prices, use yo for Yorùbá." },
				to: { type: "string", description: "Fares and motor parks: where the trip ends, e.g. 'Unity' or 'Lagos'." },
				mode: { type: "string", enum: ["keke", "okada", "cab", "bus", "walk"], description: "Fares only: the mode they asked about. Leave out if they didn't say." },
				unit: { type: "string", description: "Prices only: the unit they asked for as they said it (derica, mudu, paint bucket, 50kg bag, crate). Leave out if they didn't say." },
			},
			required: ["job", "query"],
		},
	},
	{
		name: "post",
		description:
			"Save a new listing or report for one live post job. Only call once every required field for the job is known.",
		input_schema: {
			type: "object",
			properties: {
				job: jobIdSchema,
				fields: {
					type: "object",
					description: "Field values keyed by the job's field keys.",
					additionalProperties: { type: "string" },
				},
				confirmed: {
					type: "boolean",
					description: "Harvest: true only after the person said yes to your one-line confirmation. Leave false the first time.",
				},
			},
			required: ["job", "fields"],
		},
	},
	{
		name: "ask_guide",
		description: "Read step-by-step guides for one live ask job (government how-tos, farming tips). Returns steps, cost, where to go and source_url.",
		input_schema: {
			type: "object",
			properties: {
				job: jobIdSchema,
				topic: { type: "string", description: "The guide topic, e.g. 'NIN', 'driver's licence'." },
			},
			required: ["job", "topic"],
		},
	},
	{
		name: "post_to_board",
		description:
			"Post a resident's message on one area's neighbourhood board, shown under their display name and home area (they must be signed in; the tool gives the sign-in link if not) (\"post on the Tanke board: water truck is at the junction now\", \"put am for Gaa Akanbi board: ...\"). Call it straight away, without asking or refusing first, even if the message has a phone number or email: the tool itself asks which area, shows an unclear post for a \"Post this?\" check, and refuses phone numbers, emails, links and handles. When the person says yes to \"Post this?\", call it again with the same area and text.",
		input_schema: {
			type: "object",
			properties: {
				area: { type: "string", description: "The area the person named, in their words. Leave it out if they named none; never guess one." },
				text: { type: "string", description: "The post: the person's own words exactly as typed (the part after \"post on the X board:\"), not reworded, corrected or translated. If they only said what it should be about, write one short plain post from their words; the tool shows it to them first." },
				kind: { type: "string", enum: ["ask", "share"], description: "ask for a question to neighbours, share for news." },
			},
			required: ["text"],
		},
	},
	{
		name: "log_demand",
		description:
			"Record that someone asked for something: for coming-soon jobs, and whenever a tool found no data. Use job 'other' if nothing in the list fits.",
		input_schema: {
			type: "object",
			properties: {
				job: { type: "string", enum: [...JOB_IDS, "other"], description: "The job id, or 'other'." },
				text: { type: "string", description: "What the person asked, in their words." },
			},
			required: ["job", "text"],
		},
	},
	{
		name: "health_check",
		description:
			"Health check: someone describes how they or another person feels, or asks where to go for a symptom. Sorts it into 'call 112 now' or 'see a clinic' and lists the nearest places. It never diagnoses. It writes the whole reply. Call it alone, straight away, even with no area.",
		input_schema: {
			type: "object",
			properties: {
				symptoms: { type: "string", description: "What they said about how the person feels, in their own words. Don't reword or shorten it." },
				area: { type: "string", description: "Their area in Ilorin, if they gave one in this chat." },
			},
			required: ["symptoms"],
		},
	},
	...REPORT_TOOLS,
];

// ---- Input validation (every tool input is checked before it runs) ----

const jobId = z.enum(JOB_IDS);
const shortText = z.string().trim().min(1).max(500);

const LookupInput = z.object({
	job: jobId,
	query: shortText,
	area: z.string().trim().max(100).optional(),
	from: z.string().trim().max(100).optional(),
	language: z.enum(["yo", "en"]).optional(),
	to: z.string().trim().max(100).optional(),
	mode: z.string().trim().max(20).optional(),
	unit: z.string().trim().max(40).optional(),
});
const PostInput = z.object({
	job: jobId,
	fields: z.record(z.string(), z.union([z.string(), z.number()]).transform((v) => String(v).trim().slice(0, 500))),
	confirmed: z.boolean().optional(),
});
const AskGuideInput = z.object({ job: jobId, topic: shortText });
const HealthCheckInput = z.object({ symptoms: shortText, area: z.string().trim().max(100).optional() });
const BoardPostInput = z.object({ area: z.string().trim().max(100).optional(), text: z.string().trim().min(1).max(600), kind: z.enum(["ask", "share"]).optional() });
const LogDemandInput = z.object({ job: z.enum([...JOB_IDS, "other"]), text: shortText });

export type ToolOutcome = { content: string; isError: boolean; usedSample: boolean; finalReply?: string; pickup?: boolean; yoruba?: boolean };

function result(data: unknown, usedSample = false): ToolOutcome {
	return { content: JSON.stringify(data), isError: false, usedSample };
}

function refuse(message: string): ToolOutcome {
	return { content: JSON.stringify({ ok: false, message }), isError: false, usedSample: false };
}

function notLive(job: Job): ToolOutcome {
	return refuse(
		`The "${job.id}" job (${job.title}) is coming soon, so there is no data yet. Tell the person it is coming soon and call log_demand with job "${job.id}".`,
	);
}

/** Keep only characters that are safe inside a PostgREST ilike pattern. */
function likeTerm(value: string): string {
	return value.replace(/[^\p{L}\p{N}\s'-]/gu, " ").trim().slice(0, 100);
}

/**
 * Adds a "landmarks" note to a lookup result when the person named a landmark from the places layer
 * ("behind Kwara Poly") and lists well-placed landmarks close to the area used, so the reply can say
 * "near X" with names people know. Never changes the rows; a failure here leaves the result as it was.
 */
async function withLandmarks(outcome: ToolOutcome, input: z.infer<typeof LookupInput>): Promise<ToolOutcome> {
	if (outcome.isError) return outcome;
	try {
		const data: unknown = JSON.parse(outcome.content);
		if (!data || typeof data !== "object" || Array.isArray(data)) return outcome;
		const places = await loadPlaces();
		if (!places.length) return outcome;
		const texts = [input.area, input.from, input.to, input.query].filter((t): t is string => Boolean(t));
		const named = [...new Set(texts.map((t) => findPlaceMention(t, places)).filter((p) => p !== null))];
		let area = null;
		for (const t of texts) if ((area = await matchArea(t))) break;
		const asked = named.map((p) => {
			const placed = p.nearest_area != null || p.lat != null;
			return {
				asked_about: p.name,
				kind: p.kind,
				taken_as_near: p.nearest_area,
				confidence: p.confidence,
				source: p.source_url,
				checked_on: p.checked_on,
				note: !placed
					? `KwaraOne knows the name ${p.name} but not where it is. Say so and ask which area or junction it is near.`
					: !p.nearest_area
						? `${p.name} has its own map point but no everyday area close to it; distances are from ${p.name} itself.`
						: p.confidence === "low"
							? `KwaraOne took ${p.name} as near ${p.nearest_area} from a published description, not a map point. Say you are taking it as near ${p.nearest_area} and ask them to correct you if that is wrong.`
							: `KwaraOne took ${p.name} as near ${p.nearest_area}. Say so in a few words.`,
			};
		});
		const nearby = area ? landmarksNear(area, places, 3, area.place?.name) : [];
		if (!asked.length && !nearby.length) return outcome;
		const landmarks = { ...(asked.length ? { asked } : {}), ...(nearby.length && area ? { area: area.name, nearby } : {}) };
		return { ...outcome, content: JSON.stringify({ ...data, landmarks }) };
	} catch (err) {
		console.error("lookup: landmarks note failed", err);
		return outcome;
	}
}

type ToolContext = ReportContext & { history: Turn[]; yoruba?: boolean };

async function lookup(input: z.infer<typeof LookupInput>, ctx: ToolContext): Promise<ToolOutcome> {
	// The planner resolves both landmarks and writes the complete, priced itinerary.
	if (input.job === "fares") {
		const trip = modelTrip(input, ctx.history);
		if (!trip) return refuse("Supply the exact starting place and destination from the resident, including any selected pickup. Ask for the missing place if necessary.");
		const yoruba = ctx.yoruba || trip.yoruba;
		const fare = await lookupFare({ ...trip, yoruba });
		return { ...result(fare, fare.usedSample), finalReply: fare.reply, pickup: trip.pickup ? true : undefined, yoruba };
	}
	return withLandmarks(await lookupRows(input, ctx), input);
}

async function lookupRows(input: z.infer<typeof LookupInput>, ctx: ReportContext): Promise<ToolOutcome> {
	const job = getJob(input.job)!;
	if (!isLive(job)) return notLive(job);
	if (job.shape !== "lookup" && job.shape !== "post") return refuse(`"${job.id}" is not a lookup job. Use ask_guide.`);
	if (job.id === "harvest") {
		const found = await findHarvest(input);
		return result(found.data, found.usedSample);
	}
	if (job.id === "prices" || job.id === "marketprices") {
		const yoruba = ctx.yoruba || input.language === "yo";
		const price = await lookupPrice(input, { yoruba, job: job.id === "marketprices" ? "marketprices" : "prices" });
		return { ...result(price.data, price.usedSample), yoruba };
	}
	if (isClassified(job.id)) {
		const found = await findClassified(job.id, input);
		return result(found.data, found.usedSample);
	}
	if (job.id === "gigs") {
		const found = await findGigs({ ...input, said: ctx.lastUser });
		return result(found.data, found.usedSample);
	}
	if (job.id === "tracker") {
		const found = await lookupTracker(input, ctx.origin);
		return result(found.data, found.usedSample);
	}
	if (job.id === "reps") {
		const members = await lookupReps({ ...input, said: ctx.lastUser });
		return result(members.data, members.usedSample);
	}
	if (job.id === "motorpark") {
		const departures = await lookupMotorPark(input);
		return result(departures.data, departures.usedSample);
	}
	if (job.id === "healthcheck") {
		const check = await healthCheck({ symptoms: input.query, area: input.area, said: ctx.userText ?? ctx.lastUser });
		return { ...result(check.data), finalReply: check.reply };
	}
	if (job.id === "pharmacy") {
		const places = await findHealthPlaces({ ...input, said: ctx.lastUser });
		return result(places.data, places.usedSample);
	}
	if (isNearbyJob(job.id)) {
		const places = await findNearby(job.id, { ...input, said: ctx.lastUser });
		return result(places.data, places.usedSample);
	}
	if (job.id === "notices") {
		return result(await boardSummary([input.area, input.query, ctx.lastUser].filter(Boolean).join(" "), ctx.origin));
	}
	if (job.id === "mosque") {
		const places = await findWorshipPlaces({ ...input, said: ctx.lastUser });
		return result(places.data, places.usedSample);
	}
	if (job.id === "offices") {
		const found = await findOffices({ ...input, said: ctx.lastUser });
		return result(found.data, found.usedSample);
	}

	const supabase = await createSupabaseServerClient();
	let q = supabase
		.from("listings")
		.select("title, area, price_min, price_max, unit, attrs, source, observed_on, is_sample, status")
		.eq("job", job.id)
		.order("observed_on", { ascending: false, nullsFirst: false })
		.limit(10);
	const term = likeTerm(input.query);
	if (term) q = q.or(`title.ilike.%${term}%,area.ilike.%${term}%`);
	const area = input.area ? likeTerm(input.area) : "";
	if (area) q = q.ilike("area", `%${area}%`);

	const { data, error } = await q;
	if (error) return { content: JSON.stringify({ ok: false, message: "Lookup failed. Say you couldn't check right now." }), isError: true, usedSample: false };
	if (!data.length) return result({ ok: true, rows: [], message: "No data found. Say so plainly and call log_demand." });
	return result({ ok: true, rows: data }, data.some((r) => r.is_sample));
}

async function post(input: z.infer<typeof PostInput>, ctx: ReportContext): Promise<ToolOutcome> {
	const job = getJob(input.job)!;
	if (!isLive(job)) return notLive(job);
	if (job.shape !== "post") return refuse(`"${job.id}" does not take posts.`);
	if (job.id === "harvest") {
		const confirmed = Boolean(input.confirmed) || saidYesToPost(ctx.lastAssistant ?? "", ctx.lastUser ?? "");
		const posted = await postHarvest(input.fields, confirmed, { residentSession: ctx.residentSession, userText: ctx.userText ?? "" });
		return result(posted.data, posted.usedSample);
	}
	if (isClassified(job.id)) {
		const confirmed = Boolean(input.confirmed) || saidYesToPost(ctx.lastAssistant ?? "", ctx.lastUser ?? "");
		const posted = await postClassified(job.id, input.fields, confirmed, { residentSession: ctx.residentSession, userText: ctx.userText ?? "" });
		return result(posted.data, posted.usedSample);
	}
	if (job.id === "report") return refuse("Reports go through file_report, not post.");

	const fields = job.fields ?? [];
	const missing = fields.filter((f) => f.required && !input.fields[f.key]?.trim()).map((f) => f.label);
	if (missing.length) return refuse(`Missing: ${missing.join(", ")}. Ask the person one short question for it.`);

	const known = Object.fromEntries(fields.filter((f) => input.fields[f.key]).map((f) => [f.key, input.fields[f.key]]));
	const title = known[fields[0]?.key ?? ""] ?? job.title;
	const { area, price, ...attrs } = known;
	const priceNumber = price ? Number(price.replace(/[^\d.]/g, "")) || null : null;

	const supabase = createSupabaseAdminClient();
	const { data, error } = await supabase
		.from("listings")
		.insert({
			job: job.id,
			title,
			area: area ?? null,
			price_min: priceNumber,
			price_max: priceNumber,
			attrs,
			source: "Posted by a resident on KwaraOne",
			observed_on: todayInKwara(),
			is_sample: false,
			status: job.id === "report" ? "new" : null,
		})
		.select("id")
		.single();
	if (error) return { content: JSON.stringify({ ok: false, message: "Saving failed. Say it didn't go through and to try again." }), isError: true, usedSample: false };
	return result({ ok: true, id: data.id, message: "Saved." });
}

async function askGuide(input: z.infer<typeof AskGuideInput>): Promise<ToolOutcome> {
	const job = getJob(input.job)!;
	if (!isLive(job)) return notLive(job);
	if (job.shape !== "ask") return refuse(`"${job.id}" is not a guide job. Use lookup.`);
	if (job.id === "letter") {
		return result({ ok: true, message: "Letters are explained from a photo. Tell the person to tap the paperclip beside the message box, choose “Explain a photo of a letter instead”, then select a clear photo of the whole letter." });
	}
	if (job.id === "exams") {
		const found = await practiceQuestions(input.topic);
		return result(found.data, found.usedSample);
	}
	if (isGuideJob(job.id)) {
		const found = await askHowtoGuide(input.topic, job.id);
		return result(found.data, found.usedSample);
	}

	const supabase = await createSupabaseServerClient();
	const term = likeTerm(input.topic);
	const { data, error } = await supabase
		.from("guides")
		.select("topic, steps, cost, where_to_go, source_url, checked_on")
		.eq("job", job.id)
		.ilike("topic", `%${term}%`)
		.limit(3);
	if (error) return { content: JSON.stringify({ ok: false, message: "Lookup failed. Say you couldn't check right now." }), isError: true, usedSample: false };
	if (!data.length) return result({ ok: true, guides: [], message: "No guide found. Say so plainly and call log_demand." });
	return result({ ok: true, guides: data });
}

async function logDemand(input: z.infer<typeof LogDemandInput>): Promise<ToolOutcome> {
	const supabase = createSupabaseAdminClient();
	const { error } = await supabase.from("demand").insert({ job: input.job, text: input.text });
	if (error) return { content: JSON.stringify({ ok: false, message: "Could not record the request." }), isError: true, usedSample: false };
	return result({ ok: true, message: "Logged." });
}

// ---- Dispatcher ----

export async function runTool(name: string, rawInput: unknown, ctx: ToolContext): Promise<ToolOutcome> {
	try {
		if (isReportTool(name)) return await runReportTool(name, rawInput, ctx);
		switch (name) {
			case "lookup": {
				const parsed = LookupInput.safeParse(rawInput);
				return parsed.success ? await lookup(parsed.data, ctx) : invalid(parsed.error);
			}
			case "post": {
				const parsed = PostInput.safeParse(rawInput);
				return parsed.success ? await post(parsed.data, ctx) : invalid(parsed.error);
			}
			case "ask_guide": {
				const parsed = AskGuideInput.safeParse(rawInput);
				return parsed.success ? await askGuide(parsed.data) : invalid(parsed.error);
			}
			case "health_check": {
				const parsed = HealthCheckInput.safeParse(rawInput);
				if (!parsed.success) return invalid(parsed.error);
				const check = await healthCheck({ ...parsed.data, said: ctx.userText ?? ctx.lastUser });
				return { ...result(check.data), finalReply: check.reply };
			}
			case "post_to_board": {
				const parsed = BoardPostInput.safeParse(rawInput);
				if (!parsed.success) return invalid(parsed.error);
				const done = await postFromChat(parsed.data, { session: ctx.residentSession, origin: ctx.origin, said: ctx.userText ?? ctx.lastUser ?? "", lastUser: ctx.lastUser ?? "", lastAssistant: ctx.lastAssistant ?? "", identity: ctx.identity ?? null });
				return { ...result(done.data), finalReply: done.reply };
			}
			case "log_demand": {
				const parsed = LogDemandInput.safeParse(rawInput);
				return parsed.success ? await logDemand(parsed.data) : invalid(parsed.error);
			}
			default:
				return { content: JSON.stringify({ ok: false, message: `Unknown tool ${name}.` }), isError: true, usedSample: false };
		}
	} catch (err) {
		console.error(`tool ${name} failed`, err);
		return { content: JSON.stringify({ ok: false, message: "The tool failed. Say you couldn't do it right now." }), isError: true, usedSample: false };
	}
}

function invalid(error: z.ZodError): ToolOutcome {
	return { content: JSON.stringify({ ok: false, message: `Invalid input: ${z.prettifyError(error)}` }), isError: true, usedSample: false };
}

/**
 * True when the previous reply asked to confirm a post and the person answered yes. Chat history
 * comes back as text only, so the model sometimes forgets confirmed: true on the turn after its own
 * confirmation question; the person's yes is what counts.
 */
function saidYesToPost(lastAssistant: string, lastUser: string): boolean {
	// Label lines can follow the question, so "Shall I go ahead?" anywhere in the reply counts.
	const asked = /\b(post|list)\b/i.test(lastAssistant) && (/\?\s*$/.test(lastAssistant.trim()) || /shall i go ahead\?/i.test(lastAssistant));
	const yes = /^\s*(yes|yeah|yep|yea|ok|okay|sure|go ahead|do am|post am|post it|abeg post|na so|correct|confirm(ed)?)\b/i.test(lastUser);
	const no = /\b(no|don't|dont|wait|change|not|abeg no)\b/i.test(lastUser);
	return asked && yes && !no;
}

