"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

type ProviderOption = { id: string; name: string; miniapp: string; area: string | null; is_sample: boolean };

export default function ManageLogin() {
	const router = useRouter();
	const [providers, setProviders] = useState<ProviderOption[] | null>(null);
	const [ready, setReady] = useState(true);
	const [providerId, setProviderId] = useState("");
	const [passcode, setPasscode] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		fetch("/api/manage/login")
			.then((r) => r.json() as Promise<{ providers: ProviderOption[]; ready: boolean }>)
			.then((d: { providers: ProviderOption[]; ready: boolean }) => {
				setProviders(d.providers);
				setReady(d.ready);
			})
			.catch(() => setError("Couldn't load providers. Check your connection."));
	}, []);

	async function submit(e: { preventDefault(): void }) {
		e.preventDefault();
		setBusy(true);
		setError(null);
		const res = await fetch("/api/manage/login", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ providerId, passcode }),
		}).catch(() => null);
		const body = (await res?.json().catch(() => null)) as { miniapp?: string; error?: string } | null;
		if (res?.ok && body?.miniapp) {
			router.replace(`/manage/${encodeURIComponent(body.miniapp)}`);
			return;
		}
		setError(body?.error ?? "Couldn't sign in. Try again.");
		setBusy(false);
	}

	return (
		<div className="min-h-dvh bg-neutral-50">
			<header className="flex items-center gap-2 border-b border-neutral-200 bg-white px-4 py-3">
				<Link href="/" className="flex items-center gap-2">
					<span aria-hidden className="flex h-8 w-8 items-center justify-center rounded-lg bg-green-700 text-sm font-bold text-white">K</span>
					<span className="text-lg font-bold tracking-tight text-green-800">KwaraOne</span>
				</Link>
			</header>
			<main className="mx-auto w-full max-w-md px-4 py-6">
				<h1 className="text-xl font-bold text-neutral-900">Provider sign-in</h1>
				<p className="mt-1 text-sm text-neutral-600">Manage your requests and offerings. Demo sign-in: pick your business and enter the passcode.</p>
				{!ready && (
					<p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
						Provider sign-in isn&apos;t set up on this server yet.
					</p>
				)}
				<form onSubmit={submit} className="mt-5 flex flex-col gap-4">
					<label className="flex flex-col gap-1 text-sm font-medium text-neutral-800">
						Your business
						<select
							required
							value={providerId}
							onChange={(e) => setProviderId(e.target.value)}
							className="h-12 rounded-xl border border-neutral-300 bg-white px-3 text-[16px]"
						>
							<option value="">{providers ? "Choose…" : "Loading…"}</option>
							{providers?.map((p) => (
								<option key={p.id} value={p.id}>
									{p.name}
									{p.area ? `, ${p.area}` : ""} ({p.miniapp}){p.is_sample ? " · sample" : ""}
								</option>
							))}
						</select>
					</label>
					<label className="flex flex-col gap-1 text-sm font-medium text-neutral-800">
						Passcode
						<input
							required
							type="password"
							autoComplete="current-password"
							value={passcode}
							onChange={(e) => setPasscode(e.target.value)}
							className="h-12 rounded-xl border border-neutral-300 bg-white px-3 text-[16px]"
						/>
					</label>
					{error && <p className="text-sm text-red-700">{error}</p>}
					<button
						type="submit"
						disabled={busy || !providerId || !passcode}
						className="h-12 rounded-full bg-green-700 font-semibold text-white disabled:opacity-40"
					>
						{busy ? "Signing in…" : "Sign in"}
					</button>
				</form>
			</main>
		</div>
	);
}
