import { createHash } from "node:crypto";

export type TakeRefs = {
  character: string;
  product: string;
  audio?: string;
};

export type TakeLineage = {
  referenceId: string;
  dnaVersion: number | null;
  productId: string;
  skuId: string;
  characterId: string;
  voiceId: string;
  scriptVersion: string;
  shotId: string;
  modelId: string;
  provider: string;
  providerJobId: string;
  promptHash: string;
  seed: number | null;
  costUsd: number;
  durationSec: number;
  refs: TakeRefs;
};

export function promptHash(prompt: string) {
  return createHash("sha256").update(prompt).digest("hex");
}

/** A talking shot needs character, product, and audio. A silent shot still needs both images. */
export function assertRenderRefs(refs: TakeRefs, speaks: boolean) {
  if (!refs.character) throw new Error("This render has no character reference.");
  if (!refs.product) throw new Error("This render has no product reference.");
  if (speaks && !refs.audio) throw new Error("A talking shot needs a reference audio clip.");
}

export function assertLineage(row: TakeLineage, speaks: boolean) {
  assertRenderRefs(row.refs, speaks);
  const required: (keyof TakeLineage)[] = [
    "referenceId",
    "productId",
    "skuId",
    "characterId",
    "voiceId",
    "scriptVersion",
    "shotId",
    "modelId",
    "provider",
    "providerJobId",
    "promptHash",
  ];
  for (const key of required) {
    if (row[key] === "" || row[key] == null) throw new Error(`Lineage is missing ${key}.`);
  }
  if (!Number.isFinite(row.costUsd) || row.costUsd < 0) throw new Error("Lineage cost is missing.");
  if (!Number.isFinite(row.durationSec) || row.durationSec <= 0) throw new Error("Lineage duration is missing.");
}
