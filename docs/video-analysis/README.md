# Video Analysis

Open **Intelligence → Video Analysis** at `/intelligence/video-analysis`. Choose a local clip, check the preview, then select **Analisis video**. Click a frame to seek, a shot ID to jump to the boundary, or **Putar S…** to hear the shot in isolation. Use the native player for continuous playback across cuts.

## One source, three uses

The same shot ID and time range describe the evidence for all views. The observation is shared. Ideas are kept separately for Research, UGC Recreate and Short Drama. Switching views never changes a product, country, cast, draft, job or approval. All notes are manual. No speech or vision model is called.

| Consumer | Reusable evidence | Decisions that stay with the consumer |
| --- | --- | --- |
| Research | Source hash, candidate boundaries, sampled frames, observations | Identity of advertiser, ad delivery and attributed orders need separate evidence. |
| UGC Recreate | Measured rhythm, visual references and UGC ideas | SKU facts, rights, market, language, creator choice and blueprint approval. |
| Short Drama | Shot duration, adjacent frames, audio ranges and drama ideas | Story beats, cast, shot grouping, visual continuity and render choices. |

There are no writes to these features. A future integration can read the same report once, present selected shots for review, and keep any outgoing draft separate. A cut is a visual measurement. It cannot establish a scene boundary, speaker, sales claim or suggested prompt by itself.

## Contract

- `apps/web/lib/video-analysis/index.ts` defines the browser-safe types, detection settings and shot plan. The schema identifier is `aios.video-analysis.v1`.
- Server callers use `analyzeVideo(readableStream, optionalSignal)` from `@/lib/video-analysis/analyze`. HTTP clients POST the raw file to `/api/video-analysis` with `Content-Type: application/octet-stream`. No path, URL, multipart fields, product, creator or API key are needed.
- The response has `report` and `thumbnails`. The report contains SHA-256 of the original bytes, dimensions after rotation, mean frame rate, duration, codecs, detector settings, unmerged peaks, shot ranges and quiet spans. All times are seconds from the start and rounded to milliseconds. Ranges include the start and exclude the end. Resolve a shot's frames with `shot.frames.map(t => thumbnails[t])`.
- `quiet: null` means no audio track. An empty array means the first audio track has no detected quiet interval. A quiet interval is not a transcript or a pause in dialogue. Trailing silence closes at the end of the container.
- The JSON export adds `review.status = "draft"` and `review.byShot[id]` with an observation and ideas by destination. It omits image bytes. Re-analyze the same file and use **Buka catatan JSON** to restore text. Only matching schema, source hash, shot IDs and time ranges are accepted. Measured fields are never replaced by imports. Save JSON before leaving. Markdown is for reading. JPEG storyboards are paged every 16 shots.
- Thumbnails come from one FFmpeg decode. Candidate cuts use a scene score over 0.20 at a resolution up to 320 px. Close peaks compete by score with a minimum gap of 0.45 s. The detector ignores cuts within 0.15 s of either end. Each shot uses up to three distinct samples near 8%, 50% and 92%. Quick flashes, motion or gradual transitions can produce extra or missing boundaries. Review the source before editing.

## Operating limits

Use the existing Next.js workspace with recent FFmpeg and FFprobe in PATH, or set `FFMPEG_PATH` and `FFPROBE_PATH`. A Windows fallback looks in `C:\ffmpeg\bin`. Use current Node with AbortSignal.any support. Tested with Node 24 and FFmpeg 7.1 on Linux. Run the following from `apps/web` with dependencies installed.

```sh
npx --no-install jiti lib/video-analysis/video-analysis.check.ts
npx --no-install eslint app/api/video-analysis app/intelligence/video-analysis lib/video-analysis
npx --no-install tsc --noEmit
npx --no-install next build --webpack
```

V1 accepts H.264 MP4/MOV and VP8/VP9/AV1 WebM. Playback also depends on the browser. Limits are 96 MiB, 120 seconds, up to 4096 × 2160 pixels or rotated equivalent, about 120 fps, 96 shots and fewer than 1,300 internal samples. These conservative limits bound synchronous processing. Reduce a clip if a limit is reached. Timeout is 150 seconds, with one active analysis per server process. Keep the existing private network boundary. This route is CPU-intensive and has no public quota service.

The browser uploads only after explicit selection of analysis. The server uses a unique temporary directory, a forced demuxer, fixed process arguments and local file input. It removes temporary media in a finally block. There is no new database, downloader, paid service, model installation or change to the existing Research window.

The frame review and export workflow was inspired by [GPT-code-video-skills](https://github.com/zhenbai123/GPT-code-video-skills/tree/ef323efe68a14e215307f067cc45782fcab9a279). This implementation uses TypeScript and the existing FFmpeg environment. No external skill bundle, source or templates were vendored.
