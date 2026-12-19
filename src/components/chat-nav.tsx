"use client";

import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { ThemeToggle } from "@/components/theme-toggle";
import { Card, SectionLabel } from "@/components/ui";
import { ServiceList } from "@/components/welcome";
import { MODEL_MESSAGES, codeLabel, noThreads, subscribeThreads, threadsSnapshot, type Thread } from "@/lib/chat-store";

// Getting around inside the chat: the full list of services one tap away once a chat has started,
// the chats kept on this device, a new chat, and a nudge to start one when a chat gets long.

/** The chats kept on this device, most recent first. */
export function useThreads(): Thread[] {
	return useSyncExternalStore(subscribeThreads, threadsSnapshot, noThreads);
}

const ICONS = {
	services: <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" />,
	chats: <path d="M12 7v5l3 2M3.5 12a8.5 8.5 0 1 0 2.6-6.1M3 4v4h4" />,
	new: <path d="M12 5v14M5 12h14" />,
};

function Icon({ name }: { name: keyof typeof ICONS }) {
	return (
		<svg aria-hidden viewBox="0 0 24 24" className="hidden size-5 shrink-0 min-[420px]:inline" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
			{ICONS[name]}
		</svg>
	);
}

/** The row under the header of an open chat. */
export function ChatBar({ onServices, onChats, onNew, disabled }: { onServices: () => void; onChats: () => void; onNew: () => void; disabled: boolean }) {
	const button = "flex min-h-11 min-w-0 flex-auto items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-sunken px-2 text-sm font-semibold text-ink hover:bg-accent-soft active:bg-accent-soft disabled:opacity-50";
	return (
		<nav aria-label="Chat" className="shrink-0 border-b border-line bg-surface">
			<div className="mx-auto flex max-w-2xl gap-1.5 px-3 py-1.5">
				<button type="button" className={button} onClick={onServices}>
					<Icon name="services" /> Services
				</button>
				<button type="button" className={button} onClick={onChats}>
					<Icon name="chats" /> Past chats
				</button>
				<button type="button" className={button} onClick={onNew} disabled={disabled}>
					<Icon name="new" /> New chat
				</button>
				<ThemeToggle compact className="w-11 shrink-0" />
			</div>
		</nav>
	);
}

/** A sheet that rises from the bottom of the screen. Escape, the Close button or a tap outside closes it. */
export function Sheet({ open, onClose, title, note, children }: { open: boolean; onClose: () => void; title: string; note?: string; children: ReactNode }) {
	const ref = useRef<HTMLDialogElement>(null);
	useEffect(() => {
		const dialog = ref.current;
		if (!dialog) return;
		if (open && !dialog.open) dialog.showModal();
		if (!open && dialog.open) dialog.close();
	}, [open]);
	return (
		<dialog
			ref={ref}
			aria-label={title}
			onClose={onClose}
			onClick={(e) => {
				if (e.target === ref.current) onClose();
			}}
			className="fixed inset-x-0 top-auto bottom-0 m-0 mx-auto max-h-[88dvh] w-full max-w-2xl overflow-hidden rounded-t-bubble bg-paper p-0 text-ink shadow-float backdrop:bg-ink/40 open:flex open:flex-col"
		>
			<div className="flex shrink-0 items-center gap-3 border-b border-line bg-surface py-2 pr-2 pl-4">
				<div className="min-w-0 flex-1">
					<h2 className="text-lg font-semibold text-ink">{title}</h2>
					{note && <p className="text-sm text-ink-3">{note}</p>}
				</div>
				<button type="button" onClick={onClose} className="flex h-11 items-center rounded-control px-3 text-base font-semibold text-accent-strong hover:bg-sunken">
					Close
				</button>
			</div>
			<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">{open && children}</div>
		</dialog>
	);
}

