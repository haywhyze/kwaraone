"use client";

import dynamic from "next/dynamic";
import { InboxBell } from "@/components/inbox";
import { TabBar } from "@/components/tab-bar";
import { AppHeader, HeaderLink } from "@/components/ui";

// Leaflet reads `window` when imported, so the map only loads in the browser.
const MapView = dynamic(() => import("./map-view"), {
	ssr: false,
	loading: () => (
		<div className="flex flex-1 items-center justify-center bg-sunken text-base text-ink-3" role="status">
			Loading map…
		</div>
	),
});

export default function MapPage() {
	return (
		<div className="flex h-dvh flex-col bg-paper">
			<AppHeader title="Map">
				<HeaderLink href="/">Chat</HeaderLink>
				<InboxBell />
			</AppHeader>
			<MapView />
			<TabBar current="map" inline />
		</div>
	);
}
