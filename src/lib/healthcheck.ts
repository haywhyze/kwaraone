import "server-only";

import { findHealthPlaces } from "@/lib/health";
import { EMERGENCY_NUMBERS } from "@/lib/offices";
import { DISCLAIMER_EN, DISCLAIMER_PCM, WATCH_EN, WATCH_PCM, looksPidgin, triage } from "@/lib/triage";

// Job 'healthcheck': symptom sorting, never a diagnosis. The whole reply is written here, not by
// the model, so the wording stays fixed: danger signs get "call 112 now" and the nearest hospital
// or clinic; everything else gets "see a clinic" with nearby options. Places come from the
// pharmacy / clinic finder's OpenStreetMap rows (lib/health.ts). No medicine, no dose, no cause.

type Place = { name: string; kind: string; distance_km: number; near?: string | null; street?: string };
export type HealthCheckInput = { symptoms: string; area?: string; said?: string };
export type HealthCheckResult = { data: Record<string, unknown>; reply: string };

async function near(query: string, area: string | undefined): Promise<{ places: Place[]; area: string | null; source: string | null }> {
	// Only an area the person gave: guessing one from a sentence about symptoms picks wrong places.
	if (!area) return { places: [], area: null, source: null };
	const found = await findHealthPlaces({ query, area });
	const d = found.data as { found?: boolean; area?: string; places?: Place[]; say?: string };
	return { places: d.found ? (d.places ?? []) : [], area: d.area ?? null, source: d.say ?? null };
}

const line = (p: Place) => `- ${p.name}, ${p.kind}, ${p.distance_km} km away${p.street ? `, ${p.street}` : p.near ? `, near ${p.near}` : ""}`;

export async function healthCheck(input: HealthCheckInput): Promise<HealthCheckResult> {
	const said = [input.symptoms, input.said].filter(Boolean).join(" ");
	const { level, signs } = triage(said);
	const pidgin = looksPidgin(said);
	const n112 = EMERGENCY_NUMBERS[0]!;
	const emergency = level === "emergency";

	const [care, pharmacy] = await Promise.all([near(emergency ? "hospital" : "clinic", input.area), emergency ? null : near("pharmacy", input.area)]);
	const places = care.places.slice(0, 3);
	const chemist = pharmacy?.places[0];
	const area = care.area ?? pharmacy?.area ?? null;
	const parts: string[] = [];

	if (emergency) {
		parts.push(
			pidgin
				? "This one fit be emergency. Abeg call 112 now now, or carry the person go the nearest hospital sharp sharp. No wait."
				: "This could be an emergency. Call 112 now, or go to the nearest hospital straight away. Don't wait.",
		);
		if (places.length) parts.push(`${pidgin ? `Hospital wey near ${area}` : `Nearest hospitals to ${area}`}:\n${places.map(line).join("\n")}`);
		else parts.push(pidgin ? "After you call 112, tell me your area for Ilorin make I show you the nearest hospital." : "After you call 112, tell me your area in Ilorin and I'll show the nearest hospital.");
	} else {
		parts.push(
			pidgin
				? "Sorry say body no dey do you well. I no fit tell you wetin dey cause am, but e good make you go clinic make health worker check you."
				: "Sorry you're not feeling well. I can't tell you what is causing it, but it is best to see a clinic so a health worker can check you.",
		);
		if (places.length) {
			parts.push(`${pidgin ? `Clinic and hospital wey near ${area}` : `Clinics and hospitals near ${area}`}:\n${places.map(line).join("\n")}`);
			if (chemist) parts.push(`${pidgin ? "Pharmacy wey near pass" : "Nearest pharmacy"}:\n${line(chemist)}`);
		} else {
			parts.push(pidgin ? "Which area for Ilorin you dey? I go show you clinic wey near you." : "Which area of Ilorin are you in? I'll show clinics near you.");
		}
		parts.push(pidgin ? WATCH_PCM : WATCH_EN);
	}

	// The disclaimer is always given in both languages, the person's own first.
	parts.push(pidgin ? `${DISCLAIMER_PCM}\n${DISCLAIMER_EN}` : `${DISCLAIMER_EN}\n${DISCLAIMER_PCM}`);
	const sources = [
		places.length || chemist ? `${care.source ?? pharmacy?.source ?? ""} KwaraOne hasn't visited these places.`.trim() : "",
		`Emergency number 112: source ${n112.source_url}, checked ${n112.checked_on}.`,
	].filter(Boolean);
	parts.push(sources.join("\n"));
	const reply = parts.join("\n\n");

	return {
		reply,
		data: {
			ok: true,
			level,
			...(signs.length ? { danger_signs_heard: signs } : {}),
			area,
			reply,
			message:
				"Give the reply text exactly as written, with nothing added before or after. Never name an illness or a cause, never name or suggest a medicine, herb, dose or home treatment, and never say it is not serious. If they ask for a medicine, say KwaraOne can't suggest one and a pharmacist or clinic can.",
		},
	};
}
