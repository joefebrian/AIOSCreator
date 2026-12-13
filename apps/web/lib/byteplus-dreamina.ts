import fs from "node:fs";
import path from "node:path";
import { registerVirtualPortrait } from "./byteplus-assets";
import { dreaminaModel, SEEDANCE_MODEL_ID, seedanceEditFields } from "./factory-wizard";
import { dataRoot } from "./paths";
import { assertSpendAllowed } from "./spend-cap";

export const BYTEPLUS_VIDEO_BASE = "https://ark.ap-southeast.bytepluses.com/api/v3";

export function byteplusFactoryConfig() {
  const file = path.join(dataRoot(), "db", "factory-byteplus.json");
  const saved = JSON.parse(fs.readFileSync(file, "utf8")) as { apiKey?: string; baseURL?: string; model?: string };
  const apiKey = (saved.apiKey || "").trim();
  if (!apiKey) throw new Error("UGC Factory BytePlus key is missing.");
  return {
    apiKey,
    baseURL: (saved.baseURL || BYTEPLUS_VIDEO_BASE).replace(/\/$/, ""),
    model: dreaminaModel(saved.model || ""),
  };
}

function mimeOf(file: string) {
  const ext = path.extname(file).toLowerCase();
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  return "image/png";
}

function dataUrl(file: string) {
  const b64 = fs.readFileSync(file).toString("base64");
  return `data:${mimeOf(file)};base64,${b64}`;
}

function safeError(message: string) {
  return message.replace(/VxCg[A-Za-z0-9_.-]+/g, "key…").replace(/sk-[A-Za-z0-9_-]+/g, "sk-…").slice(0, 280);
}

type TaskJson = {
  id?: string;
  status?: string;
  error?: { message?: string } | string;
  content?: { video_url?: string };
  message?: string;
};

function hostFailure(body: string) {
  const title = body.match(/<title>([^<]+)<\/title>/i)?.[1]?.replace(/\s+/g, " ").trim();
  if (title) return title.slice(0, 80);
  return body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
}

