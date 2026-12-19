"use client";

import Link from "next/link";
import { TabBar } from "@/components/tab-bar";
import { InboxBell } from "@/components/inbox";
import { useCallback, useEffect, useState } from "react";
import { Logo } from "@/components/ui";

type LgaStats = {
	lga: string;
	total: number;
	open: number;
	fixed: number;
	medianDaysOpen: number | null;
	topCategories: { category: string; count: number }[];
	weekly: number[];
	thisWeek: { filed: number; fixed: number; stillOpen: number };
	sampleCount: number;
};
type Stats = { from: string; to: string; lgas: LgaStats[]; sampleCount: number };
type Summary = { summary: string | null; rows: number; sample: number; hour: string };

const CATEGORY: Record<string, string> = {
	road: "Roads",
	drainage: "Drainage",
	waste: "Refuse",
	power: "Electricity",
	water: "Water",
	security: "Safety",
	other: "Other",
};
const WEEK_LABELS = ["3 wks ago", "2 wks ago", "Last week", "This week"];

function SampleTag() {
	return <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold tracking-wide text-amber-900 uppercase">Sample data</span>;
}

function WeekSummary({ lga }: { lga: string }) {
	const [state, setState] = useState<{ loading: boolean; data: Summary | null }>({ loading: true, data: null });
	useEffect(() => {
		let live = true;
		fetch(`/api/tracker/summary?lga=${encodeURIComponent(lga)}`)
			.then((r) => (r.ok ? (r.json() as Promise<Summary>) : null))
			.catch(() => null)
			.then((data: Summary | null) => live && setState({ loading: false, data }));
		return () => {
			live = false;
		};
	}, [lga]);

	if (state.loading) {
		return (
			<div className="space-y-2" aria-label="Writing this week's summary">
				<div className="h-3 w-full animate-pulse rounded bg-neutral-200" />
				<div className="h-3 w-4/5 animate-pulse rounded bg-neutral-200" />
			</div>
		);
	}
	if (!state.data?.summary) return <p className="text-sm text-neutral-500">The summary isn&apos;t available right now. The counts above are up to date.</p>;
	const d = state.data;
	return (
		<>
			<p className="text-[15px] leading-relaxed text-neutral-800">{d.summary}</p>
			<p className="mt-2 text-xs text-neutral-500">
				AI summary of this week&apos;s {d.rows} {d.rows === 1 ? "report" : "reports"} only
				{d.sample > 0 ? ` (${d.sample} sample)` : ""}. Refreshed hourly.
			</p>
		</>
	);
}

