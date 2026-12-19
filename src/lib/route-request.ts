import { normalise } from "@/lib/areas";
import { accessWalks, junctionIds, stopAliases } from "@/lib/roads.generated";
import type { Hire } from "@/lib/fare-model";
import type { Preference } from "@/lib/transit";
import { YORUBA_FEEDBACK } from "@/lib/yoruba";
import { junctionLabel } from "@/lib/junction-names";
import type { Pickup } from "@/lib/pickup";

export type FareInput = {
	query: string; from?: string; to?: string; mode?: string; yoruba?: boolean;
	nearby?: { side: 0 | 1; stop: string; replace: boolean };
	confirmStop?: string;
	pickup?: Pickup;
	endpoints?: [string, string];
};

export function toMode(text: string | undefined): Preference | "bus" {
	const t = normalise(text ?? "").replace(/\bbus (stop|terminal)\b/g, "");
	if (/\b(keke|napep|maruwa|tricycle|marwa)\b/.test(t)) return "keke";
	if (/\b(okada|achaba|bike|motorbike|motorcycle|inaga)\b/.test(t)) return "okada";
	if (/\b(cab|taxi|taxicab|takisi)\b/.test(t)) return "cab";
	if (/\b(bus|danfo|korope|coaster)\b/.test(t)) return "bus";
	if (/\b(walk|walking|on foot|trek)\b/.test(t)) return "walk";
	return null;
}

export function hireType(text: string): Hire {
	const words = normalise(text);
	if (/\b(shared?|per seat|per person)\b/.test(words) ||
		/\b(?:no|not|without|don t|do not|never|avoid)(?: (?:want|wan|need|to|a|the|any))* (?:cha[rt]ter\w*|private|hire|whole|drop)\b/.test(words)) return "shared";
	if (/\b(cha[rt]ter(?:ed|ing)?|private (?:cab|taxi|ride|keke|car|vehicle)|whole (?:car|vehicle|keke|cab|taxi)|hire (?:a |the )?(?:cab|keke|taxi|car|vehicle)|a drop|ya (?:keke|takisi))\b/.test(words)) return "charter";
	return null;
}

// Only shortcut unambiguous travel wording. Other jobs may also mention
// "láti ... sí ..." (from ... to ...), for example a money transfer.
function yorubaEnds(text: string): [string, string] | null {
	const words = normalise(text);
	const m = /^(.*?)\blati (.+?) (?:lo )?si (.+)$/.exec(words);
	if (!m || (m[1] && !/\b(oko|keke|okada|takisi|ona|de|rin|lo)\b/.test(m[1]))) return null;
	return [m[2]!, m[3]!.replace(/ (?:nisin(?:sinyi)?|nisinyi|bayii?|lowolowo)$/, "")];
}

export const isYorubaRoute = (text: string) => !!yorubaEnds(text);

