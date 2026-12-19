"use client";

import { InboxBell } from "@/components/inbox";
import { VerifiedBadge } from "@/components/sign-in";
import { splitReview } from "@/lib/auth/types";
import Link from "next/link";
import { useCallback, useState } from "react";
import { useParams } from "next/navigation";
import { useLive } from "@/lib/use-live";
import { AppHeader, Card, PageError, PageLoading, SampleTag, SectionLabel, Timeline, TimelineItem } from "@/components/ui";

type Page = {
	request: {
		code: string;
		status: string;
		quote_amount: number | null;
		scheduled_at: string | null;
		attributes: { details?: string; student_first_name?: string; subject?: string; level?: string; day_time?: string };
		rating?: number | null;
		review?: string | null;
		created_at: string;
		updated_at: string;
	};
	provider: { name: string; area: string | null; contact_label: string | null; is_sample: boolean; rating?: { average: number | null; count: number } } | null;
	offering: string | null;
	events: { created_at: string; actor: "agent" | "provider" | "resident"; kind: string; text: string | null; data?: { lesson_date?: string; note?: string; homework?: string } | null }[];
	miniapp: { title: string; requestNoun: string; providerNoun: string } | null;
};

const naira = (n: number) => `₦${Number(n).toLocaleString("en-NG")}`;
const when = (iso: string) =>
	new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const WHO = { agent: "KwaraOne", provider: "Provider", resident: "You" } as const;
/** States after the resident accepted a quote: the quote is now the agreed price. */
const AGREED = new Set(["accepted", "in_progress", "done", "reviewed"]);

export default function RequestPage() {
	const { code } = useParams<{ code: string }>();
	const [page, setPage] = useState<Page | null>(null);
	const [error, setError] = useState<string | null>(null);

	const load = useCallback(async () => {
		const res = await fetch(`/api/req/${encodeURIComponent(code)}`, { cache: "no-store" }).catch(() => null);
		if (!res) return;
		const body = (await res.json().catch(() => null)) as (Page & { error?: string }) | null;
		if (!res.ok || !body) {
			setError(body?.error ?? "Couldn't load this request.");
			return;
		}
		setError(null);
		setPage(body);
	}, [code]);

	useLive(page ? `req:${page.request.code}` : null, load);

	if (!page) return error ? <PageError message={error} /> : <PageLoading label="Loading…" />;

	const { request: r, provider } = page;
	return (
		<div className="min-h-dvh bg-paper">
			<AppHeader subtitle={<span className="text-xs text-ink-3">Request details</span>}>
				<InboxBell />
			</AppHeader>
			<main className="mx-auto w-full max-w-xl px-4 pt-6 pb-10">
				<Card className="overflow-hidden p-4 sm:p-6">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<p className="text-lg font-bold tracking-tight tabular-nums">{r.code}</p>
						<span className="rounded-control bg-accent-soft px-3 py-1 text-sm font-semibold text-accent-strong capitalize">{r.status.replace(/_/g, " ")}</span>
					</div>
					<h1 className="mt-3 text-2xl leading-tight font-bold tracking-tight break-words">{r.attributes.details ?? `Your ${page.miniapp?.requestNoun ?? "request"}`}</h1>
					{provider && (
						<div className="mt-4 border-t border-line pt-4">
							<SectionLabel>{page.miniapp?.providerNoun ?? "Provider"}</SectionLabel>
							<p className="mt-1 flex flex-wrap items-center gap-2 font-bold break-words">
								{provider.name}{provider.is_sample && <SampleTag />}
							</p>
							<p className="text-sm text-ink-2">{[provider.area, page.offering].filter(Boolean).join(" · ")}</p>
							{provider.rating && (
								<p className="mt-1 text-sm font-semibold text-accent-strong">
									{provider.rating.count ? `★ ${provider.rating.average} (${provider.rating.count} review${provider.rating.count === 1 ? "" : "s"})` : "No reviews yet"}
								</p>
							)}
						</div>
					)}
					{r.quote_amount != null && (
						<div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-control bg-accent-soft px-4 py-3 font-semibold text-accent-strong">
							{AGREED.has(r.status) ? "Agreed price" : "Quote"}
							<strong className="text-xl tabular-nums">{naira(r.quote_amount)}</strong>
						</div>
					)}
					{r.scheduled_at && <p className="mt-3 text-sm font-semibold text-ink-2">{when(r.scheduled_at)}</p>}
				</Card>
				{r.rating != null && (
					<Card className="mt-3 px-4 py-3 text-base text-ink">
						<span className="text-sample-ink" aria-label={`${r.rating} out of 5 stars`}>{"★".repeat(r.rating)}<span className="text-line">{"★".repeat(5 - r.rating)}</span></span>
						{splitReview(r.review).text ? <span className="ml-2">{splitReview(r.review).text}</span> : null}
						{splitReview(r.review).author && (
							<span className="mt-1 block text-sm text-ink-3">
								{[splitReview(r.review).author!.name, splitReview(r.review).author!.area].filter(Boolean).join(" · ")} <VerifiedBadge />
							</span>
						)}
					</Card>
				)}
				<p className="mt-3 text-sm leading-normal text-ink-3">Payment goes directly to the {page.miniapp?.providerNoun ?? "provider"} for now. KwaraOne records the agreed price.</p>

				{r.attributes.student_first_name && <Lessons page={page} />}

				<div className="mt-8">
					<SectionLabel>Timeline</SectionLabel>
				</div>
				<Card className="mt-2 px-4 py-4">
					{page.events.length === 0 && <p className="text-base text-ink-3">Nothing logged yet.</p>}
					<Timeline>
						{page.events.map((e, i) => (
							<TimelineItem
								key={i}
								tone={e.kind === "nudge" ? "sample" : "accent"}
								meta={`${e.actor === "provider" && page.miniapp ? page.miniapp.providerNoun.charAt(0).toUpperCase() + page.miniapp.providerNoun.slice(1) : WHO[e.actor]} · ${when(e.created_at)}`}
							>
								{e.text ?? e.kind}
							</TimelineItem>
						))}
					</Timeline>
				</Card>
				<Link href="/" className="mt-3 inline-flex min-h-11 items-center text-base text-accent-strong underline underline-offset-2">Ask KwaraOne to change it</Link>
			</main>
		</div>
	);
}

