import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import path from "node:path";
import { hostPublicFile } from "../cloud-video";
import { dashscopeWan3Video } from "../dashscope-wan";
import { dataRoot } from "../paths";
import { whisperWords, wordErrorRate } from "./asr";
import { plateSettings, quoteSlot, requireSlot } from "./catalog";
import { assembleCut, writeCaptions } from "./edit/assemble";
import { takeSeconds } from "./plan";
import { mediaHasAudio } from "./probe";
import { qwenVoice } from "./qwen-tts";
import { COPY, marketById, SCENES, type Recipe, type Result } from "./studio";

const exec = promisify(execFile);
const ffmpeg = process.env.FFMPEG_PATH || "ffmpeg";
const ffprobe = process.env.FFPROBE_PATH || ffmpeg.replace(/ffmpeg(\.exe)?$/i, "ffprobe$1");

// Keep the old M1 downloads readable. New jobs are tracked per market by batches.ts.
export function previousVideos() {
  const file = path.join(dataRoot(), "db", "ugc-v3-jobs.json");
  if (!fs.existsSync(file)) return [];
  const jobs = JSON.parse(fs.readFileSync(file, "utf8")) as {
    id: string; finalUrl?: string; market: string; skillId: string; spent: number; takes?: { pass: boolean }[];
  }[];
  return jobs.filter((job) => job.finalUrl);
}

async function mediaDuration(file: string) {
  const { stdout } = await exec(ffprobe, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { windowsHide: true });
  const seconds = Number(stdout);
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error("Durasi media tidak terbaca.");
  return seconds;
}

export async function checkClip(file: string, recipe: Recipe) {
  const seconds = await mediaDuration(file);
  if (recipe.start + recipe.seconds > seconds + 0.04) throw new Error(`Cuplikan melewati akhir video (${seconds.toFixed(1)} dtk).`);
}

async function run(dir: string, args: string[]) {
  await exec(ffmpeg, ["-nostdin", "-loglevel", "error", "-y", ...args], {
    cwd: dir, windowsHide: true, timeout: 240_000,
  });
}

/** Local-only cut. Three timed beats, no source speech or new voice, no remote host. */
export async function cutLocal(dir: string, file: string, recipe: Recipe, lines: string[]) {
  const first = Math.min(3, recipe.seconds * 0.3);
  const times = [0, first, recipe.seconds - first, recipe.seconds];
  const words = lines.map((w, i) => ({ w, start: times[i], end: times[i + 1] }));
  writeCaptions(words, dir, true);
  const filters = ["scale=1080:1920:force_original_aspect_ratio=increase", "crop=1080:1920", "setsar=1", "fps=30", "ass=captions.ass"];
  await run(dir, ["-ss", String(recipe.start), "-i", file, "-t", String(recipe.seconds), "-map", "0:v:0", "-an", "-map_metadata", "-1",
    "-vf", filters.join(","), "-pix_fmt", "yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-movflags", "+faststart", "final.mp4"]);
}

export async function prepareReference(dir: string, file: string, recipe: Recipe) {
  // Upload only the chosen silent excerpt. Strip metadata, subtitles and the original voice.
  await run(dir, ["-ss", String(recipe.start), "-i", file, "-t", String(recipe.seconds), "-map", "0:v:0", "-an", "-map_metadata", "-1",
    "-vf", "scale=720:1280:force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1,fps=24",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "reference.mp4"]);
  const out = path.join(dir, "reference.mp4");
  if (Math.abs(await mediaDuration(out) - recipe.seconds) > 0.1) throw new Error("Cuplikan tidak sesuai durasi pilihan.");
  return out;
}

export function videoDirection(recipe: Recipe, row: Result, name: string) {
  const slot = requireSlot(recipe.engine);
  const token = (kind: "image" | "video" | "audio", n: number) => slot.refTokens[kind].replace("{n}", String(n));
  const country = marketById(row.market).label;
  const scene = SCENES.find((item) => item.id === recipe.scene)!.prompt;
  const face = !recipe.keepActor && recipe.people === "face";
  const hook = {
    reveal: "Open on a tight detail, then pull back to reveal the product.",
    detail: "Start with the camera moving closer to one visible detail.",
    question: "Pause with the product just entering the frame, then bring it closer.",
  }[recipe.hook];
  return [
    "Vertical handheld phone video, everyday natural lighting. No added text, captions or logos.",
    recipe.mode === "recreate"
      ? `Use ${token("video", 1)} only for the first ${recipe.seconds} seconds of timing, opening action, framing, camera path and cuts. Recreate that visual hook beat for beat. Replace the original product${recipe.keepActor ? "" : " and people"}. Do not copy any on-screen copy or voices.`
      : hook,
    `The only product is ${token("image", face ? 2 : 1)} (${name}). Preserve its exact dimensions, material, colour, shape and markings. Show one clear detail then settle on the full product.`,
    recipe.keepActor ? `Retain the same consenting adult performer in ${token("video", 1)}, their identity, movement, expression and wardrobe. Lip sync to ${token("audio", 1)}.`
      : face ? `Use the adult creator in ${token("image", 1)}. Preserve their identity, hair and clothing. Selfie, natural direct gaze. Lip sync exactly to ${token("audio", 1)}.`
      : `Rear camera, only adult hands and the product, no face or reflections. Use ${token("audio", 1)} as off-screen narration.`,
    `${scene}. Set in ${country}. Speak in ${COPY[row.locale].language}. No extra narration, music or claims.`,
  ].join(" ");
}

