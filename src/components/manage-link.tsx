"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";

// Shown only when the browser holds the provider sign-in (the readable k1_mgr flag cookie,
// set beside the signed httpOnly provider cookie).
function readFlag(): string | null {
	const match = document.cookie.match(/(?:^|;\s*)k1_mgr=([^;]+)/);
	return match ? decodeURIComponent(match[1]!) : null;
}

export function ManageLink() {
	const miniapp = useSyncExternalStore(
		() => () => {},
		readFlag,
		() => null,
	);
	if (!miniapp) return null;
	return (
		<Link
			href={`/manage/${encodeURIComponent(miniapp)}`}
			className="flex h-11 items-center rounded-control bg-accent-soft px-3 text-sm font-medium text-accent-strong active:bg-line"
		>
			Manage
		</Link>
	);
}
