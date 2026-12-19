"use client";

import { useCallback, useEffect, useState } from "react";
import type { FlaggedPost } from "@/lib/board";

/** Officer view: neighbourhood board posts that residents flagged. Hidden from the board until reviewed. */
export function BoardQueue() {
	const [posts, setPosts] = useState<FlaggedPost[]>([]);
	const fetchPosts = useCallback(
		() =>
			fetch("/api/board/queue", { cache: "no-store" })
				.then((r) => (r.ok ? (r.json() as Promise<{ posts: FlaggedPost[] }>) : null))
				.catch(() => null),
		[],
	);
	const load = useCallback(() => fetchPosts().then((data) => data && setPosts(data.posts)), [fetchPosts]);
	useEffect(() => {
		let live = true;
		void fetchPosts().then((data) => live && data && setPosts(data.posts));
		return () => {
			live = false;
		};
	}, [fetchPosts]);
	const decide = async (id: string, decision: "restore" | "remove") => {
		await fetch("/api/board/queue", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, decision }) }).catch(() => null);
		void load();
	};
	if (posts.length === 0) return null;
	return (
		<section data-board-queue className="mt-6 rounded-bubble border border-line bg-surface p-4">
			<h2 className="text-base font-bold text-ink">Flagged board posts ({posts.length})</h2>
			<p className="mt-1 text-sm text-ink-3">Residents flagged these. They stay hidden from the neighbourhood board until you decide.</p>
			<ul className="mt-3 space-y-3">
				{posts.map((p) => (
					<li key={p.id} className="rounded-control bg-sunken p-3">
						<p className="text-xs text-ink-3">
							{p.area} · {p.author} · {p.kind}
						</p>
						<p className="mt-1 text-sm break-words text-ink">{p.body}</p>
						<div className="mt-2 flex gap-2">
							<button type="button" data-restore onClick={() => void decide(p.id, "restore")} className="min-h-11 flex-1 rounded-control border border-line bg-surface text-sm font-semibold text-ink-2">
								Put back
							</button>
							<button type="button" data-remove onClick={() => void decide(p.id, "remove")} className="min-h-11 flex-1 rounded-control bg-danger-soft text-sm font-semibold text-danger">
								Keep hidden
							</button>
						</div>
					</li>
				))}
			</ul>
		</section>
	);
}
