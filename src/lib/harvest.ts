import "server-only";

import { loadAreas, matchArea, normalise, type Area } from "@/lib/areas";
import { oncePerPost, postedJustNow } from "@/lib/classifieds";
import { sayAll } from "@/lib/sample-label";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// Job 4: farmers list a harvest, buyers find it. A listing is a row in listings (job 'harvest',
// title "Maize · 20 bags", area and map pin from the area). A phone number goes to listing_private,
// only if the farmer typed it, and is returned only by a search for that crop.

export type HarvestResult = { data: Record<string, unknown>; usedSample: boolean };
export type HarvestContext = { residentSession: string; userText: string };

/** Crops as stored -> everyday names (English, Pidgin, Yoruba, Hausa). */
const CROPS: Record<string, string[]> = {
	maize: ["maize", "corn", "agbado", "masara"],
	yam: ["yam", "yams", "isu", "yam tubers"],
	cassava: ["cassava", "ege", "gbaguda", "rogo"],
	soybeans: ["soybeans", "soybean", "soya", "soya beans", "soy", "soy beans"],
	rice: ["rice", "paddy", "iresi", "shinkafa"],
	sorghum: ["sorghum", "guinea corn", "oka baba", "dawa"],
	millet: ["millet", "jero", "gero"],
	groundnut: ["groundnut", "groundnuts", "peanut", "epa", "gyada"],
	beans: ["beans", "cowpea", "ewa", "wake"],
	tomatoes: ["tomato", "tomatoes", "tomati"],
	pepper: ["pepper", "ata", "tatashe", "shombo"],
	shea: ["shea", "shea nuts", "ori"],
};

export function toCrop(text: string): string | null {
	const t = ` ${normalise(text)} `;
	let best: { crop: string; len: number } | null = null;
	for (const [crop, names] of Object.entries(CROPS)) {
		for (const n of names) if (t.includes(` ${normalise(n)} `) && (!best || n.length > best.len)) best = { crop, len: n.length };
	}
	return best?.crop ?? null;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const naira = (n: number | null) => (n == null ? null : `₦${Number(n).toLocaleString("en-NG")}`);
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());

function metres(a: { lat: number | null; lng: number | null }, b: { lat: number | null; lng: number | null }): number {
	if (a.lat == null || a.lng == null || b.lat == null || b.lng == null) return Number.POSITIVE_INFINITY;
	const rad = Math.PI / 180;
	const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
	const y = (b.lat - a.lat) * rad;
	return Math.sqrt(x * x + y * y) * 6_371_000;
}

/** "near Ilorin": the centre of the Ilorin areas we have, since OSM has no Ilorin place node here. */
function ilorinCentre(areas: Area[]): Area {
	const pts = areas.filter((a) => a.lga?.startsWith("Ilorin") && a.lat != null && a.lng != null);
	const lat = pts.reduce((s, a) => s + a.lat!, 0) / pts.length;
	const lng = pts.reduce((s, a) => s + a.lng!, 0) / pts.length;
	return { name: "Ilorin", lga: null, lat, lng, kind: "area", aliases: [] };
}

async function findPlace(text: string): Promise<Area | null> {
	const area = await matchArea(text);
	if (area) return area;
	return /\bilorin\b/i.test(text) ? ilorinCentre(await loadAreas()) : null;
}

/** Digits of a phone number the person typed, or null. Only numbers that appear in their own messages count. */
function typedPhone(phone: string | undefined, userText: string): string | null {
	if (!phone) return null;
	const digits = phone.replace(/[^\d+]/g, "");
	if (digits.replace(/\D/g, "").length < 7) return null;
	const typed = userText.replace(/[^\d+]/g, "");
	return typed.includes(digits.replace(/^\+/, "")) || typed.includes(digits) ? digits : null;
}

// ---- Post ----

