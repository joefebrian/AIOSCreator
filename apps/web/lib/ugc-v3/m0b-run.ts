import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { dashscopeWan3Video } from "../dashscope-wan";
import { generateStill } from "../stills";
import { resolveRoute } from "../model-routes";
import { estimateUsd } from "../cloud-rates";
import { dataRoot } from "../paths";
import { whisperWords, wordErrorRate } from "./asr";
import { requireSlot } from "./catalog";
import { qwenIndonesianVoice, VOICE_SCRIPT } from "./qwen-tts";
import { mediaHasAudio } from "./probe";
import { compileUgcPrompt } from "./prompt";
import { publicHttpsUrl } from "./public-url";

const CAP = 8;
const ROOT = path.join(dataRoot(), "media", "ugc-v3", "m0b");
const HEAD = path.join(dataRoot(), "media", "characters", "120ad4e4-cbcd-42b6-84ad-7de087b2b0d1-headshot.png");
const PRODUCT = path.join(dataRoot(), "media", "products", "eefa1394-f077d6.jpg");
const PYTHON = "C:\\Users\\USER\\AppData\\Local\\Programs\\Python\\Python312\\python.exe";
const ledgerFile = path.join(ROOT, "ledger.json");

function ensure() {
  fs.mkdirSync(ROOT, { recursive: true });
}

function ledger(): { spent: number; rows: { label: string; usd: number }[] } {
  if (!fs.existsSync(ledgerFile)) return { spent: 0, rows: [] };
  return JSON.parse(fs.readFileSync(ledgerFile, "utf8")) as { spent: number; rows: { label: string; usd: number }[] };
}

function charge(label: string, usd: number) {
  const book = ledger();
  if (book.spent + usd > CAP + 0.001) throw new Error(`M0b stops at USD ${CAP}. ${label} is $${usd} and spent is $${book.spent}.`);
  book.rows.push({ label, usd });
  book.spent = Math.round((book.spent + usd) * 10000) / 10000;
  fs.writeFileSync(ledgerFile, JSON.stringify(book, null, 2));
  console.log("spend", label, usd, "total", book.spent);
}

