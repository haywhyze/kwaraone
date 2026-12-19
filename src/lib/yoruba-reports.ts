import type { ReportStatus } from "./report-lifecycle";

export const REPORT_CATEGORIES = ["road", "drainage", "waste", "power", "water", "security", "other"] as const;
type Category = typeof REPORT_CATEGORIES[number];

const categories: Record<Category, string> = {
	road: "ọ̀nà",
	drainage: "ọ̀nà omi",
	waste: "ìdọ̀tí",
	power: "iná mànàmáná",
	water: "omi",
	security: "ààbò",
	other: "ọ̀ràn mìíràn",
};

export function yorubaCategory(code: string) {
	return Object.hasOwn(categories, code) ? categories[code as Category] : categories.other;
}

export const yorubaStatus: Record<ReportStatus, string> = {
	new: "A ti kọ ìròyìn náà sílẹ̀",
	seen: "A ti gba ìròyìn náà",
	received: "A ti gba ìròyìn náà",
	investigating: "A ń ṣèwádìí ọ̀ràn náà",
	confirmed: "Òṣìṣẹ́ tàbí aṣojú ti fìdí rẹ̀ múlẹ̀",
	in_progress: "Iṣẹ́ ń lọ lọ́wọ́",
	fixed: "A ti yanjú ìṣòro náà",
	reopened: "A tún ṣí ọ̀ràn náà",
};

// Keep the contact details in the guide. If the wording changes, point to
// the source instead of guessing which number or form to recommend.
export function yorubaPowerLine(guide: { where_to_go: string | null; source_url: string | null; checked_on: string | null }) {
	const contact = guide.where_to_go?.trim().match(/^IBEDC Customer Care on (\+?[\d -]+) or the complaint form at (\S+?)\.?$/i);
	const help = contact
		? `Fún ìṣòro iná mànàmáná, ẹ pe IBEDC lórí ${contact[1]} tàbí kí ẹ fi ẹ̀dùn ọkàn yín sílẹ̀ ní ${contact[2]}.`
		: "Fún ìṣòro iná mànàmáná, ẹ kàn sí IBEDC.";
	const checked = guide.checked_on ? `A ṣàyẹ̀wò rẹ̀ ní ${guide.checked_on}.` : "A kò mọ ọjọ́ àyẹ̀wò.";
	return `${help}\nOrísun: ${guide.source_url || "Ìtọ́sọ́nà KwaraOne"} · ${checked}`;
}
