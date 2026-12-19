"use client";

import { useEffect, useState } from "react";
import type { PublicReport } from "@/lib/use-report";

export function Reminder({ page }: { page: PublicReport }) {
	const { reminderDueAt, serverTime, report } = page;
	const [elapsed, setElapsed] = useState(0);
	useEffect(() => {
		if (!reminderDueAt) return;
		const start = performance.now();
		const timer = setInterval(() => setElapsed(performance.now() - start), 1000);
		return () => clearInterval(timer);
	}, [reminderDueAt, serverTime]);

	if (report.status !== "new" && report.status !== "reopened") return null;
	if (!reminderDueAt) return <p>KwaraOne sent a reminder. Waiting for the demo office.</p>;
	const seconds = Math.ceil((Date.parse(reminderDueAt) - serverTime - elapsed) / 1000);
	if (seconds <= 0) return <p>Reminder due. Waiting for the next automatic check.</p>;
	return (
		<p>If the office stays silent, a reminder is due in <strong className="tabular-nums">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</strong>.</p>
	);
}
