// Past chats and chat length. Chats are kept in this browser only (localStorage), the same reach
// as the resident's anonymous cookie: nothing about a conversation is stored on the server, and
// no table changes. No imports, so scripts/chat-store-test.ts can load this file with Node.

/** Messages sent to the model: the last 10 exchanges. The server keeps the same number (HISTORY_LIMIT). */
export const MODEL_MESSAGES = 20;
/** Past this many messages (15 exchanges) the chat suggests starting a new one. */
export const SUGGEST_NEW_AT = 30;
/** Chats kept on the device; the oldest drop off the list. */
export const MAX_THREADS = 20;
/** Messages kept per chat on the device. */
export const MAX_STORED_MESSAGES = 80;

const KEY = "kwaraone.chats.v1";

export type StoredMessage = {
	role: "user" | "assistant";
	content: string;
	display?: string;
	sample?: boolean;
	yoruba?: boolean;
	reportCode?: string;
	error?: boolean;
	/** Sent to the model but not drawn: the line that carries codes into a new chat. */
	hidden?: boolean;
};
export type Thread = { id: string; title: string; updatedAt: string; messages: StoredMessage[] };
type Store = Pick<Storage, "getItem" | "setItem">;

/** The part of a conversation the model reads: the last MODEL_MESSAGES, starting at a user message. */
export function forModel<T extends { role: string }>(messages: T[], limit = MODEL_MESSAGES): T[] {
	if (messages.length <= limit) return messages;
	// Cut to the last messages, starting on the person's turn so the model sees a clean start.
	const recent = messages.slice(-limit);
	while (recent.length && recent[0]!.role !== "user") recent.shift();
	return recent;
}

/** Messages the person sees and counts: everything but the hidden carry-over line. */
export function visibleCount(messages: { hidden?: boolean }[]): number {
	return messages.filter((m) => !m.hidden).length;
}

/**
 * Report (KW-) and request (RQ-) codes KwaraOne gave in this chat, latest first, at most three.
 * Only codes from a filing event or from KwaraOne's own replies count, never ones the person typed.
 */
export function codesIn(messages: Pick<StoredMessage, "role" | "content" | "reportCode">[]): string[] {
	const found: string[] = [];
	for (const m of messages) {
		if (m.reportCode) found.push(m.reportCode);
		if (m.role === "assistant") found.push(...(m.content.match(/\b(?:KW|RQ)-\d{4,6}\b/g) ?? []));
	}
	return [...new Set(found.reverse())].slice(0, 3);
}

export const codeLabel = (code: string) => `${code.startsWith("RQ-") ? "request" : "report"} ${code}`;
export const codePath = (code: string) => `/${code.startsWith("RQ-") ? "req" : "r"}/${code}`;

/** The first two messages of a new chat that carries codes over: a hidden line for the model, and a note the person sees. */
export function carryOver(codes: string[], origin: string): StoredMessage[] {
	if (!codes.length) return [];
	return [
		{ role: "user", content: `This is a new chat. From my last chat I still have: ${codes.map(codeLabel).join(", ")}.`, hidden: true },
		{
			role: "assistant",
			content: `New chat started. I kept these from your last chat:\n${codes.map((c) => `- ${codeLabel(c)}: ${origin}${codePath(c)}`).join("\n")}\n\nWhat do you need?`,
		},
	];
}

export function titleOf(messages: StoredMessage[]): string {
	const first = messages.find((m) => m.role === "user" && !m.hidden);
	const text = (first?.display ?? first?.content ?? "").replace(/\s+/g, " ").trim();
	return text.length > 60 ? `${text.slice(0, 57)}…` : text || "Chat";
}

function parse(raw: string | null): Thread[] {
	if (!raw) return [];
	try {
		const data: unknown = JSON.parse(raw);
		if (!Array.isArray(data)) return [];
		return data.filter((t): t is Thread => !!t && typeof t.id === "string" && typeof t.title === "string" && typeof t.updatedAt === "string" && Array.isArray(t.messages));
	} catch {
		return [];
	}
}

/** Chats on this device, most recent first. */
export function readThreads(store: Store): Thread[] {
	return parse(store.getItem(KEY)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Saves a chat (new or updated). A chat with nothing the person wrote is not kept. */
export function writeThread(store: Store, id: string, messages: StoredMessage[], now = new Date()): void {
	const kept = messages
		.filter((m) => m.content.trim())
		.map(({ role, content, display, sample, yoruba, reportCode, error, hidden }) => ({ role, content, display, sample, yoruba, reportCode, error, hidden }));
	if (!kept.some((m) => m.role === "user" && !m.hidden)) return;
	const others = readThreads(store).filter((t) => t.id !== id);
	const thread: Thread = { id, title: titleOf(kept), updatedAt: now.toISOString(), messages: kept.slice(-MAX_STORED_MESSAGES) };
	let all = [thread, ...others].slice(0, MAX_THREADS);
	// A full device store must never break the chat: drop the oldest chats until it fits.
	for (;;) {
		try {
			store.setItem(KEY, JSON.stringify(all));
			return;
		} catch {
			if (all.length <= 1) return;
			all = all.slice(0, -1);
		}
	}
}

// ---- Browser side: one shared view of the list for React (useSyncExternalStore) ----

const listeners = new Set<() => void>();
const EMPTY: Thread[] = [];
let cacheRaw: string | null = null;
let cache: Thread[] = EMPTY;

function local(): Storage | null {
	try {
		return typeof window === "undefined" ? null : window.localStorage;
	} catch {
		return null;
	}
}

export function subscribeThreads(onChange: () => void): () => void {
	listeners.add(onChange);
	window.addEventListener("storage", onChange);
	return () => {
		listeners.delete(onChange);
		window.removeEventListener("storage", onChange);
	};
}

export function threadsSnapshot(): Thread[] {
	const store = local();
	if (!store) return EMPTY;
	const raw = store.getItem(KEY);
	if (raw !== cacheRaw) {
		cacheRaw = raw;
		cache = raw ? readThreads(store) : EMPTY;
	}
	return cache;
}

export const noThreads = (): Thread[] => EMPTY;

export function saveThread(id: string, messages: StoredMessage[]): void {
	const store = local();
	if (!store) return;
	writeThread(store, id, messages);
	for (const l of listeners) l();
}
