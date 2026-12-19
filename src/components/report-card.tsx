"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { SampleTag } from "@/components/ui";
import { progressLabel } from "@/lib/report-lifecycle";
import { useReport } from "@/lib/use-report";

const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const at = (iso: string | null | undefined) => (iso ? time.format(new Date(iso)) : null);

type Step = { label: string; note: string | null; done: boolean };

/**
 * A filed report inside the chat: its code on the dusk gradient, then where it stands as steps
 * joined by the thread. Every step comes from the report itself (when it was filed, the office it
 * went to, a posted chase, the fix); a step that hasn't happened is shown as not yet, never guessed.
 * Until the report loads, or if it can't, the card is just the code and the link.
 */
export function ReportCard({ code, children }: { code: string; children?: ReactNode }) {
	const { page } = useReport(code, 30_000);
	const r = page?.report;
	const steps: Step[] = [];
	if (page && r) {
		const chased = page.events.findLast((e) => e.kind === "chased");
		const fixed = r.status === "fixed";
		steps.push({ label: "Filed", note: at(r.created_at), done: true });
		if (r.office) steps.push({ label: `Sent to ${r.office}`, note: r.lga ?? r.area, done: true });
		if (chased) steps.push({ label: "Chased", note: at(chased.created_at), done: true });
		else if (page.reminderDueAt) steps.push({ label: "We chase it", note: `If nobody picks it up by ${at(page.reminderDueAt)}`, done: false });
		if (!fixed && !["new", "reopened"].includes(r.status)) steps.push({ label: progressLabel(r.status, page.events), note: at(r.updated_at), done: true });
		if (r.status === "reopened") steps.push({ label: "Reopened", note: at(r.updated_at), done: true });
		steps.push({ label: "Fixed", note: fixed ? at(r.fixed_at ?? r.updated_at) : "You confirm it when it's done", done: fixed });
	}
	return (
		<Link href={`/r/${code}`} className="mt-3 block overflow-hidden rounded-control bg-surface shadow-card">
			<span className="dusk flex min-h-20 items-end gap-3 px-4 py-3">
				<span className="min-w-0 flex-1">
					<span className="block truncate text-sm text-cream/80">{r ? [r.summary, r.area].filter(Boolean).join(" · ") : "Report filed"}</span>
					<strong className="block font-display text-2xl font-medium tracking-tight tabular-nums">{code}</strong>
				</span>
				{r?.is_sample && <SampleTag />}
			</span>
			{steps.length > 0 && (
				<ol className="px-4 pt-4" aria-label="Where this report stands">
					{steps.map((step, i) => (
						<li key={i} className="relative pb-4 pl-9">
							{i < steps.length - 1 &&
								(steps[i + 1]!.done ? (
									<span aria-hidden className="thread-v absolute top-6 bottom-0 left-2" />
								) : (
									<span aria-hidden className="absolute top-7 bottom-1 left-[11px] border-l-2 border-dotted border-line" />
								))}
							<span
								aria-hidden
								className={`absolute top-0 left-0 grid size-6 place-items-center rounded-full ${step.done ? "bg-accent text-white" : "border-2 border-line bg-surface"}`}
							>
								{step.done && (
									<svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
										<path d="M5 12.5l4.5 4.5L19 7.5" />
									</svg>
								)}
							</span>
							<span className={`block text-base leading-6 break-words ${step.done ? "font-semibold text-ink" : "text-ink-2"}`}>
								{step.label}
								{!step.done && <span className="sr-only"> (not yet)</span>}
							</span>
							{step.note && <span className="block text-sm break-words text-ink-3">{step.note}</span>}
						</li>
					))}
				</ol>
			)}
			<span className={`flex items-center gap-3 px-4 py-3 ${steps.length ? "border-t border-line" : ""}`}>
				<span className="min-w-0 flex-1 text-xs text-ink-3">
					{page && (
						<>
							Source: KwaraOne reports
							<br />
							Checked {time.format(new Date(page.serverTime))}
						</>
					)}
					{children}
				</span>
				<span className="flex h-11 shrink-0 items-center rounded-control bg-accent px-4 text-base font-semibold text-white">Track report</span>
			</span>
		</Link>
	);
}