function LgaCard({ s }: { s: LgaStats }) {
	const max = Math.max(1, ...s.weekly);
	const topMax = Math.max(1, ...s.topCategories.map((c) => c.count));
	const openPct = s.total ? Math.round((s.open / s.total) * 100) : 0;
	return (
		<section className="rounded-2xl border border-neutral-200 bg-white p-4">
			<div className="flex items-center gap-2">
				<h2 className="text-lg font-bold text-neutral-900">{s.lga}</h2>
				{s.sampleCount > 0 && <SampleTag />}
				<span className="ml-auto text-sm text-neutral-500">{s.total} reports</span>
			</div>

			<dl className="mt-3 grid grid-cols-3 gap-2 text-center">
				<div className="rounded-xl bg-red-50 py-2">
					<dt className="text-xs text-red-800">Open</dt>
					<dd className="text-2xl font-bold text-red-900 tabular-nums">{s.open}</dd>
				</div>
				<div className="rounded-xl bg-green-50 py-2">
					<dt className="text-xs text-green-800">Fixed</dt>
					<dd className="text-2xl font-bold text-green-900 tabular-nums">{s.fixed}</dd>
				</div>
				<div className="rounded-xl bg-neutral-100 py-2">
					<dt className="text-xs text-neutral-600">Median days open</dt>
					<dd className="text-2xl font-bold text-neutral-900 tabular-nums">{s.medianDaysOpen ?? "–"}</dd>
				</div>
			</dl>

			{s.total > 0 && (
				<div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-green-600" role="img" aria-label={`${openPct}% still open`}>
					<div className="bg-red-500" style={{ width: `${openPct}%` }} />
				</div>
			)}

			<h3 className="mt-4 text-xs font-semibold tracking-wide text-neutral-500 uppercase">Top problems</h3>
			<ul className="mt-1.5 space-y-1.5">
				{s.topCategories.map((c) => (
					<li key={c.category} className="flex items-center gap-2 text-sm">
						<span className="w-20 shrink-0 text-neutral-700">{CATEGORY[c.category] ?? c.category}</span>
						<span className="flex-1">
							<span className="block h-2 rounded-full bg-green-700" style={{ width: `${(c.count / topMax) * 100}%` }} />
						</span>
						<span className="w-6 text-right text-neutral-600 tabular-nums">{c.count}</span>
					</li>
				))}
				{s.topCategories.length === 0 && <li className="text-sm text-neutral-500">No reports in the last 4 weeks.</li>}
			</ul>

			<h3 className="mt-4 text-xs font-semibold tracking-wide text-neutral-500 uppercase">Reports filed per week</h3>
			<div className="mt-2 flex h-24 items-end gap-2">
				{s.weekly.map((n, i) => (
					<div key={i} className="flex flex-1 flex-col items-center justify-end gap-1">
						<span className="text-xs text-neutral-600 tabular-nums">{n}</span>
						<div className={`w-full rounded-t ${i === s.weekly.length - 1 ? "bg-green-700" : "bg-green-300"}`} style={{ height: `${(n / max) * 64}px` }} />
					</div>
				))}
			</div>
			<div className="mt-1 flex gap-2">
				{WEEK_LABELS.map((l) => (
					<span key={l} className="flex-1 text-center text-[11px] text-neutral-500">
						{l}
					</span>
				))}
			</div>

			<div className="mt-4 rounded-xl bg-neutral-50 p-3">
				<h3 className="text-sm font-semibold text-neutral-900">This week</h3>
				<p className="text-sm text-neutral-600">
					{s.thisWeek.filed} new reports · {s.thisWeek.filed - s.thisWeek.stillOpen} fixed · {s.thisWeek.stillOpen} still open
				</p>
				<p className="text-sm text-neutral-600">{s.thisWeek.fixed} fixed in total, including older reports</p>
				<div className="mt-1.5">
					<WeekSummary lga={s.lga} />
				</div>
			</div>
		</section>
	);
}

export default function TrackerPage() {
	const [stats, setStats] = useState<Stats | null>(null);
	const [failed, setFailed] = useState(false);

	const fetchStats = useCallback(
		() =>
			fetch("/api/tracker")
				.then((r) => (r.ok ? (r.json() as Promise<Stats>) : Promise.reject(new Error("tracker"))))
				.then((s) => setStats(s))
				.catch(() => setFailed(true)),
		[],
	);
	useEffect(() => {
		void fetchStats();
	}, [fetchStats]);
	const load = () => {
		setFailed(false);
		void fetchStats();
	};

	return (
		<div className="min-h-dvh bg-neutral-50 pb-24">
			<header className="flex items-center gap-2 border-b border-neutral-200 bg-white px-4 py-3">
				<Link href="/" className="flex items-center gap-2">
					<Logo />
					<span className="text-lg font-bold tracking-tight text-green-800">KwaraOne</span>
				</Link>
				<span className="text-sm text-neutral-400">/</span>
				<h1 className="text-[15px] font-semibold text-neutral-900">Report tracker</h1>
				<nav aria-label="Main" className="ml-auto">
					<InboxBell />
				</nav>
			</header>

			<main className="mx-auto w-full max-w-md space-y-4 px-4 py-5">
				<div>
					<p className="text-sm text-neutral-600">
						Problems residents reported in Ilorin over the last 4 weeks, by local government. &quot;This week&quot; is the last 7 days.
					</p>
					{stats && stats.sampleCount > 0 && (
						<p className="mt-2 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
							<SampleTag />
							<span>{stats.sampleCount} of these reports are sample data for the demo, not real reports.</span>
						</p>
					)}
				</div>

				{failed && (
					<div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
						Couldn&apos;t load the tracker.{" "}
						<button type="button" onClick={load} className="font-semibold underline">
							Try again
						</button>
					</div>
				)}
				{!stats && !failed &&
					[0, 1, 2].map((i) => <div key={i} className="h-72 animate-pulse rounded-2xl border border-neutral-200 bg-white" aria-hidden />)}
				{stats?.lgas.map((s) => <LgaCard key={s.lga} s={s} />)}

				{stats && (
					<p className="pb-6 text-xs text-neutral-500">
						Source: reports filed on KwaraOne{stats.sampleCount > 0 ? " and sample reports" : ""}, {stats.from} to {stats.to}. Counts only; residents&apos; words and
						phone details are never shown here.
					</p>
				)}
			</main>
			<TabBar current="tracker" />
		</div>
	);
}
