// Offline checks for the resident voice path. No recordings or API keys required.
import assert from "node:assert/strict";
import test from "node:test";
import { priceSource } from "../src/lib/sample-label.ts";
import { readsAsYoruba, encodeWav, MAX_WAV_BYTES, VOICE_RATE, validVoiceWav, speechText } from "../src/lib/yoruba.ts";
import { sendChat } from "../src/lib/chat-client.ts";

await import("./alias-loader.mjs");
const { routeFeedback, planRoute } = await import("../src/lib/route-planner.ts");

test("phone audio uses bounded mono 16-bit PCM with an exact WAV header", () => {
	const samples = new Float32Array(VOICE_RATE * 21);
	samples.set([-2, 2, 0.5]);
	const bytes = encodeWav(samples);
	assert.equal(bytes.length, MAX_WAV_BYTES);
	assert.equal(validVoiceWav(bytes), true);
	const view = new DataView(bytes.buffer);
	assert.equal(view.getInt16(44, true), -32768);
	assert.equal(view.getInt16(46, true), 32767);
	assert.equal(view.getInt16(48, true), 16384);
	assert.equal(validVoiceWav(bytes.slice(0, -2)), false);
	assert.equal(validVoiceWav(encodeWav(new Float32Array(7999))), false);
	bytes[22] = 2;
	assert.equal(validVoiceWav(bytes), false);
});

test("speech skips report identifiers, URLs, source lines and label boilerplate", () => {
	const reply = "Ìròyìn KW-77777 ní Tanke.\nhttps://example.org/r/KW-77777\n/r/KW-77777\nSource: example\nChecked on 2026-12-19.";
	assert.equal(speechText(reply), "Ìròyìn ní Tán-ké.");
	assert.equal(speechText("/map?trip=123"), "");
	assert.match(speechText("Shall I go ahead?"), /Ṣé/);
	assert.ok(speechText("Ọjà Ọba ".repeat(100)).length <= 500);
});

test("fare speech reads just the answer while screen retains the map, sample disclosure and feedback", () => {
	const reply = "Tanke → Post Office\n1. Ẹ wọ kẹ̀kẹ́ lọ sí Post Office (₦350 sí ₦400).\nÀpapọ̀ owó ọkọ ₦350 sí ₦400 · nǹkan bí ìṣẹ́jú 19.\n/map?trip=123\nOrísun: KwaraOne, 2026-12-19.\nṢé ó tọ́?";
	const spoken = speechText(reply);
	assert.match(spoken, /^Ẹ wọ kẹ̀kẹ́.*Post Office.*₦350 sí ₦400.*ìṣẹ́jú 19/);
	assert.doesNotMatch(spoken, /trip=|Source:|Take a keke|Àpẹẹrẹ|Ṣé ó tọ́/);
	assert.deepEqual(routeFeedback(reply, "Bẹ́ẹ̀ ni."), { route: "Tanke → Post Office", vote: "yes" });
	assert.equal(routeFeedback(reply, "Rárá")?.vote, "no");
	assert.equal(routeFeedback(reply, "Bẹ́ẹ̀ ni, ṣùgbọ́n…"), null);
});

test("only the reviewed text and selected language reach chat, even on follow-up", async t => {
	const ticket = { text: "Àpẹẹrẹ", expires: 1, signature: "test" };
	t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
		assert.deepEqual(JSON.parse(String(init.body)), { role: "resident", language: "yo", messages: [
			{ role: "assistant", content: "Ibo?" }, { role: "user", content: "Tanke" },
		] });
		return new Response(JSON.stringify({ type: "speech", ticket }) + "\n");
	});
	let received;
	await sendChat([{ role: "assistant", content: "Ibo?", speech: ticket }, { role: "user", content: "Tanke", voiceNote: true, yoruba: true }], {
		onText: () => {}, onSample: () => {}, onError: assert.fail, onSpeech: value => { received = value; },
	});
	assert.deepEqual(received, ticket);
});

test("audio keeps substantive answers and appointments while dropping metadata-only lines", () => {
	assert.equal(speechText("Ìròyìn yín ti wọlé.\nKóòdù ìròyìn yín ni KW-8913.\nẸ lè tẹ ibi yìí: https://example.org/r/KW-8913"), "Ìròyìn yín ti wọlé.");
	assert.equal(speechText("Ìrẹsì jẹ́ ₦1,500 (àpẹẹrẹ).\nOrísun: Ọjà Ọba\nChecked on 2026-12-19."), "Ìrẹsì jẹ́ ₦1,500.");
	assert.equal(speechText("Ẹ wá ní 10:30 ní 2026-12-20.\nRQ-12345\nThese are sample clinics with made-up names."), "Ẹ wá ní 10:30 ní 2026-12-20.");
	assert.equal(speechText("KW-8913\n/r/KW-8913\nSource: directory\nChecked on 2026-12-19."), "");
});

