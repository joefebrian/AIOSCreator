import type { Skill } from "./skills/_schema";

export function takeSeconds(audioSec: number) {
  if (!Number.isFinite(audioSec) || audioSec <= 0) throw new Error("Voice slice has no duration.");
  return Math.max(4, Math.min(16, Math.ceil(audioSec + 1)));
}

export function wordsOf(text: string) {
  return text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
}

export function withinFifteen(sampleWords: number, nextWords: number) {
  if (sampleWords <= 0) return true;
  const low = sampleWords * 0.85;
  const high = sampleWords * 1.15;
  return nextWords >= low && nextWords <= high;
}

export type CaptionWord = { w: string; start: number; end: number };

/** 1–3 words per card. Prefer 2. */
export function captionCards(words: CaptionWord[]) {
  const cards: { text: string; start: number; end: number }[] = [];
  for (let i = 0; i < words.length; ) {
    const size = Math.min(2, words.length - i) || 1;
    const slice = words.slice(i, i + size);
    cards.push({
      text: slice.map((word) => word.w).join(" "),
      start: slice[0].start,
      end: slice[slice.length - 1].end,
    });
    i += size;
  }
  return cards;
}

export function blockedReason(skill: Skill, havePackaging: boolean) {
  if (skill.requiredAssets.includes("packaging") && !havePackaging) return "Butuh foto kotak tertutup.";
  return "";
}
