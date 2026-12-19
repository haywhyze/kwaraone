import "server-only";

import { matchArea } from "@/lib/areas";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Job 6: reach your representatives. Rows live in listings (job 'reps': title = name,
// area = constituency, attrs.office and attrs.lgas), loaded from supabase/seed/reps.csv
// (OrderPaper, July 2024). Matched by local government, or by an area's LGA. No State Assembly
// list yet. KwaraOne drafts a message to copy and never sends anything.

type RepRow = {
	title: string;
	area: string | null;
	attrs: { office: string; constituency: string; lgas: string[]; source_date?: string };
	source: string | null;
};

export type RepsInput = { query: string; area?: string; said?: string };
export type RepsResult = { data: Record<string, unknown>; usedSample: boolean };

const LGAS = ["Ilorin West", "Ilorin East", "Ilorin South", "Asa"];
/** "ilorin west", "Ilorin-West", "IW LGA" -> the LGA as stored. */
function toLga(text: string): string | null {
	const t = text.toLowerCase().replace(/[-_]/g, " ");
	if (/\bilorin\s*west\b/.test(t)) return "Ilorin West";
	if (/\bilorin\s*east\b/.test(t)) return "Ilorin East";
	if (/\bilorin\s*south\b/.test(t)) return "Ilorin South";
	if (/\basa\b/.test(t)) return "Asa";
	return null;
}

/** Which office they asked about. */
function toOffice(text: string): "senate" | "house" | "assembly" | null {
	const t = text.toLowerCase();
	if (/\b(state )?(house of )?assembly\b|\bkwha\b|\bmha\b|\blawmaker for (my )?(ward|state)\b/.test(t)) return "assembly";
	if (/\bsenat(e|or)\b/.test(t)) return "senate";
	if (/\b(house of reps?|house of representatives|reps?|member of the house|federal rep)\b/.test(t)) return "house";
	return null;
}

const wantsDraft = (text: string) => /\b(write|draft|message|letter|complain|petition|tell (am|him|her)|reach)\b/i.test(text);

/** Ilorin's centre. An area within this distance is in one of Kwara Central's LGAs. */
const ILORIN = { lat: 8.4966, lng: 4.5421 };
const INSIDE_ILORIN_KM = 15;
function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
	const r = Math.PI / 180;
	const x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r);
	const y = (b.lat - a.lat) * r;
	return Math.sqrt(x * x + y * y) * 6371;
}

function sayLine(rows: RepRow[]): string {
	const sources = [...new Set(rows.map((r) => `${r.source ?? "unknown"}, ${r.attrs.source_date ?? "undated"}`))].join("; ");
	return `Source: ${sources}. Confirm against official Senate, House or INEC records.`;
}

function view(r: RepRow) {
	return { office: r.attrs.office, name: r.title, constituency: r.attrs.constituency, covers: r.attrs.lgas.join(", ") };
}

async function logDemand(text: string) {
	const { error } = await createSupabaseAdminClient().from("demand").insert({ job: "reps", text: text.slice(0, 500) });
	if (error) console.error("reps: log demand failed", error.message);
}

const NO_ASSEMBLY =
	"KwaraOne doesn't have the Kwara State House of Assembly list yet, so it can't name a state assembly member. Say so plainly; don't guess a name.";
const DRAFT =
	"They want to write: draft a polite message of 3 to 5 sentences they can copy, addressed to the member by title and name, saying who they are (their area), the problem and what they ask for. Say KwaraOne doesn't send it and has no contact details for the member.";

export async function lookupReps(input: RepsInput): Promise<RepsResult> {
	const text = [input.query, input.area, input.said].filter(Boolean).join(" ");
	const office = toOffice(text);
	const draft = wantsDraft(text);

	let lga = toLga(input.area ?? "") ?? toLga(input.query) ?? toLga(input.said ?? "");
	let place: string | null = null;
	let inIlorin = Boolean(lga);
	if (!lga) {
		const area = (input.area ? await matchArea(input.area) : null) ?? (await matchArea(input.query)) ?? (input.said ? await matchArea(input.said) : null);
		if (area) {
			place = area.name;
			lga = area.lga && LGAS.includes(area.lga) ? area.lga : null;
			inIlorin = Boolean(lga) || (area.lat != null && area.lng != null && km(ILORIN, { lat: area.lat, lng: area.lng }) <= INSIDE_ILORIN_KM);
		}
	}

	const supabase = await createSupabaseServerClient();
	const { data, error } = await supabase.from("listings").select("title, area, attrs, source").eq("job", "reps");
	if (error) throw error;
	const rows = (data ?? []) as RepRow[];
	const senator = rows.find((r) => r.attrs.office === "Senator");
	const house = lga ? rows.find((r) => r.attrs.office === "House of Representatives" && r.attrs.lgas.includes(lga)) : undefined;

	if (!lga && !place) {
		return {
			data: { ok: true, found: false, ...(office === "assembly" ? { assembly: NO_ASSEMBLY } : {}), message: "Ask which local government (Ilorin West, Ilorin East, Ilorin South or Asa) or which area they live in." },
			usedSample: false,
		};
	}
	if (!inIlorin) {
		await logDemand(input.said || input.query);
		return {
			data: {
				ok: true,
				found: false,
				area: place,
				demand_logged: true,
				message: `KwaraOne only has the members for Ilorin's local governments (Kwara Central) so far, not for ${place}. Say so plainly. Demand is already logged; don't call log_demand.`,
			},
			usedSample: false,
		};
	}

	// People asking for their State Assembly member: record it, so the team knows the list is wanted.
	if (office === "assembly") await logDemand(input.said || input.query);

	// Everyone in Ilorin has both: the member they asked about comes first, the other follows.
	const members = [
		...(office !== "senate" && house ? [house] : []),
		...(senator ? [senator] : []),
		...(office === "senate" && house ? [house] : []),
	];
	// For "assembly", give the federal members as what KwaraOne does have, after saying there's no state list.
	const shown = office === "assembly" ? [house, senator].filter((r): r is RepRow => Boolean(r)) : members;

	return {
		data: {
			ok: true,
			found: shown.length > 0,
			...(place ? { area: place } : {}),
			local_government: lga ?? "not known for this area",
			members: shown.map(view),
			...(office === "assembly" ? { assembly: NO_ASSEMBLY } : {}),
			...(!lga && office !== "senate" ? { house_member: `The local government for ${place} isn't on file, so the House of Representatives member can't be matched. Ask which local government it is (Ilorin West, Ilorin East, Ilorin South or Asa).` } : {}),
			message: [
				office === "assembly"
					? "Start by saying there's no State Assembly list yet (their request is logged; don't call log_demand); then give the federal members below as the ones KwaraOne has."
					: "Name the member they asked about first, with office and constituency, then the other member as also representing them. If they asked only about writing to one member, draft only to that one.",
				draft ? DRAFT : "Offer to draft a short message they can copy.",
				"Only use names from members. Never write a source, a date or 'confirm against' line yourself: the exact line is added to the end of your reply.",
			].join(" "),
			...(shown.length ? { say: sayLine(shown) } : {}),
		},
		usedSample: false,
	};
}
