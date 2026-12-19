"use client";

import { useEffect, useState } from "react";
import { authProvider, signIn, signOut, tidyPhone, useProfile } from "@/lib/auth/client";
import { VERIFIED_LABEL } from "@/lib/auth/types";

/** The small "phone verified (demo)" badge shown beside a signed-in person's name. */
export function VerifiedBadge() {
	return <span className="inline-block rounded-tag bg-accent-soft px-1.5 py-0.5 text-xs font-semibold text-accent-strong">{VERIFIED_LABEL}</span>;
}

const field = "min-h-11 w-full rounded-control border border-line bg-surface px-3 text-[15px] text-ink";

/** The two demo sign-in steps: details, then a one-time code that is shown on screen. */
export function SignInForm({ reason, onDone, onCancel }: { reason?: string; onDone: () => void; onCancel?: () => void }) {
	const [areas, setAreas] = useState<string[]>([]);
	const [name, setName] = useState("");
	const [phone, setPhone] = useState("");
	const [area, setArea] = useState("");
	const [step, setStep] = useState<"details" | "code">("details");
	const [demoCode, setDemoCode] = useState<string | null>(null);
	const [code, setCode] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		let live = true;
		fetch("/api/identity", { cache: "no-store" })
			.then((r) => r.json() as Promise<{ areas?: string[] }>)
			.then((d) => live && setAreas(d.areas ?? []))
			.catch(() => null);
		return () => {
			live = false;
		};
	}, []);

	const sendCode = async () => {
		const tidy = tidyPhone(phone);
		if (name.trim().length < 2) return setError("Enter the name you want neighbours to see.");
		if (!tidy) return setError("Enter a Nigerian mobile number, like 0803 123 4567.");
		if (!area) return setError("Choose your home area.");
		setError(null);
		setBusy(true);
		const sent = await authProvider.requestCode(tidy);
		setBusy(false);
		setDemoCode(sent.demoCode ?? null);
		setCode("");
		setStep("code");
	};
	const verify = async () => {
		const tidy = tidyPhone(phone)!;
		setBusy(true);
		setError(null);
		try {
			if (!(await authProvider.verifyCode(tidy, code))) throw new Error("That code isn't right. Check the demo code above.");
			await signIn({ name: name.trim(), area, phone: tidy });
			onDone();
		} catch (err) {
			setError(err instanceof Error ? err.message : "Couldn't sign in. Try again.");
		} finally {
			setBusy(false);
		}
	};

	return (
		<form
			data-signin={step}
			className="space-y-3"
			onSubmit={(e) => {
				e.preventDefault();
				void (step === "details" ? sendCode() : verify());
			}}
		>
			<div>
				<p className="text-lg font-bold text-ink">Sign in</p>
				<p className="mt-1 text-sm text-ink-3">{reason ?? "Sign in to post, comment and review as yourself."} This is a demo sign-in.</p>
			</div>
			{step === "details" ? (
				<>
					<label className="block text-sm font-semibold text-ink-2">
						Display name
						<input data-field="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} autoComplete="nickname" placeholder="What neighbours will see" className={`mt-1 ${field}`} />
					</label>
					<label className="block text-sm font-semibold text-ink-2">
						Phone number
						<input data-field="phone" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="0803 123 4567" className={`mt-1 ${field}`} />
						<span className="mt-1 block text-xs font-normal text-ink-3">Stays on this device. It is not sent to KwaraOne or shown to anyone.</span>
					</label>
					<label className="block text-sm font-semibold text-ink-2">
						Home area
						<select data-field="area" value={area} onChange={(e) => setArea(e.target.value)} className={`mt-1 ${field}`}>
							<option value="">Choose your area</option>
							{areas.map((a) => (
								<option key={a} value={a}>
									{a}
								</option>
							))}
						</select>
					</label>
				</>
			) : (
				<>
					<div data-demo-code className="rounded-control border border-dashed border-sample-ink bg-sample px-3 py-3 text-sample-ink">
						<p className="text-xs font-semibold tracking-wide uppercase">Demo code</p>
						<p className="mt-1 text-2xl font-bold tracking-[0.3em] tabular-nums">{demoCode}</p>
						<p className="mt-1 text-xs">No SMS was sent and your number was not checked. In the real app this code would arrive by text.</p>
					</div>
					<label className="block text-sm font-semibold text-ink-2">
						Enter the code
						<input data-field="code" value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={6} className={`mt-1 ${field} tracking-[0.3em] tabular-nums`} />
					</label>
				</>
			)}
			{error && <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
			<div className="flex gap-2">
				{step === "code" ? (
					<button type="button" onClick={() => setStep("details")} className="min-h-11 flex-1 rounded-control border border-line text-sm font-semibold text-ink-2">
						Back
					</button>
				) : (
					onCancel && (
						<button type="button" onClick={onCancel} className="min-h-11 flex-1 rounded-control border border-line text-sm font-semibold text-ink-2">
							Not now
						</button>
					)
				)}
				<button type="submit" data-signin-next disabled={busy || (step === "code" && code.trim().length < 6)} className="min-h-11 flex-1 rounded-control bg-accent text-sm font-semibold text-white disabled:opacity-50">
					{step === "details" ? "Get code" : busy ? "Signing in…" : "Verify and sign in"}
				</button>
			</div>
		</form>
	);
}

