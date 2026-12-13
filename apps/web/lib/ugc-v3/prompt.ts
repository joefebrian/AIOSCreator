import type { UgcSlot } from "./catalog";

export type UgcShotBrief = {
  device: string;
  framing: string;
  cameraMotion: string;
  performance: string;
  eyeLine: string;
  action: string;
  setting: string;
  market: string;
  locale: string;
  speech: "speak" | "silent";
};

function fill(template: string, n: number) {
  return template.replace("{n}", String(n));
}

/** Positive prompt. The long negative list is omitted unless the slot says the provider has a negative field. */
export function compileUgcPrompt(slot: UgcSlot, shot: UgcShotBrief) {
  const image1 = fill(slot.refTokens.image, 1);
  const image2 = fill(slot.refTokens.image, 2);
  const audio1 = fill(slot.refTokens.audio, 1);
  const speech = shot.speech === "speak"
    ? `She speaks in ${shot.locale}, matching the voice and timing of ${audio1}.`
    : "No speech. Ambient room tone only.";
  return [
    `Vertical 9:16 smartphone video, ${shot.device}, slight handheld micro-shake, auto exposure, natural mixed light.`,
    `${shot.framing}. ${shot.cameraMotion}.`,
    `${image1} is the creator: same face, hair, and outfit as that reference. ${shot.performance}. Eyes ${shot.eyeLine}.`,
    `${shot.action} with ${image2}. Exact shape, color, and label of ${image2}.`,
    `${shot.setting}, lived-in, everyday objects in the background, ${shot.market} home details.`,
    `${speech} Ambient room tone.`,
    "Raw unedited phone footage, realistic skin texture with pores, no color grading, no cinematic lighting.",
  ].join(" ");
}
