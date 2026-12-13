import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { dataRoot } from "../paths";
import { spendStatus } from "../spend-cap";
import { carouselSpent, ensureBrands, listStarters, renderCarousel } from "./carousel/run";
import { plateSettings } from "./catalog";
import { checkClip, cutLocal, runRecreate } from "./recreate-run";
import { localAsset, studioData } from "./studio-data";
import {
  affiliatePost, HOOKS, isActive, marketById, priceEach, SCENES,
  type Batch, type Recipe, type RequestPack, type Result, type StudioData, type Variant,
} from "./studio";

const ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const STALE_MS = 10 * 60_000;
function folder() {
  const dir = path.join(dataRoot(), "db", "ugc-batches");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function file(id: string) {
  if (!ID.test(id)) throw new Error("ID batch tidak valid.");
  return path.join(folder(), id + ".json");
}

function save(batch: Batch) {
  const dest = file(batch.id);
  const tmp = dest + "." + randomUUID() + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(batch, null, 2));
  fs.renameSync(tmp, dest);
}

export function getBatch(id: string): Batch | null {
  const dest = file(id);
  if (!fs.existsSync(dest)) return null;
  const batch = JSON.parse(fs.readFileSync(dest, "utf8")) as Batch;
  if (isActive(batch) && Date.now() - fs.statSync(dest).mtimeMs > STALE_MS) {
    for (const result of batch.results) {
      if (result.status === "queued" || result.status === "running") {
        result.status = "error";
        result.error = "Proses terputus. Cek Usage dan job provider sebelum mengulang.";
      }
    }
  }
  return batch;
}

export function listBatches(offset = 0) {
  const dir = folder();
  return fs.readdirSync(dir).filter((filename) => filename.endsWith(".json") && ID.test(filename.slice(0, -5)))
    .map((name) => ({ id: name.slice(0, -5), time: fs.statSync(path.join(dir, name)).mtimeMs }))
    .sort((a, b) => b.time - a.time).slice(offset, offset + 30)
    .flatMap(({ id }) => getBatch(id) || []);
}

export function cleanLines(value: unknown, count: number, max: number) {
  if (!Array.isArray(value) || value.length !== count) throw new Error("Lengkapi semua baris naskah.");
  return value.map((item: unknown) => {
    if (typeof item !== "string" || !item.trim() || item.length > max) throw new Error(`Setiap baris harus berisi 1–${max} karakter.`);
    const text = item.trim().replace(/\s+/g, " ");
    if (/https?:\/\/|(?:[$฿₱]|\b(?:USD|AUD|SGD|RM|Rp|THB|IDR|MYR|PHP))\s*\d|\d+\s*%/i.test(text)) {
      throw new Error("Hapus link, harga atau persentase dari naskah. Link toko diambil dari katalog.");
    }
    return text;
  });
}

