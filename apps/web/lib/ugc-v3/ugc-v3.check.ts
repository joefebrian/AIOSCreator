import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildWanMedia, buildWanSynthesisBody, WAN_NEGATIVE_PROMPT_FIELD } from "../dashscope-wan";
import { SEEDANCE_REF_AUDIO_MAX, seedanceReferenceContent } from "../byteplus-dreamina";
import { buildMagiReferenceBody, MAGI_REF_IMAGE_MAX } from "../higgsfield";
import { bakeoffSlotIds, quoteSlot, readUgcCatalog, requireSlot } from "./catalog";
import { assertLineage, assertRenderRefs, type TakeLineage } from "./lineage";
import { blockedReason, captionCards, takeSeconds, withinFifteen } from "./plan";
import { compileUgcPrompt, type UgcShotBrief } from "./prompt";
import { loadSkill } from "./samples";

function check(name: string, ok: boolean) {
  if (!ok) {
    console.error("fail", name);
    process.exitCode = 1;
  }
}

function throws(name: string, fn: () => void) {
  try {
    fn();
    check(name, false);
  } catch {
    check(name, true);
  }
}

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const still = path.join(os.tmpdir(), "ugc-v3-still.png");
fs.writeFileSync(still, png);

const catalog = readUgcCatalog();
check("catalog version", catalog.version === 1);
check("bakeoff slots", bakeoffSlotIds().length === 2 && !bakeoffSlotIds().includes("magi-2"));
for (const id of Object.keys(catalog.slots)) {
  const slot = catalog.slots[id];
  check(`${id} negative field off`, slot.negativePrompt === false);
  check(`${id} has provider model`, slot.providerModel.length > 3);
  check(`${id} rate quotes`, quoteSlot(id, 5) > 0);
}
for (const id of Object.keys(catalog.routing)) {
  check(`${id} evidence`, typeof catalog.routing[id].evidence === "string" && catalog.routing[id].evidence.length > 0);
}
check("wan image cap", requireSlot("wan-prime").refs.image === 10 && requireSlot("wan-prime").refs.audio === 5);
check("wan std image cap", requireSlot("wan-std").refs.image === 10);
check("magi resolution locked", requireSlot("magi-2").resolutions.length === 1 && requireSlot("magi-2").resolution === "1080p");
check("seedance audio cap", SEEDANCE_REF_AUDIO_MAX === 10 && requireSlot("seedance-2-5").refs.audio === 10);
check("wan has no negative field", WAN_NEGATIVE_PROMPT_FIELD === false);
check("wan prime 5s quote", quoteSlot("wan-prime", 5) === 0.7);
check("magi 5s quote", quoteSlot("magi-2", 5) === 0.4);

const legacy = buildWanMedia({ stillPath: still });
check("legacy still is first frame", legacy.referenceMode === false && legacy.keyframe === false && legacy.media.length === 1 && legacy.media[0].type === "first_frame");
const keyed = buildWanMedia({ stillPath: still, lastFramePath: still, referenceAudioUrls: ["https://example.com/voice.mp3"], keyframe: true });
check("keyframe keeps first and last with audio", keyed.media.map((item) => item.type).join(",") === "first_frame,last_frame,reference_audio");

throws("wan rejects 11 images", () => buildWanMedia({ referenceImagePaths: Array.from({ length: 11 }, () => still) }));
throws("wan rejects 6 audio urls", () => buildWanMedia({
  referenceImagePaths: [still],
  referenceAudioUrls: ["https://example.com/a.mp3", "https://example.com/b.mp3", "https://example.com/c.mp3", "https://example.com/d.mp3", "https://example.com/e.mp3", "https://example.com/f.mp3"],
}));

const referenced = buildWanMedia({
  referenceImagePaths: [still, still],
  referenceAudioUrls: ["https://example.com/voice.mp3"],
});
check("reference mode drops first frame", referenced.referenceMode && referenced.media.every((item) => item.type !== "first_frame"));
check("reference images then audio", referenced.media.map((item) => item.type).join(",") === "reference_image,reference_image,reference_audio");

const body = buildWanSynthesisBody({
  model: "from-config",
  prompt: "Phone footage.",
  media: referenced.media,
  resolution: "720P",
  ratio: "9:16",
  duration: 5,
  audio: true,
  promptExtend: false,
  negativePrompt: "UNIQUE_NEG_TOKEN",
});
const packed = JSON.stringify(body);
check("negative prompt is not sent", !packed.includes("UNIQUE_NEG_TOKEN") && !packed.includes("negative_prompt"));
check("wan body keeps resolution", packed.includes("720P") && packed.includes("prompt_extend"));

