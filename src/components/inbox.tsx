"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Sheet } from "@/components/chat-nav";
import { Card, SampleTag } from "@/components/ui";
import { inboxQuery, readKey } from "@/lib/inbox-identity";
import { markRead, unreadCount, type InboxItem, type InboxKind } from "@/lib/inbox-items";
import { useLive } from "@/lib/use-live";

// The bell in the header: a count of updates not yet read, and one list of them, newest first.
// The list comes from /api/inbox (the caller's own reports, bookings and board posts). Which ones
// were read is remembered on this device only.

const listeners = new Set<() => void>();
const NONE: string[] = [];
let cacheRaw: string | null = null;
let cache: string[] = NONE;

function subscribe(onChange: () => void) {
	listeners.add(onChange);
	window.addEventListener("storage", onChange);
	return () => {
		listeners.delete(onChange);
		window.removeEventListener("storage", onChange);
	};
}

function readIds(): string[] {
	try {
		const raw = localStorage.getItem(readKey());
		if (raw !== cacheRaw) {
			cacheRaw = raw;
			const data: unknown = raw ? JSON.parse(raw) : [];
			cache = Array.isArray(data) ? data.filter((x): x is string => typeof x === "string") : NONE;
		}
		return cache;
	} catch {
		return NONE;
	}
}

function saveRead(ids: string[]) {
	try {
		localStorage.setItem(readKey(), JSON.stringify(markRead(readIds(), ids)));
	} catch {
		// A full or blocked store only means the count comes back on the next visit.
	}
	for (const l of listeners) l();
}

const KIND: Record<InboxKind, { label: string; icon: string }> = {
	report: { label: "Report", icon: "M12 3 2.5 20h19zM12 10v4m0 3v.5" },
	booking: { label: "Booking", icon: "M4 6h16v14H4zM4 10h16M8 3v5m8-5v5" },
	board: { label: "Board", icon: "M4 5h16v11H9l-5 4z" },
	listing: { label: "Listing", icon: "M4 4h7l9 9-7 7-9-9zM8 8h.01" },
};

const when = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** On phones the bell and its count stand alone, to keep the top bar clear; the word shows from tablet width up. */
export function InboxBell() {
	const [items, setItems] = useState<InboxItem[]>([]);
	const [topics, setTopics] = useState<string[]>([]);
	const [failed, setFailed] = useState(false);
	const [open, setOpen] = useState(false);
	const read = useSyncExternalStore(subscribe, readIds, () => NONE);
	const readSet = useMemo(() => new Set(read), [read]);
	const latest = useRef(0);

	const load = useCallback(async () => {
		const mine = ++latest.current;
		const result = await fetch(`/api/inbox${inboxQuery()}`, { cache: "no-store" })
			.then((res) => (res.ok ? (res.json() as Promise<{ items: InboxItem[]; topics: string[] }>) : null))
			.catch(() => null);
		if (latest.current !== mine) return;
		setFailed(!result);
		if (!result) return;
		setItems(result.items);
		setTopics(result.topics);
	}, []);

	// A ping on a followed report or a booking reloads the list; every 15 seconds otherwise.
	useLive(topics, load, 15_000);
	useEffect(() => {
		window.addEventListener("focus", load);
		return () => window.removeEventListener("focus", load);
	}, [load]);

	const unread = unreadCount(items, readSet);
	const badge = unread > 9 ? "9+" : String(unread);

	return (
		<>
			<button
				type="button"
				onClick={() => {
					setOpen(true);
					void load();
				}}
				aria-label={unread ? `Updates, ${unread} unread` : "Updates"}
				className="relative inline-flex min-h-11 min-w-[44px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-control px-[4px] text-xs font-semibold text-accent-strong hover:bg-sunken active:bg-line @xl:flex-row @xl:gap-[18px] @xl:px-4 @xl:text-base"
			>
				<span className="relative">
					<svg aria-hidden viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
						<path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4" />
					</svg>
					{unread > 0 && (
						<span data-unread={unread} className="absolute -top-2 -right-3 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-danger px-1 text-[11px] leading-none font-bold text-white tabular-nums">
							{badge}
						</span>
					)}
				</span>
				<span className="hidden sm:inline">Updates</span>
			</button>

			<Sheet open={open} onClose={() => setOpen(false)} title="Updates" note="Your reports, bookings and board posts. Read marks stay on this phone.">
				{unread > 0 && (
					<button
						type="button"
						onClick={() => saveRead(items.map((i) => i.id))}
						className="mb-3 flex h-11 w-full items-center justify-center rounded-control bg-sunken text-base font-semibold text-ink hover:bg-accent-soft active:bg-accent-soft"
					>
						Mark all as read ({unread})
					</button>
				)}
				{failed && <p role="alert" className="mb-3 rounded-control bg-danger-soft px-3 py-2 text-base text-danger">Couldn’t load your updates. Check your connection.</p>}
				{items.length ? (
					<Card className="divide-y divide-line overflow-hidden">
						{items.map((item) => {
							const fresh = !readSet.has(item.id);
							return (
								<Link
									key={item.id}
									href={item.href}
									data-unread-item={fresh || undefined}
									onClick={() => {
										saveRead([item.id]);
										setOpen(false);
									}}
									className={`flex min-h-16 items-start gap-3 px-3 py-3 hover:bg-sunken active:bg-accent-soft ${fresh ? "bg-accent-soft/50" : ""}`}
								>
									<svg aria-hidden viewBox="0 0 24 24" className="mt-0.5 size-5 shrink-0 text-accent" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
										<path d={KIND[item.kind].icon} />
									</svg>
									<span className="min-w-0 flex-1">
										<span className={`block text-base break-words text-ink ${fresh ? "font-semibold" : ""}`}>
											{item.title} {item.is_sample && <SampleTag />}
										</span>
										<span className="mt-0.5 block text-sm break-words text-ink-2">{item.text}</span>
										<span className="mt-0.5 block text-xs text-ink-3">
											{KIND[item.kind].label} · <time dateTime={item.at}>{when.format(new Date(item.at))}</time>
										</span>
									</span>
									{fresh && <span aria-label="Unread" className="mt-2 size-2.5 shrink-0 rounded-full bg-danger" />}
								</Link>
							);
						})}
					</Card>
				) : (
					!failed && (
						<p className="px-1 py-6 text-center text-base text-ink-2">
							No updates yet. When an office moves a report you filed or follow, a provider answers a booking, or someone comments on your board post, it shows here.
						</p>
					)
				)}
			</Sheet>
		</>
	);
}