export function validatePack(raw: RequestPack, data: Omit<StudioData, "batches">) {
  const product = data.products.find((item) => item.id === raw.productId);
  if (!product) throw new Error("Pilih produk dari katalog.");
  const { mode, people, scene, hook } = raw;
  if (!["local", "concept", "recreate", "carousel"].includes(mode) || !["face", "none", "hands"].includes(people) ||
      !SCENES.some((item) => item.id === scene) || !HOOKS.some((item) => item.id === hook)) throw new Error("Pilihan produksi tidak valid.");
  const keepActor = raw.keepActor === true;
  if (keepActor && (mode !== "recreate" || people !== "face")) throw new Error("Pemeran asli hanya untuk Recreate.");
  const useClip = mode === "local" || mode === "recreate";
  const sample = useClip ? data.samples.find((item) => item.id === raw.clipId) : undefined;
  if (useClip && !sample) throw new Error("Pilih video referensi.");
  if (mode === "local" && sample?.productId && sample.productId !== product.id) throw new Error("Referensi ini milik SKU lain.");
  if (useClip && (!Number.isInteger(raw.start) || raw.start < 0 || raw.start > 3600 || !Number.isInteger(raw.seconds) ||
      raw.seconds < 3 || raw.seconds > (mode === "local" ? 30 : 12))) throw new Error("Rentang video tidak valid.");
  if (mode !== "local" && !product.image) throw new Error("Simpan foto produk di katalog dulu.");
  const preset = data.presets.find((item) => item.id === raw.starterId);
  if (mode === "carousel" && !preset) throw new Error("Pilih template carousel.");
  if (mode === "recreate" && sample?.skillId === "unbox") throw new Error("Unboxing belum mendukung penggantian kemasan.");
  const engine = mode === "local" ? { id: "ffmpeg", usd: 0, available: true, reason: "" }
    : (mode === "carousel" ? data.engines : data.videoEngines).find((item) => item.id === raw.engine);
  if (!engine?.available) throw new Error(engine?.reason ? "Cek Settings · " + engine.reason : "Pilih model yang tersedia.");
  const original = mode === "local" || engine.id === "photos";
  if (!original && mode !== "carousel" && people === "none") throw new Error("Pilih kreator atau tangan.");
  if (!original && mode !== "recreate" && scene === "match") throw new Error("Pilih latar baru.");
  if (!Array.isArray(raw.variants) || !raw.variants.length || raw.variants.length > 7) throw new Error("Pilih 1–7 negara.");
  const markets = new Set<string>();
  const count = mode === "carousel" ? preset!.roles.length : 3;
  const variants: Variant[] = raw.variants.map((row) => {
    const target = marketById(row.market);
    if (markets.has(target.id)) throw new Error("Negara duplikat.");
    markets.add(target.id);
    if (!target.locales.some((item) => item === row.locale)) throw new Error("Bahasa tidak sesuai negara.");
    const characterId = keepActor || original || people !== "face" ? "" : row.characterId;
    if (!keepActor && !original && people === "face" && !data.characters.some((person) =>
      person.id === characterId && person.thumb && person.markets.includes(target.id))) {
      throw new Error(`${target.label} · Pilih kreator dengan foto dan izin negara ini.`);
    }
    const lines = cleanLines(row.lines, count, mode === "carousel" || mode === "local" ? 90 : 140);
    if (!original && mode !== "carousel" && (lines.join(" ").length > 260 || lines.join(" ").split(/\s+/).length > 42)) {
      throw new Error(`${target.label} · Ringkas naskah menjadi maksimal 42 kata dan 260 karakter.`);
    }
    return { market: target.id, locale: row.locale, characterId, lines };
  });
  const recipe: Recipe = {
    mode, keepActor, productId: product.id, people: original ? "none" : people, engine: engine.id, scene, hook,
    clipId: sample?.id || "", seconds: useClip ? raw.seconds : 0, start: useClip ? raw.start : 0,
    starterId: mode === "carousel" ? preset!.id : "", captions: mode === "local" || raw.captions !== false,
  };
  const quote = Number((priceEach(recipe, engine.usd, count) * variants.length).toFixed(4));
  if (quote && data.budget !== null && quote > data.budget + 0.00001) throw new Error("Batas biaya tidak cukup. Kurangi jumlah negara atau cek Usage.");
  if (mode === "carousel" && quote > data.carouselBudget + 0.00001) throw new Error("Batas biaya carousel tidak cukup.");
  return { product, recipe, variants, sample, quote };
}

