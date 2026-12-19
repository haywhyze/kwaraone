import { findArea, findPlaceMention, normalise, type Area } from "@/lib/areas";
import { landmarksNear, type Place } from "@/lib/places";
import { bestTrip, MAX_STEPS, metres, RESTRICTED_ROADS, SAMPLE_DATE, transitGraph, type FareRow, type Leg, type Mode } from "@/lib/transit";

export type FareInput = { query: string; from?: string; to?: string; mode?: string };
export type RouteReply = { reply: string; usedSample: boolean; missing?: boolean };
export const FEEDBACK_QUESTION = "Did I get this right?";

export function toMode(text: string | undefined): Mode | null {
	const t = normalise(text ?? "").replace(/\bbus (stop|terminal)\b/g, "");
	if (/\b(keke|napep|maruwa|tricycle|marwa)\b/.test(t)) return "keke";
	if (/\b(okada|achaba|bike|motorbike|motorcycle|inaga)\b/.test(t)) return "okada";
	if (/\b(bus|danfo|korope|coaster)\b/.test(t)) return "bus";
	return null;
}

/** Split before matching names. In "how I go reach Y from X", X is the origin. */
export function splitRoute(text: string): [string, string] | null {
	const t = text.trim().replace(/[?.!]+$/, "").replace(/^(?:abeg|please)\b[ ,]*/i, "")
		.replace(/\s+(?:(?:na )?how much|please|abeg|(?:by )?(?:keke|okada|bus)(?: fare)?)$/i, "")
		.replace(/^(?:(?:how much(?: is)?|wetin be|the|transport|fare|price|cost|of|by|keke(?: napep)?|okada|bus|route|directions)\s+)+/i, "");
	const [before, after] = t.split(/\bfrom\s+/i);
	if (before && after && !/\b(to|go|reach)\b/i.test(after)) {
		const destination = before.replace(/^.*\b(?:to|reach|go)\s+/i, "").trim();
		if (destination) return [after.trim(), destination];
	}
	const forward = (after ?? t)
		.replace(/^(?:between|i dey|i am at|i'm at)\s+/i, "")
		.replace(/,?\s+(?:how (?:do|can) i (?:get|go) to|how i (?:fit )?go reach|i (?:wan|want to) go(?: to)?)\s+/i, " to ")
		.match(/^(.+?)(?:\s+(?:to|go(?: reach)?|reach|till|and|-)\s+|\s*(?:→|->)\s*)(.+)$/i);
	return forward ? [forward[1]!.trim(), forward[2]!.trim()] : null;
}

const compact = (s: string) => normalise(s).replaceAll(" ", "");
const range = (low: number, high: number) => `₦${low.toLocaleString("en-NG")} to ₦${high.toLocaleString("en-NG")}`;
const plain = (reply: string, missing = false): RouteReply => ({ reply, usedSample: false, missing });

// The general matcher allows a partial name inside a sentence. For boarding,
// require the entire endpoint. A weak match can inform a question, never a ride.
function endpoint(text: string, areas: Area[], places: Place[]) {
	const area = findArea(text, areas, places);
	const place = findPlaceMention(text, places);
	const match = area?.place ? place : area;
	const key = compact(text);
	const exact = match && [match.name, ...match.aliases].some((label) => compact(label) === key);
	const name = exact && place?.confidence !== "low" ? match.name : null;
	return { name, area, place };
}

function landmarkSource(place: Place) {
	if (!place.source_url || !place.checked_on) return "";
	return `Source: ${new URL(place.source_url).hostname}, checked ${place.checked_on}.`;
}

function clarify(end: ReturnType<typeof endpoint>, side: string, graph: Map<string, Leg[]>, areas: Area[], places: Place[]) {
	const point = end.place ?? end.area;
	const reason = end.name ? `I don't have a route for ${end.name} yet.` : `I can't place your ${side} yet.`;
	const nearby = point && landmarksNear(point, places, 1, end.place?.name)[0];
	const landmark = nearby && places.find((p) => p.name === nearby);
	if (landmark) {
		return plain(`${reason} Is it near ${landmark.name} or another landmark?\n${landmarkSource(landmark)}`.trim(), true);
	}
	const nearest = point && areas.filter((a) => graph.has(a.name) && metres(point, a) <= 2000)
		.sort((a, b) => metres(point, a) - metres(point, b))[0];
	const hint = nearest?.name ?? end.place?.nearest_area;
	if (hint) return plain(`${reason} Is it near ${hint} or another stop?\nKwaraOne stops, written ${SAMPLE_DATE}.`, true);
	// No location signal at all, so no defensible claim of proximity.
	return plain(`${reason} Which landmark or junction is closest to it?`, true);
}

function step(leg: Leg, destination: string, mixed: boolean): string {
	if (leg.mode === "walk") return `Walk to ${destination} (about ${leg.minutes} min).`;
	const action = leg.mode === "ride" ? "Get a ride" : `Take ${leg.mode === "okada" ? "an" : "a"} ${leg.mode}`;
	const basis = leg.mode === "ride" ? "vehicle unspecified" : leg.basis;
	const sample = mixed && leg.isSample ? "sample " : "";
	return `${action} to ${destination} (${sample}${range(leg.min, leg.max)}, ${basis}, about ${leg.minutes} min).`;
}

function sources(legs: Leg[]): string[] {
	const published = legs.filter((leg) => !leg.isSample);
	const lines = [...new Set(published.map((leg) => `Published estimate, ${leg.source}, ${leg.date}.`))];
	const samples = legs.filter((leg) => leg.isSample);
	const fares = samples.some((leg) => leg.mode !== "walk");
	const walks = samples.some((leg) => leg.mode === "walk");
	const items = fares && walks ? "fares, walks and times" : fares ? "fares and times" : walks ? "walks and times" : "times";
	const dates = [...new Set([SAMPLE_DATE, ...samples.map((leg) => leg.date)])].sort();
	lines.push(`Source: sample ${items}, written ${dates.join(", ")}.`);
	return lines;
}

export function planRoute(input: FareInput, rows: FareRow[], areas: Area[], places: Place[]): RouteReply {
	const ends = splitRoute(input.query) ?? (input.from && input.to ? [input.from, input.to] : null);
	if (!ends) return plain("Where are you travelling from and to?");
	const mode = toMode(input.query) ?? toMode(input.mode);
	const graph = transitGraph(rows, areas, places);
	const start = endpoint(ends[0]!, areas, places);
	const finish = endpoint(ends[1]!, areas, places);
	const from = start.name;
	const to = finish.name;
	const onRoute = rows.filter(({ attrs }) => (attrs.from === from && attrs.to === to) || (attrs.from === to && attrs.to === from));
	const blocked = mode && RESTRICTED_ROADS.find((r) => r.modes.includes(mode) && (
		normalise(input.query).includes(normalise(r.road)) || start.place?.name === r.road || finish.place?.name === r.road ||
		onRoute.some(({ attrs }) => attrs.via?.some((v) => normalise(v) === normalise(r.road)))
	));
	const warning = blocked ? `No ${mode} on ${blocked.road} (${blocked.source}).` : "";
	if (!from || !graph.has(from) || !to || !graph.has(to)) {
		const missingStart = !from || !graph.has(from);
		const question = clarify(missingStart ? start : finish, missingStart ? "starting point" : "destination", graph, areas, places);
		return warning ? plain(`${warning} ${question.reply}`, true) : question;
	}
	if (from === to) return plain(`Both places match ${from}. Which other landmark do you mean?`);

	// On a restricted corridor offer only a listed, direct bus. Never suggest a workaround.
	const trip = bestTrip(graph, from, to, blocked ? "bus" : mode);
	if (blocked && trip?.legs.length !== 1) return plain(warning, true);
	if (!trip) return plain(`I don't have a ${mode ? mode + " " : ""}route from ${from} to ${to} yet. Which other stop could you use?`, true);

	const display = (name: string) => areas.find((a) => a.name === name)?.aliases.find((a) => a.endsWith(" Junction")) ?? name;
	const hasPublishedFare = trip.legs.some((leg) => !leg.isSample);
	const steps = trip.legs.map((leg) => step(leg, display(leg.to), hasPublishedFare));
	const notes = sources(trip.legs);
	const arrival = areas.find((a) => a.name === to);
	if (arrival && steps.length < MAX_STEPS && trip.legs.at(-1)?.mode !== "walk") {
		const name = landmarksNear(arrival, places, 1, from)[0];
		const place = places.find((p) => p.name === name);
		if (place && metres(arrival, place) <= 300) {
			const source = landmarkSource(place);
			if (source) {
				steps.push(`Get off near ${place.name}.`);
				notes.push(source);
			}
		}
	}
	const reply = [
		`${from} → ${to}`, warning,
		...steps.map((s, i) => `${i + 1}. ${s}`),
		...notes,
		`Total fare ${range(trip.min, trip.max)}${trip.legs.length > 1 ? " · " + trip.minutes + " min" : ""}.`,
		FEEDBACK_QUESTION,
	].filter(Boolean).join("\n");
	// Even when all fares are published, the trip times are samples.
	return { reply, usedSample: true };
}

/** Only a direct answer to a trip counts. Don't retain the rest of the conversation. */
export function routeFeedback(previous: string, answer: string) {
	if (!previous.endsWith("\n" + FEEDBACK_QUESTION) || !previous.includes("\nTotal fare ₦")) return null;
	const route = previous.split("\n")[0]!;
	if (!/^[\p{L} .,'’-]{1,80} → [\p{L} .,'’-]{1,80}$/u.test(route)) return null;
	const words = normalise(answer);
	if (/^(yes|yeah|yep|correct|na so|e correct)( o| please| thanks| thank you)?$/.test(words)) return { route, vote: "yes" };
	if (/^(no|nope|wrong|e no correct|no be so)( o| thanks| thank you)?$/.test(words)) return { route, vote: "no" };
	return null;
}
