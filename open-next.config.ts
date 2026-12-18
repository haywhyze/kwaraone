import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// No incremental cache override: no Workers KV (data lives in Supabase).
export default defineCloudflareConfig({});
