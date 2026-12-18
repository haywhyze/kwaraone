"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type ProviderOption = { id: string; miniapp: string };

// Index of mini apps with their provider counts (system design §18).
export default function ManageIndex() {
	const [counts, setCounts] = useState<[string, number][] | null>(null);

	useEffect(() => {
		fetch("/api/manage/login")
			.then((r) => r.json() as Promise<{ providers: ProviderOption[] }>)
			.then((d) => {
				const m = new Map<string, number>();
				for (const p of d.providers) m.set(p.miniapp, (m.get(p.miniapp) ?? 0) + 1);
				setCounts([...m.entries()]);
			})
			.catch(() => setCounts([]));
	}, []);

	return (
		<div className="min-h-dvh bg-neutral-50">
			<header className="flex items-center gap-2 border-b border-neutral-200 bg-white px-4 py-3">
				<Link href="/" className="flex items-center gap-2">
					<span aria-hidden className="flex h-8 w-8 items-center justify-center rounded-lg bg-green-700 text-sm font-bold text-white">K</span>
					<span className="text-lg font-bold tracking-tight text-green-800">KwaraOne</span>
				</Link>
			</header>
			<main className="mx-auto w-full max-w-md px-4 py-6">
				<h1 className="text-xl font-bold text-neutral-900">For providers</h1>
				<ul className="mt-4 divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white">
					{counts === null && <li className="px-4 py-3 text-sm text-neutral-500">Loading…</li>}
					{counts?.map(([id, n]) => (
						<li key={id} className="flex items-center justify-between px-4 py-3 text-sm">
							<Link href={`/manage/${id}`} className="font-medium text-green-800 underline">{id}</Link>
							<span className="text-neutral-500">{n} provider{n === 1 ? "" : "s"}</span>
						</li>
					))}
				</ul>
				<Link href="/manage/login" className="mt-5 flex h-12 items-center justify-center rounded-full bg-green-700 font-semibold text-white">Sign in</Link>
			</main>
		</div>
	);
}
