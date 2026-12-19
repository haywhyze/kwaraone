"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Invitation, Suggestions } from "@/components/welcome";
import { sendChat, type ChatMessage } from "@/lib/chat-client";
import { shrinkPhoto } from "@/lib/photo";
import { FollowedReports } from "@/components/followed-reports";
import { ManageLink } from "@/components/manage-link";
import { EvidencePicker, LocalPreview, postUpdate, useEvidence } from "@/components/report-update";
import { useSpeechPlayer, useVoiceNote } from "@/components/voice";
import { MAX_VOICE_SECONDS } from "@/lib/yoruba";
import { Answer } from "@/components/answer";
import { PickupControl, usePickup } from "@/components/pickup";
import { junctionLabel } from "@/lib/junction-names";
import { AppHeader, HeaderLink, SampleTag } from "@/components/ui";
import { InboxBell } from "@/components/inbox";
import { ChatBar, ChatsSheet, LongChatNotice, RecentChats, ServicesSheet, useThreads } from "@/components/chat-nav";
import { SUGGEST_NEW_AT, carryOver, codesIn, saveThread, visibleCount, type Thread } from "@/lib/chat-store";

// What the chat shows in place of a photo of a letter. The photo itself is never kept.
const LETTER_PHOTO = "Photo of a letter";

// UI-only data. Files and local walk geometry stay in this tab.
type Message = ChatMessage & { reportCode?: string; preview?: File; display?: string };

