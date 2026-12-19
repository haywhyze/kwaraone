"use client";

import { useSyncExternalStore } from "react";

type Theme = "light" | "dark";

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => void listeners.delete(listener);
}

/** The theme on <html>, set before first paint by the script in app/layout.tsx. */
function current(): Theme {
	return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function setTheme(theme: Theme) {
	document.documentElement.dataset.theme = theme;
	try {
		localStorage.setItem("theme", theme);
	} catch {
		// Private browsing: the choice lasts for this page only.
	}
	for (const listener of listeners) listener();
}

/** Switches between the light and dark theme and remembers the choice on this phone. */
export function ThemeToggle({ className = "", compact = false }: { className?: string; compact?: boolean }) {
	const theme = useSyncExternalStore<Theme | null>(subscribe, current, () => null);
	const next: Theme = theme === "dark" ? "light" : "dark";
	const label = theme === null ? "Theme" : theme === "dark" ? "Light mode" : "Dark mode";
	return (
		<button
			type="button"
			onClick={() => setTheme(next)}
			aria-label={label}
			title={label}
			className={`flex min-h-11 items-center justify-center gap-2 rounded-control px-2 font-semibold text-ink-2 hover:bg-sunken active:bg-line ${className}`}
		>
			<svg aria-hidden viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
				{theme === "dark" ? (
					<>
						<circle cx="12" cy="12" r="4" />
						<path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
					</>
				) : (
					<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
				)}
			</svg>
			{!compact && label}
		</button>
	);
}
