import Link from "next/link";
import type { ReactNode } from "react";

/**
 * The small shared component set for the resident-facing screens. Everything here is styled
 * from the tokens in app/globals.css; no screen should need a colour or radius of its own.
 */

/** Top bar: the KwaraOne mark (back to chat), an optional page title, and links on the right. */
export function AppHeader({ title, subtitle, sticky, children }: { title?: string; subtitle?: ReactNode; sticky?: boolean; children?: ReactNode }) {
	return (
		<header className={`z-[1001] flex min-h-14 items-center gap-1.5 border-b border-line bg-surface px-4 py-1.5 ${sticky ? "sticky top-0" : ""}`}>
			<Link href="/" className="-ml-1 flex min-h-11 shrink-0 items-center gap-2 rounded-control pl-1 pr-1.5" aria-label={title ? "Back to chat" : undefined}>
				<span aria-hidden className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-accent text-sm font-bold text-white">
					K
				</span>
				<span className="flex flex-col leading-tight">
					<span className="text-lg font-bold tracking-tight text-ink">KwaraOne</span>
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
			{children && <nav className="ml-auto flex min-w-0 items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>*]:shrink-0">{children}</nav>}
		</header>
	);
}

/** A link in the top bar: a full-height touch target with a quiet fill instead of a border. */
export function HeaderLink({ href, children }: { href: string; children: ReactNode }) {
	return (
		<Link href={href} className="flex h-11 items-center gap-1.5 rounded-control bg-sunken px-3 text-sm font-medium text-ink active:bg-line">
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
			<span aria-hidden className="absolute top-[18px] bottom-0 left-[5px] w-px bg-line group-last:hidden" />
			<span aria-hidden className={`absolute top-[7px] left-0 h-[11px] w-[11px] rounded-full ${tone === "sample" ? "bg-sample-ink" : "bg-accent"}`} />
			<p className="text-base leading-normal break-words text-ink">{children}</p>
			<p className="mt-0.5 text-sm text-ink-3">{meta}</p>
		</li>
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
