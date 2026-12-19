// Exercise the actual route and server helper offline. Node.js 24, no keys.
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";

const resident = randomUUID(), provider = randomUUID(), other = randomUUID();
const code = "RQ-" + "12345";
let reads = 0;
globalThis.identity = {};
globalThis.bookingDb = {
	from(table) {
		reads++;
		assert.equal(table, "requests");
		return {
			select() { return this; },
			eq(field, value) { assert.equal(field, "code"); this.code = value; return this; },
			or(filter) { this.scope = filter.split(","); return this; },
			order() { return this; },
			in() { return this; },
			not() { return { data: [] }; },
			maybeSingle() {
				const owner = this.scope.includes("resident_session.eq." + resident) || this.scope.includes("provider_id.eq." + provider);
				const row = { code, provider_id: provider, miniapp: "clinic", request_events: [{ text: "private" }] };
				return { data: this.code === code && owner ? row : null };
			},
		};
	},
};
const mocks = new Map([
	["server-only", ""],
	["@/lib/session", "export const getResidentSession=()=>globalThis.identity.resident, getProviderId=()=>globalThis.identity.provider"],
	["@/lib/supabase/admin", "export const createSupabaseAdminClient=()=>globalThis.bookingDb"],
]);
registerHooks({
	resolve(id, context, next) {
		if (mocks.has(id)) return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(mocks.get(id)) };
		if (id.startsWith("@/")) return next(new URL("../src/" + id.slice(2) + ".ts", import.meta.url).href, context);
		return next(id, context);
	},
});
const { GET } = await import("../src/app/api/req/[code]/route.ts");
const { publicTimeline } = await import("../src/lib/report-updates.ts");
const { reportMoments } = await import("../src/lib/report-lifecycle.ts");

async function read(identity, lookup = code) {
	globalThis.identity = identity;
	const res = await GET(null, { params: Promise.resolve({ code: lookup }) });
	assert.equal(res.headers.get("Cache-Control"), "private, no-store");
	return [res.status, await res.json()];
}

test("a booking reference alone reveals neither the timeline nor whether it exists", async () => {
	const denied = await read({});
	assert.equal(denied[0], 404);
	assert.deepEqual(await read({ resident: "invalid", provider: "invalid" }), denied);
	assert.equal(reads, 0);
	assert.deepEqual(await read({ resident: other, provider: other }), denied);
	assert.deepEqual(await read({ resident }, "RQ-" + "99999"), denied);
	assert.equal((await read({ resident }, "invalid"))[0], 400);
});

test("either matching identity can see the timeline, even on a shared browser", async () => {
	for (const identity of [{ resident }, { provider }, { resident, provider: other }, { resident: other, provider }]) {
		const [status, body] = await read(identity, code.toLowerCase());
		assert.equal(status, 200);
		assert.equal(body.events[0].text, "private");
	}
});

test("Tanke keeps ten replay moments and its real reminder without chat reply content", () => {
	const kinds = "filed routed notified evidence chased merged in_progress fixed replied reopened in_progress fixed replied".split(" ");
	const events = publicTimeline(kinds.map((kind, id) => ({
		id, kind, text: kind === "replied" ? "private chat" : kind,
		created_at: new Date(id * 1000).toISOString(), raw_text: "private filing",
	})).reverse());
	assert.equal(events.length, 13);
	assert.doesNotMatch(JSON.stringify(events), /private/);
	assert.equal(reportMoments(events).length, 10);
	assert.equal(events[4].text, "chased");
});
