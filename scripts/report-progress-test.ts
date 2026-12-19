// Run with node --test scripts/report-progress-test.ts
import assert from "node:assert/strict";
import test from "node:test";
import { progressLabel, validStage, type ReportEvent } from "../src/lib/report-lifecycle.ts";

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
