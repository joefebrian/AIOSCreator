import fs from "node:fs";
import { getHiggsfieldAccount } from "../api-providers";
import { byteplusSeedanceReference } from "../byteplus-dreamina";
import { dashscopeWan3Video, type WanResolution } from "../dashscope-wan";
import { higgsfieldMagiReference } from "../higgsfield";
import { assertSpendAllowed } from "../spend-cap";
import { quoteSlot, requireSlot } from "./catalog";
import { assertLineage, assertRenderRefs, promptHash, type TakeLineage } from "./lineage";
import { publicHttpsUrl } from "./public-url";

export type RenderUgcInput = {
  slotId: string;
  prompt: string;
  characterImage: string;
  productImage: string;
  audioPath?: string;
  seconds: number;
  ratio: "9:16" | "16:9" | "1:1";
  speaks: boolean;
  seed?: number;
  referenceId: string;
  dnaVersion: number | null;
  productId: string;
  skuId: string;
  characterId: string;
  voiceId: string;
  scriptVersion: string;
  shotId: string;
};

function wanResolution(value: string): WanResolution {
  if (value === "480P" || value === "720P" || value === "1080P") return value;
  throw new Error(`Wan slot resolution ${value} is not 480P, 720P, or 1080P.`);
}

function seedanceResolution(value: string): "480p" | "720p" | "1080p" {
  const lower = value.toLowerCase();
  if (lower === "480p" || lower === "720p" || lower === "1080p") return lower;
  throw new Error(`Seedance slot resolution ${value} is not 480p, 720p, or 1080p.`);
}

export async function renderUgcTake(input: RenderUgcInput): Promise<{ buffer: Buffer; lineage: TakeLineage; resolution: string }> {
  const slot = requireSlot(input.slotId);
  const refs = {
    character: input.characterImage,
    product: input.productImage,
    audio: input.speaks ? input.audioPath : undefined,
  };
  assertRenderRefs(refs, input.speaks);
  if (!fs.existsSync(input.characterImage)) throw new Error("Character reference image is missing.");
  if (!fs.existsSync(input.productImage)) throw new Error("Product reference image is missing.");
  if (input.speaks && (!input.audioPath || !fs.existsSync(input.audioPath))) throw new Error("Reference audio file is missing.");
  if (slot.refs.image < 2) throw new Error(`Slot ${input.slotId} cannot take a character image and a product image.`);
  if (input.speaks && slot.refs.audio < 1) throw new Error(`Slot ${input.slotId} cannot take reference audio.`);
  const seconds = Math.round(input.seconds);
  if (seconds < slot.duration.min || seconds > slot.duration.max) {
    throw new Error(`Slot ${input.slotId} accepts ${slot.duration.min}–${slot.duration.max}s. Got ${seconds}.`);
  }
  const costUsd = quoteSlot(input.slotId, seconds);
  assertSpendAllowed({ model: slot.rateModel, durationSec: seconds });

  let buffer: Buffer;
  let providerJobId = "";
  let resolution = slot.resolution;
  if (slot.provider === "dashscope") {
    const audioUrl = input.speaks && input.audioPath ? await publicHttpsUrl(input.audioPath) : "";
    buffer = await dashscopeWan3Video({
      prompt: input.prompt,
      referenceImagePaths: [input.characterImage, input.productImage],
      referenceAudioUrls: audioUrl ? [audioUrl] : undefined,
      durationSec: seconds,
      sound: true,
      promptExtend: false,
      resolution: wanResolution(slot.resolution),
      providerModel: slot.providerModel,
      engineId: slot.rateModel,
      ratio: input.ratio,
      onTask: (info) => {
        providerJobId = info.providerJobId;
        resolution = info.resolution;
      },
    });
  } else if (slot.provider === "byteplus") {
    const audioUrl = input.speaks && input.audioPath ? await publicHttpsUrl(input.audioPath) : "";
    const result = await byteplusSeedanceReference({
      model: slot.providerModel,
      rateModel: slot.rateModel,
      prompt: input.prompt,
      imagePaths: [input.characterImage, input.productImage],
      audioUrls: audioUrl ? [audioUrl] : undefined,
      seconds,
      ratio: input.ratio,
      resolution: seedanceResolution(slot.resolution),
      generateAudio: true,
    });
    buffer = result.buffer;
    providerJobId = result.providerJobId;
    resolution = result.resolution;
  } else if (slot.provider === "higgsfield") {
    const account = getHiggsfieldAccount();
    if (!account?.apiKey) throw new Error("MAGI-2 needs the Higgsfield API key.");
    const result = await higgsfieldMagiReference(account.apiKey, {
      modelPath: slot.providerModel,
      rateModel: slot.rateModel,
      prompt: input.prompt,
      imagePaths: [input.characterImage, input.productImage],
      audioPaths: input.speaks && input.audioPath ? [input.audioPath] : undefined,
      seconds,
      aspectRatio: input.ratio,
      generateAudio: true,
      seed: input.seed,
    });
    buffer = result.buffer;
    providerJobId = result.providerJobId;
    resolution = result.resolution;
  } else {
    throw new Error(`Slot ${input.slotId} has no render adapter.`);
  }
  if (!providerJobId) throw new Error("The provider returned a video without a job id.");
  const lineage: TakeLineage = {
    referenceId: input.referenceId,
    dnaVersion: input.dnaVersion,
    productId: input.productId,
    skuId: input.skuId,
    characterId: input.characterId,
    voiceId: input.voiceId,
    scriptVersion: input.scriptVersion,
    shotId: input.shotId,
    modelId: input.slotId,
    provider: slot.provider,
    providerJobId,
    promptHash: promptHash(input.prompt),
    seed: input.seed ?? null,
    costUsd,
    durationSec: seconds,
    refs,
  };
  assertLineage(lineage, input.speaks);
  return { buffer, lineage, resolution };
}
