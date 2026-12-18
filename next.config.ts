import type { NextConfig } from "next";

// Public Supabase values the browser client needs, inlined at build time.
// Only set when present, so server code can still read them from runtime env.
const publicEnv: Record<string, string> = {};
for (const name of ["SUPABASE_URL", "SUPABASE_ANON_KEY"]) {
	const value = process.env[name];
	if (value) publicEnv[name] = value;
}

const nextConfig: NextConfig = {
	images: {
		unoptimized: true,
	},
	env: publicEnv,
};

export default nextConfig;

// Enable calling `getCloudflareContext()` in `next dev`.
// See https://opennext.js.org/cloudflare/bindings#local-access-to-bindings.
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
initOpenNextCloudflareForDev();
