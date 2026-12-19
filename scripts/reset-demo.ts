// Resets the demo to its seed state. A dry run unless --apply is given: it lists what it would do.
//   pnpm demo:reset                                   dry run, since the start of today (Lagos)
//   pnpm demo:reset --since 2026-12-19T06:00:00+01:00   dry run from that time
//   pnpm demo:reset --since 2026-12-19T06:00:00+01:00 --apply
// --apply needs an explicit --since. Reads SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from .env.local.
//
// What it removes (only rows created at or after --since, and never seed rows):
//   listings   posted by residents on KwaraOne (is_sample false and source "Posted by ..."); seed rows,
//              sample or published (source = a publication), are kept
//   demand     every "no data" log
//   reports    filed by residents (is_sample false); report_events and report_private go with them
//   requests   mini-app requests; request_events go with them
// Then it clears every follow-up (report 'chased' and request 'nudge' events) and makes sure the four
// sample reports at one Tanke spot (KW-90061..KW-90064) exist. Running it twice changes nothing more.
import { createClient } from "@supabase/supabase-js";

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const sinceArg = args[args.indexOf("--since") + 1];
const hasSince = args.includes("--since") && sinceArg && !sinceArg.startsWith("--");
if (apply && !hasSince) throw new Error("--apply needs an explicit --since <time>, e.g. --since 2026-12-19T06:00:00+01:00");

const lagosMidnight = () => {
	const d = new Date(Date.now() + 3_600_000); // Lagos is UTC+1 all year
	return new Date(`${d.toISOString().slice(0, 10)}T00:00:00+01:00`);
};
const since = hasSince ? new Date(sinceArg!) : lagosMidnight();
if (Number.isNaN(since.getTime())) throw new Error(`Not a time: ${sinceArg}`);

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set (run with --env-file=.env.local).");
const db = createClient(url, key, { auth: { persistSession: false } });

// Four sample reports at one spot near Tanke Junction (OSM point for Tanke), never 'new' so the
// follow-up chaser leaves them alone. Fixed times so re-running writes the same rows.
const TANKE = { lat: 8.48586, lng: 4.59042 };
const TANKE_REPORTS = [
	["KW-90061", "Blocked gutter, water on the road (sample)", "2026-12-15T07:40:00+01:00", "seen"],
	["KW-90062", "Gutter full of refuse near the junction (sample)", "2026-12-16T18:05:00+01:00", "seen"],
	["KW-90063", "Water from the blocked drain is on the road (sample)", "2026-12-17T08:20:00+01:00", "in_progress"],
	["KW-90064", "Drain at the junction overflows when it rains (sample)", "2026-12-18T16:45:00+01:00", "in_progress"],
].map(([code, summary, at, status]) => ({
	code,
	category: "drainage",
	summary,
	area: "Tanke",
	lat: TANKE.lat,
	lng: TANKE.lng,
	lga: "Ilorin South",
	status,
	report_count: 1,
	created_at: at,
	updated_at: at,
	seen_at: at,
	is_sample: true,
}));

const must = <T>(r: { data: T | null; error: { message: string } | null }, what: string): T => {
	if (r.error) throw new Error(`${what}: ${r.error.message}`);
	return r.data as T;
};
const iso = since.toISOString();

const listings = must(
	await db.from("listings").select("id, job, title, area, created_at").gte("created_at", iso).eq("is_sample", false).like("source", "Posted by %"),
	"listings",
) as { id: string; job: string; title: string; area: string | null }[];
const demand = must(await db.from("demand").select("id, job, text").gte("created_at", iso), "demand") as { id: string; job: string; text: string }[];
const reports = must(
	await db.from("reports").select("id, code, summary, area").gte("created_at", iso).eq("is_sample", false),
	"reports",
) as { id: string; code: string; summary: string; area: string | null }[];
const requests = must(await db.from("requests").select("id, code, miniapp, status").gte("created_at", iso), "requests") as {
	id: string;
	code: string;
	miniapp: string;
	status: string;
}[];
const chases = must(await db.from("report_events").select("id").eq("kind", "chased"), "report_events") as { id: string }[];
const nudges = must(await db.from("request_events").select("id").eq("kind", "nudge"), "request_events") as { id: string }[];
const tankeHave = must(
	await db.from("reports").select("code").in("code", TANKE_REPORTS.map((r) => r.code)),
	"tanke reports",
) as { code: string }[];
const tankeMissing = TANKE_REPORTS.filter((r) => !tankeHave.some((h) => h.code === r.code));

console.log(`${apply ? "APPLY" : "DRY RUN"}: rows created since ${since.toISOString()} (Lagos ${new Date(since.getTime() + 3_600_000).toISOString().slice(0, 16).replace("T", " ")})`);
const show = (label: string, rows: string[]) => {
	console.log(`\n${label}: ${rows.length}`);
	for (const r of rows.slice(0, 40)) console.log(`  - ${r}`);
	if (rows.length > 40) console.log(`  ... and ${rows.length - 40} more`);
};
show("Resident listings to remove", listings.map((l) => `${l.job}: ${l.title}${l.area ? ` (${l.area})` : ""}`));
show("Demand rows to remove", demand.map((d) => `${d.job}: ${d.text}`));
show("Resident reports to remove", reports.map((r) => `${r.code}: ${r.summary}${r.area ? ` (${r.area})` : ""}`));
show("Requests to remove", requests.map((r) => `${r.code} ${r.miniapp} (${r.status})`));
console.log(`\nFollow-ups to clear: ${chases.length} report chases, ${nudges.length} request nudges`);
console.log(`Tanke sample reports to add: ${tankeMissing.length ? tankeMissing.map((r) => r.code).join(", ") : "none (all 4 present)"}`);

if (!apply) {
	console.log("\nDry run: nothing changed. Add --apply (with --since) to do it.");
	process.exit(0);
}

const del = async (table: string, ids: string[]) => {
	for (let i = 0; i < ids.length; i += 200) must(await db.from(table).delete().in("id", ids.slice(i, i + 200)), `delete ${table}`);
};
await del("requests", requests.map((r) => r.id));
await del("reports", reports.map((r) => r.id));
await del("listings", listings.map((l) => l.id));
await del("demand", demand.map((d) => d.id));
await del("report_events", chases.map((e) => e.id));
await del("request_events", nudges.map((e) => e.id));
if (tankeMissing.length) must(await db.from("reports").upsert(tankeMissing, { onConflict: "code", ignoreDuplicates: true }), "tanke reports");
console.log("\nDone.");