/** Split before matching names. In "how I go reach Y from X", X is the origin. */
export function splitRoute(text: string): [string, string] | null {
	const yo = yorubaEnds(text);
	if (yo) return yo;
	const t = text.trim().replace(/[?.!]+$/, "").replace(/^(?:abeg|please)\b[ ,]*/i, "")
		.replace(/\s+(?:(?:na )?how much|please|abeg|on foot|(?:(?:by|in|with|on) )?(?:a )?(?:(?:shared|private|cha[rt]ter(?:ed)?) )?(?:keke|okada|bike|cab|taxi|bus)(?: fare)?|(?:by )?cha[rt]ter(?:ed)?)$/i, "")
		.replace(/^(?:(?:how much(?: is)?|wetin be|the|transport|fare|price|cost|of|by|keke(?: napep)?|okada|bus|cab|taxi|bike|shared|private|cha[rt]ter(?:ed|ing)?|hire|a(?= (?:cab|bike|keke|taxi|shared|private|cha[rt]ter))|route|directions|walk|walking|trek)\s+)+/i, "");
	const [before, after] = t.split(/\bfrom\s+/i);
	if (before && after && !/\b(to|go|reach)\b/i.test(after)) {
		const destination = before.replace(/^.*\b(?:to|reach|go)\s+/i, "").trim();
		if (destination) return [after.trim(), destination];
	}
	const journey = (after ?? t)
		.replace(/^(?:between|i dey|i am at|i'm at)\s+/i, "")
		.replace(/,?\s+(?:how (?:do|can) i (?:get|go)(?: there)? to|how i (?:fit )?go reach|i (?:wan|want to) go(?: to)?)\s+/i, " to ");
	// "and" can be part of a place name. Prefer an explicit travel separator.
	const forward = journey.match(/^(.+?)(?:\s+(?:to|go(?: reach)?|reach|till|-)\s+|\s*(?:→|->)\s*)(.+)$/i)
		?? journey.match(/^(.+?)\s+and\s+(.+)$/i);
	return forward ? [forward[1]!.trim(), forward[2]!.trim()] : null;
}

const compact = (s: string) => normalise(s).replaceAll(" ", "");
const stopIndex = new Map<string, string>();
for (const [name, aliases] of Object.entries(stopAliases)) {
	for (const label of [name, ...aliases]) {
		const key = compact(label);
		// A new landmark alias must not displace an existing boarding point.
		if (!stopIndex.has(key) || label === name) stopIndex.set(key, name);
	}
}

export function stopName(label: string) {
	const key = compact(label);
	const code = key.toUpperCase();
	return stopIndex.get(key) ?? (Object.hasOwn(junctionIds, code) ? junctionIds[code] : null);
}

// Edit distance with adjacent swaps, stopping early once it passes `max`.
function distance(a: string, b: string, max: number) {
	if (Math.abs(a.length - b.length) > max) return max + 1;
	let prev2: number[] = [];
	let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
	for (let i = 1; i <= a.length; i++) {
		const row = [i];
		let best = i;
		for (let j = 1; j <= b.length; j++) {
			const cost = a[i - 1] === b[j - 1] ? 0 : 1;
			let d = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + cost);
			if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, prev2[j - 2]! + 1);
			row.push(d);
			best = Math.min(best, d);
		}
		if (best > max) return max + 1;
		prev2 = prev;
		prev = row;
	}
	return prev[b.length]!;
}

/** The stop for a name, or the one closest to a misheard name ("Ojoba" → Oja Oba).
 * Takes the single best match; a tie between two different stops matches nothing. */
export function closestStop(label: string): string | null {
	const exact = stopName(label);
	if (exact) return exact;
	const key = compact(label);
	if (key.length < 4 || !/^[a-z]+$/.test(key)) return null;
	const max = key.length <= 6 ? 1 : key.length <= 10 ? 2 : 3;
	let best = max + 1;
	let found: string | null = null;
	for (const [alias, name] of stopIndex) {
		if (alias.length < 4) continue;
		const d = distance(key, alias, max);
		if (d < best) { best = d; found = name; } else if (d === best && found !== name) found = null;
	}
	return best <= max ? found : null;
}

/** The most recent earlier trip in this chat whose two ends are known stops. */
function carriedTrip(history: Turn[]): { query: string; ends: [string, string]; pickup?: Pickup } | null {
	for (let i = history.length - 3; i >= Math.max(0, history.length - 9); i--) {
		const turn = history[i]!;
		if (turn.role !== "user") continue;
		const query = tripQuery(turn);
		const split = splitRoute(departure(query, new Date()).text);
		const ends = split && ([turn.pickup?.stop ?? closestStop(split[0]), closestStop(split[1])] as const);
		if (ends && ends[0] && ends[1]) return { query, ends: [ends[0], ends[1]], pickup: turn.pickup };
	}
	return null;
}

const MODE_WORD = /\b(keke(?: napep)?|napep|maruwa|marwa|tricycle|okada|achaba|bike|motorbike|cab|taxi|takisi|bus|danfo|korope|coaster)\b/gi;

