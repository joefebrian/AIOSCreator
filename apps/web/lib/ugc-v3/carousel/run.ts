import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { getDashscopeImageAccount } from "../../api-providers";
import { estimateUsd } from "../../cloud-rates";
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

const PYTHON = process.env.PYTHON_PATH || "C:\\Users\\USER\\AppData\\Local\\Programs\\Python\\Python312\\python.exe";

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

let activeLedger: "main" | "patch" = "main";

function charge(label: string, usd: number, ledger: "main" | "patch" = activeLedger) {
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

export function ensureBrands() {
  const store = readBrandStore();
  if (store.brands.length >= 2) return store.brands;
  const products = (JSON.parse(fs.readFileSync(path.join(dataRoot(), "db", "products.json"), "utf8")) as { products: { id: string; title: string; features?: string[] }[] }).products;
  const medicube = products.find((row) => /medicube/i.test(row.title));
  const tumbler = products.find((row) => /tumbler|civan|civago/i.test(row.title));
  if (!medicube || !tumbler) throw new Error("Need Medicube and a tumbler in Products.");
  const brands: Brand[] = [
    {
      id: "brand-medicube",
      productId: medicube.id,
      name: shortName(medicube.title),
      category: "skincare",
      audience: "orang yang mau langkah malam yang singkat",
      tone: "casual",
      priceTier: "mid",
      market: "ID",
      register: "aku/kamu",
      mustWords: ["swipe"],
      banned: ["3 bulan", "lebih cerah", "hilang"],
      claims: [
        { id: "pads-70", text: "satu kemasan isi 70 pads" },
        { id: "two-sides", text: "dua sisi: yang timbul dulu, lalu yang halus, habis cuci muka" },
      ],
      spelling: "medicube",
    },
    {
      id: "brand-tumbler",
      productId: tumbler.id,
      name: "CIVAGO tumbler",
      category: "drinkware",
      audience: "orang yang bawa minum seharian",
      tone: "casual",
      priceTier: "mid",
      market: "ID",
      register: "aku/kamu",
      mustWords: [],
      banned: ["lebih sehat", "3 bulan"],
      claims: [
        { id: "size", text: "36oz / 1080ml" },
        { id: "steel", text: "stainless steel dengan sedotan" },
        { id: "car", text: "muat di dudukan gelas mobil" },
      ],
      spelling: "CIVAGO",
    },
  ];
  fs.mkdirSync(path.dirname(path.join(dataRoot(), "db", "ugc-v3.json")), { recursive: true });
  fs.writeFileSync(path.join(dataRoot(), "db", "ugc-v3.json"), JSON.stringify({ brands }, null, 2));
  return brands;
}

function wordCount(text: string) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function inBand(text: string, target: number) {
  if (!target) return true;
  const n = wordCount(text);
  return n >= target * 0.8 - 0.01 && n <= target * 1.2 + 0.01;
}

function blocked(text: string, brand: Brand) {
  if (brand.banned.some((word) => text.toLowerCase().includes(word.toLowerCase()))) return true;
  return /lebih cerah|hilang|putihin|3 bulan|sudah sebulan|rp\s?\d|this is a\b/i.test(text);
}

function spoken(starter: Starter, slide: Slide, brand: Brand) {
  const skin = brand.category === "skincare";
  if (starter.id === "daily_routine" && !skin) {
    const map: Record<number, string> = {
      1: "POV: minum aku yang akhirnya kebawa tiap hari",
      2: "meja aku sebelum aku isi minum",
      3: "step 1: isi air dulu",
      4: "step 2: tutup rapat, lalu bawa ke tas",
      5: "step 3: taruh di tempat yang selalu keliatan",
      6: "gampang aku ulang karena langkahnya pendek",
      7: "simpen buat rutinitas kamu",
    };
    return map[slide.index] || slide.text?.content || "";
  }
  if (starter.id === "how_i_use_it") {
    const map: Record<number, string> = skin
      ? {
          1: "3 cara aku pakai pad ini tiap malam",
          2: "di rumah, habis cuci muka",
          3: "swipe sisi timbul, lalu yang halus",
          4: "yang halus itu yang paling sering",
          5: "satu kemasan ini isi 70 pads",
          6: "kamu paling butuh yang nomor berapa?",
        }
      : {
          1: "3 cara aku bawa tumbler ini tiap hari",
          2: "di rumah, aku isi air dulu",
          3: "di mobil, muat di dudukan gelas",
          4: "di tas, ini cara yang paling sering",
          5: "isi 36oz, muat di dudukan gelas",
          6: "kamu paling butuh yang nomor berapa?",
        };
    return map[slide.index] || slide.text?.content || "";
  }
  return (slide.text?.content || "").replace(/\{produk\}/gi, brand.spelling).replace(/\{waktu\}/gi, "malam");
}

function altsFor(text: string, role: string, brand: Brand) {
  const pool = role === "hook"
    ? [`${brand.spelling} masuk di rutinitas aku`, "kamu juga simpen langkah yang ini?"]
    : ["langkahnya pendek, jadi gampang diulang", "taruh di tempat yang selalu kamu lihat"];
  return pool.filter((line) => line !== text && !blocked(line, brand)).slice(0, 2);
}

export type CopyLine = { index: number; text: string; alt: string[]; factId: string | null; imageBrief: string; source: "pattern" | "llm" };

export function linesFor(starter: Starter, brand: Brand): CopyLine[] {
  return starter.dna.slides.map((slide) => {
    const target = slide.text?.words || 0;
    const drafted = spoken(starter, slide, brand);
    const starterLine = slide.text?.content || "";
    let text = !blocked(drafted, brand) && inBand(drafted, target) ? drafted : starterLine;
    if (blocked(text, brand) || !inBand(text, target)) text = !blocked(drafted, brand) ? drafted : "taruh di tempat yang selalu kamu lihat";
    const fact = brand.claims.find((claim) => text.toLowerCase().includes(claim.text.toLowerCase().slice(0, 8))) || null;
    return {
      index: slide.index,
      text,
      alt: altsFor(text, slide.role, brand),
      factId: fact?.id || (/70|36oz|1080|stainless|dudukan gelas|sisi timbul/i.test(text) ? brand.claims[0]?.id || null : null),
      imageBrief: `${slide.imageType}. ${slide.scene}. No text, no letters, no watermark.`,
      source: "pattern" as const,
    };
  });
}

function faceScore(still: string, frame: string) {
  const script = path.join(process.cwd(), "lib", "ugc-v3", "face_sface.py");
  const run = spawnSync(PYTHON, [script, "pair", still, frame], { encoding: "utf8", windowsHide: true });
  const line = (run.stdout || "").trim().split(/\r?\n/).filter((row) => row.startsWith("{")).pop() || "{}";
  return (JSON.parse(line) as { cosine?: number | null }).cosine ?? null;
}

async function visionYes(file: string, question: string): Promise<boolean | null> {
  try {
    const acc = getDashscopeImageAccount();
    const model = plateSettings().outfitModel;
    if (!acc?.apiKey || !model) return null;
    allow(model, "text");
    charge("vlm", 0.01);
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

async function llmLines(starter: Starter, brand: Brand) {
  try {
    const acc = getDashscopeImageAccount();
    const model = carouselSettings().copyModel;
    if (!acc?.apiKey || !model) return null;
    allow(model, "text");
    charge("copy", 0.01);
    const brief = starter.dna.slides.map((slide) => `${slide.index}|${slide.role}|${slide.text?.words || 0}|${slide.text?.pattern || ""}`).join("\n");
    const facts = brand.claims.map((claim) => claim.text).join("; ");
    const endpoint = "https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions";
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${acc.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: `Tulis naskah carousel bahasa Indonesia, register aku/kamu, satu bahasa. Jangan klaim hasil, riwayat pakai, atau harga. Fakta yang boleh: ${facts}. Ejaan produk: ${brand.spelling}. Balas JSON array of strings, satu string per baris, jumlah kata dalam plus minus 20% dari angka.\n${brief}` }],
      }),
      signal: AbortSignal.timeout(25_000),
    });
    const json = await res.json() as { choices?: { message?: { content?: string } }[] };
    const text = String(json.choices?.[0]?.message?.content || "");
    const start = text.indexOf("[");
    const end = text.lastIndexOf("]");
    if (start < 0 || end < start) return null;
    const parsed = JSON.parse(text.slice(start, end + 1)) as unknown;
    if (!Array.isArray(parsed) || parsed.length !== starter.dna.slides.length) return null;
    return parsed.map((row) => String(row));
  } catch (err) {
    return rethrowCap(err);
  }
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
}) {
  activeLedger = opts.ledger || "main";
  const engine = carouselSettings().engines.find((row) => row.id === opts.engineId);
  if (!engine) throw new Error("Pick an image model from ugc-v3.models.json.");
  if (opts.engineId.startsWith("seedream")) throw new Error("Seedream lewat BytePlus. Plan-nya belum aktif.");
  const id = opts.id || randomUUID();
  const dir = path.join(dataRoot(), "media", "ugc-v3", "carousel", id);
  fs.mkdirSync(dir, { recursive: true });
  const head = path.join(dataRoot(), "media", "characters", `${opts.characterId}-headshot.png`);
  const productPath = mediaUrlToPath((JSON.parse(fs.readFileSync(path.join(dataRoot(), "db", "products.json"), "utf8")) as { products: { id: string; images?: string[] }[] }).products.find((row) => row.id === opts.brand.productId)?.images?.[0] || "");
  if (!head || !fs.existsSync(head)) throw new Error("Creator headshot is missing.");
  if (!productPath || !fs.existsSync(productPath)) throw new Error("Product photo is missing.");
  const outfit = outfitFile(dir, opts.characterId);
  if (!fs.existsSync(outfit)) throw new Error("Outfit crop is missing.");
  const outfitPhrase = plateSettings().outfit;
  const drafted = await llmLines(opts.starter, opts.brand);
  const lines = linesFor(opts.starter, opts.brand).map((line, index) => {
    const candidate = drafted?.[index]?.trim();
    const target = opts.starter.dna.slides[index]?.text?.words || 0;
    if (!candidate || blocked(candidate, opts.brand) || !inBand(candidate, target)) return line;
    return { ...line, text: candidate, source: "llm" as const };
  });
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
  const peopleMode: PeopleMode = opts.peopleMode || "face";
  let handPlate = "";
  for (const source of opts.starter.dna.slides) {
    if (opts.onlySlides && !opts.onlySlides.includes(source.index)) continue;
    const slide = presentSlide(source, peopleMode);
    const copy = lines.find((row) => row.index === source.index);
    const line = copy?.text || "";
    const drawProduct = slide.productVisible && slide.personVisible;
    const productPhrase = opts.brand.category === "skincare"
      ? "a white plastic squat tub with a blue lid, the same shape as the reference photo, not a squeeze tube, not a glass jar, not a pump bottle"
      : "a tall stainless steel tumbler with a straw lid, the same shape as the reference photo, not a plastic bottle and not a jar";
    const who = peopleMode === "hands"
      ? "Hands only, face out of frame, no face in mirror reflections. The sleeves are a plain white short-sleeve t-shirt."
      : peopleMode === "none"
        ? "No people, no hands."
        : slide.personVisible ? `The woman wears ${outfitPhrase}.` : "No person.";
    const prompt = [
      `Photo taken on a phone, ${slide.faceVisible ? "front" : "rear"} camera, slightly imperfect framing, ${slide.lighting}, lived-in Indonesian home.`,
      slide.scene,
      who,
      drawProduct ? `The product in frame is ${productPhrase}. The label is not readable.` : slide.productVisible ? "Empty surface. Do not draw a product, bottle, jar, box, tube, or tumbler." : "The product is not in frame.",
      "On camera: only the objects named above.",
      "No text, no letters, no captions, no watermark.",
    ].join(" ");
    const refs = {
      face: peopleMode === "face" && slide.personVisible ? head : undefined,
      body: peopleMode === "face" && slide.personVisible ? outfit : peopleMode === "hands" && handPlate ? handPlate : undefined,
      scene: drawProduct ? productPath : undefined,
    };
    const stillOpts = { aspect: aspect as "4:5" | "9:16", kind: slide.personVisible ? "on-model" as const : "scene" as const };
    const hasRef = Boolean(refs.face || refs.body || refs.scene);
    if (engine.usd > 0) allow(opts.engineId, "image");
    else assertSpendAllowed({ model: opts.engineId, units: 1 });
    let usd = engine.usd || 0;
    charge(`${opts.starter.id} slide ${slide.index}`, usd);
    let still = await generateStill(prompt, hasRef ? refs : undefined, opts.engineId, stillOpts);
    const raw = path.join(dir, `raw-${slide.index}.jpg`);
    fs.writeFileSync(raw, still.buffer);
    const grade = async () => {
      const face = peopleMode === "face" && slide.faceVisible ? faceScore(head, raw) : null;
      const faceSeen = peopleMode === "face" ? null : await visionYes(raw, "Is a human face visible, including in a mirror reflection? Answer YES or NO only.");
      const handsOk = peopleMode === "hands" && slide.personVisible ? await visionYes(raw, "Do the visible hands look normal, with about five fingers each and no extra hand? Answer YES or NO only.") : null;
      const dirty = await visionYes(raw, "Does this photo contain any letters, numbers, captions, or watermarks? Answer YES or NO only.");
      const outfitOk = peopleMode === "face" && slide.personVisible ? await visionYes(raw, "Is the person wearing a plain white short-sleeve t-shirt and light blue jeans? Answer YES or NO only.") : null;
      return { face, faceSeen, handsOk, dirty, outfitOk };
    };
    let measured = await grade();
    let retake = false;
    const fail = measured.dirty === true || (measured.face != null && measured.face < plateSettings().faceSimThreshold) || measured.outfitOk === false || measured.faceSeen === true || measured.handsOk === false;
    if (fail) {
      retake = true;
      if (engine.usd > 0) allow(opts.engineId, "image");
      charge(`${opts.starter.id} retake ${slide.index}`, engine.usd || 0);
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
    copySource: lines.some((row) => row.source === "llm") ? "llm" : "pattern",
    slides,
    spent: carouselSpent(),
  };
  fs.writeFileSync(path.join(dir, "lineage.json"), JSON.stringify(lineage, null, 2));
  const textByIndex = new Map(lines.map((row) => [row.index, row.text]));
  for (const row of inherited) {
    if (!rendered.has(row.slide) && typeof row.text === "string") textByIndex.set(Number(row.slide), row.text);
  }
  const ordered = [...textByIndex.entries()].sort((a, b) => a[0] - b[0]).map((entry) => entry[1]);
  const tag = opts.brand.category === "skincare" ? "#skincare" : "#tumbler";
  const post = [
    ordered.join("\n"),
    "",
    "Iklan. Gambar dibuat dengan AI.",
    `#ad #ai #rutinitas #ugc #jakarta ${tag}`,
  ].join("\n");
  fs.writeFileSync(path.join(dir, "post.txt"), post, "utf8");
  spawnSync("powershell", ["-NoProfile", "-Command", `Compress-Archive -Path '${slidesDir}\\*' -DestinationPath '${zip}' -Force`], { windowsHide: true });
  const registry = path.join(dataRoot(), "db", "ugc-v3-carousels.json");
  const prior = fs.existsSync(registry) ? JSON.parse(fs.readFileSync(registry, "utf8")) as { id?: string }[] : [];
  const next = [{ id, dir, zip, starterId: opts.starter.id, brandId: opts.brand.id, engineId: opts.engineId, reason: opts.reason, slides }, ...prior.filter((row) => row.id !== id)].slice(0, 20);
  fs.writeFileSync(registry, JSON.stringify(next, null, 2));
  return { id, dir, zip, rows: slides, spent: carouselSpent() };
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
  activeLedger = "patch";
  const engine = carouselSettings().engines.find((row) => row.id === engineId);
  if (!engine) throw new Error("Model tidak ada di ugc-v3.models.json.");
  const characterId = "120ad4e4-cbcd-42b6-84ad-7de087b2b0d1";
  const brand = ensureBrands()[0];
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
  charge(`patch plate ${engineId}`, engine.usd || 0);
  const still = await generateStill(prompt, { face: head, body: outfit, scene: productPath }, engineId, { aspect: "9:16", kind: "on-model" });
  const raw = path.join(dir, `${engineId}.jpg`);
  fs.writeFileSync(raw, still.buffer);
  const faceSim = faceScore(head, raw);
  const outfitOk = await visionYes(raw, "Is the person wearing a plain white short-sleeve t-shirt and light blue jeans? Answer YES or NO only.");
  const labelOk = await visionYes(raw, "Is the product a white squat tub with a blue lid, and is the label free of readable words? Answer YES or NO only.");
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
  const raw = path.join(dir, `raw-${slideIndex}.jpg`);
  if (!fs.existsSync(raw)) throw new Error("Gambar mentah slide ini tidak ada.");
  const lineagePath = path.join(dir, "lineage.json");
  const lineage = JSON.parse(fs.readFileSync(lineagePath, "utf8")) as {
    brandId?: string;
    aspect?: "9:16" | "4:5";
    starterId?: string;
    slides?: Record<string, unknown>[];
  };
  const brand = ensureBrands().find((row) => row.id === lineage.brandId);
  const warning = claimWarning(box.text, brand?.banned || []);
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