/** The upload response points at an HTML page. The mp4 link inside it is the one Seedance can fetch. */
export function directTmpfilesUrl(html: string) {
  return html.match(/https:\/\/tmpfiles\.org\/dl\/\d+\.[a-z0-9]+\/[^"'\\\s>]+\.mp4/i)?.[0] || "";
}

async function assertMp4(url: string) {
  const probe = await fetch(url, { headers: { Range: "bytes=0-15" }, signal: AbortSignal.timeout(30_000) });
  const start = Buffer.from(await probe.arrayBuffer());
  if (!probe.ok || !start.includes(Buffer.from("ftyp"))) throw new Error("The public URL did not return a video file.");
  return url;
}

/** Seedance reference_video accepts only an https URL it can download, not a data URL. */
export async function publishReferenceVideo(file: string) {
  if (/^https:\/\//i.test(file)) return assertMp4(file);
  const bytes = fs.statSync(file).size;
  if (bytes > 50_000_000) throw new Error(`The reference video is ${Math.round(bytes / 1_000_000)} MB. Seedance can fetch a public video up to 50 MB.`);
  const form = new FormData();
  form.set("file", new Blob([fs.readFileSync(file)], { type: "video/mp4" }), path.basename(file) || "reference.mp4");
  const res = await fetch("https://tmpfiles.org/api/v1/upload", {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(180_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Seedance needs a public video URL. The temporary host failed. ${hostFailure(text)}`);
  let page = "";
  try {
    page = String((JSON.parse(text) as { data?: { url?: string } }).data?.url || "");
  } catch {
    page = "";
  }
  if (!page.startsWith("https://tmpfiles.org/")) throw new Error("Seedance needs a public video URL. The temporary host did not return one.");
  const listing = page.includes("/dl/") ? page : page.replace("https://tmpfiles.org/", "https://tmpfiles.org/dl/");
  const htmlRes = await fetch(listing, { signal: AbortSignal.timeout(30_000) });
  const html = await htmlRes.text();
  const direct = directTmpfilesUrl(html);
  if (!direct) throw new Error("Seedance needs a public video URL. The temporary host did not return a video file.");
  return assertMp4(direct);
}

/** Seedance on BytePlus. The creator is a virtual-portrait asset. The product stays a reference image. Duplicate and Adapt send the source video. */
export async function byteplusDreaminaVideo(input: {
  person: string;
  product: string;
  prompt: string;
  seconds: number;
  ratio: "9:16" | "16:9" | "1:1";
  model: string;
  mode?: "duplicate" | "adapt" | "new";
  sourceVideo?: string;
  replaceProduct?: boolean;
  replaceCreator?: boolean;
  generateAudio?: boolean;
}) {
  const cfg = byteplusFactoryConfig();
  const model = dreaminaModel(input.model || cfg.model);
  const mode = input.mode || "new";
  const content: Record<string, unknown>[] = [{ type: "text", text: imageLabels(input.prompt) }];
  const sendVideo = mode !== "new" && Boolean(input.sourceVideo);
  if (mode === "new") {
    if (!input.person) throw new Error("Add a creator photo. Seedance registers it as a virtual portrait.");
    content.push(await portraitRef(input.person));
    if (input.product) content.push(productRef(input.product));
  } else if (sendVideo) {
    content.push({ type: "video_url", video_url: { url: await publishReferenceVideo(input.sourceVideo || "") }, role: "reference_video" });
    if (input.replaceProduct !== false && input.product) content.push(productRef(input.product));
    if (input.replaceCreator && input.person) content.push(await portraitRef(input.person));
  } else {
    if (!input.product) throw new Error("A face reference is not sent to Seedance. Add the product photo.");
    content.push(productRef(input.product));
  }
  const edit = seedanceEditFields(mode, sendVideo);
  return runSeedanceTask(cfg, {
    model,
    content,
    duration: edit ? edit.duration : input.seconds,
    ratio: edit ? edit.ratio : input.ratio,
    resolution: "720p",
    generate_audio: input.generateAudio !== false,
    watermark: false,
  });
}

export const SEEDANCE_REF_AUDIO_MAX = 10;
export const SEEDANCE_REF_IMAGE_MAX = 30;

/** Ark content part. Audio is a public https URL, role reference_audio. */
export function seedanceReferenceContent(input: {
  prompt: string;
  imageUrls: string[];
  audioUrls?: string[];
}) {
  const images = input.imageUrls.filter(Boolean);
  const audios = (input.audioUrls || []).filter(Boolean);
  if (images.length > SEEDANCE_REF_IMAGE_MAX) throw new Error(`Seedance accepts ${SEEDANCE_REF_IMAGE_MAX} reference images. Got ${images.length}.`);
  if (audios.length > SEEDANCE_REF_AUDIO_MAX) throw new Error(`Seedance accepts ${SEEDANCE_REF_AUDIO_MAX} reference audio clips. Got ${audios.length}.`);
  const content: Record<string, unknown>[] = [{ type: "text", text: input.prompt }];
  for (const url of images) content.push({ type: "image_url", image_url: { url }, role: "reference_image" });
  for (const url of audios) {
    if (!/^https:\/\//i.test(url)) throw new Error("Seedance reference audio must be a public https URL.");
    content.push({ type: "audio_url", audio_url: { url }, role: "reference_audio" });
  }
  return content;
}

async function runSeedanceTaskDetailed(cfg: { apiKey: string; baseURL: string }, body: Record<string, unknown>) {
  const created = await fetch(`${cfg.baseURL}/contents/generations/tasks`, {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
  const createdJson = (await created.json().catch(() => ({}))) as TaskJson;
  if (!created.ok) throw new Error(safeError(createdJson.error && typeof createdJson.error !== "string" ? createdJson.error.message || created.statusText : createdJson.message || `BytePlus HTTP ${created.status}`));
  const taskId = createdJson.id;
  if (!taskId) throw new Error("BytePlus returned no task id.");
  for (let i = 0; i < 90; i++) {
    await new Promise((resolve) => setTimeout(resolve, 10_000));
    const res = await fetch(`${cfg.baseURL}/contents/generations/tasks/${encodeURIComponent(taskId)}`, {
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
      signal: AbortSignal.timeout(20_000),
    });
    const json = (await res.json().catch(() => ({}))) as TaskJson;
    if (!res.ok) throw new Error(safeError(json.message || `BytePlus HTTP ${res.status}`));
    const status = (json.status || "").toLowerCase();
    if (status === "succeeded" || status === "success" || status === "completed") {
      const url = json.content?.video_url;
      if (!url) throw new Error("BytePlus finished with no video url.");
      const file = await fetch(url, { signal: AbortSignal.timeout(180_000) });
      if (!file.ok) throw new Error(`Video download HTTP ${file.status}`);
      return { buffer: Buffer.from(await file.arrayBuffer()), providerJobId: taskId };
    }
    if (status === "failed" || status === "cancelled" || status === "expired") {
      const reason = typeof json.error === "string" ? json.error : json.error?.message || status;
      throw new Error(safeError(reason));
    }
  }
  throw new Error("BytePlus timed out waiting for the clip.");
}

async function runSeedanceTask(cfg: { apiKey: string; baseURL: string }, body: Record<string, unknown>) {
  return (await runSeedanceTaskDetailed(cfg, body)).buffer;
}

/** Reference images plus reference audio. model is the provider id from ugc-v3.models.json. A face is registered only when portraitFirst is set. */
export async function byteplusSeedanceReference(input: {
  model: string;
  rateModel: string;
  prompt: string;
  imagePaths: string[];
  audioUrls?: string[];
  seconds: number;
  ratio: "9:16" | "16:9" | "1:1";
  resolution?: "480p" | "720p" | "1080p";
  generateAudio?: boolean;
  portraitFirst?: boolean;
}) {
  const model = input.model.trim();
  const rateModel = input.rateModel.trim();
  if (!model) throw new Error("Seedance model id is missing.");
  if (!rateModel) throw new Error("Seedance rate card is missing.");
  const images = input.imagePaths.filter((file) => file && fs.existsSync(file));
  if (!images.length) throw new Error("Seedance needs a reference image.");
  const seconds = Math.round(input.seconds || 5);
  if (seconds < 4 || seconds > 30) throw new Error(`Seedance accepts 4–30 seconds. Got ${seconds}.`);
  assertSpendAllowed({ model: rateModel, durationSec: seconds });
  const resolution = input.resolution || "720p";
  const imageUrls: string[] = [];
  for (let i = 0; i < images.length; i++) {
    if (input.portraitFirst && i === 0) {
      const id = await registerVirtualPortrait(images[i]);
      imageUrls.push(`asset://${id}`);
    } else {
      imageUrls.push(dataUrl(images[i]));
    }
  }
  const content = seedanceReferenceContent({
    prompt: input.prompt,
    imageUrls,
    audioUrls: input.audioUrls,
  });
  const cfg = byteplusFactoryConfig();
  const result = await runSeedanceTaskDetailed(cfg, {
    model,
    content,
    duration: seconds,
    ratio: input.ratio,
    resolution,
    generate_audio: input.generateAudio !== false,
    watermark: false,
  });
  return { ...result, generateAudio: input.generateAudio !== false, resolution };
}

/** ShortDrama and Studio Seedance. Episode 1 is a still. The next episode continues the previous clip. */
export async function byteplusSeedanceClip(input: {
  stillPath: string;
  prompt: string;
  seconds: number;
  extraPaths?: string[];
  videoPath?: string;
}) {
  const cfg = byteplusFactoryConfig();
  const model = cfg.model || SEEDANCE_MODEL_ID;
  const prompt = imageLabels((input.prompt || "").trim() || "Continue the scene. Keep the same person, wardrobe, and place.");
  const content: Record<string, unknown>[] = [{ type: "text", text: prompt }];
  const extras = (input.extraPaths || []).filter((file) => file && file !== input.stillPath && fs.existsSync(file)).slice(0, 7);
  const images = [input.stillPath, ...extras].filter((file) => file && fs.existsSync(file));
  if (!images.length) throw new Error("Seedance needs an opening still.");
  if (input.videoPath) {
    content.push({ type: "video_url", video_url: { url: await publishReferenceVideo(input.videoPath) }, role: "reference_video" });
  }
  for (const file of images) {
    const id = await registerVirtualPortrait(file);
    content.push({ type: "image_url", image_url: { url: `asset://${id}` }, role: "reference_image" });
  }
  const seconds = Math.min(30, Math.max(4, Math.round(input.seconds || 5)));
  return runSeedanceTask(cfg, {
    model,
    content,
    duration: input.videoPath ? -1 : seconds,
    ratio: input.videoPath ? "adaptive" : "9:16",
    resolution: "720p",
    generate_audio: true,
    watermark: false,
  });
}

/** Freestyle composer. Images go as files. A clip goes as a reference video. Faces are not registered as portraits. */
export async function byteplusFreestyleVideo(input: {
  prompt: string;
  imagePaths?: string[];
  videoPath?: string;
  seconds: number;
  ratio: "9:16" | "16:9" | "1:1";
}) {
  const cfg = byteplusFactoryConfig();
  const images = (input.imagePaths || []).filter((file) => file && fs.existsSync(file)).slice(0, 3);
  const video = input.videoPath && fs.existsSync(input.videoPath) ? input.videoPath : "";
  const prompt = imageLabels((input.prompt || "").trim() || "Follow the references.");
  if (!prompt.trim()) throw new Error("Describe the video or add a reference.");
  const content: Record<string, unknown>[] = [{ type: "text", text: prompt }];
  if (video) {
    content.push({ type: "video_url", video_url: { url: await publishReferenceVideo(video) }, role: "reference_video" });
  }
  for (const file of images) content.push(productRef(file));
  const seconds = Math.min(15, Math.max(4, Math.round(input.seconds || 5)));
  return runSeedanceTask(cfg, {
    model: cfg.model || SEEDANCE_MODEL_ID,
    content,
    duration: video ? -1 : seconds,
    ratio: video ? "adaptive" : input.ratio,
    resolution: "720p",
    generate_audio: true,
    watermark: false,
  });
}

function imageLabels(prompt: string) {
  return prompt.replace(/@\s*Image\s*(\d+)/gi, (_, n: string) => `Image ${n}`);
}

async function portraitRef(file: string) {
  const id = await registerVirtualPortrait(file);
  return { type: "image_url", image_url: { url: `asset://${id}` }, role: "reference_image" };
}

function productRef(file: string) {
  return { type: "image_url", image_url: { url: dataUrl(file) }, role: "reference_image" };
}
