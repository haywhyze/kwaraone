"use client";

import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { useLive } from "@/lib/use-live";
import { AppHeader, Card, HeaderLink, PageError, PageLoading, SampleTag, SectionLabel } from "@/components/ui";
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
	new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(
		new Date(iso),
	);
const day = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short" });
const WHO = { agent: "KwaraOne", officer: "Officer", resident: "Resident" } as const;
const KIND: Record<string, string> = {
	...STATUS,
	filed: "Filed",
	routed: "Routed",
	merged: "Merged",
	notified: "Listed",
	chased: "Reminder sent",
	replied: "Reply",
	evidence: "Resident evidence",
	reopened: "Fix disputed · Reopened",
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
		if (!res) {
			if (mine === latest.current) setError("Couldn’t refresh this report. Check your connection and try again.");
			return;
		}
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
			const body = (await res?.json().catch(() => null)) as { error?: string } | null;
			setFollowError(body?.error ?? "Couldn’t follow this report. Check your connection and try again.");
		}
		await load();
		setJoining(false);
	}

	if (!page) return error ? <PageError message={error} /> : <PageLoading label="Loading…" />;

	const r = page.report;
	const legacyFix = r.status === "fixed" && !page.events.some((e) => e.kind === "fixed");

	// Officers can name stages freely, repeat a stage, or fix the issue directly.
	// Use the posted history in order, never infer missing steps from today's status.
	const stages = page.events.filter((event) => event.actor === "officer" || event.kind === "reopened" || event.kind === "evidence");
	const compact = stages.length ? stages : page.events;
	const entries = showAll ? page.events : compact;
	const latestUpdate = entries.at(-1);
	const hasActions = page.canAttach || page.canDispute || page.followerCount != null;
	const status = progressLabel(r.status, page.events);
	return (
		<div className="min-h-dvh bg-paper">
			<AppHeader subtitle={<span className="text-xs text-ink-3">Report details</span>}>
				<HeaderLink href="/map">Map</HeaderLink>
				<HeaderLink href="/">Chat</HeaderLink>
			</AppHeader>
			<main className="mx-auto w-full max-w-xl px-4 pt-5 pb-10 sm:pt-8 lg:max-w-5xl lg:px-8">
				{error && (
					<p role="alert" className="mb-4 text-sm text-danger">
						{error}
					</p>
				)}
				<div className="grid items-start gap-4 lg:grid-cols-[3fr_2fr] lg:gap-6">
					<Card className="min-w-0 overflow-hidden">
						<div className="border-b border-line px-4 py-4 sm:px-6 sm:py-5">
							<div className="flex flex-wrap items-center gap-2">
								<p className="text-lg font-bold tracking-tight tabular-nums">{r.code}</p>
								{r.is_sample && <SampleTag />}
								<span
									role="status"
									className={`ml-auto max-w-full rounded-control px-3 py-1 text-sm font-semibold break-words ${r.status === "reopened" ? "bg-danger-soft text-danger" : "bg-accent-soft text-accent-strong"}`}
								>
									{status}
								</span>
							</div>
							<h1 className="mt-3 text-2xl leading-tight font-bold tracking-tight break-words text-ink">{r.summary}</h1>
							<p className="mt-1 text-sm break-words text-ink-3">
								{[r.area ?? "Area not placed", r.lga].filter(Boolean).join(", ")} · <span className="capitalize">{r.category}</span>
							</p>
							{r.status === "new" && <p className="mt-2 text-sm text-ink-2">Waiting for the office to respond.</p>}
							{r.status === "reopened" && <p className="mt-2 text-sm text-danger">The office has been alerted to the dispute.</p>}
							{legacyFix && (
								<div className="mt-3 rounded-control bg-accent-soft p-3 text-sm break-words text-accent-strong">
									<p className="font-semibold">Marked fixed · {when(r.fixed_at ?? r.updated_at)}</p>
									{r.fix_note && <p className="mt-1">{r.fix_note}</p>}
									{r.fix_photo_url && <Evidence url={r.fix_photo_url} />}
								</div>
							)}
						</div>
						<div className="px-4 pt-4 sm:px-6">
							<div className="mb-4 flex items-center justify-between gap-2">
								<SectionLabel>Report timeline</SectionLabel>
								{entries.length > 5 && (
									<a href="#latest-update" className="-my-3 inline-flex min-h-11 items-center text-sm font-semibold text-accent-strong hover:underline">
										Latest update ↓
									</a>
								)}
							</div>
							{!entries.length && <p className="pb-4 text-sm text-ink-3">No updates logged yet.</p>}
							<ol className="pb-4">
								{entries.map((event) => (
									<UpdateRow key={event.id} event={event} latest={event === latestUpdate} detailed={showAll || !stages.length} />
								))}
							</ol>
							{compact.length < page.events.length && (
								<button
									type="button"
									onClick={() => setShowAll(!showAll)}
									aria-expanded={showAll}
									className="flex min-h-12 w-full items-center justify-between border-t border-line text-sm font-semibold text-accent-strong hover:underline"
								>
									{showAll ? "Show progress only" : `Show all ${page.events.length} entries`}
									<span aria-hidden className="text-xl">
										{showAll ? "−" : "+"}
									</span>
								</button>
							)}
						</div>
					</Card>
					<div className="min-w-0 space-y-4">
						{hasActions && (
							<Card className="px-4 pt-3 pb-2 sm:px-5">
								{(page.canAttach || page.canDispute) && (
									<div className={page.followerCount != null ? "mb-2 border-b border-line pb-3" : "pb-1"}>
										<ReportUpdate key={r.fixed_at ?? r.code} code={r.code} action={page.canDispute ? "dispute" : "attach"} fixedAt={r.fixed_at} onChange={load} />
									</div>
								)}
								{page.followerCount != null && (
									<div className="pb-2 text-sm text-ink-2">
										<div className="flex flex-wrap items-center justify-between gap-2" aria-live="polite">
											<span>
												{page.followerCount} {page.followerCount === 1 ? "follower" : "followers"}
											</span>
											{page.following ? (
												<Link href="/#following" className="inline-flex min-h-11 items-center font-semibold text-accent-strong underline underline-offset-2">
													Following · View updates
												</Link>
											) : (
												page.followButton && (
													<button
														type="button"
														disabled={joining}
														onClick={follow}
														className="min-h-11 rounded-control bg-accent px-3 py-2 font-semibold text-white hover:bg-accent-strong disabled:opacity-50"
													>
														{joining ? "Joining…" : page.followButton}
													</button>
												)
											)}
										</div>
										{(page.following || r.status !== "fixed") && (
											<p className="mt-1 leading-snug">
												{page.following ? "Updates appear in chat on this browser." : "Get updates in chat. No name or contact details needed."}
											</p>
										)}
										{followError && !page.following && (
											<p role="alert" className="mt-1 text-danger">
												{followError}
											</p>
										)}
									</div>
								)}
							</Card>
						)}
						<Card className="px-4 pt-4 pb-2 sm:px-5">
							<div className="flex items-center gap-2">
								<SectionLabel>Office</SectionLabel>
								{r.office && <SampleTag />}
							</div>
							<p className="mt-2 font-semibold break-words">{r.office ?? "No office listed"}</p>
							<p className="mt-1 text-sm break-words text-ink-3">
								{r.office_source ?? "KwaraOne directory"} · This demo doesn’t confirm that an office accepts reports here.
							</p>
							<div className="mt-3 flex min-h-12 items-center justify-between gap-2 border-t border-line text-sm">
								<span className="font-semibold">
									{r.report_count} {r.report_count === 1 ? "report" : "reports"}
								</span>
								{r.pinned && (
									<Link
										href={`/map?report=${encodeURIComponent(r.code)}`}
										className="inline-flex min-h-11 items-center font-semibold text-accent-strong hover:underline"
									>
										View on map →
									</Link>
								)}
							</div>
						</Card>
						<Link href="/" className="inline-flex min-h-11 items-center px-1 font-semibold text-accent-strong hover:underline">
							← Back to chat
						</Link>
					</div>
				</div>
			</main>
		</div>
	);
}

