"use client";

import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ProviderChat } from "@/components/provider-chat";
import { useLive } from "@/lib/use-live";

// Teacher console for the lesson teachers mini app: Today, This week and Students tabs.
// Each lesson due today (or earlier and not yet marked) has Held and Missed buttons and a note box.

type Lesson = {
	code: string;
	date: string;
	day: string;
	time: string | null;
	student: string;
	subject: string;
	level: string;
	status: "upcoming" | "due" | "held" | "missed";
	note: string | null;
	homework: string | null;
};
type Student = {
	code: string;
	student: string;
	subject: string;
	level: string;
	day_time: string;
	status: string;
	starts_on: string | null;
	next_lesson: string | null;
	held: number;
	missed: number;
	last_note: string | null;
	last_homework: string | null;
};
type Data = {
	provider: { id: string; name: string; area: string | null; is_sample: boolean };
	today: string;
	pending: Student[];
	lessons: Lesson[];
	students: Student[];
	availability: string;
};
type Tab = "today" | "week" | "students";

export default function TutorConsole({ miniapp }: { miniapp: string }) {
	const router = useRouter();
	const [data, setData] = useState<Data | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [tab, setTab] = useState<Tab>("today");
	const [flash, setFlash] = useState<Set<string>>(new Set());
	const seen = useRef<Set<string> | null>(null);

	const load = useCallback(async () => {
		const res = await fetch("/api/tutor", { cache: "no-store" }).catch(() => null);
		if (!res) return;
		if (res.status === 401) {
			router.replace("/manage/login");
			return;
		}
		const body = (await res.json().catch(() => null)) as (Data & { error?: string; miniapp?: string }) | null;
		if (res.status === 403 && body?.miniapp && body.miniapp !== miniapp) {
			router.replace(`/manage/${body.miniapp}`);
			return;
		}
		if (!res.ok || !body) {
			setError(body?.error ?? "Couldn't load your console.");
			return;
		}
		// Highlight bookings and lessons that are new or changed since the last load.
		const keys = new Set([...body.pending.map((p) => `p|${p.code}`), ...body.lessons.map((l) => `l|${l.code}|${l.date}|${l.status}`)]);
		if (seen.current) {
			const fresh = new Set([...keys].filter((k) => !seen.current!.has(k)));
			if (fresh.size) {
				setFlash(fresh);
				setTimeout(() => setFlash(new Set()), 2500);
			}
		}
		seen.current = keys;
		setError(null);
		setData(body);
	}, [miniapp, router]);

	useLive(data ? `prov:${data.provider.id}` : null, load);

	async function post(payload: object): Promise<string | null> {
		const res = await fetch("/api/tutor", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }).catch(() => null);
		const body = (await res?.json().catch(() => null)) as { error?: string } | null;
		await load();
		return res?.ok ? null : (body?.error ?? "That didn't go through.");
	}

	async function signOut() {
		await fetch("/api/manage/login", { method: "DELETE" });
		router.replace("/manage/login");
	}

	if (!data) return <div className="flex min-h-dvh items-center justify-center bg-neutral-50 text-neutral-500">{error ?? "Loading your console…"}</div>;

	const today = data.lessons.filter((l) => l.date === data.today);
	const overdue = data.lessons.filter((l) => l.date < data.today);
	const week = data.lessons.filter((l) => l.date >= data.today);
	const days = [...new Set(week.map((l) => l.date))];
	const tabs: { id: Tab; label: string; count: number }[] = [
		{ id: "today", label: "Today", count: today.length },
		{ id: "week", label: "This week", count: week.length },
		{ id: "students", label: "Students", count: data.students.length },
	];

	return (
		<div className="min-h-dvh bg-neutral-50 pb-10">
			<header className="sticky top-0 z-10 border-b border-neutral-200 bg-white/95 backdrop-blur">
				<div className="flex items-center gap-2 px-4 py-3">
					<Link href="/" aria-label="KwaraOne home" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-green-700 text-sm font-bold text-white">
						K
					</Link>
					<div className="min-w-0 flex-1">
						<p className="truncate text-sm font-semibold text-neutral-900">
							{data.provider.name}
							{data.provider.is_sample && <SampleTag />}
						</p>
						<p className="truncate text-xs text-neutral-500">Lesson teacher · console</p>
					</div>
					<button onClick={signOut} className="text-sm text-neutral-500 underline">
						Sign out
					</button>
				</div>
				<nav className="flex px-2" role="tablist" aria-label="Lessons">
					{tabs.map((t) => (
						<button
							key={t.id}
							role="tab"
							aria-selected={tab === t.id}
							onClick={() => setTab(t.id)}
							className={`flex-1 border-b-2 px-2 py-2.5 text-sm font-medium ${tab === t.id ? "border-green-700 text-green-800" : "border-transparent text-neutral-500"}`}
						>
							{t.label} <span className="text-xs text-neutral-400">{t.count}</span>
						</button>
					))}
				</nav>
			</header>

			<main className="mx-auto w-full max-w-md px-4">
				<ProviderChat suggestions={["Who I teach this week?", "Which lesson I get tomorrow?"]} />

				{data.pending.length > 0 && (
					<section className="mt-4">
						<h2 className="text-sm font-semibold text-neutral-900">New bookings</h2>
						<div className="mt-2 flex flex-col gap-2">
							{data.pending.map((b) => (
								<Booking key={b.code} b={b} flash={flash.has(`p|${b.code}`)} onAct={(action) => post({ kind: "act", code: b.code, action })} />
							))}
						</div>
					</section>
				)}

				{tab === "today" && (
					<section className="mt-4">
						{overdue.length > 0 && (
							<>
								<h2 className="text-sm font-semibold text-amber-800">Still to mark</h2>
								<LessonList lessons={overdue} flash={flash} post={post} showDay />
							</>
						)}
						<h2 className={`text-sm font-semibold text-neutral-900 ${overdue.length ? "mt-4" : ""}`}>Today</h2>
						{today.length ? <LessonList lessons={today} flash={flash} post={post} /> : <Empty text="No lessons today." />}
					</section>
				)}

				{tab === "week" && (
					<section className="mt-4">
						{days.length === 0 && <Empty text="No lessons in the next seven days." />}
						{days.map((d) => (
							<div key={d} className="mb-4">
								<h2 className="text-sm font-semibold text-neutral-900">
									{week.find((l) => l.date === d)!.day}
									{d === data.today && <span className="ml-1.5 text-xs font-normal text-green-700">today</span>}
								</h2>
								<LessonList lessons={week.filter((l) => l.date === d)} flash={flash} post={post} />
							</div>
						))}
					</section>
				)}

				{tab === "students" && (
					<section className="mt-4 flex flex-col gap-2">
						{data.students.length === 0 && <Empty text="No students yet. Accepted bookings show here." />}
						{data.students.map((s) => (
							<StudentCard key={s.code} s={s} onEnd={() => post({ kind: "act", code: s.code, action: "end" })} />
						))}
						<p className="mt-2 text-xs text-neutral-500">
							Free each week: {data.availability || "not set"}. To change it, tell KwaraOne above, e.g. &ldquo;I&apos;m free Tue 4–7pm and Sat 10am–1pm&rdquo;.
						</p>
					</section>
				)}
			</main>
		</div>
	);
}