test("the first paragraph carries the answer, even when the report footer is free-form Yoruba", () => {
	const reply = "Ìròyìn KW-8913 ti di **Ti ṣe**. Ọ̀nà omi ti ṣí. (19 Dec 2026, 07:28 WAT)\n\nÈyí jẹ́ àpẹẹrẹ (sample) data. Ọjọ́ tí a ṣàyẹ̀wò rẹ̀ ni 19 Dec 2026.\n\nÌjábọ̀: https://example.org/r/KW-8913";
	assert.equal(speechText(reply), "Ìròyìn ti di Ti ṣe. Ọ̀nà omi ti ṣí.");
	assert.equal(speechText("Ọ̀nà omi ti ṣí.\nÈyí jẹ́ àpẹẹrẹ (sample) data.\nỌjọ́ tí a ṣàyẹ̀wò rẹ̀ ni 19 Dec 2026."), "Ọ̀nà omi ti ṣí.");
	assert.equal(speechText("Ẹ fẹ́ ra ìrẹsì.\n\nSource: sample\nShall I go ahead?"), "Ẹ fẹ́ ra ìrẹsì. Ṣé kí n tẹ̀ síwájú?");
	assert.equal(speechText(planRoute({ query: "", yoruba: true }, [], [], []).reply), "Ibo lẹ ti fẹ́ gbéra, ibo lẹ sì ń lọ sí?");
});

test("typed Yoruba reports and market questions use localized source lines", () => {
	assert.ok(readsAsYoruba("QA TEST — A kò ní iná mànàmáná fún ọjọ́ mẹ́ta ní Ipata."));
	assert.ok(readsAsYoruba("Èló ni ìrẹsì ní ọjà lónìí?"));
	assert.ok(!readsAsYoruba("How much is rice in Ilorin?"));
	const source = priceSource([{ is_sample: true, observed_on: "2026-12-19", source: null },
		{ is_sample: false, observed_on: "2026-12-18", source: "NBS" }], true);
	for (const part of ["àpẹẹrẹ", "NBS", "2026-12-18", "2026-12-19"]) assert.ok(source.includes(part));
	assert.doesNotMatch(source, /Source:|written|checked/);
});

test("report labels cover every category and lifecycle stage", async () => {
	const { REPORT_CATEGORIES, yorubaCategory, yorubaStatus } = await import("../src/lib/yoruba-reports.ts");
	const { STATUS } = await import("../src/lib/report-lifecycle.ts");
	assert.deepEqual(REPORT_CATEGORIES.map(yorubaCategory), ["ọ̀nà", "ọ̀nà omi", "ìdọ̀tí", "iná mànàmáná", "omi", "ààbò", "ọ̀ràn mìíràn"]);
	assert.equal(yorubaCategory("unknown"), "ọ̀ràn mìíràn");
	for (const code of Object.keys(STATUS) as (keyof typeof STATUS)[]) {
		assert.ok(yorubaStatus[code]);
		assert.notEqual(yorubaStatus[code], STATUS[code]);
	}
});

test("Yorùbá outage advice retains only the guide's contacts and provenance", async () => {
	const { yorubaPowerLine } = await import("../src/lib/yoruba-reports.ts");
	const { fixLabelLines } = await import("../src/lib/sample-label.ts");
	const { readFileSync } = await import("node:fs");
	const seed = readFileSync(new URL("../supabase/seed/power.sql", import.meta.url), "utf8");
	const where_to_go = seed.match(/'(IBEDC Customer Care on [^']+)'/)?.[1];
	assert.ok(where_to_go);
	const guide = { where_to_go, source_url: "https://www.ibedc.com/contact", checked_on: "2026-12-19" };
	const line = yorubaPowerLine(guide);
	const reply = fixLabelLines("A ti kọ ìròyìn náà sílẹ̀.\n\nKW-1234\n" + line, [line]);
	for (const part of ["KW-1234", "ẹ pe IBEDC", "07001239999", "ibedc.com/make-complaints.", guide.source_url, guide.checked_on]) {
		assert.equal(reply.split(part).length, 2, part);
	}
	assert.doesNotMatch(reply, /Customer Care|complaint form|complaints\.\./);
	const changed = yorubaPowerLine({ ...guide, where_to_go: where_to_go.replace("07001239999", "01234567890") });
	assert.match(changed, /01234567890/);
	const fallback = yorubaPowerLine({ ...guide, where_to_go: "Contact the office", checked_on: null });
	assert.ok(fallback.includes(guide.source_url));
	assert.doesNotMatch(fallback, /null|07001239999|Contact the office/);
});