type Plan = ReturnType<typeof validatePack>;
export async function queueBatch(id: string, input: RequestPack, approvedUsd: number) {
  const requestHash = createHash("sha256").update(JSON.stringify({ input, approvedUsd })).digest("hex");
  const prior = () => {
    const batch = getBatch(id);
    if (batch && batch.requestHash !== requestHash) throw new Error("ID ini sudah dipakai untuk naskah lain.");
    return batch;
  };
  const previous = prior();
  if (previous) return { batch: previous };
  const data = studioData();
  const plan = validatePack(input, data);
  if (!Number.isFinite(approvedUsd) || Math.abs(plan.quote - approvedUsd) > 0.0001) throw new Error("Estimasi berubah. Muat ulang dan periksa biaya.");
  const { recipe, variants, product, quote, sample } = plan;
  const clip = sample ? localAsset(sample.videoUrl) : "";
  if (sample) {
    if (!clip) throw new Error("File video tidak ditemukan.");
    await checkClip(clip, recipe);
  }
  const batch: Batch = {
    id, requestHash, createdAt: new Date().toISOString(), name: product.name, recipe, quote,
    results: variants.map((variant) => ({ ...variant, id: randomUUID(), status: "queued", step: "Antre", spent: 0 })),
  };
  // One worker per workstation. Claim before scheduling any paid work.
  const lock = path.join(folder(), "active");
  const existing = prior();
  if (existing) return { batch: existing };
  if (fs.existsSync(lock) && Date.now() - fs.statSync(lock).mtimeMs > STALE_MS) fs.unlinkSync(lock);
  try { fs.writeFileSync(lock, id, { flag: "wx" }); }
  catch { throw new Error("Masih ada batch berjalan. Buka bagian Hasil."); }
  const release = () => {
    if (fs.existsSync(lock) && fs.readFileSync(lock, "utf8") === id) fs.unlinkSync(lock);
  };
  try { save(batch); } catch (error) { release(); throw error; }
  const run = async () => {
    const ownsLock = () => fs.existsSync(lock) && fs.readFileSync(lock, "utf8") === id;
    const timer = setInterval(() => {
      try {
        if (!ownsLock()) return;
        const now = new Date();
        fs.utimesSync(lock, now, now);
        fs.utimesSync(file(id), now, now);
      } catch { /* Lost volumes are handled when the worker next saves. */ }
    }, 30_000);
    try {
      for (const row of batch.results) {
        if (!ownsLock()) return;
        if (fs.existsSync(file(id) + ".stop")) {
          row.status = "cancelled"; row.step = "Dibatalkan"; save(batch); continue;
        }
        row.status = "running";
        save(batch);
        try {
          const latest = studioData();
          const fresh = validatePack({ ...recipe, variants: [row] }, latest);
          const head = latest.characters.find((item) => item.id === row.characterId)?.thumb || "";
          const cast = data.characters.find((item) => item.id === row.characterId);
          if (fresh.product.image !== product.image || fresh.sample?.videoUrl !== sample?.videoUrl ||
              fresh.product.listings[row.market].url !== product.listings[row.market].url ||
              JSON.stringify(fresh.product.photos) !== JSON.stringify(product.photos) || head !== (cast?.thumb || "") ||
              fresh.quote > quote / variants.length + 0.0001) throw new Error("Aset atau biaya berubah. Tinjau ulang.");
          await produce(batch, row, fresh, clip, localAsset(head));
        } catch (err) {
          row.status = "error";
          row.error = (err instanceof Error ? err.message : "Render gagal.").slice(0, 400);
        }
        save(batch);
      }
    } finally {
      clearInterval(timer);
      release();
    }
  };
  return { batch, run };
}

export async function editBatchSlide(id: string, slide: number, text: string, render: () => Promise<{ warning: string; usd: number }>) {
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id)) throw new Error("ID tidak valid.");
  const link = path.join(dataRoot(), "media", "ugc-v3", "carousel", id, "batch.json");
  if (!fs.existsSync(link)) return render();
  const meta = JSON.parse(fs.readFileSync(link, "utf8"));
  const batch = getBatch(meta.batchId);
  const row = batch?.results.find((entry) => entry.id === id);
  if (!batch || !row || isActive(batch) || !row.lines[slide - 1]) throw new Error("Slide belum siap diedit.");
  const result = await render();
  row.lines[slide - 1] = text;
  fs.writeFileSync(link, JSON.stringify({ ...meta, lines: row.lines }, null, 2));
  save(batch);
  return result;
}

