import { listProducts } from "../../products";
import { skuIdentityUrl } from "../../product-import";
import { zipStore } from "../../factory-carousel-export";
import { characterThumbUrl, getCharacter } from "../../characters";
import { COPY, SCENES, type Recipe, type Variant } from "../studio";
import { TARGET_MARKETS, productMarketId, type TargetLocale } from "../../markets";
import { logCloudUsage } from "../../cloud-usage";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { getDashscopeImageAccount } from "../../api-providers";
import { dataRoot, mediaUrlToPath } from "../../paths";
import { assertSpendAllowed, SpendCapError } from "../../spend-cap";
import { generateStill } from "../../stills";
import { carouselSettings, plateSettings } from "../catalog";
import { claimWarning } from "./claims";
import { presentSlide, type PeopleMode } from "./people";
import { compositeSlide, pasteProduct, type OverlayAlign, type OverlayStyle } from "./overlay";

type Slide = {
  index: number;
  role: string;
  imageType: string;
  personVisible: boolean;
  faceVisible: boolean;
  productVisible: boolean;
  scene: string;
  framing: string;
  lighting: string;
  text: { content: string; pattern?: string; style: string; position: string; words: number } | null;
};

export type Starter = {
  id: string;
  name: string;
  why: string;
  bestFor: string[];
  legacyTypeIds: string[];
  dna: {
    id: string;
    sampleId: string;
    slideCount: number;
    aspect: "9:16" | "4:5";
    format: string;
    narrative: string;
    language: string;
    register: string;
    hook: { mechanism: string; pattern: string };
    slides: Slide[];
  };
};

const PYTHON = process.env.PYTHON_PATH || "python";

function spendFile() {
  return path.join(dataRoot(), "db", "ugc-v3-carousel-spend.json");
}

export function carouselSpent() {
  try {
    return Number(JSON.parse(fs.readFileSync(spendFile(), "utf8")).spent) || 0;
  } catch {
    return 0;
  }
}

function patchFile() {
  return path.join(dataRoot(), "db", "ugc-v3-carousel-patch-spend.json");
}

export function patchSpent() {
  try {
    return Number(JSON.parse(fs.readFileSync(patchFile(), "utf8")).spent) || 0;
  } catch {
    return 0;
  }
}

function charge(label: string, usd: number, ledger: "main" | "patch") {
  if (ledger === "patch") {
    const cap = carouselSettings().patchCapUsd;
    const spent = patchSpent();
    if (spent + usd > cap + 0.001) throw new Error(`Patch cap $${cap} hit. ${label} is $${usd}. Spent $${spent.toFixed(2)}.`);
    const next = Math.round((spent + usd) * 10000) / 10000;
    fs.mkdirSync(path.dirname(patchFile()), { recursive: true });
    fs.writeFileSync(patchFile(), JSON.stringify({ spent: next, label, at: new Date().toISOString() }));
  }
  const cap = carouselSettings().capUsd;
  const spent = carouselSpent();
  if (spent + usd > cap + 0.001) throw new Error(`Carousel cap $${cap} hit. ${label} is $${usd}. Spent $${spent.toFixed(2)}.`);
  const next = Math.round((spent + usd) * 10000) / 10000;
  fs.mkdirSync(path.dirname(spendFile()), { recursive: true });
  fs.writeFileSync(spendFile(), JSON.stringify({ spent: next, label, at: new Date().toISOString() }));
  return next;
}

function allow(model: string, kind: "image" | "text") {
  if (kind === "image") assertSpendAllowed({ model, units: 1 });
  else assertSpendAllowed({ model, tokens: 800 });
}

function rethrowCap(err: unknown): never | null {
  if (err instanceof SpendCapError) throw err;
  if (err instanceof Error && err.message.startsWith("Carousel cap")) throw err;
  return null;
}

export function listStarters(): Starter[] {
  const dir = path.join(process.cwd(), "lib", "ugc-v3", "carousel", "starters");
  return fs.readdirSync(dir).filter((name) => name.endsWith(".starter.json")).map((name) => JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")) as Starter);
}

export function readBrandStore() {
  const file = path.join(dataRoot(), "db", "ugc-v3.json");
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as { brands: Brand[] };
  } catch {
    return { brands: [] as Brand[] };
  }
}

