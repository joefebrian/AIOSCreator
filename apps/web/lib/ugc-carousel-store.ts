import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { cloudTxt2Img, isCloudImageEngine } from "./cloud-image";
import { comfyTxt2Img } from "./comfy";
import { listEngines } from "./engines";
import { marketReadiness } from "./factory-wizard-run";
import { dataRoot, ensureDataDirs, mediaUrlToPath } from "./paths";
import { skuIdentityUrl } from "./product-import";
import { getProduct, listProducts } from "./products";
import { catalogDisplayName, readSharedCatalog } from "./shared-catalog";
import {
  approveCarouselBrief,
  buildCarouselDraft,
  carouselCaptionLines,
  carouselMarket,
  carouselStillBlocker,
  stillPromptFor,
  editCarouselLine,
  isCarouselMarket,
  isCoverAngle,
  listingFactsForSku,
  setCarouselAngle,
  setCarouselMarket,
  type CoverAngle,
  type UgcCarouselDraft,
} from "./ugc-carousel";

type Store = { activeProductId: string; drafts: UgcCarouselDraft[] };

function filePath() {
  ensureDataDirs();
  return path.join(dataRoot(), "db", "ugc-carousel.json");
}

function readStore(): Store {
  const file = filePath();
  if (!fs.existsSync(file)) return { activeProductId: "", drafts: [] };
  try {
    const raw = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<Store>;
    return {
      activeProductId: typeof raw.activeProductId === "string" ? raw.activeProductId : "",
      drafts: Array.isArray(raw.drafts) ? raw.drafts : [],
    };
  } catch {
    return { activeProductId: "", drafts: [] };
  }
}

function writeStore(store: Store) {
  fs.writeFileSync(filePath(), JSON.stringify(store, null, 2), "utf8");
}

export function carouselProductRows() {
  return listProducts().map((product) => ({
    id: product.id,
    title: product.title,
    thumb: (product.images || []).find((url) => url.startsWith("/api/media/")) || product.images?.[0] || "",
  }));
}

function productTitleFor(productId: string, fallback: string, market: string, locale: string) {
  return catalogDisplayName(productId, market, locale) || fallback;
}

function freshDraft(productId: string, marketId?: string) {
  const product = getProduct(productId);
  if (!product) throw new Error("Choose a catalog product.");
  const ready = marketReadiness(productId).find((row) => row.ready);
  const market = carouselMarket(marketId || ready?.market || "MY");
  const catalog = readSharedCatalog();
  const link = catalog.legacy.find((row) => row.productId === product.id);
  const title = productTitleFor(product.id, product.title, market.id, market.locale);
  if (!link) {
    return buildCarouselDraft({
      productId: product.id,
      productTitle: title,
      skuId: "",
      facts: [],
      market: market.id,
    });
  }
  return buildCarouselDraft({
    productId: product.id,
    productTitle: title,
    skuId: link.skuId,
    facts: listingFactsForSku(catalog.facts, link.skuId),
    market: market.id,
  });
}

const STILL_SKIP = new Set(["reactor", "sd15", "grok-imagine-tryon", "kolors-virtual-try-on", "native-4k", "ffmpeg-4k"]);

function stillModels() {
  return listEngines()
    .filter((row) => row.kind === "image" && !STILL_SKIP.has(row.id))
    .map((row) => ({ id: row.id, name: row.name, ready: row.status === "ready", cloud: Boolean(row.cloud) }));
}

function board(draft: UgcCarouselDraft | null) {
  return {
    products: carouselProductRows(),
    draft,
    markets: draft?.productId ? marketReadiness(draft.productId) : [],
    models: stillModels(),
  };
}

function put(store: Store, draft: UgcCarouselDraft) {
  const index = store.drafts.findIndex((row) => row.productId === draft.productId);
  if (index >= 0) store.drafts[index] = draft;
  else store.drafts.push(draft);
  store.activeProductId = draft.productId;
  writeStore(store);
  return draft;
}

export function readCarouselBoard() {
  const store = readStore();
  const draft = store.drafts.find((row) => row.productId === store.activeProductId) || null;
  return board(draft);
}

export function openCarouselProduct(productId: string) {
  const store = readStore();
  const existing = store.drafts.find((row) => row.productId === productId);
  return board(put(store, existing || freshDraft(productId)));
}

export function updateCarouselMarket(productId: string, marketId: string) {
  if (!isCarouselMarket(marketId)) throw new Error("Choose a market.");
  const store = readStore();
  const draft = store.drafts.find((row) => row.productId === productId);
  if (!draft) throw new Error("Open a product first.");
  const market = carouselMarket(marketId);
  const product = getProduct(productId);
  const title = product ? productTitleFor(product.id, product.title, market.id, market.locale) : draft.productTitle;
  return board(put(store, setCarouselMarket(draft, marketId, title)));
}

