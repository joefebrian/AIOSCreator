import fs from "node:fs";
import path from "node:path";
import { hasImageProvider } from "./image-providers";
import { activeVia, routeStatus, type ActiveVia, type ViaId } from "./model-routes";
import { hasMotionProvider } from "./motion-providers";
import { dataRoot, ensureDataDirs } from "./paths";

export type EngineKind = "llm" | "image" | "motion" | "export";
export type EngineStatus = "ready" | "coming";

export type Engine = {
  id: string;
  kind: EngineKind;
  name: string;
  license: string;
  vram: string;
  status: EngineStatus;
  note: string;
  /** Short “use for” in the picker dropdown. */
  useFor: string;
  /** One-line tip under the picker so we don’t pick the wrong engine. */
  tip: string;
  group: string;
  badges: string[];
  nativeSize?: string;
  cloud?: boolean;
  routes?: { id: string; name: string; ready: boolean; wired?: boolean; keyed?: boolean }[];
  via?: ActiveVia;
};

type Catalog = {
  id: string;
  kind: EngineKind;
  name: string;
  license: string;
  vram: string;
  note: string;
  useFor: string;
  tip: string;
  group: string;
  badges: string[];
  nativeSize?: string;
  bundled?: boolean;
  cloud?: boolean;
  /** Every token must match some filename (AND). */
  weightsAll?: string[];
  /** At least one token must match some filename (OR). */
  weightsAny?: string[];
};

