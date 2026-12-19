// node scripts/voice-benchmark.ts validates local files. Add --send to transcribe.
// --round2 selects only Gemini with Kwara context and Scribe V2.
// voice-benchmark/ is private. prompts.txt has one "01 phrase" per recording.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";

const dir = join(import.meta.dirname, "../voice-benchmark");
const audioDir = join(dir, "recordings");
const log = join(dir, "results.jsonl");
const gemini = "google/gemini-3.8-flash";
const models = process.argv.includes("--round2")
	? [gemini, "elevenlabs/scribe-v2"]
	: ["openai/whisper-large-v3-turbo", "openai/whisper-large-v3", "google/chirp-3"];
// Fixed across clips. No reference text, previous messages or clip identifiers.
const context = `Transcribe this short voice note from a resident of Kwara State, Nigeria. Expect conversational Yorùbá, possibly mixed with English or Nigerian Pidgin. Preserve the language switches, use Yoruba diacritics and standard spelling, and do not answer the request.
KwaraOne covers civic reports, local transport, markets, farming, healthcare, education, jobs, artisans, public offices, housing, lost property and utilities.
Possible local names include Adewole, Baboko, Basin, Challenge, Fate, Gaa Akanbi, Geri Alimi, GRA, Ilorin, Ipata, Mandate, Maraba, Offa Garage, Oja Oba, Oja Tuntun, Okelele, Post Office, Sango, Taiwo, Tanke, Tipper Garage, Unity and Unilorin.
Use these only as spelling hints. Never invent details. Mark unclear words [unclear]. Return JSON with two strings: transcript (only the spoken words), intent (a brief English interpretation including only audible details and any uncertainties).`;
const send = process.argv.includes("--send");
const key = parseEnv(readFileSync(join(dir, ".env.local"), "utf8")).OPENROUTER_VOICE_API_KEY;
const prompts = new Map<string, string>();
for (const line of readFileSync(join(dir, "prompts.txt"), "utf8").trim().split(/\r?\n/)) {
	const match = /^(\d{2})\s+(.+)$/.exec(line);
	if (!match || prompts.has(match[1]!)) throw Error("Expected unique numbered prompts, e.g. 01 Kòtò ńlá.");
	prompts.set(match[1]!, match[2]!);
}

// Compare both written Yoruba and the words without diacritics. Review place names manually.
function wordErrors(reference: string, transcript: string, plain: boolean) {
	function words(text: string) {
		const lower = text.toLowerCase().normalize("NFC");
		const normalized = plain ? lower.normalize("NFD").replace(/\p{M}/gu, "") : lower;
		return normalized.match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];
	}
	const expected = words(reference);
	const actual = words(transcript);
	let row = Array.from({ length: actual.length + 1 }, (_, i) => i);
	for (const [i, word] of expected.entries()) {
		const next = [i + 1];
		for (const [j, heard] of actual.entries()) {
			next.push(Math.min(next[j]! + 1, row[j + 1]! + 1, row[j]! + Number(word !== heard)));
		}
		row = next;
	}
	return { errors: row[actual.length], words: expected.length };
}

const files = readdirSync(audioDir, { withFileTypes: true })
	.filter((f) => f.isFile() && /^\d{2}\.(m4a|wav|mp3|ogg|webm|aac|flac)$/i.test(f.name))
	.map((f) => f.name).sort();
console.log(`${files.length} clips, key ${key ? "present" : "missing"}, ${send ? "live" : "offline check"}`);
if (files.length > 10 || new Set(files.map((f) => f.slice(0, 2))).size !== files.length) {
	throw Error("Use up to ten clips with distinct two-digit names.");
}
if (send && (!key || !files.length)) throw Error("Provide a voice key and at least one numbered recording.");
const finished = new Set<string>();
if (existsSync(log)) {
	for (const line of readFileSync(log, "utf8").split("\n")) {
		if (line) finished.add(JSON.parse(line).id);
	}
}
const clips = files.map((file) => {
	const reference = prompts.get(file.slice(0, 2));
	if (!reference) throw Error(`No matching prompt for ${file}`);
	// Give every model identical mono 16 kHz WAV data without the original metadata.
	const wav = execFileSync("ffmpeg", ["-v", "error", "-nostdin", "-protocol_whitelist", "file,pipe",
		"-i", join(audioDir, file), "-vn", "-map_metadata", "-1", "-ac", "1", "-ar", "16000",
		"-t", "31", "-c:a", "pcm_s16le", "-f", "wav", "pipe:1"]);
	if (wav.length < 3200 || wav.length > 960512) throw Error(`Use a recording under 30 seconds for ${file}`);
	console.log(file, (wav.length / 32000).toFixed(1), "seconds");
	return { file, reference, wav };
});

if (send) {
	for (const { file, reference, wav } of clips) {
		for (const model of models) {
			const chat = model === gemini;
			const id = createHash("sha256").update(wav).update(model).update(reference).update(chat ? context : "").digest("hex");
			if (finished.has(id)) continue;
			const input_audio = { format: "wav", data: wav.toString("base64") };
			const request = chat ? {
				model, temperature: 0, max_tokens: 1024, response_format: { type: "json_object" },
				messages: [{ role: "user", content: [{ type: "text", text: context }, { type: "input_audio", input_audio }] }],
			} : { model, language: "yo", input_audio };
			const endpoint = chat ? "chat/completions" : "audio/transcriptions";
			const start = performance.now();
			const response = await fetch(`https://openrouter.ai/api/v1/${endpoint}`, {
				method: "POST", redirect: "error", signal: AbortSignal.timeout(45000),
				headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
				body: JSON.stringify(request),
			});
			if (!response.ok) throw Error(`${file} ${model} HTTP ${response.status}`);
			const result = (await response.json()) as {
				text?: unknown; usage?: { cost?: number }; choices?: { message?: { content?: string } }[];
			};
			const { transcript, intent } = chat
				? JSON.parse(result.choices?.[0]?.message?.content ?? "{}") as { transcript?: unknown; intent?: unknown }
				: { transcript: result.text, intent: undefined };
			if (typeof transcript !== "string") throw Error(`${model} returned no transcript`);
			const record = {
				id, file, model, reference, transcript, intent,
				ms: Math.round(performance.now() - start), usd: result.usage?.cost ?? null,
				exact: wordErrors(reference, transcript, false), plain: wordErrors(reference, transcript, true),
			};
			appendFileSync(log, JSON.stringify(record) + "\n", { mode: 0o600 });
			finished.add(id);
			console.log(file, model, record.ms, "ms", record.usd, "USD", record.plain);
		}
	}
}
