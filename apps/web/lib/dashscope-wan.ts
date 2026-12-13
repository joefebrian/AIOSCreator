import fs from "node:fs";
import { bumpAccountUsage, getWanAccount } from "./api-providers";
import { cloudHttpError } from "./cloud-router";
import { logCloudUsage } from "./cloud-usage";
import { hostPublicFile } from "./cloud-video";
import { assertSpendAllowed } from "./spend-cap";

type WanTask = {
  output?: { task_id?: string; task_status?: string; video_url?: string; code?: string; message?: string };
  code?: string;
  message?: string;
};

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function isNetFail(err: unknown) {
  const msg = err instanceof Error ? err.message : String(err);
  const code = err && typeof err === "object" && "cause" in err ? String((err as { cause?: { code?: string } }).cause?.code || "") : "";
  return /fetch failed|ECONNRESET|ETIMEDOUT|UND_ERR|socket|network|aborted/i.test(`${msg} ${code}`);
}

async function fetchRetry(url: string, init: RequestInit, tries = 4) {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await fetch(url, init);
    } catch (err) {
      last = err;
      if (!isNetFail(err) || i === tries - 1) throw err;
      await sleep(1500 * (i + 1));
    }
  }
  throw last instanceof Error ? last : new Error("fetch failed");
}

function wanAccount() {
  return getWanAccount();
}

/** Singapore Model Studio video API. Not China Beijing. */
export const WAN_SINGAPORE_ROOT = "https://dashscope-intl.aliyuncs.com";
export const WAN_SINGAPORE_API = `${WAN_SINGAPORE_ROOT}/api/v1`;

export function wanApiRoot(baseURL?: string) {
  const raw = (baseURL || WAN_SINGAPORE_ROOT).trim();
  try {
    const u = new URL(raw.includes("://") ? raw : `https://${raw}`);
    const host = u.hostname.toLowerCase();
    if (host.includes("dashscope-intl")) return WAN_SINGAPORE_ROOT;
    if (host === "dashscope.aliyuncs.com" || host === "dashscope.aliyun.com" || host.endsWith(".aliyun.com")) {
      return WAN_SINGAPORE_ROOT;
    }
    if (host.endsWith(".aliyuncs.com")) return `${u.protocol}//${u.host}`;
  } catch {
    /* ignore */
  }
  return WAN_SINGAPORE_ROOT;
}

