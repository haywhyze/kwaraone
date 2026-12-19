"use client";

import Link from "next/link";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { TabBar } from "@/components/tab-bar";
import { InboxBell } from "@/components/inbox";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccountButton, SignInSheet, VerifiedBadge } from "@/components/sign-in";
import { Logo, SampleTag } from "@/components/ui";
import { currentProfile, resume, useProfile } from "@/lib/auth/client";
import type { BoardCard, BoardFeed } from "@/lib/board";

// Neighbourhood board: pick an area, see what KwaraOne holds for it newest first, and ask or share.
// No private messages and no contact details anywhere on this page.

const TAG_TONE: Record<BoardCard["type"], string> = {
	post: "bg-accent-soft text-accent-strong",
	report: "bg-danger-soft text-danger",
	fix: "bg-accent-soft text-accent-strong",
	buysell: "bg-sunken text-ink-2",
	job: "bg-sunken text-ink-2",
	gig: "bg-sunken text-ink-2",
	hall: "bg-sunken text-ink-2",
};

function ago(iso: string): string {
	const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
	if (mins < 1) return "just now";
	if (mins < 60) return `${mins} min ago`;
	if (mins < 60 * 24) return `${Math.round(mins / 60)} hr ago`;
	return `${Math.round(mins / 1440)} d ago`;
}

const NEEDS_SIGN_IN = "sign-in";

