"use client";

import { useEffect, useRef, useState } from "react";
import { MAX_ACCURACY, nearestPickup, type PickupNetwork, type PickupWalk } from "@/lib/pickup";
import { pickupVersion } from "@/lib/pickups.generated";
import { formatDistance } from "@/lib/trip-map";

type State = { loading?: boolean; error?: string; walk?: PickupWalk };

export function usePickup() {
	const [state, setState] = useState<State>({});
	const pending = useRef<AbortController | null>(null);
	useEffect(() => () => pending.current?.abort(), []);
	function clear() {
		pending.current?.abort();
		setState({});
	}
	function locate() {
		clear();
		const controller = new AbortController();
		const { signal } = controller;
		pending.current = controller;
		function fail(reason: string) {
			if (!signal.aborted) setState({ error: reason + " Type your starting point and destination." });
		}
		if (!navigator.geolocation || !window.isSecureContext) return fail("Location is unavailable.");
		setState({ loading: true });
		navigator.geolocation.getCurrentPosition(async ({ coords }) => {
			if (signal.aborted) return;
			if (coords.accuracy > MAX_ACCURACY) return fail("Your location is too approximate.");
			try {
				// Same public file for the entire city. The request contains
				// neither the location nor a neighbourhood identifier.
				const res = await fetch(`/ilorin-pickups.json?v=${pickupVersion}`, { signal });
				if (!res.ok) throw Error();
				const data: PickupNetwork = await res.json();
				if (signal.aborted) return;
				const walk = nearestPickup(coords, data);
				if (!walk) return fail("I couldn’t find a nearby pickup on a mapped path.");
				setState({ walk });
			} catch {
				fail("I couldn’t load walking directions.");
			}
		}, err => fail(err.code === 1 ? "Location access is off." : "I couldn’t get your location."),
		{ enableHighAccuracy: true, maximumAge: 0, timeout: 12000 });
	}
	return { ...state, locate, clear };
}

export function PickupControl({ pickup, disabled }: { pickup: ReturnType<typeof usePickup>; disabled: boolean }) {
	const { walk, error, loading } = pickup;
	const icon = (
		<svg aria-hidden viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
			<circle cx="12" cy="12" r="7.5" /><circle cx="12" cy="12" r="2.5" fill="currentColor" />
			<path d="M12 2v3m0 14v3M2 12h3m14 0h3" />
		</svg>
	);
	return (
		<div className="mx-auto mb-1 max-w-2xl text-sm text-accent-strong">
			{!walk && !loading && !error ? (
				<button type="button" disabled={disabled} onClick={pickup.locate}
					className="inline-flex min-h-11 items-center gap-2 rounded-control px-3 font-semibold hover:bg-accent-soft disabled:opacity-40">
					{icon} Use my location <span className="font-normal text-ink-3">for directions</span>
				</button>
			) : (
				<div className="flex items-center gap-2 rounded-control bg-accent-soft pl-3">
					{icon}
					<div role="status" className="min-w-0 flex-1 py-2">
						{walk ? <>
							<strong className="block">{walk.stop}</strong>
							{walk.metres ? `About ${formatDistance(walk.metres)} on foot` : "You’re near this pickup"}
							<span className="mt-0.5 block text-xs text-ink-2">Only the stop and distance go to chat.</span>
						</> : error ?? "Finding the nearest pickup…"}
					</div>
					<button type="button" className="min-h-11 px-3 font-semibold underline" onClick={pickup.clear}>
						{loading ? "Cancel" : error ? "Dismiss" : "Remove"}
					</button>
				</div>
			)}
		</div>
	);
}