function mimeFor(path: string) {
  const e = path.toLowerCase();
  if (e.endsWith(".png")) return "image/png";
  if (e.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}

/** I2V: still is ground truth. Prompt may only add motion/camera — unless extra wardrobe refs are attached. */
function wanMotionPrompt(prompt: string | undefined, hasStill: boolean, wardrobeRef = false) {
  const body = (prompt || "Natural motion, photoreal, 9:16.").trim().slice(0, 7000);
  if (!hasStill) return body.slice(0, 8000);
  if (wardrobeRef) {
    return [
      "Image 1 / first frame is the person — keep that face, hair, and body.",
      "Later reference images are wardrobe/product. She wears those garments.",
      "Photoreal. One woman.",
      body,
    ]
      .join(" ")
      .slice(0, 8000);
  }
  return [
    "Animate the first frame only.",
    "Keep the exact face, hair, clothes, body, and location from the image.",
    "Do not change outfit, hairstyle, or setting even if the text describes different clothes or a different place.",
    "The text is motion and camera only.",
    body,
  ]
    .join(" ")
    .slice(0, 8000);
}

/** Official Wan 3.0 parameters (11 Dec 2026) have no negative_prompt field. */
export const WAN_NEGATIVE_PROMPT_FIELD = false;
export const WAN_REF_IMAGE_MAX = 10;
export const WAN_REF_AUDIO_MAX = 5;

export type WanResolution = "480P" | "720P" | "1080P";
export type WanMediaItem = { type: string; url: string };

function dataImage(file: string): WanMediaItem {
  const size = fs.statSync(file).size;
  if (size > 20_000_000) throw new Error(`Wan reference image is ${Math.round(size / 1_000_000)} MB. The limit is 20 MB.`);
  return { type: "reference_image", url: `data:${mimeFor(file)};base64,${fs.readFileSync(file).toString("base64")}` };
}

/**
 * first_frame cannot be combined with reference_image or reference_audio.
 * referenceImagePaths or reference audio switches the request to reference mode.
 * The older extraStillPaths list stays off the first-frame request.
 */
function frameItem(file: string, type: "first_frame" | "last_frame"): WanMediaItem {
  const size = fs.statSync(file).size;
  if (size > 20_000_000) throw new Error(`Wan frame image is ${Math.round(size / 1_000_000)} MB. The limit is 20 MB.`);
  return { type, url: `data:${mimeFor(file)};base64,${fs.readFileSync(file).toString("base64")}` };
}

export function buildWanMedia(opts: {
  stillPath?: string;
  lastFramePath?: string;
  /** Keep first_frame / last_frame. Audio may be attached so a live call can test the combination. */
  keyframe?: boolean;
  referenceImagePaths?: string[];
  referenceAudioUrls?: string[];
  videoUrl?: string;
}): { media: WanMediaItem[]; referenceMode: boolean; keyframe: boolean } {
  const explicit = (opts.referenceImagePaths || []).filter(Boolean);
  const audios = (opts.referenceAudioUrls || []).filter(Boolean);
  const keyframe = Boolean(opts.keyframe || opts.lastFramePath);
  if (keyframe) {
    if (explicit.length) throw new Error("Wan first/last frame cannot be combined with reference images.");
    if (!opts.stillPath || !fs.existsSync(opts.stillPath)) throw new Error("Wan keyframe needs a first frame.");
    if (audios.length > WAN_REF_AUDIO_MAX) throw new Error(`Wan accepts ${WAN_REF_AUDIO_MAX} reference audio clips. Got ${audios.length}.`);
    const media: WanMediaItem[] = [frameItem(opts.stillPath, "first_frame")];
    if (opts.lastFramePath) {
      if (!fs.existsSync(opts.lastFramePath)) throw new Error("Wan last frame is missing.");
      media.push(frameItem(opts.lastFramePath, "last_frame"));
    }
    for (const url of audios) {
      if (!/^https:\/\//i.test(url)) throw new Error("Wan reference audio must be a public https URL.");
      media.push({ type: "reference_audio", url });
    }
    return { media, referenceMode: false, keyframe: true };
  }
  const referenceMode = explicit.length > 0 || audios.length > 0;
  if (!referenceMode) {
    const media: WanMediaItem[] = [];
    if (opts.stillPath && fs.existsSync(opts.stillPath)) {
      const b64 = fs.readFileSync(opts.stillPath).toString("base64");
      media.push({
        type: opts.videoUrl ? "reference_image" : "first_frame",
        url: `data:${mimeFor(opts.stillPath)};base64,${b64}`,
      });
    }
    if (opts.videoUrl) media.push({ type: "reference_video", url: opts.videoUrl });
    return { media, referenceMode: false, keyframe: false };
  }
  if (explicit.length > WAN_REF_IMAGE_MAX) throw new Error(`Wan accepts ${WAN_REF_IMAGE_MAX} reference images. Got ${explicit.length}.`);
  if (audios.length > WAN_REF_AUDIO_MAX) throw new Error(`Wan accepts ${WAN_REF_AUDIO_MAX} reference audio clips. Got ${audios.length}.`);
  const files = explicit.length ? explicit : [opts.stillPath].filter((file): file is string => Boolean(file));
  if (files.length > WAN_REF_IMAGE_MAX) throw new Error(`Wan accepts ${WAN_REF_IMAGE_MAX} reference images. Got ${files.length}.`);
  const media: WanMediaItem[] = [];
  for (const file of files) {
    if (!fs.existsSync(file)) throw new Error("Wan reference image is missing.");
    media.push(dataImage(file));
  }
  if (opts.videoUrl) media.push({ type: "reference_video", url: opts.videoUrl });
  for (const url of audios) {
    if (!/^https:\/\//i.test(url)) throw new Error("Wan reference audio must be a public https URL.");
    media.push({ type: "reference_audio", url });
  }
  return { media, referenceMode: true, keyframe: false };
}

export function buildWanSynthesisBody(opts: {
  model: string;
  prompt: string;
  media: WanMediaItem[];
  resolution: WanResolution;
  ratio: string;
  duration: number;
  audio: boolean;
  promptExtend: boolean;
  negativePrompt?: string;
  /** The 11 Dec 2026 Wan reference does not list this field. Send it only on an explicit probe. */
  includeNegativePrompt?: boolean;
}) {
  const parameters: Record<string, unknown> = {
    resolution: opts.resolution,
    ratio: opts.ratio,
    duration: opts.duration,
    audio: opts.audio,
    prompt_extend: opts.promptExtend,
    watermark: false,
  };
  if (opts.includeNegativePrompt && opts.negativePrompt) parameters.negative_prompt = opts.negativePrompt;
  return {
    model: opts.model,
    input: {
      prompt: opts.prompt,
      ...(opts.media.length ? { media: opts.media } : {}),
    },
    parameters,
  };
}

async function wanAudioUrls(paths: string[] | undefined, urls: string[] | undefined) {
  const out: string[] = [];
  for (const url of urls || []) {
    if (!url) continue;
    if (!/^https:\/\//i.test(url)) throw new Error("Wan reference audio must be a public https URL.");
    out.push(url);
  }
  for (const file of paths || []) {
    if (!file) continue;
    if (/^https:\/\//i.test(file)) {
      out.push(file);
      continue;
    }
    if (!fs.existsSync(file)) throw new Error("Wan reference audio file is missing.");
    const mime = file.toLowerCase().endsWith(".wav") ? "audio/wav" : "audio/mpeg";
    out.push(await hostPublicFile(file, mime, "voice.mp3"));
  }
  if (out.length > WAN_REF_AUDIO_MAX) throw new Error(`Wan accepts ${WAN_REF_AUDIO_MAX} reference audio clips. Got ${out.length}.`);
  return out;
}

export async function dashscopeWan3Video(opts: {
  prompt: string;
  stillPath?: string;
  lastFramePath?: string;
  keyframe?: boolean;
  extraStillPaths?: string[];
  /** Up to 10 images. Switches the call to reference_image mode (no first_frame). */
  referenceImagePaths?: string[];
  /** Local wav/mp3. Wan accepts a public https URL only, so these are uploaded first. Max 5 with referenceAudioUrls. */
  referenceAudioPaths?: string[];
  referenceAudioUrls?: string[];
  videoUrl?: string;
  referenceSeconds?: number;
  durationSec?: number;
  sound?: boolean;
  /** When false, DashScope does not rewrite the prompt. Use that when the look is already specified. */
  promptExtend?: boolean;
  /** Dropped unless includeNegativePrompt is set. The published Wan field list has no negative_prompt. */
  negativePrompt?: string;
  includeNegativePrompt?: boolean;
  resolution?: WanResolution;
  /** When set, this exact provider model is sent and Prime is not swapped for std. */
  providerModel?: string;
  engineId?: string;
  jobId?: string;
  ratio?: string;
  onProgress?: (label: string) => void;
  onTask?: (info: { providerJobId: string; providerModel: string; resolution: string }) => void;
}) {
  const acc = wanAccount();
  if (!acc?.apiKey) throw new Error("Wan 3.0 needs the Alibaba Wan API key (Singapore dashscope-intl.aliyuncs.com).");
  const apiRoot = wanApiRoot(acc.baseURL);
  const audioUrls = await wanAudioUrls(opts.referenceAudioPaths, opts.referenceAudioUrls);
  const built = buildWanMedia({
    stillPath: opts.stillPath,
    lastFramePath: opts.lastFramePath,
    keyframe: opts.keyframe,
    referenceImagePaths: opts.referenceImagePaths,
    referenceAudioUrls: audioUrls,
    videoUrl: opts.videoUrl,
  });
  const extras = (opts.extraStillPaths || []).filter((p) => p && p !== opts.stillPath && fs.existsSync(p)).slice(0, 4);
  const hasStill = built.media.some((m) => m.type === "first_frame" || m.type === "reference_image");
  const wardrobeRef = !built.referenceMode && !built.keyframe && extras.length > 0;
  const prompt = built.referenceMode || built.keyframe
    ? (opts.prompt || "").trim().slice(0, 8000)
    : wanMotionPrompt(opts.prompt, hasStill, wardrobeRef);

  const duration = Math.max(2, Math.min(30, Math.round(opts.durationSec || 5)));
  const resolution: WanResolution = opts.resolution || "720P";
  if (resolution !== "480P" && resolution !== "720P" && resolution !== "1080P") {
    throw new Error("Wan resolution must be 480P, 720P, or 1080P.");
  }
  const inputSeconds = opts.videoUrl ? Math.ceil(opts.referenceSeconds || 0) : 0;
  if (inputSeconds < 0 || inputSeconds > 15 || duration + inputSeconds > 30) throw new Error("Wan video duration is out of range.");
  const billedSeconds = duration + inputSeconds;
  assertSpendAllowed({ model: opts.engineId === "wan-3-0-std" ? "wan-3-0-std" : "wan-3-0", durationSec: billedSeconds });
  const engineId = opts.engineId === "wan-3-0-std" ? "wan-3-0-std" : "wan-3-0";
  let slug = opts.providerModel?.trim() || (engineId === "wan-3-0-std" ? "wan3.0-video" : "wan3.0-video-prime");
  const allowFallback = !opts.providerModel?.trim();
  const ratio = (opts.ratio || "9:16").trim() || "9:16";
  const t0 = Date.now();
  const log = (ok: boolean, extra?: { status?: number; error?: string }) => {
    if (acc.id) bumpAccountUsage(acc.id, ok);
    logCloudUsage({
      at: new Date().toISOString(),
      accountId: acc.id,
      providerId: "dashscope",
      model: engineId,
      ok,
      ms: Date.now() - t0,
      baseURL: apiRoot,
      kind: "motion",
      durationSec: duration,
      units: billedSeconds,
      resolution,
      jobId: opts.jobId,
      status: extra?.status,
      error: extra?.error,
    });
  };
  const post = (model: string) =>
    fetchRetry(`${apiRoot}/api/v1/services/aigc/video-generation/video-synthesis`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${acc.apiKey}`,
        "Content-Type": "application/json",
        "X-DashScope-Async": "enable",
      },
      body: JSON.stringify(buildWanSynthesisBody({
        model,
        prompt,
        media: built.media,
        resolution,
        ratio,
        duration,
        audio: opts.sound !== false,
        promptExtend: opts.promptExtend ?? !hasStill,
        negativePrompt: opts.negativePrompt,
        includeNegativePrompt: opts.includeNegativePrompt,
      })),
      signal: AbortSignal.timeout(60_000),
    }, 1); // An ambiguous POST failure may already have created a billable task.
  opts.onProgress?.(engineId === "wan-3-0-std" ? "Wan 3.0 submitted…" : "Wan 3.0 Prime submitted…");
  try {
    const created = await post(slug);
    let createdJson = (await created.json().catch(() => ({}))) as WanTask;
    const primeBlocked =
      allowFallback &&
      slug === "wan3.0-video-prime" &&
      /x-dashaigc-stage-capability|wan3_base|unknown.*prime/i.test(
        `${createdJson.message || ""} ${createdJson.code || ""} ${createdJson.output?.message || ""}`,
      );
    if ((!created.ok || createdJson.code) && primeBlocked) {
      slug = "wan3.0-video";
      opts.onProgress?.("Wan Prime not on this key — Wan 3.0 std…");
      const retry = await post(slug);
      createdJson = (await retry.json().catch(() => ({}))) as WanTask;
      if (!retry.ok || createdJson.code) {
        throw cloudHttpError(retry.status, createdJson.message || createdJson.code || `Wan HTTP ${retry.status}`);
      }
    } else if (!created.ok || createdJson.code) {
      throw cloudHttpError(created.status, createdJson.message || createdJson.code || `Wan HTTP ${created.status}`);
    }
    const taskId = createdJson.output?.task_id;
    if (!taskId) throw new Error("Wan 3.0 returned no task id");
    opts.onTask?.({ providerJobId: taskId, providerModel: slug, resolution });

    for (let i = 0; i < 90; i++) {
      await sleep(8000);
      let st: Response;
      try {
        st = await fetchRetry(
          `${apiRoot}/api/v1/tasks/${taskId}`,
          {
            headers: { Authorization: `Bearer ${acc.apiKey}` },
            signal: AbortSignal.timeout(30_000),
          },
          4,
        );
      } catch (err) {
        if (isNetFail(err)) {
          opts.onProgress?.("Wan 3.0 reconnect…");
          continue;
        }
        throw err;
      }
      const json = (await st.json().catch(() => ({}))) as WanTask;
      const status = (json.output?.task_status || "").toUpperCase();
      opts.onProgress?.(`Wan 3.0 ${status || "…"}`);
      if (status === "PENDING" || status === "RUNNING") continue;
      if (status !== "SUCCEEDED") {
        throw new Error(json.output?.message || json.message || `Wan 3.0 ${status || "failed"}`);
      }
      const url = json.output?.video_url;
      if (!url) throw new Error("Wan 3.0 succeeded with no video url");
      const dl = await fetchRetry(url, { signal: AbortSignal.timeout(300_000) }, 5);
      if (!dl.ok) throw new Error(`Wan download HTTP ${dl.status}`);
      log(true);
      return Buffer.from(await dl.arrayBuffer());
    }
    throw new Error("Wan 3.0 timed out");
  } catch (err) {
    const status = err && typeof err === "object" && "status" in err ? Number((err as { status?: number }).status) : undefined;
    const raw = err instanceof Error ? err.message : String(err);
    const error = isNetFail(err)
      ? "Wan network drop to Singapore (poll/download). Retry Generate — the task may already be billed if it finished."
      : raw;
    log(false, { status, error });
    throw new Error(error);
  }
}
