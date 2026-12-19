"use client";

import dynamic from "next/dynamic";
import { useRef, useState, type ReactNode } from "react";
import type { PickupWalk } from "@/lib/pickup";

const TripMap = dynamic(() => import("@/app/map/trip-map").then(m => m.TripMap), { ssr: false });

// Keep the local walk in memory. Opening a new tab would require passing
// the route through the URL or browser storage.
export function PickupMap({ walk, token, className, children }: {
	walk: PickupWalk; token: string; className: string; children: ReactNode;
}) {
	const dialog = useRef<HTMLDialogElement>(null);
	const [open, setOpen] = useState(false);
	return (
		<>
			<button type="button" className={className} aria-haspopup="dialog" onClick={() => {
				dialog.current?.showModal();
				setOpen(true);
			}}>{children}</button>
			<dialog ref={dialog} aria-label="Your route" onClose={() => setOpen(false)}
				className="fixed inset-0 m-auto h-dvh max-h-none w-full max-w-none bg-paper text-ink open:flex open:flex-col">
				<header className="flex items-center gap-4 border-b border-line bg-surface px-4 py-2">
					<button type="button" className="min-h-11 rounded-control bg-accent-soft px-3 text-sm font-semibold text-accent-strong"
						onClick={() => dialog.current?.close()}>← Chat</button>
					<strong>Your route</strong>
				</header>
				{open && <TripMap token={token} pickup={walk} />}
			</dialog>
		</>
	);
}
