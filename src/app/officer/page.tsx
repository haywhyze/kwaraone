"use client";

import Link from "next/link";
import { BoardQueue } from "@/components/board-queue";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLive } from "@/lib/use-live";
import { AppHeader, HeaderLink, SampleTag } from "@/components/ui";
import { Evidence, ReportUpdate } from "@/components/report-update";
import type { OfficerReport as Report } from "@/lib/officer";

type View = { office: string; reports: Report[]; minutes: number };

const when = (iso: string) =>
	new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

// Only a pending logout flag is stored. A refresh or another tab must not
// reopen the desk while the server still has the officer cookie.
const logoutKey = "kwaraone.officer.logout";
let locked = false;
function pendingLogout() {
	try { return locked || localStorage.getItem(logoutKey) === "1"; }
	catch { return locked; }
}
function setPendingLogout(value: boolean) {
	locked = value;
	try {
		if (value) localStorage.setItem(logoutKey, "1");
		else localStorage.removeItem(logoutKey);
		locked = false;
	} catch { /* Keep the in-memory lock if storage is unavailable. */ }
	window.dispatchEvent(new Event(logoutKey));
}
function subscribeLogout(update: () => void) {
	window.addEventListener("storage", update);
	window.addEventListener(logoutKey, update);
	return () => {
		window.removeEventListener("storage", update);
		window.removeEventListener(logoutKey, update);
	};
}

export default function OfficerPage() {
	const pending = useSyncExternalStore(subscribeLogout, pendingLogout, () => null);
	const [signedOut, setSignedOut] = useState(false);
	const showLogin = useCallback(() => setSignedOut(true), []);
	if (pending === null) return null;
	if (pending) return <SignOut onDone={showLogin} />;
	if (signedOut) return <OfficerLogin onDone={() => setSignedOut(false)} />;
	return <OfficerDesk onUnauthorized={showLogin} />;
}

function SignOut({ onDone }: { onDone: () => void }) {
	const [failed, setFailed] = useState(false);
	const retry = useCallback(() => setFailed(false), []);
	useEffect(() => {
		if (failed) {
			window.addEventListener("online", retry);
			return () => window.removeEventListener("online", retry);
		}
		let current = true;
		async function signOut() {
			const res = await fetch("/api/officer/login", { method: "DELETE", signal: AbortSignal.timeout(10000) }).catch(() => null);
			if (!current) return;
			if (!res?.ok) return setFailed(true);
			onDone();
			setPendingLogout(false);
		}
		void signOut();
		return () => { current = false; };
	}, [failed, onDone, retry]);
	return (
		<main className="mx-auto max-w-md p-6 text-ink">
			<p role="status">{failed ? "Desk locked. Sign-out is pending. Reconnect to finish signing out." : "Signing out…"}</p>
			{failed && <button type="button" className="min-h-12 font-semibold underline" onClick={retry}>Retry sign-out</button>}
		</main>
	);
}

