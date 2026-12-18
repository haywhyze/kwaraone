"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { useParams } from "next/navigation";
import { useLive } from "@/lib/use-live";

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

	if (!page) return <div className="flex min-h-dvh items-center justify-center bg-neutral-50 px-6 text-center text-neutral-500">{error ?? "Loading…"}</div>;

	const { request: r, provider } = page;
	return (
		<div className="min-h-dvh bg-neutral-50">
			<header className="flex items-center gap-2 border-b border-neutral-200 bg-white px-4 py-3">
				<Link href="/" className="flex items-center gap-2">
					<span aria-hidden className="flex h-8 w-8 items-center justify-center rounded-lg bg-green-700 text-sm font-bold text-white">K</span>
					<span className="text-lg font-bold tracking-tight text-green-800">KwaraOne</span>
				</Link>
			</header>
			<main className="mx-auto w-full max-w-md px-4 py-5">
				<p className="font-mono text-sm text-neutral-500">{r.code}</p>
				<h1 className="mt-0.5 text-xl font-bold text-neutral-900">{r.attributes.details ?? `Your ${page.miniapp?.requestNoun ?? "request"}`}</h1>
				<div className="mt-3 flex flex-wrap items-center gap-2">
					<span className="rounded-full bg-green-700 px-3 py-1 text-sm font-semibold capitalize text-white">{r.status.replace(/_/g, " ")}</span>
					{r.quote_amount != null && (
						<span className="rounded-full bg-white px-3 py-1 text-sm text-neutral-800 ring-1 ring-neutral-200">
							{AGREED.has(r.status) ? "Agreed price" : "Quote"} {naira(r.quote_amount)}
						</span>
					)}
					{r.scheduled_at && <span className="rounded-full bg-white px-3 py-1 text-sm text-neutral-800 ring-1 ring-neutral-200">{when(r.scheduled_at)}</span>}
				</div>
				{provider && (
					<p className="mt-3 text-sm text-neutral-700">
						{page.miniapp ? `${page.miniapp.providerNoun.charAt(0).toUpperCase()}${page.miniapp.providerNoun.slice(1)}: ` : ""}
						<span className="font-medium">{provider.name}</span>
						{provider.area ? `, ${provider.area}` : ""}
						{provider.is_sample && <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-800">sample</span>}
						{page.offering ? ` · ${page.offering}` : ""}
						{provider.rating && (
							<span className="ml-1.5 text-neutral-500">
								{provider.rating.count ? `★ ${provider.rating.average} (${provider.rating.count} review${provider.rating.count === 1 ? "" : "s"})` : "No reviews yet"}
							</span>
						)}
					</p>
				)}
				{r.rating != null && (
					<p className="mt-2 rounded-lg bg-white px-3 py-2 text-sm text-neutral-800 ring-1 ring-neutral-200">
						<span className="text-amber-500" aria-label={`${r.rating} out of 5 stars`}>{"★".repeat(r.rating)}<span className="text-neutral-300">{"★".repeat(5 - r.rating)}</span></span>
						{r.review ? <span className="ml-2">{r.review}</span> : null}
					</p>
				)}
				<p className="mt-1 text-xs text-neutral-500">Payment goes directly to the {page.miniapp?.providerNoun ?? "provider"} for now. KwaraOne records the agreed price.</p>

				{r.attributes.student_first_name && <Lessons page={page} />}

				<h2 className="mt-6 text-sm font-semibold uppercase tracking-wide text-neutral-500">Timeline</h2>
				<ol className="mt-2 border-l-2 border-green-700/20 pl-4">
					{page.events.map((e, i) => (
						<li key={i} className="relative pb-4">
							<span className={`absolute -left-[23px] top-1 h-3 w-3 rounded-full ${e.kind === "nudge" ? "bg-amber-400" : "bg-green-700"}`} />
							<p className="text-sm text-neutral-900">{e.text ?? e.kind}</p>
							<p className="text-xs text-neutral-500">
								{e.actor === "provider" && page.miniapp ? page.miniapp.providerNoun.charAt(0).toUpperCase() + page.miniapp.providerNoun.slice(1) : WHO[e.actor]} · {when(e.created_at)}
							</p>
						</li>
					))}
				</ol>
				<Link href="/" className="mt-2 inline-block text-sm text-green-800 underline">Ask KwaraOne to change it</Link>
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
		<section className="mt-5 rounded-xl border border-neutral-200 bg-white p-4">
			<h2 className="text-base font-semibold text-neutral-900">
				{a.student_first_name}&apos;s {a.subject} lessons
			</h2>
			<p className="text-sm text-neutral-600">
				{a.level} · {a.day_time}
			</p>
			{homework && (
				<p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
					<span className="font-semibold">Latest homework:</span> {homework}
				</p>
			)}
			{lessons.length === 0 ? (
				<p className="mt-3 text-sm text-neutral-500">Notes and homework from each lesson will show here.</p>
			) : (
				<ul className="mt-3 divide-y divide-neutral-100">
					{lessons.map((e, i) => (
						<li key={i} className="py-2.5 text-sm">
							<p className="flex items-center gap-2">
								<span className="font-medium text-neutral-900">{e.data?.lesson_date ? day(e.data.lesson_date) : when(e.created_at)}</span>
								<span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${e.kind === "lesson_held" ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>
									{e.kind === "lesson_held" ? "Held" : "Missed"}
								</span>
							</p>
							{e.data?.note && <p className="mt-0.5 text-neutral-700">{e.data.note}</p>}
							{e.data?.homework && (
								<p className="mt-0.5 text-neutral-700">
									<span className="font-semibold">Homework:</span> {e.data.homework}
								</p>
							)}
						</li>
					))}
				</ul>
			)}
		</section>
	);
}