function UpdateRow({ event, latest, detailed }: { event: ReportEvent; latest: boolean; detailed: boolean }) {
	const dispute = event.kind === "reopened";
	const label = event.stage_label ?? KIND[event.kind] ?? event.kind;
	const stamp = when(event.created_at);
	return (
		<li id={latest ? "latest-update" : undefined} className="message-in group relative scroll-mt-4 pb-4 pl-9 last:pb-0">
			<span aria-hidden className="absolute top-5 bottom-0 left-[11px] w-0.5 bg-accent group-last:hidden" />
			<span
				aria-hidden
				className={`absolute top-0 left-0 grid size-6 place-items-center rounded-full text-white ${dispute ? "bg-danger" : "bg-accent"} ${latest && !dispute ? "ring-4 ring-accent-soft" : ""}`}
			>
				<svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
					<path d={dispute ? "M12 6v8m0 4h.01" : "m5 12 4 4L19 6"} />
				</svg>
			</span>
			<div className="flex items-baseline justify-between gap-2">
				<p className={`min-w-0 font-bold break-words ${dispute ? "text-danger" : "text-ink"}`}>{label}</p>
				{!detailed && (
					<time dateTime={event.created_at} title={stamp} aria-label={stamp} className="shrink-0 text-xs font-semibold text-ink-3">
						{day.format(new Date(event.created_at))}
					</time>
				)}
			</div>
			{event.text && event.text !== label && <p className="mt-0.5 text-sm leading-normal break-words text-ink-2">{event.text}</p>}
			{event.media_url && <Evidence url={event.media_url} />}
			{detailed && (
				<p className="mt-1 text-xs text-ink-3">
					{WHO[event.actor]} · <time dateTime={event.created_at}>{stamp}</time>
				</p>
			)}
		</li>
	);
}
