import "server-only";

import { loadAreas, normalise, findArea, findPlaceMention, type Area } from "@/lib/areas";
import { loadPlaces, type Place } from "@/lib/places";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// Post-and-find jobs built on the harvest pattern (Job 4): a listing is a row in listings with a
// map pin from its area; a phone number goes to listing_private only if the person typed it, and is
// returned only to someone searching that job. Posting needs a one-line confirmation first.
// Each job is a config below: the job board ('jobs'), buy and sell ('buysell') and rent ('rent').

export type ClassifiedResult = { data: Record<string, unknown>; usedSample: boolean };
export type ClassifiedContext = { residentSession: string; userText: string };

type Field = { key: string; label: string; required: boolean; ask: string };
type Fields = Record<string, string>;

type Config = {
	job: string;
	noun: string;
	nouns: string;
	poster: string;
	posters: string;
	/** Public fields, in the order they are asked for. Phone is separate and never public. */
	fields: Field[];
	titleKey: string;
	/** Field holding a naira amount: stored as price_min/price_max for "under 300k" searches. */
	priceKey?: string;
	priceRequired?: boolean;
	/** unit for the listings row, e.g. "per year". */
	priceUnit?: string;
	/** How far from the place asked about still counts as near. */
	nearKm: number;
	/** Everyday words -> one search word. Longer phrases are replaced first. */
	synonyms: Record<string, string[]>;
	/** Words that say what kind of request it is, not what's wanted ("work", "rent", "sell"). */
	generic: string[];
	/** One line describing a listing, for the confirmation and for results. */
	describe: (f: Fields, area: string) => string;
	/** Added after the label line on every reply about this job, posts included (rent: inspect before paying). */
	reminder?: string;
	/** Added after the label line on search results only. */
	searchWarning?: string;
	resultHint: string;
	/** Tidies posted fields before saving (lost and found: lost/found, dates, no ID numbers). */
	clean?: (f: Fields) => { fields: Fields; note?: string };
};

const COMMON_STOP = `a an the i me my we our you your am is are be dey de don na for in at on to of near around inside
ilorin kwara any some there get find need want wan looking look search abeg pls please who where which what how
much and or with this that one person people someone somebody fit go come make e o oh una`.split(/\s+/);

// ---- Job board ----

const JOBS: Config = {
	job: "jobs",
	noun: "job",
	nouns: "jobs",
	poster: "employer",
	posters: "employers",
	fields: [
		{ key: "title", label: "Job title", required: true, ask: "the job (e.g. sales girl, driver)" },
		{ key: "employer", label: "Employer", required: true, ask: "the employer or shop name" },
		{ key: "area", label: "Area", required: true, ask: "where the work is" },
		{ key: "pay", label: "Pay", required: false, ask: "the pay" },
		{ key: "how_to_apply", label: "How to apply", required: true, ask: "how people should apply (e.g. walk in and ask for the manager)" },
	],
	titleKey: "title",
	priceKey: "pay",
	nearKm: 20,
	synonyms: {
		sales: ["sales girl", "sales boy", "salesgirl", "salesboy", "sales person", "salesperson", "sales rep", "sales attendant", "shop attendant", "shop girl", "shop boy", "sales"],
		driver: ["driver", "driving", "drive"],
		teacher: ["teacher", "teaching", "lesson teacher", "tutor"],
		cook: ["cook", "chef", "caterer", "cooking"],
		cashier: ["cashier", "pos attendant", "pos operator"],
		security: ["security guard", "security", "gateman", "gate man", "guard", "watchman", "night guard"],
		cleaner: ["cleaner", "cleaning", "housekeeper"],
		nanny: ["nanny", "house help", "househelp", "maid"],
		rider: ["dispatch rider", "delivery rider", "dispatch", "delivery", "rider"],
		apprentice: ["apprentice", "apprenticeship", "learn work", "learn handwork"],
		tailor: ["tailor", "tailoring", "fashion designer", "sewing"],
		receptionist: ["receptionist", "front desk"],
		farmhand: ["farm hand", "farmhand", "farm work", "farm labourer", "farm labour", "labourer", "farm"],
	},
	generic: ["work", "job", "jobs", "vacancy", "vacancies", "opening", "openings", "hiring", "employ", "employment", "hire", "staff", "worker", "workers", "available", "shop", "business", "company"],
	describe: (f, area) => `${f.title} at ${f.employer}, ${area}${f.pay ? `, pay ${f.pay}` : ""}. How to apply: ${f.how_to_apply}`,
	searchWarning: "Never pay money to apply for a job or to get one.",
	resultHint: "For each: job, employer, area, pay if given, how to apply, and phone only if given. End with the say line word for word; don't add your own warning.",
};

