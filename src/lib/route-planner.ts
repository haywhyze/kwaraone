import { YORUBA_FEEDBACK, YORUBA_TOTAL } from "@/lib/yoruba";
import { findArea, findPlaceMention, normalise, type Area } from "@/lib/areas";
import { landmarksNear, type Place } from "@/lib/places";
import { accessWalks, junctionIds, roadDate, roadIndex, roadVersion } from "@/lib/roads.generated";
import { range, SAMPLE_DATE } from "@/lib/fare-model";
import { FEEDBACK_QUESTION, formatDistance, mapId } from "@/lib/trip-map";
import { belloWay, bestTrip, isTerminal, MAX_STEPS, metres, RESTRICTED_ROADS, roadTrip, transitGraph, type FareRow, type Leg } from "@/lib/transit";
import { junctionLabel, readableJunctions } from "@/lib/junction-names";
import { walkMinutes } from "@/lib/pickup";

import { departure, hireType, isYorubaRoute, splitRoute, stopName, toMode, type FareInput } from "@/lib/route-request";
export type { FareInput } from "@/lib/route-request";

export type RouteReply = { reply: string; usedSample: boolean; missing?: boolean };
export { FEEDBACK_QUESTION };

const NIGHT = "Keke and okada are restricted from 9 pm to 6 am in Kwara (Kwara State, 15 Oct 2026).";
const junctions = new Set(Object.values(junctionIds));
const isJunction = (name: string) => junctions.has(name) || /\b(junction|roundabout|interchange)\b/i.test(name);
const plain = (reply: string, missing = false): RouteReply => ({ reply, usedSample: false, missing });

// The general matcher allows a partial name inside a sentence. For boarding,
// require the entire endpoint. A weak match can inform a question, never a ride.
function endpoint(text: string, areas: Area[], places: Place[]) {
	if (/^J\d+$/i.test(text)) return { name: stopName(text), area: null, place: null };
	const area = findArea(text, areas, places);
	const place = findPlaceMention(text, places);
	const match = area?.place ? place : area;
	const key = normalise(text).replaceAll(" ", "");
	const exact = match && [match.name, ...match.aliases].some((label) => normalise(label).replaceAll(" ", "") === key);
	const name = stopName(text) ?? (exact && place?.confidence !== "low" ? match.name : null);
	return { name, area, place };
}

function landmarkSource(place: Place, yo: boolean) {
	if (!place.source_url || !place.checked_on) return "";
	const host = new URL(place.source_url).hostname;
	return yo ? `Orísun: ${host}, ${place.checked_on}.` : `Source: ${host}, checked ${place.checked_on}.`;
}

function clarify(end: ReturnType<typeof endpoint>, start: boolean, graph: Map<string, Leg[]>, areas: Area[], places: Place[], yo: boolean) {
	const point = end.place ?? end.area;
	const side = start ? "starting point" : "destination";
	const reason = yo
		? end.name ? `Mi ò tíì ní ọ̀nà ${start ? "láti" : "sí"} ${end.name}.` : start ? "Mi ò tíì mọ ibi tí ẹ ti fẹ́ gbéra." : "Mi ò tíì mọ ibi tí ẹ ń lọ."
		: end.name ? `I don't have a route for ${end.name} yet.` : `I can't place your ${side} yet.`;
	const nearby = point && landmarksNear(point, places, places.length, end.place?.name).find(stopName);
	const landmark = nearby && places.find((p) => p.name === nearby);
	const nearest = point && areas.filter((a) => graph.has(a.name) && metres(point, a) <= 2000)
		.sort((a, b) => metres(point, a) - metres(point, b))[0];
	const hint = nearby ?? nearest?.name ?? (end.place?.nearest_area && stopName(end.place.nearest_area));
	if (!hint) return plain(reason + (yo ? " Ibùdó tàbí ikoríta wo ló sún mọ́ ọn jù?" : " Which landmark or junction is closest to it?"), true);
	const source = landmark ? landmarkSource(landmark, yo) : yo ? `Orísun: KwaraOne, ${SAMPLE_DATE}.` : `KwaraOne stops, written ${SAMPLE_DATE}.`;
	const question = yo ? `Ṣé ó sún mọ́ ${hint} tàbí ibùdó mìíràn?` : `Is it near ${hint} or another ${landmark ? "landmark" : "stop"}?`;
	return plain(`${reason} ${question}\n\n${source}`.trim(), true);
}

