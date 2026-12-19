"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { SampleTag } from "@/components/ui";
import type { ReportStatus } from "@/lib/report-lifecycle";
import { useLive } from "@/lib/use-live";
import { useReport } from "@/lib/use-report";

type Update = { id: number; kind: ReportStatus; stage_label: string | null; created_at: string; note: string | null; has_media: boolean };
type FollowedReport = { code: string; summary: string; is_sample: boolean; updates: Update[] };

/** Only the current browser's follows. Re-fetch the whole history after a missed ping. */
export function FollowedReports() {
	const [reports, setReports] = useState<FollowedReport[]>([]);
	const latest = useRef(0);
	const load = useCallback(async () => {
		const mine = ++latest.current;
		const result = await fetch("/api/r/following", { cache: "no-store" })
			.then((res) => res.ok ? res.json() as Promise<FollowedReport[]> : null).catch(() => null);
		if (result && latest.current === mine) setReports(result);
	}, []);

	useLive(reports.map((r) => `rep:${r.code}`), load, reports.length ? 10_000 : 0);
	// Pick up a follow made in another tab, including the first one.
	useEffect(() => {
		window.addEventListener("focus", load);
		return () => window.removeEventListener("focus", load);
	}, [load]);

	if (!reports.length) return null;
	return (
		<section id="following" aria-label="Reports you follow" className="my-5 scroll-mt-16">
			<ul className="space-y-3" aria-live="polite">
				{reports.map((r) => (
					<li key={r.code}>
						<Link href={`/r/${r.code}`} className="block rounded-control bg-surface p-4 text-ink shadow-card">
							<span className="flex items-center gap-2">
								<span className="text-xs font-semibold tracking-wider text-ink-3 uppercase">Your report</span>
								{r.is_sample && <SampleTag />}
								<span className="ml-auto text-sm font-semibold text-accent-strong tabular-nums">{r.code}</span>
							</span>
							<span className="mt-3 block text-base leading-snug font-semibold break-words">{r.summary}</span>
							<MiniThread code={r.code} fixed={r.updates[0]?.kind === "fixed"} />
						</Link>
					</li>
				))}
			</ul>
		</section>
	);
}

/**
 * Filed, Routed, Chased, Fixed, joined by the thread up to where the report has got to. Each stop
 * is ticked only from the report itself: an office it was sent to, a posted chase, the fix.
 */
function MiniThread({ code, fixed }: { code: string; fixed: boolean }) {
	const { page } = useReport(code, 30_000);
	const done = [
		true,
		!!page && (!!page.report.office || page.events.some((e) => e.kind === "routed")),
		!!page && page.events.some((e) => e.kind === "chased"),
		fixed || page?.report.status === "fixed",
	];
	const labels = ["Filed", "Routed", "Chased", "Fixed"];
	const current = done.lastIndexOf(true);
	return (
		<>
			<span aria-hidden className="mt-4 flex items-center">
				{done.map((reached, i) => (
					<span key={i} className={`flex items-center ${i < 3 ? "flex-1" : ""}`}>
						<span className={`grid size-4 shrink-0 place-items-center rounded-full ${reached ? "bg-accent text-white" : "border-2 border-line bg-surface"}`}>
							{reached && (
								<svg viewBox="0 0 24 24" className="size-2.5" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
									<path d="M5 12.5l4.5 4.5L19 7.5" />
								</svg>
							)}
						</span>
						{i < 3 && (i < current ? <span className="thread-h flex-1" /> : <span className="mx-1 flex-1 border-t-2 border-dotted border-line" />)}
					</span>
				))}
			</span>
			{/* Each label sits under its dot: the dots are 16px wide and spread edge to edge. */}
			<span className="relative mt-1.5 block h-4 text-xs leading-4">
				{labels.map((label, i) => (
					<span
						key={label}
						style={i === 0 ? { left: 0 } : i === 3 ? { right: 0 } : { left: `calc(8px + (100% - 16px) * ${i} / 3)`, transform: "translateX(-50%)" }}
						className={`absolute top-0 whitespace-nowrap ${i === current ? "font-bold text-ink" : "text-ink-3"}`}
					>
						{label}
						{!done[i] && <span className="sr-only"> (not yet)</span>}
					</span>
				))}
			</span>
		</>
	);
}