function SampleTag() {
	return <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 align-middle text-[10px] font-semibold uppercase text-amber-800">sample</span>;
}

function Empty({ text }: { text: string }) {
	return <p className="mt-2 rounded-lg border border-dashed border-neutral-300 px-3 py-4 text-center text-sm text-neutral-500">{text}</p>;
}

function Booking({ b, flash, onAct }: { b: Student; flash: boolean; onAct: (action: "accept" | "decline") => Promise<string | null> }) {
	const [busy, setBusy] = useState(false);
	const [err, setErr] = useState<string | null>(null);
	async function run(action: "accept" | "decline") {
		setBusy(true);
		setErr(await onAct(action));
		setBusy(false);
	}
	return (
		<article className={`rounded-lg border p-3 text-sm shadow-sm transition-colors duration-700 ${flash ? "border-green-500 bg-green-50" : "border-amber-300 bg-white"}`}>
			<div className="flex items-center justify-between">
				<p className="font-semibold text-neutral-900">{b.student}</p>
				<Link href={`/req/${b.code}`} className="font-mono text-xs text-green-800">{b.code}</Link>
			</div>
			<p className="text-neutral-700">
				{b.subject} · {b.level}
			</p>
			<p className="text-xs text-neutral-500">
				{b.day_time}
				{b.starts_on ? ` · first lesson ${b.starts_on}` : ""}
			</p>
			<div className="mt-2 flex gap-2">
				<button disabled={busy} onClick={() => run("accept")} className="h-9 flex-1 rounded-full bg-green-700 text-xs font-medium text-white disabled:opacity-40">
					Accept
				</button>
				<button disabled={busy} onClick={() => run("decline")} className="h-9 flex-1 rounded-full border border-neutral-300 text-xs font-medium text-neutral-700 disabled:opacity-40">
					Decline
				</button>
			</div>
			{err && <p className="mt-1 text-xs text-red-700">{err}</p>}
		</article>
	);
}

function LessonList({ lessons, flash, post, showDay }: { lessons: Lesson[]; flash: Set<string>; post: (p: object) => Promise<string | null>; showDay?: boolean }) {
	return (
		<div className="mt-2 flex flex-col gap-2">
			{lessons.map((l) => (
				<LessonCard key={`${l.code}|${l.date}|${l.time}`} l={l} showDay={showDay} flash={flash.has(`l|${l.code}|${l.date}|${l.status}`)} post={post} />
			))}
		</div>
	);
}

const STATUS: Record<Lesson["status"], { label: string; cls: string }> = {
	upcoming: { label: "Upcoming", cls: "bg-neutral-100 text-neutral-600" },
	due: { label: "To mark", cls: "bg-amber-100 text-amber-800" },
	held: { label: "Held", cls: "bg-green-100 text-green-800" },
	missed: { label: "Missed", cls: "bg-red-100 text-red-800" },
};