export type Brand = {
  id: string;
  productId: string;
  name: string;
  category: string;
  audience: string;
  tone: "casual";
  priceTier: string;
  market: string;
  register: string;
  mustWords: string[];
  banned: string[];
  claims: { id: string; text: string }[];
  spelling: string;
};

function shortName(title: string) {
  return title.split("|")[0].replace(/\s+/g, " ").trim().split(" ").slice(0, 4).join(" ");
}

export function ensureBrands(): Brand[] {
  const stored = readBrandStore().brands || [];
  return listProducts().map((product) => {
    const known = stored.find((row) => row.productId === product.id);
    const name = shortName(product.title);
    return {
      id: known?.id || "sku-" + product.id, productId: product.id,
      name, category: product.category || "", audience: known?.audience || "", tone: "casual",
      priceTier: "", market: productMarketId(product) || "ID", register: "",
      mustWords: [], banned: known?.banned || [], spelling: name, claims: [],
    };
  });
}

// The legacy plate and measurement CLIs must never use arbitrary catalog positions.
export function demoBrands() {
  const products = listProducts();
  const brands = ensureBrands();
  const byTitle = (pattern: RegExp) => brands.find((brand) => brand.productId === products.find((item) => pattern.test(item.title))?.id);
  const medicube = byTitle(/medicube/i);
  const tumbler = byTitle(/tumbler|civan|civago/i);
  if (!medicube || !tumbler) throw new Error("Load the two demo products before running the measurement CLI.");
  return [medicube, tumbler];
}

export function linesFor(starter: Starter, brand: Brand, selected?: Variant) {
  const locale = selected?.locale || TARGET_MARKETS.find((row) => row.id === brand.market)?.locales[0] || "id-ID";
  const words = COPY[locale];
  const middle = words.slides.slice(0, starter.dna.slides.length - 2);
  const lines = selected?.lines || [words.hooks.detail, ...middle, words.cta];
  return starter.dna.slides.map((slide, i) => ({
    index: slide.index,
    text: lines[i].replace("{name}", () => brand.spelling),
    alt: i === 0 ? Object.values(words.hooks).filter((line) => line !== lines[i]) : [],
    factId: null,
    imageBrief: slide.imageType,
    source: selected ? "operator" : "pattern",
  }));
}

function faceScore(still: string, frame: string) {
  const script = path.join(process.cwd(), "lib", "ugc-v3", "face_sface.py");
  const run = spawnSync(PYTHON, [script, "pair", still, frame], { encoding: "utf8", windowsHide: true });
  const line = (run.stdout || "").trim().split(/\r?\n/).filter((row) => row.startsWith("{")).pop() || "{}";
  return (JSON.parse(line) as { cosine?: number | null }).cosine ?? null;
}

async function visionYes(ledger: "main" | "patch", file: string, question: string): Promise<boolean | null> {
  try {
    const acc = getDashscopeImageAccount();
    const model = plateSettings().outfitModel;
    if (!acc?.apiKey || !model) return null;
    allow(model, "text");
    charge("vlm", 0.01, ledger);
    const b64 = fs.readFileSync(file).toString("base64");
    const endpoint = "https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions";
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${acc.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: [
          { type: "text", text: question },
          { type: "image_url", image_url: { url: `data:image/jpeg;base64,${b64}` } },
        ] }],
      }),
      signal: AbortSignal.timeout(60_000),
    });
    const json = await res.json() as { choices?: { message?: { content?: string } }[] };
    if (res.ok) logCloudUsage({ at: new Date().toISOString(), accountId: acc.id, providerId: "dashscope", model,
      kind: "carousel-qc", ok: true, ms: 0, estimatedUsd: 0.01 });
    const answer = String(json.choices?.[0]?.message?.content || "").trim();
    if (/^yes/i.test(answer)) return true;
    if (/^no/i.test(answer)) return false;
    return null;
  } catch (err) {
    return rethrowCap(err);
  }
}

