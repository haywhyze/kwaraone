import "server-only";

import type Anthropic from "@anthropic-ai/sdk";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getProviders, markUnavailable, shouldFallBack } from "@/lib/llm";
import { findArea, loadAreas } from "@/lib/areas";
import { todayInKwara } from "@/lib/agent/prompt";

// Job 9: the public report tracker. Counts per local government over the last 4 weeks, read from
// the reports table (resident reports plus the sample reports KW-90001..KW-90060), and a short
// "This week" summary written by Claude from that week's rows only, cached for an hour.

export const TRACKER_LGAS = ["Ilorin West", "Ilorin East", "Ilorin South"] as const;
export type TrackerLga = (typeof TRACKER_LGAS)[number];

const DAY = 86_400_000;
const WEEKS = 4;

type Row = {
	code: string;
	category: string;
	area: string | null;
	lga: string | null;
	status: string;
	created_at: string;
	fixed_at: string | null;
	is_sample: boolean;
};

export type LgaStats = {
	lga: TrackerLga;
	total: number;
	open: number;
	fixed: number;
	/** Median days from filing to fixed, or to now for reports still open. */
	medianDaysOpen: number | null;
	topCategories: { category: string; count: number }[];
	/** Reports filed per week, oldest first; the last entry is this week (the last 7 days). */
	weekly: number[];
	thisWeek: { filed: number; fixed: number; stillOpen: number };
	sampleCount: number;
};

export type TrackerStats = { from: string; to: string; lgas: LgaStats[]; sampleCount: number };

async function loadRows(now: number): Promise<Row[]> {
	const since = new Date(now - WEEKS * 7 * DAY).toISOString();
	const { data, error } = await createSupabaseAdminClient()
		.from("reports")
		.select("code, category, area, lga, status, created_at, fixed_at, is_sample")
		.in("lga", [...TRACKER_LGAS])
		.gte("created_at", since)
		.order("created_at", { ascending: false })
		.limit(1000);
	if (error) throw error;
	return data ?? [];
}

function median(values: number[]): number | null {
	if (!values.length) return null;
	const s = [...values].sort((a, b) => a - b);
	const mid = Math.floor(s.length / 2);
	const m = s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
	return Math.round(m * 10) / 10;
}

function statsFor(lga: TrackerLga, all: Row[], now: number): LgaStats {
	const rows = all.filter((r) => r.lga === lga);
	const weekAgo = now - 7 * DAY;
	const counts = new Map<string, number>();
	for (const r of rows) counts.set(r.category, (counts.get(r.category) ?? 0) + 1);
	const weekly = Array.from({ length: WEEKS }, (_, i) => {
		const end = now - (WEEKS - 1 - i) * 7 * DAY;
		return rows.filter((r) => {
			const t = Date.parse(r.created_at);
			return t > end - 7 * DAY && t <= end;
		}).length;
	});
	const thisWeek = rows.filter((r) => Date.parse(r.created_at) > weekAgo);
	return {
		lga,
		total: rows.length,
		open: rows.filter((r) => r.status !== "fixed").length,
		fixed: rows.filter((r) => r.status === "fixed").length,
		medianDaysOpen: median(rows.map((r) => ((r.fixed_at ? Date.parse(r.fixed_at) : now) - Date.parse(r.created_at)) / DAY)),
		topCategories: [...counts.entries()]
			.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
			.slice(0, 3)
			.map(([category, count]) => ({ category, count })),
		weekly,
		thisWeek: {
			filed: thisWeek.length,
			fixed: rows.filter((r) => r.fixed_at && Date.parse(r.fixed_at) > weekAgo).length,
			stillOpen: thisWeek.filter((r) => r.status !== "fixed").length,
		},
		sampleCount: rows.filter((r) => r.is_sample).length,
	};
}

export async function getTrackerStats(): Promise<TrackerStats> {
	const now = Date.now();
	const rows = await loadRows(now);
	const lgas = TRACKER_LGAS.map((l) => statsFor(l, rows, now));
	return {
		from: new Date(now - WEEKS * 7 * DAY).toISOString().slice(0, 10),
		to: new Date(now).toISOString().slice(0, 10),
		lgas,
		sampleCount: lgas.reduce((n, l) => n + l.sampleCount, 0),
	};
}

export function asLga(value: string | null | undefined): TrackerLga | null {
	return TRACKER_LGAS.find((l) => l.toLowerCase() === value?.trim().toLowerCase()) ?? null;
}

// ---- "This week" summary, cached an hour per local government ----