function LessonCard({ l, flash, post, showDay }: { l: Lesson; flash: boolean; post: (p: object) => Promise<string | null>; showDay?: boolean }) {
	const [note, setNote] = useState("");
	const [homework, setHomework] = useState("");
	const [busy, setBusy] = useState(false);
	const [err, setErr] = useState<string | null>(null);
	const st = STATUS[l.status];

	async function mark(held: boolean) {
		setBusy(true);
		const problem = await post({ kind: "lesson", code: l.code, date: l.date, held, note: note.trim() || undefined, homework: homework.trim() || undefined });
		setErr(problem);
		setBusy(false);
	}

	return (
		<article className={`rounded-lg border bg-white p-3 text-sm shadow-sm transition-colors duration-700 ${flash ? "border-green-500 bg-green-50" : "border-neutral-200"}`}>
			<div className="flex items-start justify-between gap-2">
				<div className="min-w-0">
					<p className="font-semibold text-neutral-900">
						{l.time ?? "Extra lesson"} · {l.student}
					</p>
					<p className="text-neutral-600">
						{l.subject} · {l.level}
						{showDay ? ` · ${l.day}` : ""}
					</p>
				</div>
				<div className="flex shrink-0 flex-col items-end gap-1">
					<span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${st.cls}`}>{st.label}</span>
					<Link href={`/req/${l.code}`} className="font-mono text-[11px] text-green-800">{l.code}</Link>
				</div>
			</div>

			{(l.status === "held" || l.status === "missed") && (l.note || l.homework) && (
				<dl className="mt-2 space-y-0.5 rounded bg-neutral-50 px-2 py-1.5 text-xs text-neutral-700">
					{l.note && (
						<div>
							<dt className="inline font-semibold">Note: </dt>
							<dd className="inline">{l.note}</dd>
						</div>
					)}
					{l.homework && (
						<div>
							<dt className="inline font-semibold">Homework: </dt>
							<dd className="inline">{l.homework}</dd>
						</div>
					)}
				</dl>
			)}

			{l.status === "due" && (
				<div className="mt-2 flex flex-col gap-1.5">
					<label className="sr-only" htmlFor={`note-${l.code}-${l.date}`}>
						Note for {l.student}&apos;s parent
					</label>
					<textarea
						id={`note-${l.code}-${l.date}`}
						value={note}
						onChange={(e) => setNote(e.target.value)}
						rows={2}
						maxLength={500}
						placeholder="Note for the parent (optional)"
						className="rounded-lg border border-neutral-300 px-2 py-1.5 text-[16px] leading-snug"
					/>
					<input
						value={homework}
						onChange={(e) => setHomework(e.target.value)}
						maxLength={300}
						placeholder="Homework (optional)"
						aria-label={`Homework for ${l.student}`}
						className="h-10 rounded-lg border border-neutral-300 px-2 text-[16px]"
					/>
					<div className="flex gap-2">
						<button disabled={busy} onClick={() => mark(true)} className="h-10 flex-1 rounded-full bg-green-700 text-sm font-medium text-white disabled:opacity-40">
							Held
						</button>
						<button disabled={busy} onClick={() => mark(false)} className="h-10 flex-1 rounded-full border border-neutral-300 text-sm font-medium text-neutral-700 disabled:opacity-40">
							Missed
						</button>
					</div>
				</div>
			)}
			{err && <p className="mt-1 text-xs text-red-700">{err}</p>}
		</article>
	);
}

function StudentCard({ s, onEnd }: { s: Student; onEnd: () => Promise<string | null> }) {
	const [confirming, setConfirming] = useState(false);
	const [err, setErr] = useState<string | null>(null);
	return (
		<article className="rounded-lg border border-neutral-200 bg-white p-3 text-sm shadow-sm">
			<div className="flex items-center justify-between">
				<p className="font-semibold text-neutral-900">{s.student}</p>
				<Link href={`/req/${s.code}`} className="font-mono text-xs text-green-800">{s.code}</Link>
			</div>
			<p className="text-neutral-700">
				{s.subject} · {s.level} · <span className="capitalize">{s.status}</span>
			</p>
			<p className="text-xs text-neutral-500">
				{s.day_time}
				{s.next_lesson ? ` · next ${s.next_lesson}` : ""}
			</p>
			<p className="mt-1 text-xs text-neutral-600">
				{s.held} held · {s.missed} missed
				{s.last_homework ? ` · last homework: ${s.last_homework}` : ""}
			</p>
			{confirming ? (
				<div className="mt-2 flex items-center gap-2 text-xs">
					<span className="flex-1 text-neutral-700">End {s.student}&apos;s lessons?</span>
					<button
						onClick={async () => {
							setErr(await onEnd());
							setConfirming(false);
						}}
						className="h-8 rounded-full bg-red-700 px-3 font-medium text-white"
					>
						End lessons
					</button>
					<button onClick={() => setConfirming(false)} className="h-8 px-2 text-neutral-500">
						Keep
					</button>
				</div>
			) : (
				<button onClick={() => setConfirming(true)} className="mt-2 text-xs text-neutral-500 underline">
					End lessons
				</button>
			)}
			{err && <p className="mt-1 text-xs text-red-700">{err}</p>}
		</article>
	);
}