// ---- Buy and sell ----

const BUYSELL: Config = {
	job: "buysell",
	noun: "item",
	nouns: "items",
	poster: "seller",
	posters: "sellers",
	fields: [
		{ key: "item", label: "Item", required: true, ask: "what they're selling" },
		{ key: "condition", label: "Condition", required: false, ask: "new or used" },
		{ key: "area", label: "Area", required: true, ask: "where it is" },
		{ key: "price", label: "Price", required: false, ask: "the price" },
		{ key: "contact_name", label: "Contact name", required: true, ask: "a name buyers can ask for" },
	],
	titleKey: "item",
	priceKey: "price",
	nearKm: 15,
	synonyms: {
		phone: ["phone", "handset", "smartphone", "android", "iphone", "tecno", "infinix", "itel", "samsung", "galaxy", "nokia"],
		fridge: ["fridge", "refrigerator", "freezer", "deep freezer"],
		generator: ["generator", "gen", "genset"],
		tv: ["tv", "television", "telly", "led tv", "flat screen"],
		laptop: ["laptop", "computer", "notebook", "pc"],
		cooker: ["gas cooker", "cooker", "gas cylinder", "stove", "burner", "burners"],
		fan: ["standing fan", "ceiling fan", "fan"],
		sofa: ["sofa", "couch", "settee", "chair", "chairs"],
		motorcycle: ["motorcycle", "motorbike", "okada", "bajaj", "bike"],
		mattress: ["mattress", "foam", "bed"],
	},
	generic: ["sell", "selling", "seller", "sellers", "buy", "buying", "buyer", "sale", "sales", "used", "new", "fairly", "second", "hand", "secondhand", "tokunbo", "cheap", "brand", "item", "items", "thing", "things", "price", "how", "much"],
	describe: (f, area) => `${f.item}${f.condition ? ` (${f.condition})` : ""} in ${area}, ${f.price ? f.price : "price not given"}, contact ${f.contact_name}`,
	searchWarning: "KwaraOne doesn't handle payment or delivery: meet in a public place and see the item before you pay.",
	resultHint: "For each: item, condition, area, price if given, contact name, and phone only if given. End with the say line word for word; don't add your own warning.",
};

// ---- Rent ----