export function stopBatch(id: string) {
  const batch = getBatch(id);
  if (batch && isActive(batch)) fs.writeFileSync(file(id) + ".stop", "");
}

async function produce(batch: Batch, row: Result, plan: Plan, clip: string, head: string) {
  const { recipe, product } = plan;
  const dir = path.join(dataRoot(), "media", "ugc-v3", recipe.mode === "carousel" ? "carousel" : "jobs", row.id);
  const base = `/api/media/ugc-v3/${recipe.mode === "carousel" ? "carousel" : "jobs"}/${row.id}/`;
  fs.mkdirSync(dir, { recursive: true });
  const progress = (step: string, charge = 0) => {
    if (charge && (spendStatus(charge).blocked || row.spent + charge > plan.quote + 0.0001)) throw new Error("Batas biaya tercapai.");
    row.step = step;
    row.spent = Number((row.spent + charge).toFixed(4));
    save(batch);
  };
  const listing = product.listings[row.market];
  const lineage = {
    batchId: batch.id, jobId: row.id, skuId: product.skuId, productImage: product.image, ...recipe,
    market: row.market, locale: row.locale, characterId: row.characterId, lines: row.lines,
    listingId: listing.listingId, destinationId: listing.destinationId, createdAt: batch.createdAt,
  };
  let review = false;
  if (recipe.mode === "carousel") {
    const starter = listStarters().find((item) => item.id === recipe.starterId);
    const brand = ensureBrands().find((item) => item.productId === recipe.productId);
    if (!starter || !brand) throw new Error("Template atau produk tidak ditemukan.");
    const before = carouselSpent();
    try {
      const result = await renderCarousel({
        id: row.id, starter, brand: { ...brand, spelling: product.names[row.locale] || product.name },
        engineId: recipe.engine, characterId: row.characterId, peopleMode: recipe.people,
        reason: batch.name, recipe, variant: row, progress, photos: product.photos.map(localAsset).filter(Boolean),
        postFooter: listing.state === "ready" ? listing.url : "",
      });
      review = result.rows.some((slide) => (recipe.engine !== "photos" && slide.ocrEmpty == null) ||
        (recipe.people === "face" && starter.dna.slides.find((item) => item.index === slide.slide)?.faceVisible && slide.faceSim == null) ||
        slide.faceSeen === true || slide.handsOk === false || slide.ocrEmpty === false ||
        slide.outfitOk === false || (typeof slide.faceSim === "number" && slide.faceSim < plateSettings().faceSimThreshold));
      fs.writeFileSync(path.join(dir, "batch.json"), JSON.stringify(lineage, null, 2));
      row.file = base + "carousel.zip";
    } finally {
      row.spent = Number((carouselSpent() - before).toFixed(4));
    }
  } else {
    let extra = {};
    if (recipe.mode === "local") {
      progress("Potong dan pasang teks");
      await cutLocal(dir, clip, recipe, row.lines);
    } else {
      const { prompt, pass, ...meta } = await runRecreate({
        recipe, row, dir, clip, photo: localAsset(product.image), head,
        name: product.names[row.locale] || product.name, progress,
      });
      review = !pass;
      extra = { ...meta, promptHash: createHash("sha256").update(prompt).digest("hex"), providerJobId: row.providerJobId, qc: row.qc };
      row.clean = base + "final_nocap.mp4";
    }
    fs.writeFileSync(path.join(dir, "post.txt"), affiliatePost(product, row, recipe.mode !== "local"));
    fs.writeFileSync(path.join(dir, "lineage.json"), JSON.stringify({ ...lineage, ...extra, spent: row.spent }, null, 2));
    row.file = recipe.captions ? base + "final.mp4" : row.clean;
    row.subtitles = base + "captions.srt";
  }
  row.post = base + "post.txt";
  row.status = review ? "review" : "done";
  row.step = review ? "Cek hasil" : "Selesai";
}
