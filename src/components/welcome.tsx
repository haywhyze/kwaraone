import Link from "next/link";
import { GROUPS, JOBS, isLive } from "@/lib/jobs";
import { ThemeToggle } from "@/components/theme-toggle";
import { Card, SectionLabel } from "@/components/ui";

const LIVE_COUNT = JOBS.filter(isLive).length;
const SUGGESTIONS = [
	{ text: "Gutter for our street for Tanke don block again.", icon: "M3 6h18M6 6v7m4-7v7m4-7v7m4-7v7M2 17q2.5-2 5 0t5 0 5 0 5 0M2 21q2.5-2 5 0t5 0 5 0 5 0" },
	{
		text: "How much is keke from Tanke to Oja Oba?",
		icon: "M3 17V7q0-3 3-3h9l4 8 2 1v4h-2M9 17h6M3 11h15M11 4v7M9 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0m10 0a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
	},
	{ text: "Find an electrician near me.", icon: "m14 2-11 12h8l-1 8 11-13h-8z" },
	{ text: "Where’s the nearest pharmacy?", icon: "M9 3h6v6h6v6h-6v6H9v-6H3V9h6z" },
];

export function Invitation() {
	return (
		<section className="welcome-art flex min-h-52 items-center rounded-bubble px-5 pt-6 pb-12 text-cream sm:min-h-72 sm:px-10 sm:pb-16 lg:min-h-84 lg:px-16">
			<div className="w-full">
				<h1 className="font-display text-[clamp(1.55rem,6vw,4rem)] leading-[1.06] font-medium tracking-tight">
					How can I help
					<br />
					you in <em className="text-mint">Kwara?</em>
				</h1>
				<p className="mt-4 hidden max-w-[48%] text-base text-balance sm:block lg:text-lg">Report a problem, check a fare or find local help.</p>
			</div>
		</section>
	);
}

function Arrow() {
	return (
		<svg
			aria-hidden
			className="size-4 shrink-0 text-accent"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			<path d="M5 19 19 5M5 5h14v14" />
		</svg>
	);
}

/** Every service by group: live ones are buttons that hand an example to the chat box; the rest are listed as coming soon. */
export function ServiceList({ onPick, disabled, className = "" }: { onPick: (text: string) => void; disabled: boolean; className?: string }) {
	return (
		<Card className={`divide-y divide-line overflow-hidden ${className}`}>
			{GROUPS.map((group) => {
				const jobs = JOBS.filter((j) => j.group === group.id);
				const live = jobs.filter(isLive);
				const soon = jobs.filter((j) => !isLive(j));
				return (
					<div key={group.id} className="px-4 pt-3.5 pb-2">
						<p className="text-base font-semibold text-ink">{group.title}</p>
						{live.length > 0 && (
							<ul className="mt-1.5 space-y-1 text-base text-ink">
								{live.map((j) => (
									<li key={j.id}>
										{j.examples[0] ? (
											<button
												type="button"
												disabled={disabled}
												onClick={() => onPick(j.examples[0]!)}
												className="flex min-h-11 w-full items-center justify-between gap-3 rounded-tag px-2 text-left hover:bg-sunken active:bg-accent-soft"
											>
												{j.title}
												<Arrow />
											</button>
										) : (
											j.title
										)}
									</li>
								))}
							</ul>
						)}
						{soon.length > 0 && (
							<details className="group mt-0.5">
								<summary className="flex min-h-11 cursor-pointer list-none items-center text-sm text-ink-3 select-none [&::-webkit-details-marker]:hidden">
									<span className="group-open:hidden">Coming soon ({soon.length}) ▸</span>
									<span className="hidden group-open:inline">Coming soon ({soon.length}) ▾</span>
								</summary>
								<ul className="mb-2 space-y-1 text-sm text-ink-2">
									{soon.map((j) => (
										<li key={j.id}>{j.title}</li>
									))}
								</ul>
							</details>
						)}
					</div>
				);
			})}
		</Card>
	);
}

export function Suggestions({ onPick, disabled }: { onPick: (text: string) => void; disabled: boolean }) {
	return (
		<section className="mx-auto mt-6 max-w-3xl pb-8 sm:mt-8">
			<div className="mb-3 flex items-center justify-between px-1">
				<SectionLabel>Try asking</SectionLabel>
				<span className="text-xs text-ink-3">Edit before sending</span>
			</div>
			<div className="grid gap-2 sm:grid-cols-2 sm:gap-3">
				{SUGGESTIONS.map(({ text, icon }) => (
					<button
						key={text}
						type="button"
						disabled={disabled}
						onClick={() => onPick(text)}
						className="flex min-h-16 items-center gap-3 rounded-control bg-surface px-3 py-3 text-left text-base leading-snug text-ink shadow-card hover:bg-accent-soft active:bg-accent-soft disabled:opacity-50 sm:px-4 sm:py-4"
					>
						<svg
							aria-hidden
							className="size-6 shrink-0 text-accent"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							strokeWidth="1.7"
							strokeLinecap="round"
							strokeLinejoin="round"
						>
							<path d={icon} />
						</svg>
						<span className="flex-1 text-pretty">{text}</span>
						<Arrow />
					</button>
				))}
			</div>
			<details className="group/all mt-4">
				<summary className="flex min-h-13 cursor-pointer list-none items-center gap-3 rounded-control px-2 py-2 hover:bg-sunken text-base font-semibold text-ink select-none active:bg-line [&::-webkit-details-marker]:hidden">
					<span className="flex flex-1 flex-col">
						Browse all services
						<span className="text-sm font-normal text-ink-3">
							{LIVE_COUNT} available · {JOBS.length - LIVE_COUNT} coming soon
						</span>
					</span>
					<svg
						viewBox="0 0 24 24"
						className="h-4 w-4 shrink-0 text-ink-3 motion-safe:transition-transform group-open/all:rotate-180"
						fill="none"
						stroke="currentColor"
						strokeWidth="2.2"
						strokeLinecap="round"
						strokeLinejoin="round"
						aria-hidden
					>
						<path d="M6 9l6 6 6-6" />
					</svg>
				</summary>
				<ServiceList className="mt-3" disabled={disabled} onPick={onPick} />
			</details>
			<p className="mt-3 flex items-center justify-between gap-2 border-t border-line px-2 pt-2 text-sm">
				<Link href="/demand" className="flex min-h-11 items-center text-accent-strong underline underline-offset-2">
					What people ask for
				</Link>
				<ThemeToggle />
			</p>
		</section>
	);
}
