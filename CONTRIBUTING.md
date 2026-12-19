# Contributing to KwaraOne

> **Times today (Yusuf, 19 Dec 2026, WAT):** new features merge until 10:50, each only after Yusuf's go-ahead. 10:50 to 11:30: fixes and live checks only. Code freeze at 11:30: nothing merges or deploys after that. The demo reset (dry run, then `--apply`) runs after the last feature deploy, around 10:50.

## Branches and worktrees (rule from Yusuf, 19 Dec 2026)

1. Every session works on its own branch in its own git worktree. Never commit, merge or push to `main` from the shared checkout at `/Users/yusuf/Documents/dev/kwaraone`, and leave that checkout on `main` with no uncommitted work.
2. Only Codex merges into `main` and deploys to Cloudflare. Claude is no longer available. Codex handles release checks, the merge, deployment and live verification.
3. Deploy only the merged commit on `origin/main` from a separate worktree with a detached HEAD.

## How to start

From an existing KwaraOne checkout, replace `<name>` with the task name and run

```bash
git fetch origin
git worktree add ../kwaraone-<name> -b <name> origin/main
cd ../kwaraone-<name>
pnpm install
```

Copy `.env.local` and `.dev.vars` into the new worktree if you need to run the app (both are git-ignored; never commit them).

## When your branch is ready

1. Rebase on the latest `origin/main`, run `pnpm typecheck` and `pnpm lint`, and run your own test phrases.
2. Add one line to BUILD_LOG.md (time WAT, what changed, which agent, which test phrases passed or failed).
3. Push the branch (`git push -u origin <name>`) and note any migration. Other contributors send Codex the branch name, test results and migration details. Codex continues directly to the release checks for its own work.

## How Codex releases KwaraOne

1. Respect Yusuf's approvals and freezes. Before merging an app change, confirm typecheck, lint, the full test suite and the four live report checks below pass. Stop on failure.
2. Fetch the latest `origin/main` and merge the tested branch from a separate worktree. Push the merged commit to GitHub `main`. If the base changed, rebase and repeat the checks first.
3. For an app release, verify that `HEAD` matches the merged `origin/main` commit, then run `pnpm run deploy`. Apply any approved Supabase migration only after the code that uses it has merged and deployed.
4. Verify the change on the live site and report the commit, Worker version ID and test results to Yusuf.

## The 4 report phrases

- "Gutter for Tanke don block, water dey enter house"
- "pothole near Unity roundabout"
- "Light never show for 3 days for Gaa Akanbi"
- "Something dey wrong for my street" (expect a follow-up question)
