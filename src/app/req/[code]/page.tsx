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
		attributes: { details?: string };
		rating?: number | null;
		review?: string | null;
		created_at: string;
		updated_at: string;
	};
	provider: { name: string; area: string | null; contact_label: string | null; is_sample: boolean; rating?: { average: number | null; count: number } } | null;
	offering: string | null;
	events: { created_at: string; actor: "agent" | "provider" | "resident"; kind: string; text: string | null }[];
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