/** Bottom sheet around the sign-in form. */
export function SignInSheet({ reason, onDone, onClose }: { reason?: string; onDone: () => void; onClose: () => void }) {
	return (
		<div className="fixed inset-0 z-[1100] flex items-end bg-black/40" role="dialog" aria-modal="true" aria-label="Sign in">
			<div className="mx-auto max-h-dvh w-full max-w-xl overflow-y-auto rounded-t-2xl bg-surface p-4">
				<SignInForm reason={reason} onDone={onDone} onCancel={onClose} />
			</div>
		</div>
	);
}

/** Header control: "Sign in", or the signed-in name with a Sign out option. */
export function AccountButton({ onSignIn, stacked = false }: { onSignIn: () => void; stacked?: boolean }) {
	const profile = useProfile();
	const [open, setOpen] = useState(false);
	if (!profile) {
		return (
			<button
				type="button"
				data-account="out"
				onClick={onSignIn}
				className={
					stacked
						? "inline-flex min-h-[48px] min-w-[44px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-control px-[4px] text-xs font-semibold text-accent-strong hover:bg-sunken active:bg-line @xl:min-h-11 @xl:flex-row @xl:gap-2 @xl:border @xl:border-line @xl:px-3 @xl:text-sm"
						: "min-h-11 shrink-0 rounded-control border border-line px-3 text-sm font-semibold text-accent-strong"
				}
			>
				{stacked && (
					<svg aria-hidden viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
						<circle cx="12" cy="8" r="3.5" />
						<path d="M5 20a7 7 0 0 1 14 0" />
					</svg>
				)}
				Sign in
			</button>
		);
	}
	return (
		<div className="relative shrink-0">
			<button type="button" data-account="in" aria-expanded={open} aria-label={`Signed in as ${profile.name}`} onClick={() => setOpen((v) => !v)} className="grid size-11 place-items-center rounded-full bg-accent text-base font-bold text-white">
				{profile.name.charAt(0).toUpperCase()}
			</button>
			{open && (
				<div className="absolute top-12 right-0 z-30 w-60 rounded-control border border-line bg-surface p-3 shadow-lg">
					<p className="text-sm font-semibold break-words text-ink">{profile.name}</p>
					<p className="text-xs text-ink-3">{profile.area}</p>
					<p className="mt-1">
						<VerifiedBadge />
					</p>
					<button
						type="button"
						data-signout
						onClick={() => {
							setOpen(false);
							void signOut();
						}}
						className="mt-3 min-h-11 w-full rounded-control border border-line text-sm font-semibold text-ink-2"
					>
						Sign out
					</button>
				</div>
			)}
		</div>
	);
}

/** Top-bar account control with its own sign-in sheet: "Sign in", or the signed-in initial with Sign out. */
export function HeaderAccount() {
	const [open, setOpen] = useState(false);
	return (
		<>
			<AccountButton stacked onSignIn={() => setOpen(true)} />
			{open && <SignInSheet onClose={() => setOpen(false)} onDone={() => setOpen(false)} />}
		</>
	);
}
