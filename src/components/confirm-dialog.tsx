"use client";

import { useEffect, useId, useRef } from "react";

/**
 * The app's own "are you sure?" box. Use it in place of the browser's confirm(), alert() and
 * prompt(), which show the site address and ignore the theme.
 *
 * Opens as a modal: the page behind cannot be reached, Tab stays inside, Escape, Cancel or a tap
 * outside closes it, and focus goes back to the button that opened it. Focus starts on Cancel, so
 * Enter never confirms by accident. Leave out `cancel` for a notice with a single button.
 */
export function ConfirmDialog({
	open,
	title,
	body,
	confirm,
	cancel = "Cancel",
	tone = "accent",
	onConfirm,
	onClose,
}: {
	open: boolean;
	title: string;
	body?: string;
	confirm: string;
	cancel?: string | null;
	tone?: "accent" | "danger";
	onConfirm: () => void;
	onClose: () => void;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	const opener = useRef<HTMLElement | null>(null);
	const titleId = useId();
	const bodyId = useId();

	useEffect(() => {
		const dialog = ref.current;
		if (!dialog) return;
		if (open && !dialog.open) {
			opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
			dialog.showModal();
			dialog.querySelector<HTMLElement>("[data-dialog-first]")?.focus();
		}
		if (!open && dialog.open) dialog.close();
	}, [open]);

	const closed = () => {
		const back = opener.current;
		opener.current = null;
		onClose();
		// The opener may be gone (a flagged post is hidden); only then does focus fall to the page.
		if (back?.isConnected) back.focus();
	};

	return (
		<dialog
			ref={ref}
			role="alertdialog"
			aria-labelledby={titleId}
			aria-describedby={body ? bodyId : undefined}
			data-confirm-dialog
			onClose={closed}
			onClick={(e) => {
				if (e.target === ref.current) ref.current?.close();
			}}
			onKeyDown={(e) => {
				if (e.key !== "Tab") return;
				const stops = [...(ref.current?.querySelectorAll<HTMLElement>("button:not([disabled])") ?? [])];
				const first = stops[0];
				const last = stops.at(-1);
				if (!first || !last) return;
				if (e.shiftKey && document.activeElement === first) {
					e.preventDefault();
					last.focus();
				} else if (!e.shiftKey && document.activeElement === last) {
					e.preventDefault();
					first.focus();
				}
			}}
			className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-sm rounded-bubble bg-surface p-0 text-ink shadow-float backdrop:bg-ink/40"
		>
			{open && (
				<div className="p-5">
					<h2 id={titleId} className="text-lg font-semibold text-balance text-ink">
						{title}
					</h2>
					{body && (
						<p id={bodyId} className="mt-2 text-base text-pretty text-ink-2">
							{body}
						</p>
					)}
					<div className="mt-5 flex flex-wrap justify-end gap-2">
						{cancel && (
							<button type="button" data-dialog-first data-dialog-cancel onClick={() => ref.current?.close()} className="min-h-11 flex-1 rounded-control border border-line px-4 text-base font-semibold text-ink hover:bg-sunken active:bg-sunken sm:flex-none">
								{cancel}
							</button>
						)}
						<button
							type="button"
							data-dialog-first={cancel ? undefined : true}
							data-dialog-confirm
							onClick={() => {
								ref.current?.close();
								onConfirm();
							}}
							className={`min-h-11 flex-1 rounded-control px-4 text-base font-semibold text-white sm:flex-none ${tone === "danger" ? "bg-danger" : "bg-accent"}`}
						>
							{confirm}
						</button>
					</div>
				</div>
			)}
		</dialog>
	);
}
