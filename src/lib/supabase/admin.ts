import "server-only";

import { createClient } from "@supabase/supabase-js";
import { requireEnv } from "@/lib/env";

// Service-role client: bypasses row-level security. Server code only, never per-user reads.
export function createSupabaseAdminClient() {
	return createClient(
		requireEnv("SUPABASE_URL", process.env.SUPABASE_URL),
		requireEnv("SUPABASE_SERVICE_ROLE_KEY", process.env.SUPABASE_SERVICE_ROLE_KEY),
		{ auth: { persistSession: false, autoRefreshToken: false } },
	);
}
