import { YORUBA_FEEDBACK } from "@/lib/yoruba";
import { findArea, findPlaceMention, normalise, type Area } from "@/lib/areas";
import { landmarksNear, type Place } from "@/lib/places";
import { accessWalks, junctionIds, roadDate, roadIndex, roadVersion, stopAliases } from "@/lib/roads.generated";
import { range, sampleTotalRange, SAMPLE_DATE, type Hire } from "@/lib/fare-model";
import { formatDistance, mapId } from "@/lib/trip-map";
import { belloWay, bestTrip, MAX_STEPS, metres, RESTRICTED_ROADS, transitGraph, type FareRow, type Leg, type Preference } from "@/lib/transit";

export type FareInput = { query: string; from?: string; to?: string; mode?: string };
export type RouteReply = { reply: string; usedSample: boolean; missing?: boolean };
export const FEEDBACK_QUESTION = "Did I get this right?";

export function toMode(text: string | undefined): Preference | "bus" {
	const t = normalise(text ?? "").replace(/\bbus (stop|terminal)\b/g, "");
	if (/\b(keke|napep|maruwa|tricycle|marwa)\b/.test(t)) return "keke";
	if (/\b(okada|achaba|bike|motorbike|motorcycle|inaga)\b/.test(t)) return "okada";
	if (/\b(cab|taxi|taxicab)\b/.test(t)) return "cab";
	if (/\b(bus|danfo|korope|coaster)\b/.test(t)) return "bus";
	if (/\b(walk|walking|on foot|trek)\b/.test(t)) return "walk";
	return null;
}

function hireType(text: string): Hire {
	const words = normalise(text);
	if (/\b(cha[rt]ter(?:ed|ing)?|private|whole (?:car|vehicle)|hire|a drop)\b/.test(words)) return "charter";
	if (/\b(shared?|per seat|per person)\b/.test(words)) return "shared";
	return null;
}

