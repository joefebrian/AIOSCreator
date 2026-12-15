import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, open, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { detection, limits, maxBytes, ms, shotPlan, type AnalysisResult, type Sample, type Span } from "./index";

export class AnalysisError extends Error {
  constructor(message: string, readonly status = 422) { super(message); }
}
const exec = promisify(execFile);
const invalid = "Pilih video MP4, MOV atau WebM yang bisa diputar.";
const tooLong = "Pilih potongan hingga " + limits.seconds + " detik.";
const tooBusy = "Terlalu banyak potongan. Pilih bagian video yang lebih pendek.";
export const tooBig = "Ukuran maksimal " + limits.mib + " MB.";
const maxSamples = 1300;
const maxPixels = 4096 * 2160;

function binary(name: "ffprobe" | "ffmpeg") {
  const configured = name === "ffprobe" ? process.env.FFPROBE_PATH : process.env.FFMPEG_PATH;
  const win = "C:\\ffmpeg\\bin\\" + name + ".exe";
  return configured || (existsSync(win) ? win : name);
}

async function spool(dir: string, body: ReadableStream<Uint8Array>, signal: AbortSignal) {
  const file = await open(join(dir, "input"), "wx", 0o600);
  const hash = createHash("sha256");
  const head = Buffer.alloc(12);
  let bytes = 0;
  const reader = body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    while (true) {
      signal.throwIfAborted();
      const { done, value: data } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      if (bytes < head.length) head.set(data.subarray(0, head.length - bytes), bytes);
      bytes += data.byteLength;
      if (bytes > maxBytes) throw new AnalysisError(tooBig, 413);
      hash.update(data);
      await file.writeFile(data);
    }
  } catch (error) {
    cancel();
    throw error;
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
    await file.close();
  }
  // Force the demuxer. Never let an upload select a playlist, a URL or a host path.
  const format = head.toString("latin1", 4, 8) === "ftyp" ? "mov"
    : head.readUInt32BE() === 0x1a45dfa3 ? "matroska" : null;
  if (!format) throw new AnalysisError(invalid, 415);
  return { sha256: hash.digest("hex"), input: ["-protocol_whitelist", "file", "-f", format, "-i", "input"] };
}

type Stream = { codec_type: string; codec_name: string; width?: number; height?: number;
  duration?: string; avg_frame_rate?: string; disposition?: { attached_pic?: number };
  side_data_list?: { rotation?: number }[] };

function metadata(raw: string) {
  const info = JSON.parse(raw) as { streams?: Stream[]; format?: { duration?: string } };
  const video = info.streams?.find(s => s.codec_type === "video" && !s.disposition?.attached_pic);
  const audio = info.streams?.find(s => s.codec_type === "audio");
  if (!video?.width || !video.height || !["h264", "vp8", "vp9", "av1"].includes(video.codec_name)) {
    throw new AnalysisError("Gunakan MP4/MOV H.264 atau WebM VP8, VP9, AV1.");
  }
  const durationSec = ms(Number(info.format?.duration ?? video.duration));
  if (!Number.isFinite(durationSec) || durationSec <= 0) throw new AnalysisError(invalid);
  if (durationSec > limits.seconds) throw new AnalysisError(tooLong);
  const [num, den] = (video.avg_frame_rate || "").split("/").map(Number);
  const fps = num > 0 && den > 0 ? ms(num / den) : null;
  if (video.width * video.height > maxPixels || Math.max(video.width, video.height) > 4096 || (fps && fps > 125))
    throw new AnalysisError("Gunakan video maksimal 4K dan 120 fps.");
  const vertical = video.side_data_list?.some(s => Math.abs(s.rotation ?? 0) % 180 === 90);
  const [width, height] = vertical ? [video.height, video.width] : [video.width, video.height];
  return { durationSec, width, height, fps, videoCodec: video.codec_name, audioCodec: audio?.codec_name || null };
}

function readSamples(raw: string, duration: number) {
  const samples: Sample[] = [];
  for (const m of raw.matchAll(/frame:(\d+)\s+pts:\S+\s+pts_time:(\S+)\s+lavfi\.scene_score=(\S+)/g)) {
    const atSec = ms(Number(m[2]));
    const score = Number(m[3]);
    if (atSec === duration) continue;
    if (!(atSec >= 0 && atSec < duration && score >= 0 && score <= 1)) throw new AnalysisError(invalid);
    samples.push({ index: Number(m[1]) + 1, atSec, score });
  }
  if (samples.length >= maxSamples) throw new AnalysisError(tooBusy);
  if (!samples.length) throw new AnalysisError(invalid);
  return samples;
}

