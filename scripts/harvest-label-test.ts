// Run with node --test scripts/harvest-label-test.ts
import assert from "node:assert/strict";
import test from "node:test";
import { fixLabelLines, sayAll, sayLine, type Sourced } from "../src/lib/sample-label.ts";

const sample: Sourced = { is_sample: true, source: "sample", observed_on: "2026-12-19" };
const farmer: Sourced = { is_sample: false, source: "KwaraOne", observed_on: "2026-12-18" };

test("yam samples from different dates get one sample-only label with the latest date", () => {
	const line = sayAll("listing", [sample, { ...sample, observed_on: "2026-12-18" }]);
	assert.equal(line, "All listings are sample data (source: sample, latest sample written 2026-12-19).");
	assert.equal(fixLabelLines(`Yam in Share.\n${line}`, [line]), `Yam in Share.\n\n${line}`);
});

test("farmer posts only show the latest posting date and verification status", () => {
	const line = sayAll("listing", [{ ...farmer, observed_on: "2026-12-17" }, farmer]);
	assert.match(line, /Posted by the farmers on KwaraOne.*2026-12-18.*has not checked/);
	assert.doesNotMatch(line, /sample|undated/i);
});

test("mixed results label samples and farmer posts with their own dates", () => {
	const line = sayAll("listing", [farmer, sample]);
	assert.match(line, /Listings marked \(sample\).*written 2026-12-19.*posted by farmers on KwaraOne.*2026-12-18/);
});

test("missing dates never produce a fictitious date or 'latest on undated'", () => {
	const line = sayAll("listing", [sample, { ...farmer, observed_on: null }]);
	assert.match(line, /posting date unknown/);
	assert.doesNotMatch(line, /latest on undated|2026-12-18/);
});

test("same-day samples are plural, single and empty results stay unchanged", () => {
	assert.match(sayAll("listing", [sample, sample]), /^All listings are sample data/);
	for (const row of [sample, farmer]) assert.equal(sayAll("listing", [row]), sayLine("listing", row));
	assert.equal(sayAll("listing", []), "");
});