/** Split before matching names. In "how I go reach Y from X", X is the origin. */
export function splitRoute(text: string): [string, string] | null {
	const t = text.trim().replace(/[?.!]+$/, "").replace(/^(?:abeg|please)\b[ ,]*/i, "")
		.replace(/\s+(?:(?:na )?how much|please|abeg|on foot|(?:(?:by|in|with|on) )?(?:a )?(?:(?:shared|private|cha[rt]ter(?:ed)?) )?(?:keke|okada|bike|cab|taxi|bus)(?: fare)?|(?:by )?cha[rt]ter(?:ed)?)$/i, "")
		.replace(/^(?:(?:how much(?: is)?|wetin be|the|transport|fare|price|cost|of|by|keke(?: napep)?|okada|bus|cab|taxi|bike|shared|private|cha[rt]ter(?:ed|ing)?|hire|a(?= (?:cab|bike|keke|taxi|shared|private|cha[rt]ter))|route|directions|walk|walking|trek)\s+)+/i, "");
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
const stopIndex = new Map<string, string>();
for (const [name, aliases] of Object.entries(stopAliases)) {
	for (const label of [name, ...aliases]) stopIndex.set(compact(label), name);
}

function stopName(label: string) {
	const key = compact(label);
	const code = key.toUpperCase();
	return stopIndex.get(key) ?? (Object.hasOwn(junctionIds, code) ? junctionIds[code] : null);
}

const NIGHT = "Keke and okada are restricted from 9 pm to 6 am in Kwara (Kwara State, 15 Oct 2026).";
function departure(query: string, now: Date) {
	let minutes: number | null = null;
	const time = /\b(?:(?:at|by|around|for|leaving)\s+)?(?:(\d{1,2})(?::([0-5]\d))?\s*([ap])\.?m\.?|([01]?\d|2[0-3]):([0-5]\d)|(?:right )?now|tonight|this night|at night|midnight|noon)\b/i;
	const text = query.replace(time, (match, hour, min, ap, hh, mm) => {
		if (ap) {
			if (+hour > 12 || +hour < 1) return match;
			minutes = ((+hour % 12) + (ap.toLowerCase() === "p" ? 12 : 0)) * 60 + Number(min ?? 0);
		} else if (hh) minutes = +hh * 60 + +mm;
		else if (/now/i.test(match)) minutes = ((now.getUTCHours() + 1) % 24) * 60 + now.getUTCMinutes();
		else minutes = /noon/i.test(match) ? 720 : 0; // vague night requests exclude keke and okada
		return " ";
	}).replace(/\s+/g, " ").trim().replace(/^,\s*|,\s*$/g, "");
	return { text, minutes };
}

// Resolve a short answer to our own clarification with the original wording.
// Preserve both the requested mode and the time when replacing the missing end.
export function clarifiedTrip(query: string, prompt: string, answer: string): FareInput | null {
	const side = /^I can't place your (starting point|destination) yet\./.exec(prompt)?.[1];
	if (!side || !stopName(answer)) return null;
	const ends = splitRoute(departure(query, new Date()).text);
	if (!ends) return null;
	const missing = ends[side === "starting point" ? 0 : 1];
	const at = query.indexOf(missing);
	if (at < 0 || query.lastIndexOf(missing) !== at) return null;
	return { query: query.slice(0, at) + answer.trim() + query.slice(at + missing.length) };
}

const plain = (reply: string, missing = false): RouteReply => ({ reply, usedSample: false, missing });

// The general matcher allows a partial name inside a sentence. For boarding,
// require the entire endpoint. A weak match can inform a question, never a ride.
function endpoint(text: string, areas: Area[], places: Place[]) {
	const area = findArea(text, areas, places);
	const place = findPlaceMention(text, places);
	const match = area?.place ? place : area;
	const key = compact(text);
	const exact = match && [match.name, ...match.aliases].some((label) => compact(label) === key);
	const name = stopName(text) ?? (exact && place?.confidence !== "low" ? match.name : null);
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
	const length = formatDistance(leg.metres);
	if (leg.mode === "walk") return `Walk to ${destination} (${length}, about ${leg.minutes} min).`;
	const action = leg.mode === "ride" ? "Get a ride" : leg.mode === "okada" ? "Take an okada"
		: leg.basis.includes("charter") ? `Charter a ${leg.mode}` : `Take a ${leg.mode}`;
	const basis = leg.mode === "ride" ? "vehicle unspecified" : leg.basis;
	const sample = mixed && leg.isSample ? "sample " : "";
	const details = [sample + range(leg.min, leg.max), basis === "shared seat" ? "" : basis, length, `about ${leg.minutes} min`];
	return `${action} to ${destination} (${details.filter(Boolean).join(", ")}).`;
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
	lines.push(`Roads © OpenStreetMap contributors, ${roadDate}.`);
	return lines;
}

export function planRoute(input: FareInput, rows: FareRow[], areas: Area[], places: Place[], now = new Date()): RouteReply {
	const { text, minutes } = departure(input.query, now);
	const ends = splitRoute(text) ?? (input.from && input.to ? [input.from, input.to] : null);
	if (!ends) return plain("Where are you travelling from and to?");
	const requested = toMode(input.query) ?? toMode(input.mode);
	const hire = hireType(input.query);
	const mode = requested === "bus" ? null : requested;
	const start = endpoint(ends[0]!, areas, places);
	const finish = endpoint(ends[1]!, areas, places);
	const from = start.name;
	const to = finish.name;
	const endpoints = [from, to].filter((s): s is string => !!s);
	const graph = transitGraph(rows, areas, places, endpoints, mode === "walk", hire);
	const onRoute = rows.filter(({ attrs }) => (attrs.from === from && attrs.to === to) || (attrs.from === to && attrs.to === from));
	const blocked = mode && mode !== "walk" && RESTRICTED_ROADS.find((r) => r.modes.includes(mode) && (
		belloWay(input.query) || start.place?.name === r.road || finish.place?.name === r.road ||
		onRoute.some(({ attrs }) => attrs.via?.some(belloWay))
	));
	const warning = blocked ? `No ${mode} on ${blocked.road} (${blocked.source}).` : "";
	if (!from || !graph.has(from) || !to || !graph.has(to)) {
		const missingStart = !from || !graph.has(from);
		const question = clarify(missingStart ? start : finish, missingStart ? "starting point" : "destination", graph, areas, places);
		return warning ? plain(`${warning} ${question.reply}`, true) : question;
	}
	if (requested === "bus") return plain("I don’t have a confirmed bus service for this trip. Would you like a shared cab or keke?", true);
	if (from === to) return plain(`Both places match ${from}. Which other landmark do you mean?`);

	for (const stop of endpoints) {
		const hub = accessWalks[stop];
		if (!hub) continue;
		const distance = roadIndex[[stop, hub, "walk"].join("|")]![1];
		if (distance > 1500 && (mode !== "walk" || distance > 5000)) {
			return plain(`The nearest mapped boarding point to ${stop} is ${hub}, ${formatDistance(distance)} on foot. Could you use that stop?\nRoads © OpenStreetMap contributors, ${roadDate}.`, true);
		}
	}
	// On a restricted corridor offer only a listed, direct cab.
	const trip = bestTrip(graph, from, to, blocked ? "cab" : mode, minutes);
	const restrictedAtDeparture = minutes !== null && !trip && bestTrip(graph, from, to, mode);
	if (restrictedAtDeparture) return plain(NIGHT + " I have no suitable route at that time. Could you travel earlier or later?", true);
	if (blocked && trip?.legs.length !== 1) return plain(warning, true);
	if (!trip) return plain(`I don't have a ${mode ? mode + " " : ""}route from ${from} to ${to} yet. Which other stop could you use?`, true);

	const display = (name: string) => areas.find((a) => a.name === name)?.aliases.find((a) => a.endsWith(" Junction")) ?? name;
	const hasPublishedFare = trip.legs.some((leg) => !leg.isSample);
	const steps = trip.legs.map((leg) => step(leg, display(leg.to), hasPublishedFare));
	const notes = sources(trip.legs);
	if (trip.legs.some(l => l.isSample && l.mode !== "walk")) {
		notes.push("Confirm fares locally.");
	}
	if (trip.legs.some(l => l.mode === "keke" || l.mode === "okada" || l.mode === "ride")) {
		notes.push((minutes === null ? "Daytime plan. " : "") + NIGHT);
	} else if (minutes !== null && trip.rides) notes.push("Check cab availability before leaving.");
	const arrival = areas.find((a) => a.name === to);
	if (arrival && !["Olunlade", "Geri Alimi", "Ilorin International Airport", "Kwara State Polytechnic"].includes(arrival.name) && steps.length < MAX_STEPS && trip.legs.at(-1)?.mode !== "walk") {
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
	const total = hasPublishedFare ? range(trip.min, trip.max) : sampleTotalRange(trip.min, trip.max);
	const reply = [
		`${from} → ${to}`, warning,
		...steps.map((s, i) => `${i + 1}. ${s}`),
		`/map?trip=${roadVersion}-${trip.legs.map(mapId).join(".")}`,
		...notes,
		`Total fare ${total} · ${formatDistance(trip.metres)} · ${trip.minutes} min.`,
		FEEDBACK_QUESTION,
	].filter(Boolean).join("\n");
	// Even when all fares are published, the trip times are samples.
	return { reply, usedSample: true };
}

/** Only a direct answer to a trip counts. Don't retain the rest of the conversation. */
export function routeFeedback(previous: string, answer: string) {
	if (![FEEDBACK_QUESTION, YORUBA_FEEDBACK].some(q => previous.endsWith("\n" + q)) || !previous.includes("\nTotal fare ₦")) return null;
	const route = previous.split("\n")[0]!;
	if (!/^[\p{L}0-9 .,'’-]{1,80} → [\p{L}0-9 .,'’-]{1,80}$/u.test(route)) return null;
	const words = normalise(answer);
	if (/^(yes|bee ni|beeni|yeah|yep|correct|na so|e correct)( o| please| thanks| thank you)?$/.test(words)) return { route, vote: "yes" };
	if (/^(no|rara|nope|wrong|e no correct|no be so)( o| thanks| thank you)?$/.test(words)) return { route, vote: "no" };
	return null;
}
