// Run with node --no-warnings --test scripts/triage-test.ts
import assert from "node:assert/strict";
import test from "node:test";
import { DISCLAIMER_EN, DISCLAIMER_PCM, looksPidgin, triage } from "../src/lib/triage.ts";

const DANGER = [
	"My chest dey pain me well well",
	"I have chest pain since morning",
	"My pikin no fit breathe well",
	"She can't breathe",
	"He is having trouble breathing",
	"Blood dey rush from im leg, e no dey stop",
	"There is heavy bleeding after the fall",
	"My brother is having fits",
	"The baby get convulsion",
	"My mama faint for kitchen and she no dey wake",
	"He is unconscious",
	"My 3 months old baby has a very high fever",
	"Baby body dey hot well well",
	"My pikin get very high fever since two days",
	"His face don bend and he no fit talk",
	"My wife dey labour, water don break",
	"My son drink kerosene",
	"Snake bite my leg",
	"I want to kill myself",
	"Her lips are swelling and throat is closing",
	"Okada accident, bone don break",
];
const CLINIC = [
	"I have fever and headache since yesterday",
	"My pikin belle dey pain am",
	"I have a cough for two days, where should I go?",
	"Which clinic treats skin rashes?",
	"I no fit sleep and my body dey weak small",
	"Catarrh dey worry me",
	"My back dey pain me",
	"Which hall fit 300 people?",
];

for (const said of DANGER) test(`danger: ${said}`, () => assert.equal(triage(said).level, "emergency"));
for (const said of CLINIC) test(`clinic: ${said}`, () => assert.deepEqual(triage(said), { level: "clinic", signs: [] }));

test("Pidgin is recognised; plain English is not", () => {
	assert.equal(looksPidgin("My pikin belle dey pain am"), true);
	assert.equal(looksPidgin("I have fever and headache"), false);
});

test("the disclaimers promise no diagnosis, medicine or dose, in both languages", () => {
	for (const d of [DISCLAIMER_EN, DISCLAIMER_PCM]) assert.match(d, /doctor/i);
	assert.match(DISCLAIMER_EN, /never suggest a medicine or a dose/);
	assert.match(DISCLAIMER_PCM, /no dey recommend any medicine or dose/);
});
