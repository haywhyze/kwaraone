"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CircleMarker, MapContainer, Polyline, Popup, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import { JOBS, getJob } from "@/lib/jobs";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

const ILORIN: [number, number] = [8.488, 4.568];

// One colour per job, by its place in the registry, so a job keeps its colour as pins come and go.
const PALETTE = ["#dc2626", "#2563eb", "#d97706", "#16a34a", "#9333ea", "#0891b2", "#db2777", "#65a30d", "#4f46e5", "#ea580c"];
function jobColour(job: string): string {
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
	const [pins, setPins] = useState<Pin[]>([]);
	const [filter, setFilter] = useState<string | null>(null);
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
				if (cancelled || error) return;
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

	const activeFilter = filter && jobs.includes(filter) ? filter : null;
	const shown = activeFilter ? pins.filter((p) => p.job === activeFilter) : pins;
	const placed = useMemo(() => spread(shown, zoom), [shown, zoom]);

	return (
		<div className="relative flex min-h-0 flex-1 flex-col">
			<div className="z-[1000] flex gap-2 overflow-x-auto border-b border-neutral-200 bg-white px-4 py-2 [scrollbar-width:none]" role="toolbar" aria-label="Filter by job">
				<Chip label="All" count={pins.length} active={!activeFilter} onClick={() => setFilter(null)} />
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
					<FitToFilter filter={activeFilter} pins={shown} />
					<ZoomWatch onZoom={setZoom} />
					{placed.map(({ pin, at, from }) =>
						from ? <Polyline key={`line-${pin.id}`} positions={[from, at]} pathOptions={{ color: "#525252", weight: 1, opacity: 0.5 }} interactive={false} /> : null,
					)}
					{placed.map(({ pin, at }) => (
						<CircleMarker
							key={pin.id}
							center={at}
							radius={pin.count && pin.count > 1 ? Math.min(9 + pin.count * 2, 20) : 9}
							pathOptions={
								pin.is_sample
									? { color: "#b45309", weight: 2, dashArray: "3 3", fillColor: jobColour(pin.job), fillOpacity: 0.6 }
									: { color: "#fff", weight: 2, fillColor: jobColour(pin.job), fillOpacity: 0.9 }
							}
						>
							{pin.count && pin.count > 1 ? (
								<Tooltip permanent direction="center" className="!m-0 !border-0 !bg-transparent !p-0 !text-[11px] !font-bold !text-white !shadow-none before:!hidden">
									{pin.count}
								</Tooltip>
							) : null}
							<Popup>
								<div className="min-w-40 space-y-0.5 text-[13px] leading-snug [&_p]:!m-0">
									{pin.is_sample && (
										<span className="mb-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800">
											sample
										</span>
									)}
									<p className="font-semibold text-neutral-900">{pin.title}</p>
									<p className="text-neutral-600">{pin.area ?? "Area not given"}</p>
									<p className="text-neutral-500">{formatDate(pin)}</p>
									{pin.code && (
										<p className="text-neutral-700">
											{pin.count} {pin.count === 1 ? "report" : "reports"} ·{" "}
											<Link href={`/r/${pin.code}`} className="font-medium text-green-800 underline">
												{pin.code}
											</Link>
										</p>
									)}
									<p className="mt-1 flex items-center gap-1.5 text-neutral-500">
										<span aria-hidden className="inline-block h-2 w-2 rounded-full" style={{ background: jobColour(pin.job) }} />
										{getJob(pin.job)?.title ?? pin.job}
									</p>
								</div>
							</Popup>
						</CircleMarker>
					))}
				</MapContainer>

				<div className="pointer-events-none absolute top-3 right-3 left-14 z-[1000] flex flex-col items-end gap-2">
					<span className="flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-xs font-medium text-neutral-700 shadow-sm">
						<span aria-hidden className={`h-2 w-2 rounded-full ${live ? "bg-green-600" : "bg-neutral-400"}`} />
						{live ? "Live" : "Connecting…"}
					</span>
					{shown.some((p) => p.is_sample) && (
						<span className="flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-xs font-medium text-amber-900 shadow-sm">
							<span aria-hidden className="h-2.5 w-2.5 rounded-full border-2 border-dashed border-amber-700" />
							Dashed = sample data
						</span>
					)}
					{status === "ready" && pins.length === 0 && (
						<span className="rounded-lg bg-white/95 px-3 py-2 text-sm text-neutral-700 shadow-sm">No pins yet. New ones appear here as they come in.</span>
					)}
					{status === "error" && (
						<span className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 shadow-sm">Couldn&apos;t load pins. Check your connection and reload.</span>
					)}
				</div>
			</div>
		</div>
	);
}

function Chip({ label, count, active, colour, onClick }: { label: string; count: number; active: boolean; colour?: string; onClick: () => void }) {
	return (
		<button
			type="button"
			aria-pressed={active}
			onClick={onClick}
			className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm whitespace-nowrap ${
				active ? "border-green-700 bg-green-700 text-white" : "border-neutral-300 bg-white text-neutral-800 active:bg-neutral-100"
			}`}
		>
			{colour && <span aria-hidden className="h-2.5 w-2.5 rounded-full ring-1 ring-white" style={{ background: colour }} />}
			{label}
			<span className={active ? "text-white/80" : "text-neutral-400"}>{count}</span>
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
			{ padding: [40, 40], maxZoom: 14 },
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
