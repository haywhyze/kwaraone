"use client";

import { useState } from "react";
import { prepareEvidence } from "@/lib/report-media";
import { CLIP_SECONDS, STATUS, type Stage } from "@/lib/report-lifecycle";

export function Evidence({ url }: { url: string }) {
	return /\.(mp4|webm)$/i.test(url) ? (
		<video controls playsInline preload="metadata" src={url} aria-label="Report video" className="mt-2 max-h-64 w-full rounded-tag bg-black" />
	) : (
		<a href={url} target="_blank" rel="noopener noreferrer">
			{/* eslint-disable-next-line @next/next/no-img-element */}
			<img loading="lazy" src={url} alt="Report evidence. Open full photo" className="mt-2 max-h-56 w-full rounded-tag bg-sunken object-contain" />
		</a>
	);
}

export function useEvidence() {
	const [file, setFile] = useState<File | null>(null);
	const [preparing, setPreparing] = useState(false);
	const [error, setError] = useState("");
	function clear() {
		setError("");
		setFile(null);
	}
	async function choose(source: File) {
		clear();
		setPreparing(true);
		try {
			setFile(await prepareEvidence(source));
		} catch (err) {
			setError(err instanceof Error ? err.message : "Choose another file.");
		} finally {
			setPreparing(false);
		}
	}
	return { file, preparing, error, choose, clear };
}

export function EvidencePicker({ media, disabled }: { media: ReturnType<typeof useEvidence>; disabled: boolean }) {
	const { file, preparing, error, choose, clear } = media;
	return (
		<div className="text-sm text-ink-2">
			<p>Public on this report. Avoid faces and personal details. Videos share the first {CLIP_SECONDS} seconds without sound.</p>
			<div className="flex min-h-11 items-center gap-2" aria-live="polite">
				{preparing ? "Preparing on your device…" : file ? (
					<>
						<span>{file.type.startsWith("video/") ? "Video" : "Photo"} ready · {Math.ceil(file.size / 1000)} KB</span>
						<button type="button" className="ml-auto min-h-11 underline" disabled={disabled} onClick={clear}>Remove</button>
					</>
				) : (
					<label className="inline-flex min-h-11 cursor-pointer items-center rounded-tag font-semibold text-accent-strong underline focus-within:ring-2">
						Choose photo or video
						<input type="file" accept="image/*,video/*" className="sr-only" disabled={disabled}
							onChange={(e) => {
								const source = e.target.files?.[0];
								e.target.value = "";
								if (source) void choose(source);
							}} />
					</label>
				)}
			</div>
			{error && <p role="alert" className="text-danger">{error}</p>}
		</div>
	);
}

type Action = Stage | "attach" | "dispute";

export async function postUpdate(code: string, action: Action, media: File | null, note = "", fixedAt?: string | null) {
	const form = new FormData();
	form.set("action", action);
	form.set("code", code);
	if (media) form.set("media", media);
	if (note.trim()) form.set("note", note.trim());
	if (fixedAt) form.set("fixed_at", fixedAt);
	const url = action === "attach" || action === "dispute" ? `/api/r/${code}` : "/api/officer";
	const res = await fetch(url, { method: "POST", body: form }).catch(() => null);
	if (res?.ok) return null;
	const body = (await res?.json().catch(() => null)) as { error?: string } | null;
	return body?.error ?? "Couldn’t save that. Check your connection and try again.";
}

export function ReportUpdate({ code, action, fixedAt, onChange }: {
	code: string; action: Action; fixedAt?: string | null; onChange: () => Promise<void>;
}) {
	const [open, setOpen] = useState(false);
	const [note, setNote] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const media = useEvidence();
	const dispute = action === "dispute";
	const button = dispute ? "Dispute this fix" : action === "attach" ? "Add a photo or video" : `Mark as ${STATUS[action].toLowerCase()}`;
	const primary = "min-h-11 rounded-control bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50";
	const disabled = busy || media.preparing;

	function close() {
		setOpen(false);
		setNote("");
		media.clear();
		setError("");
	}

	if (!open) return <button type="button" onClick={() => setOpen(true)} className={primary}>{button}</button>;
	return (
		<form className="space-y-2" onSubmit={async (e) => {
			e.preventDefault();
			if (disabled) return;
			setError("");
			setBusy(true);
			const failure = await postUpdate(code, action, media.file, note, fixedAt);
			if (failure) setError(failure);
			else close();
			await onChange();
			setBusy(false);
		}}>
			<p className="font-semibold text-ink">{button}</p>
			{action !== "attach" && (
				<label className="block text-sm text-ink-2">
					{dispute ? "What is still wrong? Add a note and evidence to reopen this report." : "Public note (optional)"}
					<textarea value={note} required={dispute} rows={2} maxLength={500} disabled={busy} onChange={(e) => setNote(e.target.value)}
						className="mt-1 block w-full rounded-control border border-line bg-surface px-3 py-2 text-base text-ink" />
				</label>
			)}
			<EvidencePicker media={media} disabled={busy} />
			{error && <p role="alert" className="text-sm text-danger">{error}</p>}
			<div className="flex gap-2">
				<button type="submit" disabled={disabled || (dispute && !note.trim()) || ((dispute || action === "attach") && !media.file)} className={primary}>
					{busy ? "Saving…" : dispute ? "Reopen report" : action === "attach" ? "Add evidence" : action === "fixed" ? "Confirm fixed" : "Save update"}
				</button>
				<button type="button" disabled={disabled} onClick={close} className="min-h-11 px-3 text-sm text-ink-2 underline">Cancel</button>
			</div>
		</form>
	);
}