const SUMMARY_SYSTEM = `You write a two or three sentence "This week" summary of resident problem reports for one local government in Ilorin, Kwara State, for a public tracker page.
Use only the rows given: counts, categories, areas and statuses that appear in them. Don't guess causes, name people or offices, give advice or mention anything not in the rows.
Plain English, no headings, no lists, no markdown. If every row is marked sample, start with "Sample data:".`;

async function writeSummary(lga: TrackerLga, rows: Row[]): Promise<string | null> {
	const lines = rows.map(
		(r) =>
			`${r.code} | ${r.category} | ${r.area ?? "unknown area"} | ${r.status} | filed ${r.created_at.slice(0, 10)}${r.fixed_at ? ` | fixed ${r.fixed_at.slice(0, 10)}` : ""}${r.is_sample ? " | sample" : ""}`,
	);
	const prompt = `Local government: ${lga}\nThe last 7 days (${rows.length} reports):\n${lines.join("\n")}`;
	const providers = getProviders();
	for (const provider of providers) {
		try {
			const message = await provider.client.messages.create({
				model: provider.model,
				max_tokens: 1000,
				system: SUMMARY_SYSTEM,
				output_config: { effort: "low" },
				messages: [{ role: "user", content: prompt }],
			});
			if (message.stop_reason === "refusal") return null;
			const text = message.content
				.filter((b): b is Anthropic.TextBlock => b.type === "text")
				.map((b) => b.text)
				.join(" ")
				.trim();
			return text || null;
		} catch (err) {
			if (!shouldFallBack(err)) {
				console.error("tracker summary failed", err);
				return null;
			}
			markUnavailable(provider);
		}
	}
	return null;
}

export type WeekSummary = { lga: TrackerLga; summary: string | null; rows: number; sample: number; hour: string; cached: boolean };

export async function getWeekSummary(lga: TrackerLga): Promise<WeekSummary> {
	const now = Date.now();
	const hour = new Date(Math.floor(now / 3_600_000) * 3_600_000).toISOString();
	const db = createSupabaseAdminClient();
	const { data: hit } = await db.from("tracker_summaries").select("summary, row_count, sample_count").eq("lga", lga).eq("hour", hour).maybeSingle();
	if (hit) return { lga, summary: hit.summary, rows: hit.row_count, sample: hit.sample_count, hour, cached: true };

	const rows = (await loadRows(now)).filter((r) => r.lga === lga && Date.parse(r.created_at) > now - 7 * DAY);
	const sample = rows.filter((r) => r.is_sample).length;
	const summary = rows.length ? await writeSummary(lga, rows) : "No reports were filed in the last 7 days.";
	if (summary) {
		await db.from("tracker_summaries").upsert({ lga, hour, summary, row_count: rows.length, sample_count: sample }, { onConflict: "lga,hour", ignoreDuplicates: true });
	}
	return { lga, summary, rows: rows.length, sample, hour, cached: false };
}

// ---- Chat lookup ----

/** Counts for the local government a question names ("Ilorin South", or an area in it), or all three. */
export async function lookupTracker(input: { query: string; area?: string }, origin: string) {
	const text = `${input.area ?? ""} ${input.query}`;
	let lga = TRACKER_LGAS.find((l) => text.toLowerCase().includes(l.toLowerCase())) ?? null;
	if (!lga) {
		const area = findArea(text, await loadAreas());
		lga = asLga(area?.lga);
		if (area && !lga) {
			return {
				data: {
					ok: true,
					lgas: [],
					message: `The tracker covers Ilorin West, Ilorin East and Ilorin South only; ${area.name} is outside them. Say so.`,
				},
				usedSample: false,
			};
		}
	}
	const stats = await getTrackerStats();
	const picked = stats.lgas.filter((l) => !lga || l.lga === lga);
	const sample = picked.reduce((n, l) => n + l.sampleCount, 0);
	const total = picked.reduce((n, l) => n + l.total, 0);
	const today = todayInKwara();
	const say =
		sample === 0
			? `Source: reports filed on KwaraOne, counted on ${today}.`
			: sample === total
				? `These are sample reports, not real ones (source: sample, written 2026-12-19, counted on ${today}).`
				: `These counts include sample reports, not real ones (source: KwaraOne reports and sample data, counted on ${today}).`;
	return {
		data: {
			ok: true,
			this_week_means: "the last 7 days",
			lgas: picked.map((l) => ({
				lga: l.lga,
				this_week: {
					filed: l.thisWeek.filed,
					of_those_still_open: l.thisWeek.stillOpen,
					fixed_this_week_including_older_reports: l.thisWeek.fixed,
				},
				last_4_weeks: { filed: l.total, open: l.open, fixed: l.fixed, median_days_open: l.medianDaysOpen, top_categories: l.topCategories },
			})),
			link: `${origin}/tracker`,
			say,
		},
		usedSample: sample > 0,
	};
}