const RENT: Config = {
	job: "rent",
	noun: "place",
	nouns: "places",
	poster: "landlord or agent",
	posters: "landlords and agents",
	fields: [
		{ key: "rooms", label: "Rooms", required: true, ask: "what kind of place (self-contain, room and parlour, 2-bedroom flat, shop)" },
		{ key: "area", label: "Area", required: true, ask: "the area" },
		{ key: "yearly_rent", label: "Yearly rent", required: true, ask: "the rent for one year" },
		{ key: "agent_fee", label: "Agent fee", required: false, ask: "the agent fee, if any" },
		{ key: "contact_name", label: "Contact name", required: true, ask: "a name people can ask for" },
	],
	titleKey: "rooms",
	priceKey: "yearly_rent",
	priceRequired: true,
	priceUnit: "per year",
	nearKm: 5,
	synonyms: {
		selfcontain: ["self contain", "self contained", "selfcontain", "self con", "selfcon", "studio", "bedsitter", "bed sitter"],
		roomparlour: ["room and parlour", "room and parlor", "room parlour", "room n parlour", "room and palour", "room & parlour"],
		miniflat: ["mini flat", "miniflat", "one bedroom flat", "1 bedroom flat", "one bedroom", "1 bedroom"],
		twobed: ["2 bedroom flat", "two bedroom flat", "2 bedroom", "two bedroom", "2 bed", "2bedroom"],
		threebed: ["3 bedroom flat", "three bedroom flat", "3 bedroom", "three bedroom", "3 bed", "3bedroom"],
		singleroom: ["single room", "face me i face you", "one room"],
		shop: ["shop", "store", "kiosk", "shop space"],
	},
	generic: ["rent", "renting", "rental", "let", "lease", "house", "houses", "home", "apartment", "accommodation", "place", "flat", "year", "yearly", "annum", "month", "agent", "fee", "landlord", "cheap", "available", "vacant", "naira", "under", "below", "less", "than", "budget", "max", "maximum"],
	describe: (f, area) => `${f.rooms} in ${area}, ${f.yearly_rent} a year${f.agent_fee ? `, agent fee ${f.agent_fee}` : ""}, contact ${f.contact_name}`,
	reminder: "Inspect the place and meet the landlord or agent in person before you pay anything.",
	resultHint:
		"For each: what kind of place, area, yearly rent, agent fee if given, contact name, and phone only if given. End with the say lines word for word; don't write your own reminder.",
};

// ---- Lost and found ----

const DAY_INDEX: Record<string, number> = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };

/** "yesterday", "today", "last Friday", "2 days ago" -> YYYY-MM-DD in Lagos; anything else kept as said. */
function lostDate(text: string): string {
	const t = text.toLowerCase();
	const base = new Date(`${today()}T12:00:00Z`);
	const back = (n: number) => new Date(base.getTime() - n * 86400000).toISOString().slice(0, 10);
	if (/\b(today|this morning|this afternoon|this evening|tonight)\b/.test(t)) return back(0);
	if (/\b(day before yesterday)\b/.test(t)) return back(2);
	if (/\b(yesterday|yestaday|last night)\b/.test(t)) return back(1);
	const ago = t.match(/\b(\d{1,2})\s*days?\s*ago\b/);
	if (ago) return back(Number(ago[1]));
	for (const [name, idx] of Object.entries(DAY_INDEX)) {
		if (t.includes(name)) {
			const diff = (base.getUTCDay() - idx + 7) % 7 || 7;
			return back(diff);
		}
	}
	return text;
}

/** Long digit runs (NIN, BVN, card or account numbers) never go into a lost-and-found post. */
const ID_NUMBER = /\b\d(?: ?\d){7,}\b/g;

