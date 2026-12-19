// node scripts/voice-output-benchmark.ts --send generates 15 stock-voice samples.
// Only these fictional demo lines go to OpenRouter. No user audio is sent.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";
import { execFileSync } from "node:child_process";

const dir = join(import.meta.dirname, "../voice-benchmark");
// --gemini-voices runs a separate comparison, leaving the first round intact.
const roundTwo = process.argv.includes("--gemini-voices");
const out = join(dir, roundTwo ? "gemini-voices" : "speech");
mkdirSync(out, { recursive: true, mode: 0o700 });
const models = [
	"elevenlabs/eleven-v4", "elevenlabs/eleven-v4-turbo", "elevenlabs/eleven-v3",
	"google/gemini-3.8-flash-tts", "google/gemini-3.8-flash-lite-tts",
];
const lines = [
	"Ẹ káàrọ̀. A ti gba ìròyìn yín nípa kòtò tó wà lójú ọ̀nà ní Tanke.",
	"Ṣé láti Tanke lọ sí Post Office ni ẹ fẹ́ wọ kẹ̀kẹ́?",
	"Ṣé ẹ fẹ́ kí n bá yín book appointment ní clinic lọ́la ní aago mẹ́sàn-án àárọ̀?",
];
const voices = roundTwo
	? ["Achird", "Algieba", "Aoede", "Sulafat", "Zephyr"].map(voice => ({ model: "google/gemini-3.8-flash-tts", voice }))
	: models.map(model => ({ model, voice: model.startsWith("google/") ? "Kore" : "sarah" }));
const instructions = roundTwo
	? "Speak as a native Yorùbá speaker from Ilorin, Kwara State, Nigeria, speaking warmly to a neighbour at a relaxed conversational pace. Follow Yorùbá lexical tones, nasal vowels and the distinction between ẹ and e, ọ and o. Keep a natural Nigerian cadence when switching to Nigerian English. The local place name Tanke is written Tán-ké for pronunciation. Say it smoothly as two syllables, tan-keh, with a clear voiced final vowel even at the end of the sentence. Read only the supplied line, once."
	: "Speak in natural Nigerian Yorùbá, like a friendly assistant in Ilorin. Respect the tone marks and read English phrases in Nigerian English. Read the text exactly as written, without introductions.";
const key = parseEnv(readFileSync(join(dir, ".env.local"), "utf8")).OPENROUTER_VOICE_API_KEY;
const send = process.argv.includes("--send");
if (send && !key) throw Error("Missing OPENROUTER_VOICE_API_KEY");
async function generate(model: string, voice: string, line: string, index: number) {
	const google = model.startsWith("google/");
	const input = roundTwo ? line.replaceAll("Tanke", "Tán-ké") : line;
	const format = google ? "wav" : "mp3";
	const base = join(out, (roundTwo ? voice : model.split("/")[1]) + "-" + index);
	const path = base + "." + format;
	const request = { model, voice, input, response_format: format, ...(google ? { instructions } : {}) };
	if (existsSync(base + ".json")) {
		const prior = JSON.parse(readFileSync(base + ".json", "utf8"));
		if (JSON.stringify(prior.request) !== JSON.stringify(request) || !existsSync(path)) throw Error("Sample changed, archive the old run first");
		return;
	}
	if (!send) return;
	const start = performance.now();
	const response = await fetch("https://openrouter.ai/api/v1/audio/speech", {
		method: "POST", redirect: "error", signal: AbortSignal.timeout(60000),
		headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
		body: JSON.stringify(request),
	});
	if (!response.ok) {
		const err = await response.json().catch(() => null) as { error?: { message?: string } } | null;
		throw Error("HTTP " + response.status + " " + (err?.error?.message ?? "").slice(0, 160));
	}
	const audio = Buffer.from(await response.arrayBuffer());
	const ms = Math.round(performance.now() - start);
	const id = response.headers.get("x-generation-id");
	writeFileSync(path, audio, { mode: 0o600 });
	const seconds = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path]));
	if (!(seconds > 0)) throw Error("Invalid audio");
	writeFileSync(base + ".json", JSON.stringify({ request, id, seconds, ms }), { mode: 0o600 });
	console.log(model, voice, index, seconds, "s", ms, "ms", id ? "metered" : "no usage ID");
}
for (const [i, input] of lines.entries()) {
	for (const { model, voice } of voices) {
		try {
			await generate(model, voice, input, i + 1);
		} catch (error) {
			console.error(model, voice, i + 1, error instanceof Error ? error.message : "request failed");
			process.exitCode = 1;
		}
	}
}
