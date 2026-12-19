# AGENTS.md

> **Branches and worktrees first:** every session (Claude or Codex) works on its own branch in its own git worktree, never on `main` in the shared checkout. Only the Claude Code session "KwaraOne app setup and deployment" merges into `main` and deploys. Read [CONTRIBUTING.md](CONTRIBUTING.md) before you start.

KwaraOne: one chat app for everyday life in Kwara State, Nigeria. People type in English or Nigerian Pidgin, and the agent routes them to a job. Voice notes and Yoruba come last, as an add-on. The centrepiece is the report loop: the agent files a report, routes it to the right officer, chases it and tells the resident when it's fixed.

## Stack

Next.js App Router, TypeScript (strict), Tailwind, Supabase Postgres + Realtime, Leaflet with OpenStreetMap tiles, Anthropic SDK with tool use and streaming. Deployed to Cloudflare Workers through the OpenNext adapter (@opennextjs/cloudflare) with Wrangler; code lives on GitHub main. The Workers free plan allows 10 ms of CPU per request, so keep server rendering light: pages are client components that fetch data, and route handlers mostly read and write.

## Rules for the product

- The agent never states a price, fare, name, address or phone number that didn't come from a tool result.
- No data: say so plainly and call log_demand.
- Every answer from data shows its source and the date it was checked.
- Sample rows carry isSample = true and show a visible "sample" tag.
- Reply in the language the person used once the voice add-on is in; until then, reply in plain English.
- Mobile first: design for a 360px wide phone screen.

Codex runs all checks in the task worktree, pushes only the task branch, reports readiness and stops. Do not apply database changes before the code using them has merged.

## Rules for building

- Source lives under src/: a path in a brief such as lib/jobs.ts or app/api/chat/route.ts means src/lib/jobs.ts or src/app/api/chat/route.ts. The Cloudflare Worker is named app.
- A job is a config entry in lib/jobs.ts plus seed data. Do not build a new screen for a job unless the brief says so.
- Keep changes inside the files the brief names where possible.
- After each task: run typecheck and lint, commit with a clear message, and add one line to BUILD_LOG.md (time, brief name, what changed, which agent, which test phrases passed or failed).
- Do not add paid services or API keys beyond Supabase, Anthropic, Spitch and YarnGPT (the last two only for the voice brief, and YarnGPT only if its credits are topped up).

## Commands and setup notes

- `pnpm dev` local dev · `pnpm typecheck` · `pnpm lint` · `pnpm build` (Next build).
- `pnpm run preview` builds with OpenNext and runs it in the Workers runtime locally.
- `pnpm run deploy` builds and deploys to Cloudflare. Use `pnpm run deploy`, not `pnpm deploy` (that is a different pnpm command).
- Env: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY`, plus optional `MODEL`, `ANTHROPIC_MODEL`, `LLM_BASE_URL` and `OPENROUTER_API_KEY` (see `.env.example`). With `LLM_BASE_URL` + `OPENROUTER_API_KEY` set, the agent uses that Anthropic-compatible endpoint first (model `MODEL`, default anthropic/claude-haiku-5.5) and falls back to Anthropic directly (`ANTHROPIC_API_KEY`, model `ANTHROPIC_MODEL`, default claude-sonnet-5-5) when the proxy is out of credit, rejects its key or is rate-limited. With only `ANTHROPIC_API_KEY`, `MODEL` applies to Anthropic (default claude-sonnet-5-5). Switching provider is an env change only (`src/lib/llm.ts`). `LLM_BASE_URL` and `MODEL` are plain `vars` in wrangler.jsonc; keys are Wrangler secrets. Never put a key in code, README or git.
- Put local values in `.env.local` (for `next dev` and builds) and `.dev.vars` (for `wrangler dev` / preview); both are git-ignored. In production, set the server secrets with `npx wrangler secret put <NAME>`.
- `SUPABASE_URL` and `SUPABASE_ANON_KEY` are inlined into the browser bundle at build time (next.config.ts `env`), so they must be in `.env.local` on the machine that runs `pnpm run deploy`. Never expose `SUPABASE_SERVICE_ROLE_KEY` or `ANTHROPIC_API_KEY` to the browser; only import `lib/supabase/admin.ts` and `lib/llm.ts` from server code.
- Schema changes go in `supabase/migrations/` and are applied to the Supabase project.
- Mini apps (system design §18): a mini app is an entry in `src/lib/miniapps.ts` plus seed providers. After adding one or changing its workflow, run `pnpm miniapps:sql` and apply `supabase/miniapps.sql` to Supabase: `move_request()` only allows moves in `miniapp_transitions`. `supabase/tests/miniapp_demo_test.sql` checks the workflow end to end (run it in the SQL editor). Artisans (`artisan`): 30 sample artisans in `supabase/seed/artisans.sql`, named tools in `src/lib/miniapp/artisan-tools.ts`, reviews through `review_request()`, and `supabase/tests/artisan_test.sql` (rolls itself back).
- Provider sign-in uses the Wrangler secret `PROVIDER_DEMO_PASSCODE` (also the key that signs the provider cookie). Officer sign-in at `/officer` uses the Wrangler secret `OFFICER_PASSCODE` the same way.
- Follow-ups: `/api/followups/run` takes an `x-cron-secret: $CRON_SECRET` header (or `Authorization: Bearer`), a provider cookie or an officer cookie. It nudges stuck mini-app requests and chases reports still 'new'. `FOLLOWUP_MINUTES` defaults to 2880; wrangler.jsonc sets 2 for the demo. The clock is a second Worker, `app-cron` in `workers/cron` (Cron Trigger every minute, calling the app through a service binding, since a Worker cannot fetch another Worker on the same account by its workers.dev URL): deploy it with `npx wrangler deploy` from that folder and give it the same `CRON_SECRET` with `npx wrangler secret put CRON_SECRET`.
- No Workers KV: no KV binding in wrangler.jsonc and no KV cache in open-next.config.ts. Data lives in Supabase.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
