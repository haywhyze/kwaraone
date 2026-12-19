# Who gets the last word on a repair?

[Five-slide PDF](KwaraOne.pdf) · [Open the app](https://app.kwaraone.workers.dev/) · [Tanke replay](https://app.kwaraone.workers.dev/r/KW-8913/present) · [Engineering evidence](../AI_ENGINEERING.md)

The [summit rules](https://join.kwara.ai/hackathon/) give impact and work with AI agents 25% each. Show what happens to a resident, then give the judges a test they could repeat. The times below are rehearsal targets. Use the stage manager’s actual limit.

## Before going on

- Project only the PDF and public demo. Silence notifications. Keep any signed-in officer session on a separate device off the projector.
- Open the resident chat on one phone and try the microphone. On a second device, open the sample case, tap **Replay history**, pause at event 4 and check **Next**. Practise returning to the PDF. The case is closed, so the audience can view it.
- Keep the offline replay ready. If the transcript stalls for five seconds, use the Pidgin example on slide 2. If the network drops, say “Here’s a recording of that same test.” The recording is about 51 seconds. For the short version, use **First fix** to skip ahead.
- Check the projector from the back row. Scan the last slide and play the Yorùbá answer once on the venue speakers. Use fictional details only.

## Three-minute run

### 0:00–0:25 · The shop

> When the office says a drain is clear, but water is still entering your shop, who gets the last word?

Pause. Look at the judges.

> Meet Halima, our fictional tailor in Tanke. KwaraOne helps her check fares and book artisans. Today, her fabric is soaked. Can that same chat get someone to follow up?

### 0:25–1:05 · The resident

> I built this for 34 tasks. Some use sample data. Halima types, “Gutter for our street for Tanke don block again.” Or she can speak Yorùbá.

Say **“Kòtò omi ti dí ní Tanke.”** Show the draft. Leave it unsent.

> Gemini once heard “gown” instead of “medicine.” That’s why she can edit before sending. She hears the reply in Yorùbá. Claude identifies the problem. KwaraOne routes it and sends a tracking link. Here’s a simulated office.

Switch to the prepared case **before showing slide 3**.

### 1:05–2:05 · The challenge

> The demo office went quiet. KwaraOne sent an automatic reminder. Halima didn’t have to ask again. Another neighbour reported the same drain. Two reports now share one issue.

Show events 4 and 5. Step to event 7 and stop.

> The officer cleared the inlet and marked the job fixed. Would you close this case?

Wait two beats. Tap **Next** once. Give the audience time to see the red screen.

> Halima wouldn’t. Water is still pooling outside. Her photo reopens the same case. Now the officer checks the outlet and finds a second blockage. Both neighbours received all five updates. Even after the second fix, anyone can see what went wrong the first time.

Show events 9 and 10. Return to slide 3. The 151 seconds measure an automatic reminder under a two-minute demo setting. They say nothing about how fast a public agency responds.

### 2:05–2:40 · How I tested the coding agents

> My best test was leaving a phone alone. Cloudflare had rejected the first scheduled call. Claude Code fixed the connection. I left the officer’s phone untouched and watched the reminder arrive.
>
> Then I caught sample yams described as real farmer posts. Codex traced it to two different dates. We made the sample flag decide the label. The same five tests went from one pass to five.

### 2:40–3:00 · The pilot

> I’m looking for one drainage team in Tanke. We’d track how quickly someone responds and ask residents which repairs held. The office can mark the job fixed. After the next rain, Halima should get the last word.

Stop. Keep the QR code visible. If invited, let a judge advance the replay from event 7 to event 8.

## If the chair gives you 90 seconds

Spend 13 seconds on the opening question, 15 on the draft, 30 on the evidence, 18 on testing and 14 on the pilot. Preload event 7. Drop the microphone and the second engineering example first. Keep the pause before event 8.

## What counts as a task?

The [job registry](../../src/lib/jobs.ts) at `99bdfc0` has 34 entries with a shape other than `soon`. That counts enabled workflows. It says nothing about verified providers, adoption or geographic coverage. If asked why start with drainage, say “One team can check every handoff, from the first voice note to the next rain. That gives us a way to measure whether follow-up helps.”

## Judge drill

Answer aloud before expanding each question. Aim for 25 seconds. Lead with the answer, give one observed result and name the limit.

<details>
<summary>Is KWEPA actually responding?</summary>

No. This is a simulated desk. The app recorded the timeline, including the reminder and dispute. I need a partner to verify routing and agree who owns each response.

</details>

<details>
<summary>What did the AI do that rules couldn’t?</summary>

Gemini transcribes speech and reads the answer. Claude interprets free-form requests and calls tools. Routing, permissions and reminder timing follow rules. The officer decides what to publish.

</details>

<details>
<summary>Why not use WhatsApp?</summary>

A message is a good start. Here, neighbours can follow one case, inspect the reminder, and see both the initial fix and the challenge. I’d compare outcomes against the team’s current process.

</details>

<details>
<summary>Who can reopen a report?</summary>

Only the filing browser can challenge the fix. Others can follow a public case. Losing that browser is a limitation. Account recovery and verified staff identities need work before wider use.

</details>

<details>
<summary>Does 151 seconds prove faster government service?</summary>

No. It measures a scheduled reminder after a two-minute demo threshold. A pilot needs agreed response times and a separate measure of whether repairs hold.

</details>

<details>
<summary>How reliable is Yorùbá speech?</summary>

I tested five clips from one speaker. With local context, Gemini scored 12.8% word error ignoring diacritics. It still mistook medicine for a gown. That’s why residents edit before sending. I’d test more speakers next.

</details>

<details>
<summary>How do you know the data is genuine?</summary>

The app distinguishes samples and sourced records. When I found sample yams described as real farmer posts, Codex fixed the label logic. The same five tests went from one passing to five.

</details>

<details>
<summary>Did you use the officer interface for this exact replay?</summary>

I tested the officer interface locally. For this live sample, I used the database’s officer action. Both resident sessions received five updates. The demo shows the public record.

</details>

<details>
<summary>What would you need before going live?</summary>

One participating team, verified staff access, rules for sensitive photos and a realistic follow-up interval. Start with one type of issue and measure missed reports and reopened cases.

</details>

<details>
<summary>Who confirmed the final repair?</summary>

The demo officer recorded the second fix. The resident can dispute it. Independent resident confirmation is what I’d add and measure in the pilot.

</details>
