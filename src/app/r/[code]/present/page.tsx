"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { AppHeader, HeaderLink, PageError, PageLoading, SampleTag } from "@/components/ui";
import { Reminder } from "@/components/report-reminder";
import { Evidence } from "@/components/report-update";
import { evidenceAt, progressLabel, reportMoments, STATUS, type ReportEvent } from "@/lib/report-lifecycle";
import { useReport, type PublicReport } from "@/lib/use-report";

const labels: Record<string, string> = {
	...STATUS, filed: "Resident filed a report", routed: "Routed to the demo office",
	merged: "Another report joined this case", chased: "KwaraOne sent a reminder",
	evidence: "Resident added evidence", fixed: "Officer marked it fixed", reopened: "Resident reopened the case",
};
const actors = { resident: "Resident", agent: "KwaraOne", officer: "Demo officer" };
const stamp = new Intl.DateTimeFormat("en-GB", {
	timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit",
});
const label = (event: ReportEvent) => event.stage_label ?? labels[event.kind] ?? event.kind;
const button = "min-h-11 rounded-control px-3 text-sm font-semibold text-accent-strong hover:bg-accent-soft disabled:opacity-40";

export default function Presentation() {
	const { code } = useParams<{ code: string }>();
	const { page, error } = useReport(code, 5000);
	if (!page) return error ? <PageError message={error} /> : <PageLoading label="Loading the report…" />;
	return <Board key={page.report.code} page={page} error={error} />;
}

