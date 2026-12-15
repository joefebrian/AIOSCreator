// Run from apps/web with the installed Jiti binary. Isolated synthetic media only.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AnalysisError, analyzeVideo } from "./analyze";
import { limits, shotPlan, time, type Review } from "./index";
import { manifest, restoreNotes, videoMarkdown } from "./export";

async function check() {
  const dir = mkdtempSync(join(tmpdir(), "va-test-"));
  const win = "C:\\ffmpeg\\bin\\ffmpeg.exe";
  const tool = process.env.FFMPEG_PATH || (existsSync(win) ? win : "ffmpeg");
  const color = (name: string, seconds: number, rate = 30) =>
    ["-f", "lavfi", "-i", "color=c=" + name + ":s=180x320:d=" + seconds + ":r=" + rate];
  const clip = (...args: string[]) => {
    execFileSync(tool, ["-v", "error", "-nostdin", "-y", ...args, "-c:v", "libx264", "-threads", "1",
      "-pix_fmt", "yuv420p", "-c:a", "aac", "sample.mp4"], { cwd: dir });
    return new Uint8Array(readFileSync(join(dir, "sample.mp4")));
  };
  const run = (data: Uint8Array<ArrayBuffer>) => analyzeVideo(new Blob([data]).stream());
  try {
    const bytes = clip(...color("black", 2), ...color("white", 2), ...color("navy", 2),
      "-f", "lavfi", "-i", "sine=frequency=660:duration=6",
      "-filter_complex", "[0:v][1:v][2:v]concat=n=3:v=1:a=0[out];[3:a]volume=enable='between(t,2,3)':volume=0[a]",
      "-map", "[out]", "-map", "[a]");
    const result = await analyzeVideo(new ReadableStream({
      start(c) {
        for (const part of [bytes.slice(0, 2), bytes.slice(2, 9), bytes.slice(9)]) c.enqueue(part);
        c.close();
      },
    }));
    const { report: r, thumbnails } = result;
    assert.equal(r.source.sha256, createHash("sha256").update(bytes).digest("hex"));
    assert.deepEqual(r.shots.map(s => [s.startSec, s.endSec]), [[0, 2], [2, 4], [4, 6]]);
    assert.equal(r.quiet?.length, 1);
    assert(Math.abs(r.quiet[0].startSec - 2) < 0.05 && Math.abs(r.quiet[0].endSec - 3) < 0.05);
    for (const shot of r.shots) {
      assert.equal(shot.frames.length, 3);
      for (const at of shot.frames) {
        assert(at >= shot.startSec && at < shot.endSec);
        assert(thumbnails[at].startsWith("data:image/jpeg;base64,/9j/"));
      }
    }
    const notes: Review = { S02: { observation: "Layar terang", ideas: { drama: "Jeda", ugc: "Detail", research: "Tes A" } } };
    const md = videoMarkdown(r, notes);
    for (const value of ["Layar terang", "Jeda", "Detail", "Tes A", "00:02.000"]) assert(md.includes(value));
    assert(!JSON.stringify(manifest(r, notes)).includes("base64"));
    assert.equal(manifest(r, notes).review.status, "draft");
    const saved = JSON.stringify(manifest(r, notes));
    assert.deepEqual(restoreNotes(r, saved), notes);
    assert.throws(() => restoreNotes(r, saved.replace(r.source.sha256, "wrong video")));
    assert.throws(() => restoreNotes(r, saved.replace('"endSec":2', '"endSec":1')));
    assert.throws(() => restoreNotes(r, saved.replace("Layar terang", "A".repeat(1601))));
    assert.throws(() => restoreNotes(r, "null"));
    assert.equal(time(59.9999), "01:00.000");

    const noTrack = await run(clip(...color("blue", 1)));
    assert.equal(noTrack.report.quiet, null);
    assert.equal(noTrack.report.shots.length, 1);
    const silent = await run(clip(...color("blue", 1), "-f", "lavfi", "-i", "anullsrc=d=1"));
    assert.equal(silent.report.quiet?.[0].startSec, 0);
    assert(silent.report.quiet[0].endSec >= 0.99);
    const tiny = await run(clip(...color("blue", 0.1)));
    assert.equal(tiny.report.shots[0].frames.length, 1);
    const sample = [0, 0.2, 0.5, 1, 1.4, 1.6, 1.9].map((atSec, index) =>
      ({ index, atSec, score: [0, 0, 0, 0.3, 0.61, 0, 0][index] }));
    const plan = shotPlan(sample, 2);
    assert.equal(plan.candidates.length, 2);
    assert.deepEqual(plan.shots.map(s => s.startSec), [0, 1.4]);
    await assert.rejects(run(clip(...color("black", limits.seconds + 1, 1))), /detik/);
    await assert.rejects(run(new TextEncoder().encode("https://example.test/")), e => e instanceof AnalysisError && e.status === 415);
    await assert.rejects(run(bytes.slice(0, 22)), AnalysisError);
    await assert.rejects(analyzeVideo(new Blob([bytes]).stream(), AbortSignal.abort()),
      e => e instanceof AnalysisError && e.status === 408);
    console.log("PASS: cuts, SHA-256, sampled frames, audio, notes, exports, quiet/no track, short shots, duplicate peaks, invalid, length and cancel");
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
check().catch(error => { console.error(error); process.exitCode = 1; });