const LOSTFOUND: Config = {
	job: "lostfound",
	noun: "post",
	nouns: "posts",
	poster: "resident",
	posters: "residents",
	fields: [
		{ key: "kind", label: "Lost or found", required: true, ask: "whether they lost it or found it" },
		{ key: "item", label: "Item", required: true, ask: "what the item is (colour or brand helps, never an ID number)" },
		{ key: "area", label: "Area", required: true, ask: "where it was lost or found" },
		{ key: "date", label: "Date", required: true, ask: "when (e.g. yesterday)" },
		{ key: "contact_name", label: "Contact name", required: true, ask: "a first name people can ask for" },
	],
	titleKey: "item",
	nearKm: 5,
	synonyms: {
		wallet: ["wallet", "purse", "money bag"],
		phone: ["phone", "handset", "smartphone", "android", "iphone", "tecno", "infinix", "itel", "samsung", "nokia", "mobile"],
		bag: ["handbag", "school bag", "backpack", "bag", "sack"],
		keys: ["car key", "house key", "keys", "key"],
		card: ["id card", "identity card", "national id", "nin slip", "voter card", "voters card", "pvc", "atm card", "debit card", "drivers licence", "driver licence", "card"],
		document: ["documents", "document", "certificate", "envelope", "file", "papers", "passport"],
		glasses: ["glasses", "spectacles", "specs"],
		umbrella: ["umbrella"],
		shoe: ["sandal", "sandals", "shoe", "shoes", "slippers"],
		laptop: ["laptop", "computer"],
	},
	generic: ["lost", "lose", "loss", "missing", "miss", "found", "find", "see", "seen", "drop", "dropped", "fall", "forget", "forgot", "left", "anybody", "anyone", "item", "thing", "my", "yesterday", "today", "keke", "bus", "okada", "inside", "post"],
	describe: (f, area) => `${f.kind === "found" ? "Found" : "Lost"}: ${f.item}, ${area}, ${f.date}, ask for ${f.contact_name}`,
	searchWarning: "Never pay anyone before you see the item, and meet in a public place. KwaraOne never asks for or shows ID numbers.",
	resultHint:
		"Each post has kind lost or found. Someone who lost something wants the found posts first; someone who found something wants the lost posts first. For each: lost or found, item, area, date, contact name, and phone only if given. Never ask for or repeat an ID, NIN, BVN, card or account number. If nothing matches what they lost, offer to post a lost notice. End with the say line word for word; don't add your own warning.",
	clean: (f) => {
		const out: Fields = {};
		let removed = false;
		for (const [k, v] of Object.entries(f)) {
			const stripped = (k === "date" ? v : v.replace(ID_NUMBER, () => {
				removed = true;
				return "";
			})).replace(/\s{2,}/g, " ").trim();
			if (stripped) out[k] = stripped;
		}
		if (out.kind) out.kind = /\bf(ou|i)nd/i.test(out.kind) ? "found" : /\b(lost|lose|loss|missing)\b/i.test(out.kind) ? "lost" : out.kind;
		if (out.date) out.date = lostDate(out.date);
		return { fields: out, ...(removed ? { note: "A long number (ID, card or account number) was left out: lost-and-found posts never carry ID numbers." } : {}) };
	},
};

const CONFIGS: Record<string, Config> = { jobs: JOBS, buysell: BUYSELL, rent: RENT, lostfound: LOSTFOUND };

export function isClassified(job: string): boolean {
	return job in CONFIGS;
}

// ---- Helpers ----

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());
const naira = (n: number) => `₦${Math.round(n).toLocaleString("en-NG")}`;

/** "₦40,000 a month" -> 40000, "300k" -> 300000, "1.2m" -> 1200000. */
export function parseNaira(text: string | undefined): number | null {
	if (!text) return null;
	const m = text.replace(/,/g, "").match(/(\d+(?:\.\d+)?)\s*(k|m|million|thousand)?\b/i);
	if (!m) return null;
	const mult = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6 }[m[2]?.toLowerCase() ?? ""] ?? 1;
	const n = Number(m[1]) * mult;
	return n > 0 ? Math.round(n) : null;
}

/** "under 300k", "below ₦50,000", "not more than 200k", "max 1m" -> the amount. */
function maxPrice(text: string): number | null {
	const m = text.replace(/,/g, "").match(/\b(?:under|below|less than|not more than|no more than|max(?:imum)?|within|budget(?: of| is)?|at most)\s*₦?\s*(\d+(?:\.\d+)?\s*(?:k|m|million|thousand)?)/i);
	return m ? parseNaira(m[1]) : null;
}

/** "30000 per month" -> "₦30,000 per month": an amount at the start is written in naira. */
function nairaText(text: string): string {
	const m = text.match(/^\s*(?:₦|n|ngn)?\s*(\d[\d,]*(?:\.\d+)?\s*(?:k|m|million|thousand)?)\b(?:\s*naira)?/i);
	const n = m ? parseNaira(m[1]) : null;
	return m && n ? `${naira(n)}${text.slice(m[0].length)}` : text;
}

