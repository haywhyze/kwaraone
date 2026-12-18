"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { sendChat, type ChatMessage } from "@/lib/chat-client";
import { useLive } from "@/lib/use-live";

type Action = { action: string; label: string; needs: "amount" | "scheduled_at" | null };
type Req = {
	code: string;
	status: string;
	quote_amount: number | null;
	scheduled_at: string | null;
	attributes: { details?: string; area?: string };
	rating?: number | null;
	review?: string | null;
	created_at: string;
	updated_at: string;
	nudged_at: string | null;
	actions: Action[];
};
type Offering = { id: string; title: string; price_min: number | null; price_max: number | null; unit: string | null; is_sample: boolean };
type Console = {
	provider: { id: string; name: string; area: string | null; is_sample: boolean; rating?: { average: number | null; count: number } };
	app: { id: string; title: string; providerNoun: string; requestNoun: string; console: { columns: string[] } };
	requests: Req[];
	offerings: Offering[];
};

const naira = (n: number | null) => (n == null ? "" : `₦${Number(n).toLocaleString("en-NG")}`);
const when = (iso: string) =>
	new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const ago = (iso: string) => {
	const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
	return m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`;
};
const label = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ");

export default function ProviderConsole() {
	const router = useRouter();
	const { miniapp } = useParams<{ miniapp: string }>();
	const [data, setData] = useState<Console | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [flash, setFlash] = useState<Set<string>>(new Set());
	const lastStatus = useRef<Map<string, string>>(new Map());

	const load = useCallback(async () => {
		const res = await fetch(`/api/manage/${encodeURIComponent(miniapp)}`, { cache: "no-store" }).catch(() => null);
		if (!res) return;
		if (res.status === 401) {
			router.replace("/manage/login");
			return;
		}
		const body = (await res.json().catch(() => null)) as (Partial<Console> & { miniapp?: string; error?: string }) | null;
		if (res.status === 403 && body?.miniapp) {
			router.replace(`/manage/${body.miniapp}`);
			return;
		}
		if (!res.ok) {
			setError(body?.error ?? "Couldn't load your console.");
			return;
		}
		const next = body as Console;
		const changed = new Set<string>();
		for (const r of next.requests) {
			const prev = lastStatus.current.get(r.code + "");
			if (lastStatus.current.size && prev !== `${r.status}|${r.updated_at}|${r.nudged_at}`) changed.add(r.code);
		}
		lastStatus.current = new Map(next.requests.map((r) => [r.code, `${r.status}|${r.updated_at}|${r.nudged_at}`]));
		if (changed.size) {
			setFlash(changed);
			setTimeout(() => setFlash(new Set()), 2500);
		}
		setError(null);
		setData(next);
	}, [miniapp, router]);

	useLive(data ? `prov:${data.provider.id}` : null, load);

	// Follow-ups: the open console checks every 30 seconds in case a cron run is late.
	const runFollowups = useCallback(async () => {
		await fetch("/api/followups/run", { method: "POST" }).catch(() => null);
	}, []);
	useEffect(() => {
		const t = setInterval(runFollowups, 30_000);
		return () => clearInterval(t);
	}, [runFollowups]);

	async function post(payload: object): Promise<string | null> {
		const res = await fetch(`/api/manage/${encodeURIComponent(miniapp)}`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(payload),
		}).catch(() => null);
		const body = (await res?.json().catch(() => null)) as { error?: string } | null;
		await load();
		return res?.ok ? null : (body?.error ?? "That didn't go through.");
	}

	async function signOut() {
		await fetch("/api/manage/login", { method: "DELETE" });
		router.replace("/manage/login");
	}

	if (!data) {
		return <div className="flex min-h-dvh items-center justify-center bg-neutral-50 text-neutral-500">{error ?? "Loading your console…"}</div>;
	}

	const { app, provider } = data;
	const columns = app.console.columns;
	const closed = data.requests.filter((r) => !columns.includes(r.status));

	return (
		<div className="min-h-dvh bg-neutral-50 pb-10">
			<header className="sticky top-0 z-10 flex items-center gap-2 border-b border-neutral-200 bg-white/95 px-4 py-3 backdrop-blur">
				<Link href="/" aria-label="KwaraOne home" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-green-700 text-sm font-bold text-white">
					K
				</Link>
				<div className="min-w-0 flex-1">
					<p className="truncate text-sm font-semibold text-neutral-900">
						{provider.name}
						{provider.is_sample && <SampleTag />}
					</p>
					<p className="truncate text-xs text-neutral-500">
						{app.title} · console
						{provider.rating && ` · ${provider.rating.count ? `★ ${provider.rating.average} (${provider.rating.count})` : "no reviews yet"}`}
					</p>
				</div>
				<button onClick={signOut} className="text-sm text-neutral-500 underline">
					Sign out
				</button>
			</header>

			<main className="mx-auto w-full max-w-3xl">
				<ProviderChat />

				<div className="flex items-center justify-between px-4 pt-4">
					<h2 className="text-base font-semibold text-neutral-900">{label(app.requestNoun)}s</h2>
					<button onClick={async () => { await runFollowups(); await load(); }} className="rounded-full border border-neutral-300 px-3 py-1.5 text-xs text-neutral-700 active:bg-neutral-100">
						Run follow-ups now
					</button>
				</div>

				<div className="mt-2 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2">
					{columns.map((state) => {
						const items = data.requests.filter((r) => r.status === state);
						return (
							<section key={state} className="w-[82vw] max-w-[300px] shrink-0 snap-start rounded-xl bg-neutral-100 p-2">
								<h3 className="flex items-center justify-between px-1 pb-2 text-sm font-semibold text-neutral-700">
									{label(state)} <span className="rounded-full bg-white px-2 text-xs text-neutral-500">{items.length}</span>
								</h3>
								<div className="flex flex-col gap-2">
									{items.length === 0 && <p className="px-1 pb-2 text-xs text-neutral-400">Nothing here.</p>}
									{items.map((r) => (
										<RequestCard key={r.code} r={r} flash={flash.has(r.code)} onAct={(a, extra) => post({ kind: "act", code: r.code, action: a, ...extra })} />
									))}
								</div>
							</section>
						);
					})}
				</div>

				{closed.length > 0 && (
					<details className="mx-4 mt-3 rounded-xl border border-neutral-200 bg-white px-4 py-3">
						<summary className="cursor-pointer text-sm text-neutral-600">Finished ({closed.length})</summary>
						<ul className="mt-2 divide-y divide-neutral-100 text-sm">
							{closed.map((r) => (
								<li key={r.code} className="flex justify-between py-2">
									<Link href={`/req/${r.code}`} className="font-mono text-green-800 underline">{r.code}</Link>
									<span className="text-neutral-500">
										{r.rating != null ? `${"★".repeat(r.rating)} · ` : ""}
										{r.status}
									</span>
								</li>
							))}
						</ul>
					</details>
				)}

				<Offerings offerings={data.offerings} onSave={(o) => post({ kind: "offering", ...o })} />
			</main>
		</div>
	);
}

function SampleTag() {
	return <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 align-middle text-[10px] font-semibold uppercase text-amber-800">sample</span>;
}

function RequestCard({ r, flash, onAct }: { r: Req; flash: boolean; onAct: (action: string, extra: object) => Promise<string | null> }) {
	const [pending, setPending] = useState<Action | null>(null);
	const [value, setValue] = useState("");
	const [busy, setBusy] = useState(false);
	const [err, setErr] = useState<string | null>(null);

	async function run(a: Action, extra: object = {}) {
		setBusy(true);
		setErr(await onAct(a.action, extra));
		setBusy(false);
		setPending(null);
		setValue("");
	}

	return (
		<article className={`rounded-lg border bg-white p-3 text-sm shadow-sm transition-colors duration-700 ${flash ? "border-green-500 bg-green-50" : "border-neutral-200"}`}>
			<div className="flex items-center justify-between">
				<Link href={`/req/${r.code}`} className="font-mono text-xs font-semibold text-green-800">{r.code}</Link>
				<span className="text-xs text-neutral-400">{ago(r.updated_at)}</span>
			</div>
			<p className="mt-1 text-neutral-900">{r.attributes.details ?? "No details"}</p>
			{(r.quote_amount || r.scheduled_at) && (
				<p className="mt-1 text-xs text-neutral-600">
					{r.quote_amount ? `Quote ${naira(r.quote_amount)}` : ""}
					{r.quote_amount && r.scheduled_at ? " · " : ""}
					{r.scheduled_at ? when(r.scheduled_at) : ""}
				</p>
			)}
			{r.nudged_at && <p className="mt-1.5 rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">Reminder: this has been waiting {ago(r.updated_at)}</p>}

			{pending ? (
				<form
					className="mt-2 flex gap-2"
					onSubmit={(e) => {
						e.preventDefault();
						void run(pending, pending.needs === "amount" ? { amount: Number(value) } : { scheduled_at: new Date(value).toISOString() });
					}}
				>
					<input
						autoFocus
						required
						type={pending.needs === "amount" ? "number" : "datetime-local"}
						inputMode={pending.needs === "amount" ? "numeric" : undefined}
						placeholder={pending.needs === "amount" ? "Amount in ₦" : ""}
						value={value}
						onChange={(e) => setValue(e.target.value)}
						className="h-10 min-w-0 flex-1 rounded-lg border border-neutral-300 px-2 text-[16px]"
					/>
					<button disabled={busy} className="h-10 rounded-lg bg-green-700 px-3 text-white disabled:opacity-40">OK</button>
					<button type="button" onClick={() => setPending(null)} className="h-10 px-1 text-neutral-500">✕</button>
				</form>
			) : (
				r.actions.length > 0 && (
					<div className="mt-2 flex flex-wrap gap-1.5">
						{r.actions.map((a) => (
							<button
								key={a.action}
								disabled={busy}
								onClick={() => (a.needs ? setPending(a) : void run(a))}
								className={`h-9 rounded-full px-3 text-xs font-medium disabled:opacity-40 ${a.action === "decline" ? "border border-neutral-300 text-neutral-700" : "bg-green-700 text-white"}`}
							>
								{a.label.replace(/^Quote sent$/, "Send quote").replace(/^Accepted$/, "Accept").replace(/^Declined$/, "Decline").replace(/^Rescheduled$/, "Reschedule").replace(/^Marked done$/, "Mark done").replace(/^Job started$/, "Start job").replace(/^Quote changed$/, "Change quote")}
							</button>
						))}
					</div>
				)
			)}
			{err && <p className="mt-1 text-xs text-red-700">{err}</p>}
		</article>
	);
}

function Offerings({ offerings, onSave }: { offerings: Offering[]; onSave: (o: Partial<Offering>) => Promise<string | null> }) {
	const [editing, setEditing] = useState<Partial<Offering> | null>(null);
	const [err, setErr] = useState<string | null>(null);

	async function save(e: { preventDefault(): void }) {
		e.preventDefault();
		if (!editing) return;
		const problem = await onSave({
			id: editing.id,
			title: editing.title,
			price_min: editing.price_min || null,
			price_max: editing.price_max || editing.price_min || null,
			unit: editing.unit || null,
		});
		setErr(problem);
		if (!problem) setEditing(null);
	}

	return (
		<section className="mx-4 mt-5 rounded-xl border border-neutral-200 bg-white">
			<div className="flex items-center justify-between px-4 py-3">
				<h2 className="text-base font-semibold text-neutral-900">Your offerings</h2>
				<button onClick={() => setEditing({ title: "" })} className="rounded-full bg-green-700 px-3 py-1.5 text-xs font-medium text-white">Add</button>
			</div>
			<ul className="divide-y divide-neutral-100 border-t border-neutral-100">
				{offerings.map((o) => (
					<li key={o.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm">
						<div className="min-w-0">
							<p className="truncate text-neutral-900">
								{o.title}
								{o.is_sample && <SampleTag />}
							</p>
							<p className="text-xs text-neutral-500">
								{[naira(o.price_min), o.price_max !== o.price_min ? naira(o.price_max) : ""].filter(Boolean).join("–")} {o.unit ?? ""}
							</p>
						</div>
						<button onClick={() => setEditing(o)} className="text-xs text-green-800 underline">Edit</button>
					</li>
				))}
				{offerings.length === 0 && <li className="px-4 py-3 text-sm text-neutral-500">No offerings yet.</li>}
			</ul>
			{editing && (
				<form onSubmit={save} className="flex flex-col gap-2 border-t border-neutral-200 p-4">
					<input required placeholder="Title, e.g. Fix a leaking tap" value={editing.title ?? ""} onChange={(e) => setEditing({ ...editing, title: e.target.value })} className="h-11 rounded-lg border border-neutral-300 px-3 text-[16px]" />
					<div className="flex gap-2">
						<input type="number" inputMode="numeric" placeholder="From ₦" value={editing.price_min ?? ""} onChange={(e) => setEditing({ ...editing, price_min: e.target.value ? Number(e.target.value) : null })} className="h-11 min-w-0 flex-1 rounded-lg border border-neutral-300 px-3 text-[16px]" />
						<input type="number" inputMode="numeric" placeholder="To ₦" value={editing.price_max ?? ""} onChange={(e) => setEditing({ ...editing, price_max: e.target.value ? Number(e.target.value) : null })} className="h-11 min-w-0 flex-1 rounded-lg border border-neutral-300 px-3 text-[16px]" />
					</div>
					<input placeholder="Unit, e.g. per job" value={editing.unit ?? ""} onChange={(e) => setEditing({ ...editing, unit: e.target.value })} className="h-11 rounded-lg border border-neutral-300 px-3 text-[16px]" />
					{err && <p className="text-xs text-red-700">{err}</p>}
					<div className="flex gap-2">
						<button className="h-11 flex-1 rounded-full bg-green-700 font-medium text-white">Save</button>
						<button type="button" onClick={() => setEditing(null)} className="h-11 rounded-full border border-neutral-300 px-4 text-neutral-700">Cancel</button>
					</div>
				</form>
			)}
		</section>
	);
}

function ProviderChat() {
	const [messages, setMessages] = useState<ChatMessage[]>([]);
	const [input, setInput] = useState("");
	const [busy, setBusy] = useState(false);

	async function send(text: string) {
		const content = text.trim();
		if (!content || busy) return;
		const history: ChatMessage[] = [...messages, { role: "user", content }];
		setMessages([...history, { role: "assistant", content: "" }]);
		setInput("");
		setBusy(true);
		const update = (fn: (m: ChatMessage) => ChatMessage) => setMessages((prev) => [...prev.slice(0, -1), fn(prev[prev.length - 1]!)]);
		try {
			await sendChat(
				history,
				{
					onText: (chunk) => update((m) => ({ ...m, content: m.content + chunk })),
					onSample: () => update((m) => ({ ...m, sample: true })),
					onError: (message) => update((m) => ({ ...m, content: m.content || message, error: !m.content })),
				},
				undefined,
				"provider",
			);
		} catch {
			update((m) => ({ ...m, content: m.content || "Couldn't reach KwaraOne.", error: true }));
		} finally {
			setBusy(false);
		}
	}

	const shown = messages.slice(-4);
	return (
		<section className="mx-4 mt-4 rounded-xl border border-green-700/20 bg-white p-3">
			{shown.length === 0 ? (
				<div className="flex flex-wrap gap-1.5">
					{["What's on my plate today?", "Quote 5,000 for my oldest job"].map((s) => (
						<button key={s} onClick={() => void send(s)} className="rounded-full border border-green-700/30 px-3 py-1.5 text-xs text-green-900 active:bg-green-50">
							{s}
						</button>
					))}
				</div>
			) : (
				<ol className="flex max-h-64 flex-col gap-2 overflow-y-auto text-sm" aria-live="polite">
					{shown.map((m, i) => (
						<li key={i} className={m.role === "user" ? "self-end rounded-2xl rounded-br-md bg-green-700 px-3 py-2 text-white" : `self-start whitespace-pre-wrap rounded-2xl rounded-bl-md px-3 py-2 ${m.error ? "bg-red-50 text-red-800" : "bg-neutral-100 text-neutral-900"}`}>
							{m.sample && <span className="mb-0.5 block text-[10px] font-semibold uppercase text-amber-700">sample</span>}
							{m.content || "…"}
						</li>
					))}
				</ol>
			)}
			<form
				className="mt-2 flex gap-2"
				onSubmit={(e) => {
					e.preventDefault();
					void send(input);
				}}
			>
				<input
					value={input}
					onChange={(e) => setInput(e.target.value)}
					placeholder="Ask or tell KwaraOne to do something…"
					aria-label="Message KwaraOne"
					enterKeyHint="send"
					className="h-11 min-w-0 flex-1 rounded-full border border-neutral-300 bg-neutral-50 px-4 text-[16px]"
				/>
				<button disabled={busy || !input.trim()} className="h-11 rounded-full bg-green-700 px-4 text-sm font-medium text-white disabled:opacity-40">
					Send
				</button>
			</form>
		</section>
	);
}
