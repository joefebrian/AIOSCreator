/** Offline integration test. Requires FFmpeg with libass, FFprobe and sharp. No remote requests. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { TARGET_MARKETS } from "../markets";
import { ensureDataDirs, mediaUrlToPath } from "../paths";
import { readSharedCatalog } from "../shared-catalog";
import { getBatch, queueBatch, stopBatch, validatePack } from "./batches";
import { listingFor, studioData } from "./studio-data";
import { affiliatePost, COPY, draftLines, INITIAL, type RequestPack } from "./studio";
import { POST as editOverlay } from "../../app/api/ugc/carousel/overlay/route";
import { GET as download } from "../../app/api/ugc/recreate/download/route";
import { POST as adapt } from "../../app/api/ugc/recreate/adapt/route";
import { POST as submit } from "../../app/api/ugc/recreate/route";

const temp = fs.mkdtempSync(path.join(os.tmpdir(), "aios-studio-"));
const originalEnv = { ...process.env };
const originalFetch = globalThis.fetch;
const ffmpeg = process.env.FFMPEG_PATH || "ffmpeg";
const ffprobe = process.env.FFPROBE_PATH || ffmpeg.replace(/ffmpeg(\.exe)?$/i, "ffprobe$1");
const db = (key: string, value: unknown) => fs.writeFileSync(path.join(temp, "db", key + ".json"), JSON.stringify(value));
const read = (url: string) => fs.readFileSync(mediaUrlToPath(url), "utf8");
const json = (body: unknown) => new Request("http://localhost/api/ugc/recreate", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});

async function test() {
  process.env.CREATOROS_DATA_DIR = temp;
  process.env.DASHSCOPE_WAN_API_KEY = "test-stub";
  process.env.OPENAI_API_KEY = "test-stub";
  let requests = 0;
  globalThis.fetch = async () => { requests++; throw Error("Unexpected outbound request"); };
  ensureDataDirs();
  const video = path.join(temp, "media", "ugc-templates", "clip.mp4");
  fs.mkdirSync(path.dirname(video), { recursive: true });
  execFileSync(ffmpeg, ["-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=size=240x426:rate=24",
    "-f", "lavfi", "-i", "sine=frequency=450", "-t", "5", "-c:v", "libx264", "-c:a", "aac", video]);
  const photo = "/api/media/products/tote.png";
  await sharp({ create: { width: 700, height: 950, channels: 3, background: "#d7efff" } }).png().toFile(mediaUrlToPath(photo));
  const source = "https://shopee.ph/product/12345/654321";
  const stamps = { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  db("products", { products: [{
    ...stamps, id: "sku-a", title: "Canvas Tote", sourceUrl: source, provider: "shopee", providerProductId: "12345.654321",
    affiliateUrl: "", market: "ph", features: [], images: [photo], imageRoles: ["identity"], score: 0, scoreParts: [],
  }] });
  db("characters", { characters: [{ ...stamps, id: "actor", name: "Rani", source: "prompt", identityUrl: photo, markets: ["ID"], slots: [] }] });
  db("ugc-template-clips", { clips: [{ ...stamps, id: "clip", templateId: "F10", label: "Opening", seconds: 5 }] });
  const data = studioData();
  const product = data.products[0];
  const preset = data.presets[0];
  assert.equal(product.name, "Canvas Tote");
  assert.deepEqual(TARGET_MARKETS.map((m) => m.id), ["ID", "MY", "SG", "TH", "PH", "US", "AU"]);
  const variants = TARGET_MARKETS.map(({ id, locales }) => ({
    market: id, locale: locales[0], lines: draftLines(INITIAL, product, locales[0]), characterId: "",
  }));
  const local: RequestPack = { ...INITIAL, mode: "local", productId: product.id, clipId: "clip", seconds: 3, variants };
  assert.equal(validatePack(local, data).quote, 0);
  assert.throws(() => validatePack({ ...local, variants: [variants[0], variants[0]] }, data), /duplikat/);
  assert.throws(() => validatePack({ ...local, variants: [{ ...variants[0], locale: "en-AU" }] }, data), /Bahasa/);
  assert.throws(() => validatePack({ ...local, variants: [{ ...variants[0], lines: ["Buy", "USD 89", "here"] }] }, data), /harga/);
  assert.throws(() => validatePack(local, { ...data, samples: [{ ...data.samples[0], productId: "other" }] }), /SKU/);
  assert.throws(() => getBatch("../../bad"), /ID/);
  assert.equal((await submit(json({ pack: local, id: randomUUID() }))).status, 400);
  await assert.rejects(() => queueBatch(randomUUID(), { ...local, start: 3 }, 0), /akhir video/);
  await assert.rejects(() => queueBatch(randomUUID(), local, 1), /Estimasi/);

  const catalog = readSharedCatalog();
  const shop = catalog.listings.find((item) => item.skuId === product.skuId)!;
  shop.variantReview = "REVIEWED";
  shop.marketProvisional = false;
  const trackedUrl = "https://s.shopee.ph/short";
  catalog.destinations = [{ listingId: shop.id, id: "dest", market: "PH", version: 1, trackedUrl, reviewState: "REVIEWED" } as typeof catalog.destinations[number]];
  product.listings.PH = listingFor(catalog, product.skuId, "PH");
  assert.equal(product.listings.PH.state, "ready");
  for (const row of variants) {
    const post = affiliatePost(product, row, false);
    assert(post.startsWith(COPY[row.locale].disclosure));
    assert.equal(post.includes(trackedUrl), row.market === "PH");
  }
  catalog.destinations.unshift({ ...catalog.destinations[0], version: 2, reviewState: "EXPIRED" });
  assert.equal(listingFor(catalog, product.skuId, "PH").url, undefined);
  catalog.destinations[0].reviewState = "REVIEWED";
  catalog.destinations[0].trackedUrl = "https://shopee.sg/product/1/2";
  assert.equal(listingFor(catalog, product.skuId, "PH").url, undefined);

  const stopped = await queueBatch(randomUUID(), local, 0);
  await assert.rejects(() => queueBatch(randomUUID(), local, 0), /berjalan/);
  const downloadBatch = (id: string) => download(new Request("http://localhost/api/ugc/recreate/download?id=" + id));
  assert.equal((await downloadBatch(stopped.batch.id)).status, 409);
  stopBatch(stopped.batch.id);
  await stopped.run!();
  assert(getBatch(stopped.batch.id)!.results.every((item) => item.status === "cancelled"));
  const work = await queueBatch(randomUUID(), { ...local, variants: [variants[3]] }, 0);
  await work.run!();
  const done = getBatch(work.batch.id)!.results[0];
  assert.equal(done.status, "done", done.error);
  assert.equal(done.spent, 0);
  assert(read(done.subtitles!).includes(variants[3].lines[0]));
  const probe = (file: string) => JSON.parse(execFileSync(ffprobe, ["-v", "error", "-show_streams", "-of", "json", file], { encoding: "utf8" })).streams;
  const streams = probe(mediaUrlToPath(done.file!));
  assert.deepEqual([streams.length, streams[0].width, streams[0].height], [1, 1080, 1920]);
  await assert.rejects(() => queueBatch(work.batch.id, local, 0), /sudah dipakai/);
  assert.equal((await queueBatch(work.batch.id, { ...local, variants: [variants[3]] }, 0)).run, undefined);


  const slides: RequestPack = { ...local, mode: "carousel", starterId: preset.id, engine: "photos" };
  for (const template of data.presets) {
    const pack = { ...slides, starterId: template.id };
    pack.variants = variants.map((row) => ({ ...row, lines: draftLines(pack, product, row.locale, template) }));
    assert.equal(validatePack(pack, data).quote, 0);
  }
  slides.variants = [{ ...variants[3], lines: draftLines(slides, product, "th-TH", preset) }];
  const album = await queueBatch(randomUUID(), slides, 0);
  await album.run!();
  const result = getBatch(album.batch.id)!.results[0];
  assert.equal(result.status, "done", result.error);
  const zip = () => fs.readFileSync(mediaUrlToPath(result.file!));
  assert.equal(zip().readUInt32LE(0), 0x04034b50);
  assert(zip().includes(Buffer.from("post.txt")));
  const edited = "ลองดูใกล้ ๆ สิ";
  assert.equal((await editOverlay(json({ id: result.id, slide: 1, text: "https://example.invalid" }))).status, 400);
  assert.equal((await editOverlay(json({ id: result.id, slide: 1, text: edited }))).status, 200);
  assert.equal(getBatch(album.batch.id)!.results[0].lines[0], edited);
  assert(read(result.post!).includes(edited));
  assert(zip().includes(Buffer.from(edited)));
  const bundle = Buffer.from(await (await downloadBatch(album.batch.id)).arrayBuffer());
  assert(bundle.includes(Buffer.from("TH/01.png")));
  assert(bundle.includes(Buffer.from("manifest.json")));
  assert(bundle.includes(Buffer.from(edited)));
  assert.equal(requests, 0);
  console.log("PASS local files, seven markets, catalog gates, queue and slide edits");

  const cloud: RequestPack = { ...local, mode: "recreate", engine: "wan-std", variants: [variants[4]] };
  const preserve = { ...cloud, people: "face" as const, keepActor: true };
  assert.equal(validatePack(preserve, data).recipe.keepActor, true);
  assert.equal((await submit(json({ id: randomUUID(), pack: preserve, approvedUsd: 2.08, confirmed: true }))).status, 400);
  const { quote } = validatePack(cloud, data);
  assert.equal(quote, 2.08);
  assert.throws(() => validatePack(cloud, { ...data, budget: 0.01 }), /biaya/);
  assert.throws(() => validatePack({ ...cloud, people: "face", variants: [{ ...variants[4], characterId: "actor" }] }, data), /izin/);
  const adaptation = { source: variants[0], targets: variants.slice(1), provider: "local", confirmed: true };
  globalThis.fetch = async (input, options) => {
    assert(String(input).startsWith("http://127.0.0.1:1234/v1/"));
    if (String(input).endsWith("/models")) return Response.json({ data: [{ id: "test-model" }] });
    assert(!String(options?.body).includes("https:"));
    const content = JSON.stringify(Object.fromEntries(variants.slice(1).map((item) => [item.locale, item.lines])));
    return Response.json({ choices: [{ message: { content } }] });
  };
  assert.equal((await adapt(json({ ...adaptation, confirmed: false }))).status, 400);
  const response = await adapt(json(adaptation));
  assert.equal(response.status, 200);
  const adapted = await response.json();
  assert.equal(adapted.variants.length, 6);
  assert.deepEqual(adapted.variants[0].lines, variants[1].lines);
  const wav = path.join(temp, "speech.wav");
  execFileSync(ffmpeg, ["-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=250", "-t", "4", wav]);
  let submissions = 0;
  const script = cloud.variants[0].lines.join(" ");
  globalThis.fetch = async (input, options) => {
    const url = String(input);
    if (url.endsWith("/SpeechSynthesizer")) {
      const body = JSON.parse(String(options?.body));
      assert.equal(body.input.text, script);
      assert.deepEqual(body.input.language_hints, ["fil"]);
      return Response.json({ output: { audio: { url: "https://stub.invalid/speech.wav" } } });
    }
    if (url.endsWith("/speech.wav")) return new Response(new Uint8Array(fs.readFileSync(wav)));
    if (url.endsWith("/upload")) return Response.json({ success: true, files: [{ url: "https://stub.invalid/clip.mp4" }] });
    if (options?.method === "HEAD") return new Response(null, { headers: { "content-length": "90000", "content-type": "video/mp4" } });
    if (url.endsWith("/video-synthesis")) {
      submissions++;
      const body = JSON.parse(String(options?.body));
      assert.deepEqual(body.input.media.map((item: { type: string }) => item.type), ["reference_image", "reference_video", "reference_audio"]);
      assert.match(body.input.prompt, /Philippines/);
      assert.match(body.input.prompt, /Canvas Tote/);
      return Response.json({ output: { task_id: "test-take" } });
    }
    if (url.endsWith("/tasks/test-take")) return Response.json({ output: { task_status: "SUCCEEDED", video_url: "https://stub.invalid/take.mp4" } });
    if (url.endsWith("/take.mp4")) return new Response(new Uint8Array(fs.readFileSync(video)));
    if (url.endsWith("/transcriptions")) {
      assert.equal((options?.body as FormData).get("language"), "tl");
      return Response.json({ words: script.split(" ").map((word, i) => ({ word, start: i / 10, end: (i + 1) / 10 })) });
    }
    throw new Error("Unknown stub URL " + url);
  };
  const remote = await queueBatch(randomUUID(), cloud, quote);
  await remote.run!();
  const take = getBatch(remote.batch.id)!.results[0];
  assert.equal(take.status, "done", take.error);
  assert.equal(take.providerJobId, "test-take");
  assert.equal(submissions, 1);
  assert(take.spent > 0 && take.spent <= quote);
  assert.equal(take.qc?.wer, 0);
  const dir = path.dirname(mediaUrlToPath(take.file!));
  assert.equal(probe(path.join(dir, "reference.mp4")).length, 1);
  assert.equal(probe(mediaUrlToPath(take.file!)).length, 2);
  assert(read(take.post!).includes(COPY["fil-PH"].ai));
  console.log("PASS mocked TTS, silent reference, Wan, ASR, captions, cost and mux");
}

test().catch((err) => {
  console.error(err);
  process.exitCode = 1;
}).finally(() => {
  globalThis.fetch = originalFetch;
  process.env = originalEnv;
  fs.rmSync(temp, { recursive: true, force: true });
});