const PHONE = /(?:\+?234|0)[\s-]?[789][01](?:[\s-]?\d){8}/g;

/** Take phone numbers out of free text; keep one only if it appears in the person's own messages. */
function pullPhones(fields: Fields, userText: string): { fields: Fields; phone: string | null; dropped: boolean } {
	const found: string[] = [];
	const clean = Object.fromEntries(
		Object.entries(fields).map(([k, v]) => [
			k,
			k === "phone"
				? v
				: v
						.replace(PHONE, (p) => {
							found.push(p);
							return "";
						})
						.replace(/\s{2,}/g, " ")
						.replace(/[\s,;:]+$/, "")
						.trim(),
		]),
	);
	if (clean.phone) found.unshift(clean.phone);
	delete clean.phone;
	const typed = userText.replace(/\D/g, "");
	const keep = found.map((p) => p.replace(/[^\d+]/g, "")).find((d) => d.replace(/\D/g, "").length >= 10 && typed.includes(d.replace(/\D/g, "")));
	return { fields: clean, phone: keep ?? null, dropped: found.length > 0 && !keep };
}

function metres(a: { lat: number | null; lng: number | null }, b: { lat: number | null; lng: number | null }): number {
	if (a.lat == null || a.lng == null || b.lat == null || b.lng == null) return Number.POSITIVE_INFINITY;
	const rad = Math.PI / 180;
	const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
	const y = (b.lat - a.lat) * rad;
	return Math.sqrt(x * x + y * y) * 6_371_000;
}

const ILORIN: Area = { name: "Ilorin", lga: null, lat: null, lng: null, kind: "area", aliases: [] };

/** The place a search names, "Ilorin" as the centre of the Ilorin areas, or null. */
function findPlace(text: string, areas: Area[], places: Place[]): Area | null {
	const area = findArea(text, areas, places);
	if (area) return area;
	if (!/\bilorin\b/i.test(text)) return null;
	const pts = areas.filter((a) => a.lga?.startsWith("Ilorin") && a.lat != null && a.lng != null);
	return { ...ILORIN, lat: pts.reduce((s, a) => s + a.lat!, 0) / pts.length, lng: pts.reduce((s, a) => s + a.lng!, 0) / pts.length };
}

/** Search words: synonyms folded to one word, plurals trimmed, area names and filler dropped. */
function searchWords(text: string, cfg: Config, areas: { name: string; aliases: string[] }[]): string[] {
	let t = ` ${normalise(text)} `;
	const pairs = Object.entries(cfg.synonyms)
		.flatMap(([word, list]) => list.map((v) => [normalise(v), word] as const))
		.sort((a, b) => b[0].length - a[0].length);
	for (const [v, word] of pairs) t = t.replaceAll(` ${v} `, ` ${word} `);
	const drop = new Set([...COMMON_STOP, ...cfg.generic, ...areas.flatMap((a) => [a.name, ...a.aliases].flatMap((n) => normalise(n).split(" ")))]);
	return [...new Set(t.split(" ").map((w) => (w.length > 3 && w.endsWith("s") && !(w in cfg.synonyms) ? w.slice(0, -1) : w)))].filter(
		(w) => w.length > 1 && !/^\d+k?$/.test(w) && !drop.has(w),
	);
}

