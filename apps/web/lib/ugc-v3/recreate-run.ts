import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { dashscopeWan3Video } from "../dashscope-wan";
import { templateClipPath } from "../factory-template-clips";
import { getDashscopeImageAccount } from "../api-providers";
import { estimateUsd } from "../cloud-rates";
import { mediaUrlToPath, dataRoot } from "../paths";
import { generateStill } from "../stills";
import { assertSpendAllowed } from "../spend-cap";
import { whisperWords, wordErrorRate } from "./asr";
import { plateSettings, requireSlot } from "./catalog";
import { assembleCut } from "./edit/assemble";
import { blockedReason, takeSeconds, wordsOf, withinFifteen } from "./plan";
import { compileUgcPrompt } from "./prompt";
import { qwenIndonesianVoice } from "./qwen-tts";
import { mediaHasAudio } from "./probe";
import { loadSkill } from "./samples";

const CAP = 10;
const PYTHON = process.env.PYTHON_PATH || "C:\\Users\\USER\\AppData\\Local\\Programs\\Python\\Python312\\python.exe";
const ADHISTI = "120ad4e4-cbcd-42b6-84ad-7de087b2b0d1";

export type RecreateJob = {
  id: string;
  status: "running" | "done" | "error";
  step: string;
  clipId: string;
  skillId: string;
  productId: string;
  characterId: string;
  market: string;
  spent: number;
  error?: string;
  finalUrl?: string;
  takes: { shot: string; mode: string; durationSec: number; usd: number; faceSim: number | null; wer: number | null; retake: boolean; pass: boolean }[];
  script?: string;
};

function jobsFile() {
  return path.join(dataRoot(), "db", "ugc-v3-jobs.json");
}

function readJobs(): RecreateJob[] {
  try {
    return JSON.parse(fs.readFileSync(jobsFile(), "utf8")) as RecreateJob[];
  } catch {
    return [];
  }
}

function writeJobs(rows: RecreateJob[]) {
  const file = jobsFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(rows, null, 2));
}

export function listRecreateJobs() {
  return readJobs();
}

export function getRecreateJob(id: string) {
  return readJobs().find((row) => row.id === id) || null;
}

function save(job: RecreateJob) {
  const rows = readJobs().filter((row) => row.id !== job.id);
  rows.unshift(job);
  writeJobs(rows.slice(0, 40));
}

function charge(job: RecreateJob, label: string, usd: number) {
  if (job.spent + usd > CAP + 0.001) throw new Error(`M1 stops at USD ${CAP}. ${label} would pass it.`);
  job.spent = Math.round((job.spent + usd) * 10000) / 10000;
  job.step = label;
  save(job);
}

function ffprobe(file: string) {
  const bin = (process.env.FFMPEG_PATH || "ffmpeg").replace(/ffmpeg(\.exe)?$/i, "ffprobe$1");
  const run = spawnSync(bin, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8", windowsHide: true });
  return Number(run.stdout);
}

function productOf(id: string) {
  const file = path.join(dataRoot(), "db", "products.json");
  const rows = (JSON.parse(fs.readFileSync(file, "utf8")) as { products: { id: string; title: string; images?: string[]; features?: string[] }[] }).products;
  const row = rows.find((item) => item.id === id);
  if (!row) throw new Error("Product is missing.");
  const image = row.images?.[0] ? mediaUrlToPath(row.images[0]) : "";
  if (!image || !fs.existsSync(image)) throw new Error("Product photo is missing.");
  const fact = (row.features || []).find((line) => line && !/\d/.test(line)) || "";
  return { title: row.title, image, fact };
}

function outfitCrop(dir: string) {
  const src = path.join(dataRoot(), "media", "characters", `${ADHISTI}-front.png`);
  const dest = path.join(dir, "outfit.jpg");
  const ffmpeg = process.env.FFMPEG_PATH || "ffmpeg";
  const run = spawnSync(ffmpeg, ["-y", "-i", src, "-vf", "crop=iw*0.72:ih*0.38:(iw-ow)/2:ih*0.16", dest], { windowsHide: true });
  if (run.status !== 0 || !fs.existsSync(dest)) throw new Error("Outfit crop failed.");
  return dest;
}

function faceScore(still: string, frame: string) {
  const script = path.join(process.cwd(), "lib", "ugc-v3", "face_sface.py");
  const run = spawnSync(PYTHON, [script, "pair", still, frame], { encoding: "utf8", windowsHide: true });
  const line = (run.stdout || "").trim().split(/\r?\n/).filter((row) => row.startsWith("{")).pop() || "{}";
  return (JSON.parse(line) as { cosine?: number | null }).cosine ?? null;
}

async function outfitOk(plate: string, phrase: string) {
  try {
    const acc = getDashscopeImageAccount();
    const model = plateSettings().outfitModel;
    if (!acc?.apiKey || !model) return true;
    assertSpendAllowed({ model: "qwen3-vl-plus", tokens: 4000 });
    const root = acc.baseURL.replace(/\/$/, "");
    const endpoint = root.includes("compatible-mode") ? `${root}/chat/completions` : `${root}/compatible-mode/v1/chat/completions`;
    const b64 = fs.readFileSync(plate).toString("base64");
    const mime = plate.endsWith(".png") ? "image/png" : "image/jpeg";
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${acc.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [{
          role: "user",
          content: [
            { type: "text", text: `Does this person wear ${phrase}? Answer YES or NO only.` },
            { type: "image_url", image_url: { url: `data:${mime};base64,${b64}` } },
          ],
        }],
      }),
      signal: AbortSignal.timeout(60_000),
    });
    const json = await res.json() as { choices?: { message?: { content?: string } }[] };
    return /^yes/i.test(String(json.choices?.[0]?.message?.content || "").trim());
  } catch {
    return true;
  }
}

