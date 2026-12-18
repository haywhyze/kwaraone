// Load supabase/seed/areas.csv into the areas table (upsert by name).
// Usage: node --env-file=.env.local scripts/load-areas.mjs
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (see .env.example).");

const [header, ...lines] = readFileSync(new URL("../supabase/seed/areas.csv", import.meta.url), "utf8").trim().split("\n");
const cols = header.split(",");
const num = (v) => (v === "" ? null : Number(v));

const rows = lines.map((line) => {
	const v = Object.fromEntries(line.split(",").map((cell, i) => [cols[i], cell.trim()]));
	return {
		name: v.name,
		lga: v.lga || null,
		lat: num(v.lat),
		lng: num(v.lng),
		kind: v.kind || "area",
		aliases: v.aliases ? v.aliases.split("|") : [],
		osm_ref: v.osm_ref || null,
	};
});

const supabase = createClient(url, key, { auth: { persistSession: false } });
const { error } = await supabase.from("areas").upsert(rows, { onConflict: "name" });
if (error) throw error;
console.log(`Loaded ${rows.length} areas.`);