function secondsOf(file: string) {
  const ffprobe = (process.env.FFMPEG_PATH || "ffmpeg").replace(/ffmpeg(\.exe)?$/i, "ffprobe$1");
  const run = spawnSync(ffprobe, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8", windowsHide: true });
  return Number(run.stdout);
}

function sliceAudio(src: string, dest: string, start: number, dur: number) {
  const ffmpeg = process.env.FFMPEG_PATH || "ffmpeg";
  const run = spawnSync(ffmpeg, ["-y", "-ss", String(start), "-t", String(dur), "-i", src, "-acodec", "pcm_s16le", dest], { encoding: "utf8", windowsHide: true });
  if (run.status !== 0 || !fs.existsSync(dest)) throw new Error(`Could not slice audio ${dest}`);
}

function facePair(a: string, b: string) {
  const script = path.join(process.cwd(), "lib", "ugc-v3", "face_sface.py");
  const run = spawnSync(PYTHON, [script, "pair", a, b], { encoding: "utf8", windowsHide: true });
  const line = (run.stdout || "").trim().split(/\r?\n/).filter((row) => row.startsWith("{")).pop() || "";
  const parsed = JSON.parse(line) as { cosine: number | null };
  return parsed.cosine;
}

async function voice() {
  ensure();
  const dest = path.join(ROOT, "voice.wav");
  if (fs.existsSync(dest) && fs.statSync(dest).size > 1000) {
    console.log("voice exists", secondsOf(dest));
    return;
  }
  charge("qwen-tts", 0.05);
  try {
    const made = await qwenIndonesianVoice(dest);
    let dur = secondsOf(dest);
    console.log("voice", made.voice, dur);
    if (dur > 14.2 && dur <= 16) {
      const trimmed = `${dest}.trim.wav`;
      const ffmpeg = process.env.FFMPEG_PATH || "ffmpeg";
      const run = spawnSync(ffmpeg, ["-y", "-i", dest, "-t", "13.8", "-acodec", "pcm_s16le", trimmed], { windowsHide: true });
      if (run.status === 0) fs.renameSync(trimmed, dest);
      dur = secondsOf(dest);
      console.log("voice trimmed", dur);
    }
    fs.writeFileSync(path.join(ROOT, "voice-meta.json"), JSON.stringify({ ...made, durationSec: dur, script: VOICE_SCRIPT }, null, 2));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    fs.writeFileSync(path.join(ROOT, "voice-error.txt"), message);
    throw err;
  }
}

async function words() {
  ensure();
  const src = path.join(ROOT, "voice.wav");
  const dest = path.join(ROOT, "voice.words.json");
  if (fs.existsSync(dest)) return;
  const dur = secondsOf(src);
  charge("whisper-master", 0.02);
  const timed = await whisperWords(src, dur);
  fs.writeFileSync(dest, JSON.stringify({ durationSec: dur, words: timed }, null, 2));
  console.log("words", timed.length);
}

async function probeCombo() {
  ensure();
  const note = path.join(ROOT, "keyframe-audio-probe.json");
  if (fs.existsSync(note)) {
    console.log("probe exists");
    return;
  }
  const slot = requireSlot("wan-std");
  const voiceFile = path.join(ROOT, "voice.wav");
  const audioUrl = await publicHttpsUrl(voiceFile);
  const negatives = "cinematic, studio lighting, bokeh, color graded, smooth plastic skin, extra fingers, distorted text, watermark, subtitles, logo";
  const attempt = async (includeNegative: boolean) => {
    charge(includeNegative ? "wan-std keyframe+audio+negative 2s" : "wan-std keyframe+audio 2s", estimateUsd({ model: slot.rateModel, durationSec: 2, ok: true })?.usd || 0.14);
    const buf = await dashscopeWan3Video({
      prompt: "Vertical 9:16 phone selfie. She stays in frame and blinks once.",
      stillPath: HEAD,
      keyframe: true,
      referenceAudioUrls: [audioUrl],
      durationSec: 2,
      sound: true,
      promptExtend: false,
      negativePrompt: negatives,
      includeNegativePrompt: includeNegative,
      resolution: "720P",
      providerModel: slot.providerModel,
      engineId: slot.rateModel,
      ratio: "9:16",
    });
    const file = path.join(ROOT, includeNegative ? "probe-with-negative.mp4" : "probe-audio.mp4");
    fs.writeFileSync(file, buf);
    return { ok: true, includeNegative, file, bytes: buf.length, audio: mediaHasAudio(file) };
  };
  try {
    const first = await attempt(true);
    fs.writeFileSync(note, JSON.stringify({ combined: true, negativePromptAccepted: true, ...first }, null, 2));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/negative/i.test(message)) {
      try {
        const second = await attempt(false);
        fs.writeFileSync(note, JSON.stringify({ combined: true, negativePromptAccepted: false, negativeError: message.slice(0, 400), ...second }, null, 2));
        return;
      } catch (err2) {
        const again = err2 instanceof Error ? err2.message : String(err2);
        fs.writeFileSync(note, JSON.stringify({ combined: false, negativePromptAccepted: false, error: again.slice(0, 500) }, null, 2));
        return;
      }
    }
    fs.writeFileSync(note, JSON.stringify({ combined: false, error: message.slice(0, 500) }, null, 2));
  }
}

const PLATE_PROMPT = [
  "Vertical 9:16 photo taken on a smartphone front camera, held at arm's length slightly above eye level, slight imperfect framing.",
  "Auto exposure, warm lamp light mixed with daylight from a window on the left.",
  "The woman in the first photo keeps the same face and hair. She holds the white jar with the blue lid from the second photo close to the lens, label facing the camera, exact shape, color, and medicube label.",
  "Small bedroom in Jakarta, unmade bed, a phone charger on the side table. Lived-in. Realistic skin with pores. No studio lighting.",
].join(" ");

