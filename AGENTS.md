# AGENTS.md

KwaraOne: one chat app for everyday life in Kwara State, Nigeria. People type in English or Nigerian Pidgin, and the agent routes them to a job. Voice notes and Yoruba come last, as an add-on. The centrepiece is the report loop: the agent files a report, routes it to the right officer, chases it and tells the resident when it's fixed.

## Stack

Next.js App Router, TypeScript (strict), Tailwind, Supabase Postgres + Realtime, Leaflet with OpenStreetMap tiles, Anthropic SDK with tool use and streaming. Deployed to Cloudflare Workers through the OpenNext adapter (@opennextjs/cloudflare) with Wrangler; code lives on GitHub main. The Workers free plan allows 10 ms of CPU per request, so keep server rendering light: pages are client components that fetch data, and route handlers mostly read and write.

App code lives under `src/`, so paths below such as `lib/jobs.ts` mean `src/lib/jobs.ts`.

## Rules for the product

- The agent never states a price, fare, name, address or phone number that didn't come from a tool result.
- No data: say so plainly and call log_demand.
- Every answer from data shows its source and the date it was checked.
- Sample rows carry isSample = true and show a visible "sample" tag.
- Reply in the language the person used once the voice add-on is in; until then, reply in plain English.
- Mobile first: design for a 360px wide phone screen.

## Rules for building

- A job is a config entry in lib/jobs.ts plus seed data. Do not build a new screen for a job unless the brief says so.
- Keep changes inside the files the brief names where possible.
- After each task: run typecheck and lint, commit with a clear message, and add one line to BUILD_LOG.md (time, brief name, what changed, which agent, which test phrases passed or failed).
- Do not add paid services or API keys beyond Supabase, Anthropic, Spitch and YarnGPT (the last two only for the voice brief, and YarnGPT only if its credits are topped up).

## Commands and setup notes

- `pnpm dev` local dev · `pnpm typecheck` · `pnpm lint` · `pnpm build` (Next build).
- `pnpm run preview` builds with OpenNext and runs it in the Workers runtime locally.
- `pnpm run deploy` builds and deploys to Cloudflare. Use `pnpm run deploy`, not `pnpm deploy` (that is a different pnpm command).
- Env: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY` (see `.env.example`). Put local values in `.env.local` (for `next dev` and builds) and `.dev.vars` (for `wrangler dev` / preview); both are git-ignored. In production, set the server secrets with `npx wrangler secret put <NAME>`.
- `SUPABASE_URL` and `SUPABASE_ANON_KEY` are inlined into the browser bundle at build time (next.config.ts `env`), so they must be in `.env.local` on the machine that runs `pnpm run deploy`. Never expose `SUPABASE_SERVICE_ROLE_KEY` or `ANTHROPIC_API_KEY` to the browser; only import `lib/supabase/admin.ts` and `lib/anthropic.ts` from server code.
- No Workers KV: no KV binding in wrangler.jsonc and no KV cache in open-next.config.ts. Data lives in Supabase.
