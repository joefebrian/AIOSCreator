import fs from "node:fs";
import path from "node:path";
import { estimateUsd } from "../cloud-rates";

export type UgcProvider = "dashscope" | "byteplus" | "higgsfield";

export type UgcSlot = {
  label: string;
  provider: UgcProvider;
  providerModel: string;
  rateModel: string;
  bakeoff: boolean;
  nativeAudioVerified: boolean;
  negativePrompt: boolean;
  resolution: string;
  resolutions: string[];
  duration: { min: number; max: number };
  refs: { image: number; video: number; videoSec?: number; audio: number; audioSec?: number };
  audioMinSec?: number;
  audioInput: "https";
  refTokens: { image: string; audio: string; video: string };
  usdPerSec: number;
};

export type UgcRoute = { primary: string | null; fallback: string | null; evidence: string };

export type UgcCatalog = {
  version: number;
  checkedAgainst: string;
  slots: Record<string, UgcSlot>;
  routing: Record<string, UgcRoute>;
};

function catalogPath() {
  const candidates = [
    path.join(process.cwd(), "lib", "ugc-v3", "ugc-v3.models.json"),
    path.join(process.cwd(), "apps", "web", "lib", "ugc-v3", "ugc-v3.models.json"),
  ];
  const hit = candidates.find((file) => fs.existsSync(file));
  if (!hit) throw new Error("ugc-v3.models.json is missing.");
  return hit;
}

export function readUgcCatalog(): UgcCatalog {
  return JSON.parse(fs.readFileSync(catalogPath(), "utf8")) as UgcCatalog;
}

export function requireSlot(slotId: string): UgcSlot {
  const slot = readUgcCatalog().slots[slotId];
  if (!slot) throw new Error(`Unknown UGC model slot ${slotId}.`);
  return slot;
}

export function bakeoffSlotIds() {
  const catalog = readUgcCatalog();
  return Object.keys(catalog.slots).filter((id) => catalog.slots[id].bakeoff);
}

export function quoteSlot(slotId: string, durationSec: number) {
  const slot = requireSlot(slotId);
  const est = estimateUsd({ model: slot.rateModel, durationSec, ok: true });
  if (!est) throw new Error(`No rate card for slot ${slotId}.`);
  return est.usd;
}

export function writeUgcCatalog(next: UgcCatalog) {
  const file = catalogPath();
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2), "utf8");
  fs.renameSync(tmp, file);
}

export function recordRouteEvidence(routeId: string, evidence: string, primary: string | null, fallback: string | null) {
  const catalog = readUgcCatalog();
  if (!catalog.routing[routeId]) throw new Error(`Unknown UGC route ${routeId}.`);
  catalog.routing[routeId] = { primary, fallback, evidence };
  writeUgcCatalog(catalog);
}

export type CarouselEngine = {
  id: string;
  label?: string;
  mode?: "cloud" | "local";
  usd: number;
  price?: string;
  maxRefs?: number;
  faceSim: number | null;
  note: string;
  recommendWhen: string;
  license?: string;
  research?: boolean;
};

export function carouselSettings() {
  const raw = JSON.parse(fs.readFileSync(catalogPath(), "utf8")) as {
    carousel?: {
      capUsd?: number;
      patchCapUsd?: number;
      copyModel?: string;
      engines?: CarouselEngine[];
      imageEngines?: CarouselEngine[];
    };
  };
  const carousel = raw.carousel;
  const engines = carousel?.imageEngines?.length ? carousel.imageEngines : carousel?.engines;
  if (!engines?.length) throw new Error("Carousel engines are missing from ugc-v3.models.json.");
  return {
    capUsd: carousel?.capUsd || 6,
    patchCapUsd: carousel?.patchCapUsd || 2,
    copyModel: carousel?.copyModel || "",
    engines,
  };
}

export function plateSettings() {
  const raw = JSON.parse(fs.readFileSync(catalogPath(), "utf8")) as {
    plates?: { primary?: string; fallback?: string; outfitMissesBeforeFallback?: number; outfit?: string; outfitModel?: string };
    draftSlot?: string;
    qc?: { faceSimThreshold?: number };
  };
  const plates = raw.plates;
  if (!plates?.primary || !plates.fallback || !plates.outfit) throw new Error("Plate engines are missing from ugc-v3.models.json.");
  return {
    primary: plates.primary,
    fallback: plates.fallback,
    outfitMissesBeforeFallback: plates.outfitMissesBeforeFallback || 2,
    outfit: plates.outfit,
    outfitModel: plates.outfitModel || "",
    draftSlot: raw.draftSlot || "wan-std",
    faceSimThreshold: Number(raw.qc?.faceSimThreshold) || 0.548,
  };
}

export function markNativeAudio(slotId: string, verified: boolean) {
  const catalog = readUgcCatalog();
  const slot = catalog.slots[slotId];
  if (!slot) throw new Error(`Unknown UGC model slot ${slotId}.`);
  slot.nativeAudioVerified = verified;
  writeUgcCatalog(catalog);
}