async function plates() {
  ensure();
  const engines = ["qwen-image-3.0", "seedream-5-pro", "nano-banana", "gpt-image-2.5"].filter((id) => Boolean(resolveRoute(id)));
  const picked = engines.slice(0, 2);
  if (picked.length < 2) throw new Error(`Need two ready image engines. Found ${picked.join(", ") || "none"}.`);
  const scores: { engine: string; file: string; cosine: number | null; error?: string }[] = [];
  for (const engine of picked) {
    const file = path.join(ROOT, `plate-${engine}.jpg`);
    if (!fs.existsSync(file)) {
      const usd = estimateUsd({ model: engine, units: 1, ok: true })?.usd || 0.09;
      charge(`plate ${engine}`, usd);
      try {
        const still = await generateStill(PLATE_PROMPT, { face: HEAD, extra: [PRODUCT] }, engine, { aspect: "9:16", kind: "on-model" });
        fs.writeFileSync(file, still.buffer);
      } catch (err) {
        scores.push({ engine, file, cosine: null, error: err instanceof Error ? err.message.slice(0, 300) : String(err) });
        continue;
      }
    }
    let cosine: number | null = null;
    try {
      cosine = facePair(HEAD, file);
    } catch (err) {
      scores.push({ engine, file, cosine: null, error: err instanceof Error ? err.message.slice(0, 200) : String(err) });
      continue;
    }
    scores.push({ engine, file, cosine });
    console.log("plate", engine, cosine);
  }
  scores.sort((a, b) => (b.cosine || 0) - (a.cosine || 0));
  const winner = scores.find((row) => row.cosine != null)?.engine || "";
  fs.writeFileSync(path.join(ROOT, "plates.json"), JSON.stringify({ picked, winner, scores }, null, 2));
}

async function renderOne(name: string, prompt: string, images: string[], audio: string, seconds: number) {
  const file = path.join(ROOT, `${name}.mp4`);
  if (fs.existsSync(file) && fs.statSync(file).size > 100_000) return file;
  const slot = requireSlot("wan-std");
  const usd = estimateUsd({ model: slot.rateModel, durationSec: seconds, ok: true })?.usd || seconds * 0.07;
  charge(`${name} wan-std ${seconds}s`, usd);
  const buf = await dashscopeWan3Video({
    prompt,
    referenceImagePaths: images,
    referenceAudioPaths: [audio],
    durationSec: seconds,
    sound: true,
    promptExtend: false,
    resolution: "720P",
    providerModel: slot.providerModel,
    engineId: slot.rateModel,
    ratio: "9:16",
  });
  fs.writeFileSync(file, buf);
  return file;
}

async function render() {
  ensure();
  const platesNote = JSON.parse(fs.readFileSync(path.join(ROOT, "plates.json"), "utf8")) as { winner?: string };
  if (!platesNote.winner) throw new Error("No plate winner.");
  const plate = path.join(ROOT, `plate-${platesNote.winner}.jpg`);
  const voiceFile = path.join(ROOT, "voice.wav");
  const slot = requireSlot("wan-std");
  const talking = compileUgcPrompt(slot, {
    device: "front camera selfie held at arm's length slightly above eye level",
    framing: "Medium close-up",
    cameraMotion: "She occasionally re-frames",
    performance: "She talks to the lens like a video call with a friend, half-smile, one pause before the second sentence",
    eyeLine: "to the lens, then down at the jar, then back to the lens",
    action: "She holds the jar close to the lens, label facing the camera",
    setting: "Small bedroom, unmade bed. On the side table: only a phone charger",
    market: "Jakarta",
    locale: "Indonesian",
    speech: "speak",
  });
  await renderOne("talking-review", talking, [plate, PRODUCT], voiceFile, 12);
  const hands = [
    "Adult hands bring the jar into frame from the bottom.",
    "Adult hands rotate the jar and one finger points at the label.",
    "Adult hands open the blue lid and lift one white pad out.",
  ];
  const image = slot.refTokens.image.replace("{n}", "1");
  const audio = slot.refTokens.audio.replace("{n}", "1");
  for (let i = 0; i < hands.length; i++) {
    const slice = path.join(ROOT, `voice-${i + 1}.wav`);
    if (!fs.existsSync(slice)) sliceAudio(voiceFile, slice, i * 4, 4);
    const prompt = [
      "Vertical 9:16 smartphone video, rear camera handheld close to the hands, face out of frame, slight handheld micro-shake, auto exposure.",
      hands[i],
      `${image} is the product: exact white jar, blue lid, and medicube label.`,
      "Bathroom counter in a Jakarta home. On the counter: only the jar, a folded towel, and a faucet.",
      `Off-screen voice matching ${audio}. Ambient room tone.`,
      "Raw unedited phone footage, realistic skin, no color grading.",
    ].join(" ");
    await renderOne(`hands-${i + 1}`, prompt, [PRODUCT], slice, 4);
  }
}