async function compareFace(dir: string, head: string, video: string) {
  try {
    await run(dir, ["-ss", "1.5", "-i", video, "-frames:v", "1", "frame.jpg"]);
    const { stdout } = await exec(process.env.PYTHON_PATH || "python", [
      path.join(process.cwd(), "lib", "ugc-v3", "face_sface.py"), "pair", head, path.join(dir, "frame.jpg"),
    ], { windowsHide: true, timeout: 30_000 });
    const value = JSON.parse(stdout.trim().split(/\r?\n/).pop() || "{}").cosine;
    return typeof value === "number" ? value : null;
  } catch {
    return null; // unavailable face measurement requires human review
  }
}

export async function runRecreate(input: {
  recipe: Recipe; row: Result; dir: string; clip: string; photo: string; head: string; name: string;
  progress: (step: string, charge?: number) => void;
}) {
  const { recipe, row, dir, clip, photo, head, name, progress } = input;
  const slot = requireSlot(recipe.engine);
  const script = row.lines.join(" ");
  const prompt = videoDirection(recipe, row, name);
  const ref = clip ? await prepareReference(dir, clip, recipe) : "";
  const voice = path.join(dir, "voice.wav");
  progress("Suara", 0.08);
  let speech = await qwenVoice(voice, script, 1, row.locale, row.id);
  let length = await mediaDuration(voice);
  if (length > 15 && length <= 17.3) {
    progress("Sesuaikan tempo", 0.08);
    speech = await qwenVoice(voice, script, 1.2, row.locale, row.id);
    length = await mediaDuration(voice);
  }
  if (length > 15) throw new Error("Suara lebih dari 15 detik. Persingkat naskah lalu coba lagi.");
  const duration = Math.max(takeSeconds(length), ref ? recipe.seconds : 0);
  const referenceSeconds = ref ? recipe.seconds : 0;
  if (!speech.url.startsWith("https://")) throw new Error("Qwen tidak mengembalikan URL audio HTTPS.");
  progress("Siapkan referensi");
  const videoUrl = ref ? await hostPublicFile(ref, "video/mp4", "reference.mp4") : undefined;
  const take = path.join(dir, "take.mp4");
  progress("Render Wan", quoteSlot(recipe.engine, duration + referenceSeconds));
  const bytes = await dashscopeWan3Video({
    prompt, videoUrl, referenceSeconds, referenceImagePaths: head ? [head, photo] : [photo],
    referenceAudioUrls: [speech.url], providerModel: slot.providerModel, engineId: slot.rateModel, jobId: row.id,
    durationSec: duration, resolution: "720P", ratio: "9:16", sound: true, promptExtend: false,
    onTask: ({ providerJobId }) => { row.providerJobId = providerJobId; progress("Menunggu Wan"); },
  });
  fs.writeFileSync(take, bytes);
  const lipSync = Boolean(head || recipe.keepActor);
  if (lipSync && !mediaHasAudio(take)) throw new Error("Video tidak memiliki suara untuk lip sync.");
  // Hands-only exports use the master VO. Its timings, not any improvised provider dialogue, drive captions.
  progress("Periksa suara dan wajah", 0.02);
  const heard = await whisperWords(lipSync ? take : voice, duration, COPY[row.locale].hint, row.id);
  const wer = wordErrorRate(script, heard.map((word) => word.w).join(" "));
  const face = head ? await compareFace(dir, head, take) : null;
  row.qc = { wer, face };
  progress("Pasang teks");
  assembleCut({ takes: [{ file: take, lipSync }], voiceWav: voice, words: heard, dir });
  const pass = !recipe.keepActor && heard.length > 0 && wer <= 0.15 && (!head || (face !== null && face >= plateSettings().faceSimThreshold));
  return { prompt, pass, duration, referenceSeconds, voice: speech.voice, tts: speech.model, model: slot.providerModel };
}
