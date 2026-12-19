import { ThemeToggle } from "@/components/theme-toggle";
import Link from "next/link";

const TABS = [
	{ id: "chat", href: "/", label: "Chat", icon: <path d="M4 6a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-6l-5 4v-4a3 3 0 0 1-2-3Z" /> },
	{
		id: "board",
		href: "/board",
		label: "Board",
		icon: (
			<>
				<rect x="4" y="4" width="16" height="16" rx="3" />
				<path d="M8 9h8M8 13h8M8 17h4" />
			</>
		),
	},
	{
		id: "map",
		href: "/map",
		label: "Map",
		icon: (
			<>
				<path d="M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 1 1 14 0Z" />
				<circle cx="12" cy="10" r="2.5" />
			</>
		),
	},
	{
		id: "tracker",
		href: "/tracker",
		label: "Tracker",
		icon: (
			<>
				<rect x="5" y="4" width="14" height="17" rx="2.5" />
				<path d="m9 13 2 2 4-4" />
			</>
		),
	},
] as const;

export type Tab = (typeof TABS)[number]["id"];

/**
 * The four main places, within thumb reach. Fixed to the bottom of the screen unless `inline`
 * (the map lays it out as the last row of a full-height column). Pages with the fixed bar leave
 * room for it with bottom padding (pb-24). Anything that covers the screen (a sheet, a modal) must sit
 * above its z-[1001]: use a native <dialog> opened with showModal(), or z-[1100] or higher.
 */
export function TabBar({ current, inline }: { current: Tab; inline?: boolean }) {
	return (
		<nav aria-label="Sections" className={`z-[1001] border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] ${inline ? "shrink-0" : "fixed inset-x-0 bottom-0"}`}>
			<div className="mx-auto grid max-w-xl grid-cols-[repeat(4,minmax(0,1fr))_44px] px-2">
				{TABS.map((tab) => {
					const active = tab.id === current;
					return (
						<Link
							key={tab.id}
							href={tab.href}
							aria-current={active ? "page" : undefined}
							className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-control text-xs ${active ? "font-bold text-accent-strong" : "font-semibold text-ink-3 hover:text-ink active:bg-sunken"}`}
						>
							<span className={`flex h-7 w-13 items-center justify-center rounded-full ${active ? "bg-accent-soft" : ""}`}>
								<svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
									{tab.icon}
								</svg>
							</span>
							{tab.label}
						</Link>
					);
				})}
				<ThemeToggle compact />
			</div>
		</nav>
	);
}