export function ServicesSheet({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (text: string) => void }) {
	return (
		<Sheet open={open} onClose={onClose} title="All services" note="Pick one and an example goes in the message box. Edit it, then send.">
			<ServiceList disabled={false} onPick={onPick} />
			<div className="mt-3 flex items-center justify-between gap-2 border-t border-line px-2 pt-2 text-sm text-ink-3">
				Appearance
				<ThemeToggle />
			</div>
		</Sheet>
	);
}

const when = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Chats as rows: the first thing the person asked, when it was last used and how long it is. */
export function ThreadList({ threads, onOpen, disabled, limit }: { threads: Thread[]; onOpen: (t: Thread) => void; disabled: boolean; limit?: number }) {
	return (
		<Card className="divide-y divide-line overflow-hidden">
			{threads.slice(0, limit).map((t) => {
				const count = t.messages.filter((m) => !m.hidden).length;
				return (
					<button
						key={t.id}
						type="button"
						disabled={disabled}
						onClick={() => onOpen(t)}
						className="flex min-h-14 w-full flex-col justify-center px-4 py-2 text-left hover:bg-sunken active:bg-accent-soft disabled:opacity-50"
					>
						<span className="w-full truncate text-base text-ink">{t.title}</span>
						<span className="text-sm text-ink-3">
							<time dateTime={t.updatedAt}>{when.format(new Date(t.updatedAt))}</time> · {count} message{count === 1 ? "" : "s"}
						</span>
					</button>
				);
			})}
		</Card>
	);
}

export function ChatsSheet({ open, onClose, threads, onOpen, onNew, disabled }: { open: boolean; onClose: () => void; threads: Thread[]; onOpen: (t: Thread) => void; onNew: () => void; disabled: boolean }) {
	return (
		<Sheet open={open} onClose={onClose} title="Past chats" note="Kept on this phone only.">
			<button
				type="button"
				onClick={onNew}
				disabled={disabled}
				className="mb-3 flex h-12 w-full items-center justify-center gap-2 rounded-control bg-accent text-base font-semibold text-white hover:bg-accent-strong disabled:opacity-50"
			>
				<Icon name="new" /> New chat
			</button>
			{threads.length ? <ThreadList threads={threads} onOpen={onOpen} disabled={disabled} /> : <p className="px-1 py-6 text-center text-base text-ink-2">No past chats yet. Chats you have here will show in this list.</p>}
		</Sheet>
	);
}

/** On the welcome screen: the latest chats, with the rest one tap away. */
export function RecentChats({ threads, onOpen, onAll, disabled }: { threads: Thread[]; onOpen: (t: Thread) => void; onAll: () => void; disabled: boolean }) {
	if (!threads.length) return null;
	return (
		<section className="mx-auto mt-6 max-w-3xl">
			<div className="mb-3 flex items-center justify-between px-1">
				<SectionLabel>Your chats</SectionLabel>
				{threads.length > 3 && (
					<button type="button" onClick={onAll} className="-my-2 flex min-h-11 items-center text-sm font-semibold text-accent-strong underline underline-offset-2">
						All {threads.length} chats
					</button>
				)}
			</div>
			<ThreadList threads={threads} onOpen={onOpen} disabled={disabled} limit={3} />
		</section>
	);
}

/** Shown at the end of a long chat. KwaraOne only reads the recent part, so a new chat is clearer. */
export function LongChatNotice({ codes, onNew, disabled }: { codes: string[]; onNew: () => void; disabled: boolean }) {
	return (
		<aside aria-label="Long chat" className="mt-4 rounded-control bg-accent-soft px-4 py-3 text-base text-ink">
			<p>
				This chat is getting long. KwaraOne only reads the last {MODEL_MESSAGES / 2} questions and answers, so a new chat keeps replies quick and correct.
				{codes.length > 0 && ` Your ${codes.map(codeLabel).join(" and ")} will come along.`}
			</p>
			<button type="button" onClick={onNew} disabled={disabled} className="mt-3 flex h-11 items-center gap-2 rounded-control bg-accent px-4 text-base font-semibold text-white hover:bg-accent-strong disabled:opacity-50">
				<Icon name="new" /> Start a new chat
			</button>
		</aside>
	);
}