export type HarvestFields = {
	crop?: string;
	quantity?: string;
	unit?: string;
	area?: string;
	price?: string;
	price_unit?: string;
	contact_name?: string;
	phone?: string;
};

export async function postHarvest(fields: HarvestFields, confirmed: boolean, ctx: HarvestContext): Promise<HarvestResult> {
	const crop = fields.crop ? toCrop(fields.crop) ?? normalise(fields.crop) : null;
	const qty = fields.quantity ? Number(String(fields.quantity).replace(/[^\d.]/g, "")) : NaN;
	const missing = [
		!crop && "the crop",
		!(qty > 0) && "how much they have",
		!fields.unit?.trim() && "the unit (bags, tonnes, tubers...)",
		!fields.area?.trim() && "where it is",
		!fields.contact_name?.trim() && "a name buyers can ask for",
	].filter(Boolean);
	if (missing.length) return { data: { ok: false, message: `Missing ${missing.join(", ")}. Ask one short question for what's missing.` }, usedSample: false };

	const area = await matchArea(fields.area!);
	if (!area) return { data: { ok: false, message: `"${fields.area}" isn't a place KwaraOne knows yet. Ask for the nearest town or area.` }, usedSample: false };

	const unit = fields.unit!.trim().toLowerCase().slice(0, 30);
	const price = fields.price ? Number(String(fields.price).replace(/[^\d.]/g, "")) || null : null;
	const priceUnit = (fields.price_unit?.trim() || unit.replace(/s$/, "")).slice(0, 30);
	const phone = typedPhone(fields.phone, ctx.userText);
	const title = `${cap(crop!)} · ${qty} ${unit}`;
	const summary = `${title} in ${area.name}${price ? `, ${naira(price)} per ${priceUnit}` : ""}, contact ${fields.contact_name!.trim()}${phone ? `, phone ${phone}` : ""}`;

	if (!confirmed) {
		return {
			data: {
				ok: false,
				message: `Not posted yet. Confirm in one line first: "I'll post ${summary}. It will show on the KwaraOne map${phone ? " and your phone only to buyers searching for " + crop : ""}. Shall I go ahead?" Then call again with confirmed: true.`,
			},
			usedSample: false,
		};
	}

	// One post per confirmation: the model sometimes sends the same confirmed post twice in one
	// turn (parallel tool calls), or again on the next turn.
	return oncePerPost(`${ctx.residentSession}|harvest|${summary}`, () => insertHarvest(fields, crop!, qty, unit, area, price, priceUnit, phone, title, summary, ctx));
}

