"use client";

import Link from "next/link";
import { useProfile } from "@/lib/auth/client";

/** The signed-in person's initial, or a person outline when signed out. Opens the sign-in page, which also shows the profile and Sign out. */
export function AccountAvatar() {
	const profile = useProfile();
	const initial = profile?.name.trim().charAt(0).toUpperCase();
	return (
		<Link href="/signin" aria-label={profile ? `Account: ${profile.name}` : "Sign in"} className="grid size-11 shrink-0 place-items-center rounded-full">
			<span className={`grid size-9 place-items-center rounded-full text-sm font-bold ${initial ? "bg-accent-soft text-accent-strong" : "bg-sunken text-ink-2"}`}>
				{initial || (
					<svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
						<circle cx="12" cy="8" r="4" />
						<path d="M4 21a8 8 0 0 1 16 0" />
					</svg>
				)}
			</span>
		</Link>
	);
}
