import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { after, NextResponse } from "next/server";
import { byteplusFreestyleVideo } from "@/lib/byteplus-dreamina";
import { probeDuration } from "@/lib/cloud-video";
import { logCloudUsage } from "@/lib/cloud-usage";
import { dataRoot, mediaUrlToPath, motionFile, uploadFile } from "@/lib/paths";
import { assertSpendAllowed, SpendCapError } from "@/lib/spend-cap";
import { insertJob, updateJob, type Job } from "@/lib/store";

export const runtime = "nodejs";
export const maxDuration = 1800;

const IMAGE_EXT = new Set([".png", ".jpg", ".jpeg", ".webp"]);
const VIDEO_EXT = new Set([".mp4", ".webm", ".mov"]);
const RATIOS = new Set(["9:16", "16:9", "1:1"]);

function localMedia(url: string) {
  if (!url.startsWith("/api/media/")) throw new Error("That reference is not a local file.");
  const abs = path.resolve(mediaUrlToPath(url));
  const root = path.resolve(path.join(dataRoot(), "media"));
  const rel = path.relative(root, abs);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) throw new Error("That reference is not a local file.");
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) throw new Error("That reference is not on disk.");
  return abs;
}

function explain(message: string) {
  if (/real person|PrivacyInformation/i.test(message)) {
    return "BytePlus refused this image as a real person. This page sends the file as-is and does not register a portrait. Use a product photo, a scene, or a reference clip.";
  }
  if (/active subscription|premium plan/i.test(message)) {
    return "BytePlus blocked the call. This page does not use the portrait library.";
  }
  return message.slice(0, 280);
}

async function saveUpload(req: Request) {
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "file required" }, { status: 400 });
  const ext = path.extname(file.name || "").toLowerCase().replace(".jpeg", ".jpg");
  const image = IMAGE_EXT.has(ext);
  const video = VIDEO_EXT.has(ext);
  if (!image && !video) return NextResponse.json({ error: "Use a png, jpeg, webp, mp4, webm, or mov." }, { status: 400 });
  if (image && file.size > 8 * 1024 * 1024) return NextResponse.json({ error: "Image is over 8MB." }, { status: 400 });
  if (video && file.size > 50 * 1024 * 1024) return NextResponse.json({ error: "Clip is over 50MB." }, { status: 400 });
  const id = randomUUID();
  const dest = uploadFile(id, ext);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, Buffer.from(await file.arrayBuffer()));
  return NextResponse.json({ mediaUrl: `/api/media/uploads/${id}${ext}`, kind: image ? "image" : "video" });
}

export async function POST(req: Request) {
  const type = req.headers.get("content-type") || "";
  if (type.includes("multipart/form-data")) return saveUpload(req);

  const body = (await req.json().catch(() => ({}))) as {
    prompt?: string;
    imageUrls?: string[];
    videoUrl?: string;
    durationSec?: number;
    ratio?: string;
  };
  const prompt = String(body.prompt || "").trim().slice(0, 4000);
  const ratio = RATIOS.has(String(body.ratio)) ? (body.ratio as "9:16" | "16:9" | "1:1") : "9:16";
  let imagePaths: string[] = [];
  let videoPath = "";
  try {
    imagePaths = (Array.isArray(body.imageUrls) ? body.imageUrls : [])
      .map((url) => localMedia(String(url || "")))
      .filter((file) => IMAGE_EXT.has(path.extname(file).toLowerCase()))
      .slice(0, 3);
    if (body.videoUrl) {
      videoPath = localMedia(String(body.videoUrl));
      if (!VIDEO_EXT.has(path.extname(videoPath).toLowerCase())) throw new Error("The reference clip must be mp4, webm, or mov.");
    }
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 400 });
  }
  if (!prompt && !imagePaths.length && !videoPath) {
    return NextResponse.json({ error: "Describe the video or add a reference." }, { status: 400 });
  }
  if (!imagePaths.length && !videoPath && prompt.length < 8) {
    return NextResponse.json({ error: "Describe the video in a sentence." }, { status: 400 });
  }
  let billed = Math.min(15, Math.max(4, Math.round(Number(body.durationSec) || 5)));
  if (videoPath) {
    const seconds = probeDuration(videoPath);
    if (!seconds) return NextResponse.json({ error: "Could not read the reference length." }, { status: 400 });
    if (seconds < 4 || seconds > 30) {
      return NextResponse.json({ error: `This clip is ${Math.round(seconds)}s. Seedance accepts 4–30s.` }, { status: 400 });
    }
    billed = Math.round(seconds);
  }
  try {
    assertSpendAllowed({ model: "seedance-2-5", durationSec: billed });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: err instanceof SpendCapError ? 402 : 400 });
  }

  const now = new Date().toISOString();
  const job: Job = {
    id: randomUUID(),
    module: "production",
    kind: "motion",
    input: [prompt || "Follow the references.", ...imagePaths.map((file) => path.basename(file)), videoPath ? path.basename(videoPath) : ""]
      .filter(Boolean)
      .join(" | "),
    status: "running",
    createdAt: now,
    updatedAt: now,
    model: "seedance-2-5",
    provider: "byteplus",
    source: "freestyle",
  };
  insertJob(job);
  const dest = motionFile(job.id);
  const destUrl = `/api/media/motion/${job.id}.mp4`;
  const started = Date.now();
  after(async () => {
    try {
      updateJob(job.id, { progress: videoPath ? "Uploading the reference clip…" : "Sending to Seedance…" });
      const buffer = await byteplusFreestyleVideo({
        prompt,
        imagePaths,
        videoPath: videoPath || undefined,
        seconds: billed,
        ratio,
      });
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, buffer);
      updateJob(job.id, { status: "completed", progress: undefined, mediaPath: dest, mediaUrl: destUrl });
      logCloudUsage({
        at: new Date().toISOString(),
        accountId: "factory-byteplus",
        providerId: "byteplus",
        model: "seedance-2-5",
        ok: true,
        ms: Date.now() - started,
        jobId: job.id,
        kind: "motion",
        durationSec: billed,
        resolution: "720p",
      });
    } catch (err) {
      const message = explain(err instanceof Error ? err.message : String(err));
      updateJob(job.id, { status: "failed", error: message, progress: undefined });
      logCloudUsage({
        at: new Date().toISOString(),
        accountId: "factory-byteplus",
        providerId: "byteplus",
        model: "seedance-2-5",
        ok: false,
        ms: Date.now() - started,
        jobId: job.id,
        kind: "motion",
        durationSec: billed,
        resolution: "720p",
        error: message,
      });
    }
  });
  return NextResponse.json(job, { status: 202 });
}
