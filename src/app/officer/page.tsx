"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLive } from "@/lib/use-live";
import { Logo } from "@/components/ui";
import { Evidence, ReportUpdate } from "@/components/report-update";
import type { OfficerReport as Report } from "@/lib/officer";
import { nextStage, STATUS } from "@/lib/report-lifecycle";

type View = { office: string; reports: Report[]; minutes: number };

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
			known.current = null;
			setNotices([]);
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

		// In-app notices: a report that arrived, merged, reopened or was chased since the last load.
		const prev = known.current;
		const next = new Map(body.reports.map((r) => [r.code, `${r.report_count}|${r.chased}|${r.reopened_at ?? ""}|${r.status}|${r.last_event?.created_at ?? ""}`]));
		if (prev) {
			const fresh: string[] = [];
			const changed = new Set<string>();
			for (const r of body.reports) {
				const before = prev.get(r.code);
				if (before === next.get(r.code)) continue;
				changed.add(r.code);
				if (r.reopened_at && before?.split("|")[2] !== r.reopened_at) fresh.push(`Fix disputed. ${r.code} reopened · ${r.area ?? r.summary}.`);
				else if (!before) fresh.push(`New report ${r.code}: ${r.summary} (${r.area ?? "area not placed"}).`);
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
	const active = !signedOut && !!view;
	const runFollowups = useCallback(async () => {
		await fetch("/api/followups/run", { method: "POST" }).catch(() => null);
	}, []);
	useEffect(() => {
		if (!active) return;
		const timer = setInterval(runFollowups, 30_000);
		return () => clearInterval(timer);
	}, [active, runFollowups]);

	if (signedOut) return <OfficerLogin onDone={() => { setSignedOut(false); void load(); }} />;
	if (!view) return <div className="flex min-h-dvh items-center justify-center bg-neutral-50 text-neutral-500">{error ?? "Loading…"}</div>;

	const open = view.reports.filter((r) => r.status !== "fixed");
	const fixed = view.reports.filter((r) => r.status === "fixed");
	const unseen = open.filter((r) => r.status === "new" || r.status === "reopened");
	const groups = new Map<string, Report[]>();
	for (const r of open) {
		const key = `${r.area ?? "Area not placed"} · ${r.category}`;
		groups.set(key, [...(groups.get(key) ?? []), r]);
	}

	return (
		<div className="min-h-dvh bg-neutral-50">
			<header className="flex items-center gap-2 border-b border-line bg-surface px-4 py-2">
				<Link href="/" className="flex items-center gap-2">
					<Logo />
					<span className="text-lg font-bold tracking-tight text-green-800">KwaraOne</span>
				</Link>
				<span className="text-sm text-neutral-400">/</span>
				<h1 className="text-[15px] font-semibold text-neutral-900">Officer</h1>
				{unseen.length > 0 && (
					<span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white" aria-label={`${unseen.length} not seen`}>
						{unseen.length}
					</span>
				)}
				<Link href="/tracker" className="ml-auto flex min-h-11 items-center text-sm text-ink-2 underline">
					Tracker
				</Link>
			</header>
			<main className="mx-auto w-full max-w-md px-4 py-4">
				<p className="text-sm font-semibold text-neutral-900">{view.office}</p>
				<p className="text-xs text-neutral-500">
					Reports on your list in KwaraOne, recently updated first. Unseen reports get a reminder after {view.minutes === 1 ? "1 minute" : `${view.minutes} minutes`}.
				</p>

				{notices.length > 0 && (
					<div className="mt-3 space-y-1.5" role="status">
						{notices.map((n, i) => (
							<div key={i} className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
								<span className="flex-1">{n}</span>
								<button type="button" aria-label="Dismiss" className="-my-2 -mr-3 min-h-11 min-w-11 text-lg text-amber-700" onClick={() => setNotices((all) => all.filter((_, j) => j !== i))}>
									×
								</button>
							</div>
						))}
					</div>
				)}

				<div className="mt-3 flex gap-2">
					<button type="button" onClick={async () => { await runFollowups(); await load(); }} className="min-h-11 rounded-control border border-line bg-surface px-3 py-1.5 text-sm font-medium text-neutral-800 active:bg-neutral-100">
						Run follow-ups now
					</button>
					<button
						type="button"
						className="ml-auto min-h-11 text-sm text-ink-2 underline"
						onClick={async () => {
							await fetch("/api/officer/login", { method: "DELETE" }).catch(() => null);
							known.current = null;
							setNotices([]);
							setView(null);
							setSignedOut(true);
						}}
					>
						Sign out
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
	const next = nextStage(r.status);
	const unseen = r.status === "new" || r.status === "reopened";
	const event = r.dispute ?? r.last_event;
	const media = event?.media_url ?? r.fix_photo_url;
	return (
		<li className={`rounded-control border bg-surface px-3 py-3 transition-colors ${flash ? "border-accent" : unseen ? "border-red-200" : "border-line"}`}>
			<div className="flex flex-wrap items-center gap-2">
				<Link href={`/r/${r.code}`} className="font-mono text-sm text-accent-strong underline">
					{r.code}
				</Link>
				{r.is_sample && <span className="rounded-tag bg-sample px-1.5 py-0.5 text-xs font-semibold uppercase text-sample-ink">sample</span>}
				{r.chased && unseen && <span className="text-xs text-ink-3">Reminder sent</span>}
				<span className={`rounded-tag px-2 py-1 text-xs font-semibold ${unseen ? "bg-danger-soft text-danger" : "bg-accent-soft text-accent-strong"}`}>
					{STATUS[r.status]}
				</span>
			</div>
			<p className="mt-2 text-sm break-words text-ink">{r.line}</p>
			{event && (
				<div className="mt-2 text-sm break-words text-ink-2">
					{r.dispute && <p className="font-semibold text-danger">Resident disputed the fix</p>}
					{event.text && <p>{event.text}</p>}
					<p className="text-xs text-ink-3">{when(event.created_at)}</p>
				</div>
			)}
			{media && <Evidence url={media} />}
			{next && (
				<div className="mt-3">
					<ReportUpdate key={next} code={r.code} action={next} onChange={onChange} />
				</div>
			)}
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
			<header className="flex items-center gap-2 border-b border-line bg-surface px-4 py-2">
				<Link href="/" className="flex items-center gap-2">
					<Logo />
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
