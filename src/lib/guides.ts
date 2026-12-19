import "server-only";

import { sayLine } from "@/lib/sample-label";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// Job 5: government how-tos. Guides live in public.guides (job 'howto'), written from the official
// pages in supabase/seed/guides.csv. Job 15 (farming tips, job 'farmtips') uses the same matcher,
// with guides from official extension pages in supabase/seed/farmtips.csv. The blood donation guide
// (job 'blooddonors', supabase/seed/blood.csv, from the National Blood Service Agency and WHO) does too,
// and so does electricity help (job 'power', supabase/seed/power.csv, from IBEDC and NERC pages), and the four
// government guides in supabase/seed/gov4.csv (pension, tax, landdocs, voterreg). A question matches the guide whose keywords (English and
// Pidgin) it contains; the most specific match wins ("NIN for my pikin" beats plain "NIN").

export type GuideResult = { data: Record<string, unknown>; usedSample: boolean };

type Guide = {
	topic: string;
	keywords: string[];
	steps: string[];
	cost: string | null;
	where_to_go: string | null;
	source_url: string | null;
	checked_on: string | null;
	note: string | null;
};

const MAX_STEPS = 6;

/** Lower-case words, apostrophes dropped ("driver's" -> "drivers"), a plural "s" trimmed off longer words. */
function words(text: string): string[] {
	return text
		.toLowerCase()
		.replace(/['’]/g, "")
		.replace(/[^a-z0-9]+/g, " ")
		.split(" ")
		.filter(Boolean)
		.map((w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w));
}

/** Each keyword whose words all appear in the question scores its word count; the best guide wins. */
export function bestGuide<T extends { keywords: string[] }>(question: string, guides: T[]): T | null {
	const asked = new Set(words(question));
	let best: { guide: T; score: number } | null = null;
	for (const guide of guides) {
		let score = 0;
		for (const k of guide.keywords) {
			const kw = words(k);
			if (kw.length && kw.every((w) => asked.has(w))) score += kw.length;
		}
		if (score > 0 && (!best || score > best.score)) best = { guide, score };
	}
	return best?.guide ?? null;
}

export const NEEDS_BLOOD_LINE = "KwaraOne can't find blood or donors. Ask the hospital treating the patient what to do.";

/** Someone looking for blood or a donor, as opposed to someone who wants to give. */
export function needsBlood(text: string): boolean {
	const t = text.toLowerCase();
	if (/\b(i (want|wan|wish|fit|can|go) (to )?(donate|give)|can i (donate|give)|how (often|to|do i|i go)|who (can|fit) (donate|give))\b/.test(t)) return false;
	return /\b(need|needs|urgent\w*|looking for|find|get|any|where)\b.*\b(blood|donors?|pints?)\b|\b(blood|donors?|pints?)\b.*\b(needed|urgent\w*|wanted)\b|\b(a|b|ab|o) ?(\+|-|positive|negative|pos|neg)\b/.test(t);
}

async function logDemand(text: string, job: string) {
	const { error } = await createSupabaseAdminClient().from("demand").insert({ job, text: text.slice(0, 500) });
	if (error) console.error(`${job}: log demand failed`, error.message);
}

/**
 * For a filed report about electricity: who actually handles it. Power faults go to the distribution
 * company (IBEDC), not a government office, so the report reply carries this line from the outage guide.
 */
export async function powerReportLine(yoruba = false): Promise<string | null> {
	const { data, error } = await createSupabaseAdminClient()
		.from("guides")
		.select("topic, keywords, where_to_go, source_url, checked_on")
		.eq("job", "power");
	if (error) {
		console.error("power: guide line failed", error.message);
		return null;
	}
	const guide = bestGuide("report outage", (data ?? []) as Pick<Guide, "topic" | "keywords" | "where_to_go" | "source_url" | "checked_on">[]);
	if (!guide?.where_to_go) return null;
	if (yoruba) return `Fún ìṣòro iná mànàmáná, ẹ kàn sí IBEDC. ${guide.where_to_go}\nOrísun: ${guide.source_url} · A ṣàyẹ̀wò rẹ̀ ní ${guide.checked_on}.`;
	return `For a power outage or electrical fault, IBEDC (the power company) is the one to tell: ${guide.where_to_go} Ask "who do I tell about no light?" for the steps.\n${sayLine("guide", { is_sample: false, source: guide.source_url, observed_on: guide.checked_on })}`;
}

/** Government guide jobs written only from official pages (supabase/seed/gov4.csv): each has its own extra rule. */
const GOV_RULES: Record<string, string> = {
	pension: "Never say whether a pension was paid, why it stopped or when it will be paid: KwaraOne can't see that.",
	tax: "Never name a form number, a deadline, a tax rate or an amount to pay that the guide doesn't give. Never ask for or repeat a TIN, BVN or any ID number, and never take a payment.",
	landdocs: "KwaraOne has no status lookup: never state, guess or hint at the status of any land document, and never give a processing time or a fee amount. Never ask for or repeat a file or C of O number.",
	voterreg: "Procedure only: say nothing about any party, candidate or who to vote for, even if asked. Give a date only if the guide gives it, in the guide's words; otherwise say INEC's pages don't give it and point to INEC.",
};
/** Nigerian Pidgin markers, so a Pidgin question gets a Pidgin reply. */
const isPidgin = (text: string) => /\b(wetin|abeg|dey|una|wan|fit|na|sef|abi|pikin|don|never|no be|make i|make we|i go|we go|how i go|how far)\b/i.test(text);

export type GuideJob = "howto" | "farmtips" | "blooddonors" | "power" | "pension" | "tax" | "landdocs" | "voterreg";
export const isGuideJob = (job: string): job is GuideJob => ["howto", "farmtips", "blooddonors", "power", ...Object.keys(GOV_RULES)].includes(job);

export async function askGuide(topic: string, job: GuideJob = "howto"): Promise<GuideResult> {
	const db = createSupabaseAdminClient();
	const { data, error } = await db
		.from("guides")
		.select("topic, keywords, steps, cost, where_to_go, source_url, checked_on, note")
		.eq("job", job);
	if (error) throw error;
	const guides = (data ?? []) as Guide[];
	if (job === "blooddonors" && needsBlood(topic)) {
		await logDemand(topic, job);
		return {
			data: {
				ok: true,
				found: false,
				demand_logged: true,
				say: NEEDS_BLOOD_LINE,
				message:
					"They need blood or a donor. Reply with exactly these words and nothing else: \"I'm sorry to hear that.\" The say line is added after it and says the rest. Do not mention 112, 199, 767 or any other phone number (KwaraOne only gives numbers it has checked, and it has none), any desk or ward, or anything from general knowledge. Demand is already logged; don't call log_demand.",
			},
			usedSample: false,
		};
	}
	const guide = bestGuide(topic, guides);
	if (!guide) {
		await logDemand(topic, job);
		return {
			data: {
				ok: true,
				found: false,
				guides_we_have: guides.map((g) => g.topic),
				demand_logged: true,
				message:
"No guide for this yet. Say so plainly, and name a few guides you do have. Demand is already logged; don't call log_demand.",
			},
			usedSample: false,
		};
	}
	return {
		data: {
			ok: true,
			found: true,
			topic: guide.topic,
			steps: guide.steps.slice(0, MAX_STEPS),
			cost: guide.cost ?? "The official page doesn't state a cost.",
			where_to_go: guide.where_to_go,
			...(guide.note ? { note: guide.note } : {}),
			say: sayLine("guide", { is_sample: false, source: guide.source_url, observed_on: guide.checked_on }),
			message:
				"Give the steps as a short numbered list (at most 6, as written), then cost and where to go in a line each. Don't write the source link or the date yourself: the say line carries them and is added for you. " +
				(job in GOV_RULES
					? `${isPidgin(topic) ? "IMPORTANT: the person wrote in Nigerian Pidgin, so every sentence of your reply must be in simple Nigerian Pidgin (for example: \"KwaraOne no fit see...\", \"Wetin you go do be this:\", \"The page no talk...\"). Translate the steps into Pidgin too; keep only names, links, numbers and addresses exactly as written. Do not reply in standard English." : "Reply in the language the person used."} Give only what the guide says: no step, name, phone number, address, date, fee, form or advice of your own (don't tell them to visit, call or bring anything the guide doesn't mention). You may give the phone numbers, links and addresses in the guide exactly as written, and no others. Where a step says a page could not be read or doesn't say something, tell them that plainly instead of filling the gap. ${GOV_RULES[job]} If there's a note, give it in one short line.`
					: job === "howto"
					? "Never ask for or repeat a NIN, BVN or any ID number, and never take a payment: point to the official place instead."
					: job === "power"
						? "Give only what the guide says: the steps as written, with no step, tip or advice of your own (for example, don't tell them not to pay or to ask for anything in writing unless a step says so). You may give the phone numbers, links and addresses in the guide exactly as written, and no others. Never ask for or repeat a meter number, account number, card or PIN, and never offer to buy a token or take a payment. Never say whether there is an outage, why, or when light will come back: KwaraOne can't see that. Don't offer to file a KwaraOne report for a home power problem unless they ask to report it. If there's a note, give it in one short line."
					: job === "blooddonors"
						? "Give only what the guide says; never add medical advice of your own, never say a person is fit to donate, and never say blood or a donor is available. Don't give any phone number. If there's a note, give it in one short line."
						: "Give only what the guide says; don't add advice, chemicals or doses of your own. If there's a note, give it in one short line."),
		},
		usedSample: false,
	};
}