const CATALOG: Catalog[] = [
  {
    id: "flux2-klein-4b",
    kind: "image",
    name: "FLUX.2 Klein 4B FP8",
    license: "Apache-2.0",
    vram: "T0 12GB",
    note: "Local stills + character lock. Face headshot + body front. Not Seedream / GPT Image quality.",
    useFor: "fast lock",
    tip: "Identity lock only. Cannot copy a SKU photo onto the character — on-model with a product still uses Qwen Image Edit.",
    group: "Stills",
    badges: ["768×1280", "identity"],
    nativeSize: "768×1280",
    bundled: true,
    weightsAny: ["flux-2-klein-4b", "flux2-klein-4b"],
  },
  {
    id: "reactor",
    kind: "image",
    name: "ReActor",
    license: "InsightFace",
    vram: "T0 12GB",
    note: "Face swap only. inswapper_128 + GFPGAN. Not a stills generator.",
    useFor: "face swap",
    tip: "Puts this character's FACE lock onto another still. Pose, clothes, and scene stay.",
    group: "Stills",
    badges: ["face-swap"],
    nativeSize: "source size",
    bundled: true,
    weightsAny: ["inswapper_128", "inswapper"],
  },
  {
    id: "flux2-klein-base-9b",
    kind: "image",
    name: "FLUX.2 Klein Base 9B FP8",
    license: "FLUX non-commercial",
    vram: "T0 12GB tight · research",
    note: "Research only. Not default. Not Apache. Smoke 768. OOM possible.",
    useFor: "research stills",
    tip: "9B base + Qwen3 8B TE. Non-commercial. Do not use for paid character work. 768 class on 3060.",
    group: "Stills",
    badges: ["768", "NCL", "research"],
    nativeSize: "768×768",
    weightsAll: ["flux-2-klein-base-9b", "qwen_3_8b"],
  },
  {
    id: "sd15",
    kind: "image",
    name: "Stable Diffusion 1.5",
    license: "CreativeML Open RAIL-M",
    vram: "T0 12GB",
    note: "Fast/draft. No identity lock.",
    useFor: "draft only",
    tip: "Scratch stills. No character lock. Don’t use for identity or sheets.",
    group: "Stills",
    badges: ["draft"],
    nativeSize: "512×768",
    bundled: true,
    weightsAny: ["v1-5-pruned"],
  },
  {
    id: "qwen-image-2.1",
    kind: "image",
    name: "Qwen Image 2.1",
    license: "Qwen Research",
    vram: "T0 12GB INT8 · 25 step",
    note: "Default stills. INT8 ConvRot, 25 steps. Unchanged by Viggle.",
    useFor: "T2I + edit",
    tip: "Character, Studio, and Factory stills. 25-step INT8. Viggle turbo is a separate picker.",
    group: "Stills",
    badges: ["25 step", "T2I+edit"],
    nativeSize: "768×1024",
    weightsAll: ["qwen_image_2.1_int8_convrot", "qwen3vl_8b_int8_convrot", "qwen_image_2.1_vae"],
  },
  {
    id: "qwen-image-2.1-gguf",
    kind: "image",
    name: "Qwen Image 2.1 GGUF Q5",
    license: "Qwen Research",
    vram: "T0 12GB GGUF Q5_K_M · 25 step",
    note: "Extra. Same 2.1 DiT, GGUF Q5_K_M. Not default. INT8 2.1 stays the other extra.",
    useFor: "T2I + edit extra (GGUF)",
    tip: "Picker extra. Unet Loader GGUF. Same encoder/VAE as 2.1 INT8. Q8_0 is broken — this is Q5_K_M.",
    group: "Stills",
    badges: ["GGUF", "Q5"],
    nativeSize: "768×1024",
    weightsAll: ["qwen-image-2.1-Q5_K_M", "qwen3vl_8b_int8_convrot", "qwen_image_2.1_vae"],
  },
  {
    id: "qwen-image-2.1-viggle",
    kind: "image",
    name: "Qwen 2.1 Viggle turbo",
    license: "Qwen Research · non-commercial",
    vram: "T0 12GB INT8 · 6 step",
    note: "Extra. Same 2.1 INT8 plus Viggle v0.2.1 r128 LoRA. 6 steps, no CFG. Not a replacement for 2.1 or GGUF.",
    useFor: "faster 2.1 stills",
    tip: "6-step turbo on Qwen Image 2.1 INT8. Research license, not for paid ads. 2.1 and GGUF stay as they were.",
    group: "Stills",
    badges: ["6 step", "Viggle"],
    nativeSize: "768×1024",
    weightsAll: [
      "qwen_image_2.1_int8_convrot",
      "qwen3vl_8b_int8_convrot",
      "qwen_image_2.1_vae",
      "qwen-image-2.1-viggle-turbo-v0.2.1-6step-lora-r128",
    ],
  },
  {
    id: "gpt-image-2.5",
    kind: "image",
    name: "GPT Image 2.5 Sunburst",
    license: "OpenAI paid API",
    vram: "cloud",
    note: "Character complete set. Official openai.com. Key Character_Generation.",
    useFor: "firm identity set",
    tip: "Locked for Character Complete set: Headshot, 3/4 body, Full body. Precision Sunburst. Not Klein/Qwen.",
    group: "Cloud stills",
    badges: ["2.5", "identity"],
    nativeSize: "1024×1536",
    cloud: true,
  },
  {
    id: "gpt-image-2.5-flare",
    kind: "image",
    name: "GPT Image 2.5 Flare",
    license: "OpenAI paid API",
    vram: "cloud",
    note: "Everyday product/UGC stills. Quality medium. Same OpenAI key as Sunburst. Not for first identity lock.",
    useFor: "product UGC volume",
    tip: "Fast GPT 2.5. Medium quality. Product-on-model drafts, social stills. Identity complete set stays Sunburst high. GPT still blocks NSFW — use Qwen.",
    group: "Cloud stills",
    badges: ["2.5", "medium"],
    nativeSize: "1024×1536",
    cloud: true,
  },
  {
    id: "grok-imagine",
    kind: "image",
    name: "Grok Imagine 2.0",
    license: "xAI paid API",
    vram: "cloud",
    note: "Adult 18+ stills and edits. Same xAI Imagine key as video. Not GPT.",
    useFor: "18+ stills / product UGC",
    tip: "xAI Grok Imagine 2.0. Backend picks 1K medium (face/SKU) or 2K low (poster still). Both $0.06. Adult 18+. Identity complete set stays Sunburst.",
    group: "Cloud stills",
    badges: ["2K", "18+"],
    nativeSize: "2K",
    cloud: true,
  },
  {
    id: "grok-imagine-tryon",
    kind: "image",
    name: "Grok Imagine try-on",
    license: "xAI paid API",
    vram: "cloud",
    note: "Virtual try-on. Person still + garment. grok-imagine-image-quality 2K. Same xAI key.",
    useFor: "virtual try-on",
    tip: "Edit Product: person plate + SKU (clothes, jewelry, bag). Face/pose stay. Quality 2K ~$0.07+refs.",
    group: "Cloud stills",
    badges: ["try-on", "2K"],
    nativeSize: "2K",
    cloud: true,
  },
  {
    id: "kling-image-omni",
    kind: "image",
    name: "Kling Image Omni",
    license: "Kling paid API",
    vram: "cloud",
    note: "Kling Image 3.0 Omni. Person + SKU refs. Same Kling key as Motion Control. ~$0.028/2K.",
    useFor: "virtual try-on",
    tip: "Edit Product: person plate + SKU. Kling replacement for retired Kolors try-on. 2K omni-image.",
    group: "Cloud stills",
    badges: ["try-on", "Omni", "2K"],
    nativeSize: "2K",
    cloud: true,
  },
  {
    id: "kolors-virtual-try-on",
    kind: "image",
    name: "Kolors try-on v1.5",
    license: "Kling paid API",
    vram: "cloud",
    note: "Kling retired this API 2026-09-15. Use Kling Image Omni.",
    useFor: "virtual try-on (retired)",
    tip: "Dead pipe. Kling SG docs: retired 15 Sep 2026. Pick Kling Image Omni.",
    group: "Cloud stills",
    badges: ["retired"],
    nativeSize: "person size",
    cloud: true,
  },
  {
    id: "gpt-image-2",
    kind: "image",
    name: "GPT Image 2 · ChatGPT",
    license: "OpenAI paid API",
    vram: "cloud",
    note: "Identity plates. Paid API. Key in Settings.",
    useFor: "best plate, paid",
    tip: "Paid. Official OpenAI Images API. Key in Settings.",
    group: "Cloud stills",
    badges: ["2K", "identity"],
    nativeSize: "up to 2K",
    cloud: true,
  },
  {
    id: "seedream-5-pro",
    kind: "image",
    name: "Seedream 5.0",
    license: "BytePlus ModelArk paid",
    vram: "cloud",
    note: "BytePlus ap-southeast-1. Precision stills, up to 10 refs. ~$0.09/2K.",
    useFor: "best plate, paid",
    tip: "dola-seedream-5-0-pro-260628. FACE+BODY as image[]. Slow (~2 min). Not Lite.",
    group: "Cloud stills",
    badges: ["2K", "pro"],
    nativeSize: "up to 2K",
    cloud: true,
  },
  {
    id: "seedream-5-lite",
    kind: "image",
    name: "Seedream 5.0 Lite",
    license: "BytePlus ModelArk paid",
    vram: "cloud",
    note: "Faster Seedream 5. Follows aspect picker (9:16 = 1440×2560). ~$0.035/still.",
    useFor: "fast cloud stills",
    tip: "seedream-5-0-lite-260128. Same BytePlus key. Not locked to 1:1 — size follows the aspect control.",
    group: "Cloud stills",
    badges: ["2K", "lite"],
    nativeSize: "follows aspect",
    cloud: true,
  },
  {
    id: "seedream-4-5",
    kind: "image",
    name: "Seedream 4.5",
    license: "BytePlus ModelArk paid",
    vram: "cloud",
    note: "Previous Seedream. 2K/4K. ~$0.04/still.",
    useFor: "4K / text-heavy",
    tip: "seedream-4-5-251128. Same BytePlus key. Stronger text/posters than 5.0 Lite.",
    group: "Cloud stills",
    badges: ["4K"],
    nativeSize: "2K–4K",
    cloud: true,
  },
  {
    id: "muse-image-1.0",
    kind: "image",
    name: "Muse Image 1.0",
    license: "Meta Model API paid",
    vram: "cloud",
    note: "Generate + edit. Multi-ref. $0.01/image. Key in Settings.",
    useFor: "cloud stills / lock / try-on",
    tip: "Meta Muse. FACE+BODY refs go to images/edits. Edit Product try-on: clothes or jewelry/SKU on the person plate. $0.01/image.",
    group: "Cloud stills",
    badges: ["2K", "edit", "$0.01"],
    nativeSize: "aspect WxH",
    cloud: true,
  },
  {
    id: "qwen-image-3.0",
    kind: "image",
    name: "Qwen Image 3.0 Pro",
    license: "Alibaba Model Studio paid",
    vram: "cloud",
    note: "DashScope Singapore. T2I + I2I, 1–3 refs. $0.04/1K still.",
    useFor: "cloud stills / lock / try-on",
    tip: "Alibaba qwen-image-3.0-pro. FACE+BODY as image[]. Edit Product try-on: clothes or jewelry/SKU on the person plate. Not Omni-Flash (text-only).",
    group: "Cloud stills",
    badges: ["2K", "edit", "SG"],
    nativeSize: "1024×1536",
    cloud: true,
  },
  {
    id: "nano-banana",
    kind: "image",
    name: "Nano Banana 2.1",
    license: "Gemini API paid",
    vram: "cloud",
    note: "gemini-nano-banana-2.1. Generate + edit. 1K. Up to 14 refs.",
    useFor: "cloud stills / edit",
    tip: "Google Nano Banana 2.1. Text or reference edit. Aspect follows the picker. 1K. Paid Gemini key — free tier quota is 0.",
    group: "Cloud stills",
    badges: ["1K", "edit"],
    nativeSize: "1K",
    cloud: true,
  },
  {
    id: "grok-imagine-video",
    kind: "motion",
    name: "Grok Imagine Video 1.5",
    license: "xAI paid API",
    vram: "cloud",
    note: "I2V up to 15s. 720p 9:16. Adult-capable. Same XAI_API_KEY as Imagine stills.",
    useFor: "18+ I2V",
    tip: "Animate a still. 3–15s, 720p, 9:16. Paid per second. Not Kling motion-copy.",
    group: "Cloud motion",
    badges: ["720p", "≤15s", "18+"],
    cloud: true,
  },
  {
    id: "muse-video-2",
    kind: "motion",
    name: "Muse Video 2",
    license: "Meta Model API paid",
    vram: "cloud",
    note: "Meta muse-video-2.0. Still + refs → 4–30s 720p with audio. Same Meta key as Muse Image.",
    useFor: "I2V cloud",
    tip: "JSON POST /v1/videos. @Image1 is the still. Not local. Not Motion Control.",
    group: "AI Studio",
    badges: ["720p", "4–30s", "audio"],
    cloud: true,
  },
  {
    id: "seedance-2-5",
    kind: "motion",
    name: "Seedance 2.5",
    license: "BytePlus paid · ByteDance",
    vram: "cloud",
    note: "BytePlus Ark I2V 4–30s 720p. Studio + ShortDrama first shot.",
    useFor: "I2V cloud",
    tip: "dreamina-seedance-2-5 on BytePlus Ark. Still → clip with audio. Not Higgsfield.",
    group: "AI Studio",
    badges: ["720p", "4–30s", "I2V"],
    cloud: true,
  },
  {
    id: "seedance-2-5-extend",
    kind: "motion",
    name: "Seedance 2.5 Extend",
    license: "BytePlus paid · ByteDance",
    vram: "cloud",
    note: "Continue an existing clip on BytePlus. Needs the previous video. Studio + ShortDrama follow-up shots.",
    useFor: "video extend",
    tip: "BytePlus Ark reference video. The next episode keeps the previous clip's length.",
    group: "AI Studio",
    badges: ["extend", "720p", "4–30s"],
    cloud: true,
  },
  {
    id: "kling-3-0-std",
    kind: "motion",
    name: "Kling 3.0 Standard I2V",
    license: "Higgsfield paid",
    vram: "cloud",
    note: "Still → clip 3–15s with audio. Not Motion Control (that's official Kling + drive video). Not Pro/4K/Turbo.",
    useFor: "I2V cinematic",
    tip: "kling-video/v3.0/std/image-to-video. Use this for UGC stills. Copy-motion stays Kling 3.0 Motion Control.",
    group: "AI Studio",
    badges: ["std", "I2V", "3–15s"],
    cloud: true,
  },
  {
    id: "marketing-studio-image",
    kind: "image",
    name: "Marketing Studio Image",
    license: "Higgsfield paid",
    vram: "cloud",
    note: "Campaign stills. Product + optional model refs. ~$0.006/image. Default for AI Studio.",
    useFor: "product campaign stills",
    tip: "SKU campaign stills. Higgsfield blocks NSFW — lingerie/nude auto-falls back to Grok Imagine or Qwen.",
    group: "Cloud stills",
    badges: ["2K", "SKU"],
    nativeSize: "2K",
    cloud: true,
  },
  {
    id: "kling-2-6",
    kind: "motion",
    name: "Kling Motion Control 2.6",
    license: "Kling / Kuaishou paid API",
    vram: "cloud",
    note: "Official motion copy 2.6. Still + drive, 3–30s, 1080p.",
    useFor: "copy motion · 2.6",
    tip: "Paid Kling. Image identity + drive clip 3–30s. Same key as 3.0.",
    group: "Motion control",
    badges: ["1080p", "3–30s", "2.6"],
    cloud: true,
  },
  {
    id: "kling-3-0",
    kind: "motion",
    name: "Kling Motion Control 3.0",
    license: "Kling / Kuaishou paid API",
    vram: "cloud",
    note: "Official motion copy 3.0. Still + drive, 3–30s, 1080p.",
    useFor: "copy motion · 3.0",
    tip: "Paid Kling. Image identity + drive clip 3–30s mp4/mov. Pick 2.6 if 3.0 is busy.",
    group: "Motion control",
    badges: ["1080p", "3–30s", "3.0"],
    cloud: true,
  },
  {
    id: "dreamactor-v2",
    kind: "motion",
    name: "DreamActor V2",
    license: "fal.ai · ByteDance DreamActor",
    vram: "cloud",
    note: "fal.ai motion copy. Still + drive, face/body/lips. Max 30s. Not Kling.",
    useFor: "copy motion · DreamActor",
    tip: "Paid fal.ai. Motion copy, ≤30s. Weaker photoreal face than Kling 3.0 — use Kling for people.",
    group: "Motion control",
    badges: ["fal", "≤30s", "V2"],
    cloud: true,
  },
  {
    id: "wan-3-0",
    kind: "motion",
    name: "Wan 3.0 Prime",
    license: "Alibaba Model Studio (preview)",
    vram: "cloud",
    note: "Workspace / Studio / Faceless UGC I2V. Singapore dashscope-intl wan3.0-video-prime. Not MotionControl.",
    useFor: "Studio I2V · Prime",
    tip: "Still → video on Alibaba Prime. Faster, $0.14/s 720p. Same Wan key as Standard. Not Kling.",
    group: "AI Studio",
    badges: ["720p", "Prime", "Studio"],
    cloud: true,
  },
  {
    id: "wan-3-0-std",
    kind: "motion",
    name: "Wan 3.0",
    license: "Alibaba Model Studio (preview)",
    vram: "cloud",
    note: "Workspace / Studio I2V. Singapore dashscope-intl wan3.0-video standard.",
    useFor: "Studio I2V · std",
    tip: "Still → video on Alibaba Standard. Cheaper than Prime. Same Wan key. Not Kling.",
    group: "AI Studio",
    badges: ["720p", "std", "Studio"],
    cloud: true,
  },
  {
    id: "native-4k",
    kind: "image",
    name: "Native 4K denoise",
    license: "—",
    vram: "T2 24GB+",
    note: "Blocked on RTX 3060 12GB. Use Export 4K.",
    useFor: "blocked 12GB",
    tip: "Native 4K denoise needs 24GB+. On this 3060 use Export 4K upscale instead.",
    group: "Stills",
    badges: ["2160p", "blocked"],
  },
  {
    id: "ffmpeg-4k",
    kind: "export",
    name: "4K export (upscale)",
    license: "local ffmpeg",
    vram: "CPU / 3060",
    note: "2160×3840. RealESRGAN x4 then crop. Not native 4K denoise.",
    useFor: "export 4K",
    tip: "Upscale a finished still to 2160×3840. Not a generator.",
    group: "Export",
    badges: ["2160×3840"],
    bundled: true,
  },
];

