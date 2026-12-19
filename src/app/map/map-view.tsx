"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { TripMap } from "./trip-map";
import Link from "next/link";
import { CircleMarker, MapContainer, Polyline, Popup, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import { JOBS, getJob } from "@/lib/jobs";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { SampleTag } from "@/components/ui";
import { junctionLabel } from "@/lib/junction-names";

const ILORIN: [number, number] = [8.488, 4.568];

// One colour per job, by its place in the registry, so a job keeps its colour as pins come and go.
// Ten hues at a similar, slightly muted strength, so the map reads as one set rather than a riot.
const PALETTE = ["#b8433b", "#3a6fb4", "#b47d22", "#2f7d4f", "#7a55a6", "#2a8591", "#b1517d", "#6c862b", "#4c55a4", "#bf642c"];
const SAMPLE_EDGE = "#8a5a12";
const INK = "#08282A";
const JADE = "#08694C";
function jobColour(job: string): string {
	if (job === "report") return JADE;
	const i = JOBS.findIndex((j) => j.id === job);
	return PALETTE[(i < 0 ? 0 : i) % PALETTE.length]!;
}

type Pin = {
	id: string;
	job: string;
	title: string;
	area: string | null;
	lat: number;
	lng: number;
	observed_on: string | null;
	created_at: string;
	is_sample: boolean;
	/** Reports only: the report code and how many residents reported it. */
	code?: string;
	count?: number;
};

type Row = Omit<Pin, "lat" | "lng"> & { lat: number | null; lng: number | null };

const COLUMNS = "id, job, title, area, lat, lng, observed_on, created_at, is_sample";

// Reports come from their own table (public fields only) and show as one pin each, with a count.
const REPORT_COLUMNS = "id, code, summary, area, lat, lng, report_count, created_at, is_sample";
type ReportRow = { id: string; code: string; summary: string; area: string | null; lat: number | null; lng: number | null; report_count: number; created_at: string; is_sample: boolean };
function reportRow(r: ReportRow): Row {
	return { id: r.id, job: "report", title: r.summary, area: r.area, lat: r.lat, lng: r.lng, observed_on: null, created_at: r.created_at, is_sample: r.is_sample, code: r.code, count: r.report_count };
}

function hasCoords(row: Row): row is Pin {
	return typeof row.lat === "number" && typeof row.lng === "number";
}

/**
 * Pins that sit on the same point (two harvest posts at Share, a motor park's destinations) are
 * fanned out in a small ring around it, a fixed number of screen pixels wide at any zoom, so each
 * one can be tapped. Returns where to draw each pin, and the true point it belongs to.
 */
function spread(pins: Pin[], zoom: number): { pin: Pin; at: [number, number]; from?: [number, number] }[] {
	const groups = new Map<string, Pin[]>();
	for (const p of pins) {
		const key = `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
		groups.set(key, [...(groups.get(key) ?? []), p]);
	}
	const degPerPx = 360 / (256 * 2 ** zoom);
	return [...groups.values()].flatMap((group) => {
		if (group.length === 1) return [{ pin: group[0]!, at: [group[0]!.lat, group[0]!.lng] as [number, number] }];
		const radiusPx = 18 + Math.max(0, group.length - 6) * 3;
		const { lat, lng } = group[0]!;
		const from: [number, number] = [lat, lng];
		return group.map((pin, i) => {
			const angle = (2 * Math.PI * i) / group.length - Math.PI / 2;
			const at: [number, number] = [
				lat - radiusPx * Math.sin(angle) * degPerPx * Math.cos((lat * Math.PI) / 180),
				lng + radiusPx * Math.cos(angle) * degPerPx,
			];
			return { pin, at, from };
		});
	});
}

function formatDate(pin: Pin): string {
	const date = new Date(pin.observed_on ?? pin.created_at);
	return date.toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" });
}

export default function MapView() {
	const params = useSearchParams();
	const token = params.get("trip");
	const code = params.get("report")?.toUpperCase() ?? "";
	const report = /^KW-\d{4,6}$/.test(code) ? code : null;
	return token !== null ? <TripMap key={token} token={token} /> : <PinsMap key={report} report={report} />;
}

function PinsMap({ report }: { report: string | null }) {
	const [pins, setPins] = useState<Pin[]>([]);
	const [filter, setFilter] = useState<string | null>(report);
	const [reportsReady, setReportsReady] = useState(false);
	const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
	const [live, setLive] = useState(false);
	const [zoom, setZoom] = useState(13);

	useEffect(() => {
		const supabase = createSupabaseBrowserClient();
		let cancelled = false;

		supabase
			.from("listings")
			.select(COLUMNS)
			.not("lat", "is", null)
			.not("lng", "is", null)
			.order("created_at", { ascending: false })
			.limit(1000)
			.then(({ data, error }) => {
				if (cancelled) return;
				if (error) {
					setStatus("error");
					return;
				}
				// Keep any pin that arrived over Realtime while the first load was in flight.
				setPins((prev) => {
					const loaded = (data as Row[]).filter(hasCoords);
					const ids = new Set(loaded.map((p) => p.id));
					return [...prev.filter((p) => !ids.has(p.id)), ...loaded];
				});
				setStatus("ready");
			});

		supabase
			.from("reports")
			.select(REPORT_COLUMNS)
			.not("lat", "is", null)
			.order("created_at", { ascending: false })
			.limit(1000)
			.then(({ data, error }) => {
				if (cancelled) return;
				setReportsReady(true);
				if (error) return;
				setPins((prev) => {
					const loaded = (data as ReportRow[]).map(reportRow).filter(hasCoords);
					const ids = new Set(loaded.map((p) => p.id));
					return [...prev.filter((p) => !ids.has(p.id)), ...loaded];
				});
			});

		const channel = supabase
			.channel("map-listings")
			.on("postgres_changes", { event: "*", schema: "public", table: "listings" }, (change) => {
				if (change.eventType === "DELETE") {
					const id = (change.old as { id?: string }).id;
					setPins((prev) => prev.filter((p) => p.id !== id));
					return;
				}
				const row = change.new as Row;
				setPins((prev) => {
					const rest = prev.filter((p) => p.id !== row.id);
					return hasCoords(row) ? [row, ...rest] : rest;
				});
			})
			.on("postgres_changes", { event: "*", schema: "public", table: "reports" }, (change) => {
				if (change.eventType === "DELETE") {
					const id = (change.old as { id?: string }).id;
					setPins((prev) => prev.filter((p) => p.id !== id));
					return;
				}
				const row = reportRow(change.new as ReportRow);
				setPins((prev) => {
					const rest = prev.filter((p) => p.id !== row.id);
					return hasCoords(row) ? [row, ...rest] : rest;
				});
			})
			.subscribe((state) => setLive(state === "SUBSCRIBED"));

		return () => {
			cancelled = true;
			void supabase.removeChannel(channel);
		};
	}, []);

	// Chips for the jobs that have pins, in registry order.
	const jobs = useMemo(() => {
		const present = new Set(pins.map((p) => p.job));
		return JOBS.filter((j) => present.has(j.id)).map((j) => j.id).concat([...present].filter((id) => !getJob(id)));
	}, [pins]);

	const junctions = filter === "junctions";
	const focused = !!report && filter === report;
	const activeFilter = focused || junctions || (filter && jobs.includes(filter)) ? filter : null;
	const shown = focused ? pins.filter((pin) => pin.code === report)
		: activeFilter ? pins.filter((p) => p.job === activeFilter) : pins;
	const selected = focused ? shown[0] : null;
	const placed = useMemo(() => spread(shown, zoom), [shown, zoom]);

	return (
		<div className="relative flex min-h-0 flex-1 flex-col">
			<div className="z-[1000] flex gap-2 overflow-x-auto border-b border-line bg-surface px-4 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="toolbar" aria-label="Filter by job">
				{report && <Chip label={report} active={focused} onClick={() => setFilter(focused ? null : report)} />}
				<Chip label="All" count={pins.length} active={!activeFilter} onClick={() => setFilter(null)} />
				<Chip label="Junctions" active={junctions} colour="#2156b0" onClick={() => setFilter(junctions ? null : "junctions")} />
				{jobs.map((id) => (
					<Chip
						key={id}
						label={getJob(id)?.title ?? id}
						colour={jobColour(id)}
						count={pins.filter((p) => p.job === id).length}
						active={activeFilter === id}
						onClick={() => setFilter(activeFilter === id ? null : id)}
					/>
				))}
			</div>

			<div className="relative min-h-0 flex-1">
				<MapContainer center={ILORIN} zoom={13} className="h-full w-full" attributionControl>
					<TileLayer
						attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
						url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
						maxZoom={19}
					/>
					{junctions ? <Junctions zoom={zoom} /> : <FitToFilter filter={activeFilter} pins={shown} />}
					<ZoomWatch onZoom={setZoom} />
					{placed.map(({ pin, at, from }) =>
						from ? <Polyline key={`line-${pin.id}`} positions={[from, at]} pathOptions={{ color: INK, weight: 1, opacity: 0.4 }} interactive={false} /> : null,
					)}
					{placed.map(({ pin, at }) => (
						<CircleMarker
							key={pin.id}
							center={at}
							radius={focused ? 20 : pin.count && pin.count > 1 ? Math.min(9 + pin.count * 2, 20) : 9}
							pathOptions={
								pin.is_sample
									? { color: SAMPLE_EDGE, weight: 2, dashArray: "3 3", fillColor: jobColour(pin.job), fillOpacity: focused ? 1 : 0.55 }
									: { color: "#fff", weight: 2, fillColor: jobColour(pin.job), fillOpacity: 0.9 }
							}
						>
							{pin.count && (focused || pin.count > 1) ? (
								<Tooltip permanent direction="center" className="!m-0 !border-0 !bg-transparent !p-0 !text-xs !font-bold !text-on-dark !shadow-none before:!hidden">
									{pin.count}
								</Tooltip>
							) : null}
							<Popup>
								<div className="min-w-44 space-y-0.5 pr-4 text-sm leading-snug [&_p]:!m-0">
									{pin.is_sample && <SampleTag className="mb-1" />}
									<p className="text-base leading-snug font-semibold text-ink">{pin.title}</p>
									<p className="text-ink-2">{pin.area ?? "Area not given"}</p>
									<p className="text-ink-3">{formatDate(pin)}</p>
									{pin.code && (
										<p className="text-ink-2">
											{pin.count} {pin.count === 1 ? "report" : "reports"} ·{" "}
											<Link href={`/r/${pin.code}`} className="font-semibold !text-accent-strong underline underline-offset-2">
												{pin.code}
											</Link>
										</p>
									)}
									<p className="!mt-1.5 flex items-center gap-1.5 text-ink-3">
										<span aria-hidden className="inline-block h-2 w-2 rounded-full" style={{ background: jobColour(pin.job) }} />
										{getJob(pin.job)?.title ?? pin.job}
									</p>
								</div>
							</Popup>
						</CircleMarker>
					))}
				</MapContainer>

				{selected && (
					<Link href={`/r/${selected.code}`} className="message-in absolute inset-x-4 bottom-8 z-[1000] mx-auto block max-w-md rounded-control bg-surface p-4 shadow-float hover:bg-sunken">
						<span className="flex items-center gap-2 font-bold text-accent-strong">
							{selected.code}{selected.is_sample && <SampleTag />}
							<span className="ml-auto text-sm">View report →</span>
						</span>
						<span className="mt-1 line-clamp-2 text-base font-semibold break-words">{selected.title}</span>
						<span className="text-sm text-ink-3">{selected.area ?? "Area not given"} · {formatDate(selected)}</span>
					</Link>
				)}
				{focused && reportsReady && !selected && (
					<p role="status" className="absolute inset-x-4 bottom-8 z-[1000] mx-auto max-w-sm rounded-control bg-surface p-4 text-sm shadow-float">
						This pin isn’t available here. <Link href={`/r/${report}`} className="font-semibold text-accent-strong underline">Return to report</Link>
					</p>
				)}
				{!junctions && <div className="pointer-events-none absolute top-3 right-3 left-14 z-[1000] flex flex-col items-end gap-2">
					<span className="flex items-center gap-1.5 rounded-control bg-surface px-2.5 py-1.5 text-sm font-medium text-ink-2 shadow-float">
						<span aria-hidden className={`h-2 w-2 rounded-full ${live ? "bg-accent" : "bg-ink-3"}`} />
						{live ? "Live" : "Connecting…"}
					</span>
					{shown.some((p) => p.is_sample) && (
						<span className="flex items-center gap-1.5 rounded-control bg-surface px-2.5 py-1.5 text-sm font-medium text-sample-ink shadow-float">
							<span aria-hidden className="h-3 w-3 rounded-full border-2 border-dashed border-sample-ink" />
							Dashed = sample data
						</span>
					)}
					{!focused && status === "ready" && pins.length === 0 && (
						<span className="rounded-control bg-surface px-3 py-2.5 text-base text-ink-2 shadow-float">No pins yet. New ones appear here as they come in.</span>
					)}
					{status === "error" && (
						<span className="rounded-control bg-danger-soft px-3 py-2.5 text-base text-danger shadow-float" role="alert">Couldn&apos;t load pins. Check your connection and reload.</span>
					)}
				</div>}
			</div>
		</div>
	);
}

function Chip({ label, count, active, colour, onClick }: { label: string; count?: number; active: boolean; colour?: string; onClick: () => void }) {
	return (
		<button
			type="button"
			aria-pressed={active}
			onClick={onClick}
			className={`flex h-11 shrink-0 items-center gap-2 rounded-control px-3 text-sm font-medium whitespace-nowrap ${
				active ? "bg-ink text-white" : "bg-sunken text-ink active:bg-line"
			}`}
		>
			{colour && <span aria-hidden className="h-2.5 w-2.5 rounded-full ring-1 ring-white" style={{ background: colour }} />}
			{label}
			{count != null && <span className={`font-normal tabular-nums ${active ? "text-white/75" : "text-ink-3"}`}>{count}</span>}
		</button>
	);
}

/**
 * When a job chip is picked, fit the map to that job's pins once, so pins outside Ilorin (harvests
 * in Share or Lafiagi) come into view. New pins arriving later don't move the map.
 */
function FitToFilter({ filter, pins }: { filter: string | null; pins: Pin[] }) {
	const map = useMap();
	const fitted = useRef<string | null>(null);
	useEffect(() => {
		if (!filter) {
			fitted.current = null;
			return;
		}
		if (fitted.current === filter || pins.length === 0) return;
		fitted.current = filter;
		map.fitBounds(
			pins.map((p) => [p.lat, p.lng] as [number, number]),
			{ padding: [40, 40], maxZoom: filter.startsWith("KW-") ? 16 : 14, animate: !window.matchMedia("(prefers-reduced-motion: reduce)").matches },
		);
	}, [filter, pins, map]);
	return null;
}

/** Keeps the parent's zoom level in step with the map, for spreading pins in screen pixels. */
function ZoomWatch({ onZoom }: { onZoom: (zoom: number) => void }) {
	const map = useMapEvents({ zoomend: () => onZoom(map.getZoom()) });
	useEffect(() => onZoom(map.getZoom()), [map, onZoom]);
	return null;
}

type JunctionData = {
	timestamp: string;
	pins: [number, number, number, string | null, string][];
	stops: [string, number, number][];
	restricted: [number, number][][];
};

function Junctions({ zoom }: { zoom: number }) {
	const [data, setData] = useState<JunctionData | null>();
	const [start, setStart] = useState<string | null>(null);
	const map = useMap();
	useEffect(() => {
		map.setView(ILORIN, 13);
		const controller = new AbortController();
		fetch("/ilorin-junctions.json", { signal: controller.signal })
			.then(response => response.json())
			.then(result => { if (!controller.signal.aborted) setData(result as JunctionData); })
			.catch(() => { if (!controller.signal.aborted) setData(null); });
		return () => controller.abort();
	}, [map]);
	function choose(stop: string) {
		if (start && stop !== start) return (
			<Link href="/#directions" className="flex min-h-11 items-center font-semibold underline"
				onNavigate={() => sessionStorage.setItem("kwaraone.trip", [start, stop].join("\n"))}>
				Plan trip in chat
			</Link>
		);
		return (
			<button type="button" className="flex min-h-11 items-center font-semibold text-accent-strong underline"
				onClick={() => { setStart(start ? null : stop); map.closePopup(); }}>
				{start ? "Clear start" : "Start here"}
			</button>
		);
	}
	return (
		<>
			<div className="pointer-events-none absolute top-3 right-3 z-[1000] max-w-[72%] rounded-control bg-surface px-3 py-2 text-sm text-ink-2 shadow-float" role="status">
				{data === null ? "Couldn’t load junctions. Try again." : !data ? "Loading junctions…" : (
					<>
						<strong>{start ? `Start · ${junctionLabel(start)}` : `${data.pins.length} junction points · ${data.stops.length} stops`}</strong>
						<br />{start ? "Tap your destination." : "Tap a dot to choose a starting point."}
						{start && <button type="button" className="pointer-events-auto ml-2 min-h-11 underline" onClick={() => setStart(null)}>Clear</button>}
						<br /><span className="font-semibold text-danger">Red line · no keke or okada</span>
					</>
				)}
			</div>
			{data && <Polyline positions={data.restricted} pathOptions={{ color: "#b52c26", weight: 6, lineCap: "round" }}>
				<Popup>
					<div className="max-w-52 pr-4 text-sm">
						<strong>Ahmadu Bello Way</strong>
						<br />Keke and okada cannot use or cross this road.
						<br /><a href="https://www.kwaramoc.com.ng/2025/04/kwartma-outlines-alternative-routes-as.html" target="_blank" rel="noopener noreferrer" className="underline">KWARTMA, 5 Apr 2025</a>
					</div>
				</Popup>
			</Polyline>}
			{data?.pins.map(([id, lat, lng, label, roads]) => (
				<CircleMarker key={id} center={[lat, lng]} radius={zoom < 14 ? 4 : 8}
					pathOptions={{ color: "#fff", weight: 1, fillOpacity: 0.9, fillColor: label ? "#2156b0" : "#636b65" }}>
					<Popup>
						<div className="max-w-52 pr-4 text-sm">
							<strong>{label ? junctionLabel(label) : "Motorway junction"}</strong>
							{roads && <div>{roads}</div>}
							{label ? choose(label) : <div>No boarding directions.</div>}
							KwaraOne and © OpenStreetMap contributors, {data.timestamp.slice(0, 10)}
						</div>
					</Popup>
				</CircleMarker>
			))}
			{data?.stops.map(([name, lat, lng]) => (
				<CircleMarker key={name} center={[lat, lng]} radius={zoom < 14 ? 7 : 10}
					pathOptions={{ color: "#fff", weight: 2, fillOpacity: 1, fillColor: "#08714e" }}>
					<Tooltip>{name}</Tooltip>
					<Popup>
						<div className="max-w-52 pr-4 text-sm">
							<strong className="select-all">{name}</strong><br />Approximate boarding point <SampleTag />
							{choose(name)}
							KwaraOne and OpenStreetMap, {data.timestamp.slice(0, 10)}
						</div>
					</Popup>
				</CircleMarker>
			))}
		</>
	);
}