function labelLine(cfg: Config, rows: { is_sample: boolean; observed_on: string | null }[]): string {
	const latest = (rs: typeof rows) => rs.map((r) => r.observed_on ?? "").sort().at(-1) || "undated";
	const samples = rows.filter((r) => r.is_sample);
	const others = rows.filter((r) => !r.is_sample);
	let line: string;
	if (!others.length) line = `${samples.length === 1 ? `This is a sample ${cfg.noun}` : `These are sample ${cfg.nouns}`}, not from real ${cfg.posters} (source: sample, written ${latest(samples)}).`;
	else if (!samples.length) line = `Posted by the ${others.length === 1 ? cfg.poster : cfg.posters} on KwaraOne, latest on ${latest(others)}; KwaraOne has not checked ${others.length === 1 ? "it" : "them"}.`;
	else
		line = `${cap(cfg.nouns)} marked (sample) are sample data, not from real ${cfg.posters} (written ${latest(samples)}); the others were posted by ${cfg.posters} on KwaraOne, latest on ${latest(others)}, and KwaraOne has not checked them.`;
	return [line, cfg.searchWarning, cfg.reminder].filter(Boolean).join("\n");
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

async function logDemand(job: string, text: string) {
	const { error } = await createSupabaseAdminClient().from("demand").insert({ job, text: text.slice(0, 500) });
	if (error) console.error(`${job}: log demand failed`, error.message);
}

// ---- Post ----

export async function postClassified(job: string, raw: Fields, confirmed: boolean, ctx: ClassifiedContext): Promise<ClassifiedResult> {
	const cfg = CONFIGS[job]!;
	const extra = cfg.reminder ? { say: cfg.reminder } : {};
	const trimmed = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, String(v ?? "").trim().slice(0, 300)]).filter(([, v]) => v));
	const pulled = pullPhones(trimmed, ctx.userText);
	const { phone, dropped } = pulled;
	const cleaned = cfg.clean ? cfg.clean(pulled.fields) : { fields: pulled.fields };
	const fields = cleaned.fields;

	const missing = cfg.fields.filter((f) => f.required && !fields[f.key]).map((f) => f.ask);
	if (missing.length) return { data: { ok: false, message: `Missing ${missing.join(", ")}. Ask one short question for what's missing. Never ask for a phone number.`, ...extra }, usedSample: false };

	const areas = await loadAreas();
	const area = findArea(fields.area!, areas, await loadPlaces());
	if (!area) return { data: { ok: false, message: `"${fields.area}" isn't a place KwaraOne knows yet. Ask for the nearest area or junction.`, ...extra }, usedSample: false };

	const price = cfg.priceKey ? parseNaira(fields[cfg.priceKey]) : null;
	if (cfg.priceKey && cfg.priceRequired && !price) {
		return { data: { ok: false, message: `Ask for ${cfg.fields.find((f) => f.key === cfg.priceKey)!.ask} as an amount in naira.`, ...extra }, usedSample: false };
	}
	const pub: Fields = Object.fromEntries(
		cfg.fields.filter((f) => fields[f.key] && f.key !== "area").map((f) => [f.key, f.key === cfg.priceKey ? nairaText(fields[f.key]!) : fields[f.key]!]),
	);
	const pinned = area.lat != null;
	const where = pinned ? "on the KwaraOne map" : `in KwaraOne search (no map pin: KwaraOne has no location for ${area.name} yet)`;
	const summary = `${cfg.describe({ ...pub, ...(price && cfg.priceKey && cfg.priceRequired ? { [cfg.priceKey]: naira(price) } : {}) }, area.name)}${phone ? `, phone ${phone}` : ""}`;

	if (!confirmed) {
		return {
			data: {
				ok: false,
				message: `Not posted yet. Confirm in one line first: "I'll post this: ${summary}. It will show ${where}${phone ? `, and the phone only to people searching ${cfg.nouns}` : ""}. Shall I go ahead?" Then call post again with confirmed: true.`,
				...(dropped ? { phone_note: "A phone number was left out: only a number they typed themselves is kept." } : {}),
				...(cleaned.note ? { id_note: cleaned.note } : {}),
				...extra,
			},
			usedSample: false,
		};
	}

	// One post per confirmation: the model sometimes sends the same confirmed post twice in one
	// turn (parallel tool calls), or again on the next turn.
	return oncePerPost(`${ctx.residentSession}|${job}|${summary}`, () => insertListing(cfg, job, pub, area, price, phone, summary, where, ctx));
}

