// A voice note is converted on the phone to the format used in the listening tests.
export const MAX_VOICE_SECONDS = 20;
export const VOICE_RATE = 16000;
export const MAX_WAV_BYTES = 44 + VOICE_RATE * 2 * MAX_VOICE_SECONDS;

export function encodeWav(samples: Float32Array) {
	const size = Math.min(samples.length, VOICE_RATE * MAX_VOICE_SECONDS) * 2;
	const bytes = new Uint8Array(44 + size);
	const view = new DataView(bytes.buffer);
	const label = (at: number, value: string) => bytes.set(new TextEncoder().encode(value), at);
	label(0, "RIFF");
	view.setUint32(4, size + 36, true);
	label(8, "WAVEfmt ");
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, VOICE_RATE, true);
	view.setUint32(28, VOICE_RATE * 2, true);
	view.setUint16(32, 2, true);
	view.setUint16(34, 16, true);
	label(36, "data");
	view.setUint32(40, size, true);
	for (let i = 0; i < size / 2; i++) {
		view.setInt16(44 + 2 * i, Math.max(-32768, Math.min(32767, samples[i]! * 32768)), true);
	}
	return bytes;
}

export function validVoiceWav(bytes: Uint8Array) {
	if (bytes.length < 44 + VOICE_RATE || bytes.length > MAX_WAV_BYTES || bytes.length % 2) return false;
	const header = encodeWav(new Float32Array(0));
	const view = new DataView(header.buffer);
	view.setUint32(4, bytes.length - 8, true);
	view.setUint32(40, bytes.length - 44, true);
	return header.every((byte, i) => byte === bytes[i]);
}

export type SpeechTicket = { text: string; expires: number; signature: string };

export const YORUBA_PROMPT = `The resident has selected Yorùbá. Use everyday, natural Yorùbá with correct tone marks, even for mixed English/Yorùbá messages. Interpret the resident's own wording, never invent a missing detail. An unclear word or an ambiguous recording needs a short clarification before any action. Keep the answer short enough to hear on a phone. Only the first paragraph is read aloud. Give the complete answer or clarification there in one or two plain sentences. Then leave a blank line. Put tracking codes, links, sample notices, sources, event timestamps and verification dates ONLY below that blank line for the screen. A time or date the person actually asked for belongs in the answer.
Use the existing tools as usual. For structured search terms use their English equivalents (e.g. ìrẹsì means rice, oògùn means medicine, kòtò on a road means pothole). Preserve the person's actual words in raw_text. Keep area names, numbers, codes, dates, URLs, and source lines exactly as returned. Use normal local spellings like Tanke and Oja Oba for lookups. Explain sample data as àpẹẹrẹ. Keep required verbatim tool labels and confirmation suffixes, including "Shall I go ahead?", after the Yoruba explanation. Never treat a transcript as automatic permission to book, post, pay or cancel. Only a clear yes such as “bẹ́ẹ̀ ni” to a previous confirmation counts. For file_report, give the resident's reply in Yoruba and keep the link and code intact.`;