function comfyModelsRoot() {
  return path.join(process.env.LOCALAPPDATA || "", "Programs", "ComfyUI", "models");
}

let nameCache: { at: number; names: string[] } | null = null;

function weightFilenames() {
  if (nameCache && Date.now() - nameCache.at < 4000) return nameCache.names;
  const root = comfyModelsRoot();
  const names: string[] = [];
  if (fs.existsSync(root)) {
    for (const dir of [
        "diffusion_models",
        "checkpoints",
        "text_encoders",
        "clip",
        "clip_vision",
        "vae",
        "loras",
        "unet",
      ]) {
      const p = path.join(root, dir);
      if (!fs.existsSync(p)) continue;
      for (const f of fs.readdirSync(p)) names.push(f.toLowerCase());
    }
  }
  nameCache = { at: Date.now(), names };
  return names;
}

function hasToken(names: string[], token: string) {
  const t = token.toLowerCase();
  return names.some((n) => n.includes(t));
}

function isReady(row: Catalog, names: string[]): EngineStatus {
  if (row.cloud) {
    if (row.kind === "motion") return hasMotionProvider(row.id) ? "ready" : "coming";
    return hasImageProvider(row.id) ? "ready" : "coming";
  }
  if (row.bundled) return "ready";
  if (row.weightsAll?.length) {
    return row.weightsAll.every((t) => hasToken(names, t)) ? "ready" : "coming";
  }
  if (row.weightsAny?.length) {
    return row.weightsAny.some((t) => hasToken(names, t)) ? "ready" : "coming";
  }
  return "coming";
}

