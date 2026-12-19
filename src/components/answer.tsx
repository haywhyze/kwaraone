import { YORUBA_FEEDBACK } from "@/lib/yoruba";
import { readableJunctions } from "@/lib/junction-names";
import { FEEDBACK_QUESTION, tripToken } from "@/lib/trip-map";
import Link from "next/link";
import type { ReactNode } from "react";
import { PickupMap } from "@/components/pickup-map";
import type { PickupWalk } from "@/lib/pickup";

/**
 * Shows a reply as designed content instead of one block of text. Nothing is added or removed:
 * the same words, laid out by what each line is.
 *   - "- item" lines become rows, "1. step" lines become numbered steps
 *   - a short line ending in ":" just before a list becomes its label
 *   - money amounts (₦1,500–₦1,800) stand out
 *   - the source-and-date lines the tools add sit apart, smaller and quieter
 *   - report, request and web links are tappable
 * It works on partial text too, so streamed replies settle into shape as they arrive.
 */

type Block =
	| { kind: "text"; lines: string[] }
	| { kind: "route"; href: string }
	| { kind: "routeNotes"; lines: string[] }
	| { kind: "list"; items: string[] }
	| { kind: "steps"; items: { n: string; text: string }[] }
	| { kind: "note"; lines: string[] };

const BULLET = /^\s*[-•]\s+(.*)$/;
const STEP = /^\s*(\d{1,2})[.)]\s+(.*)$/;
// The fixed label lines from lib/sample-label.ts and the lookup tools: where a figure came from and when.
const NOTE =
	/\(source:|^Source:|^Orísun:|^Àwọn ọ̀nà ©|^Fún ọ̀sán\.|^Ní Kwara, a kò gba|^Roads ©|^Daytime plan|^Keke and okada are restricted|^Checked on |^Published estimates?,|^Posted by the |^Figures marked |^Listings marked |\b(?:written|taken on|counted on) \d{4}-\d{2}-\d{2}/i;

function parse(text: string, pickup?: PickupWalk): Block[] {
	const blocks: Block[] = [];
	let open: Block | null = null;
	const push = (block: Block) => {
		blocks.push(block);
		open = block;
	};
	const rows = text.split("\n");
	const last = rows.at(-1);
	for (const [i, line] of rows.entries()) {
		if (!line.trim()) {
			open = null;
			continue;
		}
		if (line === "/map?walk" || (line.startsWith("/map?trip=") && tripToken.test(line.slice("/map?trip=".length)))) {
			// Reopened chats have no GPS path. A walk-only trip has no public link.
			if (pickup || line !== "/map?walk") push({ kind: "route", href: line });
			// Only a complete planner reply has this footer. Leave other
			// answers, including restrictions that prevented a trip, visible.
			if ((last === FEEDBACK_QUESTION || last === YORUBA_FEEDBACK) && NOTE.test(rows[i + 1] ?? "")) {
				push({ kind: "routeNotes", lines: rows.slice(i + 1, -1) });
				push({ kind: "text", lines: [last] });
				break;
			}
			continue;
		}
		const current = open as Block | null;
		const bullet = BULLET.exec(line);
		const step = bullet ? null : STEP.exec(line);
		if (bullet) {
			if (current?.kind === "list") current.items.push(bullet[1]!);
			else push({ kind: "list", items: [bullet[1]!] });
		} else if (step) {
			if (current?.kind === "steps") current.items.push({ n: step[1]!, text: step[2]! });
			else push({ kind: "steps", items: [{ n: step[1]!, text: step[2]! }] });
		} else if (NOTE.test(line)) {
			if (current?.kind === "note") current.lines.push(line);
			else push({ kind: "note", lines: [line] });
		} else if (current?.kind === "text") current.lines.push(line);
		else push({ kind: "text", lines: [line] });
	}
	return blocks;
}

// A report or request page ("/r/KW-4821", or its full URL), any other web address, or a naira amount or range.
const TOKEN = /((?:https?:\/\/[^\s/]+)?\/(?:r|req)\/(?:KW|RQ)-\d{4,6}|https?:\/\/[^\s<>"]+|₦\s?[\d,]+(?:\.\d+)?(?:\s?(?:–|-|to|sí)\s?₦\s?[\d,]+(?:\.\d+)?)?)/gi;
const PAGE = /^(?:https?:\/\/[^\s/]+)?(\/(?:r|req)\/(?:KW|RQ)-\d{4,6})$/i;
const LINK = "font-medium underline underline-offset-2";

function inline(text: string): ReactNode[] {
	return text.split(TOKEN).map((part, i) => {
		if (i % 2 === 0) return part;
		if (part.startsWith("₦")) {
			return (
				<strong key={i} className="font-semibold whitespace-nowrap tabular-nums">
					{part}
				</strong>
			);
		}
		const page = PAGE.exec(part);
		if (page) {
			return (
				<Link key={i} href={page[1]!} className={LINK}>
					{part}
				</Link>
			);
		}
		// A full stop or bracket after a web address belongs to the sentence, not the address.
		const url = part.replace(/[.,;:!?)\]]+$/, "");
		const rest = part.slice(url.length);
		let own: string | null = null;
		try {
			const parsed = new URL(url);
			if (typeof window !== "undefined" && parsed.host === window.location.host) own = parsed.pathname + parsed.search;
		} catch {
			return part;
		}
		return (
			<span key={i}>
				{own ? (
					<Link href={own} className={LINK}>
						{url}
					</Link>
				) : (
					<a href={url} target="_blank" rel="noopener noreferrer" className={`${LINK} break-all`}>
						{url}
					</a>
				)}
				{rest}
			</span>
		);
	});
}

const lines = (rows: string[]) => rows.flatMap((row, i) => (i ? ["\n", ...inline(row)] : inline(row)));

export function Answer({ text, pickup }: { text: string; pickup?: PickupWalk }) {
	const blocks = parse(readableJunctions(text, text.endsWith(YORUBA_FEEDBACK)), pickup);
	return (
		<div className="flex flex-col gap-3 break-words">
			{blocks.map((block, i) => {
				if (block.kind === "route") {
					const className = "inline-flex min-h-11 items-center justify-center gap-2 self-start rounded-control bg-accent-soft px-4 text-sm font-semibold text-accent-strong hover:underline";
					const label = (
						<>
							<svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
								<path d="M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3zM9 2v17M15 5v17" />
							</svg>
							{text.endsWith(YORUBA_FEEDBACK) ? "Wo ọ̀nà náà lórí máàpù" : "View route on map"}
						</>
					);
					if (pickup) return <PickupMap key={i} className={className} token={block.href === "/map?walk" ? "walk" : block.href.slice("/map?trip=".length)} walk={pickup}>{label}</PickupMap>;
					return <a key={i} href={block.href} target="_blank" rel="noopener noreferrer" className={className}>{label}<span className="sr-only"> (opens in a new tab)</span></a>;
				}
				if (block.kind === "routeNotes") {
					return (
						<details key={i} className="-my-1 border-t border-line text-sm leading-normal text-ink-3">
							<summary className="min-h-11 cursor-pointer py-3 font-medium text-ink-2 hover:underline">
								{text.endsWith(YORUBA_FEEDBACK) ? "Orísun àti àlàyé" : "Sources & notes"}
							</summary>
							<p className="pb-2 whitespace-pre-wrap">{lines(block.lines)}</p>
						</details>
					);
				}
				if (block.kind === "list") {
					return (
						<ul key={i} className="-my-1 divide-y divide-line">
							{block.items.map((item, j) => (
								<li key={j} className="flex items-baseline gap-2.5 py-2">
									<span aria-hidden className="h-1.5 w-1.5 shrink-0 -translate-y-0.5 rounded-full bg-accent" />
									<span className="min-w-0 flex-1 leading-normal">{inline(item)}</span>
								</li>
							))}
						</ul>
					);
				}
				if (block.kind === "steps") {
					return (
						<ol key={i} className="flex flex-col gap-3">
							{block.items.map((item, j) => (
								<li key={j} className="flex gap-3">
									<span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm font-semibold text-accent-strong tabular-nums">
										{item.n}
									</span>
									<span className="min-w-0 flex-1 leading-normal">{inline(item.text)}</span>
								</li>
							))}
						</ol>
					);
				}
				if (block.kind === "note") {
					return (
						<p key={i} className="border-t border-line pt-2.5 text-sm leading-normal whitespace-pre-wrap text-ink-3">
							{lines(block.lines)}
						</p>
					);
				}
				// A short line ending in ":" right above a list is that list's label.
				const next = blocks[i + 1];
				const label = block.lines.length === 1 && block.lines[0]!.length <= 60 && /:\s*$/.test(block.lines[0]!) && (next?.kind === "list" || next?.kind === "steps");
				return (
					<p key={i} className={`whitespace-pre-wrap ${label ? "-mb-1.5 font-semibold" : ""}`}>
						{lines(block.lines)}
					</p>
				);
			})}
		</div>
	);
}