function quietSpans(raw: string, end: number) {
  const quiet: Span[] = [];
  let start: number | undefined;
  const close = (at: number) => {
    if (start !== undefined && at > start) quiet.push({ startSec: start, endSec: at });
    start = undefined;
  };
  for (const m of raw.matchAll(/lavfi\.silence_(start|end)=(\S+)/g)) {
    const at = Math.max(0, Math.min(end, ms(Number(m[2]))));
    if (m[1] === "start") start = at;
    else close(at);
  }
  // silencedetect has no next audio frame on which to emit a trailing silence_end.
  close(end);
  return quiet;
}

export async function analyzeVideo(body: ReadableStream<Uint8Array>, parent?: AbortSignal): Promise<AnalysisResult> {
  const timeout = AbortSignal.timeout(150_000);
  const signal = parent ? AbortSignal.any([parent, timeout]) : timeout;
  const dir = await mkdtemp(join(tmpdir(), "aios-video-"));
  const options = { cwd: dir, windowsHide: true, signal, maxBuffer: 256 * 1024 };
  try {
    const { input, sha256 } = await spool(dir, body, signal);
    const probe = await exec(binary("ffprobe"), ["-v", "error", "-show_entries",
      "stream=codec_type,codec_name,width,height,avg_frame_rate,duration:stream_disposition=attached_pic:stream_side_data=rotation:format=duration",
      "-of", "json", ...input], options);
    const source = { sha256, ...metadata(probe.stdout) };
    const d = detection;
    // One decode. Score every frame at thumbnail resolution, retaining cut peaks
    // and periodic samples. Metadata and JPEG indices describe the same frames.
    const filter = [
      "scale=320:320:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=fast_bilinear",
      "setsar=1", "format=yuv420p",
      "select='gt(scene," + d.cutScore + ")+isnan(prev_selected_t)+gte(t-prev_selected_t," + d.sampleSec + ")'",
      "metadata=mode=print:key=lavfi.scene_score:file=times.txt",
    ].join(",");
    const audio = source.audioCodec ? ["-map", "0:a:0", "-af",
      "silencedetect=noise=" + d.quietDb + "dB:d=" + d.quietSec + ",ametadata=mode=print:file=quiet.txt",
      "-f", "null", "-"] : [];
    await exec(binary("ffmpeg"), ["-v", "error", "-nostdin", "-xerror", "-threads", "3", "-filter_threads", "2",
      "-max_pixels", String(maxPixels), "-t", String(limits.seconds + 1), ...input, "-map", "0:V:0",
      "-vf", filter, "-fps_mode", "passthrough", "-threads", "2", "-frames:v", String(maxSamples),
      "-q:v", "5", "%06d.jpg", ...audio], options);
    const samples = readSamples(await readFile(join(dir, "times.txt"), "utf8"), source.durationSec);
    const plan = shotPlan(samples, source.durationSec);
    if (plan.shots.length > limits.shots) throw new AnalysisError(tooBusy);
    if (plan.shots.some(s => !s.frames.length)) throw new AnalysisError(invalid);
    const quiet = source.audioCodec ? quietSpans(await readFile(join(dir, "quiet.txt"), "utf8"), source.durationSec) : null;
    const thumbnails: Record<string, string> = {};
    const byTime = new Map(samples.map(s => [s.atSec, s.index]));
    for (const at of plan.shots.flatMap(s => s.frames)) {
      signal.throwIfAborted();
      const name = String(byTime.get(at)).padStart(6, "0") + ".jpg";
      thumbnails[at] = "data:image/jpeg;base64," + await readFile(join(dir, name), "base64");
    }
    return { report: { version: "aios.video-analysis.v1", source, detection, ...plan, quiet }, thumbnails };
  } catch (error) {
    if (error instanceof AnalysisError) throw error;
    if (signal.aborted) throw new AnalysisError(timeout.aborted ? "Waktu analisis habis. Coba klip lebih pendek." : "Analisis dibatalkan.", 408);
    if ((error as NodeJS.ErrnoException).code === "ENOENT" && (error as NodeJS.ErrnoException).syscall?.startsWith("spawn"))
      throw new AnalysisError("FFmpeg atau FFprobe belum tersedia di server AIOS.", 503);
    throw new AnalysisError("Video gagal dibaca. Coba ekspor ulang sebagai MP4 H.264.");
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
  }
}
