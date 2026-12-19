# Publishing KwaraOne for judging

Keep the development repository private. Its older commits, branches and screenshots contain details removed from the current files. Making that repository public would expose them. Use a fresh repository for the release, with no imported issues, build logs from CI, pull requests, tags or private branches.

## 1. Protect the demo first

The designated KwaraOne Claude session merges and deploys. No schema migration is required. Before any data maintenance, verify these checks on the deployed version using a fictional booking.

- The booking browser and assigned provider can read the timeline. A signed-out browser and an unrelated resident receive the same 404 as for an unknown reference. Keep booking references and credentials out of screenshots.
- The [Tanke presentation](https://app.kwaraone.workers.dev/r/KW-8913/present) works signed out. Check ten moments, the actual reminder at 2m 31s, the first repair, the resident's dispute and the second repair. Verify all three illustrations load. The resident view keeps the reply timestamps and omits private chat text.
- Review provider access separately. Keep the shared provider and officer passcodes private. Use only fictional records on a demo desk. Quarantine any unverified booking from a shared demonstration until its owner has reviewed it.

## 2. Label only reviewed test data

Use [publication.sql](../supabase/maintenance/publication.sql) in a quiet window after deployment. Keep a private recovery snapshot. Run the whole file together. It briefly locks the affected tables and ends in `rollback;`. A busy table or a changed replay stops the run. Roll back an aborted transaction before retrying.

The first reviewed set had seven reports and two posted listings. The script marks those matches as samples and replaces the test contact labels. It leaves bookings, demand, attachments and event history intact. The booking fix isolates old links without erasing records. It compares the full Tanke report, events, private filings and followers inside the transaction.

Review every discrepancy or remaining unreviewed count privately. Never widen the filter to a date range. After approval, the designated operator can change only the final statement to `commit;` in a private copy and run it once. Repeat the rollback preview and expect zero new matches. Check the sample tags, resident view and replay again. Never use `demo:reset` for publication. It removes resident activity in bulk and belongs on a disposable database.

## 3. Build the judge copy

Start from a clean, full worktree at the approved merged revision. Review the source index and run the tests. A skipped credential comparison needs a separate check in a trusted environment. Keep secrets out of the export.

```bash
node scripts/publication-check.mjs
node --test scripts/publication-test.mjs scripts/report-progress-test.ts scripts/harvest-label-test.ts
python3 scripts/export-public.py OWNER/REPOSITORY
```

Replace `OWNER/REPOSITORY` with the actual GitHub destination. The exporter creates a fresh local repository under the ignored `.local-audit/` directory, with one `public-release` branch and no remote. It preserves the commit graph, dates and AI co-author credits, masks contributor metadata and test details, and omits two booking screenshots throughout history. A final commit records the edits and relinks the [engineering evidence](AI_ENGINEERING.md). Historical links and abbreviated IDs in development notes may still refer to private revisions.

Clone the printed location into a new review directory. Run these checks in the clone so no private Git objects or refs are available.

```bash
git clone --no-local "$RELEASE_PATH" .local-audit/judge-review
cd .local-audit/judge-review
git fsck --full
node scripts/publication-check.mjs --history
gitleaks git --no-banner --redact=100 --log-opts="--all -m" .
```

Review the remaining images and any newly added material. Check all seven evidence links against the new history. Run the exact before-and-after command in the engineering notes. The yam test must show **1 of 5 passing before the fix and 5 of 5 after**.

## 4. Release gate

After the owner's approval, publish only the reviewed branch from the disconnected release repository to the empty destination. Never mirror or force-push development history. Verify the public repository, links, images, demo and replay in a signed-out browser before submission. Keep the original private repository as the provenance record.
