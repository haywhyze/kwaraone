"use client";

import { useState } from "react";
import { sendChat, type ChatMessage } from "@/lib/chat-client";

/** The provider's chat box on a console: the agent acting for the signed-in provider. */
export function ProviderChat({ suggestions }: { suggestions: string[] }) {
	const [messages, setMessages] = useState<ChatMessage[]>([]);
	const [input, setInput] = useState("");
	const [busy, setBusy] = useState(false);

	async function send(text: string) {
		const content = text.trim();
		if (!content || busy) return;
		const history: ChatMessage[] = [...messages, { role: "user", content }];
		setMessages([...history, { role: "assistant", content: "" }]);
		setInput("");
		setBusy(true);
		const update = (fn: (m: ChatMessage) => ChatMessage) => setMessages((prev) => [...prev.slice(0, -1), fn(prev[prev.length - 1]!)]);
		try {
			await sendChat(
				history,
				{
					onText: (chunk) => update((m) => ({ ...m, content: m.content + chunk })),
					onSample: () => update((m) => ({ ...m, sample: true })),
					onError: (message) => update((m) => ({ ...m, content: m.content || message, error: !m.content })),
				},
				undefined,
				"provider",
			);
		} catch {
			update((m) => ({ ...m, content: m.content || "Couldn't reach KwaraOne.", error: true }));
		} finally {
			setBusy(false);
		}
	}

	const shown = messages.slice(-4);
	return (
		<section className="mx-4 mt-4 rounded-xl border border-green-700/20 bg-white p-3">
			{shown.length === 0 ? (
				<div className="flex flex-wrap gap-1.5">
					{suggestions.map((s) => (
						<button key={s} onClick={() => void send(s)} className="rounded-full border border-green-700/30 px-3 py-1.5 text-xs text-green-900 active:bg-green-50">
							{s}
						</button>
					))}
				</div>
			) : (
				<ol className="flex max-h-64 flex-col gap-2 overflow-y-auto text-sm" aria-live="polite">
					{shown.map((m, i) => (
						<li key={i} className={m.role === "user" ? "self-end rounded-2xl rounded-br-md bg-green-700 px-3 py-2 text-white" : `self-start whitespace-pre-wrap rounded-2xl rounded-bl-md px-3 py-2 ${m.error ? "bg-red-50 text-red-800" : "bg-neutral-100 text-neutral-900"}`}>
							{m.sample && <span className="mb-0.5 block text-[10px] font-semibold uppercase text-amber-700">sample</span>}
							{m.content || "…"}
						</li>
					))}
				</ol>
			)}
			<form
				className="mt-2 flex gap-2"
				onSubmit={(e) => {
					e.preventDefault();
					void send(input);
				}}
			>
				<input
					value={input}
					onChange={(e) => setInput(e.target.value)}
					placeholder="Ask or tell KwaraOne to do something…"
					aria-label="Message KwaraOne"
					enterKeyHint="send"
					className="h-11 min-w-0 flex-1 rounded-full border border-neutral-300 bg-neutral-50 px-4 text-[16px]"
				/>
				<button disabled={busy || !input.trim()} className="h-11 rounded-full bg-green-700 px-4 text-sm font-medium text-white disabled:opacity-40">
					Send
				</button>
			</form>
		</section>
	);
}
