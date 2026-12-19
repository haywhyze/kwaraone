"use client";

import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { useLive } from "@/lib/use-live";
import { AppHeader, Card, HeaderLink, PageError, PageLoading, Pill, SampleTag, SectionLabel, Steps, Timeline, TimelineItem } from "@/components/ui";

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
		seen_at?: string | null;
		fixed_at?: string | null;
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
const day = (iso?: string | null) => (iso ? new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short" }).format(new Date(iso)) : null);
const STATUS = { new: "New", seen: "Seen by office", in_progress: "In progress", fixed: "Fixed" } as const;
const KIND = { filed: "Filed", routed: "Routed", merged: "Merged", notified: "Listed", chased: "Chased", seen: "Seen", fixed: "Fixed", replied: "Reply" } as Record<string, string>;

export default function ReportPage() {
	const { code } = useParams<{ code: string }>();
	const [page, setPage] = useState<Page | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [showAll, setShowAll] = useState(false);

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

	if (!page) return error ? <PageError message={error} /> : <PageLoading label="Loading…" />;

	const r = page.report;
	// The report's journey in three steps, in the same words as its status.
	const steps = [
		{ label: STATUS.new, note: day(r.created_at) },
		{ label: r.status === "in_progress" ? STATUS.in_progress : STATUS.seen, note: day(r.seen_at) },
		{ label: STATUS.fixed, note: day(r.fixed_at) },
	];
	const current = r.status === "fixed" ? 2 : r.status === "new" ? 0 : 1;

	// When many residents report the same problem the log repeats itself: a "Merged" line and a
	// reply to that resident each time. Show the latest merge only, with the full log one tap away.
	const lastMerge = page.events.reduce((last, e, i) => (e.kind === "merged" ? i : last), -1);
	const brief = page.events.filter((e, i) => (e.kind === "merged" ? i === lastMerge : !(e.kind === "replied" && page.events[i - 1]?.kind === "merged")));
	const events = showAll ? page.events : brief;
	return (
		<div className="min-h-dvh bg-paper">
			<AppHeader>
				<HeaderLink href="/map">Map</HeaderLink>
			</AppHeader>
			<main className="mx-auto w-full max-w-md px-4 pt-6 pb-10">
				<p className="flex items-center gap-2 font-mono text-sm text-ink-3">
					{r.code}
					{r.is_sample && <SampleTag />}
				</p>
				<h1 className="mt-1 text-2xl leading-tight font-bold text-balance text-ink">{r.summary}</h1>
				<p className="mt-2 text-base text-ink-2">
					{r.area ?? "Area not placed"}
					{r.lga ? `, ${r.lga}` : ""} · <span className="capitalize">{r.category}</span>
				</p>
				<Card className="mt-5 px-4 pt-4 pb-3.5">
					<Steps steps={steps} current={current} />
				</Card>
				<div className="mt-3 flex flex-wrap items-center gap-2">
					<Pill>
						{r.report_count} {r.report_count === 1 ? "report" : "reports"}
					</Pill>
					{r.pinned && (
						<Pill tone="link" href="/map">
							On the map
						</Pill>
					)}
				</div>
				<div className="mt-5 space-y-1.5">
					{r.office && (
						<p className="text-base leading-normal text-ink-2">
							On the list for <span className="font-semibold text-ink">{r.office}</span> in KwaraOne.
						</p>
					)}
					<p className="text-sm leading-normal text-ink-3">
						Office from KwaraOne&apos;s directory notes{r.office_source ? ` (${r.office_source})` : ""}. Not confirmed routing: the office hasn&apos;t confirmed it receives these yet.
					</p>
				</div>

				{r.status === "fixed" && (r.fix_note || r.fix_photo_url) && (
					<div className="mt-5 rounded-control bg-accent-soft px-4 py-3 text-base leading-normal text-accent-strong">
						{r.fix_note && <p>Office note: {r.fix_note}</p>}
						{r.fix_photo_url && (
							// eslint-disable-next-line @next/next/no-img-element
							<img src={r.fix_photo_url} alt="Photo of the fix" className="mt-2 max-h-56 w-full rounded-tag object-cover" />
						)}
					</div>
				)}

				<div className="mt-8">
					<SectionLabel>Activity</SectionLabel>
				</div>
				<Card className="mt-2 px-4 py-4">
					{page.events.length === 0 && <p className="text-base text-ink-3">Nothing logged yet.</p>}
					<Timeline>
						{events.map((e, i) => (
							<TimelineItem key={i} tone={e.kind === "merged" ? "sample" : "accent"} meta={`${WHO[e.actor]} · ${when(e.created_at)}`}>
								<span className="font-semibold">{KIND[e.kind] ?? e.kind}.</span> {e.text}
							</TimelineItem>
						))}
					</Timeline>
					{brief.length < page.events.length && (
						<button
							type="button"
							onClick={() => setShowAll(!showAll)}
							aria-expanded={showAll}
							className="mt-4 flex h-11 w-full items-center justify-center rounded-control bg-sunken text-base font-medium text-ink active:bg-line"
						>
							{showAll ? "Show fewer" : `Show all ${page.events.length} entries`}
						</button>
					)}
				</Card>
				<Link href="/" className="mt-3 inline-flex min-h-11 items-center text-base text-accent-strong underline underline-offset-2">
					Report another problem
				</Link>
			</main>
		</div>
	);
}