const inFlight = new Map<string, Promise<unknown>>();

/** Runs `post` once for `key` at a time: a second identical call while the first is running gets its result. */
export async function oncePerPost<T>(key: string, post: () => Promise<T>): Promise<T> {
	const pending = inFlight.get(key);
	if (pending) return pending as Promise<T>;
	const run = post();
	inFlight.set(key, run);
	try {
		return await run;
	} finally {
		inFlight.delete(key);
	}
}

/** True when this session posted the same listing (job, title, area and public fields) in the last 10 minutes. */
export async function postedJustNow(job: string, title: string, area: string, attrs: object, session: string): Promise<boolean> {
	const { data } = await createSupabaseAdminClient()
		.from("listings")
		.select("id, attrs, listing_private!inner(poster_session)")
		.eq("job", job)
		.eq("title", title)
		.eq("area", area)
		.eq("listing_private.poster_session", session)
		.gte("created_at", new Date(Date.now() - 10 * 60_000).toISOString())
		.limit(5);
	return (data ?? []).some((r) => JSON.stringify(r.attrs) === JSON.stringify(attrs));
}

async function insertListing(
	cfg: Config,
	job: string,
	pub: Fields,
	area: Area,
	price: number | null,
	phone: string | null,
	summary: string,
	where: string,
	ctx: ClassifiedContext,
): Promise<ClassifiedResult> {
	const extra = cfg.reminder ? { say: cfg.reminder } : {};
	const db = createSupabaseAdminClient();
	const title = cap(pub[cfg.titleKey] ?? cfg.noun).slice(0, 120);
	if (await postedJustNow(job, title, area.name, pub, ctx.residentSession)) {
		return { data: { ok: true, posted: summary, already_posted: true, message: `Already posted a moment ago; don't post it again. Say it shows ${where}.`, ...extra }, usedSample: false };
	}
	const { data, error } = await db
		.from("listings")
		.insert({
			job,
			title,
			area: area.name,
			lat: area.lat,
			lng: area.lng,
			price_min: price,
			price_max: price,
			unit: price ? (cfg.priceUnit ?? null) : null,
			attrs: pub,
			source: `Posted by the ${cfg.poster} on KwaraOne`,
			observed_on: today(),
			is_sample: false,
		})
		.select("id")
		.single();
	if (error) throw error;
	const { error: privErr } = await db.from("listing_private").insert({ listing_id: data.id, phone, poster_session: ctx.residentSession });
	if (privErr) console.error(`${job}: private row failed`, privErr.message);
	return {
		data: {
			ok: true,
			posted: summary,
			on_map: area.lat != null,
			phone_saved: Boolean(phone),
			message: `Posted. Say it now shows ${where} and people searching ${cfg.nouns} will find it.`,
			...extra,
		},
		usedSample: false,
	};
}

// ---- Search ----

type Row = {
	id: string;
	title: string;
	area: string | null;
	lat: number | null;
	lng: number | null;
	price_min: number | null;
	attrs: Fields;
	observed_on: string | null;
	created_at: string;
	is_sample: boolean;
};