function outfitFile(dir: string, characterId: string) {
  const src = path.join(dataRoot(), "media", "characters", `${characterId}-front.png`);
  const dest = path.join(dir, "outfit.jpg");
  if (!fs.existsSync(dest)) {
    spawnSync(process.env.FFMPEG_PATH || "ffmpeg", ["-y", "-i", src, "-vf", "crop=iw*0.72:ih*0.38:(iw-ow)/2:ih*0.16", dest], { windowsHide: true });
  }
  return dest;
}

export async function renderCarousel(opts: {
  id?: string;
  starter: Starter;
  brand: Brand;
  characterId: string;
  engineId: string;
  reason: string;
  onlySlides?: number[];
  seedFrom?: string;
  peopleMode?: PeopleMode;
  ledger?: "main" | "patch";
  variant?: Variant;
  recipe?: Recipe;
  photos?: string[];
  postFooter?: string;
  progress?: (step: string) => void;
}) {
  const ledger = opts.ledger || "main";
  const local = opts.engineId === "photos";
  const engine = local ? { usd: 0 } : carouselSettings().engines.find((row) => row.id === opts.engineId);
  if (!engine) throw new Error("Pick an image model from ugc-v3.models.json.");
  if (opts.engineId.startsWith("seedream")) throw new Error("Seedream lewat BytePlus. Plan-nya belum aktif.");
  const id = opts.id || randomUUID();
  const dir = path.join(dataRoot(), "media", "ugc-v3", "carousel", id);
  fs.mkdirSync(dir, { recursive: true });
  const peopleMode = local ? "none" : opts.peopleMode || "face";
  const creator = peopleMode === "face" ? getCharacter(opts.characterId) : undefined;
  const faceUrl = creator && characterThumbUrl(creator);
  const head = faceUrl ? mediaUrlToPath(faceUrl) : "";
  const product = listProducts().find((row) => row.id === opts.brand.productId);
  if (!product) throw new Error("Product no longer exists.");
  const productPath = opts.photos?.[0] || mediaUrlToPath(skuIdentityUrl(product) || product.images[0] || "");
  if (peopleMode === "face" && (!head || !fs.existsSync(head) || !creator?.markets?.some((id) => id === (opts.variant?.market || opts.brand.market)))) {
    throw new Error("Select a creator with a photo and permission for this market.");
  }
  if (!productPath || !fs.statSync(productPath, { throwIfNoEntry: false })?.isFile()) throw new Error("Product photo is missing.");
  const outfit = creator?.slots.find((item) => item.key === "front")?.url;
  const body = outfit ? mediaUrlToPath(outfit) : "";
  const lines = linesFor(opts.starter, opts.brand, opts.variant);
  const scene = SCENES.find((item) => item.id === opts.recipe?.scene)?.prompt || "Natural window light in a home";
  const market = opts.variant?.market || opts.brand.market;
  const locale = opts.variant?.locale || TARGET_MARKETS.find((item) => item.id === market)?.locales[0] || "id-ID";
  const region = TARGET_MARKETS.find((item) => item.id === market)?.label || market;
  const before = carouselSpent();
  const rows: Record<string, unknown>[] = [];
  const slidesDir = path.join(dir, "slides");
  fs.mkdirSync(slidesDir, { recursive: true });
  let inherited: Record<string, unknown>[] = [];
  if (opts.seedFrom) {
    const src = path.join(opts.seedFrom, "slides");
    if (fs.existsSync(src)) {
      for (const name of fs.readdirSync(src)) {
        if (name.endsWith(".png")) fs.copyFileSync(path.join(src, name), path.join(slidesDir, name));
      }
    }
    const priorLineage = path.join(opts.seedFrom, "lineage.json");
    if (fs.existsSync(priorLineage)) inherited = (JSON.parse(fs.readFileSync(priorLineage, "utf8")) as { slides?: Record<string, unknown>[] }).slides || [];
  }
  const aspect = opts.starter.dna.aspect === "4:5" ? "4:5" : "9:16";
  let handPlate = "";
  for (const source of opts.starter.dna.slides) {
    if (opts.onlySlides && !opts.onlySlides.includes(source.index)) continue;
    const slide = presentSlide(source, peopleMode);
    const copy = lines.find((row) => row.index === source.index);
    const line = copy?.text || "";
    opts.progress?.("Slide " + slide.index + " / " + opts.starter.dna.slides.length);
    if (local) {
      const photos = opts.photos?.length ? opts.photos : [productPath];
      const photo = fs.readFileSync(photos[(slide.index - 1) % photos.length]);
      fs.writeFileSync(path.join(dir, "raw-" + slide.index + ".jpg"), photo);
      const rendered = await compositeSlide(photo, line, aspect, "white_box_black_text", (slide.text?.position as "top" | "center" | "bottom") || "bottom");
      fs.writeFileSync(path.join(slidesDir, String(slide.index).padStart(2, "0") + ".png"), rendered);
      rows.push({ slide: slide.index, role: slide.role, text: line, alt: copy?.alt, model: "photos", usd: 0, peopleMode, copySource: copy?.source });
      continue;
    }
    const drawProduct = slide.productVisible && slide.personVisible;
    const productPhrase = opts.brand.spelling + ", matching the exact shape, colour, and markings in the product photo";
    const who = peopleMode === "hands"
      ? "Hands only, face out of frame, no face in mirror reflections. Keep the sleeves consistent."
      : peopleMode === "none"
        ? "No people, no hands."
        : slide.personVisible ? `Keep the adult creator and outfit from the references.` : "No person.";
    const prompt = [
      `Photo taken on a phone, ${slide.faceVisible ? "front" : "rear"} camera, slightly imperfect framing, ${slide.lighting}, in ${region}.`,
      scene, slide.imageType, slide.framing,
      who,
      drawProduct ? `The product in frame is ${productPhrase}. The label is not readable.` : slide.productVisible ? "Empty surface. Do not draw a product, bottle, jar, box, tube, or tumbler." : "The product is not in frame.",
      "On camera: only the objects named above.",
      "No text, no letters, no captions, no watermark.",
    ].join(" ");
    const refs = {
      face: peopleMode === "face" && slide.personVisible ? head : undefined,
      body: peopleMode === "face" && slide.personVisible && body && fs.existsSync(body) ? body : peopleMode === "hands" && handPlate ? handPlate : undefined,
      scene: drawProduct ? productPath : undefined,
    };
    const stillOpts = { aspect: aspect as "4:5" | "9:16", kind: slide.personVisible ? "on-model" as const : "scene" as const };
    const hasRef = Boolean(refs.face || refs.body || refs.scene);
    if (engine.usd > 0) allow(opts.engineId, "image");
    else assertSpendAllowed({ model: opts.engineId, units: 1 });
    let usd = engine.usd || 0;
    charge(`${opts.starter.id} slide ${slide.index}`, usd, ledger);
    let still = await generateStill(prompt, hasRef ? refs : undefined, opts.engineId, stillOpts);
    const raw = path.join(dir, `raw-${slide.index}.jpg`);
    fs.writeFileSync(raw, still.buffer);
    const grade = async () => {
      const face = peopleMode === "face" && slide.faceVisible ? faceScore(head, raw) : null;
      const faceSeen = peopleMode === "face" ? null : await visionYes(ledger, raw, "Is a human face visible, including in a mirror reflection? Answer YES or NO only.");
      const handsOk = peopleMode === "hands" && slide.personVisible ? await visionYes(ledger, raw, "Do the visible hands look normal, with about five fingers each and no extra hand? Answer YES or NO only.") : null;
      const dirty = await visionYes(ledger, raw, "Does this photo contain any letters, numbers, captions, or watermarks? Answer YES or NO only.");
      const outfitOk = peopleMode === "face" && slide.personVisible ? await visionYes(ledger, raw, "Is the creator wearing normal everyday clothing? Answer YES or NO only.") : null;
      return { face, faceSeen, handsOk, dirty, outfitOk };
    };
    let measured = await grade();
    let retake = false;
    const fail = measured.dirty === true || (measured.face != null && measured.face < plateSettings().faceSimThreshold) || measured.outfitOk === false || measured.faceSeen === true || measured.handsOk === false;
    if (fail) {
      retake = true;
      if (engine.usd > 0) allow(opts.engineId, "image");
      charge(`${opts.starter.id} retake ${slide.index}`, engine.usd || 0, ledger);
      usd += engine.usd || 0;
      still = await generateStill(prompt, hasRef ? refs : undefined, opts.engineId, stillOpts);
      fs.writeFileSync(raw, still.buffer);
      measured = await grade();
    }
    if (peopleMode === "hands" && slide.personVisible && measured.faceSeen !== true && measured.handsOk !== false) handPlate = raw;
    let plate = still.buffer;
    let composite = false;
    if (slide.productVisible && !slide.personVisible && fs.existsSync(productPath)) {
      plate = await pasteProduct(plate, fs.readFileSync(productPath), aspect);
      composite = true;
    }
    if (composite) fs.writeFileSync(raw, plate);
    const burned = await compositeSlide(plate, line, aspect, (slide.text?.style || "plain_white") as OverlayStyle, (slide.text?.position as "top" | "center" | "bottom") || "bottom");
    fs.writeFileSync(path.join(slidesDir, `${String(slide.index).padStart(2, "0")}.png`), burned);
    const trace = JSON.stringify({ carousel: id, slide: slide.index, usd, retake, faceSim: measured.face, ocrEmpty: measured.dirty == null ? null : !measured.dirty, outfitOk: measured.outfitOk, composite });
    console.log(trace);
    fs.appendFileSync(path.join(dataRoot(), "media", "ugc-v3", "carousel", "run.log"), `${trace}\n`);
    rows.push({
      slide: slide.index,
      role: slide.role,
      imageType: slide.imageType,
      model: opts.engineId,
      usd,
      faceSim: measured.face,
      ocrEmpty: measured.dirty == null ? null : !measured.dirty,
      outfitOk: measured.outfitOk,
      retake,
      composite,
      text: line,
      alt: copy?.alt || [],
      factId: copy?.factId || null,
      imageBrief: copy?.imageBrief || "",
      copySource: copy?.source || "pattern",
      mappedFrom: slide.mappedFrom,
      faceSeen: measured.faceSeen,
      handsOk: measured.handsOk,
      peopleMode,
      promptHash: createHash("sha256").update(prompt).digest("hex").slice(0, 12),
    });
  }
  const rendered = new Set(rows.map((row) => row.slide));
  const slides = [...inherited.filter((row) => !rendered.has(row.slide)), ...rows].sort((a, b) => Number(a.slide) - Number(b.slide));
  const zip = path.join(dir, "carousel.zip");
  const lineage = {
    id,
    starterId: opts.starter.id,
    sampleId: opts.starter.dna.sampleId,
    dnaId: opts.starter.dna.id,
    brandId: opts.brand.id,
    productId: opts.brand.productId,
    characterId: opts.characterId,
    engineId: opts.engineId,
    peopleMode,
    aspect,
    reason: opts.reason,
    market, locale, postFooter: opts.postFooter || "",
    copySource: opts.variant ? "operator" : "pattern",
    slides,
    spent: carouselSpent(),
  };
  fs.writeFileSync(path.join(dir, "lineage.json"), JSON.stringify(lineage, null, 2));
  writePackage(dir, slides, locale, !local, opts.postFooter || "");
  const registry = path.join(dataRoot(), "db", "ugc-v3-carousels.json");
  const prior = fs.existsSync(registry) ? JSON.parse(fs.readFileSync(registry, "utf8")) as { id?: string }[] : [];
  const next = [{ id, market, locale, productId: product.id, starterId: opts.starter.id, brandId: opts.brand.id, engineId: opts.engineId, reason: opts.reason, slides }, ...prior.filter((row) => row.id !== id)].slice(0, 20);
  fs.writeFileSync(registry, JSON.stringify(next, null, 2));
  return { id, dir, zip, rows: slides, cost: carouselSpent() - before, spent: carouselSpent() };
}

