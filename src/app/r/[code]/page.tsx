"use client";

import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { useLive } from "@/lib/use-live";
import { AppHeader, Card, HeaderLink, PageError, PageLoading, Pill, SampleTag, SectionLabel, Timeline, TimelineItem } from "@/components/ui";
import { Evidence, ReportUpdate } from "@/components/report-update";
import { STATUS, STAGES, nextStage, type ReportEvent, type ReportStatus } from "@/lib/report-lifecycle";

type Page = {
	canAttach: boolean;
	canDispute: boolean;
	report: {
		code: string;
		category: string;
		summary: string;
		area: string | null;
		lga: string | null;
		office: string | null;
		office_source: string | null;
		status: ReportStatus;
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
	events: ReportEvent[];
};

const when = (iso: string) =>
	new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const WHO = { agent: "KwaraOne", officer: "Officer", resident: "Resident" } as const;
const KIND: Record<string, string> = {
	...STATUS, filed: "Filed", routed: "Routed", merged: "Merged", notified: "Listed",
	chased: "Chased", replied: "Reply", evidence: "Resident evidence", reopened: "Fix disputed · Reopened",
};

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
	const next = nextStage(r.status);
	const reached = next ? STAGES.indexOf(next) : STAGES.length;
	const legacyFix = r.status === "fixed" && !page.events.some((e) => e.kind === "fixed");

	// When many residents report the same problem the log repeats itself: a "Merged" line and a
	// reply to that resident each time. Show the latest merge only, with the full log one tap away.
	const lastMerge = page.events.reduce((last, e, i) => (e.kind === "merged" ? i : last), -1);
	const brief = page.events.filter((e, i) => (e.kind === "merged" ? i === lastMerge : !(e.kind === "replied" && page.events[i - 1]?.kind === "merged")));
	const events = showAll ? page.events : brief;
	const latestUpdate = events.findLast((e) => e.kind !== "replied");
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
					<div role="status">
						<p className="text-lg font-semibold text-accent-strong">{STATUS[r.status]}</p>
						<ol aria-label="Office stages" className="my-2 flex gap-1">
							{STAGES.map((stage, i) => (
								<li key={stage} aria-current={i === reached - 1 ? "step" : undefined}
									className={`h-1.5 flex-1 rounded-full ${i < reached ? "bg-accent" : "bg-line"}`}>
									<span className="sr-only">{STATUS[stage]}{i >= reached && " (not yet)"}</span>
								</li>
							))}
						</ol>
						<p className="text-sm text-ink-3">
							{next ? reached === 0 ? "Waiting for the office to acknowledge this report." : `Next · ${STATUS[next]}` : `Marked fixed · ${when(r.fixed_at ?? r.updated_at)}`}
						</p>
					</div>
					{latestUpdate && (
						<a href="#latest-update" className="inline-flex min-h-11 items-center text-sm font-medium text-accent-strong underline underline-offset-2">
							Latest update · {when(latestUpdate.created_at)}
						</a>
					)}
					{(page.canAttach || page.canDispute) && (
						<div className="mt-1">
							<ReportUpdate key={r.fixed_at ?? r.code} code={r.code} action={page.canDispute ? "dispute" : "attach"} fixedAt={r.fixed_at} onChange={load} />
						</div>
					)}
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
						Office from KwaraOne&apos;s directory notes{r.office_source ? ` (${r.office_source})` : ""}. This directory doesn’t confirm that the office accepts reports here.
					</p>
				</div>

				{legacyFix && (r.fix_note || r.fix_photo_url) && (
					<div className="mt-5 rounded-control bg-accent-soft px-4 py-3 text-base leading-normal text-accent-strong">
						{r.fix_note && <p>Office note: {r.fix_note}</p>}
						{r.fix_photo_url && <Evidence url={r.fix_photo_url} />}
					</div>
				)}

				<div className="mt-8">
					<SectionLabel>Report timeline</SectionLabel>
				</div>
				<Card className="mt-2 px-4 py-4">
					{page.events.length === 0 && <p className="text-base text-ink-3">Nothing logged yet.</p>}
					<Timeline>
						{events.map((e) => (
							<TimelineItem key={e.id} tone={e.kind === "merged" ? "sample" : "accent"} meta={`${WHO[e.actor]} · ${when(e.created_at)}`}>
								<span id={e === latestUpdate ? "latest-update" : undefined} className="scroll-mt-5 font-semibold">{KIND[e.kind] ?? e.kind}.</span> {e.text}
								{e.media_url && <Evidence url={e.media_url} />}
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
