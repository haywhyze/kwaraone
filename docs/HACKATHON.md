# KwaraOne · Hackathon work tracker

**Saturday 19 December 2026 · All times WAT · Submission closes at 13:20.**

[Replay the live Tanke demo](https://app.kwaraone.workers.dev/r/KW-8913/present) · [Two-minute run](REPORT_DEMO.md) · [AI engineering story](AI_ENGINEERING.md) · [Build log](../BUILD_LOG.md) · [Demo](https://app.kwaraone.workers.dev/) · [Judging criteria](https://join.kwara.ai/hackathon/)

**Next work:** Rehearse the Yoruba report on a physical phone and practise the [20-second engineering answer](REPORT_DEMO.md#if-judges-ask-how-i-checked-the-coding-agents). Protect time for the publication audit and submission even if voice needs more tuning.

## Priorities

| # | Work | Judging benefit | Status | Next action |
|---|---|---|---|---|
| 1 | Yoruba and voice interaction | Impact, innovation, accessibility | Verified live | Rehearse the report and a mixed-language request on a physical phone. |
| 2 | Improve the government reporting demonstration | Impact, innovation, presentation | Verified live | Rehearse with the signed-in officer phone and the projected QR code. |
| 3 | Document the AI-assisted engineering journey | AI agents, first tiebreaker | [Documented](AI_ENGINEERING.md) | Rehearse the yam example in the builder’s own words. |
| 4 | Create an exceptional GitHub README | AI agents, feasibility, presentation | [Ready for judges](../README.md) | Recheck public access after the repository audit. |
| 5 | Audit repository and demo data before making it public | Eligibility | Audit pending | Review the full history, assets and public demo. Repository is private. |
| 6 | Record a compelling two-minute demo | Presentation | Illustrated film ready | Decide on the final cut and verify real app footage, sample data and duration. |
| 7 | Prepare five finalist slides and rehearse | Presentation | [Deck and rehearsal ready](finalist/README.md) | Confirm the stage clock, practise with two devices and check the projected QR. |
| 8 | Submit early and verify the saved submission | Eligibility | Draft ready | Verify both public links signed out, save in the participant portal and reopen to confirm. |

## Completion checks

### 1 · Yoruba and voice

- [x] Compare five transcription approaches and two listening rounds. Gemini 3.8 Flash with local context scored best on five clips. It still confused medicine with a gown and missed a time constraint.
- [x] Connect [Gemini voice](../README.md#yoruba-voice) to resident chat with provisional voice B (Kore). Verify editable transcripts, playback, cancel and denied microphone access in Chrome at 360px. The Tanke pothole rehearsal used simulated office records. The mixed clinic recording preserved tomorrow morning.
- [x] Verify the live speech flow in 360px Chrome. Gemini transcribed the Tanke to Post Office recording. Editing and sending produced a labelled sample fare, Achird read the matching range and replay used the cached audio.
- [ ] Demonstrate a Yoruba report and a mixed-language request on a physical phone using fictional demo data.
- [x] Choose **G (Achird)** after the second listening round. F was Sulafat, H was Zephyr, I was Aoede and J was Algieba. The original B was Kore.

### 2 · Government reporting

- [x] Original two-phone report, reminder and fix verified. Editable stages, evidence, disputes and following tested locally. See [report actions](../src/lib/report-updates.ts) and the [follower migration](../supabase/migrations/20261219062000_report_followers.sql).
- [x] Applied the follower migration and checked the live controls. A neighbour joined KW-8913 once, even with a repeated tap. The filer chose to follow too, leaving two reports, one issue and two followers.
- [x] Five local sessions exercised the officer console and resident screens. On live, the scheduled reminder arrived after 151 seconds. Both resident sessions received five updates through the dispute and second repair. The sample officer actions used the database function directly.
- [ ] Use the demo officer sign-in on the actual presentation device. Keep the office simulation and illustrative evidence explicit.

### 3 · AI-assisted engineering

- [x] Link the [engineering story](AI_ENGINEERING.md) from the README. Show the two-phone check, the yam listing error and the voice decision with linked commits and tests.
- [x] Replay the same five harvest tests on both revisions. One passed before the fix and all five passed after it. Add an engineering line to the [two-minute demo](REPORT_DEMO.md) and a separate Q&A answer.
- [x] [Build log](../BUILD_LOG.md) records instructions, test phrases, corrections and live checks. [Harvest regression tests](../scripts/harvest-label-test.ts) cover the incorrect farmer attribution found during live testing.
- [ ] Rehearse the example in the builder's own words. Explain how different sample dates produced a false claim, how the failure was reproduced, and why sample status now controls attribution.

### 4 · GitHub README

- [x] [README](../README.md) includes the judge walkthrough, setup, tools, sources and testing evidence. Local paths checked. Public sample report and tracker questions answered on live.
- [x] Check GitHub-rendered Markdown at 360px and desktop width, cover and screenshot attribution, links and the report QR code. Verify the English, Pidgin and Yorùbá questions against live data.
- [x] Make the 40-second replay and the [AI engineering story](AI_ENGINEERING.md) accessible directly from the README. Keep the simulated office and sample evidence explicit.

### 5 · Eligibility and publication

- [ ] Check all publishable commits, file history, screenshots, media, fixtures, contact fields and logs for secrets or personal data. Inspect demo responses, public uploads and map pins. Use fictional resident and provider data.
- [ ] Resolve findings before publishing. Verify repository and demo access in a clean signed-out browser. Keep officer credentials and the personal participant URL private.

### 6 · Two-minute demo

- [x] The Next Rain has a 119-second narrated 1080p export with audio and a compact copy. It is an illustration made before the follower update.
- [ ] Check the final cut against the live workflow, include a real interaction, and verify captions, sound and a maximum runtime of 120 seconds. The participant form accepts a hosted demo, with a recording as the alternative.

### 7 · Five finalist slides and rehearsal

- [x] Prepare the [five-slide PDF](finalist/KwaraOne.pdf) with the sample case, the officer’s response, AI engineering tests and a proposed pilot.
- [x] Test the offline replay, both rehearsal clocks and ten judge questions at desktop and phone widths.
- [ ] Rehearse aloud with two physical devices. Confirm the stage time and check the projected QR and sound in the room.

### 8 · Submission

- [x] Private draft prepared within the portal's character limits for project name (80), description (200), AI tools (300) and additional notes (1,000).
- [ ] Confirm the public repository includes the final README and the demo opens without login. Review fields against the actual build.
- [ ] Submit during the organiser's window. Reopen the form, confirm the latest saved version and retain a private receipt or screenshot. Record the verification time here without personal links.

## Day-of checkpoints

| Time | Checkpoint |
|---|---|
| 09:45–12:00 | Final build session. |
| 10:30 | Suggested feature freeze. Reserve the remaining time for fixes and rehearsal. |
| 11:30 | Organiser readiness check for README, public repository and demo in a private window. |
| 13:05 | Submission window opens. Aim to save immediately and verify by 13:10. |
| 13:20 | Hard close. The latest saved submission is judged. |
| 15:15 | Five finalists announced. Be ready to move to the Main Hall. |
| 15:40–16:20 | Finalist demos. |
| 17:00 | Summit AI credits expire. Check the demo's fallback before relying on it later. |

Update the relevant row and tick completed checks when evidence is available. Keep detailed test results in the build log and distinguish local, GitHub and live results.
