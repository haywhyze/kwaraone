"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { GROUPS, JOBS, isLive } from "@/lib/jobs";
import { sendChat, type ChatMessage } from "@/lib/chat-client";
import { shrinkPhoto } from "@/lib/photo";
import { FollowedReports } from "@/components/followed-reports";
import { ManageLink } from "@/components/manage-link";
import { EvidencePicker, postUpdate, useEvidence } from "@/components/report-update";
import { useSpeechPlayer, useVoiceNote } from "@/components/voice";
import { MAX_VOICE_SECONDS } from "@/lib/yoruba";
import { Answer } from "@/components/answer";
import { AppHeader, Card, HeaderLink, SampleTag, SectionLabel } from "@/components/ui";

const SUGGESTIONS = [
	"There's a big pothole on Tanke road",
	"How much is keke from Tanke to Post Office?",
	"Wetin be price of rice?",
	"How do I get my NIN?",
];

const LIVE_COUNT = JOBS.filter(isLive).length;

// What the chat shows in place of a photo of a letter. The photo itself is never kept.
const LETTER_PHOTO = "Photo of a letter";

export default function Home() {
	const [messages, setMessages] = useState<ChatMessage[]>([]);
	const [input, setInput] = useState("");
	const [busy, setBusy] = useState(false);
	const [slow, setSlow] = useState(false);
	const endRef = useRef<HTMLDivElement>(null);
	const [attaching, setAttaching] = useState(false);
	const media = useEvidence();
	const [yoruba, setYoruba] = useState(false);
	const [review, setReview] = useState(false);
	const player = useSpeechPlayer();
	const note = useVoiceNote(text => {
		setInput(text);
		setYoruba(true);
		setReview(true);
	});
	const blocked = busy || media.preparing || !!note.stage;
	const fileRef = useRef<HTMLInputElement>(null);
	// The last photo sent, kept in memory only so "Try again" can resend it.
	const lastPhoto = useRef<File | null>(null);

	// While a reply is on its way: after a few seconds say it's still checking (lookups arrive in one
	// piece, so the dots can look stuck).
	useEffect(() => {
		if (!busy) return;
		const t = setTimeout(() => setSlow(true), 5000);
		return () => clearTimeout(t);
	}, [busy]);

	// Follow the conversation down; the welcome screen stays at the top.
	useEffect(() => {
		if (messages.length > 0) endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
	}, [messages]);

	function updateLast(change: (m: ChatMessage) => ChatMessage) {
		setMessages((prev) => [...prev.slice(0, -1), change(prev[prev.length - 1]!)]);
	}

	async function send(text: string) {
		const content = text.trim();
		if (!content || blocked) return;
		setInput("");
		setReview(false);
		await run([...messages, { role: "user", content, yoruba, voiceNote: review }]);
	}

	/** Ask again after a failed reply: the same conversation, the failed reply dropped. */
	function retry() {
		const last = messages.at(-1);
		if (blocked || !last?.error) return;
		if (messages.at(-2)?.content === LETTER_PHOTO && lastPhoto.current) {
			void explainLetter(lastPhoto.current, messages.slice(0, -2));
			return;
		}
		void run(messages.slice(0, -1));
	}

	/** Job 10: a photo of a letter goes to /api/letter (shrunk under 1 MB first) and the explanation comes back as a reply. */
	async function explainLetter(file: File, history: ChatMessage[] = messages) {
		if (busy) return;
		lastPhoto.current = file;
		setMessages([...history, { role: "user", content: LETTER_PHOTO }, { role: "assistant", content: "" }]);
		setBusy(true);
		setSlow(false);
		const controller = new AbortController();
		const timeout = setTimeout(() => controller.abort(), 60_000);
		const fail = (message: string) => updateLast((m) => ({ ...m, content: message, error: true }));
		try {
			let photo: Awaited<ReturnType<typeof shrinkPhoto>>;
			try {
				photo = await shrinkPhoto(file);
			} catch {
				fail("KwaraOne couldn't open that picture. Take a photo of the letter and send it again.");
				return;
			}
			const res = await fetch("/api/letter", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(photo),
				signal: controller.signal,
			});
			const body = (await res.json().catch(() => null)) as { text?: string; error?: string } | null;
			if (!res.ok || !body?.text) fail(body?.error ?? "Something went wrong. Please try again.");
			else updateLast((m) => ({ ...m, content: body.text! }));
		} catch {
			fail(controller.signal.aborted ? "That took too long, so I stopped waiting." : "Couldn't reach KwaraOne. Check your connection.");
		} finally {
			clearTimeout(timeout);
			setBusy(false);
			setSlow(false);
		}
	}

	async function run(history: ChatMessage[]) {
		player.stop();
		setMessages([...history, { role: "assistant", content: "" }]);
		setBusy(true);
		setSlow(false);
		const controller = new AbortController();
		const timeout = setTimeout(() => controller.abort(), 60_000);
		try {
			// Trust only a successful file_report event, never a code in model or user text.
			let pending = media.file;
			await sendChat(
				history,
				{
					onFiled: async (code) => {
						if (!pending) return;
						const file = pending;
						pending = null;
						const error = await postUpdate(code, "attach", file);
						updateLast((m) => ({ ...m, attachment: { code, error } }));
						media.clear();
						setAttaching(false);
					},
					onSpeech: (ticket) => {
						updateLast(m => ({ ...m, speech: ticket }));
						if (history.at(-1)?.voiceNote) void player.play(ticket);
					},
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
		<div className="flex min-h-dvh flex-col bg-paper">
			<AppHeader
				sticky
				subtitle={
					<span className="text-xs whitespace-nowrap text-ink-3" title="Jobs live now, and jobs coming soon">
						{LIVE_COUNT} live · {JOBS.length - LIVE_COUNT} soon
					</span>
				}
			>
				<HeaderLink href="/map">
					<svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
						<path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10z" />
						<circle cx="12" cy="11" r="2.2" />
					</svg>
					Map
				</HeaderLink>
				<HeaderLink href="/tracker">
					<svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
						<path d="M5 20V10M12 20V4M19 20v-7" />
					</svg>
					Tracker
				</HeaderLink>
				<ManageLink />
			</AppHeader>

			<main className={`mx-auto w-full max-w-md flex-1 px-4 pt-6 ${attaching ? "pb-96" : review ? "pb-56" : "pb-44"}`}>
				<FollowedReports />
				{messages.length === 0 ? (
					<Welcome onPick={send} disabled={blocked || review} />
				) : (
					<p className="text-sm text-ink-3">Ask me anything about getting things done in Kwara</p>
				)}

				<ol className="mt-4 flex flex-col gap-3" aria-live="polite">
					{messages.map((m, i) => (
						<li key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
							<div
								className={
									m.role === "user"
										? "max-w-[85%] rounded-bubble rounded-br-tag bg-accent px-4 py-2.5 text-base leading-normal text-white"
										: `max-w-[92%] rounded-bubble rounded-bl-tag px-4 py-3 text-base leading-relaxed ${
												m.error ? "bg-danger-soft text-danger" : "bg-surface text-ink shadow-card"
											}`
								}
							>
								{m.sample && <SampleTag className="mb-1.5" />}
								{m.content ? (
									<Answer text={m.content} />
								) : (
									<span className="inline-flex items-center gap-1 py-1.5" aria-label="KwaraOne is typing">
										<Dot delay="0ms" />
										<Dot delay="150ms" />
										<Dot delay="300ms" />
										{slow && i === messages.length - 1 && <span className="ml-2 text-sm text-ink-3">Still checking…</span>}
									</span>
								)}
								{m.speech && player.control(m.speech, !!note.stage)}
								{m.attachment && (
									<Link className="mt-2 block text-sm font-semibold text-accent-strong underline" href={`/r/${m.attachment.code}`}>
										{m.attachment.error ? `Filed, but evidence didn’t upload. Add it on ${m.attachment.code}.` : `Evidence added to ${m.attachment.code}`}
									</Link>
								)}
								{m.error && !m.attachment && i === messages.length - 1 && !busy && (
									<button
										type="button"
										onClick={retry}
										className="mt-3 flex h-11 items-center rounded-control bg-surface px-4 text-base font-semibold text-danger shadow-card active:bg-danger-soft"
									>
										Try again
									</button>
								)}
							</div>
						</li>
					))}
				</ol>
				<div ref={endRef} className="scroll-mb-44" />
			</main>

			<form
				className="fixed inset-x-0 bottom-0 border-t border-line bg-surface px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
				onSubmit={(e) => {
					e.preventDefault();
					void send(input);
				}}
			>
				{attaching && (
					<div className="mx-auto mb-2 max-w-md rounded-control bg-sunken px-3">
						<div className="flex items-center justify-between text-sm text-ink">
							<strong>Evidence for your next report</strong>
							<button type="button" className="min-h-11 underline" disabled={blocked} onClick={() => { media.clear(); setAttaching(false); }}>Cancel</button>
						</div>
						<EvidencePicker media={media} disabled={busy || !!note.stage} />
					</div>
				)}
				<div className="mx-auto mb-1 flex min-h-11 max-w-md items-center justify-between gap-2 text-sm text-ink-2">
					{note.stage ? (
						<>
							{note.stage === "recording" ? (
								<button type="button" className="flex min-h-11 items-center gap-2 rounded-control bg-danger-soft px-3 font-semibold text-danger" onClick={note.finish}>
									<span aria-hidden className="size-3 rounded-sm bg-danger" /> Stop · {note.seconds} / {MAX_VOICE_SECONDS}s
								</button>
							) : <span role="status">{note.stage === "permission" ? "Allow microphone access…" : "Writing your words…"}</span>}
							<button type="button" className="min-h-11 px-2 underline" onClick={note.cancel}>Cancel</button>
						</>
					) : review ? (
						<>
							<span role="status" className="font-semibold">Check your words before sending</span>
							<button type="button" className="min-h-11 px-2 underline" onClick={() => { setInput(""); setReview(false); }}>Discard</button>
						</>
					) : (
						<>
							{note.enabled ? <button type="button" disabled={blocked || !!input} onClick={() => { player.stop(); void note.start(); }}
								className="flex min-h-11 items-center gap-2 rounded-control bg-accent-soft px-3 font-semibold text-accent-strong disabled:opacity-40">
								<svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
									<rect x="9" y="2" width="6" height="13" rx="3" />
									<path d="M5 11a7 7 0 0 0 14 0M12 18v4M9 22h6" />
								</svg>
								Speak Yorùbá
							</button> : <span>Reply language</span>}
							<select aria-label="Reply language" value={yoruba ? "yo" : "auto"} onChange={e => setYoruba(e.target.value === "yo")}
								className="min-h-11 max-w-[50%] rounded-control bg-surface px-1 text-sm font-semibold text-ink-2">
								<option value="auto">Auto language</option>
								<option value="yo">Yorùbá</option>
							</select>
						</>
					)}
				</div>
				{note.error ? <p role="alert" className="mx-auto mb-2 max-w-md text-sm text-danger">{note.error}</p> :
					note.enabled && !review && !input && !busy && <p className="mx-auto mb-2 max-w-md text-xs text-ink-3">Voice via OpenRouter and Gemini · {MAX_VOICE_SECONDS}s · Review first</p>}
				<div className="mx-auto flex w-full max-w-md items-end gap-1.5">
					<button type="button" aria-label="Attach photo or video to a problem report" title="Attach evidence to a report"
						aria-expanded={attaching} disabled={blocked} onClick={() => setAttaching(true)}
						className="flex h-12 w-11 shrink-0 items-center justify-center rounded-control bg-sunken text-accent-strong disabled:opacity-40">
						<svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
							<path d="m20 11-8.5 8.5a6 6 0 0 1-8.5-8.5l9-9a4 4 0 0 1 5.7 5.7l-9 9a2 2 0 0 1-2.8-2.8L14 6" />
						</svg>
					</button>
					{/* Attach a photo of a letter: no capture attribute, so the phone offers camera or gallery. */}
					<input
						ref={fileRef}
						type="file"
						accept="image/*"
						className="hidden"
						tabIndex={-1}
						aria-hidden
						onChange={(e) => {
							const file = e.target.files?.[0];
							e.target.value = "";
							if (file) void explainLetter(file);
						}}
					/>
					<button
						type="button"
						data-attach-photo
						disabled={blocked || attaching || review}
						onClick={() => fileRef.current?.click()}
						aria-label="Send a photo of a letter to explain"
						title="Send a photo of a letter to explain"
						className={review ? "hidden" : "flex h-12 w-12 shrink-0 items-center justify-center rounded-control bg-sunken text-ink-2 active:bg-accent-soft disabled:opacity-40"}
					>
						<svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
							<path d="M4 8h3l1.5-2h7L17 8h3v11H4z" />
							<circle cx="12" cy="13" r="3.2" />
						</svg>
					</button>
					<label htmlFor="message" className="sr-only">
						Message
					</label>
					{review ? (
						<textarea id="message" lang="yo" rows={3} value={input} maxLength={2000}
							onChange={e => setInput(e.target.value)}
							className="min-w-0 flex-1 rounded-control border border-accent bg-surface px-3 py-2 text-base text-ink" />
					) : <input
						disabled={!!note.stage}
						id="message"
						value={input}
						onChange={(e) => { if (note.error) note.cancel(); setInput(e.target.value); }}
						placeholder={attaching ? "Problem and area…" : yoruba ? "Kọ síbí…" : "Message…"}
						autoComplete="off"
						enterKeyHint="send"
						maxLength={2000}
						className="h-12 min-w-0 flex-1 rounded-control border border-transparent bg-sunken px-4 text-base text-ink outline-none placeholder:text-ink-3 focus:border-accent focus:bg-surface"
					/>}
					<button
						type="submit"
						disabled={blocked || !input.trim()}
						aria-label="Send"
						className="flex h-12 w-12 shrink-0 items-center justify-center rounded-control bg-accent text-white transition-opacity active:bg-accent-strong disabled:opacity-40"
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
	return <span className="h-2 w-2 animate-bounce rounded-full bg-ink-3" style={{ animationDelay: delay }} />;
}

function Welcome({ onPick, disabled }: { onPick: (text: string) => void; disabled: boolean }) {
	return (
		<section>
			<h1 className="mt-2 text-3xl leading-[1.15] font-bold tracking-tight text-balance text-ink">Ask me anything about getting things done in Kwara</h1>

			<div className="mt-8">
				<SectionLabel>Try asking</SectionLabel>
			</div>
			<Card className="mt-2 divide-y divide-line overflow-hidden">
				{SUGGESTIONS.map((s) => (
					<button
						key={s}
						type="button"
						disabled={disabled}
						onClick={() => onPick(s)}
						className="flex min-h-13 w-full items-center gap-3 px-4 py-3 text-left text-base leading-snug text-ink active:bg-accent-soft disabled:opacity-50"
					>
						<span className="flex-1">{s}</span>
						<svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-accent" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
							<path d="M5 12h14M13 6l6 6-6 6" />
						</svg>
					</button>
				))}
			</Card>

			<details className="group/all mt-6">
				<summary className="flex min-h-13 cursor-pointer list-none items-center gap-3 rounded-control bg-sunken px-4 py-3 text-base font-semibold text-ink select-none active:bg-line [&::-webkit-details-marker]:hidden">
					<span className="flex flex-1 flex-col">
						See everything KwaraOne can do
						<span className="text-sm font-normal text-ink-3">
							{LIVE_COUNT} live · {JOBS.length - LIVE_COUNT} soon
						</span>
					</span>
					<svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-ink-3 transition-transform group-open/all:rotate-180" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
						<path d="M6 9l6 6 6-6" />
					</svg>
				</summary>
				<Card className="mt-3 divide-y divide-line overflow-hidden">
					{GROUPS.map((group) => {
						const jobs = JOBS.filter((j) => j.group === group.id);
						const live = jobs.filter(isLive);
						const soon = jobs.filter((j) => !isLive(j));
						return (
							<div key={group.id} className="px-4 pt-3.5 pb-2">
								<p className="text-base font-semibold text-ink">{group.title}</p>
								{live.length > 0 && (
									<ul className="mt-1.5 space-y-1 text-base text-ink">
										{live.map((j) => (
											<li key={j.id} className="flex items-baseline gap-2.5">
												<span aria-hidden className="h-2 w-2 shrink-0 -translate-y-px rounded-full bg-accent" />
												{j.title}
											</li>
										))}
									</ul>
								)}
								{soon.length > 0 && (
									<details className="group mt-0.5">
										<summary className="flex min-h-11 cursor-pointer list-none items-center text-sm text-ink-3 select-none [&::-webkit-details-marker]:hidden">
											<span className="group-open:hidden">Coming soon ({soon.length}) ▸</span>
											<span className="hidden group-open:inline">Coming soon ({soon.length}) ▾</span>
										</summary>
										<ul className="mb-2 space-y-1 text-sm text-ink-2">
											{soon.map((j) => (
												<li key={j.id}>{j.title}</li>
											))}
										</ul>
									</details>
								)}
							</div>
						);
					})}
				</Card>
			</details>
			<p className="mt-3 flex gap-5 text-base">
				<Link href="/demand" className="flex min-h-11 items-center text-accent-strong underline underline-offset-2">
					What people ask for
				</Link>
				<Link href="/tracker" className="flex min-h-11 items-center text-accent-strong underline underline-offset-2">
					Report tracker
				</Link>
			</p>
		</section>
	);
}
