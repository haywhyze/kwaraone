"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLive } from "@/lib/use-live";

type Report = {
	code: string;
	category: string;
	summary: string;
	area: string | null;
	lga: string | null;
	status: "new" | "seen" | "in_progress" | "fixed";
	report_count: number;
	created_at: string;
	fix_note: string | null;
	fix_photo_url: string | null;
	is_sample: boolean;
	line: string;
	chased: boolean;
	last_event: { kind: string; text: string | null; created_at: string } | null;
};
type View = { office: string; reports: Report[]; minutes: number };

const STATUS = { new: "New", seen: "Seen", in_progress: "In progress", fixed: "Fixed" } as const;
const when = (iso: string) =>
	new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

export default function OfficerPage() {
	const [view, setView] = useState<View | null>(null);
	const [signedOut, setSignedOut] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [notices, setNotices] = useState<string[]>([]);
	const [flash, setFlash] = useState<Set<string>>(new Set());
	const known = useRef<Map<string, string> | null>(null);

	const latest = useRef(0);
	const load = useCallback(async () => {
		const mine = ++latest.current;
		const res = await fetch("/api/officer", { cache: "no-store" }).catch(() => null);
		if (!res || mine !== latest.current) return;
		if (res.status === 401) {
			setSignedOut(true);
			return;
		}
		const body = (await res.json().catch(() => null)) as View | null;
		if (mine !== latest.current) return;
		if (!res.ok || !body) {
			setError("Couldn't load reports. Retrying…");
			return;
		}
		setError(null);
		setSignedOut(false);

		// In-app notices: a report that arrived, merged or was chased since the last load.
		const prev = known.current;
		const next = new Map(body.reports.map((r) => [r.code, `${r.report_count}|${r.chased}|${r.status}|${r.last_event?.created_at ?? ""}`]));
		if (prev) {
			const fresh: string[] = [];
			const changed = new Set<string>();
			for (const r of body.reports) {
				const before = prev.get(r.code);
				if (before === next.get(r.code)) continue;
				changed.add(r.code);
				if (!before) fresh.push(`New report ${r.code}: ${r.summary} (${r.area ?? "area not placed"}).`);
				else if (r.chased && !before.split("|")[1]?.startsWith("true")) fresh.push(`Reminder: ${r.code} is still not seen.`);
				else if (Number(before.split("|")[0]) < r.report_count) fresh.push(`${r.code} has another report: ${r.report_count} now.`);
			}
			if (fresh.length) setNotices((n) => [...fresh, ...n].slice(0, 5));
			if (changed.size) {
				setFlash(changed);
				setTimeout(() => setFlash(new Set()), 2500);
			}
		}
		known.current = next;
		setView(body);
	}, []);

	useLive(signedOut ? null : "officer", load);

	// Follow-ups: every 30 seconds while this page is open (the cron Worker also runs them every minute).
	const runFollowups = useCallback(async () => {
		await fetch("/api/followups/run", { method: "POST" }).catch(() => null);
	}, []);
	useEffect(() => {
		if (signedOut || !view) return;
		const timer = setInterval(runFollowups, 30_000);
		return () => clearInterval(timer);
	}, [signedOut, view, runFollowups]);

	if (signedOut) return <OfficerLogin onDone={() => { setSignedOut(false); void load(); }} />;
	if (!view) return <div className="flex min-h-dvh items-center justify-center bg-neutral-50 text-neutral-500">{error ?? "Loading…"}</div>;

	const open = view.reports.filter((r) => r.status !== "fixed");
	const fixed = view.reports.filter((r) => r.status === "fixed");
	const unseen = open.filter((r) => r.status === "new");
	const groups = new Map<string, Report[]>();
	for (const r of open) {
		const key = `${r.area ?? "Area not placed"} · ${r.category}`;
		groups.set(key, [...(groups.get(key) ?? []), r]);
	}

	return (
		<div className="min-h-dvh bg-neutral-50">
			<header className="flex items-center gap-2 border-b border-neutral-200 bg-white px-4 py-3">
				<Link href="/" className="flex items-center gap-2">
					<span aria-hidden className="flex h-8 w-8 items-center justify-center rounded-lg bg-green-700 text-sm font-bold text-white">K</span>
					<span className="text-lg font-bold tracking-tight text-green-800">KwaraOne</span>
				</Link>
				<span className="text-sm text-neutral-400">/</span>
				<h1 className="text-[15px] font-semibold text-neutral-900">Officer</h1>
				{unseen.length > 0 && (
					<span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white" aria-label={`${unseen.length} not seen`}>
						{unseen.length}
					</span>
				)}
				<Link href="/tracker" className="ml-auto text-sm text-neutral-600 underline">
					Tracker
				</Link>
				<button
					type="button"
					className="text-sm text-neutral-600 underline"
					onClick={async () => {
						await fetch("/api/officer/login", { method: "DELETE" }).catch(() => null);
						setView(null);
						setSignedOut(true);
					}}
				>
					Sign out
				</button>
			</header>
			<main className="mx-auto w-full max-w-md px-4 py-4">
				<p className="text-sm font-semibold text-neutral-900">{view.office}</p>
				<p className="text-xs text-neutral-500">
					Reports on your list in KwaraOne, newest first. Unseen reports get a reminder after {view.minutes === 1 ? "1 minute" : `${view.minutes} minutes`}.
				</p>

				{notices.length > 0 && (
					<div className="mt-3 space-y-1.5" role="status">
						{notices.map((n, i) => (
							<div key={i} className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
								<span className="flex-1">{n}</span>
								<button type="button" aria-label="Dismiss" className="text-amber-700" onClick={() => setNotices((all) => all.filter((_, j) => j !== i))}>
									×
								</button>
							</div>
						))}
					</div>
				)}

				<div className="mt-3 flex gap-2">
					<button type="button" onClick={async () => { await runFollowups(); await load(); }} className="rounded-full border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-800 active:bg-neutral-100">
						Run follow-ups now
					</button>
				</div>

				{open.length === 0 && <p className="mt-6 text-sm text-neutral-600">No open reports. New ones appear here as residents file them.</p>}
				{[...groups].map(([group, items]) => (
					<section key={group} className="mt-5">
						<h2 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">{group}</h2>
						<ul className="mt-2 space-y-2">
							{items.map((r) => (
								<ReportCard key={r.code} report={r} flash={flash.has(r.code)} onChange={load} />
							))}
						</ul>
					</section>
				))}

				{fixed.length > 0 && (
					<section className="mt-7">
						<h2 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Fixed</h2>
						<ul className="mt-2 space-y-2">
							{fixed.map((r) => (
								<ReportCard key={r.code} report={r} flash={flash.has(r.code)} onChange={load} />
							))}
						</ul>
					</section>
				)}
			</main>
		</div>
	);
}