export function departure(query: string, now: Date) {
	const nowInLagos = ((now.getUTCHours() + 1) % 24) * 60 + now.getUTCMinutes();
	const nowInYoruba = isYorubaRoute(query) && /\b(?:nisin(?:sinyi)?|nisinyi|bayii?|lowolowo)$/.test(normalise(query));
	let minutes: number | null = nowInYoruba ? nowInLagos : null;
	const time = /\b(?:(?:at|by|around|for|leaving)\s+)?(?:(\d{1,2})(?::([0-5]\d))?\s*([ap])\.?m\.?|([01]?\d|2[0-3]):([0-5]\d)|(?:right )?now|tonight|this night|at night|midnight|noon)\b/i;
	const text = query.replace(time, (match, hour, min, ap, hh, mm) => {
		if (ap) {
			if (+hour > 12 || +hour < 1) return match;
			minutes = ((+hour % 12) + (ap.toLowerCase() === "p" ? 12 : 0)) * 60 + Number(min ?? 0);
		} else if (hh) minutes = +hh * 60 + +mm;
		else if (/now/i.test(match)) minutes = nowInLagos;
		else minutes = /noon/i.test(match) ? 720 : 0; // vague night requests exclude keke and okada
		return " ";
	}).replace(/\s+/g, " ").trim().replace(/^,\s*|,\s*$/g, "");
	return { text, minutes };
}

export type Turn = { role: "assistant" | "user"; content: string; pickup?: Pickup };

// The model selects the fares tool and extracts the two names. Use the
// resident's original words for prices, restrictions and departure time.
// A model-proposed substitute must never turn an unknown place into a ride.
export function modelTrip(fields: { from?: string; to?: string; mode?: string; language?: string }, history: Turn[]): FareInput | null {
	const last = history.at(-1);
	if (last?.role !== "user") return null;
	const prior = !last.pickup && history.length >= 3 && routeRequest(history);
	if (prior && (prior.nearby || prior.confirmStop)) return prior;
	const yoruba = fields.language === "yo" || isYorubaRoute(last.content);
	const words = ` ${normalise(last.content)} `;
	const tokens = normalise(last.content).split(" ").filter(Boolean);
	// A stop named in this message, letter for letter or misheard ("Ojoba" → Oja Oba).
	const named = (stop: string | null) => !!stop && (
		[stop, ...(stopAliases[stop] ?? [])].some(s => !!normalise(s) && words.includes(` ${normalise(s)} `)) ||
		tokens.some((_, i) => [1, 2, 3].some(n => i + n <= tokens.length && closestStop(tokens.slice(i, i + n).join(" ")) === stop)));
	const supplied = (label: string) => words.includes(` ${normalise(label)} `) || named(closestStop(label));
	const from = last.pickup?.stop ?? fields.from;
	const to = fields.to;
	if (from && to && supplied(to) && (last.pickup || supplied(from))) {
		const ends: [string, string] = [last.pickup ? from : closestStop(from) ?? from, closestStop(to) ?? to];
		return { query: last.content, endpoints: ends, mode: fields.mode, pickup: last.pickup, yoruba };
	}
	// A short follow-up ("the roundabout", "Ojoba", "keke") refines the trip already asked
	// for in this chat. Keep its start, destination and keke or bus; change only what this
	// message names, and answer instead of asking again for anything already given.
	const carried = !last.pickup && tokens.length <= 6 && carriedTrip(history);
	if (!carried) return null;
	// A new place this message names that no stop matches is a new question, not a refinement.
	const unknown = (label?: string) => !!label && !closestStop(label) && words.includes(` ${normalise(label)} `);
	if (unknown(fields.from) || unknown(fields.to)) return null;
	const ends: [string, string] = [...carried.ends];
	const fromStop = fields.from ? closestStop(fields.from) : null;
	const toStop = fields.to ? closestStop(fields.to) : null;
	if (toStop && toStop !== ends[0] && named(toStop)) ends[1] = toStop;
	if (fromStop && fromStop !== ends[1] && named(fromStop)) ends[0] = fromStop;
	const newMode = toMode(last.content);
	const query = newMode ? `${carried.query.replace(MODE_WORD, " ").replace(/\s+/g, " ").trim()} by ${newMode}` : carried.query;
	return { query, endpoints: ends, mode: newMode ?? fields.mode, pickup: carried.pickup, yoruba: yoruba || isYorubaRoute(carried.query) };
}

