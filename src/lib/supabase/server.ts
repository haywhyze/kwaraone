import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { requireEnv } from "@/lib/env";

// Per-request client for route handlers and server code; acts as the signed-in user (anon key + cookies).
export async function createSupabaseServerClient() {
	const cookieStore = await cookies();

	return createServerClient(
		requireEnv("SUPABASE_URL", process.env.SUPABASE_URL),
		requireEnv("SUPABASE_ANON_KEY", process.env.SUPABASE_ANON_KEY),
		{
			cookies: {
				getAll() {
					return cookieStore.getAll();
				},
				setAll(cookiesToSet) {
					try {
						for (const { name, value, options } of cookiesToSet) {
							cookieStore.set(name, value, options);
						}
					} catch {
						// Called from a Server Component, where cookies are read-only. Safe to ignore.
					}
				},
			},
		},
	);
}
