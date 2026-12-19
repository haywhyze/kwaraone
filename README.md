[![KwaraOne — You report it. We follow up. A tailor’s shop on a rain-soaked street in Tanke.](docs/readme/kwaraone.jpg)](https://app.kwaraone.workers.dev/)

**KwaraOne** helps Kwara residents report a problem, track the response and challenge a failed repair. Type in English, Nigerian Pidgin or Yorùbá, or send a Yorùbá voice note. KwaraOne follows up if the office goes quiet.

**[Open app](https://app.kwaraone.workers.dev/)** · **[Replay demo](https://app.kwaraone.workers.dev/r/KW-8913/present)** · **[How I used AI](docs/AI_ENGINEERING.md)**

*Kwara AI Summit 2.0 · Individual prototype · Ilorin, Nigeria*

# The office says it’s fixed. Then it rains.

In this demo, two neighbours report a blocked drain outside a tailor’s shop in Tanke. The office clears the inlet. The next time it rains, water still pools at the door. Who gets the last word?

**[Open KW-8913](https://app.kwaraone.workers.dev/r/KW-8913/present)** and press **Replay history**. No account needed.

[![KwaraOne’s live demo showing two reports on one issue, the resident’s dispute evidence and the officer’s second repair. Open the case to replay it.](docs/readme/tanke-report.png)](https://app.kwaraone.workers.dev/r/KW-8913/present)

*Actual app screen. The case, illustrations and officer actions are simulated. KwaraOne does not contact a government agency.*

**Short on time?** In the live view, scroll down to the earlier **Officer marked it fixed** entry. Select it, then tap **Next**. The resident reopens the case. The first repair stays on the record.

- **Two reports, one issue.** A neighbour joined by QR code. Tapping twice left the count at two.
- **One automatic reminder.** The office had two minutes to respond. The next scheduled check sent a reminder 31 seconds later.
- **Five updates to both residents.** Each saw the dispute and the second repair. The final status records the officer’s decision. The original filer can still challenge it.

[Resident’s view](https://app.kwaraone.workers.dev/r/KW-8913) · [Public tracker](https://app.kwaraone.workers.dev/tracker) · [Two-phone walkthrough](docs/REPORT_DEMO.md)

## Try three questions

These [chat examples](https://app.kwaraone.workers.dev/) leave the public report history untouched.

**“What happened to report KW-8913?”**<br>
Check the answer against the timeline above.

**“Who dey sell yam tubers near Ilorin?”**<br>
Look for the sample badge and date. This question exposed a false claim about real farmers.

**“Èló ni owó kẹ̀kẹ́ láti Tanke lọ sí Post Office?”**<br>
Ask how much a keke ride costs. Listen for the fare and open the route on the [map](https://app.kwaraone.workers.dev/map). The screen keeps the source, date and sample label.

Tap **Use my location** for a single trip and type just a destination such as “Tanke”. The phone finds a named pickup within a 1.5 km walk on mapped paths. Only the stop name and walking distance go to chat. You can remove the pickup or type both places instead. The map includes the walk, and the total time includes it too.

Trips default to shared cabs and kekes. Ask for a charter or an okada explicitly. On sample shared rides, change at the first of [20 major stops](src/lib/shared-rides.ts) on your route or the first mapped pickup or junction at or beyond 5 km, whichever comes first. Fares and boarding time restart with each ride. Confirm stops and fares with the driver.

The chat model reads every message before a lookup, including short trips and follow-ups. For directions it supplies the place names to the fare tool. The planner checks them against the resident’s words and the local data, then calculates the trip.

### Yoruba voice

Tap **Speak Yorùbá**, record up to 20 seconds and tap **Stop**. Correct a place name or discard the draft. Only **Send** passes the text to chat. If audio doesn’t start automatically, tap **Listen in Yorùbá**. You can also select **Yorùbá** and type.

Use fictional details for any new report. Its summary, location and evidence can appear publicly. Leave out faces, personal details and private documents.

## How I built and tested it with AI agents

My most useful test involved two phones. I filed a report on one, left the officer’s phone alone and waited. Would KwaraOne chase the office without another message from me?

| Agent task | What testing changed |
| --- | --- |
| **Claude Code** built the reporting workflow and reminder. | The scheduler’s first live call failed. A service binding fixed it. I [checked both phones](docs/AI_ENGINEERING.md#the-silent-officer) through the officer’s reply. |
| **Codex** traced the yam listing error. | Different dates fooled the label logic. Grouping by sample status took the same tests from **1/5 to 5/5**. [Reproduce both runs](docs/AI_ENGINEERING.md#the-yam-test). |
| **Codex** compared five speech setups on my recordings. | The best setup heard a gown instead of medicine. I kept transcript review before sending and chose the speaker in [two blind listening rounds](docs/AI_ENGINEERING.md#when-the-best-model-heard-a-gown). |

[Read the engineering story](docs/AI_ENGINEERING.md) · [Inspect the build log](BUILD_LOG.md) · [See the instructions I gave the agents](AGENTS.md)

## What happens after Send

1. **Understand the request.** Claude uses the [job registry](src/lib/jobs.ts) and [tools](src/lib/agent/tools.ts). For a report it extracts the problem, area and summary. If the location is unclear, it asks for a landmark.
2. **Route and record.** [Postgres](supabase/migrations) matches the area and category to an office, checks for an existing issue and records the events. [The public timeline](src/lib/report-updates.ts) leaves out raw messages and browser sessions.
3. **Follow up.** A [scheduled Cloudflare Worker](workers/cron) checks for overdue cases every minute. A dispute starts a new reminder cycle. Each cycle allows one reminder.
4. **Keep people in control.** An officer decides which updates to publish in the [demo console](https://app.kwaraone.workers.dev/officer). Supabase Realtime signals changes. Only someone who filed the report can dispute it from their original browser.

## What a pilot would test

The [job registry](src/lib/jobs.ts) lists 24 enabled workflows, including fares, market prices and artisan bookings. Another 35 are marked as coming soon. Coverage is strongest in Ilorin. Sample listings and fares are illustrative. Published estimates have dates and can go stale. Missing answers can surface on the [requests dashboard](https://app.kwaraone.workers.dev/demand).

For a pilot, I’d start with one office and one neighbourhood. We’d agree on a reminder interval, verify routing and test Yorùbá with more speakers. I’d measure time to first response, how often cases reopen and how many repairs residents confirm after the next rain.

## Run locally

<details>
<summary><strong>Set up the reporting demo</strong> · Node.js 24, pnpm and a fresh Supabase project</summary>

```bash
pnpm install
cp .env.example .env.local
```

1. Fill in `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and `ANTHROPIC_API_KEY`. Choose a local `OFFICER_PASSCODE` for the officer console. Keep the service role key, model keys and passcodes server-side.
2. In the Supabase SQL editor, apply the [migrations](supabase/migrations) in filename order, including both files starting with `20261218230000`. Then run [areas](supabase/seed/areas.sql), [places](supabase/seed/places.sql), [offices](supabase/seed/offices.sql) and [sample reports](supabase/seed/tracker_reports.sql). KW-8913 is hosted demo history. Try KW-90001 in a fresh seed.
3. Run `pnpm dev` and open [localhost:3000](http://localhost:3000). To test a new report, try “There's a big pothole on Tanke road.” Open [the local officer console](http://localhost:3000/officer) in another browser and select the office on the receipt.

For other workflows, load the matching [seeds](supabase/seed). Provider workflows also need [mini-app transitions](supabase/miniapps.sql). Production uses Claude Sonnet 5.5 directly through Anthropic for chat, letters, tracker summaries and officer suggestions. See [configuration notes](AGENTS.md) for the optional OpenRouter chat gateway.

</details>

<details>
<summary><strong>Enable speech and scheduled follow-ups</strong></summary>

- The [voice endpoint](src/app/api/voice/route.ts) sends recordings to Gemini 3.8 Flash via OpenRouter. KwaraOne does not store the recordings. Gemini 3.8 Flash TTS speaks the answer. Set a separate server-only `OPENROUTER_VOICE_API_KEY` with a spending cap. Without it the microphone stays hidden. The default `GEMINI_VOICE` is Achird. The [Worker configuration](wrangler.jsonc) limits voice requests to 12 per minute per IP at each Cloudflare location.
- For local Workers preview, put development values in the ignored `.dev.vars` file and run `pnpm run preview`. For deployment, supply the public Supabase build values in `.env.local` and configure server secrets in Wrangler. Run `pnpm run deploy` for the app.
- Deploy [app-cron](workers/cron) separately with the same `CRON_SECRET` as the app. The [follow-up handler](src/app/api/followups/run/route.ts) defaults to 2,880 minutes. The hosted demo overrides `FOLLOWUP_MINUTES` to 2.

</details>

<details>
<summary><strong>Run the checks</strong> · No model credits or production writes</summary>

```bash
pnpm typecheck
pnpm lint
pnpm places:test
pnpm routes:test
pnpm roads:test
node --test scripts/chat-flow-test.ts scripts/harvest-label-test.ts scripts/report-progress-test.ts scripts/yoruba-test.ts
```

Separate [database tests](supabase/tests) cover permissions, evidence, reminders and followers. Use your test project.

</details>

## Tools and credits

- **Interface** · Next.js, React, TypeScript, Tailwind CSS, Leaflet and React Leaflet. [Dependencies](package.json) and [locked versions](pnpm-lock.yaml).
- **Services** · Anthropic SDK, OpenRouter, Gemini, Supabase Postgres, Realtime and Storage, Cloudflare Workers, OpenNext and Wrangler. [Voice experiments](scripts/voice-benchmark.ts) also used Chirp, Whisper, ElevenLabs and FFmpeg.
- **Data** · Map and road data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. [Extraction notes](supabase/seed/osm/README.md) and [seed sources](supabase/seed) include public agency guides, NBS and Daily Trust.
- **Artwork** · The Tanke illustrations were generated with OpenAI’s image tool for KwaraOne’s *The Next Rain*. The cover uses the project logo, [DM Sans](public/type/DM-Sans-LICENSE.txt) and [Fraunces](public/type/Fraunces-LICENSE.txt).