// A location attachment explicitly selects directions. Rebuild a normal
// two-ended query for the planner and any subsequent landmark clarification.
function tripQuery(turn: Turn) {
	if (!turn.pickup) return turn.content;
	const words = normalise(turn.content);
	const yo = /^(?:mo fe lo si|lo si|si) /.test(words);
	const destination = yo
		? words.replace(/^(?:mo fe lo si|lo si|si) /, "").replace(/ (?:nisin|nisinyi|bayii?)$/, "")
		: turn.content.trim().replace(/^(?:please|abeg)\b[ ,]*/i, "")
			.replace(/^(?:(?:how (?:do|can) i (?:get|go)(?: there)?|take me|directions|(?:i )?(?:wan|want to) go) to|to|how i (?:fit )?go reach|(?:i )?(?:wan|want to) go|go(?: reach)?)\s+/i, "");
	return yo ? `Láti ${turn.pickup.stop} sí ${destination}` : `${turn.pickup.stop} to ${destination}`;
}

function placeAnswer(answer: string, hint?: string) {
	const words = normalise(answer);
	const yes = /^(?:yes|yeah|yep|na so|bee ni|beeni)$/;
	if (yes.test(words)) return hint && stopName(hint);
	// The *whole* remaining name must match. Never pick a name buried
	// inside a denial, a second request or a list of possible stops.
	const name = words.replace(/^(?:yes|yeah|yep|bee ni|beeni) /, "")
		.replace(/^(?:it is|it s|it|e dey|na|o wa|o) /, "")
		.replace(/^(?:just |right |a little )?(?:after|past|before|by|near|beside|close to|next to|around|for|leyin|leti|nitosi|legbe|siwaju) /, "")
		.replace(/ (?:please|gan an|ni)$/, "");
	return stopName(name) ?? stopName(name.replace(/ (?:junction|stop)$/, ""));
}

