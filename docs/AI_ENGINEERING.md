# How I built KwaraOne with AI agents

**Kwara AI Summit 2.0 · 18–19 December 2026 · Individual build**

I tested KwaraOne with two phones. The most important part was leaving the officer’s phone untouched.

A resident who reports a blocked drain should be able to put their phone away. **Who follows up if nobody answers?**

[Replay the Tanke case](https://app.kwaraone.workers.dev/r/KW-8913/present) · [Reproduce a bug](#the-yam-test) · [See the build log](../BUILD_LOG.md)

I asked **Claude Code** to build the first chat, reporting workflow and scheduled follow-up. **OpenAI Codex** investigated failures, compared speech models and extended the reporting workflow. I set the [ground rules](../AGENTS.md), supplied local examples and decided what to ship.

Inside the app, Claude selects tools and drafts replies. Gemini handles Yorùbá speech. A [scheduled Worker](../workers/cron/index.ts) checks for overdue reports every minute, even when the chat is closed.

## The silent officer

**18 December.** I asked for a report that could reach an officer, trigger a reminder and bring the answer back to the resident. The first deployed scheduler hit Cloudflare error 1042 when it called the app by URL. Claude Code [switched the call to a service binding](https://github.com/haywhyze/kwaraone/commit/d485475774729dd7677f6f1ad15de13338c3010c). A Pidgin test report then got its reminder after about 160 seconds.

I [checked the full loop on two phones](https://github.com/haywhyze/kwaraone/commit/81001b1c687c33225d0b89da64a6b43f5d39b47c). The report reached the officer. The reminder appeared. I tapped **Mark fixed** and saw the reply on the resident’s phone.

**19 December.** What if the officer is wrong? Codex built [disputes with evidence](https://github.com/haywhyze/kwaraone/commit/f4a0ad305259a7f97d075fe4986207871d7fcb8c). We also replaced five prescribed stages with [editable updates](https://github.com/haywhyze/kwaraone/commit/74335a938eeb3e5c634c68c3f4320f84e7b5510c). An officer can describe clearing an inlet, then checking an outlet downstream. The officer chooses what to publish.

> **Try it.** Open [KW-8913](https://app.kwaraone.workers.dev/r/KW-8913/present), choose **Replay history** and pause at the first fix. Step forward once. The resident’s evidence reopens the case, and the original repair stays on the record.

In that live rehearsal, two reports shared one issue. A repeat tap left the count at two. The scheduled reminder arrived after **151 seconds**. Both resident sessions received five updates through the second repair. A bystander could read the public history but could neither dispute the fix nor read private feeds.

This case used illustrations and a simulated office. We tested the officer interface locally and used the database’s officer action for the live replay. The final status records the officer’s decision. Independent confirmation by a resident is still an open question for a pilot.

## The yam test

> Who dey sell yam tubers near Ilorin?

Every listing in one search was a sample. The answer still claimed that “the others were posted by farmers on KwaraOne”.

I asked Codex to fix the harvest listing. It traced the claim to **our own code**. A function compared finished labels. Two sample records written on different days produced different strings, so the function assumed the results mixed samples with farmer posts.

The fix was to check `is_sample` first and use dates only to find the latest entry in each group. Codex [changed the grouping and added five tests](https://github.com/haywhyze/kwaraone/commit/e5b1f5477f8c28e545cb68f736ee958343cfd194).

| Same five tests | Passed | Failed |
| --- | ---: | ---: |
| Previous implementation | 1 | 4 |
| Corrected implementation | 5 | 0 |

The live Pidgin search then showed a sample badge and one dated sample line on a 360px screen. Farmer-only and mixed results were checked offline.

<details>
<summary>Run the same tests against both revisions</summary>

From a full Git checkout with Node.js 24 and Python 3, run this in the repository root. It uses a temporary directory and leaves your checkout unchanged. The first run should fail four tests.

```bash
python3 - <<'PY'
from pathlib import Path
from subprocess import check_output, run
from tempfile import TemporaryDirectory

fix = "e5b1f54"
suite = "scripts/harvest-label-test.ts"
with TemporaryDirectory() as folder:
    for version in [fix + "^", fix]:
        print("Testing", version, flush=True)
        for revision, path in [(version, "src/lib/sample-label.ts"), (fix, suite)]:
            target = Path(folder) / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(check_output(["git", "show", revision + ":" + path]))
        run(["node", "--test", suite], cwd=folder, check=version == fix)
PY
```

</details>

## When the best model heard a gown

I asked Codex to run the same five recordings through five transcription setups. They came from one speaker. I wanted to know whether a resident could trust the transcript enough to send it.

| Setup | Word error rate, ignoring diacritics |
| --- | ---: |
| Gemini 3.8 Flash with Kwara place names and vocabulary | 12.8% |
| ElevenLabs Scribe V2 | 34.0% |
| Google Chirp 3 | 57.4% |
| Whisper Large V3 and V3 Turbo, tested separately | 91.5% each |

Gemini captured the pothole, rice and fare requests. It confused medicine with a gown and lost “morning” from a booking request. Removing diacritics can hide meaning in Yorùbá, and only Gemini received the Kwara vocabulary. These scores helped me choose a prototype setup. A wider test needs more speakers and unscripted requests.

**My decision was to make every transcript an editable draft.** A resident can correct or discard it. Only **Send** passes the text to chat.

For playback, I listened without seeing model names. Voice A pronounced Tanke as “Tank”. I gave it 6/10. Voice B scored 8/10, but the accent still sounded off. I asked for a second round with an Ilorin accent prompt and a two-syllable pronunciation hint. After a second listener and I compared the results, I chose [G (Achird)](https://github.com/haywhyze/kwaraone/commit/6362b2e2e6ecbf0c02fcd81ac0e038d7319f563a). I kept the [speaker configurable](../wrangler.jsonc) so I could change it after more listening tests.

My instruction for playback was explicit.

> Only KwaraOne’s answer to the resident, without metadata

A live check caught a Yorùbá sample notice and timestamp slipping into the audio. Codex [turned that response into a regression test](https://github.com/haywhyze/kwaraone/commit/f70b54c83d8a54a6485e22bfc6e1d9d2d2969788). The next live check kept the repair update in speech and the reference details on screen.

[Transcription experiment](../scripts/voice-benchmark.ts) · [Blind listening experiment](../scripts/voice-output-benchmark.ts) · [Voice tests](../scripts/yoruba-test.ts)

## Check the work

With Node.js 24 and project dependencies installed, run these checks offline. They cover attribution, report history and voice handling. They do not call a model or modify a database.

```bash
node --test scripts/harvest-label-test.ts scripts/report-progress-test.ts scripts/yoruba-test.ts
```

The [report lifecycle](../supabase/tests/report_lifecycle_test.sql) and [follower permissions](../supabase/tests/report_followers_test.sql) have separate database tests. The [build log](../BUILD_LOG.md) records the phrases, failures and live checks. The original voice recordings stay private.