function ReportCard({ report: r, flash, onChange }: { report: Report; flash: boolean; onChange: () => Promise<void> }) {
	const [fixing, setFixing] = useState(false);
	const [note, setNote] = useState("");
	const [photo, setPhoto] = useState<File | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	async function act(action: "seen" | "fixed") {
		setBusy(true);
		setError(null);
		const form = new FormData();
		form.set("code", r.code);
		form.set("action", action);
		if (note.trim()) form.set("note", note.trim());
		if (action === "fixed" && photo) form.set("photo", photo);
		const res = await fetch("/api/officer", { method: "POST", body: form }).catch(() => null);
		const body = (await res?.json().catch(() => null)) as { error?: string } | null;
		if (!res?.ok) setError(body?.error ?? "That didn't save. Try again.");
		else {
			setFixing(false);
			setNote("");
			setPhoto(null);
		}
		setBusy(false);
		await onChange();
	}

	return (
		<li className={`rounded-xl border bg-white px-3 py-2.5 transition-colors ${flash ? "border-green-500 bg-green-50" : r.status === "new" ? "border-red-200" : "border-neutral-200"}`}>
			<div className="flex items-center gap-2">
				<Link href={`/r/${r.code}`} className="font-mono text-xs text-neutral-500 underline">
					{r.code}
				</Link>
				{r.is_sample && <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-800">sample</span>}
				{r.chased && r.status === "new" && <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">Reminder sent</span>}
				<span className={`ml-auto rounded-full px-2 py-0.5 text-xs font-semibold ${r.status === "new" ? "bg-red-600 text-white" : r.status === "fixed" ? "bg-green-700 text-white" : "bg-neutral-200 text-neutral-800"}`}>
					{STATUS[r.status]}
				</span>
			</div>
			<p className="mt-1 text-sm text-neutral-900">{r.line}</p>
			{r.last_event && (
				<p className="mt-0.5 text-xs text-neutral-500">
					Latest: {r.last_event.text ?? r.last_event.kind} · {when(r.last_event.created_at)}
				</p>
			)}
			{r.fix_photo_url && (
				// eslint-disable-next-line @next/next/no-img-element
				<img src={r.fix_photo_url} alt={`Fix photo for ${r.code}`} className="mt-2 h-24 rounded-lg object-cover" />
			)}

			{r.status !== "fixed" && (
				<div className="mt-2">
					{fixing ? (
						<div className="space-y-2">
							<input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note for the resident (optional)" maxLength={500} className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm" />
							<label className="block text-xs text-neutral-600">
								Photo (optional)
								<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} className="mt-1 block w-full text-sm" />
							</label>
							<div className="flex gap-2">
								<button type="button" disabled={busy} onClick={() => act("fixed")} className="rounded-full bg-green-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
									{busy ? "Saving…" : "Confirm fixed"}
								</button>
								<button type="button" disabled={busy} onClick={() => setFixing(false)} className="rounded-full border border-neutral-300 px-3 py-1.5 text-sm text-neutral-700">
									Cancel
								</button>
							</div>
						</div>
					) : (
						<div className="flex gap-2">
							{r.status === "new" && (
								<button type="button" disabled={busy} onClick={() => act("seen")} className="rounded-full border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-800 active:bg-neutral-100 disabled:opacity-50">
									Mark seen
								</button>
							)}
							<button type="button" disabled={busy} onClick={() => setFixing(true)} className="rounded-full bg-green-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
								Mark fixed
							</button>
						</div>
					)}
				</div>
			)}
			{error && <p className="mt-1 text-xs text-red-700">{error}</p>}
		</li>
	);
}

function OfficerLogin({ onDone }: { onDone: () => void }) {
	const [offices, setOffices] = useState<string[] | null>(null);
	const [ready, setReady] = useState(true);
	const [office, setOffice] = useState("");
	const [passcode, setPasscode] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		fetch("/api/officer/login")
			.then((r) => r.json() as Promise<{ offices: string[]; ready: boolean }>)
			.then((d) => {
				setOffices(d.offices);
				setReady(d.ready);
			})
			.catch(() => setError("Couldn't load offices. Check your connection."));
	}, []);

	async function submit(e: { preventDefault(): void }) {
		e.preventDefault();
		setBusy(true);
		setError(null);
		const res = await fetch("/api/officer/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ office, passcode }) }).catch(() => null);
		const body = (await res?.json().catch(() => null)) as { error?: string } | null;
		setBusy(false);
		if (res?.ok) onDone();
		else setError(body?.error ?? "Couldn't sign in. Try again.");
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
				<h1 className="text-xl font-bold text-neutral-900">Officer sign-in</h1>
				<p className="mt-1 text-sm text-neutral-600">See the reports on your office&apos;s list. Demo sign-in: pick your office and enter the passcode.</p>
				{!ready && <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">Officer sign-in isn&apos;t set up on this server yet.</p>}
				<form onSubmit={submit} className="mt-5 space-y-3">
					<label className="block text-sm font-medium text-neutral-800">
						Office
						<select value={office} onChange={(e) => setOffice(e.target.value)} required className="mt-1 block w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-[15px]">
							<option value="">{offices ? "Choose your office" : "Loading…"}</option>
							{offices?.map((o) => (
								<option key={o} value={o}>
									{o}
								</option>
							))}
						</select>
					</label>
					<label className="block text-sm font-medium text-neutral-800">
						Passcode
						<input type="password" value={passcode} onChange={(e) => setPasscode(e.target.value)} required autoComplete="current-password" className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2.5 text-[15px]" />
					</label>
					{error && <p className="text-sm text-red-700">{error}</p>}
					<button type="submit" disabled={busy || !ready} className="w-full rounded-full bg-green-700 py-3 text-[15px] font-semibold text-white disabled:opacity-50">
						{busy ? "Signing in…" : "Sign in"}
					</button>
				</form>
			</main>
		</div>
	);
}
