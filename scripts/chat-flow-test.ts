// Exercise the actual chat handler with a scripted provider and in-memory
// job results. No network, model credits, session cookies or database writes.
import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";
import { sendChat } from "../src/lib/chat-client.ts";
import { writeThread } from "../src/lib/chat-store.ts";
import type { Pickup, PickupWalk } from "../src/lib/pickup.ts";

const calls: string[] = [];
let modelInput = "";
export const TOOLS = [];
export const getIdentity = async () => null;
export const signInLink = () => "http://localhost/signin";
export const getMiniAppChat = () => ({ ok: true, ctx: { role: "resident" }, tools: [] });
export const buildSystemPrompt = () => "test";
export const todayInKwara = () => "2026-12-19";
export const isMiniAppTool = () => false;
export const runMiniAppTool = assert.fail;
export const issueSpeech = async () => null;
export const markUnavailable = assert.fail;
export const shouldFallBack = () => false;

function stream(input: { messages: { content: string }[] }) {
	calls.push("model");
	modelInput = input.messages.at(-1)!.content;
	return {
		on() {},
		finalMessage: async () => modelInput === "stop"
			? { stop_reason: "refusal", content: [] }
			: { stop_reason: "tool_use", content: [{ type: "tool_use", name: "lookup", input: { job: "fares", to: "Tanke" } }] },
	};
}
export const getProviders = () => [{ model: "test", client: { messages: { stream } } }];
export function runTool(name: string) {
	calls.push(name);
	return { content: "{}", finalReply: "Directions", pickup: true };
}
export function recordRouteFeedback(_previous: string, answer: string) {
	if (answer !== "yes") return null;
	calls.push("vote");
	return "Thanks";
}

test("model precedes job selection and votes, and a refusal never runs tools", async () => {
	register("./chat-flow-loader.mjs", import.meta.url);
	const { POST } = await import("../src/app/api/chat/route.ts");
	async function chat(messages: { role: "user" | "assistant"; content: string; pickup?: Pickup }[]) {
		calls.length = 0;
		const res = await POST(new Request("http://localhost/api/chat", {
			method: "POST", body: JSON.stringify({ messages }),
		}));
		assert.equal(res.status, 200);
		await res.text();
	}
	const pickup = { stop: "Post Office", metres: 277 };
	await chat([{ role: "user", content: "Post Office to Tanke" }]);
	assert.deepEqual(calls, ["model", "lookup"]);
	await chat([{ role: "user", content: "Tanke", pickup }]);
	assert.equal(modelInput, "[Selected pickup: Post Office]\nTanke");
	assert.deepEqual(calls, ["model", "lookup"]);
	await chat([{ role: "user", content: "Post Office to Tanke" }, { role: "assistant", content: "Did I get this right?" }, { role: "user", content: "yes" }]);
	assert.deepEqual(calls, ["model", "vote"]);
	await chat([{ role: "user", content: "stop" }]);
	assert.deepEqual(calls, ["model"]);
});

test("chat sends only stop and distance and restores the local geometry for the map", async t => {
	const pickup: PickupWalk = { stop: "Post Office", metres: 277, points: [[8.49, 4.56]], date: "2026-12-19" };
	t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
		assert.deepEqual(JSON.parse(String(init.body)).messages, [
			{ role: "user", content: "Tanke", pickup: { stop: "Post Office", metres: 277 } },
		]);
		return new Response(JSON.stringify({ type: "text", text: "Trip", pickup: true }) + "\n");
	});
	let walk;
	const message = { role: "user" as const, content: "Tanke", pickup };
	await sendChat([message], {
		onText: (_, value) => { walk = value; }, onSample: () => {}, onError: assert.fail,
	});
	assert.equal(walk, pickup);
	let saved = "";
	writeThread({ getItem: () => null, setItem: (_, data) => { saved = data; } }, "test", [
		message, { ...message, role: "assistant", content: "Trip" },
	]);
	assert.deepEqual(JSON.parse(saved)[0].messages, [{ role: "user", content: "Tanke" }, { role: "assistant", content: "Trip" }]);
});
