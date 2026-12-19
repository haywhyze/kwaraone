"use client";

import { useCallback, useRef, useState } from "react";
import { useLive } from "@/lib/use-live";
import type { ReportEvent, ReportStatus } from "@/lib/report-lifecycle";

export type PublicReport = {
	reminderDueAt: string | null;
	serverTime: number;
	followerCount: number | null;
	following: boolean;
	followButton: string | null;
	canAttach: boolean;
	canDispute: boolean;
	report: {
		code: string;
		category: string;
		summary: string;
		area: string | null;
		lga: string | null;
		office: string | null;
		office_source: string | null;
		status: ReportStatus;
		report_count: number;
		created_at: string;
		updated_at: string;
		seen_at?: string | null;
		fixed_at?: string | null;
		fix_note: string | null;
		fix_photo_url: string | null;
		is_sample: boolean;
		pinned: boolean;
	};
	events: ReportEvent[];
};

export function useReport(code: string, interval = 10_000) {
	const [result, setPage] = useState<PublicReport | null>(null);
	const [error, setError] = useState<string | null>(null);
	const page = result?.report.code === code.toUpperCase() ? result : null;
	// Pings and polling can overlap: only the newest request may update the page.
	const latest = useRef(0);
	const load = useCallback(async () => {
		const mine = ++latest.current;
		const res = await fetch(`/api/r/${encodeURIComponent(code)}`, { cache: "no-store" }).catch(() => null);
		if (!res) {
			if (mine === latest.current) setError("Couldn’t refresh this report. Check your connection and try again.");
			return;
		}
		const body = (await res.json().catch(() => null)) as (PublicReport & { error?: string }) | null;
		if (mine !== latest.current) return;
		if (!res.ok || !body) {
			setError(body?.error ?? "Couldn't load this report.");
			return;
		}
		setError(null);
		setPage(body);
	}, [code]);

	useLive(page ? `rep:${page.report.code}` : null, load, interval);

	return { page, error, load };
}
