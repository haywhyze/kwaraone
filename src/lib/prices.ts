import "server-only";

import { matchArea, normalise } from "@/lib/areas";
import { sayAll } from "@/lib/sample-label";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Job 3: food prices at Ilorin markets. Rows live in listings (job 'prices': title = item,
// area = market, unit as sold), loaded from supabase/seed/prices.csv. Units are never converted:
// a derica and a 50kg bag are different things to buy, and we have no stated basis to convert.

type PriceRow = {
	title: string;
	area: string | null;
	price_min: number | null;
	price_max: number | null;
	unit: string | null;
	source: string | null;
	observed_on: string | null;
	is_sample: boolean;
};

export type PriceInput = { query: string; area?: string; unit?: string };
export type PriceResult = { data: Record<string, unknown>; usedSample: boolean };

/** Everyday names, in English, Pidgin and Yoruba, for each item as stored. */
const ITEM_NAMES: Record<string, string[]> = {
	rice: ["rice", "iresi", "ofada"],
	beans: ["beans", "bean", "ewa", "oloyin", "honey beans", "brown beans"],
	garri: ["garri", "gari", "white garri", "yellow garri", "ijebu garri"],
	yam: ["yam", "yams", "isu", "tuber"],
	maize: ["maize", "corn", "agbado"],
	"palm oil": ["palm oil", "red oil", "epo pupa", "epo"],
	eggs: ["egg", "eggs", "eyin", "crate of eggs", "crate"],
	tomatoes: ["tomato", "tomatoes", "tomatoe", "tomati", "tomato basket"],
	onions: ["onion", "onions", "alubosa"],
	pepper: ["pepper", "rodo", "ata rodo", "tatashe", "ata"],
	"cooking oil": ["cooking oil", "vegetable oil", "groundnut oil", "veg oil", "oil keg"],
	"wheat flour": ["flour", "wheat flour", "baking flour"],
};

/** Units as people say them -> the unit as stored (sold). */
const UNIT_NAMES: [RegExp, string][] = [
	[/\b(100 ?kg)\b/, "100kg bag"],
	[/\b(25 ?kg)\b/, "25kg bag"],
	[/\b(keg|jerrycan|jerry can|25 ?litres?)\b/, "25-litre keg"],
	[/\b(50 ?kg|bag|sack)\b/, "50kg bag"],
	[/\b(derica|derika|cup|milk tin)\b/, "derica"],
	[/\b(mudu|tiya)\b/, "mudu"],
	[/\b(paint|paint bucket|bucket|congo)\b/, "paint bucket"],
	[/\b(crate|tray)\b/, "crate (30 eggs)"],
	[/\b(tuber)\b/, "tuber (medium)"],
	[/\b(litre|liter|bottle)\b/, "litre"],
	[/\b(basket)\b/, "basket"],
];

const naira = (n: number | null) => (n == null ? "?" : `₦${Number(n).toLocaleString("en-NG")}`);

export function toItem(text: string): string | null {
	const t = ` ${normalise(text)} `;
	let best: { item: string; len: number } | null = null;
	for (const [item, names] of Object.entries(ITEM_NAMES)) {
		for (const n of names) {
			if (t.includes(` ${normalise(n)} `) && (!best || n.length > best.len)) best = { item, len: n.length };
		}
	}
	return best?.item ?? null;
}

export function toUnit(text: string | undefined): string | null {
	const t = normalise(text ?? "");
	return UNIT_NAMES.find(([re]) => re.test(t))?.[1] ?? null;
}

async function logDemand(text: string) {
	const { error } = await createSupabaseAdminClient().from("demand").insert({ job: "prices", text: text.slice(0, 500) });
	if (error) console.error("prices: log demand failed", error.message);
}

/**
 * Prices for the agent. When every row has the same label line, it comes once as `say` (to end the
 * reply with); otherwise each row carries its own.
 */
function present(rows: PriceRow[]) {
	return {
		prices: rows.map(shape),
		say: sayAll("price", rows),
	};
}

/**
 * A published price for Ilorin or Kwara as a whole (a survey of several markets, a state average)
 * rather than one market: it is shown with an answer about any one market, marked as such.
 */
const cityWide = (r: PriceRow) => !r.is_sample && /^(Ilorin|Kwara)\b/.test(r.area ?? "");

function shape(r: PriceRow) {
	return {
		item: r.title,
		market: r.area,
		...(r.is_sample ? {} : { published: `${r.source ?? "source unknown"}, ${r.observed_on ?? "undated"}` }),
		price: r.price_min === r.price_max ? naira(r.price_min) : `${naira(r.price_min)}–${naira(r.price_max)}`,
		unit: r.unit,
		date: r.observed_on,
		is_sample: r.is_sample,
	};
}

export async function lookupPrice(input: PriceInput): Promise<PriceResult> {
	const asked = [input.query, input.area].filter(Boolean).join(" at ");
	const item = toItem(input.query) ?? toItem(`${input.query} ${input.unit ?? ""}`);
	const unit = toUnit(input.unit) ?? toUnit(input.query);

	const supabase = await createSupabaseServerClient();
	const { data, error } = await supabase
		.from("listings")
		.select("title, area, price_min, price_max, unit, source, observed_on, is_sample")
		.eq("job", "prices")
		.order("observed_on", { ascending: false, nullsFirst: false });
	if (error) throw error;
	const rows = (data ?? []) as PriceRow[];
	const markets = [...new Set(rows.filter((r) => !cityWide(r)).map((r) => r.area).filter((m): m is string => Boolean(m)))];

	if (!item || !rows.some((r) => r.title === item)) {
		await logDemand(asked);
		return {
			data: {
				ok: true,
				found: false,
				demand_logged: true,
				items_we_have: Object.keys(ITEM_NAMES),
				message: `No price data for "${input.query}" yet. Say so plainly. Demand is already logged; don't call log_demand.`,
			},
			usedSample: false,
		};
	}

	let market: string | null = null;
	if (input.area) {
		const area = await matchArea(input.area);
		market = area && markets.some((m) => normalise(m) === normalise(area.name)) ? area.name : null;
		if (!market) {
			await logDemand(asked);
			const elsewhere = rows.filter((r) => r.title === item).sort((a, b) => (a.price_min ?? 0) - (b.price_min ?? 0));
			return {
				data: {
					ok: true,
					found: false,
					market_asked: input.area,
					markets_we_have: markets,
					demand_logged: true,
					other_markets: present(elsewhere),
					message: `No ${item} prices for ${area?.name ?? input.area} yet. Say so plainly first, then you may give the other markets below as other markets, with the say line word for word. Demand is already logged; don't call log_demand.`,
				},
				usedSample: elsewhere.some((r) => r.is_sample),
			};
		}
	}

	const forItem = rows.filter((r) => r.title === item && (!market || r.area === market || cityWide(r)));
	const inUnit = unit ? forItem.filter((r) => r.unit === unit || (r.unit ?? "").includes(unit)) : forItem;
	const shown = (inUnit.length ? inUnit : forItem).sort((a, b) => (a.price_min ?? 0) - (b.price_min ?? 0));
	const unitMissing = Boolean(unit && !inUnit.length);

	return {
		data: {
			ok: true,
			found: true,
			item,
			market: market ?? "all markets, cheapest first",
			...present(shown),
			...(unitMissing ? { unit_note: `No ${item} price per ${unit}. The prices below are in the units they are sold in; don't convert them.` } : {}),
			message:
				"For each price give the item, price, unit as sold and market (a market starting Ilorin or Kwara is a citywide or state figure: say so). When some prices are sample and some published, put (sample) after each sample price. Never call a sample price checked, and give no date beside a price: the say line carries the dates. End with the say line word for word, once (or each price's own say line if they differ). Never convert between units (derica, mudu, paint bucket, bag) or work out a price for another quantity.",
		},
		usedSample: shown.some((r) => r.is_sample),
	};
}