function scriptFor(title: string, target: number) {
  const short = title.split("|")[0].replace(/\s+/g, " ").trim().split(" ").slice(0, 5).join(" ");
  const bits = [
    `Gue mau kasih liat ${short}.`,
    "Dua sisinya beda, yang timbul sama yang halus.",
    "Gue swipe habis cuci muka.",
    "Wanginya kalem, nggak nyelekit.",
  ];
  let parts = bits.slice();
  while (wordsOf(parts.join(" ")).length < Math.min(40, target) * 0.85 && parts.length < 6) {
    parts.push("Serius, ini yang paling gampang.");
  }
  while (target > 0 && wordsOf(parts.join(" ")).length > target * 1.15 && parts.length > 2) parts.pop();
  const text = parts.join(" ");
  if (target > 0 && !withinFifteen(target, wordsOf(text).length) && wordsOf(text).length > 40) {
    return parts.slice(0, 3).join(" ");
  }
  return text;
}

async function speakToWindow(dir: string, text: string) {
  const dest = path.join(dir, "voice.wav");
  await qwenIndonesianVoice(dest, text, 1);
  let dur = ffprobe(dest);
  if (dur < 14 || dur > 15) {
    const rate = Math.min(1.2, Math.max(0.5, dur / 14.5));
    await qwenIndonesianVoice(dest, text, rate);
    dur = ffprobe(dest);
  }
  return { dest, dur };
}

