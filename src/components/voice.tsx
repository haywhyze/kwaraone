"use client";

import { useEffect, useRef, useState } from "react";
import { encodeWav, MAX_VOICE_SECONDS, VOICE_RATE, type SpeechTicket } from "@/lib/yoruba";

async function voiceRequest(body: BodyInit, type: string, signal: AbortSignal) {
	const response = await fetch("/api/voice", {
		method: "POST", body, signal, headers: { "Content-Type": type },
	});
	if (response.ok) return response;
	const data = await response.json().catch(() => null) as { error?: string } | null;
	throw new Error(data?.error || "Voice unavailable. Try again or use text.");
}

type Capture = { controller: AbortController; recorder?: MediaRecorder; timer?: number };
function release(capture: Capture) {
	window.clearInterval(capture.timer);
	const recorder = capture.recorder;
	if (recorder?.state === "recording") recorder.stop();
	recorder?.stream.getTracks().forEach(track => track.stop());
}

export function useVoiceNote(onDraft: (text: string) => void) {
	const current = useRef<Capture | null>(null);
	const [stage, setStage] = useState<"permission" | "recording" | "transcribing" | null>(null);
	const [enabled, setEnabled] = useState(false);
	const [seconds, setSeconds] = useState(0);
	const [error, setError] = useState("");

	useEffect(() => {
		const probe = new AbortController();
		void fetch("/api/voice", { signal: probe.signal, cache: "no-store" })
			.then(async response => {
				const config = await response.json() as { enabled?: boolean };
				if (response.ok && !probe.signal.aborted) setEnabled(config.enabled === true);
			}).catch(() => {}); // Normal text chat works without voice configuration.

		function abort() {
			if (current.current) {
				current.current.controller.abort();
				release(current.current);
				current.current = null;
			}
		}
		function hide() {
			if (document.hidden && current.current?.recorder?.state === "recording") {
				abort();
				setStage(null);
			}
		}
		document.addEventListener("visibilitychange", hide);
		return () => {
			probe.abort();
			document.removeEventListener("visibilitychange", hide);
			abort();
		};
	}, []);

	function cancel() {
		if (current.current) {
			current.current.controller.abort();
			release(current.current);
			current.current = null;
		}
		setStage(null);
		setError("");
	}

	async function start() {
		if (current.current) return;
		if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder || !window.OfflineAudioContext) {
			setError("Recording isn't available here. Type instead or use a browser with microphone access.");
			return;
		}
		setError("");
		setStage("permission");
		const capture: Capture = { controller: new AbortController() };
		current.current = capture;
		const { signal } = capture.controller;
		try {
			const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
			if (signal.aborted || document.hidden) {
				stream.getTracks().forEach(track => track.stop());
				if (!signal.aborted) cancel();
				return;
			}
			try {
				capture.recorder = new MediaRecorder(stream);
			} catch (err) {
				stream.getTracks().forEach(track => track.stop());
				throw err;
			}
			const recorder = capture.recorder;
			const chunks: Blob[] = [];
			recorder.ondataavailable = e => chunks.push(e.data);
			recorder.onerror = () => {
				if (signal.aborted) return;
				cancel();
				setError("Recording interrupted. Try again or type.");
			};
			recorder.onstop = async () => {
				release(capture);
				if (signal.aborted) return;
				setStage("transcribing");
				try {
					const file = new Blob(chunks, { type: recorder.mimeType });
					const context = new OfflineAudioContext(1, 1, VOICE_RATE);
					const decoded = await context.decodeAudioData(await file.arrayBuffer());
					const response = await voiceRequest(encodeWav(decoded.getChannelData(0)), "audio/wav", signal);
					const { transcript } = await response.json() as { transcript: string };
					if (!signal.aborted) onDraft(transcript);
				} catch (err) {
					if (!signal.aborted) setError(err instanceof Error && err.name === "Error" ? err.message : "Couldn't hear that. Try again or type.");
				} finally {
					if (!signal.aborted) {
						current.current = null;
						setStage(null);
					}
				}
			};
			recorder.start();
			setStage("recording");
			setSeconds(0);
			const startTime = performance.now();
			capture.timer = window.setInterval(() => {
				const elapsed = Math.floor((performance.now() - startTime) / 1000);
				setSeconds(elapsed);
				if (elapsed >= MAX_VOICE_SECONDS) release(capture);
			}, 250);
		} catch {
			if (signal.aborted) return;
			cancel();
			setError("Can't open the microphone. Allow access in your browser or type instead.");
		}
	}

	return { enabled, stage, seconds, error, start, cancel, finish: () => current.current && release(current.current) };
}

type PlayerState = { id: string; status: "loading" | "playing" | "ready" | "failed"; error?: string };

// One player for the whole chat. Keep the most recent clip in memory for instant replay.
export function useSpeechPlayer() {
	const current = useRef<{ controller: AbortController; audio?: HTMLAudioElement; id: string } | null>(null);
	const [state, setState] = useState<PlayerState | null>(null);

	function dispose() {
		const player = current.current;
		current.current = null;
		player?.controller.abort();
		if (player?.audio) {
			player.audio.pause();
			URL.revokeObjectURL(player.audio.src);
		}
	}
	useEffect(() => dispose, []);

	function stop() {
		dispose();
		setState(null);
	}

	async function play(ticket: SpeechTicket) {
		const id = ticket.signature;
		if (current.current?.id !== id || !current.current.audio) {
			dispose();
			current.current = { id, controller: new AbortController() };
		}
		const player = current.current;
		setState({ id, status: "loading" });
		try {
			if (!player.audio) {
				const response = await voiceRequest(JSON.stringify(ticket), "application/json", player.controller.signal);
				const file = await response.blob();
				if (player.controller.signal.aborted) return;
				player.audio = new Audio(URL.createObjectURL(file));
				player.audio.onended = () => {
					if (current.current === player) setState({ id, status: "ready" });
				};
			}
			await player.audio.play();
			if (current.current === player) setState({ id, status: "playing" });
		} catch (err) {
			if (current.current !== player) return;
			if (err instanceof Error && err.name === "NotAllowedError") {
				setState({ id, status: "ready" }); // Mobile browsers may require a tap.
			} else {
				dispose();
				setState({ id, status: "failed", error: err instanceof Error && err.name === "Error" ? err.message : "Couldn't play audio. Try again." });
			}
		}
	}

	function control(ticket: SpeechTicket, disabled: boolean) {
		const active = state?.id === ticket.signature ? state : null;
		const playing = active?.status === "playing";
		const loading = active?.status === "loading";
		return (
			<div className="mt-2 border-t border-line pt-1">
				<button type="button" disabled={disabled} onClick={() => playing || loading ? stop() : void play(ticket)}
					className="flex min-h-11 items-center gap-2 text-sm font-semibold text-accent-strong disabled:opacity-40">
					<svg viewBox="0 0 20 20" className="size-5" fill="currentColor" aria-hidden>
						{playing || loading ? <rect x="4" y="4" width="12" height="12" rx="2" /> : <path d="M5 3v14l12-7z" />}
					</svg>
					{loading ? "Preparing audio… Cancel" : playing ? "Stop audio" : "Listen in Yorùbá"}
				</button>
				{active?.error && <p role="status" className="text-sm text-danger">{active.error}</p>}
			</div>
		);
	}

	return { control, play, stop };
}
