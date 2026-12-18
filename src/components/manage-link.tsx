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
			className="rounded-full border border-green-700/30 px-3 py-1.5 text-sm font-medium text-green-800 active:bg-green-50"
		>
			Manage
		</Link>
	);
}
