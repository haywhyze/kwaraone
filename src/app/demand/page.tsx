"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Logo } from "@/components/ui";

type Demand = { checkedAt: string; days: number; total: number; jobs: { id: string; title: string; live: boolean; count: number }[] };

export default function DemandPage() {
	const [data, setData] = useState<Demand | null>(null);
	const [failed, setFailed] = useState(false);

	const fetchDemand = useCallback(
		() =>
			fetch("/api/demand")
				.then((r) => (r.ok ? (r.json() as Promise<Demand>) : Promise.reject(new Error("demand"))))
				.then((d) => setData(d))
				.catch(() => setFailed(true)),
		[],
	);
	useEffect(() => {
		void fetchDemand();
	}, [fetchDemand]);

	const max = Math.max(1, ...(data?.jobs.map((j) => j.count) ?? []));

	return (
		<div className="min-h-dvh bg-neutral-50">
			<header className="flex items-center gap-2 border-b border-neutral-200 bg-white px-4 py-3">
				<Link href="/" className="flex items-center gap-2">
					<Logo />
					<span className="text-lg font-bold tracking-tight text-green-800">KwaraOne</span>
				</Link>
				<span className="text-sm text-neutral-400">/</span>
				<h1 className="text-[15px] font-semibold text-neutral-900">What people ask for</h1>
			</header>

			<main className="mx-auto w-full max-w-md space-y-4 px-4 py-5">
				<p className="text-sm text-neutral-600">
					Requests KwaraOne couldn&apos;t answer yet{data ? `, last ${data.days} days` : ""}: a job that&apos;s coming soon, or no data for what was asked. It
					tells the team what to build next. Counts only; what people typed stays private.
				</p>

				{failed && (
					<div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
						Couldn&apos;t load the requests.{" "}
						<button
							type="button"
							onClick={() => {
								setFailed(false);
								void fetchDemand();
							}}
							className="font-semibold underline"
						>
							Try again
						</button>
					</div>
				)}
				{!data && !failed && <div className="h-64 animate-pulse rounded-2xl border border-neutral-200 bg-white" aria-hidden />}

				{data && (
					<section className="rounded-2xl border border-neutral-200 bg-white p-4">
						<p className="text-sm text-neutral-500">
							{data.total} {data.total === 1 ? "request" : "requests"}
						</p>
						{data.jobs.length === 0 && <p className="mt-2 text-sm text-neutral-600">Nothing yet.</p>}
						<ul className="mt-3 space-y-3">
							{data.jobs.map((j) => (
								<li key={j.id}>
									<div className="flex items-baseline gap-2 text-sm">
										<span className="font-medium text-neutral-900">{j.title}</span>
										<span
											className={`rounded px-1.5 py-0.5 text-[10px] font-semibold tracking-wide uppercase ${j.live ? "bg-green-100 text-green-800" : "bg-neutral-100 text-neutral-600"}`}
										>
											{j.live ? "Live, data missing" : "Coming soon"}
										</span>
										<span className="ml-auto text-neutral-600 tabular-nums">{j.count}</span>
									</div>
									<div className="mt-1 h-2 rounded-full bg-neutral-100">
										<div className={`h-2 rounded-full ${j.live ? "bg-green-600" : "bg-neutral-400"}`} style={{ width: `${(j.count / max) * 100}%` }} />
									</div>
								</li>
							))}
						</ul>
						{data.checkedAt && (
							<p className="mt-4 text-xs text-neutral-600">
								KwaraOne request log · Checked {new Date(data.checkedAt).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", dateStyle: "medium" })}
							</p>
						)}
					</section>
				)}
			</main>
		</div>
	);
}
