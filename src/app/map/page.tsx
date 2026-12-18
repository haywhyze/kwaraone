"use client";

import dynamic from "next/dynamic";
import Link from "next/link";

// Leaflet reads `window` when imported, so the map only loads in the browser.
const MapView = dynamic(() => import("./map-view"), {
	ssr: false,
	loading: () => <div className="flex flex-1 items-center justify-center text-sm text-neutral-500">Loading map…</div>,
});

export default function MapPage() {
	return (
		<div className="flex h-dvh flex-col bg-neutral-50">
			<header className="z-[1001] flex items-center gap-2 border-b border-neutral-200 bg-white px-4 py-3">
				<Link href="/" className="flex items-center gap-2" aria-label="Back to chat">
					<div aria-hidden className="flex h-8 w-8 items-center justify-center rounded-lg bg-green-700 text-sm font-bold text-white">
						K
					</div>
					<span className="text-lg font-bold tracking-tight text-green-800">KwaraOne</span>
				</Link>
				<span className="text-sm text-neutral-400">/</span>
				<h1 className="text-[15px] font-semibold text-neutral-900">Map</h1>
				<Link href="/" className="ml-auto rounded-full border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700 active:bg-neutral-100">
					Chat
				</Link>
			</header>
			<MapView />
		</div>
	);
}