function writePackage(dir: string, slides: Record<string, unknown>[], locale: TargetLocale, ai: boolean, footer: string) {
  const post = [COPY[locale].disclosure, ai && COPY[locale].ai, ...slides.map((row) => row.text), footer].filter(Boolean).join("\n");
  const files = slides.map((slide) => {
    const name = String(slide.slide).padStart(2, "0") + ".png";
    return { name, data: fs.readFileSync(path.join(dir, "slides", name)) };
  });
  fs.writeFileSync(path.join(dir, "post.txt"), post);
  fs.writeFileSync(path.join(dir, "carousel.zip"), zipStore([...files, { name: "post.txt", data: Buffer.from(post) }]));
}

type HookRow = {
  id: string;
  mechanism: string;
  pattern: string;
  imageType: string;
  faceVisible: boolean;
  category: string;
  bestFor: string[];
  tone: string;
  market: string;
  starterIds: string[];
  text: string;
};

export async function bakePlate(engineId: string) {
  const engine = carouselSettings().engines.find((row) => row.id === engineId);
  if (!engine) throw new Error("Model tidak ada di ugc-v3.models.json.");
  const characterId = "120ad4e4-cbcd-42b6-84ad-7de087b2b0d1";
  const brand = demoBrands()[0];
  const head = path.join(dataRoot(), "media", "characters", `${characterId}-headshot.png`);
  const dir = path.join(dataRoot(), "media", "ugc-v3", "carousel", "patch-plates");
  fs.mkdirSync(dir, { recursive: true });
  const outfit = outfitFile(dir, characterId);
  const productPath = mediaUrlToPath((JSON.parse(fs.readFileSync(path.join(dataRoot(), "db", "products.json"), "utf8")) as { products: { id: string; images?: string[] }[] }).products.find((row) => row.id === brand.productId)?.images?.[0] || "");
  const prompt = [
    "Photo taken on a phone, front camera, slightly imperfect framing, window morning light, lived-in Indonesian home.",
    "A woman in a just-woken bedroom, holding the product.",
    `The woman wears ${plateSettings().outfit}.`,
    "The product in frame is a white plastic squat tub with a blue lid, the same shape as the reference photo, not a squeeze tube, not a glass jar, not a pump bottle. The label is not readable.",
    "No text, no letters, no captions, no watermark.",
  ].join(" ");
  if ((engine.usd || 0) > 0) allow(engineId, "image");
  else assertSpendAllowed({ model: engineId, units: 1 });
  charge(`patch plate ${engineId}`, engine.usd || 0, "patch");
  const still = await generateStill(prompt, { face: head, body: outfit, scene: productPath }, engineId, { aspect: "9:16", kind: "on-model" });
  const raw = path.join(dir, `${engineId}.jpg`);
  fs.writeFileSync(raw, still.buffer);
  const faceSim = faceScore(head, raw);
  const outfitOk = await visionYes("patch", raw, "Is the person wearing a plain white short-sleeve t-shirt and light blue jeans? Answer YES or NO only.");
  const labelOk = await visionYes("patch", raw, "Is the product a white squat tub with a blue lid, and is the label free of readable words? Answer YES or NO only.");
  return { engineId, faceSim, outfitOk, labelOk, usd: (engine.usd || 0) + 0.02, file: raw };
}

