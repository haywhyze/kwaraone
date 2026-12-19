# Contributing to KwaraOne

## Branches and worktrees (rule from Yusuf, 19 Dec 2026)

1. Every session, Claude or Codex, works on its own branch in its own git worktree. Never commit, merge or push to `main` from the shared checkout, and leave that checkout on `main` with no uncommitted work.
2. Only the Claude Code session "KwaraOne app setup and deployment" merges into `main` and deploys. It does that after typecheck, lint and tests pass, and after the 4 report phrases pass on the live site.
3. Don't run `pnpm run deploy` from a branch.

## How to start

Create the task worktree alongside the project from an existing worktree. Leave the shared main checkout untouched.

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
3. Push the branch (`git push -u origin <name>`) and tell the merging session the branch name. Say whether it has a migration: only the designated session may apply it after its code has merged.

## The 4 report phrases

- "Gutter for Tanke don block, water dey enter house"
- "pothole near Unity roundabout"
- "Light never show for 3 days for Gaa Akanbi"
- "Something dey wrong for my street" (expect a follow-up question)