// Keep the planner's itinerary, source lines and map token verbatim. Put the
// spoken summary next to the replay control, visible even on long routes.
export const YORUBA_FEEDBACK = "Ṣé ó tọ́?";
const fareQuestions = {
	both: "Ibo lẹ ti fẹ́ gbéra, ibo lẹ sì ń lọ sí?",
	start: "Ibo lẹ ti fẹ́ gbéra? Ẹ sọ orúkọ ibi tó sún mọ́ ọn.",
	end: "Ibo lẹ fẹ́ lọ? Ẹ sọ orúkọ ibi tó sún mọ́ ọn.",
	time: "N kò rí ọkọ fún àsìkò yẹn. Ṣé ẹ lè yí àkókò padà?",
	other: "Mi ò tíì rí ọ̀nà tó bá ìbéèrè yín mu. Ṣé ẹ lè sọ ibùdó mìíràn?",
};
export function yorubaFare(reply: string) {
	const route = reply.split("\n")[0]?.split(" → ");
	const total = reply.match(/^Total fare (₦[^·\n]+) ·/m)?.[1]?.trim();
	if (route?.length === 2 && total) {
		const amount = total.replace(" to ", " sí ").replace(" (rounded)", "");
		const summary = `Láti ${route[0]} lọ sí ${route[1]}, àpapọ̀ owó ọkọ jẹ́ nǹkan bí ${amount}.`;
		return reply.replace(/Did I get this right\?$/, summary + "\n" + YORUBA_FEEDBACK);
	}
	const question = reply.startsWith("Where are you") ? fareQuestions.both
		: reply.includes("starting point") ? fareQuestions.start
		: reply.includes("destination") ? fareQuestions.end
		: reply.includes("at that time") ? fareQuestions.time
		: fareQuestions.other;
	return reply + "\n\n" + question;
}

// The displayed response remains untouched. Read the answer, not its footer.
// Keep dates and numbers inside the answer (for example appointment times).
const screenLine = /^(?:sources?:|checked on |these counts include sample|these are sample |this is a sample |all .+ are sample |posted by the |.+ marked \(?sample\)? |published estimate|roads ©|.+ → .+$|sample(?: data)?(?:[. :]|$)|àpẹẹrẹ(?: ni èyí)?[.!:]?$|orísun\s*:|ọjọ́ àyẹ̀wò\s*:)/iu;
const code = /\b(?:KW|RQ)-\d{4,6}\b/gi;
const link = /(?:https?:\/\/|www\.|\/(?:map\?|r\/|req\/|tracker\b))\S*/gi;

function spokenLines(reply: string) {
	const lines = reply.split("\n").map(line => line.trim());
	const last = lines.at(-1) ?? "";
	// The route planner appends the Yoruba answer to its original itinerary.
	if (last === YORUBA_FEEDBACK && reply.includes("\nTotal fare ₦")) return [lines.at(-2) ?? ""];
	if (Object.values(fareQuestions).includes(last)) return [last];

	const boundary = lines.indexOf("");
	const answer = boundary < 0 ? lines : lines.slice(0, boundary);
	// A consent question may be required after the source labels.
	if (boundary >= 0 && /Shall I go ahead\?$/i.test(last)) answer.push("Shall I go ahead?");
	return answer;
}

export function speechText(reply: string) {
	const summary = spokenLines(reply.normalize("NFC").trim());
	const text = summary
		.map(line => line.replace(/\*\*/g, "").replace(/^[-•*]\s+/, ""))
		.filter(line => !screenLine.test(line) && !/^(?:Èyí jẹ́ àpẹẹrẹ|Ọjọ́ tí a ṣàyẹ̀wò)/iu.test(line))
		.map(line => line
			.replace(link, "")
			.replace(/\(\d{1,2} [a-z]+ \d{4},? \d{1,2}:\d{2} WAT\)/gi, "")
			.replace(/(?:kóòdù|koodu|code|reference|report id)[^.!?\n]{0,38}?(?:KW|RQ)-\d{4,6}[.,:]?\s*/gi, "")
			.replace(code, "")
			.replace(/\((?:sample(?: data)?|àpẹẹrẹ|source:[^)]*)\)/giu, "")
			.replace(/\s+(?:source|checked on|orísun)\s*:.*/iu, "")
			.replace(/Shall I go ahead\?/gi, "Ṣé kí n tẹ̀ síwájú?")
			.trim())
		.filter(line => /[\p{L}\d]/u.test(line) && !line.endsWith(":"))
		.join(" ").replace(/\bTanke\b/gi, "Tán-ké").replace(/\s+([,.!?])/g, "$1").replace(/\s+/g, " ").trim();
	return text.length > 450 ? text.slice(0, 430).replace(/\s+\S*$/, "") + "…" : text;
}
