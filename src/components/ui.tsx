import Link from "next/link";
import type { ReactNode } from "react";

/**
 * The small shared component set for the resident-facing screens. Everything here is styled
 * from the tokens in app/globals.css; no screen should need a colour or radius of its own.
 */

/**
 * The KwaraOne mark (also public/logo.svg): a K drawn as a "1" and a chevron, in a tile with one
 * tight corner like a chat bubble.
 */
export function Logo({ className = "h-8 w-8" }: { className?: string }) {
	return (
		<svg viewBox="0 0 64 64" className={`shrink-0 ${className}`} aria-hidden>
			<path d="M16 0H48A16 16 0 0 1 64 16V48A16 16 0 0 1 48 64H5A5 5 0 0 1 0 59V16A16 16 0 0 1 16 0Z" className="fill-brand" />
			<g fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round">
				<path d="M16 24l7-7v30" />
				<path d="M47 17L35 32l12 15" />
			</g>
		</svg>
	);
}

/** Top bar: the KwaraOne mark (back to chat), an optional page title, and links on the right. */
export function AppHeader({ title, subtitle, sticky, compact, children }: { title?: string; subtitle?: ReactNode; sticky?: boolean; compact?: boolean; children?: ReactNode }) {
	return (
		<header className={`z-[1001] border-b border-line bg-surface ${sticky ? "sticky top-0" : ""}`}>
			<div className="@container mx-auto flex min-h-16 max-w-6xl flex-wrap items-center gap-1 px-3 py-2 min-[360px]:px-4 sm:gap-2 sm:px-8 sm:py-3">
				<Link href="/" className="flex min-h-11 min-w-11 items-center gap-1.5 rounded-control min-[360px]:gap-2" aria-label="KwaraOne home">
					<Logo className="size-8 min-[360px]:size-9" />
					{/* compact: on a narrow phone the mark alone, so a full row of links fits on one line. */}
					<span className={`flex-col leading-tight ${compact ? "hidden min-[420px]:flex" : "flex"}`}>
						<span className="text-lg font-bold tracking-tight text-ink min-[360px]:text-xl">KwaraOne</span>
						{subtitle}
					</span>
				</Link>
				{title && (
					<>
						<span aria-hidden className="text-sm text-ink-3">
							/
						</span>
						<h1 className="pl-1 text-base font-semibold text-ink">{title}</h1>
					</>
				)}
				{children && (
					<nav aria-label="Main" className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-1 min-[360px]:gap-2">
						{children}
					</nav>
				)}
			</div>
		</header>
	);
}

const headerIcons = {
	map: (
		<>
			<path d="M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 1 1 14 0Z" />
			<circle cx="12" cy="10" r="2.5" />
		</>
	),
	tracker: (
		<>
			<rect x="5" y="4" width="14" height="17" rx="2.5" />
			<path d="M10 2h4a1 1 0 0 1 1 1v3H9V3a1 1 0 0 1 1-1Z" fill="var(--color-surface)" />
			<path d="m9 13 2 2 4-4" />
		</>
	),
	manage: <path d="M3 10l2-7h14l2 7a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0Zm2 3v8h14v-8M9 21v-5h6v5" />,
};

/** Keep the complete label below its icon on phones, including the provider-only action. */
export function HeaderLink({ href, icon, children }: { href: string; icon?: keyof typeof headerIcons; children: ReactNode }) {
	const layout = icon
		? "min-h-[48px] flex-col gap-0.5 px-[4px] text-xs @xl:flex-row @xl:gap-2 @xl:px-4 @xl:text-base"
		: "min-h-11 px-2 text-sm @xl:px-4 @xl:text-base";
	const tone = icon === "manage" ? "bg-accent-soft hover:bg-line" : "hover:bg-sunken";
	return (
		<Link href={href} className={`inline-flex min-w-[44px] items-center justify-center rounded-control font-semibold text-accent-strong active:bg-line ${layout} ${tone}`}>
			{icon && (
				<svg aria-hidden viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
					{headerIcons[icon]}
				</svg>
			)}
			{children}
		</Link>
	);
}

/** The visible "sample" tag. Always amber, always the same word. */
export function SampleTag({ className = "" }: { className?: string }) {
	return (
		<span className={`inline-block rounded-tag bg-sample px-1.5 py-0.5 font-sans text-xs font-semibold uppercase tracking-wide text-sample-ink ${className}`}>
			sample
		</span>
	);
}

const PILL = {
	accent: "bg-accent text-white font-semibold",
	ink: "bg-ink text-white font-semibold",
	plain: "bg-surface text-ink shadow-card",
	link: "bg-surface text-accent-strong shadow-card underline-offset-2 active:bg-accent-soft",
} as const;

