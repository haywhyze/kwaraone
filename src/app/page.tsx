"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { GROUPS, JOBS, isLive } from "@/lib/jobs";
import { sendChat, type ChatMessage } from "@/lib/chat-client";
import { ManageLink } from "@/components/manage-link";

const SUGGESTIONS = [
	"There's a big pothole on Tanke road",
	"How much is keke from Tanke to Post Office?",
	"Wetin be price of rice?",
	"How do I get my NIN?",
];

const LIVE_COUNT = JOBS.filter(isLive).length;

export default function Home() {
	const [messages, setMessages] = useState<ChatMessage[]>([]);
	const [input, setInput] = useState("");
	const [busy, setBusy] = useState(false);
	const [slow, setSlow] = useState(false);
	const endRef = useRef<HTMLDivElement>(null);

	// While a reply is on its way: after a few seconds say it's still checking (lookups arrive in one
	// piece, so the dots can look stuck).
	useEffect(() => {
		if (!busy) return;
		const t = setTimeout(() => setSlow(true), 5000);
		return () => clearTimeout(t);
	}, [busy]);

	useEffect(() => {
		endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
	}, [messages]);

	function updateLast(change: (m: ChatMessage) => ChatMessage) {
		setMessages((prev) => [...prev.slice(0, -1), change(prev[prev.length - 1]!)]);
	}

	async function send(text: string) {
		const content = text.trim();
		if (!content || busy) return;
		setInput("");
		await run([...messages, { role: "user", content }]);
	}

	/** Ask again after a failed reply: the same conversation, the failed reply dropped. */
	function retry() {
		const last = messages.at(-1);
		if (busy || !last?.error) return;
		void run(messages.slice(0, -1));
	}

	async function run(history: ChatMessage[]) {
		setMessages([...history, { role: "assistant", content: "" }]);
		setBusy(true);
		setSlow(false);
		const controller = new AbortController();
		const timeout = setTimeout(() => controller.abort(), 60_000);
		try {
			await sendChat(
				history,
				{
					onText: (chunk) => updateLast((m) => ({ ...m, content: m.content + chunk })),
					onSample: () => updateLast((m) => ({ ...m, sample: true })),
					onError: (message) => updateLast((m) => ({ ...m, content: m.content || message, error: !m.content })),
				},
				controller.signal,
			);
		} catch {
			const message = controller.signal.aborted
				? "That took too long, so I stopped waiting."
				: "Couldn't reach KwaraOne. Check your connection.";
			updateLast((m) => ({ ...m, content: m.content || message, error: !m.content }));
		} finally {
			clearTimeout(timeout);
			setBusy(false);
			setSlow(false);
		}
	}

	return (
		<div className="flex min-h-dvh flex-col bg-neutral-50">
			<header className="sticky top-0 z-10 flex items-center gap-2 border-b border-neutral-200 bg-white/95 px-4 py-3 backdrop-blur">
				<div aria-hidden className="flex h-8 w-8 items-center justify-center rounded-lg bg-green-700 text-sm font-bold text-white">
					K
				</div>
				<div className="flex flex-col leading-tight">
					<span className="text-lg font-bold tracking-tight text-green-800">KwaraOne</span>
					<span className="text-[11px] whitespace-nowrap text-neutral-500" title="Jobs live now, and jobs coming soon">
						{LIVE_COUNT} live · {JOBS.length - LIVE_COUNT} soon
					</span>
				</div>
				<Link
					href="/map"
					className="ml-auto flex items-center gap-1.5 rounded-full border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700 active:bg-neutral-100"
				>
					<svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
						<path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10z" />
						<circle cx="12" cy="11" r="2.2" />
					</svg>
					Map
				</Link>
				<Link
					href="/tracker"
					className="flex items-center gap-1.5 rounded-full border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700 active:bg-neutral-100"
				>
					<svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
						<path d="M5 20V10M12 20V4M19 20v-7" />
					</svg>
					Tracker
				</Link>
				<ManageLink />
			</header>

			<main className="mx-auto w-full max-w-md flex-1 px-4 pt-5 pb-28">
				{messages.length === 0 ? (
					<Welcome onPick={send} disabled={busy} />
				) : (
					<p className="text-sm text-neutral-500">Ask me anything about getting things done in Kwara</p>
				)}

				<ol className="mt-4 flex flex-col gap-3" aria-live="polite">
					{messages.map((m, i) => (
						<li key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
							<div
								className={
									m.role === "user"
										? "max-w-[85%] rounded-2xl rounded-br-md bg-green-700 px-4 py-2.5 text-[15px] leading-snug text-white"
										: `max-w-[90%] rounded-2xl rounded-bl-md border px-4 py-2.5 text-[15px] leading-snug ${
												m.error ? "border-red-200 bg-red-50 text-red-800" : "border-neutral-200 bg-white text-neutral-900"
											}`
								}
							>
								{m.sample && (
									<span className="mb-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-800">
										sample
									</span>
								)}
								{m.content ? (
									<p className="whitespace-pre-wrap break-words">{linkify(m.content)}</p>
								) : (
									<span className="inline-flex items-center gap-1 py-1" aria-label="KwaraOne is typing">
										<Dot delay="0ms" />
										<Dot delay="150ms" />
										<Dot delay="300ms" />
										{slow && i === messages.length - 1 && <span className="ml-2 text-sm text-neutral-500">Still checking…</span>}
									</span>
								)}
								{m.error && i === messages.length - 1 && !busy && (
									<button
										type="button"
										onClick={retry}
										className="mt-2 rounded-full border border-red-300 bg-white px-3 py-1.5 text-sm font-semibold text-red-800 active:bg-red-50"
									>
										Try again
									</button>
								)}
							</div>
						</li>
					))}
				</ol>
				<div ref={endRef} />
			</main>

			<form
				className="fixed inset-x-0 bottom-0 border-t border-neutral-200 bg-white px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
				onSubmit={(e) => {
					e.preventDefault();
					void send(input);
				}}
			>
				<div className="mx-auto flex w-full max-w-md items-end gap-2">
					<label htmlFor="message" className="sr-only">
						Message
					</label>
					<input
						id="message"
						value={input}
						onChange={(e) => setInput(e.target.value)}
						placeholder="Type in English or Pidgin…"
						autoComplete="off"
						enterKeyHint="send"
						maxLength={2000}
						className="h-12 min-w-0 flex-1 rounded-full border border-neutral-300 bg-neutral-50 px-4 text-[16px] outline-none focus:border-green-700 focus:bg-white"
					/>
					<button
						type="submit"
						disabled={busy || !input.trim()}
						aria-label="Send"
						className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-green-700 text-white transition-opacity disabled:opacity-40"
					>
						<svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
							<path d="M5 12h14M13 6l6 6-6 6" />
						</svg>
					</button>
				</div>
			</form>
		</div>
	);
}

