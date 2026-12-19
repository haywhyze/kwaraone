"use client";

import { useCallback, useState } from "react";
import { prepareEvidence } from "@/lib/report-media";
import { CLIP_SECONDS, STAGE_LIMIT, validStage } from "@/lib/report-lifecycle";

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

/** The browser owns this temporary preview. It never goes in the message payload. */
export function LocalPreview({ file, small = false }: { file: File; small?: boolean }) {
	const style = small ? "size-14 shrink-0 rounded-tag object-cover" : "mb-2 max-h-52 w-full rounded-control object-cover";
	const preview = useCallback((node: HTMLImageElement | HTMLVideoElement | null) => {
		if (!node) return;
		const url = URL.createObjectURL(file);
		node.src = url;
		return () => URL.revokeObjectURL(url);
	}, [file]);
	return file.type.startsWith("video/") ? (
		<video ref={preview} muted playsInline controls={!small} className={style} aria-label="Report video" />
	) : (
		// eslint-disable-next-line @next/next/no-img-element
		<img ref={preview} className={style} alt="Report photo" />
	);
}

export function EvidencePicker({ media, disabled }: { media: ReturnType<typeof useEvidence>; disabled: boolean }) {
	const { file, preparing, error, choose, clear } = media;
	return (
		<div className="text-sm text-ink-2">
			<p>Public on this report. Avoid faces and personal details. Videos share the first {CLIP_SECONDS} seconds without sound.</p>
			<div className="mt-2 flex min-h-11 items-center gap-2" aria-live="polite">
				{preparing ? "Preparing on your device…" : file ? (
					<>
						<LocalPreview file={file} small />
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

type Action = "in_progress" | "fixed" | "attach" | "dispute";

export async function postUpdate(code: string, action: Action, media: File | null, note = "", version?: string | null, stage?: string) {
	const form = new FormData();
	form.set("action", action);
	form.set("code", code);
	if (media) form.set("media", media);
	if (note.trim()) form.set("note", note.trim());
	if (version) form.set(action === "dispute" ? "fixed_at" : "updated_at", version);
	if (stage) form.set("stage", stage);
	const url = action === "attach" || action === "dispute" ? `/api/r/${code}` : "/api/officer";
	const res = await fetch(url, { method: "POST", body: form }).catch(() => null);
	if (res?.ok) return null;
	const body = (await res?.json().catch(() => null)) as { error?: string } | null;
	return body?.error ?? "Couldn’t save that. Check your connection and try again.";
}

export function ReportUpdate({ code, action, fixedAt, updatedAt, onChange }: {
	code: string; action: "officer" | "dispute" | "attach"; fixedAt?: string | null; updatedAt?: string; onChange: () => Promise<void>;
}) {
	const [open, setOpen] = useState<Action | null>(null);
	const [stage, setStage] = useState("");
	const [suggestions, setSuggestions] = useState<string[] | null>(null);
	const [loading, setLoading] = useState(false);
	const [note, setNote] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const media = useEvidence();
	const dispute = action === "dispute";
	const button = dispute ? "Dispute this fix" : action === "attach" ? "Add a photo or video" : "Post update";
	const primary = "min-h-11 rounded-control bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50";
	const disabled = busy || media.preparing;

	async function editProgress() {
		setOpen("in_progress");
		if (loading || suggestions) return;
		setLoading(true);
		const data = await fetch(`/api/officer/suggestions?code=${code}`, { method: "POST" })
			.then((res) => res.ok ? res.json() as Promise<{ suggestions: string[] }> : null).catch(() => null);
		setSuggestions(data?.suggestions ?? []);
		setLoading(false);
	}

	function close() {
		setOpen(null);
		setStage("");
		setNote("");
		media.clear();
		setError("");
	}

	if (!open) return action === "officer" ? (
		<div className="flex flex-wrap gap-2">
			<button type="button" onClick={editProgress} className={primary}>Post update</button>
			<button type="button" onClick={() => setOpen("fixed")} className="min-h-11 rounded-control border border-line px-4 text-sm font-semibold text-accent-strong">Mark fixed</button>
		</div>
	) : (
		<div className="flex flex-wrap items-center justify-between gap-2">
			{dispute && <span className="text-sm font-semibold">Still a problem?</span>}
			<button type="button" onClick={() => setOpen(action)}
				className="inline-flex min-h-11 items-center justify-center gap-2 rounded-control border border-accent px-3 py-2 text-sm font-semibold text-accent-strong hover:bg-accent-soft">
				<svg aria-hidden viewBox="0 0 24 24" className="size-4" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" fill="none">
					<path d="M2 7h5l2-3h6l2 3h5v13H2z" /><circle cx="12" cy="13" r="3.5" />
				</svg>
				{button}
			</button>
		</div>
	);
	const invalid = open === "in_progress" && !validStage(stage);
	return (
		<form className="space-y-2" onSubmit={async (e) => {
			e.preventDefault();
			if (disabled || invalid) return;
			setError("");
			setBusy(true);
			const failure = await postUpdate(code, open, media.file, note, dispute ? fixedAt : updatedAt, stage.trim());
			if (failure) setError(failure);
			else close();
			await onChange();
			setBusy(false);
		}}>
			{open === "in_progress" ? (
				<>
					<label className="block text-sm font-semibold text-ink">
						What’s happening now?
						<input type="text" required value={stage} maxLength={STAGE_LIMIT} disabled={busy}
							onChange={(e) => setStage(e.target.value)} placeholder="Write a short public update"
							className="mt-1 block w-full rounded-control border border-line bg-surface px-3 py-2.5 text-base font-normal text-ink" />
					</label>
					{stage.trim() && invalid && <p className="text-sm text-danger">Describe the work, or cancel and choose Mark fixed to close the report.</p>}
					<div aria-live="polite" className="text-sm text-ink-2">
						{loading ? "Finding suggestions…" : suggestions?.length ? "AI suggestions · Choose only what’s true. You can edit it." : "Describe what your office is doing in your own words."}
						<div className="mt-1 flex flex-wrap gap-1.5">
							{suggestions?.map((label) => (
								<button type="button" key={label} disabled={busy} onClick={() => setStage(label)}
									className="min-h-11 max-w-full rounded-control bg-accent-soft px-3 py-2 text-left font-medium break-words text-accent-strong">{label}</button>
							))}
						</div>
					</div>
				</>
			) : <p className="font-semibold text-ink">{open === "fixed" ? "Has the problem been fixed?" : button}</p>}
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
				<button type="submit" disabled={disabled || invalid || (dispute && !note.trim()) || ((dispute || action === "attach") && !media.file)} className={primary}>
					{busy ? "Saving…" : dispute ? "Reopen report" : action === "attach" ? "Add evidence" : open === "fixed" ? "Confirm fixed" : "Save update"}
				</button>
				<button type="button" disabled={disabled} onClick={close} className="min-h-11 px-3 text-sm text-ink-2 underline">Cancel</button>
			</div>
		</form>
	);
}
