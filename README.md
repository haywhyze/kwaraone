# KwaraOne

One chat app for everyday life in Kwara State, Nigeria. Next.js App Router on Cloudflare Workers (OpenNext), Supabase, Anthropic.

Live: https://kwaraone.elewu-adangba.workers.dev

```bash
pnpm install
cp .env.example .env.local   # fill in values; also copy them into .dev.vars
pnpm dev                     # local dev
pnpm run preview             # Workers runtime locally
pnpm run deploy              # deploy (not `pnpm deploy`)
```

See AGENTS.md for product and build rules, BUILD_LOG.md for history.