export function listEngines(): Engine[] {
  const names = weightFilenames();
  return CATALOG.map((row) => {
    const status = isReady(row, names);
    return {
      id: row.id,
      kind: row.kind,
      name: row.name,
      license: row.license,
      vram: row.vram,
      note: row.note,
      useFor: row.useFor,
      tip: row.tip,
      group: row.group,
      badges: row.badges,
      nativeSize: row.nativeSize,
      cloud: row.cloud,
      status,
      routes: routeStatus(row.id),
      via: activeVia(row.id, status === "ready"),
    };
  });
}

type Store = { image: string; motion: string; imageVia?: ViaId; motionVia?: ViaId };

function filePath() {
  ensureDataDirs();
  return path.join(dataRoot(), "db", "engines.json");
}

function readStore(): Store {
  const file = filePath();
  if (!fs.existsSync(file)) {
    return { image: "qwen-image-2.1", motion: "kling-3-0", imageVia: "auto", motionVia: "auto" };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<Store>;
    const motionOk = new Set(["kling-2-6", "kling-3-0", "dreamactor-v2"]);
    const motion = motionOk.has(raw.motion || "") ? (raw.motion as string) : "kling-3-0";
    const image =
      !raw.image || raw.image === "qwen-image-edit" || raw.image === "z-image-turbo" ? "qwen-image-2.1" : raw.image;
    return {
      image,
      motion,
      imageVia: raw.imageVia || "auto",
      motionVia: raw.motionVia || "auto",
    };
  } catch {
    return { image: "qwen-image-2.1", motion: "kling-3-0", imageVia: "auto", motionVia: "auto" };
  }
}