const vehicles = { cab: "tákísì", okada: "ọ̀kadà", keke: "kẹ̀kẹ́", ride: "ọkọ", walk: "ẹsẹ̀" };
function step(leg: Leg, destination: string, mixed: boolean, yo: boolean, previous?: Leg): string {
	if (leg.mode === "walk") return yo
		? `Ẹ fi ẹsẹ̀ rìn ${formatDistance(leg.metres)} lọ sí ${destination}.`
		: `Walk to ${destination} (${formatDistance(leg.metres)}).`;
	const charter = leg.basis.includes("charter");
	const price = range(leg.min, leg.max);
	const via = leg.via ? yo ? ` kọjá ${leg.via}` : ` via ${leg.via}` : "";
	if (yo) {
		const vehicle = vehicles[leg.mode] + (previous?.mode === leg.mode ? " mìíràn" : "");
		const action = charter ? `Ẹ yá ${vehicle} fúnra yín` : `Ẹ wọ ${vehicle}`;
		const basis = leg.mode === "ride" ? ", a kò sọ irú ọkọ" : "";
		const sample = mixed && leg.isSample ? "àpẹẹrẹ " : "";
		return `${action}${via} lọ sí ${destination} (${sample}${price.replace(" to ", " sí ")}${basis}).`;
	}
	const verb = leg.mode === "ride" ? "Get" : charter ? "Charter" : "Take";
	const article = previous?.mode === leg.mode ? "another" : leg.mode === "okada" ? "an" : "a";
	const basis = leg.mode === "ride" ? "vehicle unspecified" : leg.basis;
	const sample = mixed && leg.isSample ? "sample " : "";
	const details = [sample + price, basis === "shared seat" ? "" : basis];
	return `${verb} ${article} ${leg.mode} to ${destination}${via} (${details.filter(Boolean).join(", ")}).`;
}

function roads(yo: boolean) {
	return `${yo ? "Àwọn ọ̀nà" : "Roads"} © OpenStreetMap contributors, ${roadDate}.`;
}

function sources(legs: Leg[], yo: boolean, pickup = false): string[] {
	const published = legs.filter((leg) => !leg.isSample);
	const label = yo ? "Orísun: ìṣirò tí a tẹ̀ jáde" : "Published estimate";
	const lines = [...new Set(published.map((leg) => `${label}, ${leg.source}, ${leg.date}.`))];
	const samples = legs.filter((leg) => leg.isSample);
	const fares = samples.some((leg) => leg.mode !== "walk");
	const walks = pickup || samples.some((leg) => leg.mode === "walk");
	const dates = [...new Set([SAMPLE_DATE, ...samples.map((leg) => leg.date)])].sort().join(", ");
	if (yo) {
		const items = [fares && "owó ọkọ", walks && "ìrìn ẹsẹ̀", "àkókò"].filter(Boolean).join(", ");
		lines.push(`Orísun: KwaraOne (${items} jẹ́ àpẹẹrẹ), ${dates}.`);
	} else {
		const items = fares && walks ? "fares, walks and times" : fares ? "fares and times" : walks ? "walks and times" : "times";
		lines.push(`Source: sample ${items}, written ${dates}.`);
	}
	lines.push(roads(yo));
	if (pickup) lines.push(yo ? "A díwọ̀n ìrìn ẹsẹ̀ láti ojú ọ̀nà tó sún mọ́ yín." : "Walking distance starts on the nearest mapped path.");
	return lines;
}

