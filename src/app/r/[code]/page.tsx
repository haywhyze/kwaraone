"use client";

import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { useLive } from "@/lib/use-live";
import { AppHeader, Card, HeaderLink, PageError, PageLoading, Pill, SampleTag, SectionLabel, Timeline, TimelineItem } from "@/components/ui";
import { Evidence, ReportUpdate } from "@/components/report-update";
import { STATUS, progressLabel, type ReportEvent, type ReportStatus } from "@/lib/report-lifecycle";

type Page = {
	followerCount: number | null;
	following: boolean;
	followButton: string | null;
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
	const [joining, setJoining] = useState(false);
	const [followError, setFollowError] = useState("");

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

	async function follow() {
		setJoining(true);
		setFollowError("");
		const res = await fetch(`/api/r/${encodeURIComponent(code)}/follow`, { method: "PUT" }).catch(() => null);
		if (!res?.ok) {
			const body = await res?.json().catch(() => null) as { error?: string } | null;
			setFollowError(body?.error ?? "Couldn’t follow this report. Check your connection and try again.");
		}
		await load();
		setJoining(false);
	}

	if (!page) return error ? <PageError message={error} /> : <PageLoading label="Loading…" />;

	const r = page.report;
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
						<p className="text-lg font-semibold break-words text-accent-strong">{progressLabel(r.status, page.events)}</p>
						<p className="mt-1 text-sm text-ink-3">
							{r.status === "fixed" ? `Marked fixed · ${when(r.fixed_at ?? r.updated_at)}`
								: r.status === "new" ? "Waiting for the office to respond."
								: r.status === "reopened" ? "The office has been alerted to the dispute."
								: "Open · Updates from the office appear here."}
						</p>
					</div>
					{latestUpdate && (
						<a href="#latest-update" className="inline-flex min-h-11 items-center text-sm font-medium text-accent-strong underline underline-offset-2">
							Latest update · {when(latestUpdate.created_at)}
						</a>
					)}
					{page.followerCount != null && (
						<div className="mt-1 mb-2 border-t border-line pt-3 text-sm text-ink-2">
							<div className="flex flex-wrap items-center justify-between gap-2" aria-live="polite">
								<span>{page.followerCount} {page.followerCount === 1 ? "follower" : "followers"}</span>
								{page.following ? (
									<Link href="/#following" className="inline-flex min-h-11 items-center font-semibold text-accent-strong underline underline-offset-2">
										Following · View updates
									</Link>
								) : page.followButton && (
									<button type="button" disabled={joining} onClick={follow}
										className="min-h-11 rounded-control bg-accent px-3 py-2 font-semibold text-white disabled:opacity-50">
										{joining ? "Joining…" : page.followButton}
									</button>
								)}
							</div>
							{(page.following || r.status !== "fixed") && (
								<p className="mt-1 leading-snug">
									{page.following ? "Updates appear in chat on this browser." : "Get updates in chat. No name or contact details needed."}
								</p>
							)}
							{followError && !page.following && <p role="alert" className="mt-1 text-danger">{followError}</p>}
						</div>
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
								<span id={e === latestUpdate ? "latest-update" : undefined} className="scroll-mt-5 font-semibold break-words">{e.stage_label ?? KIND[e.kind] ?? e.kind}.</span> {e.text}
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
