"use client";

import { createBrowserClient } from "@supabase/ssr";
import { requireEnv } from "@/lib/env";

// SUPABASE_URL and SUPABASE_ANON_KEY are inlined at build time via next.config.ts `env`.
export function createSupabaseBrowserClient() {
	return createBrowserClient(
		requireEnv("SUPABASE_URL", process.env.SUPABASE_URL),
		requireEnv("SUPABASE_ANON_KEY", process.env.SUPABASE_ANON_KEY),
	);
}