throws("seedance rejects 11 audio urls", () => seedanceReferenceContent({
  prompt: "Hello",
  imageUrls: ["data:image/png;base64,aa"],
  audioUrls: Array.from({ length: 11 }, (_, i) => `https://example.com/${i}.mp3`),
}));
const seedance = seedanceReferenceContent({
  prompt: "@Image1 holds @Image2 and matches @Audio1",
  imageUrls: ["data:image/png;base64,aa", "data:image/png;base64,bb"],
  audioUrls: ["https://example.com/voice.mp3"],
});
check("seedance keeps ref tokens", String(seedance[0].text).includes("@Image1") && String(seedance[0].text).includes("@Audio1"));
check("seedance audio role", seedance[3]?.role === "reference_audio" && seedance[3]?.type === "audio_url");
check("seedance image role", seedance[1]?.role === "reference_image" && seedance[2]?.role === "reference_image");

throws("magi rejects 11 images", () => buildMagiReferenceBody({
  prompt: "Phone footage.",
  imageUrls: Array.from({ length: MAGI_REF_IMAGE_MAX + 1 }, () => "https://example.com/a.jpg"),
  seconds: 5,
  aspectRatio: "9:16",
}));
throws("magi rejects 3 seconds", () => buildMagiReferenceBody({
  prompt: "Phone footage.",
  imageUrls: ["https://example.com/a.jpg"],
  seconds: 3,
  aspectRatio: "9:16",
}));
const magi = buildMagiReferenceBody({
  prompt: "Phone footage.",
  imageUrls: ["https://example.com/face.jpg", "https://example.com/sku.jpg"],
  audioUrls: ["https://example.com/voice.mp3"],
  seconds: 5,
  aspectRatio: "9:16",
});
check("magi is 1080p with audio", magi.resolution === "1080p" && Array.isArray(magi.audio_urls) && (magi.audio_urls as string[]).length === 1);

const brief: UgcShotBrief = {
  device: "front camera selfie",
  framing: "Medium close-up",
  cameraMotion: "Slight re-frame",
  performance: "She talks to the lens",
  eyeLine: "to the lens",
  action: "She lifts the product",
  setting: "A small bedroom",
  market: "Jakarta",
  locale: "Indonesian",
  speech: "speak",
};
const wanPrompt = compileUgcPrompt(requireSlot("wan-prime"), brief);
const seedPrompt = compileUgcPrompt(requireSlot("seedance-2-5"), brief);
check("compiler uses slot image token", wanPrompt.includes(requireSlot("wan-prime").refTokens.image.replace("{n}", "1")));
check("compiler uses slot audio token", seedPrompt.includes(requireSlot("seedance-2-5").refTokens.audio.replace("{n}", "1")));
check("compiler names the product", wanPrompt.includes(requireSlot("wan-prime").refTokens.image.replace("{n}", "2")));

throws("talking shot needs audio", () => assertRenderRefs({ character: "a", product: "b" }, true));
check("silent shot can skip audio", (() => {
  assertRenderRefs({ character: "a", product: "b" }, false);
  return true;
})());

const row: TakeLineage = {
  referenceId: "talking-review",
  dnaVersion: null,
  productId: "sku",
  skuId: "sku",
  characterId: "creator",
  voiceId: "voice",
  scriptVersion: "m0",
  shotId: "talking-review",
  modelId: "wan-prime",
  provider: "dashscope",
  providerJobId: "job",
  promptHash: "abc",
  seed: null,
  costUsd: 0.7,
  durationSec: 5,
  refs: { character: "a", product: "b", audio: "c" },
};
check("lineage accepts a full take", (() => {
  assertLineage(row, true);
  return true;
})());
throws("lineage rejects a missing job", () => assertLineage({ ...row, providerJobId: "" }, true));

const renderSrc = fs.readFileSync(path.join(process.cwd(), "lib", "ugc-v3", "render.ts"), "utf8");
check("render gates spend", renderSrc.includes("assertSpendAllowed"));

const forbidden = [/wan3\.0/, /dreamina-seedance/, /sand\/magi/];
const dir = path.join(process.cwd(), "lib", "ugc-v3");
for (const name of fs.readdirSync(dir)) {
  if (!name.endsWith(".ts") || name.endsWith(".check.ts")) continue;
  const text = fs.readFileSync(path.join(dir, name), "utf8");
  check(`${name} has no provider model id`, !forbidden.some((pattern) => pattern.test(text)));
}

check("voice handle adds a second", takeSeconds(12.88) === 14);
check("long voice stays inside wan", takeSeconds(14.6) === 16);
check("script window", withinFifteen(20, 22) && !withinFifteen(20, 30));
const cards = captionCards([
  { w: "Gue", start: 0, end: 0.2 },
  { w: "baru", start: 0.2, end: 0.4 },
  { w: "cobain", start: 0.4, end: 0.7 },
]);
check("captions stay within three words", cards.every((card) => card.text.split(" ").length <= 3) && cards.length === 2);
check("unbox stays locked", blockedReason(loadSkill("unbox"), false) === "Butuh foto kotak tertutup.");
check("hands is open", blockedReason(loadSkill("hands-demo"), false) === "");

if (process.exitCode) console.error("ugc-v3 checks failed");
else console.log("ugc-v3 checks passed");