export async function runRecreate(input: { clipId: string; skillId: string; productId: string; characterId?: string; market?: string }) {
  const settings = plateSettings();
  const skill = loadSkill(input.skillId);
  const reason = blockedReason(skill, false);
  if (reason) throw new Error(reason);
  const slot = requireSlot(settings.draftSlot);
  if (slot.rateModel === "wan-3-0") throw new Error("M1 stays on the draft tier.");
  const clip = templateClipPath(input.clipId);
  if (!clip) throw new Error("Sample video is missing.");
  const product = productOf(input.productId);
  const job: RecreateJob = {
    id: randomUUID(),
    status: "running",
    step: "sample",
    clipId: input.clipId,
    skillId: skill.id,
    productId: input.productId,
    characterId: input.characterId || ADHISTI,
    market: input.market || "ID",
    spent: 0,
    takes: [],
  };
  save(job);
  const dir = path.join(dataRoot(), "media", "ugc-v3", "jobs", job.id);
  fs.mkdirSync(dir, { recursive: true });
  try {
    const head = path.join(dataRoot(), "media", "characters", `${job.characterId}-headshot.png`);
    let sampleWords = 32;
    try {
      charge(job, "whisper sample", 0.02);
      const sampleSlice = path.join(dir, "sample-head.wav");
      spawnSync(process.env.FFMPEG_PATH || "ffmpeg", ["-y", "-i", clip, "-t", "12", "-vn", "-acodec", "pcm_s16le", sampleSlice], { windowsHide: true });
      const heard = await whisperWords(sampleSlice, 12);
      if (heard.length) sampleWords = Math.min(40, heard.length);
    } catch {
      sampleWords = 32;
    }
    const script = scriptFor(product.title, Math.max(sampleWords, 36));
    job.script = script;
    charge(job, "voice", 0.08);
    const voice = await speakToWindow(dir, script);
    const seconds = takeSeconds(voice.dur);
    const lipSync = skill.faceVisible === "yes";
    let plate = product.image;
    if (lipSync) {
      const outfit = outfitCrop(dir);
      const engines = [settings.primary, settings.fallback];
      let misses = 0;
      let chosen = "";
      for (const engine of engines) {
        const usd = estimateUsd({ model: engine, units: 1, ok: true })?.usd || 0.05;
        charge(job, `plate ${engine}`, usd);
        const prompt = [
          "Vertical 9:16 smartphone front-camera selfie, arm's length, slightly above eye level.",
          `She wears ${settings.outfit}, the same clothes as the third photo.`,
          "She holds the white plastic tub with the blue lid from the second photo close to the lens. It is a squat tub, not a glass jar. The tub shape and blue lid match that photo. Small label text may be soft.",
          "Small bedroom, unmade bed. On the side table: only a phone charger. Mixed lamp and window light. Realistic skin.",
        ].join(" ");
        const still = await generateStill(prompt, { face: head, extra: [product.image, outfit] }, engine, { aspect: "9:16", kind: "on-model" });
        const file = path.join(dir, `plate-${engine}.jpg`);
        fs.writeFileSync(file, still.buffer);
        charge(job, "outfit check", 0.02);
        const ok = await outfitOk(file, settings.outfit);
        if (ok) {
          chosen = file;
          break;
        }
        misses += 1;
        if (misses < settings.outfitMissesBeforeFallback) continue;
      }
      if (!chosen) throw new Error("Outfit lock failed on both plate engines.");
      plate = chosen;
    }
    const prompt = lipSync
      ? compileUgcPrompt(slot, {
          device: "front camera selfie held at arm's length slightly above eye level",
          framing: "Medium close-up",
          cameraMotion: "She occasionally re-frames",
          performance: `She wears ${settings.outfit} and talks to the lens like a video call, one pause`,
          eyeLine: "to the lens, then to the jar, then back",
          action: "She holds the white plastic tub close to the lens",
          setting: "Small bedroom, unmade bed. On the side table: only a phone charger",
          market: "Jakarta",
          locale: "Indonesian",
          speech: "speak",
        })
      : [
          "Vertical 9:16 smartphone video, rear camera close to adult hands, mirror out of frame.",
          "One hand holds the white plastic tub on the counter, label toward the lens.",
          `${slot.refTokens.image.replace("{n}", "1")} is the product: a squat white tub with a blue lid. Exact shape and label. Not a glass jar.`,
          "On the counter: only the tub, a folded towel, and a faucet. Mirror out of frame.",
          `Off-screen voice matching ${slot.refTokens.audio.replace("{n}", "1")}.`,
          "Raw phone footage.",
        ].join(" ");
    const renderTake = async (file: string, duration: number) => {
      const usd = estimateUsd({ model: slot.rateModel, durationSec: duration, ok: true })?.usd || duration * 0.07;
      charge(job, `wan draft ${duration}s`, usd);
      const buf = await dashscopeWan3Video({
        prompt,
        referenceImagePaths: lipSync ? [plate, product.image] : [product.image],
        referenceAudioPaths: [voice.dest],
        durationSec: duration,
        sound: true,
        promptExtend: false,
        resolution: "720P",
        providerModel: slot.providerModel,
        engineId: slot.rateModel,
        ratio: "9:16",
      });
      fs.writeFileSync(file, buf);
    };
    const takeFile = path.join(dir, "take.mp4");
    await renderTake(takeFile, seconds);
    const grade = async (file: string, duration: number) => {
      charge(job, "whisper take", 0.02);
      const words = await whisperWords(file, duration);
      const wer = wordErrorRate(script, words.map((word) => word.w).join(" "));
      const audio = mediaHasAudio(file);
      let face: number | null = null;
      if (lipSync) {
        const frame = path.join(dir, "frame.jpg");
        spawnSync(process.env.FFMPEG_PATH || "ffmpeg", ["-y", "-ss", "2", "-i", file, "-frames:v", "1", frame], { windowsHide: true });
        face = faceScore(head, frame);
      }
      const pass = audio && wer <= 0.15 && (!lipSync || (face != null && face >= settings.faceSimThreshold));
      return { words, wer, audio, face, pass };
    };
    let graded = await grade(takeFile, seconds);
    let retake = false;
    if (!graded.pass) {
      retake = true;
      const again = path.join(dir, "take-2.mp4");
      await renderTake(again, seconds);
      graded = await grade(again, seconds);
      fs.copyFileSync(again, takeFile);
    }
    job.takes.push({
      shot: lipSync ? "selfie" : "hands",
      mode: "plate",
      durationSec: seconds,
      usd: estimateUsd({ model: slot.rateModel, durationSec: seconds, ok: true })?.usd || 0,
      faceSim: graded.face,
      wer: graded.wer,
      retake,
      pass: graded.pass,
    });
    const cut = assembleCut({
      takes: [{ file: takeFile, lipSync }],
      voiceWav: voice.dest,
      words: graded.words,
      dir,
    });
    fs.writeFileSync(path.join(dir, "lineage.json"), JSON.stringify({
      jobId: job.id,
      clipId: job.clipId,
      skillId: skill.id,
      skillVersion: skill.version,
      productId: job.productId,
      characterId: job.characterId,
      market: job.market,
      script,
      sampleWords,
      draftSlot: settings.draftSlot,
      takes: job.takes,
    }, null, 2));
    job.finalUrl = `/api/media/ugc-v3/jobs/${job.id}/final.mp4`;
    job.status = "done";
    job.step = cut.final;
    save(job);
    return job;
  } catch (err) {
    job.status = "error";
    job.error = err instanceof Error ? err.message : String(err);
    save(job);
    throw err;
  }
}
