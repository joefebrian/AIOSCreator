/** Offline integration checks for the catalog → drama → motion handoff. */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { GET, POST } from "../app/api/drama/route";
import { POST as motion } from "../app/api/jobs/motion/route";
import { type Drama, getDrama, listDramas, patchAsset } from "./drama";
import { EMPTY_STORY, episodeInputs, isStory, storyDirection } from "./drama-story";
import { ensureDataDirs, mediaUrlToPath } from "./paths";
import { catalogPhotos } from "./product-photos";
import { attachProductImage } from "./products";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "aios-drama-check-"));
const env = { ...process.env };
const original = globalThis.fetch;
const put = (name: string, body: unknown) => fs.writeFileSync(path.join(root, "db", name + ".json"), JSON.stringify(body));
const request = (body: unknown) => new Request("http://localhost/api/drama", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});
const send = (body: object) => POST(request(body));

async function test() {
  Object.assign(process.env, { CREATOROS_DATA_DIR: root, LLM_BASE_URL: "http://127.0.0.1:1234/v1", LLM_API_KEY: "test", LLM_MODEL: "local-test" });
  ensureDataDirs();
  const [hero, alt, extra, face] = ["a", "b", "c", "face"].map((n) => "/api/media/products/" + n + ".png");
  for (const url of [hero, alt, extra, face]) fs.writeFileSync(mediaUrlToPath(url), "local file");
  const stamps = { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  const product = { ...stamps, id: "p", title: "Canvas Tote", provider: "shopee", providerProductId: "12.34",
    market: "id", sourceUrl: "", affiliateUrl: "", features: [], images: [alt, hero], imageRoles: ["detail", "identity"],
    score: 0, scoreParts: [] };
  const actor = { ...stamps, id: "lead", name: "Rani", markets: ["ID"], source: "prompt", identityUrl: face, slots: [] };
  put("products", { products: [product] });
  put("characters", { characters: [actor] });
  let calls = 0, prompt = "", incomplete = true;
  globalThis.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    assert.equal(url, "http://127.0.0.1:1234/v1/chat/completions");
    calls++;
    const raw = input instanceof Request ? await input.text() : String(init?.body);
    prompt = JSON.parse(raw).messages[0].content;
    const beats = ["Paket", "Siapa", "Struk", "Jawaban", "Pintu"].map((title, i) => ({
      title, summary: title, dialogue: i ? "" : "Rani: Untuk siapa?", imagePrompt: "A parcel on a desk.", videoPrompt: "Pan left.",
    }));
    const episode = { title: "Paket", hook: "Buat siapa?", blocking: "Rani stands left.", sound: "Bell.", refs: "C01 S01",
      timeline: beats.map((b, i) => i * 3 + "–" + (i + 1) * 3 + "s: " + b.title).join("\n"),
      screenplay: "△ Rani membuka pintu.", tail: "Rani holds the parcel.", beats };
    const output = { title: "Paket kedua", logline: "Dua paket.", hook: "Untuk siapa?",
      acts: { setup: "Paket", rise: "Struk", turn: "Rahasia", close: "Hadiah" },
      assets: [{ code: "C01", kind: "character", name: "Rani" }, { code: "P01", kind: "prop", name: "Fake" }],
      episodes: [episode, { ...episode, beats: incomplete ? beats.slice(0, 4) : beats }] };
    return Response.json({ choices: [{ message: { role: "assistant", content: JSON.stringify(output) } }] });
  };
  assert.deepEqual(catalogPhotos({ images: [hero, hero, "https://remote.invalid/1", "/api/media/../x", alt] }), [hero, alt]);
  assert.equal(attachProductImage("p", extra)?.defaultImageUrl, hero);
  const data = await (await GET()).json();
  assert.deepEqual(data.products[0].photos, [hero, alt, extra]);
  const story = { ...EMPTY_STORY, productId: "p", role: "gift", product: { name: "Injected", facts: ["Injected"], image: alt } };
  const brief = { story, characterId: "lead", script: "Dua paket yang sama untuk dua orang berbeda.", episodeCount: 2, action: "create" };
  assert.equal(isStory({ ...story, locale: "en-US" }), false);
  assert.equal(isStory({ ...story, role: "constructor" }), false);
  assert.match(storyDirection({ ...EMPTY_STORY, ending: "cliffhanger" }, 2), /unanswered reveal/);
  for (const patch of [{ market: "US", locale: "en-US" }, { productId: "missing" }, { role: "ad" }]) {
    assert.equal((await send({ ...brief, story: { ...story, ...patch } })).status, 400);
  }
  assert.equal(calls, 0);
  assert.equal((await send(brief)).ok, false);
  assert.equal(calls, 1);
  assert.equal(listDramas().length, 0);
  incomplete = false;
  const result = await send(brief);
  const d = await result.json() as Drama;
  assert.equal(result.status, 200, JSON.stringify(d));
  assert.equal(d.episodes.length, 2);
  assert.equal(d.shots.length, 10);
  assert.equal(d.stage, "script");
  assert.match(prompt, /A gift that reveals/);
  assert.match(prompt, /No presenter/);
  assert.doesNotMatch(prompt, /Injected/);
  assert.equal(d.story?.product?.image, hero);
  assert.deepEqual(d.assets.filter((a) => a.code === "P01").map((a) => a.imageUrl), [hero]);
  assert.match(d.episodes[0].timeline, /12-15s/);
  assert.ok(episodeInputs(d, d.episodes[0]).missing);
  assert.ok(episodeInputs(d, d.episodes[1]).missing);
  const c = d.assets.find((a) => a.code === "C01")!;
  patchAsset(d.id, c.id, { imageUrl: face });
  const edited = "Rani: Jadi ini milikmu?";
  const res = await send({ action: "save-board", id: d.id, episode: { ...d.episodes[0], videoUrl: alt },
    shots: d.shots.map((s) => ({ ...s, dialogue: edited, stillUrl: alt })) });
  assert.ok(res.ok);
  const saved = getDrama(d.id)!;
  assert.equal(saved.episodes[0].videoUrl, undefined);
  assert.equal(saved.shots[0].stillUrl, undefined);
  assert.notEqual(saved.shots[5].dialogue, edited);
  const inputs = episodeInputs(saved, saved.episodes[0]);
  assert.equal(inputs.missing, "");
  assert.deepEqual(inputs.refs.map((r) => r.url), [face, hero]);
  assert.ok(inputs.prompt.includes("0–3s " + edited));
  assert.match(inputs.prompt, /Bahasa Indonesia/);
  assert.deepEqual(episodeInputs({ ...saved, videoModel: "wan-3-0" }, saved.episodes[0]).refs, inputs.refs);
  assert.ok(episodeInputs({ ...saved, videoModel: "kling-3-0-std" }, saved.episodes[0]).missing);
  await send({ action: "link", id: d.id, shotId: d.shots[0].id, stillUrl: hero });
  await send({ action: "link", id: d.id, shotId: d.shots[0].id, videoUrl: "/api/media/demo.mp4" });
  assert.equal(getDrama(d.id)?.shots[0].stillUrl, hero);
  put("characters", { characters: [{ ...actor, markets: [] }] });
  assert.equal((await send({ action: "asset-still", id: d.id, assetId: c.id })).status, 400);
  assert.equal((await motion(request({ dramaId: d.id, imageUrl: face, engineId: "seedance-2-5" }))).status, 400);
  assert.equal(calls, 2);
  console.log("PASS catalog order, invalid handoffs, failed drafts, cast permissions, series continuity, edits and dialogue in motion inputs");
}

test().catch((err) => { console.error(err); process.exitCode = 1; }).finally(() => {
  globalThis.fetch = original;
  process.env = env;
  fs.rmSync(root, { recursive: true, force: true });
});