/** Lesson teachers: the booking and every lesson's note and homework, newest first. */
function Lessons({ page }: { page: Page }) {
	const a = page.request.attributes;
	const lessons = page.events.filter((e) => e.kind === "lesson_held" || e.kind === "lesson_missed").reverse();
	const homework = lessons.find((e) => e.data?.homework)?.data?.homework;
	const day = (d: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(new Date(`${d}T00:00:00Z`));
	return (
		<Card className="mt-6 p-4">
			<h2 className="text-lg font-semibold text-ink">
				{a.student_first_name}&apos;s {a.subject} lessons
			</h2>
			<p className="text-base text-ink-2">
				{a.level} · {a.day_time}
			</p>
			{homework && (
				<p className="mt-3 rounded-tag bg-sample px-3 py-2 text-base text-sample-ink">
					<span className="font-semibold">Latest homework:</span> {homework}
				</p>
			)}
			{lessons.length === 0 ? (
				<p className="mt-3 text-base text-ink-3">Notes and homework from each lesson will show here.</p>
			) : (
				<ul className="mt-3 divide-y divide-line">
					{lessons.map((e, i) => (
						<li key={i} className="py-3 text-base">
							<p className="flex items-center gap-2">
								<span className="font-semibold text-ink">{e.data?.lesson_date ? day(e.data.lesson_date) : when(e.created_at)}</span>
								<span className={`rounded-tag px-1.5 py-0.5 text-xs font-semibold ${e.kind === "lesson_held" ? "bg-accent-soft text-accent-strong" : "bg-danger-soft text-danger"}`}>
									{e.kind === "lesson_held" ? "Held" : "Missed"}
								</span>
							</p>
							{e.data?.note && <p className="mt-0.5 text-ink-2">{e.data.note}</p>}
							{e.data?.homework && (
								<p className="mt-0.5 text-ink-2">
									<span className="font-semibold">Homework:</span> {e.data.homework}
								</p>
							)}
						</li>
					))}
				</ul>
			)}
		</Card>
	);
}