/** Sends a board action. Returns null when done, NEEDS_SIGN_IN when the person must sign in first, or an error line. */
async function act(body: Record<string, unknown>, retried = false): Promise<string | null> {
	if ((body.action === "post" || body.action === "comment") && !currentProfile()) return NEEDS_SIGN_IN;
	const res = await fetch("/api/board", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
	if (res?.ok) return null;
	// Signed in on this device but the server's cookie is gone: set it up again once, then retry.
	if (res?.status === 401) return !retried && (await resume()) ? act(body, true) : NEEDS_SIGN_IN;
	const data = (await res?.json().catch(() => null)) as { error?: string } | null;
	return data?.error ?? "That didn't go through. Try again in a moment.";
}

function Card({ card, ready, onChange, onNotice, onSignIn }: { card: BoardCard; ready: boolean; onChange: () => void; onNotice: (text: string) => void; onSignIn: (reason: string) => void }) {
	const [open, setOpen] = useState(false);
	const [text, setText] = useState("");
	const [busy, setBusy] = useState(false);
	const [flagging, setFlagging] = useState(false);
	const run = async (body: Record<string, unknown>, done?: string) => {
		setBusy(true);
		const error = await act(body);
		setBusy(false);
		if (error === NEEDS_SIGN_IN) return onSignIn("Sign in to comment as yourself.");
		if (error) return onNotice(error);
		if (done) onNotice(done);
		onChange();
		return true;
	};
	const who = card.who.replace(/\s*\(sample\)$/i, "");

	return (
		<article id={`card-${card.key}`} data-card={card.type} className="scroll-mt-20 rounded-bubble border border-line bg-surface p-4">
			<div className="flex items-start gap-3">
				<span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-soft text-base font-bold text-accent-strong">
					{who.charAt(0).toUpperCase()}
				</span>
				<div className="min-w-0 flex-1">
					<p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-ink">
						<span className="break-words">{who}</span>
						{card.isSample && <SampleTag />}
						{card.verified && <VerifiedBadge />}
					</p>
					<p className="text-xs text-ink-3">
						{card.whoArea ?? card.area} · {ago(card.at)}
					</p>
				</div>
				<span className={`shrink-0 rounded-tag px-2 py-1 text-xs font-semibold ${TAG_TONE[card.type]}`}>{card.tag}</span>
			</div>
			<p className="mt-3 text-[15px] leading-relaxed break-words text-ink">{card.text}</p>
			{card.detail && <p className="mt-1 text-sm text-ink-3">{card.detail}</p>}
			{card.href && (
				<Link href={card.href} className="mt-1 inline-block min-h-11 py-3 text-sm font-semibold text-accent-strong underline">
					Open the report
				</Link>
			)}
			<div className="mt-2 flex items-center gap-1 border-t border-line pt-1 text-sm font-semibold text-ink-2">
				<button type="button" data-like disabled={busy || !ready || card.liked} aria-pressed={card.liked} onClick={() => void run({ action: "like", key: card.key })} className={`min-h-11 rounded-control px-3 ${card.liked ? "text-accent-strong" : ""}`}>
					{card.liked ? "Liked" : "Like"} · {card.likes}
				</button>
				<button type="button" data-comments aria-expanded={open} onClick={() => setOpen((v) => !v)} className="min-h-11 rounded-control px-3">
					Comments · {card.comments.length}
				</button>
				{card.canFlag && (
					<button
						type="button"
						data-flag
						disabled={busy}
						onClick={() => setFlagging(true)}
						className="ml-auto min-h-11 rounded-control px-3 text-ink-3"
					>
						Flag
					</button>
				)}
			</div>
			{open && (
				<div className="mt-1 space-y-2">
					{card.comments.map((c) => (
						<p key={c.id} className="rounded-control bg-sunken px-3 py-2 text-sm text-ink">
							<span className="font-semibold">{c.author.replace(/\s*\(sample\)$/i, "")}</span> {c.isSample && <SampleTag />} {c.verified && <VerifiedBadge />}{" "}
							<span className="text-xs text-ink-3">
								{c.authorArea ? `${c.authorArea} · ` : ""}
								{ago(c.at)}
							</span>
							<br />
							{c.body}
						</p>
					))}
					{ready && (
						<form
							className="flex gap-2"
							onSubmit={(e) => {
								e.preventDefault();
								if (text.trim()) void run({ action: "comment", key: card.key, body: text }).then((ok) => ok && setText(""));
							}}
						>
							<label className="sr-only" htmlFor={`c-${card.key}`}>
								Comment
							</label>
							<input id={`c-${card.key}`} value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder="Add a comment" className="min-h-11 min-w-0 flex-1 rounded-control border border-line bg-surface px-3 text-[15px]" />
							<button type="submit" disabled={busy || !text.trim()} className="min-h-11 rounded-control bg-accent px-4 text-sm font-semibold text-white disabled:opacity-50">
								Send
							</button>
						</form>
					)}
				</div>
			)}
			<ConfirmDialog
				open={flagging}
				title="Flag this post?"
				body="It will be hidden until a ward officer reviews it."
				confirm="Flag post"
				tone="danger"
				onClose={() => setFlagging(false)}
				onConfirm={() => void run({ action: "flag", key: card.key }, "Flagged. The post is hidden until a ward officer reviews it.")}
			/>
		</article>
	);
}

export default function BoardPage() {
	const [feed, setFeed] = useState<BoardFeed | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [posting, setPosting] = useState(false);
	const [kind, setKind] = useState<"ask" | "share">("ask");
	const [body, setBody] = useState("");
	const [sending, setSending] = useState(false);
	const area = useRef<string | null>(null);
	const scrolled = useRef(false);
	const profile = useProfile();
	const [signIn, setSignIn] = useState<{ reason: string; then?: () => void } | null>(null);
	const wantedPost = useRef<string | null>(null);

	const load = useCallback(async (next?: string) => {
		if (next !== undefined) area.current = next;
		const res = await fetch(`/api/board${area.current ? `?area=${encodeURIComponent(area.current)}` : ""}`, { cache: "no-store" }).catch(() => null);
		if (!res?.ok) return setError("Couldn't load the board. Check your network and try again.");
		const data = (await res.json()) as BoardFeed;
		area.current = data.area;
		setError(null);
		setFeed(data);
		// A link from chat names one post (?post=<id>): keep it in the address until the area changes, and scroll to it once.
		const wanted = wantedPost.current;
		const shown = wanted && data.cards.some((c) => c.key === `post:${wanted}`);
		window.history.replaceState(null, "", `/board?area=${encodeURIComponent(data.area)}${shown ? `&post=${wanted}` : ""}`);
		if (shown && !scrolled.current) {
			scrolled.current = true;
			window.requestAnimationFrame(() => {
				const el = document.getElementById(`card-post:${wanted}`);
				el?.scrollIntoView({ block: "center" });
				el?.classList.add("border-accent", "border-2");
			});
		}
	}, []);

	useEffect(() => {
		const params = new URLSearchParams(window.location.search);
		wantedPost.current = params.get("post");
		void load(params.get("area") ?? "");
		const timer = window.setInterval(() => void load(), 30000); // the live dot: the feed refreshes itself
		return () => window.clearInterval(timer);
	}, [load]);

	const submit = async () => {
		setSending(true);
		const problem = await act({ action: "post", area: area.current, kind, body });
		setSending(false);
		if (problem === NEEDS_SIGN_IN) return setSignIn({ reason: "Sign in to post as yourself.", then: () => setPosting(true) });
		if (problem) return setNotice(problem);
		setBody("");
		setPosting(false);
		setNotice("Posted to the board.");
		void load();
	};

	return (
		<div className="min-h-dvh bg-paper pb-28">
			<header className="sticky top-0 z-20 border-b border-line bg-surface">
				<div className="mx-auto flex min-h-16 max-w-xl items-center gap-2 px-3 py-2">
					<Link href="/" aria-label="KwaraOne home" className="flex min-h-11 items-center">
						<Logo className="size-9" />
					</Link>
					<label className="flex min-w-0 flex-1 items-center gap-2">
						<span className="relative flex size-2.5 shrink-0" title="Live: refreshes by itself">
							<span className="absolute inline-flex size-full animate-ping rounded-full bg-accent opacity-60" />
							<span className="relative inline-flex size-2.5 rounded-full bg-accent" />
						</span>
						<span className="sr-only">Neighbourhood</span>
						<select data-area-picker value={feed?.area ?? ""} onChange={(e) => {
								wantedPost.current = null;
								void load(e.target.value);
							}} className="min-h-11 min-w-0 flex-1 truncate rounded-control border border-line bg-surface px-2 text-lg font-bold text-ink">
							{!feed && <option value="">Loading…</option>}
							{feed?.areas.map((a) => (
								<option key={a} value={a}>
									{a}
								</option>
							))}
						</select>
					</label>
					<InboxBell />
					<AccountButton onSignIn={() => setSignIn({ reason: "Sign in to post, comment and review as yourself." })} />
				</div>
			</header>

			<main className="mx-auto w-full max-w-xl space-y-3 px-3 py-4">
				<p className="text-sm text-ink-3">
					What neighbours and KwaraOne hold for this area, newest first. No private messages and no phone numbers here.
				</p>
				{notice && (
					<p role="status" className="flex items-start gap-2 rounded-control border border-line bg-accent-soft px-3 py-2 text-sm text-ink">
						<span className="flex-1">{notice}</span>
						<button type="button" aria-label="Dismiss" className="-my-2 -mr-2 min-h-11 min-w-11 text-lg" onClick={() => setNotice(null)}>
							×
						</button>
					</p>
				)}
				{error && <p className="rounded-control bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
				{!feed && !error && <p className="py-10 text-center text-sm text-ink-3">Loading the board…</p>}
				{feed && !feed.postsReady && <p className="rounded-control bg-sunken px-3 py-2 text-sm text-ink-2">Posts, likes and comments aren&apos;t switched on yet. Reports, items for sale and jobs for this area are shown below.</p>}
				{feed && feed.cards.length === 0 && <p className="py-10 text-center text-sm text-ink-3">Nothing on the {feed.area} board yet. Be the first to ask or share.</p>}
				{feed?.cards.map((card) => <Card key={card.key} card={card} ready={feed.postsReady} onChange={() => void load()} onNotice={setNotice} onSignIn={(reason) => setSignIn({ reason })} />)}
			</main>

			{feed?.postsReady && (
				<button type="button" data-post-button aria-label="Post to the board" onClick={() => (profile ? setPosting(true) : setSignIn({ reason: "Sign in to post as yourself.", then: () => setPosting(true) }))} className="fixed right-4 bottom-20 z-30 grid size-14 place-items-center rounded-full bg-accent text-3xl leading-none font-semibold text-white shadow-lg">
					+
				</button>
			)}

			<TabBar current="board" />

			{signIn && (
				<SignInSheet
					reason={signIn.reason}
					onClose={() => setSignIn(null)}
					onDone={() => {
						const next = signIn.then;
						setSignIn(null);
						setNotice("Signed in. Your posts now show your name and area.");
						next?.();
					}}
				/>
			)}

			{posting && feed && (
				// z-[1100]: above the bottom tab bar (z-[1001]), like the sign-in sheet.
				<div data-post-sheet className="fixed inset-0 z-[1100] flex items-end bg-black/40" role="dialog" aria-modal="true" aria-label="Post to the board">
					<form
						className="mx-auto max-h-dvh w-full max-w-xl space-y-3 overflow-y-auto rounded-t-2xl bg-surface px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
						onSubmit={(e) => {
							e.preventDefault();
							void submit();
						}}
					>
						<p className="text-base font-bold text-ink">Post to the {feed.area} board</p>
						<div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Kind of post">
							{(["ask", "share"] as const).map((k) => (
								<button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={`min-h-11 rounded-control border text-sm font-semibold ${kind === k ? "border-accent bg-accent-soft text-accent-strong" : "border-line text-ink-2"}`}>
									{k === "ask" ? "Ask neighbours" : "Share news"}
								</button>
							))}
						</div>
						<label className="sr-only" htmlFor="board-post">
							Your post
						</label>
						<textarea id="board-post" data-post-text value={body} onChange={(e) => setBody(e.target.value)} maxLength={500} rows={4} placeholder={kind === "ask" ? "Ask your neighbours something" : "Share something useful for the area"} className="w-full rounded-control border border-line bg-surface p-3 text-[15px]" />
						<p className="text-xs text-ink-3">Shown as {profile ? `${profile.name} · ${profile.area}` : "your display name"}. Don&apos;t add phone numbers or other contact details. Anyone can flag a post for a ward officer to review.</p>
						<div className="flex gap-2">
							<button type="button" onClick={() => setPosting(false)} className="min-h-11 flex-1 rounded-control border border-line text-sm font-semibold text-ink-2">
								Cancel
							</button>
							<button type="submit" data-post-send disabled={sending || body.trim().length < 3} className="min-h-11 flex-1 rounded-control bg-accent text-sm font-semibold text-white disabled:opacity-50">
								{sending ? "Posting…" : "Post"}
							</button>
						</div>
					</form>
				</div>
			)}
		</div>
	);
}
