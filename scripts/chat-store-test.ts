// Run with node --no-warnings --test scripts/chat-store-test.ts
import assert from "node:assert/strict";
import test from "node:test";
import { MAX_THREADS, MODEL_MESSAGES, SUGGEST_NEW_AT, carryOver, codesIn, forModel, readThreads, titleOf, visibleCount, writeThread, type StoredMessage } from "../src/lib/chat-store.ts";

const memory = (limit = Infinity) => {
	const data = new Map<string, string>();
	return {
		getItem: (k: string) => data.get(k) ?? null,
		setItem: (k: string, v: string) => {
			if (v.length > limit) throw new Error("quota");
			data.set(k, v);
		},
	};
};
const talk = (n: number): StoredMessage[] => Array.from({ length: n }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `m${i}` }) as StoredMessage);

test("the numbers: 10 exchanges to the model, suggest a new chat at 15", () => {
	assert.equal(MODEL_MESSAGES, 20);
	assert.equal(SUGGEST_NEW_AT, 30);
});

test("only the last 20 messages go to the model, starting at a user message", () => {
	assert.equal(forModel(talk(8)).length, 8);
	// A request ends with the person's message, so the window of 20 opens on a reply, which is dropped.
	const sent = forModel(talk(51));
	assert.equal(sent.length, 19);
	assert.equal(sent[0]!.role, "user");
	assert.equal(sent.at(-1)!.content, "m50");
	assert.equal(forModel(talk(50)).length, 20);
});

test("codes come from filings and KwaraOne's replies, never from what the person typed", () => {
	const codes = codesIn([
		{ role: "user", content: "check KW-0001 for me" },
		{ role: "assistant", content: "Filed.", reportCode: "KW-5517" },
		{ role: "assistant", content: "Your job is RQ-4821, follow it at /req/RQ-4821" },
	]);
	assert.deepEqual(codes, ["RQ-4821", "KW-5517"]);
});

test("a carried-over chat starts with a hidden line for the model and a visible note with links", () => {
	const start = carryOver(["KW-5517", "RQ-4821"], "https://x.test");
	assert.equal(start.length, 2);
	assert.equal(start[0]!.hidden, true);
	assert.match(start[0]!.content, /report KW-5517, request RQ-4821/);
	assert.match(start[1]!.content, /https:\/\/x\.test\/r\/KW-5517/);
	assert.match(start[1]!.content, /https:\/\/x\.test\/req\/RQ-4821/);
	assert.equal(visibleCount(start), 1);
	assert.deepEqual(carryOver([], "https://x.test"), []);
});

test("chats are saved newest first, updated in place, titled by the first message and capped", () => {
	const store = memory();
	writeThread(store, "a", talk(4), new Date("2026-12-19T08:00:00Z"));
	writeThread(store, "b", [{ role: "user", content: "How much keke from Tanke to Oja Oba?" }, { role: "assistant", content: "₦200" }], new Date("2026-12-19T09:00:00Z"));
	writeThread(store, "a", talk(6), new Date("2026-12-19T10:00:00Z"));
	const list = readThreads(store);
	assert.deepEqual(list.map((t) => t.id), ["a", "b"]);
	assert.equal(list[0]!.messages.length, 6);
	assert.equal(list[1]!.title, "How much keke from Tanke to Oja Oba?");
	for (let i = 0; i < MAX_THREADS + 5; i++) writeThread(store, `t${i}`, talk(2), new Date(Date.UTC(2026, 11, 20, 0, i)));
	assert.equal(readThreads(store).length, MAX_THREADS);
});

test("a chat with nothing typed is not kept, and a full store drops old chats instead of failing", () => {
	const store = memory();
	writeThread(store, "carry", carryOver(["KW-5517"], "https://x.test"));
	assert.equal(readThreads(store).length, 0);
	assert.equal(titleOf(carryOver(["KW-5517"], "https://x.test")), "Chat");
	const small = memory(700);
	for (let i = 0; i < 6; i++) writeThread(small, `t${i}`, talk(4), new Date(Date.UTC(2026, 11, 20, 0, i)));
	const kept = readThreads(small);
	assert.ok(kept.length >= 1 && kept.length < 6);
	assert.equal(kept[0]!.id, "t5");
});
