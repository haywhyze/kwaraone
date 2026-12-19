// Load supabase/seed/places.json into the place_aliases table. Insert only: a place already there is never changed.
// Usage: node --env-file=.env.local scripts/load-places.mjs   (the same rows as supabase/seed/places.sql)
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (see .env.example).");

const rows = JSON.parse(readFileSync(new URL("../supabase/seed/places.json", import.meta.url), "utf8")).map(
	({ name, aliases, kind, lat, lng, nearest_area, confidence, source_url, coord_source, checked_on, note }) => ({ name, aliases, kind, lat, lng, nearest_area, confidence, source_url, coord_source, checked_on, note }),
);

const supabase = createClient(url, key, { auth: { persistSession: false } });
const { error } = await supabase.from("place_aliases").upsert(rows, { onConflict: "name", ignoreDuplicates: true });
if (error) throw error;
const { count } = await supabase.from("place_aliases").select("name", { count: "exact", head: true });
console.log(`Sent ${rows.length} places; the table now has ${count}.`);