function totalLine(total: string, minutes: number, yo: boolean) {
	return yo ? `${YORUBA_TOTAL} ${total.replace(" to ", " sí ")} · nǹkan bí ìṣẹ́jú ${minutes}.` : `Total fare ${total} · about ${minutes} min.`;
}

export function planRoute(input: FareInput, rows: FareRow[], areas: Area[], places: Place[], now = new Date()): RouteReply {
	const yo = input.yoruba || isYorubaRoute(input.query);
	const result = plan(input, rows, areas, places, now, yo);
	// Also cover clarifications, partial routes, restrictions and older
	// walking/through paths. Internal identifiers stay in the graph.
	return { ...result, reply: readableJunctions(result.reply, yo) };
}

function plan(input: FareInput, rows: FareRow[], areas: Area[], places: Place[], now: Date, yo: boolean): RouteReply {
	const { text, minutes: requestedTime } = departure(input.query, now);
	const { pickup } = input;
	const walk = pickup?.metres ?? 0;
	const approach = walkMinutes(walk);
	// Location trips leave now unless the rider specifies a time. Check
	// curfew at boarding, including the time needed to walk to the stop.
	const minutes = pickup ? (requestedTime ?? departure("now", now).minutes!) + approach : requestedTime;
	const limit = MAX_STEPS - Number(walk > 0);
	const ends = input.endpoints ?? splitRoute(text) ?? (input.from && input.to ? [input.from, input.to] : null);
	if (pickup && (!ends || stopName(ends[0]!) !== pickup.stop)) return plain(yo ? "Ibo lẹ ń lọ sí?" : "Where would you like to go?", true);
	if (!ends) return plain(yo ? "Ibo lẹ ti fẹ́ gbéra, ibo lẹ sì ń lọ sí?" : "Where are you travelling from and to?");
	const requested = toMode(input.query) ?? toMode(input.mode);
	const hire = hireType(input.query);
	const mode = requested === "bus" ? null : requested;
	const start = endpoint(ends[0]!, areas, places);
	const finish = endpoint(ends[1]!, areas, places);
	const { nearby } = input;
	const endpoints = [start.name, finish.name];
	const candidates = endpoints.filter((s): s is string => !!s);
	if (nearby) candidates.push(nearby.stop);
	const graph = transitGraph(rows, areas, places, candidates, mode === "walk", hire);
	let partial = "";
	if (nearby) {
		const { side, stop, replace } = nearby;
		const original = endpoints[side];
		// A previously missing endpoint may now have an actual mapped path.
		if (replace || !original || (!graph.has(original) && !isTerminal(original))) {
			endpoints[side] = stop;
			if (!replace) {
				const label = original ?? ends[side]!;
				const name = /^[\p{L}\p{M}0-9 .,'’-]{1,80}$/u.test(label) ? label : null;
				const unknown = name ?? (yo ? "ibẹ̀" : side === 0 ? "your starting point" : "your destination");
				const gap = side === 0 ? [unknown, stop] : [stop, unknown];
				partial = yo
					? `Owó àti àkókò yìí jẹ́ fún ìrìn àjò ${side === 0 ? "láti" : "dé"} ${stop} nìkan. Mi ò tíì ní ọ̀nà láti ${gap[0]} sí ${gap[1]}.`
					: `The fare and time cover the trip ${side === 0 ? "from" : "to"} ${stop} only. I don't have directions from ${gap[0]} to ${gap[1]}.`;
			}
		}
	}
	const [from, to] = endpoints;
	const onRoute = rows.filter(({ attrs }) => (attrs.from === from && attrs.to === to) || (attrs.from === to && attrs.to === from));
	const blocked = mode && mode !== "walk" && RESTRICTED_ROADS.find((r) => r.modes.includes(mode) && (
		belloWay(input.query) || start.place?.name === r.road || finish.place?.name === r.road ||
		onRoute.some(({ attrs }) => attrs.via?.some(belloWay))
	));
	const warning = blocked && mode ? yo ? `A kò gba ${vehicles[mode]} láàyè ní ${blocked.road} (${blocked.source}).`
		: `No ${mode} on ${blocked.road} (${blocked.source}).` : "";
	if (!from || (!graph.has(from) && !isTerminal(from)) || !to || (!graph.has(to) && !isTerminal(to))) {
		const missingStart = !from || (!graph.has(from) && !isTerminal(from));
		const question = clarify(missingStart ? start : finish, missingStart, graph, areas, places, yo);
		return warning ? plain(`${warning} ${question.reply}`, true) : question;
	}
	if (requested === "bus") return plain(yo ? "Mi ò rí bọ́ọ̀sì fún ìrìn àjò yìí. Ṣé ẹ fẹ́ wọ tákísì tàbí kẹ̀kẹ́?" : "I don’t have a confirmed bus service for this trip. Would you like a shared cab or keke?", true);
	const origin = pickup && walk ? yo ? "Ibi tí ẹ wà" : "Current location" : junctionLabel(from, yo);
	const heading = `${origin} → ${junctionLabel(to, yo)}`;
	const firstStep = yo ? `Ẹ fi ẹsẹ̀ rìn nǹkan bí ${formatDistance(walk)} lọ sí ${from}.` : `Walk about ${formatDistance(walk)} to ${from}.`;
	if (from === to && pickup) {
		if (!walk) return plain([yo ? `Ẹ ti sún mọ́ ${from}.` : `You're already near ${from}.`, partial, roads(yo)].filter(Boolean).join("\n"));
		return { usedSample: true, reply: [
			heading, partial, "1. " + firstStep, totalLine("₦0", approach, yo), "/map?walk",
			...sources([], yo, true), yo ? YORUBA_FEEDBACK : FEEDBACK_QUESTION,
		].filter(Boolean).join("\n") };
	}
	if (from === to) return plain(yo ? `Ibì kan náà ni ${from}. Ibùdó mìíràn wo lẹ ní lọ́kàn?` : `Both places match ${from}. Which other landmark do you mean?`);

	// Preserve listed fares, explicit corridors and their restrictions.
	// At road junctions, prefer a single legal path to a detour through
	// the nearest walking anchors. Elsewhere retain the known itinerary.
	const junctionTrip = (isJunction(from) && isJunction(to)) || /^J\d+$/.test(from) || /^J\d+$/.test(to);
	const listed = bestTrip(graph, from, to, blocked ? "cab" : mode, minutes, limit);
	const shortWalk = !mode && !hire && listed?.rides === 0 && listed.metres <= 1500;
	const canInfer = !blocked && isTerminal(from) && isTerminal(to) && (!listed ||
		(junctionTrip && !shortWalk && (listed.legs.length > 1 || !listed.rides)) ||
		(mode === "walk" && listed.legs.length > 1));
	const infer = (at: number | null) => canInfer ? roadTrip(from, to, mode, hire, at, onRoute) : null;
	const inferred = infer(minutes);
	const requestedTrip = inferred ?? listed;
	const night = yo ? "Ní Kwara, a kò gba kẹ̀kẹ́ àti ọ̀kadà láàyè láti 9 alẹ́ sí 6 òwúrọ̀ (Kwara State, 15 Oct 2026)." : NIGHT;
	if (minutes !== null && !requestedTrip && (bestTrip(graph, from, to, mode, null, limit) || infer(null))) {
		return plain(night + (yo ? " Mi ò rí ọkọ fún àsìkò yẹn. Ṣé ẹ lè yí àkókò padà?" : " I have no suitable route at that time. Could you travel earlier or later?"), true);
	}
	// A cab is a separate itinerary. Never reprice a charter-only keke.
	const offerCab = !requestedTrip && mode === "keke" && hire !== "charter" && !blocked &&
		!/(?:\bonly\b|\b(?:no|without) (?:a )?(?:cab|taxi)s?\b)/i.test(input.query);
	const listedCab = offerCab ? bestTrip(graph, from, to, "cab", minutes, limit) : null;
	const cab = offerCab
		? listedCab ?? roadTrip(from, to, "cab", "shared", minutes, onRoute)
		: null;
	const alternative = cab?.rides && cab.legs.every(l => l.mode === "walk" || (l.mode === "cab" && l.basis === "shared seat")) ? cab : null;
	const trip = requestedTrip ?? alternative;
	const accessStops = inferred || (alternative && !listedCab) ? [] : [from, to];
	for (const stop of accessStops) {
		const hub = accessWalks[stop];
		if (!hub) continue;
		const path = stop === from ? [stop, hub] : [hub, stop];
		const distance = roadIndex[[...path, "walk"].join("|")]![1];
		const agreed = nearby?.stop === hub && endpoints[nearby.side] === stop;
		if (distance > 1500 && ((!agreed && mode !== "walk") || distance > 5000)) {
			const question = yo
				? `Ibùdó tó sún mọ́ ${stop} jù ni ${hub}, ìrìn ẹsẹ̀ ${formatDistance(distance)}. Ṣé ẹ lè lo ibùdó yẹn?`
				: `The nearest mapped boarding point to ${stop} is ${hub}, ${formatDistance(distance)} on foot. Could you use that stop?`;
			return plain(`${question}\n\n${roads(yo)}`, true);
		}
	}
	if (blocked && trip?.legs.length !== 1) return plain(warning, true);
	if (!trip) return plain(yo ? `Mi ò rí ọ̀nà láti ${from} lọ sí ${to}. Ibùdó mìíràn wo lẹ lè lò?`
		: `I don't have ${mode === "okada" ? "an" : "a"} ${mode ? mode + " " : ""}route from ${from} to ${to} yet. Which other stop could you use?`, true);

	const display = (name: string) => areas.find((a) => a.name === name)?.aliases.find((a) => a.endsWith(" Junction")) ?? name;
	const hasPublishedFare = trip.legs.some((leg) => !leg.isSample);
	// Give the longest corridor the next available numbered step. If the
	// walk or changes use all four, keep every remaining stop in travel order.
	const groups = trip.legs.map(leg => leg.parts?.map(part => ({ ...leg, ...part })) ?? [leg]);
	while (groups.length < limit) {
		const largest = Math.max(...groups.map(g => g.length));
		if (largest === 1) break;
		const i = groups.findIndex(g => g.length === largest);
		const rest = groups[i]!.splice(Math.ceil(largest / 2));
		groups.splice(i + 1, 0, rest);
	}
	const last = groups.at(-1)!.at(-1)!;
	let steps = groups.map((group, i) => {
		const destination = group.map(leg => display(leg.to)).join(yo ? ", ẹ sì pààrọ̀ ọkọ lọ sí " : ", then change for ");
		const min = group.reduce((sum, leg) => sum + leg.min, 0);
		const max = group.reduce((sum, leg) => sum + leg.max, 0);
		return step({ ...group.at(-1)!, min, max }, destination, hasPublishedFare, yo, groups[i - 1]?.at(-1));
	});
	if (trip.rides > 0 && last.mode === "walk" && input.confirmStop === last.from) {
		steps = [yo ? `Ẹ sọ̀ kalẹ̀ ní ${last.from}, kí ẹ sì fi ẹsẹ̀ rìn ${formatDistance(last.metres)} lọ sí ${to}.`
			: `Get off at ${last.from} and walk ${formatDistance(last.metres)} to ${to}.`];
	} else if (last.via && input.confirmStop === last.via) {
		steps = [yo ? `Ẹ bá ${vehicles[last.mode]} náà kọjá ${last.via} lọ sí ${to}.`
			: `Stay in the same ${last.mode} past ${last.via} to ${to}.`];
	}
	if (walk && !input.confirmStop) steps.unshift(firstStep);
	const notes = sources(trip.legs, yo, !!walk);
	// Keep directions and conditional walks above the total. General notes
	// go between the map and feedback so the chat can fold them together.
	let fallback = "";
	if (last.via) {
		const walk = roadIndex[[last.via, to, "walk"].join("|")]!;
		const distance = formatDistance(walk[1]);
		fallback = yo
			? `Ẹ béèrè bóyá awakọ̀ yóò kọjá ${last.via} àti bóyá owó àfikún wà. Bí ọkọ bá parí ìrìn rẹ̀ ní ${last.via}, ẹ fi ẹsẹ̀ rìn ${distance}.`
			: `Ask if the driver goes past ${last.via} and confirm any extra fare before boarding. If the ride ends at ${last.via}, walk ${distance}.`;
	} else if (trip.legs.some(l => l.isSample && l.mode !== "walk")) {
		notes.push(yo ? "Ẹ béèrè owó ọkọ kí ẹ tó wọ̀ ọ́." : "Confirm fares locally.");
	}
	if (trip.legs.some(l => l.mode === "keke" || l.mode === "okada" || l.mode === "ride")) {
		notes.push((minutes === null ? yo ? "Fún ọ̀sán. " : "Daytime plan. " : "") + night);
	} else if (minutes !== null && trip.rides) notes.push(yo ? "Ẹ rí i dájú pé tákísì wà kí ẹ tó gbéra." : "Check cab availability before leaving.");
	const arrival = areas.find((a) => a.name === to);
	if (arrival && !last.via && !["Olunlade", "Geri Alimi", "Ilorin International Airport", "Kwara State Polytechnic"].includes(arrival.name) && steps.length < MAX_STEPS && last.mode !== "walk") {
		const name = landmarksNear(arrival, places, 1, from)[0];
		const place = places.find((p) => p.name === name);
		if (place && metres(arrival, place) <= 300) {
			const source = landmarkSource(place, yo);
			if (source) {
				steps.push(yo ? `Ẹ sọ̀ kalẹ̀ lẹ́gbẹ̀ẹ́ ${place.name}.` : `Get off near ${place.name}.`);
				notes.push(source);
			}
		}
	}
	const total = trip.rides === 0 ? "₦0" : range(trip.min, trip.max);
	const reply = [
		heading, partial, warning,
		alternative && (yo ? "Mi ò rí ọ̀nà kẹ̀kẹ́ fún ìrìn àjò yìí. Ẹ lè pín tákísì pẹ̀lú àwọn ẹlòmíràn." :
			"I don't have a keke route for this trip. Here’s a shared cab option."),
		...steps.map((s, i) => `${i + 1}. ${s}`),
		fallback,
		totalLine(total, trip.minutes + approach, yo),
		"/map?trip=" + (typeof last.id === "string" ? last.id : roadVersion + "-" + trip.legs.map(mapId).join(".")),
		...notes,
		yo ? YORUBA_FEEDBACK : FEEDBACK_QUESTION,
	].filter(Boolean).join("\n");
	// Even when all fares are published, the trip times are samples.
	return { reply, usedSample: true };
}

/** Only a direct answer to a trip counts. Don't retain the rest of the conversation. */
export function routeFeedback(previous: string, answer: string) {
	if (![FEEDBACK_QUESTION, YORUBA_FEEDBACK].some(q => previous.endsWith("\n" + q)) || !(previous.includes("\nTotal fare ₦") || previous.includes(`\n${YORUBA_TOTAL} ₦`))) return null;
	const route = previous.split("\n")[0]!;
	if (!/^[\p{L}\p{M}0-9 .,'’-]{1,100} → [\p{L}\p{M}0-9 .,'’-]{1,100}$/u.test(route)) return null;
	const words = normalise(answer);
	if (/^(yes|bee ni|beeni|yeah|yep|correct|na so|e correct)( o| please| thanks| thank you)?$/.test(words)) return { route, vote: "yes" };
	if (/^(no|rara|nope|wrong|e no correct|no be so)( o| thanks| thank you)?$/.test(words)) return { route, vote: "no" };
	return null;
}