export async function reburnSlide(id: string, slideIndex: number, box: {
  text: string;
  style?: OverlayStyle;
  position?: "top" | "center" | "bottom";
  align?: OverlayAlign;
  y?: number;
  x?: number;
  size?: number;
  emoji?: string;
}) {
  const dir = path.join(dataRoot(), "media", "ugc-v3", "carousel", id);
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id) || !Number.isSafeInteger(slideIndex) || slideIndex < 1 || typeof box.text !== "string" || box.text.length > 140) {
    throw new Error("Invalid slide or text.");
  }
  const raw = path.join(dir, "raw-" + slideIndex + ".jpg");
  if (!fs.existsSync(raw)) throw new Error("Gambar mentah slide ini tidak ada.");
  const lineagePath = path.join(dir, "lineage.json");
  const lineage = JSON.parse(fs.readFileSync(lineagePath, "utf8")) as {
    brandId?: string;
    locale?: TargetLocale;
    engineId?: string;
    postFooter?: string;
    aspect?: "9:16" | "4:5";
    starterId?: string;
    slides?: Record<string, unknown>[];
  };
  const brand = ensureBrands().find((row) => row.id === lineage.brandId);
  const warning = !lineage.locale || lineage.locale === "id-ID" ? claimWarning(box.text, brand?.banned || []) : "";
  const starter = listStarters().find((row) => row.id === lineage.starterId);
  const aspect = lineage.aspect || starter?.dna.aspect || "9:16";
  const burned = await compositeSlide(fs.readFileSync(raw), box.text, aspect, box.style || "plain_white", box.position || "bottom", box);
  fs.mkdirSync(path.join(dir, "slides"), { recursive: true });
  fs.writeFileSync(path.join(dir, "slides", `${String(slideIndex).padStart(2, "0")}.png`), burned);
  const slides = lineage.slides || [];
  const row = slides.find((item) => Number(item.slide) === slideIndex);
  if (row) {
    row.text = box.text;
    row.overlay = box;
    row.manualOverride = Boolean(warning);
    row.claimWarning = warning;
  }
  fs.writeFileSync(lineagePath, JSON.stringify({ ...lineage, slides }, null, 2));
  writePackage(dir, slides, lineage.locale || "id-ID", lineage.engineId !== "photos", lineage.postFooter || "");
  const registry = path.join(dataRoot(), "db", "ugc-v3-carousels.json");
  if (fs.existsSync(registry)) {
    const jobs = JSON.parse(fs.readFileSync(registry, "utf8")) as { id: string; slides: Record<string, unknown>[] }[];
    const entry = jobs.find((job) => job.id === id);
    if (entry) {
      entry.slides = slides;
      fs.writeFileSync(registry, JSON.stringify(jobs, null, 2));
    }
  }
  return { warning, usd: 0 };
}

