// Offline checks for the resident voice path. No recordings or API keys required.
import assert from "node:assert/strict";
import test from "node:test";
import { encodeWav, MAX_WAV_BYTES, VOICE_RATE, validVoiceWav, speechText, yorubaFare } from "../src/lib/yoruba.ts";
import { sendChat } from "../src/lib/chat-client.ts";

await import("./alias-loader.mjs");
const { routeFeedback } = await import("../src/lib/route-planner.ts");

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

test("speech keeps report identifiers and drops URLs, source lines and label boilerplate", () => {
	const reply = "Ìròyìn KW-77777 ní Tanke.\nhttps://example.org/r/KW-77777\n/r/KW-77777\nSource: example\nChecked on 2026-12-19.";
	assert.equal(speechText(reply, false), "Ìròyìn KW-77777 ní Tán-ké.");
	assert.equal(speechText("/map?trip=123", true), "");
	assert.match(speechText("Shall I go ahead?", false), /Ṣé/);
	assert.ok(speechText("Ọjà Ọba ".repeat(100), true).length <= 500);
});

test("spoken fare preserves both amounts, sample disclosure, route map and feedback", () => {
	const itinerary = "Tanke → Post Office\n1. Take a keke\n/map?trip=123\nSource: sample, written 2026-12-19.\nTotal fare ₦600 to ₦700 · 5.4 km · 19 min.";
	const reply = yorubaFare(itinerary + "\nDid I get this right?");
	assert.ok(reply.startsWith(itinerary));
	const spoken = speechText(reply, true);
	assert.match(spoken, /^Àpẹẹrẹ.*Tán-ké.*Post Office.*₦600 sí ₦700/);
	assert.doesNotMatch(spoken, /trip=|Source:|Take a keke/);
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
