import type { SpeechTicket } from "./yoruba";
import type { ChatEvent } from "@/app/api/chat/route";
import { forModel } from "./chat-store.ts";
import type { PickupWalk } from "./pickup";

export type ChatMessage = {
	role: "user" | "assistant";
	content: string;
	sample?: boolean;
	yoruba?: boolean;
	voiceNote?: boolean;
	pickup?: PickupWalk;
	speech?: SpeechTicket;
	attachment?: { code: string; error: string | null };
	error?: boolean;
	/** Sent to the model but not drawn (the line that carries codes into a new chat). */
	hidden?: boolean;
};

type Handlers = {
	onText: (chunk: string, walk?: PickupWalk) => void;
	onSample: () => void;
	onSpeech?: (ticket: SpeechTicket) => void;
	onFiled?: (code: string) => Promise<void>;
	onError: (message: string) => void;
};

export async function sendChat(
	history: ChatMessage[],
	handlers: Handlers,
	signal?: AbortSignal,
	role: "resident" | "provider" = "resident",
): Promise<void> {
	const turns = forModel(history.filter((m) => !m.error && m.content.trim()));
	// Only adjacent clarification turns need the pickup. The walk geometry
	// stays in this tab, including on retry and when opening a map.
	const messages = turns.map(({ role, content, pickup }, i) => ({
		role, content,
		pickup: role === "user" && pickup && i >= turns.length - 5 ? { stop: pickup.stop, metres: pickup.metres } : undefined,
	}));

	const res = await fetch("/api/chat", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ messages, role, language: history.at(-1)?.yoruba ? "yo" : undefined }),
		signal,
	});
	if (!res.ok || !res.body) {
		const body = (await res.json().catch(() => null)) as { error?: string } | null;
		handlers.onError(body?.error ?? "Something went wrong. Please try again.");
		return;
	}

	const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
	let buffer = "";
	for (;;) {
		const { value, done } = await reader.read();
		if (done) break;
		buffer += value;
		let newline: number;
		while ((newline = buffer.indexOf("\n")) >= 0) {
			const line = buffer.slice(0, newline).trim();
			buffer = buffer.slice(newline + 1);
			if (!line) continue;
			const event = JSON.parse(line) as ChatEvent;
			if (event.type === "text") handlers.onText(event.text, event.pickup ? turns.findLast(m => m.role === "user" && m.pickup)?.pickup : undefined);
			else if (event.type === "speech") handlers.onSpeech?.(event.ticket);
			else if (event.type === "filed") await handlers.onFiled?.(event.code);
			else if (event.type === "sample") handlers.onSample();
			else if (event.type === "error") handlers.onError(event.message);
		}
	}
}