export function updateCarouselAngle(productId: string, angle: string) {
  if (!isCoverAngle(angle)) throw new Error("Choose a cover angle.");
  const store = readStore();
  const draft = store.drafts.find((row) => row.productId === productId);
  if (!draft) throw new Error("Open a product first.");
  return board(put(store, setCarouselAngle(draft, angle as CoverAngle)));
}

export function updateCarouselLine(productId: string, slideId: string, onImage: string) {
  const store = readStore();
  const draft = store.drafts.find((row) => row.productId === productId);
  if (!draft) throw new Error("Open a product first.");
  return board(put(store, editCarouselLine(draft, slideId, onImage)));
}

export function approveCarouselProduct(productId: string) {
  const store = readStore();
  const draft = store.drafts.find((row) => row.productId === productId);
  if (!draft) throw new Error("Open a product first.");
  return board(put(store, approveCarouselBrief(draft)));
}

function productPhotoPath(productId: string) {
  const product = getProduct(productId);
  if (!product) throw new Error("Choose a catalog product.");
  const url = skuIdentityUrl(product) || (product.images || []).find((row) => row.startsWith("/api/media/")) || "";
  if (!url.startsWith("/api/media/")) throw new Error("This product needs a catalog photo before a still.");
  const file = mediaUrlToPath(url);
  if (!fs.existsSync(file)) throw new Error("This product needs a catalog photo before a still.");
  return file;
}

function drawableCaption(text: string) {
  return text.replace(/（/g, " (").replace(/）/g, ") ").replace(/\s+/g, " ").trim().replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
}

function drawtextFilter(lines: string[]) {
  const font = "C\\:/Windows/Fonts/arial.ttf";
  const start = 1040 - (lines.length - 1) * 54;
  return lines
    .map((line, index) => {
      const text = drawableCaption(line).replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\\'").replace(/%/g, "\\%");
      return `drawtext=fontfile='${font}':text='${text}':fontsize=40:fontcolor=0x111827:x=(w-text_w)/2:y=${start + index * 54}`;
    })
    .join(",");
}

function composeProductSlide(photo: string, caption: string, dest: string) {
  const lines = carouselCaptionLines(caption);
  const text = lines.length ? `,${drawtextFilter(lines)}` : "";
  const filter = `scale=720:980:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:48:white${text}`;
  return new Promise<void>((resolve, reject) => {
    const child = spawn("ffmpeg", ["-y", "-i", photo, "-vf", filter, dest], { windowsHide: true });
    let err = "";
    child.stderr.on("data", (chunk) => {
      err += String(chunk);
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(err.slice(-400) || "Could not place the line on the product photo."));
    });
  });
}

async function variedStill(engineId: string, prompt: string, photo: string) {
  const models = stillModels();
  const picked = models.find((row) => row.id === engineId) || models.find((row) => row.id === "qwen-image-2.1" && row.ready);
  if (!picked?.ready) throw new Error("Pick a ready image model.");
  const opts = { kind: "scene" as const, aspect: "9:16", width: 720, height: 1280 };
  if (isCloudImageEngine(picked.id)) return cloudTxt2Img(picked.id, prompt, { scene: photo }, opts);
  const out = await comfyTxt2Img(prompt, { scene: photo }, picked.id, opts);
  return out.buffer;
}

export async function generateCarouselStill(productId: string, slideId: string, engineId?: string) {
  const store = readStore();
  const draft = store.drafts.find((row) => row.productId === productId);
  if (!draft) throw new Error("Open a product first.");
  const blocked = carouselStillBlocker(draft, slideId);
  if (blocked) throw new Error(blocked);
  const slide = draft.slides.find((row) => row.id === slideId);
  if (!slide) throw new Error("Slide not found.");
  const photo = productPhotoPath(productId);
  const dir = path.join(dataRoot(), "media", "ugc-carousel", productId);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${slideId}.png`);
  slide.stillPrompt = stillPromptFor(draft, slide);
  if (slide.role === "cover") {
    await composeProductSlide(photo, slide.onImage, file);
  } else {
    const raw = path.join(dir, `${slideId}.raw.png`);
    fs.writeFileSync(raw, await variedStill(engineId || "", slide.stillPrompt, photo));
    await composeProductSlide(raw, slide.onImage, file);
    fs.unlinkSync(raw);
  }
  slide.imageUrl = `/api/media/ugc-carousel/${productId}/${slideId}.png?v=${Date.now()}`;
  draft.updatedAt = new Date().toISOString();
  return board(put(store, draft));
}
