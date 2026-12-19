"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { SampleTag } from "@/components/ui";
import { STATUS, type ReportStatus } from "@/lib/report-lifecycle";
import { useLive } from "@/lib/use-live";

type Update = { id: number; kind: ReportStatus; stage_label: string | null; created_at: string; note: string | null; has_media: boolean };
type FollowedReport = { code: string; summary: string; is_sample: boolean; updates: Update[] };

const time = new Intl.DateTimeFormat("en-GB", {
	timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
});

function UpdateLine({ update }: { update: Update }) {
	return (
		<p className="break-words">
			<span className="font-semibold text-accent-strong">{update.stage_label ?? STATUS[update.kind]}</span>
			{" · "}<time dateTime={update.created_at} className="text-xs text-ink-3">{time.format(new Date(update.created_at))}</time>
			{update.has_media && <span className="text-xs text-ink-3"> · Evidence attached</span>}
			{update.note && <span className="mt-0.5 block text-ink-2">{update.note}</span>}
		</p>
	);
}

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
		<section id="following" aria-label="Reports you follow" className="my-5 scroll-mt-16 rounded-control bg-surface px-4 py-3 text-sm text-ink shadow-card">
			<h2 className="font-semibold">Reports you follow</h2>
			<ul className="divide-y divide-line" aria-live="polite">
				{reports.map((r) => (
					<li key={r.code} className="py-1">
						<Link href={`/r/${r.code}`} className="block min-h-11 py-2">
							<p className="mb-1 break-words text-ink-2">
								<span className="font-bold text-accent-strong tabular-nums">{r.code}</span>{" "}
								{r.is_sample && <SampleTag />} {r.summary}
							</p>
							{r.updates.length ? <UpdateLine update={r.updates[0]} /> : <span className="text-ink-3">Following · Waiting for an update</span>}
						</Link>
						{r.updates.length > 1 && (
							<details>
								<summary className="min-h-11 cursor-pointer py-3 text-accent-strong underline">Earlier updates ({r.updates.length - 1})</summary>
								<ol className="space-y-2 border-l-2 border-line pl-3">
									{r.updates.slice(1).map((e) => <li key={e.id}><Link href={`/r/${r.code}`} className="block min-h-11"><UpdateLine update={e} /></Link></li>)}
								</ol>
							</details>
						)}
					</li>
				))}
			</ul>
		</section>
	);
}
