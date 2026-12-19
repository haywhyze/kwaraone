import { pinNames } from "./junction-names.generated.ts";

// Many forks share a landmark. Labels are for people, never routing keys.
// Use a bearing rather than implying that a distant reference is nearby.
const directions = {
	north: ["north of", "ní àríwá"],
	south: ["south of", "ní gúúsù"],
	east: ["east of", "ní ìlà oòrùn"],
	west: ["west of", "ní ìwọ̀ oòrùn"],
} as const;
const code = /^J\d+$/i;
export function junctionLabel(name: string, yo = false, inSentence = false): string {
	if (!code.test(name)) return name;
	const pin = pinNames[name.toUpperCase()];
	if (!pin) return yo ? "ikoríta yẹn" : "that junction";
	const [place, metres, side] = pin;
	if (!side) return place;
	const relation = metres <= 750 ? (yo ? "tó sún mọ́" : "near") : directions[side][yo ? 1 : 0];
	if (yo) return `${inSentence ? "ikoríta" : "Ikoríta"} ${relation} ${place}`;
	if (inSentence) return `the junction ${relation} ${place}`;
	return `${relation[0]!.toUpperCase()}${relation.slice(1)} ${place}`;
}

// The original text remains available to the request parser, including on
// follow-ups. Only replace standalone junction references in displayed text.
export function readableJunctions(text: string, yo = false) {
	return text.replace(/\bJ\d{6,}\b/gi, value => junctionLabel(value, yo, true));
}
