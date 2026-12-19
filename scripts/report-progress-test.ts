// Run with node --test scripts/report-progress-test.ts
import assert from "node:assert/strict";
import test from "node:test";
import { reportText, evidenceAt, progressLabel, reminderDeadline, reportMoments, validStage, type ReportEvent } from "../src/lib/report-lifecycle.ts";

const entry: ReportEvent = {
	id: 1, actor: "officer", kind: "in_progress", created_at: "2026-12-19T04:00:00Z",
	stage_label: "Surveying the pothole", text: null, media_url: null,
};

test("a different type of work can follow any update and survive a merged filing", () => {
	const history: ReportEvent[] = [
		entry,
		{ ...entry, id: 2, stage_label: "Waiting for asphalt" },
		{ ...entry, id: 3, kind: "merged", actor: "agent", stage_label: null },
	];
	assert.equal(progressLabel("in_progress", history), "Waiting for asphalt");
	assert.equal(progressLabel("fixed", history), "Fixed");
	assert.equal(progressLabel("reopened", history), "Reopened");
});

test("legacy reports remain readable without a custom label", () => {
	assert.equal(progressLabel("in_progress", [{ ...entry, stage_label: null }]), "In progress");
	assert.equal(progressLabel("confirmed", []), "Confirmed by staff or agent");
});

test("progress is free text but cannot stand in for a lifecycle action", () => {
	for (const label of ["", "   ", "Reopened ", "FIXED", "Filed", "a\nb", "a".repeat(73)]) {
		assert.equal(validStage(label), false);
	}
	for (const label of ["Rechecking the kerb", "Scheduling waste collection", "Testing the streetlight", "a".repeat(72)]) {
		assert.equal(validStage(label), true);
	}
});

test("merges and evidence leave the reminder clock intact, disputes reset it", () => {
	const start = entry.created_at;
	const chased = { ...entry, kind: "chased" };
	const reopened = { ...entry, kind: "reopened", created_at: "2026-12-19T04:12:00Z" };
	assert.equal(reminderDeadline("new", start, [{ ...entry, kind: "merged" }, { ...entry, kind: "evidence" }], 2), "2026-12-19T04:02:00.000Z");
	assert.equal(reminderDeadline("new", start, [chased], 2), null);
	assert.equal(reminderDeadline("reopened", reopened.created_at, [chased, reopened], 2), "2026-12-19T04:14:00.000Z");
	assert.equal(reminderDeadline("reopened", reopened.created_at, [chased, reopened, chased], 2), null);
	for (const status of ["fixed", "in_progress", "received"] as const) assert.equal(reminderDeadline(status, start, [], 2), null);
});

test("replay keeps actual reminders and stages without duplicate messages or future evidence", () => {
	const proof: ReportEvent = { ...entry, id: 2, actor: "resident", kind: "evidence", media_url: "before.jpg" };
	const fix = { ...entry, id: 3, kind: "fixed", media_url: "fix.jpg" };
	const dispute = { ...proof, id: 4, kind: "reopened", media_url: "dispute.jpg" };
	const repair = { ...fix, id: 5, media_url: "second-fix.jpg" };
	const events = [proof, fix, dispute, repair];
	assert.deepEqual(evidenceAt(events.slice(0, 1)), [proof]);
	assert.deepEqual(evidenceAt(events.slice(0, 2)), [proof, fix]);
	assert.deepEqual(evidenceAt(events.slice(0, 3)), [fix, dispute]);
	assert.deepEqual(evidenceAt(events), [dispute, repair]);
	assert.deepEqual(reportMoments(["filed", "routed", "notified", "replied", "merged", "chased", "in_progress", "in_progress", "fixed", "reopened"]
		.map(kind => ({ ...entry, kind }))).map(e => e.kind), ["filed", "routed", "merged", "chased", "in_progress", "in_progress", "fixed", "reopened"]);
	assert.deepEqual(reportMoments([]), []);
});

test("QA TEST survives paraphrasing without publishing private text", () => {
	const original = "QA TEST — blocked drain, private details";
	const input = { summary: "Blocked drain", raw_text: "blocked drain" };
	assert.deepEqual(reportText(input, original), { summary: "QA TEST — Blocked drain", raw_text: original });
	assert.equal(reportText(input, "blocked drain"), input);
	const saved = reportText({ ...input, summary: "QA TEST: " + "a".repeat(110) }, original);
	assert.equal(saved.summary.length, 120);
	assert.equal(saved.summary.match(/QA TEST/g)?.length, 1);
});