export function hookLibrary(): HookRow[] {
  const starters = listStarters().map((starter) => {
    const first = starter.dna.slides[0];
    return {
      id: `hook-${starter.id}`,
      mechanism: starter.dna.hook.mechanism,
      pattern: starter.dna.hook.pattern,
      imageType: first?.imageType || "",
      faceVisible: Boolean(first?.faceVisible),
      category: starter.bestFor[0] || "",
      bestFor: starter.bestFor,
      tone: "casual",
      market: "ID",
      starterIds: [starter.id],
      text: first?.text?.content || "",
    };
  });
  const video: HookRow[] = [
    { id: "hook-video-talking-review", mechanism: "sensory", pattern: "aku mau kasih liat {produk} dari dekat", imageType: "selfie", faceVisible: true, category: "video", bestFor: [], tone: "casual", market: "ID", starterIds: ["talking-review"], text: "aku mau kasih liat ini dari dekat" },
    { id: "hook-video-hands-demo", mechanism: "demo", pattern: "aku bawa {produk} masuk dari bawah", imageType: "pov_hands", faceVisible: false, category: "video", bestFor: [], tone: "casual", market: "ID", starterIds: ["hands-demo"], text: "aku bawa ini masuk dari bawah" },
  ];
  return [...starters, ...video];
}

export function topHooks(brand: Brand, faceAvailable = true) {
  const rows = hookLibrary().filter((hook) => (hook.faceVisible ? faceAvailable : true));
  const ranked = rows.map((hook) => {
    const brandSim = hook.bestFor.includes(brand.category) ? 1 : hook.bestFor.includes("daily") || hook.bestFor.includes("habit") ? 0.6 : hook.category === "video" ? 0.4 : 0.35;
    const performance = 0;
    const variety = 1;
    const score = Math.round((0.5 * brandSim + 0.3 * performance + 0.2 * variety) * 1000) / 1000;
    return {
      ...hook,
      score,
      reason: `${hook.mechanism} cocok dengan tone ${brand.tone}. Performa masih kosong. Mekanismenya beda dari yang lain, dan tidak butuh klaim di luar fakta.`,
      adapted: hook.text.replace(/\{produk\}/gi, brand.spelling),
    };
  });
  return ranked.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)).slice(0, 5);
}