function writeStore(store: Store) {
  fs.writeFileSync(filePath(), JSON.stringify(store, null, 2), "utf8");
}

export function selectedEngines() {
  return readStore();
}

export function selectEngine(kind: "image" | "motion", id: string, via?: ViaId) {
  const hit = listEngines().find((e) => e.id === id && e.kind === kind);
  if (!hit) throw new Error("unknown engine");
  if (hit.status !== "ready") {
    throw new Error(
      hit.cloud
        ? `${hit.name} needs an API key in Settings`
        : `${hit.name} is not installed yet — drop weights in ComfyUI/models`,
    );
  }
  const store = readStore();
  store[kind] = id;
  store.imageVia = "auto";
  store.motionVia = "auto";
  void via;
  writeStore(store);
  return store;
}

export function imageEngine() {
  const all = listEngines();
  const id = readStore().image;
  const hit = all.find((e) => e.id === id && e.kind === "image" && e.status === "ready");
  return (
    hit ??
    all.find((e) => e.id === "qwen-image-2.1" && e.status === "ready") ??
    all.find((e) => e.id === "qwen-image-2.1-gguf" && e.status === "ready") ??
    all.find((e) => e.id === "flux2-klein-4b")!
  );
}

function firstReadyMotion(all: Engine[]) {
  return (
    all.find((e) => e.id === "kling-3-0" && e.status === "ready") ??
    all.find((e) => e.id === "kling-2-6" && e.status === "ready") ??
    all.find((e) => e.id === "dreamactor-v2" && e.status === "ready") ??
    all.find((e) => e.kind === "motion" && e.group === "Motion control" && e.status === "ready")
  );
}

export function motionEngine() {
  const all = listEngines();
  const id = readStore().motion;
  const control = new Set(["kling-3-0", "kling-2-6", "dreamactor-v2"]);
  const hit = all.find((e) => e.id === id && control.has(e.id) && e.status === "ready");
  return hit ?? firstReadyMotion(all)!;
}

export function resolveMotionEngine(id?: string) {
  const asked = !id || id === "ffmpeg-preview" ? undefined : id;
  if (!asked) return motionEngine();
  const hit = listEngines().find((e) => e.id === asked && e.kind === "motion" && e.status === "ready");
  if (!hit) {
    const row = listEngines().find((e) => e.id === asked && e.kind === "motion");
    throw new Error(
      row?.cloud ? `${asked} needs an API key in Settings` : `${asked} is not installed yet`,
    );
  }
  return hit;
}
