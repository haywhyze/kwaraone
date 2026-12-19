"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Logo } from "@/components/ui";

type ProviderOption = { id: string; name: string; miniapp: string; area: string | null; is_sample: boolean };

export default function ManageLogin() {
	const router = useRouter();
	const [providers, setProviders] = useState<ProviderOption[] | null>(null);
	const [providerId, setProviderId] = useState("");
	const [passcode, setPasscode] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	async function submit(e: { preventDefault(): void }) {
		e.preventDefault();
		setBusy(true);
		setError(null);
		const res = await fetch("/api/manage/login", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ providerId: providerId || undefined, passcode }),
		}).catch(() => null);
		const body = (await res?.json().catch(() => null)) as { providers?: ProviderOption[]; miniapp?: string; error?: string } | null;
		if (res?.ok && body?.providers) {
			setProviders(body.providers);
			setBusy(false);
			return;
		}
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
					<Logo />
					<span className="text-lg font-bold tracking-tight text-green-800">KwaraOne</span>
				</Link>
			</header>
			<main className="mx-auto w-full max-w-md px-4 py-6">
				<h1 className="text-xl font-bold text-neutral-900">Provider sign-in</h1>
				<p className="mt-1 text-sm text-neutral-600">{providers ? "Choose your business." : "Enter your demo passcode to choose a business."}</p>
				<form onSubmit={submit} className="mt-5 flex flex-col gap-4">
					{providers ? (
						<label className="flex flex-col gap-1 text-sm font-medium text-neutral-800">
							Your business
							<select
								required
								value={providerId}
								onChange={(e) => setProviderId(e.target.value)}
								className="h-12 rounded-xl border border-neutral-300 bg-white px-3 text-[16px]"
							>
								<option value="">Choose…</option>
								{providers.map((p) => (
									<option key={p.id} value={p.id}>
										{p.name}
										{p.area ? `, ${p.area}` : ""} ({p.miniapp}){p.is_sample ? " · sample" : ""}
									</option>
								))}
							</select>
						</label>
					) : (
						<label className="flex flex-col gap-1 text-sm font-medium text-neutral-800">
							Passcode
							<input
								required
								type="password"
								autoComplete="current-password"
								value={passcode}
								disabled={busy}
								onChange={(e) => setPasscode(e.target.value)}
								className="h-12 rounded-xl border border-neutral-300 bg-white px-3 text-[16px]"
							/>
						</label>
					)}
					{providers && <button type="button" disabled={busy} onClick={() => {
						setProviders(null);
						setProviderId("");
						setPasscode("");
						setError(null);
					}} className="min-h-11 underline">Change passcode</button>}
					{error && <p className="text-sm text-red-700">{error}</p>}
					<button
						type="submit"
						disabled={busy || (!!providers && !providerId) || !passcode}
						className="h-12 rounded-full bg-green-700 font-semibold text-white disabled:opacity-40"
					>
						{busy ? "Please wait…" : providers ? "Sign in" : "Continue"}
					</button>
				</form>
			</main>
		</div>
	);
}
