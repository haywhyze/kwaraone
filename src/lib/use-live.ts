"use client";

import { useEffect, useRef } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

/**
 * Loads data and keeps it live. Calls `refresh` once on mount, whenever a Realtime broadcast
 * ping arrives on `topic` (sent by database triggers: 'req:<code>' or 'prov:<provider_id>'),
 * and every `fallbackMs` in case Realtime drops on a weak network (system design §6).
 * Pings carry no private data; `refresh` fetches through a server route. Pass topic null
 * until it is known: the first load and the polling still run.
 */
export function useLive(topic: string | string[] | null, refresh: () => void | Promise<void>, fallbackMs = 10_000) {
	// Keep existing subscriptions when a refresh returns the same codes in a different order.
	const topics = Array.isArray(topic) ? [...topic].sort().join("\n") : topic;
	const latest = useRef(refresh);
	useEffect(() => {
		latest.current = refresh;
	}, [refresh]);

	useEffect(() => {
		const tick = () => void latest.current();
		tick();
		const timer = fallbackMs ? setInterval(tick, fallbackMs) : undefined;
		const supabase = topics ? createSupabaseBrowserClient() : null;
		const channels = supabase && topics ? topics.split("\n").map((name) => supabase
			.channel(name, { config: { private: false } })
			.on("broadcast", { event: "*" }, tick)
			.subscribe()) : [];
		return () => {
			clearInterval(timer);
			for (const channel of channels) void supabase?.removeChannel(channel);
		};
	}, [topics, fallbackMs]);
}
