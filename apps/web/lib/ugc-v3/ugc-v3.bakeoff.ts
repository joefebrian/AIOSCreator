import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { speakNarration } from "../factory-voice";
import { dataRoot } from "../paths";
import { spendStatus } from "../spend-cap";
import { bakeoffSlotIds, markNativeAudio, quoteSlot, readUgcCatalog, recordRouteEvidence, requireSlot } from "./catalog";
import { FACE_SIM_PASS, faceSimilarity, faceSimPass } from "./face-sim";
import { extractFrame, mediaHasAudio } from "./probe";
import { compileUgcPrompt, type UgcShotBrief } from "./prompt";
import { renderUgcTake } from "./render";

type Scene = UgcShotBrief & { id: string; route: string };

const SCENES: Scene[] = [
  {
    id: "talking-review",
    route: "a-roll-short",
    device: "front camera selfie held at arm's length slightly above eye level",
    framing: "Medium close-up",
    cameraMotion: "She occasionally re-frames",
    performance: "She talks to the lens like a video call with a friend, half-smile",
    eyeLine: "to the lens, then down at the product, then back to the lens",
    action: "She lifts the product close to the camera, label facing the lens",
    setting: "Small bedroom, unmade bed and a phone charger on the side table",
    market: "Jakarta",
    locale: "Indonesian",
    speech: "speak",
  },
  {
    id: "unbox",
    route: "demo-motion",
    device: "rear camera, handheld",
    framing: "Close-up of her hands and the box",
    cameraMotion: "Handheld drift",
    performance: "She looks at the product, then back toward the lens",
    eyeLine: "to the product, then to the lens",
    action: "She opens the packaging and sets the product on the table",
    setting: "Kitchen table with a mug and a charger",
    market: "Jakarta",
    locale: "Indonesian",
    speech: "speak",
  },
  {
    id: "hands-demo",
    route: "broll",
    device: "rear camera handheld, close to the hands",
    framing: "Close-up, her face stays out of frame",
    cameraMotion: "Slight handheld drift",
    performance: "Adult hands turn the product",
    eyeLine: "off",
    action: "Adult hands rotate the product and tap the label",
    setting: "Bathroom counter with a towel",
    market: "Jakarta",
    locale: "Indonesian",
    speech: "speak",
  },
];

type Manifest = {
  characterId: string;
  characterImage: string;
  productId: string;
  skuId: string;
  productImage: string;
  voiceId: string;
  market: string;
  locale: string;
};

type Row = {
  scene: string;
  slotId: string;
  status: "ok" | "error" | "skipped";
  file?: string;
  providerJobId?: string;
  costUsd?: number;
  resolution?: string;
  audioStream?: boolean;
  face?: { available: boolean; cosine: number | null; note: string; pass: boolean };
  error?: string;
  ms?: number;
};

function manifestPath() {
  return path.join(dataRoot(), "db", "ugc-v3-bakeoff.json");
}

function outDir() {
  const dir = path.join(dataRoot(), "media", "ugc-v3", "bakeoff");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function reportPath() {
  return path.join(process.cwd(), "..", "..", "docs", "ugc-factory-v3", "bakeoff-m0.json");
}

function readReport(): Row[] {
  const file = reportPath();
  if (!fs.existsSync(file)) return [];
  try {
    return (JSON.parse(fs.readFileSync(file, "utf8")) as { rows?: Row[] }).rows || [];
  } catch {
    return [];
  }
}

function writeReport(rows: Row[], note: string) {
  const file = reportPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const payload = { at: new Date().toISOString(), note, rows };
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), "utf8");
  fs.renameSync(tmp, file);
}

function loadManifest(): Manifest {
  const file = manifestPath();
  if (!fs.existsSync(file)) throw new Error(`Bake-off manifest is missing: ${file}`);
  const row = JSON.parse(fs.readFileSync(file, "utf8")) as Manifest;
  if (!row.characterImage || !fs.existsSync(row.characterImage)) throw new Error("Bake-off character image is missing.");
  if (!row.productImage || !fs.existsSync(row.productImage)) throw new Error("Bake-off product image is missing.");
  if (!row.characterId || !row.productId || !row.skuId) throw new Error("Bake-off manifest needs characterId, productId, and skuId.");
  return row;
}

function audioSeconds(file: string) {
  const ffprobe = (process.env.FFMPEG_PATH || "ffmpeg").replace(/ffmpeg(\.exe)?$/i, "ffprobe$1");
  const probed = spawnSync(ffprobe, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8", windowsHide: true });
  return Number(probed.stdout);
}

function cachedVoice() {
  const dir = path.join(dataRoot(), "media", "ugc-factory-vo", "_cache");
  if (!fs.existsSync(dir)) return "";
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith(".mp3")) continue;
    const file = path.join(dir, name);
    const duration = audioSeconds(file);
    if (duration >= 2.5 && duration <= 12) return file;
  }
  return "";
}

let voiceNote = "fresh market voice";