export default function Home() {
	const [messages, setMessages] = useState<Message[]>([]);
	const [input, setInput] = useState("");
	const [busy, setBusy] = useState(false);
	const [slow, setSlow] = useState(false);
	const chatRef = useRef<HTMLDivElement>(null);
	const threadRef = useRef<HTMLElement>(null);
	const conversationRef = useRef<HTMLDivElement>(null);
	const inputRef = useRef<HTMLTextAreaElement>(null);
	const mapDraft = useRef<{ label: string; query: string } | null>(null);
	const welcome = messages.length === 0;
	const [attaching, setAttaching] = useState(false);
	const media = useEvidence();
	const pickup = usePickup();
	const [yoruba, setYoruba] = useState(false);
	const [review, setReview] = useState(false);
	const player = useSpeechPlayer();
	const note = useVoiceNote((text) => {
		setInput(text);
		setYoruba(true);
		setReview(true);
	});
	const blocked = busy || media.preparing || !!note.stage || !!pickup.loading;
	// Past chats live on this device. The open chat is saved under its id after each reply.
	const threads = useThreads();
	const threadId = useRef("");
	const [sheet, setSheet] = useState<"services" | "chats" | null>(null);
	useEffect(() => {
		if (busy || !messages.length) return;
		if (!threadId.current) threadId.current = crypto.randomUUID();
		saveThread(threadId.current, messages);
	}, [messages, busy]);

	/** A fresh chat. With carry, report and request codes KwaraOne gave in this chat come along. */
	function newChat(carry = false) {
		if (blocked) return;
		player.stop();
		threadId.current = "";
		pickup.clear();
		mapDraft.current = null;
		setMessages(carry ? carryOver(codesIn(messages), location.origin) : []);
		setInput("");
		setReview(false);
		setSheet(null);
	}

	function openThread(thread: Thread) {
		if (blocked) return;
		player.stop();
		threadId.current = thread.id;
		pickup.clear();
		setMessages(thread.messages);
		setSheet(null);
	}

	/** A service picked from the list: its example goes in the message box of the chat that is open. */
	function pickService(text: string) {
		if (note.error) note.cancel();
		pickup.clear();
		setInput(text);
		setSheet(null);
		requestAnimationFrame(() => inputRef.current?.focus());
	}
	// Two pins may share a landmark. Carry the exact selection once, in
	// this tab only. The passenger reviews the names and decides to send.
	useEffect(() => {
		if (location.hash !== "#directions") return;
		const frame = requestAnimationFrame(() => {
			const stored = sessionStorage.getItem("kwaraone.trip");
			sessionStorage.removeItem("kwaraone.trip");
			if (!stored) return;
			const pins = stored.split("\n");
			if (pins.length !== 2 || !pins.every(p => /^[\p{L}0-9 .,'’-]{1,80}$/u.test(p))) return;
			const label = pins.map(p => junctionLabel(p)).join(" to ");
			mapDraft.current = { label, query: pins.join(" to ") };
			setInput(label);
			inputRef.current?.focus();
		});
		return () => cancelAnimationFrame(frame);
	}, []);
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

	// The keyboard can resize or pan the visible viewport without changing 100dvh.
	// Only the active chat fills it. Leave the welcome page and pinch zoom alone.
	useEffect(() => {
		const chat = chatRef.current;
		const viewport = window.visualViewport;
		if (welcome || !chat || !viewport) return;

		const fit = () => {
			const zoomed = Math.abs(viewport.scale - 1) > 0.01;
			chat.style.top = zoomed ? "" : `${viewport.offsetTop}px`;
			chat.style.height = zoomed ? "" : `${viewport.height}px`;
		};

		fit();
		viewport.addEventListener("resize", fit);
		viewport.addEventListener("scroll", fit);
		window.addEventListener("pageshow", fit);
		return () => {
			viewport.removeEventListener("resize", fit);
			viewport.removeEventListener("scroll", fit);
			window.removeEventListener("pageshow", fit);
			chat.style.top = "";
			chat.style.height = "";
		};
	}, [welcome]);

	// Keep the last line in view as replies stream, the composer grows or the
	// keyboard opens. Only scroll the thread, and respect people reading further up.
	useEffect(() => {
		const thread = threadRef.current;
		const conversation = conversationRef.current;
		if (!thread || !conversation) return;

		let follow = true;
		let bottom = 0;
		const onScroll = () => {
			// Rotation can change the scroll position before ResizeObserver fires.
			// Only a scroll within the same range means the reader moved.
			if (bottom === thread.scrollHeight - thread.clientHeight) {
				follow = bottom - thread.scrollTop <= 24;
			}
		};
		const keepEndVisible = () => {
			bottom = thread.scrollHeight - thread.clientHeight;
			if (follow) thread.scrollTop = bottom;
		};
		keepEndVisible();
		thread.addEventListener("scroll", onScroll);
		const observer = new ResizeObserver(keepEndVisible);
		observer.observe(thread);
		observer.observe(conversation);
		return () => {
			observer.disconnect();
			thread.removeEventListener("scroll", onScroll);
		};
	}, [messages.length]);

	function updateLast(change: (m: Message) => Message) {
		setMessages((prev) => [...prev.slice(0, -1), change(prev[prev.length - 1]!)]);
	}

	async function send(text: string) {
		const draft = mapDraft.current;
		// A rider can add a mode or departure time. If the endpoints change,
		// use their new text instead of silently reusing the selected pins.
		const display = draft && text.includes(draft.label) ? text.trim() : undefined;
		const content = display && draft ? display.replace(draft.label, draft.query) : text.trim();
		if (!content || blocked) return;
		const walk = pickup.walk;
		pickup.clear();
		mapDraft.current = null;
		if (!media.file) setAttaching(false);
		setInput("");
		setReview(false);
		await run([...messages, { role: "user", content, display, yoruba, voiceNote: review, pickup: walk }]);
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
	async function explainLetter(file: File, history: Message[] = messages) {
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

	async function run(history: Message[]) {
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
						updateLast((m) => ({ ...m, reportCode: code }));
						if (!pending) return;
						const file = pending;
						pending = null;
						const error = await postUpdate(code, "attach", file);
						updateLast((m) => ({ ...m, attachment: { code, error }, preview: error ? undefined : file }));
						media.clear();
						setAttaching(false);
					},
					onSpeech: (ticket) => {
						updateLast((m) => ({ ...m, speech: ticket }));
						if (history.at(-1)?.voiceNote) void player.play(ticket);
					},
					onText: (chunk, walk) => updateLast((m) => ({ ...m, content: m.content + chunk, pickup: walk ?? m.pickup })),
					onSample: () => updateLast((m) => ({ ...m, sample: true })),
					onError: (message) => updateLast((m) => ({ ...m, content: m.content || message, error: !m.content })),
				},
				controller.signal,
			);
		} catch {
			const message = controller.signal.aborted ? "That took too long, so I stopped waiting." : "Couldn't reach KwaraOne. Check your connection.";
			updateLast((m) => ({ ...m, content: m.content || message, error: !m.content }));
		} finally {
			clearTimeout(timeout);
			setBusy(false);
			setSlow(false);
		}
	}

	return (
		<div ref={chatRef} className={welcome ? "min-h-dvh bg-paper" : "fixed inset-x-0 top-0 flex h-dvh flex-col overflow-clip bg-paper"}>
			<AppHeader subtitle={<span className="text-xs whitespace-nowrap text-ink-3">{yoruba ? "Yorùbá" : "English or Pidgin"}</span>}>
				<HeaderLink href="/map" icon="map">Map</HeaderLink>
				<HeaderLink href="/tracker" icon="tracker">Tracker</HeaderLink>
				<InboxBell />
				<ManageLink />
			</AppHeader>
			{!welcome && <ChatBar onServices={() => setSheet("services")} onChats={() => setSheet("chats")} onNew={() => newChat()} disabled={blocked} />}

			<main ref={threadRef} aria-label="KwaraOne chat" className={welcome ? "mx-auto max-w-6xl px-3 pt-4 sm:px-8 sm:pt-8" : "min-h-0 flex-1 overflow-y-auto overscroll-contain"}>
				{welcome && <Invitation />}
				{!welcome && (
					<div ref={conversationRef} className="mx-auto max-w-2xl px-4 py-5">
						<FollowedReports />
						<ol className="flex flex-col gap-4" aria-live="polite">
							{messages.map((m, i) => {
								if (m.hidden) return null;
								const preview = m.role === "user" ? messages[i + 1]?.preview : undefined;
								return (
									<li key={i} className={m.role === "user" ? "message-in flex justify-end" : "message-in flex justify-start"}>
										<div
											className={
												m.role === "user"
													? "max-w-[86%] rounded-bubble rounded-br-tag bg-accent px-4 py-3 text-base leading-normal text-white"
													: `max-w-[96%] rounded-bubble rounded-bl-tag px-4 py-3 text-base leading-relaxed ${
															m.error ? "bg-danger-soft text-danger" : "bg-surface text-ink shadow-card"
														}`
											}
										>
											{preview && <LocalPreview file={preview} />}
											{m.sample && <SampleTag className="mb-1.5" />}
											{m.content ? (
												<Answer text={m.display ?? m.content} pickup={m.role === "assistant" ? m.pickup : undefined} />
											) : (
												!m.reportCode &&
												busy && (
													<span className="inline-flex items-center gap-1 py-1.5" aria-label="KwaraOne is typing">
														<Dot delay="0ms" />
														<Dot delay="150ms" />
														<Dot delay="300ms" />
														{slow && i === messages.length - 1 && <span className="ml-2 text-sm text-ink-3">Still checking…</span>}
													</span>
												)
											)}
											{m.speech && player.control(m.speech, !!note.stage)}
											{m.reportCode && (
												<Link
													href={`/r/${m.reportCode}`}
													className="mt-3 flex min-h-16 items-center gap-3 rounded-control border-l-4 border-accent bg-accent-soft px-3 py-2 text-accent-strong hover:bg-sunken"
												>
													<span className="flex-1">
														<strong className="block text-lg tabular-nums">{m.reportCode}</strong>
														<span className="block text-sm font-semibold">Track report</span>
														{m.attachment && (
															<span className="mt-1 block text-sm">
																{m.attachment.error ? "Evidence didn’t upload. Add it on the report page." : "Evidence added"}
															</span>
														)}
													</span>
													<svg
														aria-hidden
														viewBox="0 0 24 24"
														className="size-5 shrink-0"
														fill="none"
														stroke="currentColor"
														strokeWidth="2"
														strokeLinecap="round"
														strokeLinejoin="round"
													>
														<path d="m9 6 6 6-6 6" />
													</svg>
												</Link>
											)}
											{m.error && !m.reportCode && i === messages.length - 1 && !busy && (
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
								);
							})}
						</ol>
						{!busy && visibleCount(messages) >= SUGGEST_NEW_AT && <LongChatNotice codes={codesIn(messages)} onNew={() => newChat(true)} disabled={blocked} />}
					</div>
				)}
			</main>

			<form
				aria-label="Message KwaraOne"
				className={
					welcome
						? "relative mx-auto -mt-8 w-[calc(100%-3rem)] max-w-3xl sm:w-[calc(100%-6rem)] rounded-bubble bg-surface p-2 shadow-float sm:p-3"
						: "max-h-[65%] shrink-0 overflow-auto overscroll-contain border-t border-line bg-surface px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:pt-4 sm:pb-4"
				}
				onSubmit={(e) => {
					e.preventDefault();
					void send(input);
				}}
			>
				{!attaching && !busy && <PickupControl pickup={pickup} disabled={blocked} />}
				{attaching && (
					<div className="mx-auto mb-2 max-w-2xl rounded-control bg-sunken px-3 pb-2">
						<div className="flex items-center justify-between text-sm text-ink">
							<strong>Evidence for your next report</strong>
							<button
								type="button"
								className="min-h-11 underline"
								disabled={blocked}
								onClick={() => {
									media.clear();
									setAttaching(false);
								}}
							>
								Cancel
							</button>
						</div>
						<EvidencePicker media={media} disabled={busy || !!note.stage} />
						{!media.file && !media.preparing && !review && (
							<button
								type="button"
								data-attach-photo
								disabled={blocked}
								onClick={() => fileRef.current?.click()}
								className="flex min-h-11 w-full items-center gap-2 border-t border-line text-left text-sm font-semibold text-accent-strong hover:underline"
							>
								Explain a photo of a letter instead
							</button>
						)}
					</div>
				)}
				<div className="mx-auto flex w-full max-w-2xl items-end gap-1 rounded-control focus-within:ring-2 focus-within:ring-accent sm:gap-2">
					<button
						type="button"
						aria-label="Attach photo or video to a problem report"
						title="Attach evidence or explain a letter"
						aria-expanded={attaching}
						disabled={blocked || !!media.file || !!pickup.walk}
						onClick={() => { pickup.clear(); setAttaching(!attaching); }}
						className="flex size-11 shrink-0 items-center justify-center rounded-control text-accent-strong hover:bg-sunken disabled:opacity-40"
					>
						<svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
							<path d="m20 11-8.5 8.5a6 6 0 0 1-8.5-8.5l9-9a4 4 0 0 1 5.7 5.7l-9 9a2 2 0 0 1-2.8-2.8L14 6" />
						</svg>
					</button>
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
							if (file) {
								setAttaching(false);
								void explainLetter(file);
							}
						}}
					/>
					<label htmlFor="message" className="sr-only">
						Message
					</label>
					<textarea
						ref={inputRef}
						disabled={!!note.stage}
						lang={yoruba ? "yo" : undefined}
						rows={review ? 3 : 1}
						id="message"
						onKeyDown={(e) => {
							if (!review && e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
								e.preventDefault();
								void send(input);
							}
						}}
						value={input}
						onChange={(e) => {
							if (note.error) note.cancel();
							setInput(e.target.value);
						}}
						placeholder={pickup.walk || pickup.loading ? (yoruba ? "Ibo lẹ ń lọ?" : "Where to?") : attaching ? "Problem and area…" : yoruba ? "Kọ síbí…" : "Ask KwaraOne…"}
						autoComplete="off"
						enterKeyHint={review ? "enter" : "send"}
						maxLength={2000}
						className="field-sizing-content max-h-32 min-h-11 min-w-0 flex-1 resize-none px-1 py-2.5 text-base leading-6 text-ink outline-none placeholder:text-ink-3 focus-visible:outline-none"
					/>
					<button
						type="submit"
						disabled={blocked || !input.trim()}
						aria-label="Send"
						className="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-white hover:bg-accent-strong disabled:bg-sunken disabled:text-ink-3"
					>
						<svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
							<path d="M12 20V4m-7 7 7-7 7 7" />
						</svg>
					</button>
				</div>
				<div className="mx-auto mt-1 flex min-h-11 border-t border-line pt-1 max-w-2xl items-center justify-between gap-2 text-sm text-ink-2">
					{note.stage ? (
						<>
							{note.stage === "recording" ? (
								<button
									type="button"
									className="flex min-h-11 items-center gap-2 rounded-control bg-danger-soft px-3 font-semibold text-danger"
									onClick={note.finish}
								>
									<span aria-hidden className="size-3 rounded-sm bg-danger" /> Stop · {note.seconds} / {MAX_VOICE_SECONDS}s
								</button>
							) : (
								<span role="status">{note.stage === "permission" ? "Allow microphone access…" : "Writing your words…"}</span>
							)}
							<button type="button" className="min-h-11 px-2 underline" onClick={note.cancel}>
								Cancel
							</button>
						</>
					) : review ? (
						<>
							<span role="status" className="font-semibold">
								Check your words before sending
							</span>
							<button
								type="button"
								className="min-h-11 px-2 underline"
								onClick={() => {
									setInput("");
									setReview(false);
								}}
							>
								Discard
							</button>
						</>
					) : (
						<>
							{note.enabled ? (
								<button
									type="button"
									disabled={blocked || !!input}
									onClick={() => {
										player.stop();
										void note.start();
									}}
									className="flex min-h-11 items-center gap-2 rounded-control bg-accent-soft px-3 font-semibold text-accent-strong disabled:opacity-40"
								>
									<svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
										<rect x="9" y="2" width="6" height="13" rx="3" />
										<path d="M5 11a7 7 0 0 0 14 0M12 18v4M9 22h6" />
									</svg>
									Speak Yorùbá
								</button>
							) : (
								<span>Reply language</span>
							)}
							<select
								aria-label="Reply language"
								value={yoruba ? "yo" : "auto"}
								onChange={(e) => setYoruba(e.target.value === "yo")}
								className="min-h-11 max-w-[50%] rounded-control bg-surface px-1 text-sm font-semibold text-ink-2"
							>
								<option value="auto">Auto language</option>
								<option value="yo">Yorùbá</option>
							</select>
						</>
					)}
				</div>
				{note.error ? (
					<p role="alert" className="mx-auto mb-2 max-w-2xl text-sm text-danger">
						{note.error}
					</p>
				) : (
					note.enabled &&
					!review &&
					!input &&
					!busy && (
						<p className="mx-auto mt-1 max-w-2xl px-1 text-xs text-balance text-ink-3">{MAX_VOICE_SECONDS}s · Review first</p>
					)
				)}
			</form>
			{welcome && (
				<div className="mx-auto w-[calc(100%-2rem)] max-w-3xl pt-1 sm:w-[calc(100%-6rem)]">
					<FollowedReports />
					<RecentChats threads={threads} onOpen={openThread} onAll={() => setSheet("chats")} disabled={blocked} />
					<Suggestions
						disabled={blocked || review || !!pickup.walk}
						onPick={(text) => {
							if (note.error) note.cancel();
							setInput(text);
							inputRef.current?.focus();
							inputRef.current?.scrollIntoView({ block: "center" });
						}}
					/>
				</div>
			)}
			<ServicesSheet open={sheet === "services"} onClose={() => setSheet(null)} onPick={pickService} />
			<ChatsSheet open={sheet === "chats"} onClose={() => setSheet(null)} threads={threads} onOpen={openThread} onNew={() => newChat()} disabled={blocked} />
		</div>
	);
}

function Dot({ delay }: { delay: string }) {
	return <span className="h-2 w-2 animate-bounce rounded-full bg-ink-3" style={{ animationDelay: delay }} />;
}
