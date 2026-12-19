"use client";

import Link from "next/link";
import { SignInForm, VerifiedBadge } from "@/components/sign-in";
import { AppHeader, HeaderLink } from "@/components/ui";
import { signOut, useProfile } from "@/lib/auth/client";

// Demo sign-in page. The chat links here when someone asks to post or review while signed out.
export default function SignInPage() {
	const profile = useProfile();
	return (
		<div className="min-h-dvh bg-paper">
			<AppHeader>
				<HeaderLink href="/board">Board</HeaderLink>
				<HeaderLink href="/">Chat</HeaderLink>
			</AppHeader>
			<main className="mx-auto w-full max-w-xl px-4 py-6">
				<div className="rounded-bubble border border-line bg-surface p-4">
					{profile ? (
						<div data-signed-in>
							<p className="text-lg font-bold text-ink">You&apos;re signed in</p>
							<p className="mt-2 text-base font-semibold break-words text-ink">{profile.name}</p>
							<p className="text-sm text-ink-3">{profile.area}</p>
							<p className="mt-1">
								<VerifiedBadge />
							</p>
							<p className="mt-3 text-sm text-ink-3">Your posts, comments and reviews show this name and area. Your phone number stays on this device.</p>
							<div className="mt-4 flex flex-wrap gap-2">
								<Link href="/" className="grid min-h-11 flex-1 place-items-center rounded-control bg-accent px-3 text-sm font-semibold text-white">
									Back to chat
								</Link>
								<Link href={`/board?area=${encodeURIComponent(profile.area)}`} className="grid min-h-11 flex-1 place-items-center rounded-control border border-line px-3 text-sm font-semibold text-ink-2">
									Open my board
								</Link>
							</div>
							<button type="button" data-signout onClick={() => void signOut()} className="mt-2 min-h-11 w-full rounded-control border border-line text-sm font-semibold text-ink-2">
								Sign out
							</button>
						</div>
					) : (
						<SignInForm onDone={() => undefined} />
					)}
				</div>
			</main>
		</div>
	);
}