async function voiceFile(manifest: Manifest) {
  const dest = path.join(outDir(), "voice.mp3");
  if (fs.existsSync(dest) && fs.statSync(dest).size > 500) {
    voiceNote = "reused the bake-off voice file already on disk";
  } else {
    try {
      const spoken = await speakNarration(
        "Jujur ya, teksturnya ringan banget, dan wanginya juga kalem.",
        manifest.voiceId || "id-ID-GadisNeural",
      );
      fs.copyFileSync(spoken.file, dest);
      fs.rmSync(spoken.dir, { recursive: true, force: true });
      voiceNote = `fresh market voice ${spoken.engine}`;
    } catch (err) {
      const fallback = cachedVoice();
      if (!fallback) throw err;
      fs.copyFileSync(fallback, dest);
      const message = err instanceof Error ? err.message : String(err);
      voiceNote = `market voice failed (${message.slice(0, 160)}). Used an existing factory voice clip.`;
      console.error(voiceNote);
    }
  }
  const duration = audioSeconds(dest);
  if (Number.isFinite(duration) && duration < 2.2) {
    const padded = `${dest}.pad.mp3`;
    const ffmpeg = process.env.FFMPEG_PATH || "ffmpeg";
    const run = spawnSync(ffmpeg, ["-y", "-i", dest, "-af", "apad=pad_dur=2", padded], { encoding: "utf8", windowsHide: true });
    if (run.status === 0 && fs.existsSync(padded)) fs.renameSync(padded, dest);
  }
  return dest;
}

function keyOf(scene: string, slotId: string) {
  return `${scene}:${slotId}`;
}

async function main() {
  const dry = process.argv.includes("--dry");
  const manifest = loadManifest();
  const slots = bakeoffSlotIds();
  const seconds = 5;
  const quotes = slots.map((id) => ({ id, usd: quoteSlot(id, seconds) }));
  const plan = SCENES.flatMap((scene) => quotes.map((slot) => ({ scene: scene.id, slotId: slot.id, usd: slot.usd })));
  const estimate = Math.round(plan.reduce((sum, row) => sum + row.usd, 0) * 10000) / 10000;
  const spend = spendStatus(estimate);
  console.log(JSON.stringify({ dry, estimate, spend: spend.message, slots: quotes }, null, 2));
  if (dry) return;

  const audio = await voiceFile(manifest);
  const prior = readReport();
  const rows = prior.filter((row) => row.status === "ok");
  const done = new Set(rows.map((row) => keyOf(row.scene, row.slotId)));
  let remaining = spendStatus(0).remainingUsd;

  for (const scene of SCENES) {
    for (const slotId of slots) {
      const id = keyOf(scene.id, slotId);
      if (done.has(id)) continue;
      const usd = quoteSlot(slotId, seconds);
      if (spendStatus(usd).blocked) {
        rows.push({ scene: scene.id, slotId, status: "skipped", error: `Spend cap would block this ${usd} USD take.`, costUsd: usd });
        writeReport(rows, "stopped by spend cap");
        continue;
      }
      const slot = requireSlot(slotId);
      const prompt = compileUgcPrompt(slot, { ...scene, market: manifest.market || scene.market, locale: manifest.locale || scene.locale });
      const started = Date.now();
      try {
        const result = await renderUgcTake({
          slotId,
          prompt,
          characterImage: manifest.characterImage,
          productImage: manifest.productImage,
          audioPath: audio,
          seconds,
          ratio: "9:16",
          speaks: true,
          referenceId: scene.id,
          dnaVersion: null,
          productId: manifest.productId,
          skuId: manifest.skuId,
          characterId: manifest.characterId,
          voiceId: manifest.voiceId || "id-ID-GadisNeural",
          scriptVersion: "m0",
          shotId: scene.id,
        });
        const file = path.join(outDir(), `${scene.id}-${slotId}.mp4`);
        fs.writeFileSync(file, result.buffer);
        fs.writeFileSync(file.replace(/\.mp4$/, ".lineage.json"), JSON.stringify(result.lineage, null, 2));
        const frame = file.replace(/\.mp4$/, ".jpg");
        const audioStream = mediaHasAudio(file);
        if (audioStream) markNativeAudio(slotId, true);
        const framed = extractFrame(file, frame, 1);
        const face = framed ? faceSimilarity(manifest.characterImage, frame) : { available: false, cosine: null, note: "frame extract failed" };
        rows.push({
          scene: scene.id,
          slotId,
          status: "ok",
          file,
          providerJobId: result.lineage.providerJobId,
          costUsd: result.lineage.costUsd,
          resolution: result.resolution,
          audioStream,
          face: { ...face, pass: faceSimPass(face) },
          ms: Date.now() - started,
        });
        remaining -= usd;
        console.log("ok", id, result.lineage.providerJobId, "audio", audioStream, "face", face.cosine);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        rows.push({ scene: scene.id, slotId, status: "error", error: message.slice(0, 500), ms: Date.now() - started });
        console.error("error", id, message.slice(0, 300));
      }
      writeReport(rows, `remaining about ${remaining.toFixed(2)} USD`);
    }
  }

  const catalog = readUgcCatalog();
  for (const scene of SCENES) {
    const attempts = rows.filter((row) => row.scene === scene.id);
    const passed = attempts.filter((row) => row.status === "ok" && row.face?.pass);
    passed.sort((a, b) => (a.costUsd || 0) - (b.costUsd || 0));
    const primary = passed[0]?.slotId || null;
    const fallback = passed[1]?.slotId || null;
    const evidence = attempts.map((row) => {
      if (row.status === "ok") return `${row.slotId} job ${row.providerJobId} audio=${row.audioStream} face=${row.face?.cosine ?? "n/a"} pass=${row.face?.pass} ${row.face?.note || ""}`.trim();
      return `${row.slotId} ${row.status}: ${row.error || ""}`;
    }).join(" | ");
    if (catalog.routing[scene.route]) recordRouteEvidence(scene.route, evidence || "no attempts", primary, fallback);
  }
  const faceNote = `${voiceNote} Face pass threshold ${FACE_SIM_PASS} is the PRD target. It is not calibrated on a larger set.`;
  writeReport(rows, faceNote);
  console.log(faceNote);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