export async function findClassified(job: string, input: { query: string; area?: string }): Promise<ClassifiedResult> {
	const cfg = CONFIGS[job]!;
	const asked = [input.query, input.area].filter(Boolean).join(" near ");
	const [areas, places] = await Promise.all([loadAreas(), loadPlaces()]);
	// A landmark named in the search ("near Tipper Garage") says where, not what, so its words are dropped like an area's.
	const landmark = findPlaceMention(input.query, places);
	const words = searchWords(input.query, cfg, landmark ? [...areas, landmark] : areas);
	const ceiling = maxPrice(input.query);

	const db = createSupabaseAdminClient();
	const { data, error } = await db
		.from("listings")
		.select("id, title, area, lat, lng, price_min, attrs, observed_on, created_at, is_sample")
		.eq("job", job)
		.order("created_at", { ascending: false })
		.limit(200);
	if (error) throw error;
	const all = (data ?? []) as Row[];

	const text = (r: Row) => ` ${searchWords([r.title, ...Object.values(r.attrs ?? {})].join(" "), cfg, []).join(" ")} `;
	const scored = all
		.map((r) => ({ r, score: words.filter((w) => text(r).includes(` ${w} `)).length }))
		.filter((x) => !words.length || x.score > 0)
		.filter((x) => !ceiling || (x.r.price_min != null && x.r.price_min <= ceiling));
	const scoreOf = new Map(scored.map((x) => [x.r.id, x.score]));
	let rows = scored.map((x) => x.r);

	const what = words.length ? words.join(" ") : cfg.nouns;
	const none = async (message: string) => {
		await logDemand(job, asked);
		return { data: { ok: true, found: false, demand_logged: true, message: `${message} Say so plainly. Demand is already logged; don't call log_demand.`, ...(cfg.reminder ? { say: cfg.reminder } : {}) }, usedSample: false };
	};
	if (!rows.length) return none(`No ${what} listed${ceiling ? ` at or under ${naira(ceiling)}` : ""} yet.`);

	const place = findPlace([input.area, input.query].filter(Boolean).join(" "), areas, places);
	let note: string | undefined;
	if (input.area && !place) note = `KwaraOne doesn't know "${input.area}" yet, so these are all matching ${cfg.nouns}, newest first.`;
	if (place) {
		const isNear = (r: Row) => r.area === place.name || metres(place, r) <= cfg.nearKm * 1000 || (place.name === "Ilorin" && r.lat == null);
		const near = rows.filter(isNear);
		if (near.length) rows = near;
		else note = `Nothing matching within ${cfg.nearKm} km of ${place.name}. These are the nearest elsewhere; say that first.`;
	}
	// Best match first, then nearest, then newest (rows arrive newest first and the sort is stable).
	rows = [...rows].sort((a, b) => scoreOf.get(b.id)! - scoreOf.get(a.id)! || (place ? metres(place, a) - metres(place, b) : 0));
	// The same listing posted twice shows once.
	const seen = new Set<string>();
	const shown = rows
		.filter((r) => {
			const k = JSON.stringify([r.title, r.area, r.attrs]);
			return !seen.has(k) && seen.add(k);
		})
		.slice(0, 5);

	// Phones: only for these listings, and only because this is a search of this job.
	const { data: priv } = await db.from("listing_private").select("listing_id, phone").in("listing_id", shown.map((r) => r.id)).not("phone", "is", null);
	const phones = new Map((priv ?? []).map((p) => [p.listing_id as string, p.phone as string]));

	return {
		data: {
			ok: true,
			found: true,
			near: place?.name ?? null,
			...(ceiling ? { at_or_under: naira(ceiling) } : {}),
			...(note ? { note } : {}),
			listings: shown.map((r) => ({
				...r.attrs,
				...(cfg.priceKey && r.attrs?.[cfg.priceKey] ? { [cfg.priceKey]: nairaText(r.attrs[cfg.priceKey]) } : {}),
				...(cfg.priceKey && r.price_min != null && cfg.priceRequired ? { [cfg.priceKey]: naira(r.price_min) } : {}),
				area: r.area,
				distance: place && place.name !== "Ilorin" && r.area !== place.name && Number.isFinite(metres(place, r)) ? `about ${Math.max(1, Math.round(metres(place, r) / 1000))} km from ${place.name}` : null,
				phone: phones.get(r.id) ?? null,
				posted: r.observed_on,
				is_sample: r.is_sample,
			})),
			say: labelLine(cfg, shown),
			message: cfg.resultHint,
		},
		usedSample: shown.some((r) => r.is_sample),
	};
}
