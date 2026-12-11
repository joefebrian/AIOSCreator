/**
 * Missing Adult 18+ chip thumbs only. Qwen Image 2.1 Viggle turbo, no character plate.
 * Skips a preview file that is already on disk. One image at a time.
 */
import fs from "node:fs";
import path from "node:path";
import { PRESET_CATEGORIES } from "../lib/prompt-presets";

const root = path.resolve(process.cwd(), "../../data");
const presetDir = path.join(root, "media", "presets");
const logPath = path.join(process.env.LOCALAPPDATA || root, "CreatorOS", "logs", "adult-thumbs.log");
const dry = process.argv.includes("--dry");

function log(line: string) {
  const text = `${new Date().toISOString()} ${line}`;
  fs.mkdirSync(path.dirname(logPath), { recursive: true });
  fs.appendFileSync(logPath, text + "\n");
  console.log(text);
}

function fileFor(preview: string) {
  const name = preview.replace(/^\/api\/media\/presets\//, "");
  if (!name || name.includes("..") || name.includes("/") || name.includes("\\")) throw new Error(`bad preview ${preview}`);
  return path.join(presetDir, name);
}

const adult = PRESET_CATEGORIES.find((cat) => cat.id === "adult");
if (!adult) throw new Error("Adult 18+ category missing");

const jobs = adult.options.flatMap((opt) => {
  const preview = opt.preview || "";
  if (!preview.startsWith("/api/media/presets/")) return [];
  const dest = fileFor(preview);
  if (fs.existsSync(dest) && fs.statSync(dest).size > 20_000) return [];
  const avoid = [adult.negative, opt.negative].filter(Boolean).join(", ");
  const prompt = [opt.prompt, "Adult woman, about 28.", avoid ? `Avoid: ${avoid}` : ""].filter(Boolean).join("\n");
  return [{ id: opt.id, dest, prompt }];
});

log(`missing ${jobs.length}${dry ? " dry" : ""}`);
if (dry) {
  for (const job of jobs) log(`would ${path.basename(job.dest)}`);
  process.exit(0);
}

async function one(job: { id: string; dest: string; prompt: string }) {
  const res = await fetch("http://127.0.0.1:3000/api/jobs/image", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt: job.prompt,
      engineId: "qwen-image-2.1-viggle",
      aspect: "3:4",
      source: "workspace",
    }),
    signal: AbortSignal.timeout(12 * 60 * 1000),
  });
  const json = (await res.json()) as { id?: string; mediaPath?: string; error?: string; status?: string };
  if (!res.ok || json.status === "failed" || !json.mediaPath) {
    throw new Error(json.error || `HTTP ${res.status}`);
  }
  if (!fs.existsSync(json.mediaPath)) throw new Error("image file missing");
  fs.mkdirSync(presetDir, { recursive: true });
  fs.copyFileSync(json.mediaPath, job.dest);
  log(`ok ${job.id} ${fs.statSync(job.dest).size}`);
}

async function main() {
  let failed = 0;
  for (const job of jobs) {
    try {
      await one(job);
    } catch (err) {
      failed += 1;
      log(`fail ${job.id} ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  log(`done ok ${jobs.length - failed} fail ${failed}`);
  process.exit(failed ? 1 : 0);
}

void main();
