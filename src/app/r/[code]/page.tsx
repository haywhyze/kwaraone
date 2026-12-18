"use client";

import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { useLive } from "@/lib/use-live";

type Page = {
	report: {
		code: string;
		category: string;
		summary: string;
		area: string | null;
		lga: string | null;
		office: string | null;
		office_source: string | null;
		status: "new" | "seen" | "in_progress" | "fixed";
		report_count: number;
		created_at: string;
		updated_at: string;
		fix_note: string | null;
		fix_photo_url: string | null;
		is_sample: boolean;
		pinned: boolean;
	};
	events: { created_at: string; actor: "agent" | "officer" | "resident"; kind: string; text: string | null }[];
};

const when = (iso: string) =>
	new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const WHO = { agent: "KwaraOne", officer: "Officer", resident: "Resident" } as const;
const STATUS = { new: "New", seen: "Seen by office", in_progress: "In progress", fixed: "Fixed" } as const;
const KIND = { filed: "Filed", routed: "Routed", merged: "Merged", notified: "Listed", chased: "Chased", seen: "Seen", fixed: "Fixed", replied: "Reply" } as Record<string, string>;

export default function ReportPage() {
	const { code } = useParams<{ code: string }>();
	const [page, setPage] = useState<Page | null>(null);
	const [error, setError] = useState<string | null>(null);

	// Pings and polling can overlap: only the newest request may update the page.
	const latest = useRef(0);
	const load = useCallback(async () => {
		const mine = ++latest.current;
		const res = await fetch(`/api/r/${encodeURIComponent(code)}`, { cache: "no-store" }).catch(() => null);
		if (!res) return;
		const body = (await res.json().catch(() => null)) as (Page & { error?: string }) | null;
		if (mine !== latest.current) return;
		if (!res.ok || !body) {
			setError(body?.error ?? "Couldn't load this report.");
			return;
		}
		setError(null);
		setPage(body);
	}, [code]);

	useLive(page ? `rep:${page.report.code}` : null, load);

	if (!page) return <div className="flex min-h-dvh items-center justify-center bg-neutral-50 px-6 text-center text-neutral-500">{error ?? "Loading…"}</div>;

	const r = page.report;
	return (
		<div className="min-h-dvh bg-neutral-50">
			<header className="flex items-center gap-2 border-b border-neutral-200 bg-white px-4 py-3">
				<Link href="/" className="flex items-center gap-2">
					<span aria-hidden className="flex h-8 w-8 items-center justify-center rounded-lg bg-green-700 text-sm font-bold text-white">K</span>
					<span className="text-lg font-bold tracking-tight text-green-800">KwaraOne</span>
				</Link>
				<Link href="/map" className="ml-auto rounded-full border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700 active:bg-neutral-100">
					Map
				</Link>
			</header>
			<main className="mx-auto w-full max-w-md px-4 py-5">
				<p className="font-mono text-sm text-neutral-500">
					{r.code}
					{r.is_sample && <span className="ml-2 rounded-full bg-amber-100 px-1.5 py-0.5 font-sans text-[10px] font-semibold uppercase text-amber-800">sample</span>}
				</p>
				<h1 className="mt-0.5 text-xl font-bold text-neutral-900">{r.summary}</h1>
				<p className="mt-1 text-sm text-neutral-600">
					{r.area ?? "Area not placed"}
					{r.lga ? `, ${r.lga}` : ""} · <span className="capitalize">{r.category}</span>
				</p>
				<div className="mt-3 flex flex-wrap items-center gap-2">
					<span className={`rounded-full px-3 py-1 text-sm font-semibold text-white ${r.status === "fixed" ? "bg-green-700" : "bg-neutral-800"}`}>{STATUS[r.status]}</span>
					<span className="rounded-full bg-white px-3 py-1 text-sm text-neutral-800 ring-1 ring-neutral-200">
						{r.report_count} {r.report_count === 1 ? "report" : "reports"}
					</span>
					{r.pinned && (
						<Link href="/map" className="rounded-full bg-white px-3 py-1 text-sm text-green-800 ring-1 ring-neutral-200">
							On the map
						</Link>
					)}
				</div>
				{r.office && (
					<p className="mt-3 text-sm text-neutral-700">
						On the list for <span className="font-medium">{r.office}</span> in KwaraOne.
					</p>
				)}
				<p className="mt-1 text-xs text-neutral-500">
					Office from KwaraOne&apos;s directory notes{r.office_source ? ` (${r.office_source})` : ""}. Not confirmed routing: the office hasn&apos;t confirmed it receives these yet.
				</p>

				{r.status === "fixed" && (r.fix_note || r.fix_photo_url) && (
					<div className="mt-4 rounded-xl border border-green-200 bg-green-50 px-3 py-2.5 text-sm text-green-900">
						{r.fix_note && <p>Office note: {r.fix_note}</p>}
						{r.fix_photo_url && (
							// eslint-disable-next-line @next/next/no-img-element
							<img src={r.fix_photo_url} alt="Photo of the fix" className="mt-2 max-h-56 w-full rounded-lg object-cover" />
						)}
					</div>
				)}

				<h2 className="mt-6 text-sm font-semibold uppercase tracking-wide text-neutral-500">Activity</h2>
				<ol className="mt-2 border-l-2 border-green-700/20 pl-4">
					{page.events.map((e, i) => (
						<li key={i} className="relative pb-4">
							<span className={`absolute -left-[23px] top-1 h-3 w-3 rounded-full ${e.kind === "merged" ? "bg-amber-500" : "bg-green-700"}`} />
							<p className="text-sm text-neutral-900">
								<span className="font-semibold">{KIND[e.kind] ?? e.kind}.</span> {e.text}
							</p>
							<p className="text-xs text-neutral-500">
								{WHO[e.actor]} · {when(e.created_at)}
							</p>
						</li>
					))}
				</ol>
				<Link href="/" className="mt-2 inline-block text-sm text-green-800 underline">
					Report another problem
				</Link>
			</main>
		</div>
	);
}
