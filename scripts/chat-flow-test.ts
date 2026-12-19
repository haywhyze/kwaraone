// Exercise the actual chat handler with a scripted provider and in-memory
// job results. No network, model credits, session cookies or database writes.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { sendChat } from "../src/lib/chat-client.ts";
import type { Pickup, PickupWalk } from "../src/lib/pickup.ts";

const calls: string[] = [];
let modelInput = "";
export const TOOLS = [];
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
	const replacements = new Set(["agent/tools", "agent/prompt", "llm", "fares", "miniapp/chat", "voice-server"]);
	const hooks = registerHooks({
		resolve(id, context, next) {
			if (!id.startsWith("@/lib/")) return next(id, context);
			const name = id.slice(6);
			const url = replacements.has(name) ? import.meta.url : new URL(`../src/lib/${name}.ts`, import.meta.url).href;
			return { url, shortCircuit: true };
		},
	});
	try {
		const { POST } = await import("../src/app/api/chat/route.ts");
		async function chat(messages: { role: "user" | "assistant"; content: string; pickup?: Pickup }[]) {
			calls.length = 0;
			const res = await POST(new Request("http://localhost/api/chat", {
				method: "POST", body: JSON.stringify({ messages }),
			}));
			assert.equal(res.status, 200);
			return res.text();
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
	} finally {
		hooks.deregister();
	}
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
	await sendChat([{ role: "user", content: "Tanke", pickup }], {
		onText: (_, value) => { walk = value; }, onSample: () => {}, onError: assert.fail,
	});
	assert.equal(walk, pickup);
});