function Board({ page, error }: { page: PublicReport; error: string | null }) {
	const { report: r, followerCount } = page;
	const url = new URL(`/r/${r.code}`, window.location.origin).href;
	const [copy, setCopy] = useState("");
	// Freeze the replay when it starts. A live update cannot rewrite the scene being shown.
	const [replay, setReplay] = useState<{ events: ReportEvent[]; index: number; playing: boolean } | null>(null);
	const live = reportMoments(page.events);
	const moments = replay?.events ?? live;
	const index = replay?.index ?? moments.length - 1;
	const event = moments[index];
	const photos = evidenceAt(moments.slice(0, index + 1));
	const current = progressLabel(r.status, page.events);
	const spotlight = (i: number) => {
		setReplay({ events: moments, index: i, playing: false });
		document.getElementById("spotlight")?.scrollIntoView({ block: "start" });
	};
	const hasNew = replay && moments.at(-1)?.id !== live.at(-1)?.id;
	const joinable = followerCount !== null && r.status !== "fixed";
	const time = event?.created_at ?? r.updated_at;

	useEffect(() => {
		if (!replay?.playing) return;
		const timer = setTimeout(() => {
			const index = replay.index + 1;
			setReplay({ ...replay, index, playing: index < replay.events.length - 1 });
		}, 4000);
		return () => clearTimeout(timer);
	}, [replay]);

	async function copyLink() {
		try {
			await navigator.clipboard.writeText(url);
			setCopy("Link copied");
		} catch {
			setCopy(url);
		}
	}

	return (
		<div className="min-h-dvh bg-paper">
			<AppHeader subtitle={<span className="text-xs text-ink-3">Demo office</span>}>
				<HeaderLink href={`/r/${r.code}`}>Open report</HeaderLink>
				{r.pinned && <HeaderLink href={`/map?report=${r.code}`}>Map</HeaderLink>}
			</AppHeader>
			<main className="mx-auto max-w-6xl px-4 py-5 sm:px-8 sm:py-7">
				{error && <p className="mb-3 text-danger" role="alert">{error} Showing the last saved update.</p>}
				<div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold">
					<span className="text-accent-strong tabular-nums">{r.code}</span>
					{r.is_sample && <SampleTag />}
					<span className="min-w-0 break-words text-ink-2">{[r.area, r.lga].filter(Boolean).join(", ")}</span>
					<span className="ml-auto text-sm font-medium text-ink-3">All times WAT</span>
				</div>
				<h1 className="mb-5 font-display text-3xl leading-tight font-medium text-balance break-words sm:text-4xl lg:text-5xl">{r.summary}</h1>
				<div className="grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_16rem] lg:grid-cols-[minmax(0,1fr)_19rem]">
					<section id="spotlight" className="min-w-0 scroll-mt-3 overflow-hidden rounded-bubble bg-surface shadow-card" aria-label="Report events">
						<div className={`px-5 py-5 text-white sm:px-7 sm:py-6 ${event?.kind === "reopened" ? "bg-danger" : "bg-ink"}`}>
							<div className="flex flex-wrap items-center justify-between gap-2 text-sm text-cream">
								<strong className="inline-flex items-center gap-2">
									<span className="size-2 rounded-full bg-current" />
									{replay ? `Replay · ${index + 1} of ${moments.length}` : error ? "Last known update" : "Live report"}
								</strong>
								<time dateTime={time} className="tabular-nums">{stamp.format(new Date(time))}</time>
							</div>
							<div key={event?.id} className="message-in mt-4 break-words" aria-live="polite">
								<h2 className="text-2xl leading-tight font-bold tracking-tight sm:text-3xl">{event ? label(event) : current}</h2>
								{event?.text && event.text !== event.stage_label && event.kind !== "filed" && event.kind !== "routed" && (
									<p className="mt-2 text-base leading-snug text-cream sm:text-lg">{event.text}</p>
								)}
								{!event && r.fix_note && <p className="mt-2 text-cream">{r.fix_note}</p>}
							</div>
							{!replay && !error && (r.status === "new" || r.status === "reopened") && event?.kind !== "chased" && <div className="mt-3 text-cream"><Reminder key={page.serverTime} page={page} /></div>}
							<div className="mt-5 border-t border-white/20 pt-4 text-sm text-cream">
								<p className="break-words">Demo office · <strong>{r.office ?? "No office assigned"}</strong></p>
								{!replay && event && event.actor !== "officer" && event.kind !== "reopened" && <p className="mt-1 break-words">Current status · {current}</p>}
							</div>
						</div>
						{moments.length > 1 && (
							<div className="flex flex-wrap items-center justify-between gap-1 border-b border-line px-3 py-2 sm:px-5">
								{replay ? (
									<>
										<button className={button} disabled={!index} onClick={() => setReplay({ ...replay, index: index - 1, playing: false })}>Previous</button>
										<button className={button} onClick={() => setReplay({ ...replay, index: index === moments.length - 1 ? 0 : index, playing: !replay.playing })}>
											{replay.playing ? "Pause" : index === moments.length - 1 ? "Restart" : "Play"}
										</button>
										<button className={button} disabled={index === moments.length - 1} onClick={() => setReplay({ ...replay, index: index + 1, playing: false })}>Next</button>
										<button className={button + " bg-accent-soft"} onClick={() => setReplay(null)}>{hasNew ? "New update · Return to live" : "Return to live"}</button>
									</>
								) : (
									<>
										<button className={button + " flex items-center gap-2"} onClick={() => setReplay({ events: live, index: 0, playing: true })}>
											<svg viewBox="0 0 20 20" className="size-4" fill="currentColor" aria-hidden><path d="M4 2v16l13-8z" /></svg>
											Replay history
										</button>
										<span className="pr-2 text-sm text-ink-3">{moments.length} events</span>
									</>
								)}
							</div>
						)}
						{photos.length > 0 && (
							<div className="grid gap-4 border-b border-line p-4 sm:grid-cols-2 sm:px-6">
								{photos.map(photo => (
									<figure key={photo.id} className={photos.length === 1 ? "sm:col-span-2" : ""}>
										<figcaption className="text-sm font-semibold break-words">
											{photo.kind === "reopened" ? "Dispute evidence" : photo.kind === "fixed" ? "Officer’s repair" : photo.actor === "resident" ? "Resident’s evidence" : "Work in progress"}
											<time dateTime={photo.created_at} className="ml-2 text-xs font-normal text-ink-3">{stamp.format(new Date(photo.created_at))}</time>
										</figcaption>
										<Evidence url={photo.media_url!} />
									</figure>
								))}
							</div>
						)}
						<ol className="divide-y divide-line px-5 sm:px-7">
							{moments.slice(0, index).reverse().map((item, i) => (
								<li key={item.id}>
									<button className="flex min-h-14 w-full items-center gap-3 py-2 text-left hover:text-accent" onClick={() => spotlight(index - i - 1)}>
										<span className="min-w-0 flex-1 break-words">
											<span className="block text-xs text-ink-3">{item.kind === "filed" ? "Resident" : actors[item.actor]}</span>
											<strong className="font-semibold">{label(item)}</strong>
										</span>
										<time dateTime={item.created_at} className="text-xs text-ink-3 tabular-nums sm:text-sm">{stamp.format(new Date(item.created_at))}</time>
									</button>
								</li>
							))}
						</ol>
					</section>
					<aside className="row-start-1 flex min-w-0 flex-col gap-3 md:sticky md:top-4 md:col-start-2">
						<div className="flex items-center justify-evenly divide-x divide-line rounded-control bg-surface py-3 shadow-card" aria-live="polite">
							{[[r.report_count, r.report_count === 1 ? "report" : "reports"], [1, "issue"], ...(followerCount == null ? [] : [[followerCount, followerCount === 1 ? "follower" : "followers"]])].map(([n, title]) => (
								<div key={title} className="flex-1 text-center">
									<strong key={n} className="message-in block text-2xl text-accent-strong tabular-nums sm:text-3xl">{n}</strong>
									<span className="text-sm text-ink-2">{title}</span>
								</div>
							))}
						</div>
						<div className="flex items-center gap-3 rounded-bubble bg-surface p-3 shadow-card md:block md:p-5 md:text-center">
							<QRCodeSVG value={url} level="M" marginSize={4} size={256} title={`Open report ${r.code}`} className="size-28 shrink-0 md:mx-auto md:size-full" />
							<div className="min-w-0">
								<h2 className="text-lg font-bold leading-tight md:mt-2 md:text-xl">{joinable ? "Scan to join this report" : "Scan to see the report"}</h2>
								<p className="mt-1 text-sm text-ink-2">{joinable ? "Tap “Me too” to follow updates in chat." : "Open the full timeline on your phone."}</p>
								<button className={button + " mt-1 underline"} onClick={copyLink}>Copy report link</button>
								{copy && <p className="text-sm break-all text-accent-strong" role="status">{copy}</p>}
							</div>
						</div>
						<p className="text-sm text-ink-3">Counts and QR code show the current report. This demo uses a simulated office.</p>
					</aside>
				</div>
			</main>
		</div>
	);
}
