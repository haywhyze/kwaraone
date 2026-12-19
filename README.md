# KwaraOne

A resident in Tanke sees a pothole. They know where it is, but which office handles it? And how will they know whether anyone acted?

KwaraOne lets residents describe the problem in English, Nigerian Pidgin or Yorùbá. They can also [speak Yorùbá](#yoruba-voice) and hear the reply. It files the report, routes it to a demo officer, follows up if nobody acknowledges it and gives the resident a link to track the outcome.

**[Open KwaraOne](https://app.kwaraone.workers.dev/) · [View the report tracker](https://app.kwaraone.workers.dev/tracker) · [Explore the map](https://app.kwaraone.workers.dev/map)**

Kwara AI Summit 2.0 · Individual hackathon prototype · December 2026

**[How I built and tested KwaraOne with AI agents](docs/AI_ENGINEERING.md)** · [Replay a disputed repair](https://app.kwaraone.workers.dev/r/KW-8913/present) · [Reproduce a bug](docs/AI_ENGINEERING.md#the-yam-test)

## Try it without signing in

| Ask in chat | What to look for |
| --- | --- |
| “What’s happening with KW-90001?” | A dated status and a link to a [sample power report](https://app.kwaraone.workers.dev/r/KW-90001). |
| “How many reports for Ilorin South this week?” | Separate counts for reports filed and problems fixed, including older cases. Open the tracker to compare local governments. |
| “Who dey sell yam tubers near Ilorin?” | Nearby results with sample listings identified and dated. |

Use fictional examples only. Reports and evidence can appear publicly. Leave out personal details, identifiable people and private documents. This is a demonstration with simulated officer queues. Office names are directory leads, and filing here does not contact a government agency.

## Follow one problem from start to finish

[Replay the blocked drain in Tanke](https://app.kwaraone.workers.dev/r/KW-8913/present). Choose **Replay history** to see the recorded events, including an automatic reminder. This fictional case uses illustrations. On an open report, choose **Present** to let another resident scan the QR code and follow the same issue. [Two-minute walkthrough](docs/REPORT_DEMO.md)

1. **Resident** — Try “There's a big pothole on Tanke road.” This creates a demo report or joins a matching open issue nearby. Save the returned code and open the report link.
2. **Agent** — The model extracts a category, area and summary. A database function matches the location, selects an office, checks for duplicates and records the event. If the location is unclear, the assistant asks for a landmark.
3. **Follow-up** — New reports still waiting after two minutes become eligible for a reminder on the next scheduled check. Repeated checks cannot create duplicate reminders for the same chase.
4. **Officer** — In the [signed-in demo console](https://app.kwaraone.workers.dev/officer), an officer can edit a suggested progress update, write their own or mark the repair fixed with evidence. The officer decides what to publish.
5. **Resident** — The report page updates as events arrive. If the repair failed, the person who filed it can dispute the fix from the original browser and reopen the issue.

The same chat handles local journeys, market prices, service providers and public information. Coverage is strongest in Ilorin. The prototype mixes labelled sample records with dated public sources. Sample fares are illustrative, and published estimates can go stale. When a lookup has no answer, the assistant can log unmet demand for the [requests dashboard](https://app.kwaraone.workers.dev/demand).

## How I built and tested it with AI agents

My end-to-end check needed two phones. I filed a report on one, left the other untouched and waited for KwaraOne to chase the officer. Then I marked it fixed and checked that the resident saw the reply.

The [engineering story](docs/AI_ENGINEERING.md) traces the work I gave Claude Code and OpenAI Codex, the failures I checked and the decisions I made.

- **[The silent officer](docs/AI_ENGINEERING.md#the-silent-officer)** — A failed reminder, a two-phone check and a resident who challenged a repair.
- **[The yam test](docs/AI_ENGINEERING.md#the-yam-test)** — Two sample dates led to a false claim about farmers. Run the same five tests before and after the fix.
- **[When the best model heard a gown](docs/AI_ENGINEERING.md#when-the-best-model-heard-a-gown)** — A medicine request changed how residents review voice notes.

The [build log](BUILD_LOG.md) records the briefs, test phrases and results as they happened.

## Tools, APIs and data

- [Next.js](https://nextjs.org/), React, TypeScript and Tailwind CSS power the mobile interface. [Leaflet](https://leafletjs.com/) and React Leaflet display maps.
- [Anthropic](https://www.anthropic.com/) Claude uses the [job registry](src/lib/jobs.ts) and [agent tools](src/lib/agent/tools.ts) through the Anthropic SDK. [OpenRouter](https://openrouter.ai/) is an optional model gateway. Separate voice experiments used Gemini, Chirp, Whisper, ElevenLabs and FFmpeg.
- [Supabase](https://supabase.com/) provides Postgres, Realtime and media storage. The [report tools](src/lib/agent/report-tools.ts), [officer actions](src/lib/officer.ts) and [resident updates](src/lib/report-updates.ts) share a report history.
- [Cloudflare Workers](https://workers.cloudflare.com/) hosts the app through OpenNext and Wrangler. A [scheduled Worker](workers/cron) invokes the [follow-up handler](src/app/api/followups/run/route.ts).
- Map and road data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. [Extraction notes](supabase/seed/osm/README.md) describe the Overpass imports. [Seed files](supabase/seed) record sources, including public agency guides, NBS and Daily Trust.
- [Dependencies](package.json) and [locked versions](pnpm-lock.yaml) are included.

## Run locally

Use Node.js 24, pnpm and a separate Supabase project for testing.

1. Run `pnpm install` and `cp .env.example .env.local`. Set the Supabase URL, anonymous key and server-only service role key, plus an Anthropic API key. See [configuration notes](AGENTS.md) for the optional proxy, officer and provider passcodes, and scheduled jobs.
2. In a fresh Supabase SQL editor, apply the [migration files](supabase/migrations) in filename order, including **both** files starting with `20261218230000`. For the reporting demo load `areas.sql`, `places.sql`, `offices.sql` and `tracker_reports.sql` from [the seed directory](supabase/seed). For provider workflows also load [mini-app transitions](supabase/miniapps.sql) and the corresponding provider seeds.
3. Run `pnpm dev` and open [localhost:3000](http://localhost:3000). For a local Workers preview, configure the ignored `.dev.vars` file and run `pnpm run preview`. Keep secrets out of Git. Only the Supabase URL and anonymous key belong in the browser bundle.

### Yoruba voice

On the [live demo](https://app.kwaraone.workers.dev/), tap **Speak Yorùbá** and allow microphone access. Record up to 20 seconds, tap **Stop**, check names and details, then edit or discard the draft. Only **Send** passes the text to the existing chat tools. For a read-only example, try “Èló ni owó kẹ̀kẹ́ láti Tanke lọ sí Post Office?” A voice note requests automatic playback. Tap **Listen in Yorùbá** if the browser requires a tap. Select **Yorùbá** to type instead, or **Auto language** to switch back.

The [voice endpoint](src/app/api/voice/route.ts) sends audio to Gemini 3.8 Flash via OpenRouter. Gemini 3.8 Flash TTS speaks the answer. Tracking codes, links, sample labels, source details and the fare feedback prompt stay on screen. The app keeps recordings out of storage. A submitted report still follows the usual public reporting workflow. The full text, sources and dates stay on screen.

- Set a separate server-only `OPENROUTER_VOICE_API_KEY` in the ignored local environment or as a Worker secret. Without it the microphone stays hidden and typed chat still works. Use a spending cap for a public demo. The Worker limits voice requests to 12 per minute per IP at each Cloudflare location.
- The default speaker is **Achird**, voice G in our second blind listening test. Change `GEMINI_VOICE` in `.env.local` and restart locally, or update [the Worker configuration](wrangler.jsonc) and redeploy. No UI changes are required.

### Verify locally

These checks run without model credits or production database writes.

```bash
pnpm typecheck
pnpm lint
pnpm places:test
pnpm routes:test
pnpm roads:test
node --test scripts/harvest-label-test.ts scripts/report-progress-test.ts scripts/yoruba-test.ts
```

For deployment, supply the public Supabase build values locally and configure server secrets in Wrangler. Run `pnpm run deploy` for the app. The cron Worker has a separate deployment and uses the same cron secret. See [deployment notes](AGENTS.md).
