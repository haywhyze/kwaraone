"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useMemo, useState } from "react";
import { CircleMarker, MapContainer, Popup, TileLayer } from "react-leaflet";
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
};

type Row = Omit<Pin, "lat" | "lng"> & { lat: number | null; lng: number | null };

const COLUMNS = "id, job, title, area, lat, lng, observed_on, created_at, is_sample";

function hasCoords(row: Row): row is Pin {
	return typeof row.lat === "number" && typeof row.lng === "number";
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
					{shown.map((pin) => (
						<CircleMarker
							key={pin.id}
							center={[pin.lat, pin.lng]}
							radius={9}
							pathOptions={{ color: "#fff", weight: 2, fillColor: jobColour(pin.job), fillOpacity: 0.9 }}
						>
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
