# KwaraOne · Who gets the last word?

[Replay the Tanke case](https://app.kwaraone.workers.dev/r/KW-8913/present) · [Resident timeline](https://app.kwaraone.workers.dev/r/KW-8913) · [Captions](KwaraOne.srt) · [Live presentation notes](../REPORT_DEMO.md)

> When the office says it’s fixed, who gets the last word?

Halima’s flooded shop gives the audience a reason to care before the first tap. The first repair looks like the ending. Then the resident shows the water still standing outside her shop, and the same report turns red. Let the audience see that change before explaining it.

## The 118.5-second cut

| Time | What to watch |
| --- | --- |
| 00:00–00:15 | The illustrated family in Tanke and the cost of a blocked drain. |
| 00:15–00:27 | A Pidgin draft in the app, followed by a separate Yorùbá fare query showing transcript review. |
| 00:27–00:40 | A signed-out recording of the ten-event replay begins. The sample report reaches the simulated environmental office. |
| 00:40–00:54 | The scheduler sends a reminder 151 seconds after filing. A second report joins the first. The counts and QR show the current record throughout replay. |
| 00:54–01:13 | The officer clears the inlet. The resident challenges the fix with a photo. The officer finds a second blockage downstream. |
| 01:13–01:26 | The saved Yorùbá repair answer plays in voice G, with an English translation. The illustrated story returns to Zainab’s walk to school. |
| 01:26–01:48 | Claude Code, Codex and the [two-phone test](../AI_ENGINEERING.md#the-silent-officer). The first scheduler failed with Cloudflare error 1042. The fix used a service binding. |
| 01:48–01:58.5 | The final QR opens presentation mode. Select **Replay history**, pause at event seven, then press **Next** to see the dispute. |

## Playback and provenance

Use `KwaraOne-1080p.mp4` for projection. Keep `KwaraOne-720p.mp4` on a second device for low bandwidth. Both have open captions, so leave extra subtitle tracks off during projection. The caption file is also available for accessibility and editing. The recording is a backup for the [interactive demo](https://app.kwaraone.workers.dev/).

The case, family, office and evidence images are fictional. The public app recorded the events, reminder, follow counts and timestamps. The demo threshold was two minutes. The chat draft was left unsent. The replay comes from a previously filed test case and skips the waiting time. The film makes no claim about government participation or real repair times.

The edit uses original artwork, animation and music from *The Next Rain*, a locally synthesized Kokoro narrator, recordings of KwaraOne, an earlier transcript-review screen and an excerpt of Gemini Achird reading the report answer. The video files and editable HyperFrames package are distributed separately from the app repository. No credentials or private conversation exports are needed for playback.

## Check an export

With Python 3, OpenCV and FFmpeg installed, run from the repository root, setting `VIDEO` to the local MP4 path.

```sh
python3 docs/demo/verify.py "$VIDEO" docs/demo/KwaraOne.srt
```

The check fully decodes the file, checks audio and video timing and the caption sequence, and decodes both QR destinations from the encoded picture. Before presenting, test sound on the venue speakers and scan the projected closing frame from the audience.
