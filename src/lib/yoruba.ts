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

export const YORUBA_PROMPT = `The resident has selected Yorùbá. Use everyday, natural Yorùbá with correct tone marks, even for mixed English/Yorùbá messages. Interpret the resident's own wording, never invent a missing detail. An unclear word or an ambiguous recording needs a short clarification before any action. Keep the answer short enough to hear on a phone. Start with the direct answer.
Use the existing tools as usual. For structured search terms use their English equivalents (e.g. ìrẹsì means rice, oògùn means medicine, kòtò on a road means pothole). Preserve the person's actual words in raw_text. Keep area names, numbers, codes, dates, URLs, and source lines exactly as returned. Use normal local spellings like Tanke and Oja Oba for lookups. Explain sample data as àpẹẹrẹ. Keep required verbatim tool labels and confirmation suffixes, including "Shall I go ahead?", after the Yoruba explanation. Never treat a transcript as automatic permission to book, post, pay or cancel. Only a clear yes such as “bẹ́ẹ̀ ni” to a previous confirmation counts. For file_report, give the resident's reply in Yoruba and keep the link and code intact.`;

// Keep the planner's itinerary, source lines and map token verbatim. Put the
// spoken summary next to the replay control, visible even on long routes.
export const YORUBA_FEEDBACK = "Ṣé ó tọ́?";
export function yorubaFare(reply: string) {
	const route = reply.split("\n")[0]?.split(" → ");
	const total = reply.match(/^Total fare (₦[^·\n]+) ·/m)?.[1]?.trim();
	if (route?.length === 2 && total) {
		const amount = total.replace(" to ", " sí ").replace(" (rounded)", "");
		const summary = `Láti ${route[0]} lọ sí ${route[1]}, àpapọ̀ owó ọkọ jẹ́ nǹkan bí ${amount}.`;
		return reply.replace(/Did I get this right\?$/, summary + "\n" + YORUBA_FEEDBACK);
	}
	const question = reply.startsWith("Where are you") ? "Ibo lẹ ti fẹ́ gbéra, ibo lẹ sì ń lọ sí?"
		: reply.includes("starting point") ? "Ibo lẹ ti fẹ́ gbéra? Ẹ sọ orúkọ ibi tó sún mọ́ ọn."
		: reply.includes("destination") ? "Ibo lẹ fẹ́ lọ? Ẹ sọ orúkọ ibi tó sún mọ́ ọn."
		: reply.includes("at that time") ? "N kò rí ọkọ fún àsìkò yẹn. Ṣé ẹ lè yí àkókò padà?"
		: "Mi ò tíì rí ọ̀nà tó bá ìbéèrè yín mu. Ṣé ẹ lè sọ ibùdó mìíràn?";
	return reply + "\n\n" + question;
}

export function speechText(reply: string, sample: boolean) {
	// Preserve source/date lines on screen. Never read a raw link, map token or markup aloud.
	const summary = reply.endsWith(YORUBA_FEEDBACK) && reply.includes("\nTotal fare ₦")
		? reply.split("\n").slice(-2).join(" ")
		: reply;
	const text = summary.split("\n").filter(line => !/^(Source:|Checked on |Figures marked |This is a sample |All listings are sample |Posted by the |Listings marked |Published estimate|Roads ©|.+ → .+$)/i.test(line.trim()))
		.join("\n").replace(/(?:https?:\/\/|\/(?:map\?|r\/|req\/|tracker\b))\S*/gi, "")
		.replace(/Shall I go ahead\?/gi, "Ṣé kí n tẹ̀ síwájú?")
		.replace(/\bTanke\b/gi, "Tán-ké").replace(/\s+/g, " ").trim();
	if (!text) return "";
	const short = text.length > 450 ? text.slice(0, 430).replace(/\s+\S*$/, "") + "…" : text;
	return (sample ? "Àpẹẹrẹ ni èyí. " : "") + short;
}
