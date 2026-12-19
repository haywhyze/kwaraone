// The one way a message goes in and a reply comes out. Voice will plug in here later
// (transcribe -> sendChat, reply text -> speak) without touching the screen.

import type { ChatEvent } from "@/app/api/chat/route";

export type ChatMessage = { role: "user" | "assistant"; content: string; sample?: boolean; attachment?: { code: string; error: string | null }; error?: boolean };

type Handlers = {
	onText: (chunk: string) => void;
	onSample: () => void;
	onFiled?: (code: string) => Promise<void>;
	onError: (message: string) => void;
};

export async function sendChat(
	history: ChatMessage[],
	handlers: Handlers,
	signal?: AbortSignal,
	role: "resident" | "provider" = "resident",
): Promise<void> {
	const messages = history.filter((m) => !m.error && m.content.trim()).map(({ role, content }) => ({ role, content }));

	const res = await fetch("/api/chat", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ messages, role }),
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
			if (event.type === "text") handlers.onText(event.text);
			else if (event.type === "filed") await handlers.onFiled?.(event.code);
			else if (event.type === "sample") handlers.onSample();
			else if (event.type === "error") handlers.onError(event.message);
		}
	}
}