function OfficerDesk({ onUnauthorized }: { onUnauthorized: () => void }) {
	const [view, setView] = useState<View | null>(null);
	const [search, setSearch] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [notices, setNotices] = useState<string[]>([]);
	const [flash, setFlash] = useState<Set<string>>(new Set());
	const known = useRef<Map<string, string> | null>(null);

	const latest = useRef(0);
	const load = useCallback(async () => {
		const mine = ++latest.current;
		const res = await fetch("/api/officer", { cache: "no-store" }).catch(() => null);
		if (!res || mine !== latest.current) return;
		if (res.status === 401) return onUnauthorized();
		const body = (await res.json().catch(() => null)) as View | null;
		if (mine !== latest.current) return;
		if (!res.ok || !body) {
			setError("Couldn't load reports. Retrying…");
			return;
		}
		setError(null);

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
	}, [onUnauthorized]);

	useLive("officer", load);

	// Follow-ups: every 30 seconds while this page is open (the cron Worker also runs them every minute).
	const active = !!view;
	const runFollowups = useCallback(async () => {
		await fetch("/api/followups/run", { method: "POST" }).catch(() => null);
	}, []);
	useEffect(() => {
		if (!active) return;
		const timer = setInterval(runFollowups, 30_000);
		return () => clearInterval(timer);
	}, [active, runFollowups]);

	if (!view) return <div className="flex min-h-dvh items-center justify-center bg-neutral-50 text-neutral-500">{error ?? "Loading…"}</div>;

	const open = view.reports.filter((r) => r.status !== "fixed");
	const fixed = view.reports.filter((r) => r.status === "fixed");
	const unseen = open.filter((r) => r.status === "new" || r.status === "reopened");
	const filter = search.trim().toLowerCase();
	const matches = (r: Report) => [r.code, r.area, r.summary].some(text => text?.toLowerCase().includes(filter));
	const matchingFixed = fixed.filter(matches);
	const groups = new Map<string, Report[]>();
	for (const r of open.filter(matches)) {
		const key = `${r.area ?? "Area not placed"} · ${r.category}`;
		groups.set(key, [...(groups.get(key) ?? []), r]);
	}

	return (
		<div className="min-h-dvh bg-paper">
			<AppHeader subtitle={<span className="text-xs text-ink-3">Officer</span>}>
				<HeaderLink href="/tracker">Tracker</HeaderLink>
				<HeaderLink href="/">Chat</HeaderLink>
			</AppHeader>
			<main className="mx-auto w-full max-w-xl px-4 py-6 md:max-w-3xl">
				<div className="mb-2 flex flex-wrap items-center gap-2">
					<p className="text-xs font-semibold tracking-wider text-ink-3 uppercase">Officer desk</p>
					<SampleTag />
				</div>
				<h1 className="text-2xl leading-tight font-bold tracking-tight break-words">{view.office}</h1>
				<p className="mt-2 text-sm text-ink-3">
					Recently updated first. Unseen reports get a reminder after {view.minutes === 1 ? "1 minute" : `${view.minutes} minutes`}.
				</p>
				<p className="mt-4 flex flex-wrap items-center gap-3 text-sm font-semibold text-ink-2 tabular-nums">
					<span>{open.length} open</span>
					{unseen.length > 0 && <span className="rounded-tag bg-danger-soft px-2 py-1 text-danger">{unseen.length} not seen</span>}
					<span className="text-accent-strong">{fixed.length} fixed</span>
				</p>
				<BoardQueue />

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
						onClick={() => setPendingLogout(true)}
					>
						Sign out
					</button>
				</div>

				<div className="mt-4 flex items-center gap-3">
					<label className="min-w-0 flex-1">
						<span className="sr-only">Find a report by code, area or problem</span>
						<input type="search" value={search} onChange={e => setSearch(e.target.value)}
							placeholder="Find a code, area or problem" className="min-h-12 w-full rounded-control border border-line bg-surface px-4 text-base" />
					</label>
					{filter && <button type="button" className="min-h-11 font-semibold text-accent-strong" onClick={() => setSearch("")}>Show all</button>}
				</div>
				{filter && !groups.size && !matchingFixed.length && <p role="status" className="mt-4 text-sm text-ink-2">No matching reports in this office.</p>}
				{!filter && open.length === 0 && <p className="mt-6 text-sm text-neutral-600">No open reports. New ones appear here as residents file them.</p>}
				{[...groups].map(([group, items]) => (
					<section key={group} className="mt-5">
						<h2 className="text-xs font-semibold uppercase tracking-wider text-ink-3">{group}</h2>
						<ul className="mt-2 space-y-4">
							{items.map((r) => (
								<ReportCard key={r.code} report={r} flash={flash.has(r.code)} onChange={load} />
							))}
						</ul>
					</section>
				))}

				{matchingFixed.length > 0 && (
					<section className="mt-7">
						<h2 className="text-xs font-semibold uppercase tracking-wider text-ink-3">Fixed</h2>
						<ul className="mt-2 space-y-4">
							{matchingFixed.map((r) => (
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
	const unseen = r.status === "new" || r.status === "reopened";
	const event = r.dispute ?? r.last_event;
	const media = event?.media_url ?? r.fix_photo_url;
	return (
		<li className={`rounded-bubble border bg-surface p-4 shadow-card sm:p-5 ${flash ? "border-accent" : unseen ? "border-red-200" : "border-line"}`}>
			<div className="flex flex-wrap items-center gap-2">
				<Link href={`/r/${r.code}`} className="-my-2 inline-flex min-h-11 items-center text-lg font-bold text-accent-strong tabular-nums hover:underline">
					{r.code}
				</Link>
				{r.is_sample && <SampleTag />}
				<Link href={`/r/${r.code}/present`} target="_blank" rel="noopener noreferrer" className="-my-2 inline-flex min-h-11 items-center text-sm font-semibold text-accent-strong underline">Present</Link>
				{r.chased && unseen && <span className="text-xs text-ink-3">Reminder sent</span>}
				<span className={`ml-auto max-w-full rounded-control px-3 py-1 text-sm font-semibold break-words ${unseen ? "bg-danger-soft text-danger" : "bg-accent-soft text-accent-strong"}`}>
					{r.status_label}
				</span>
			</div>
			<h3 className="mt-3 text-lg leading-snug font-bold break-words">{r.summary}</h3>
			<p className="mt-1 text-sm break-words text-ink-3">{r.line.startsWith(r.summary + " · ") ? r.line.slice(r.summary.length + 3) : r.line}</p>
			{event && (
				<div className="mt-4 rounded-control bg-sunken px-3 py-3 text-sm break-words text-ink-2">
					{r.dispute && <p className="font-semibold text-danger">Resident disputed the fix</p>}
					{event.text && <p>{event.text}</p>}
					<p className="mt-1 text-xs text-ink-3">{when(event.created_at)}</p>
				</div>
			)}
			{media && <Evidence url={media} />}
			{r.status !== "fixed" && (
				<div className="mt-3">
					<ReportUpdate key={r.updated_at} code={r.code} action="officer" updatedAt={r.updated_at} onChange={onChange} />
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
		<div className="min-h-dvh bg-paper">
			<AppHeader><HeaderLink href="/">Chat</HeaderLink></AppHeader>
			<main className="mx-auto mt-8 w-[calc(100%-2rem)] max-w-md rounded-bubble bg-surface p-5 shadow-card sm:mt-16 sm:p-8">
				<SampleTag />
				<h1 className="mt-3 text-2xl font-bold tracking-tight text-ink">Officer sign-in</h1>
				<p className="mt-2 text-sm text-ink-3">Choose a demo office and enter its passcode to review reports and post updates.</p>
				{!ready && <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">Officer sign-in isn&apos;t set up on this server yet.</p>}
				<form onSubmit={submit} className="mt-5 space-y-3">
					<label className="block text-sm font-medium text-neutral-800">
						Office
						<select value={office} onChange={(e) => setOffice(e.target.value)} required className="mt-1 block w-full rounded-control border border-line bg-white px-3 py-2.5 text-base">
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
						<input type="password" value={passcode} onChange={(e) => setPasscode(e.target.value)} required autoComplete="current-password" className="mt-1 block w-full rounded-control border border-line px-3 py-2.5 text-base" />
					</label>
					{error && <p className="text-sm text-red-700">{error}</p>}
					<button type="submit" disabled={busy || !ready} className="w-full rounded-full bg-accent py-3 text-base font-semibold text-white disabled:opacity-50">
						{busy ? "Signing in…" : "Sign in"}
					</button>
				</form>
			</main>
		</div>
	);
}
