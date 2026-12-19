"use client";

import "leaflet/dist/leaflet.css";
import { walkMinutes, type PickupWalk } from "@/lib/pickup";
import { Fragment, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { CircleMarker, MapContainer, Polyline, Popup, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import { placeStopLabels, STOP_RADIUS } from "@/lib/trip-markers";
import { formatDistance, mapLegs, tripToken, type MapLeg, type NetworkData } from "@/lib/trip-map";
import type { JunctionMap } from "@/lib/junction-graph";
import { junctionLabel } from "@/lib/junction-names";
import { range } from "@/lib/fare-model";
import { SampleTag } from "@/components/ui";

const colours = { keke: "#08714e", cab: "#2156b0", okada: "#b64914", walk: "#343c4a", ride: "#79398c" };
const names = { keke: "Keke", cab: "Cab", okada: "Okada", walk: "Walk", ride: "Ride (vehicle unspecified)" };

export function TripMap({ token, pickup }: { token: string; pickup?: PickupWalk }) {
	const [trip, setTrip] = useState<{ legs: MapLeg[]; date: string } | null>();
	const walkOnly = token === "walk" && !!pickup;
	const valid = tripToken.test(token) || walkOnly;
	useEffect(() => {
		if (!valid || walkOnly) return;
		const controller = new AbortController();
		async function load() {
			try {
				const file = token.includes("-j") ? "ilorin-routing" : "ilorin-trips";
				const result = await fetch(`/${file}.json?v=${token.slice(0, 12)}`, { signal: controller.signal });
				if (!result.ok) throw Error();
				const network: NetworkData | JunctionMap = await result.json();
				const legs = mapLegs(token, network);
				if (!controller.signal.aborted) setTrip(legs ? { legs, date: network.timestamp.slice(0, 10) } : null);
			} catch {
				if (!controller.signal.aborted) setTrip(null);
			}
		}
		void load();
		return () => controller.abort();
	}, [token, valid, walkOnly]);
	const walk: MapLeg | null = pickup?.metres ? {
		from: "Current location", to: pickup.stop, mode: "walk", points: pickup.points, metres: pickup.metres,
		minutes: walkMinutes(pickup.metres), kinds: [], line: [],
	} : null;
	if (walkOnly && walk) return <Itinerary legs={[walk]} date={pickup.date} local />;
	if (!valid || trip === null || (trip && pickup && trip.legs[0]?.from !== pickup.stop)) return (
		<div className="m-auto max-w-sm space-y-3 p-5 text-center" role="alert">
			<p>This route map is unavailable. Check your connection or ask for a new trip in chat.</p>
			<Link href="/map" className="font-semibold text-accent-strong underline">Show all map pins</Link>
		</div>
	);
	if (!trip) return <div role="status" className="m-auto text-ink-2">Loading your route…</div>;
	return <Itinerary date={trip.date} legs={walk ? [walk, ...trip.legs] : trip.legs} local={!!pickup} />;
}

function Frame({ legs, focus }: { legs: MapLeg[]; focus: number | null }) {
	const map = useMapEvents({ resize: () => fit() });
	const fit = useCallback(() => {
		map.fitBounds(focus === null ? legs.flatMap(l => l.points) : legs[focus]!.points, { padding: [42, 48], maxZoom: 17, animate: false });
	}, [map, legs, focus]);
	useEffect(() => { fit(); }, [fit]);
	return null;
}

type Stop = { at: [number, number]; name: string; colour: string; action: string };

function StopMarkers({ stops, local }: { stops: Stop[]; local: boolean }) {
	const map = useMap();
	// Recheck the controls after fitting, dragging, zooming or rotating the map.
	const subscribe = useCallback((update: () => void) => {
		map.on("moveend resize", update);
		return () => { map.off("moveend resize", update); };
	}, [map]);
	useSyncExternalStore(subscribe, () => [map.getZoom(), map.getPixelBounds().min, map.getSize()].join(":"));
	const anchors = stops.map(stop => map.latLngToContainerPoint(stop.at));
	const labels = placeStopLabels(anchors, map.getSize().x, !local);
	return labels.map((label, i) => {
		const stop = stops[i]!;
		const moved = label !== anchors[i];
		const center = moved ? map.containerPointToLatLng([label.x, label.y]) : stop.at;
		return (
			<Fragment key={i}>
				{moved && <>
					<Polyline positions={[stop.at, center]} interactive={false} pathOptions={{ color: stop.colour, weight: 2, opacity: 1 }} />
					<CircleMarker center={stop.at} radius={3} interactive={false} pathOptions={{ color: "#fff", weight: 1, fillOpacity: 1, fillColor: stop.colour }} />
				</>}
				<CircleMarker center={center} radius={STOP_RADIUS} pathOptions={{ color: "#fff", weight: 3, fillOpacity: 1, fillColor: stop.colour }}>
					<Tooltip permanent direction="center" className="!m-0 !border-0 !bg-transparent !p-0 !text-sm !font-bold !text-on-dark !shadow-none before:!hidden">
						{i + 1}
					</Tooltip>
					<Popup><div className="pr-5"><strong>{stop.name}</strong><br />{stop.action}</div></Popup>
				</CircleMarker>
			</Fragment>
		);
	});
}

function modeLabel(leg: MapLeg, previous?: MapLeg) {
	const mode = previous?.mode === leg.mode && leg.fare?.basis === "shared seat" ? "Change " + leg.mode + "s"
		: leg.fare?.basis.includes("charter") ? "Chartered " + leg.mode : names[leg.mode];
	return leg.via ? mode + " via " + leg.via : mode;
}

function Itinerary({ legs, date, local }: { legs: MapLeg[]; date: string; local?: boolean }) {
	const Container = local ? "div" : "main";
	const [focus, setFocus] = useState<number | null>(null);
	const [reset, setReset] = useState(0);
	const first = legs[0]!;
	const last = legs.at(-1)!;
	const duration = legs.reduce((total, leg) => total + leg.minutes, 0);
	const distance = legs.reduce((total, leg) => total + leg.metres, 0);
	const showTotal = legs.some(l => l.fare) && legs.every(l => l.fare || l.mode === "walk");
	const total = (key: "min" | "max") => legs.reduce((sum, leg) => sum + (leg.fare?.[key] ?? 0), 0);
	const stops = [
		...legs.map((leg, i) => ({
			at: leg.points[0]!, name: junctionLabel(leg.from), colour: colours[leg.mode],
			action: leg.mode === "walk" ? "Start walking" : (i && legs[i - 1]!.mode !== "walk" ? "Change to " : "Board · ") + modeLabel(leg),
		})),
		{ at: last.points.at(-1)!, name: junctionLabel(last.to), colour: "#232d28", action: "Arrive" },
	];
	return (
		<Container className="flex min-h-0 flex-1 flex-col">
			<div className="relative min-h-0 flex-1">
				<MapContainer center={first.points[0]} zoom={13} className="h-full w-full">
					<TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19} />
					<Frame key={reset} legs={legs} focus={focus} />
					{legs.map((leg, i) => <Polyline key={i} positions={leg.points} interactive={false} pathOptions={{ color: "#fff", weight: 9, opacity: 0.88 }} />)}
					{legs.map((leg, i) => (
						<Polyline key={i} positions={leg.points} pathOptions={{ color: colours[leg.mode], weight: 5, dashArray: leg.mode === "walk" ? "5 9" : undefined, opacity: focus === null || focus === i ? 1 : 0.35 }}>
							<Tooltip>{modeLabel(leg)} · {formatDistance(leg.metres)}</Tooltip>
						</Polyline>
					))}
					<StopMarkers stops={stops} local={!!local} />
				</MapContainer>
				{!local && <Link href="/map" className="absolute top-3 right-3 z-[1000] rounded-control bg-surface px-3 py-3 text-sm font-semibold shadow-float">All pins</Link>}
			</div>
			<section aria-label="Trip directions" className="max-h-[48dvh] overflow-y-auto border-t border-line bg-surface px-4 pb-4">
				<div className="mx-auto max-w-xl">
					<div className="flex items-center justify-between gap-3 py-3">
						<div>
							<h2 className="font-semibold">{stops[0]!.name} → {stops.at(-1)!.name}</h2>
							{showTotal && <p className="mt-1 font-semibold text-accent-strong tabular-nums">{range(total("min"), total("max"))}</p>}
							<p className="mt-1 text-sm text-ink-2">{formatDistance(distance)} · about {duration} min <SampleTag className="ml-1" /></p>
						</div>
						<button type="button" onClick={() => { setFocus(null); setReset(n => n + 1); }} aria-pressed={focus === null} className="min-h-11 shrink-0 rounded-control bg-sunken px-3 text-sm font-semibold aria-pressed:bg-ink aria-pressed:text-white">Full trip</button>
					</div>
					<ol className="divide-y divide-line border-y border-line">
						{legs.map((leg, i) => (
							<li key={i}>
								<button type="button" onClick={() => setFocus(i === focus ? null : i)} aria-pressed={focus === i} className="flex w-full items-center gap-3 px-1 py-2 text-left aria-pressed:bg-accent-soft">
									<span style={{ backgroundColor: colours[leg.mode] }} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold text-on-dark">{i + 1}</span>
									<span className="flex-1 text-sm">
										<span className="block font-semibold">{stops[i]!.name}</span>
										<span style={{ color: colours[leg.mode] }} className="font-medium">{modeLabel(leg, legs[i - 1])}</span> · {formatDistance(leg.metres)} · {leg.minutes} min
										{leg.fare && <span className="block tabular-nums text-ink-2">{range(leg.fare.min, leg.fare.max)}</span>}
									</span>
									<span className="text-xs font-semibold text-accent-strong">{focus === i ? "Zoom out" : "Zoom in"}</span>
								</button>
							</li>
						))}
						<li className="flex items-center gap-3 px-1 py-2 text-sm font-semibold">
							<span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink font-bold text-white">{stops.length}</span>
							Arrive at {junctionLabel(last.to, false, true)}
						</li>
					</ol>
					<p className="mt-2 text-xs leading-relaxed text-ink-3">
						{legs.some(l => l.mode !== "walk") && "Confirm the fare with the driver."}
						{legs.some(l => l.mode === "okada" || l.mode === "keke") && " Keke and okada only from 6 am to 9 pm (Kwara State, 15 Oct 2026)."}
						{" "}© <a className="underline" href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, {date}.
					</p>
				</div>
			</section>
		</Container>
	);
}