function Dot({ delay }: { delay: string }) {
	return <span className="h-2 w-2 animate-bounce rounded-full bg-neutral-400" style={{ animationDelay: delay }} />;
}

function Welcome({ onPick, disabled }: { onPick: (text: string) => void; disabled: boolean }) {
	return (
		<section>
			<h1 className="text-2xl font-bold tracking-tight text-green-800">KwaraOne</h1>
			<p className="mt-1 text-[15px] leading-snug text-neutral-700">Ask me anything about getting things done in Kwara</p>

			<div className="mt-4 flex flex-wrap gap-2">
				{SUGGESTIONS.map((s) => (
					<button
						key={s}
						type="button"
						disabled={disabled}
						onClick={() => onPick(s)}
						className="rounded-full border border-green-700/30 bg-white px-3 py-2 text-left text-sm text-green-900 active:bg-green-50 disabled:opacity-50"
					>
						{s}
					</button>
				))}
			</div>

			<div className="mt-5 divide-y divide-neutral-200 overflow-hidden rounded-xl border border-neutral-200 bg-white">
				{GROUPS.map((group) => {
					const jobs = JOBS.filter((j) => j.group === group.id);
					const live = jobs.filter(isLive);
					const soon = jobs.filter((j) => !isLive(j));
					return (
						<div key={group.id} className="px-4 py-3">
							<p className="text-sm font-semibold text-neutral-900">{group.title}</p>
							{live.length > 0 && (
								<ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm text-green-800">
									{live.map((j) => (
										<li key={j.id}>{j.title}</li>
									))}
								</ul>
							)}
							{soon.length > 0 && (
								<details className="group mt-1">
									<summary className="cursor-pointer list-none py-1 text-sm text-neutral-500 select-none">
										<span className="group-open:hidden">Coming soon ({soon.length}) ▸</span>
										<span className="hidden group-open:inline">Coming soon ({soon.length}) ▾</span>
									</summary>
									<ul className="mt-1 space-y-0.5 text-sm text-neutral-600">
										{soon.map((j) => (
											<li key={j.id}>{j.title}</li>
										))}
									</ul>
								</details>
							)}
						</div>
					);
				})}
			</div>
			<p className="mt-3 flex gap-4 text-sm">
				<Link href="/demand" className="text-green-800 underline">
					What people ask for
				</Link>
				<Link href="/tracker" className="text-green-800 underline">
					Report tracker
				</Link>
			</p>
		</section>
	);
}

// Report and request pages in a reply become tappable links ("/r/KW-4821", or the full URL).
const PAGE_LINK = /((?:https?:\/\/[^\s/]+)?\/(?:r|req)\/(?:KW|RQ)-\d{4,6})/gi;
function linkify(text: string) {
	return text.split(PAGE_LINK).map((part, i) => {
		if (i % 2 === 0) return part;
		const path = part.replace(/^https?:\/\/[^/]+/i, "");
		return (
			<Link key={i} href={path} className="font-medium underline">
				{part}
			</Link>
		);
	});
}