function clarification(prompt: string, ends: [string, string]) {
	const line = prompt.split("\n")[0]!;
	const named = /(?:I don't have a route for (.+?) yet|Mi ò tíì ní ọ̀nà (?:láti|sí) (.+?))\./.exec(line);
	const walk = /^(?:The nearest mapped boarding point to (.+?) is (.+?), |Ibùdó tó sún mọ́ (.+?) jù ni (.+?), )/.exec(line);
	const label = named?.[1] ?? named?.[2] ?? walk?.[1] ?? walk?.[3];
	let side: 0 | 1;
	if (/I can't place your starting point yet\.|Mi ò tíì mọ ibi tí ẹ ti fẹ́ gbéra\.|Mi ò tíì ní ọ̀nà láti /.test(line)) side = 0;
	else if (/I can't place your destination yet\.|Mi ò tíì mọ ibi tí ẹ ń lọ\.|Mi ò tíì ní ọ̀nà sí /.test(line)) side = 1;
	else if (label) {
		const matches = (end: string) => {
			const name = stopName(end) ?? end;
			return [name, junctionLabel(name, false, true), junctionLabel(name, true, true)].some(s => compact(s) === compact(label));
		};
		side = matches(ends[0]) || (!matches(ends[1]) && !stopName(ends[0]) && !!stopName(ends[1])) ? 0 : 1;
	} else return null;
	const hint = walk?.[2] ?? walk?.[4] ?? /(?:Is it near |Ṣé ó sún mọ́ )(.+?)(?: or another | tàbí )/.exec(line)?.[1];
	return { side, hint, named: !!label };
}

export function clarifiedTrip(query: string, prompt: string, answer: string): FareInput | null {
	const ends = splitRoute(departure(query, new Date()).text);
	if (!ends) return null;
	const question = clarification(prompt, ends);
	if (!question) return null;
	const stop = placeAnswer(answer, question.hint);
	if (!stop) return null;
	// A bare correction to an unplaced name can replace it. Confirming
	// proximity to a proposed stop cannot establish that they are identical.
	const replace = !question.named && !question.hint && !!stopName(answer);
	const yoruba = isYorubaRoute(query) || prompt.includes("Mi ò tíì") || prompt.startsWith("Ibùdó");
	return { query, yoruba, nearby: { side: question.side, stop, replace } };
}

/** Read only adjacent turns in this trip, including the old double prompt.
 * A new topic or unrelated confirmation must always return to the agent. */
export function routeRequest(history: Turn[]): FareInput | null {
	const last = history.at(-1);
	if (last?.role !== "user") return null;
	const query = tripQuery(last);
	if (last.pickup) return { query, pickup: last.pickup, yoruba: isYorubaRoute(query) };
	if (isYorubaRoute(query)) return { query, yoruba: true };
	const ends = splitRoute(departure(query, new Date()).text);
	// A junction code is an exact pin reference. Handle common travel
	// phrases locally, including unknown codes, without claiming reports
	// that happen to mention two junctions.
	if (ends?.some(end => /^J\d+$/i.test(end)) && ends.every(end => /^J\d+$/i.test(end) || stopName(end))) {
		const words = normalise(query).replace(/^(abeg|please) /, "");
		if (/^(?:j\d+ |how (?:do i get to|i (?:fit )?go reach|much)|from |(?:shared |private |charter (?:a )?)?(?:cab|taxi|keke|okada|bike|walk|trek) )/.test(words)) return { query };
	}
	// Otherwise shortcut plain "X to Y" and leave more complex intent to the agent.
	if (ends && ends.every(stopName) && normalise(query).startsWith(normalise(ends[0]) + " to ")) return { query };
	const prompt = history.at(-2);
	const original = history.at(-3);
	if (prompt?.role !== "assistant" || original?.role !== "user") return null;
	const direct = clarifiedTrip(tripQuery(original), prompt.content, query);
	if (direct) return { ...direct, pickup: original.pickup };
	const earlier = history.at(-5);
	const firstPrompt = history.at(-4);
	// Someone may still describe the landmark after we already showed
	// the trip. Confirm how to reach it, never treat this as a vote.
	const stop = placeAnswer(query);
	if (stop && prompt.content.includes("\n/map?trip=")) {
		const header = prompt.content.split("\n")[0]!.split(" → ")[1];
		const prior = splitRoute(tripQuery(original)) ? original : earlier;
		// Two pins can have the same public landmark. Only restore the
		// original pin from this conversation, never reverse-guess a code.
		const end = prior?.role === "user" && splitRoute(departure(tripQuery(prior), new Date()).text)?.[1];
		const pin = end && stopName(end);
		const destination = pin && junctionLabel(pin, prompt.content.endsWith(YORUBA_FEEDBACK)) === header ? pin : header;
		if (destination && accessWalks[destination] === stop) {
			if (prior?.role !== "user") return null;
			if (prior === earlier && (firstPrompt?.role !== "assistant" ||
				(!firstPrompt.content.includes("\n/map?trip=") && !clarifiedTrip(tripQuery(prior), firstPrompt.content, original.content)))) return null;
			const query = tripQuery(prior);
			return { query, pickup: prior.pickup, yoruba: isYorubaRoute(query) || prompt.content.endsWith(YORUBA_FEEDBACK), confirmStop: stop };
		}
	}
	if (earlier?.role === "user" && firstPrompt?.role === "assistant" &&
		clarifiedTrip(tripQuery(earlier), firstPrompt.content, original.content)) {
		const result = clarifiedTrip(tripQuery(earlier), prompt.content, query);
		if (result) return { ...result, pickup: earlier.pickup };
	}
	return null;
}