async function qc() {
  ensure();
  const threshold = requireSlot("wan-std") && JSON.parse(fs.readFileSync(path.join(process.cwd(), "lib", "ugc-v3", "ugc-v3.models.json"), "utf8")).qc.faceSimThreshold;
  const script = VOICE_SCRIPT.replace(/\.\.\./g, " ");
  const master = JSON.parse(fs.readFileSync(path.join(ROOT, "voice.words.json"), "utf8")) as { words: { w: string; start: number }[] };
  const rows = [];
  const talking = path.join(ROOT, "talking-review.mp4");
  const talkingWords = await whisperWords(talking, 12);
  charge("whisper talking", 0.02);
  const talkingWer = wordErrorRate(script, talkingWords.map((word) => word.w).join(" "));
  const talkingFrame = path.join(ROOT, "talking-frame.jpg");
  spawnSync(process.env.FFMPEG_PATH || "ffmpeg", ["-y", "-ss", "2", "-i", talking, "-frames:v", "1", talkingFrame], { windowsHide: true });
  const talkingFace = facePair(HEAD, talkingFrame);
  rows.push({
    skill: "talking-review",
    shot: "a-roll",
    mode: "plate",
    durationSec: 12,
    file: talking,
    faceSim: talkingFace,
    wer: talkingWer,
    audio: mediaHasAudio(talking),
    pass: mediaHasAudio(talking) && talkingFace != null && talkingFace >= threshold && talkingWer <= 0.15,
  });
  for (let i = 0; i < 3; i++) {
    const file = path.join(ROOT, `hands-${i + 1}.mp4`);
    const heard = await whisperWords(file, 4);
    charge(`whisper hands ${i + 1}`, 0.01);
    const slice = master.words.filter((word) => word.start >= i * 4 && word.start < (i + 1) * 4).map((word) => word.w).join(" ");
    const wer = wordErrorRate(slice, heard.map((word) => word.w).join(" "));
    rows.push({
      skill: "hands-demo",
      shot: `action-${i + 1}`,
      mode: "plate",
      durationSec: 4,
      file,
      faceSim: null,
      wer,
      audio: mediaHasAudio(file),
      pass: mediaHasAudio(file) && wer <= 0.15,
    });
  }
  fs.writeFileSync(path.join(ROOT, "qc.json"), JSON.stringify({ threshold, rows }, null, 2));
  console.log(JSON.stringify(rows, null, 2));
}

const stage = process.argv[2] || "all";
const steps: Record<string, () => Promise<void>> = { voice, words, probe: probeCombo, plates, render, qc };
async function main() {
  ensure();
  const order = stage === "all" ? ["voice", "words", "probe", "plates", "render", "qc"] : [stage];
  for (const name of order) {
    if (!steps[name]) throw new Error(`Unknown stage ${name}`);
    console.log("stage", name);
    await steps[name]();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