async function insertHarvest(
	fields: HarvestFields,
	crop: string,
	qty: number,
	unit: string,
	area: Area,
	price: number | null,
	priceUnit: string,
	phone: string | null,
	title: string,
	summary: string,
	ctx: HarvestContext,
): Promise<HarvestResult> {
	const attrs = { crop, quantity: qty, quantity_unit: unit, contact_name: fields.contact_name!.trim().slice(0, 60) };
	if (await postedJustNow("harvest", title, area.name, attrs, ctx.residentSession)) {
		return { data: { ok: true, posted: summary, already_posted: true, message: "Already posted a moment ago; don't post it again. Say it's on the KwaraOne map." }, usedSample: false };
	}
	const db = createSupabaseAdminClient();
	const { data, error } = await db
		.from("listings")
		.insert({
			job: "harvest",
			title,
			area: area.name,
			lat: area.lat,
			lng: area.lng,
			price_min: price,
			price_max: price,
			unit: price ? `per ${priceUnit}` : null,
			attrs,
			source: "Posted by the farmer on KwaraOne",
			observed_on: today(),
			is_sample: false,
		})
		.select("id")
		.single();
	if (error) throw error;
	const { error: privErr } = await db.from("listing_private").insert({ listing_id: data.id, phone, poster_session: ctx.residentSession });
	if (privErr) console.error("harvest: private row failed", privErr.message);
	return {
		data: {
			ok: true,
			posted: summary,
			on_map: area.lat != null,
			phone_saved: Boolean(phone),
			...(fields.phone && !phone ? { phone_note: "The phone number wasn't saved: only a number they typed themselves is kept." } : {}),
			message: `Posted. Say it's on the KwaraOne map${area.lat != null ? "" : " list (no map pin: KwaraOne has no location for this area yet)"} and buyers searching for ${crop} will find it.`,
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
	unit: string | null;
	attrs: { crop?: string; quantity?: number; quantity_unit?: string; contact_name?: string };
	source: string | null;
	observed_on: string | null;
	created_at: string;
	is_sample: boolean;
};

async function logDemand(text: string) {
	const { error } = await createSupabaseAdminClient().from("demand").insert({ job: "harvest", text: text.slice(0, 500) });
	if (error) console.error("harvest: log demand failed", error.message);
}

const NEAR_KM = 60;

export async function findHarvest(input: { query: string; area?: string }): Promise<HarvestResult> {
	const crop = toCrop(input.query);
	const asked = [input.query, input.area].filter(Boolean).join(" near ");
	if (!crop) return { data: { ok: false, message: "Ask which crop they want to buy." }, usedSample: false };

	const db = createSupabaseAdminClient();
	const { data, error } = await db
		.from("listings")
		.select("id, title, area, lat, lng, price_min, unit, attrs, source, observed_on, created_at, is_sample")
		.eq("job", "harvest")
		.eq("attrs->>crop", crop)
		.order("created_at", { ascending: false })
		.limit(50);
	if (error) throw error;
	const rows = (data ?? []) as Row[];
	if (!rows.length) {
		await logDemand(asked);
		return { data: { ok: true, found: false, crop, demand_logged: true, message: `No ${crop} listed yet. Say so plainly. Demand is already logged; don't call log_demand.` }, usedSample: false };
	}

	const place = input.area ? await findPlace(input.area) : null;
	let shown = rows;
	let note: string | undefined;
	if (input.area && !place) note = `KwaraOne doesn't know "${input.area}" yet, so these are all ${crop} listings, newest first.`;
	if (place) {
		const near = rows.filter((r) => metres(place, r) <= NEAR_KM * 1000);
		if (near.length) shown = near;
		else note = `No ${crop} listed within ${NEAR_KM} km of ${place.name}. These are the newest elsewhere; say that first.`;
	}
	shown = shown.slice(0, 5);

	// Phones: only for these listings, and only because this is a search for this crop.
	const { data: priv } = await db.from("listing_private").select("listing_id, phone").in("listing_id", shown.map((r) => r.id)).not("phone", "is", null);
	const phones = new Map((priv ?? []).map((p) => [p.listing_id as string, p.phone as string]));

	return {
		data: {
			ok: true,
			found: true,
			crop,
			near: place?.name ?? null,
			...(note ? { note } : {}),
			listings: shown.map((r) => ({
				what: r.title,
				crop: r.attrs.crop,
				quantity: `${r.attrs.quantity} ${r.attrs.quantity_unit}`,
				area: r.area,
				distance: place && Number.isFinite(metres(place, r)) ? `about ${Math.round(metres(place, r) / 1000)} km from ${place.name}` : null,
				price: r.price_min != null ? `${naira(r.price_min)} ${r.unit ?? ""}`.trim() : "price not given",
				contact_name: r.attrs.contact_name,
				phone: phones.get(r.id) ?? null,
				posted: r.observed_on,
				is_sample: r.is_sample,
			})),
			say: sayAll("listing", shown),
			message:
				"Newest first. For each: crop, quantity as listed, area, price if given, contact name, and phone only if given. Don't convert quantities (bags, tonnes, tubers). End with the say line word for word. KwaraOne doesn't handle payment or delivery.",
		},
		usedSample: shown.some((r) => r.is_sample),
	};
}