/** A short status or fact beside a heading (status, count, price). */
export function Pill({ tone = "plain", href, className = "", children }: { tone?: keyof typeof PILL; href?: string; className?: string; children: ReactNode }) {
	const cls = `inline-flex min-h-8 items-center rounded-control px-3 text-sm ${PILL[tone]} ${className}`;
	return href ? (
		<Link href={href} className={cls}>
			{children}
		</Link>
	) : (
		<span className={cls}>{children}</span>
	);
}

/** A white card on the page background, lifted by shadow rather than a border. */
export function Card({ className = "", children }: { className?: string; children: ReactNode }) {
	return <div className={`rounded-control bg-surface shadow-card ${className}`}>{children}</div>;
}

/** Small uppercase label above a section. */
export function SectionLabel({ children }: { children: ReactNode }) {
	return <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-3">{children}</h2>;
}

/** A vertical log of what happened, oldest first. */
export function Timeline({ children }: { children: ReactNode }) {
	return <ol className="flex flex-col">{children}</ol>;
}

export function TimelineItem({ tone = "accent", meta, children }: { tone?: "accent" | "sample"; meta: ReactNode; children: ReactNode }) {
	return (
		<li className="group relative pb-5 pl-6 last:pb-0">
			<span aria-hidden className="thread-v absolute top-[18px] bottom-0 left-[1.5px] group-last:hidden" />
			<span aria-hidden className={`absolute top-[7px] left-0 h-[11px] w-[11px] rounded-full ${tone === "sample" ? "bg-sample-ink" : "bg-accent"}`} />
			<p className="text-base leading-normal break-words text-ink">{children}</p>
			<p className="mt-0.5 text-sm text-ink-3">{meta}</p>
		</li>
	);
}

/**
 * Where something stands, as a short row of steps: every step up to `current` is ticked, the
 * current one is ringed, the rest are empty. `note` is a small line under a step (a date).
 */
export function Steps({ steps, current }: { steps: { label: string; note?: string | null }[]; current: number }) {
	return (
		<ol className="grid" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
			{steps.map((step, i) => {
				const reached = i <= current;
				return (
					<li key={i} aria-current={i === current ? "step" : undefined} className="min-w-0 pr-2 last:pr-0">
						<div className="flex items-center">
							<span
								aria-hidden
								className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
									reached ? `bg-accent text-white ${i === current ? "ring-4 ring-accent-soft" : ""}` : "border-2 border-line bg-surface"
								}`}
							>
								{reached && (
									<svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
										<path d="M5 12.5l4.5 4.5L19 7.5" />
									</svg>
								)}
							</span>
							{i < steps.length - 1 && <span aria-hidden className={`ml-2 h-0.5 flex-1 rounded-full ${i < current ? "bg-accent" : "bg-line"}`} />}
						</div>
						<p className={`mt-2 text-sm leading-snug ${i === current ? "font-semibold text-ink" : reached ? "text-ink-2" : "text-ink-3"}`}>
							{step.label}
							{!reached && <span className="sr-only"> (not yet)</span>}
						</p>
						{step.note && <p className="text-xs text-ink-3">{step.note}</p>}
					</li>
				);
			})}
		</ol>
	);
}

/** Full-page placeholder while a report or request loads. */
export function PageLoading({ label }: { label: string }) {
	return (
		<div className="min-h-dvh bg-paper">
			<AppHeader />
			<main className="mx-auto w-full max-w-md px-4 py-6" aria-busy="true">
				<p className="sr-only" role="status">
					{label}
				</p>
				<div className="skeleton h-4 w-20" />
				<div className="skeleton mt-3 h-6 w-11/12" />
				<div className="skeleton mt-2 h-6 w-2/3" />
				<div className="mt-5 flex gap-2">
					<div className="skeleton h-8 w-20" />
					<div className="skeleton h-8 w-24" />
				</div>
				<div className="skeleton mt-8 h-40 w-full" />
			</main>
		</div>
	);
}

/** Full-page message when a report or request can't be shown, with a way back. */
export function PageError({ message }: { message: string }) {
	return (
		<div className="min-h-dvh bg-paper">
			<AppHeader />
			<main className="mx-auto w-full max-w-md px-4 py-10 text-center">
				<p className="text-lg font-semibold text-ink" role="alert">
					{message}
				</p>
				<Link href="/" className="mt-5 inline-flex h-12 items-center rounded-control bg-accent px-5 text-base font-semibold text-white active:bg-accent-strong">
					Back to chat
				</Link>
			</main>
		</div>
	);
}
