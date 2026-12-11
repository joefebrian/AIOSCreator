import { dialogIssues, dialogUserPrompt, type WizardHook } from "./factory-wizard";
import { estimateSpeechSec } from "./factory-native-audio";

/** Ten identical briefs for a later Astra vs Sol run. This file does not call a model and does not score them. */
export type WriterCompareBrief = {
  id: string;
  product: string;
  facts: { id: string; statement: string }[];
  referenceEvidence: string;
  persona: string;
  dialect: string;
  durationSec: number;
  hook: WizardHook;
  action: string;
  order: string;
  actionPlan: string;
};

const EVIDENCE = [
  "Reference video file: present. 1080x1920, 20s.",
  "Timestamped transcript:",
  '0.0-1.4s "Okay wait."',
  '2.0-4.0s "Look at this side."',
  "Pause 1.4-2.0s",
  "Sampled frames:",
  "0.4-2.0s holds the item toward the lens",
  "Speaking pace: 6 words from 0.0s to 4.0s, about 1.5 words per second.",
  "Tone: not measured. No compatible audio-tone model is configured.",
].join("\n");

export const WRITER_COMPARE_BRIEFS: WriterCompareBrief[] = [
  ["b1", 10, "question"],
  ["b2", 15, "auto"],
  ["b3", 15, "whisper"],
  ["b4", 20, "pattern"],
  ["b5", 23, "question"],
  ["b6", 30, "bold"],
  ["b7", 10, "pov"],
  ["b8", 15, "social"],
  ["b9", 20, "auto"],
  ["b10", 12, "pattern"],
].map(([id, durationSec, hook], index) => ({
  id: String(id),
  product: "Zero Pore Pad",
  facts: [{ id: `f${index}`, statement: "Two textured sides." }],
  referenceEvidence: EVIDENCE,
  persona: "Beauty enthusiast. Calm, close. Curious.",
  dialect: "Malaysian English",
  durationSec: Number(durationSec),
  hook: hook as WizardHook,
  action: "Face stays in frame. Holds the product, then shows one side.",
  order: "Hold, then show the other side",
  actionPlan: "adapt. Replace the dropper with a pad swipe.",
}));

export function writerComparePrompt(brief: WriterCompareBrief) {
  return dialogUserPrompt({
    name: brief.product,
    market: "MY",
    locale: "en-MY",
    hook: brief.hook,
    durationSec: brief.durationSec,
    action: brief.action,
    order: brief.order,
    actionPlan: brief.actionPlan,
    style: "storytelling, delivery, camera and framing, editing rhythm",
    persona: brief.persona,
    dialect: brief.dialect,
    referenceEvidence: brief.referenceEvidence,
    facts: brief.facts,
    referenceLines: ["Look how glowy my skin looks."],
  });
}

export type WriterCompareRow = {
  briefId: string;
  writer: "gpt-6-astra" | "gpt-6.1-sol";
  modelReturned: string | null;
  timingOk: boolean | null;
  speechSec: number | null;
  human: { naturalness: number | null; reference: number | null; facts: number | null } | null;
};

export function emptyWriterCompare() {
  return WRITER_COMPARE_BRIEFS.flatMap((brief) => (["gpt-6-astra", "gpt-6.1-sol"] as const).map((writer) => ({
    briefId: brief.id,
    writer,
    modelReturned: null,
    timingOk: null,
    speechSec: null,
    human: null,
  } satisfies WriterCompareRow)));
}

/** Measurable timing only. Spoken naturalness, reference adherence, and fact accuracy stay for a person. */
export function measureWriterTiming(dialog: string, durationSec: number) {
  const issues = dialogIssues(dialog, durationSec);
  const spoken = [...dialog.matchAll(/(?:Spoken|VO):\s*"([^"]*)"/g)].map((row) => row[1].trim()).filter(Boolean).join(" ");
  return { ok: issues.length === 0, issues, speechSec: estimateSpeechSec(spoken, "CREATOR_SPEAKS") };
}
