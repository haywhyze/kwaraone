"use client";

import { useSyncExternalStore } from "react";
import { HeaderLink } from "@/components/ui";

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
	return <HeaderLink href={`/manage/${encodeURIComponent(miniapp)}`} icon="manage">Manage</HeaderLink>;
}
