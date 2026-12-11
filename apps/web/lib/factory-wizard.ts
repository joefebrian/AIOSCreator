import { RATE_CARDS } from "./cloud-rates";
import { ageRangeLabel, estimateSpeechSec, parseCreatorLook, type CreatorLook } from "./factory-native-audio";
import { FACTORY_RECIPES, type FactoryFamily } from "./ugc-factory-recipes";

/** UGC Factory home. A template's reference clip is the action. The SKU and the spoken line replace the product in that clip. */

export const WIZARD_HOOKS = [
  { id: "auto", label: "Auto" },
  { id: "question", label: "Question" },
  { id: "pattern", label: "Pattern interrupt" },
  { id: "social", label: "Social proof" },
  { id: "pov", label: "POV grab" },
  { id: "whisper", label: "Secret reveal" },
  { id: "bold", label: "Bold claim first" },
] as const;

export type WizardHook = (typeof WIZARD_HOOKS)[number]["id"];
export type WizardRatio = "9:16" | "16:9" | "1:1";
export type WizardDuration = number;

export const DURATION_PRESETS = [10, 15, 20, 30, 45, 60] as const;
export const DURATION_MIN = 4;
export const DURATION_MAX = 60;
/** Higgsfield `bytedance/seedance-2.5/reference-to-video` takes an integer `duration` of 4–30. */
export const SEEDANCE_MIN_SECONDS = 4;
export const SEEDANCE_MAX_SECONDS = 30;
export const DREAMINA_MODELS = [
  { id: "dreamina-seedance-2-5-260628", label: "Dreamina Seedance 2.5" },
  { id: "dreamina-seedance-2-0-mini-260615", label: "Dreamina Seedance 2.0 mini" },
  { id: "dreamina-seedance-2-0-fast-260128", label: "Dreamina Seedance 2.0 fast" },
  { id: "dreamina-seedance-2-0-260128", label: "Dreamina Seedance 2.0" },
] as const;

export type UgcMode = "duplicate" | "adapt" | "new";
export type AudioPolicy = "preserve" | "replace" | "translate";
export type CaptionPolicy = "keep" | "replace" | "remove";

export type DreaminaModelId = (typeof DREAMINA_MODELS)[number]["id"];

export function dreaminaModel(id: string): DreaminaModelId {
  return DREAMINA_MODELS.some((row) => row.id === id) ? id as DreaminaModelId : DREAMINA_MODELS[0].id;
}

export const SEEDANCE_MODEL_ID = "dreamina-seedance-2-5-260628";
export const SEEDANCE_PROVIDER = "byteplus";
export const SEEDANCE_ENDPOINT = "https://ark.ap-southeast.bytepluses.com/api/v3/contents/generations/tasks";
export const SEEDANCE_EXTEND_ENDPOINT = "contents/generations/tasks with a source video";

export type UgcTemplate = {
  id: string;
  family: FactoryFamily;
  title: string;
  blurb: string;
  face: "in-frame" | "out";
  action: string;
};

export type TemplateClip = {
  id: string;
  templateId: string;
  seconds: number;
  label: string;
  note: string;
  videoUrl: string;
  posterUrl: string;
};

export const TEMPLATE_FAMILIES: { id: FactoryFamily; label: string }[] = [
  { id: "faceless", label: "Faceless" },
  { id: "slideshow", label: "Slideshow" },
  { id: "talent", label: "Talent" },
];

/** Clips already on disk. Each one is a catalog entry on a recipe, not its own template card. */
export const SEEDED_TEMPLATE_CLIPS: { id: string; templateId: string; label: string; note: string }[] = [
  { id: "697d53aa", templateId: "T01", label: "Shoe unbox", note: "Face in frame. Holds a shoe above an open box." },
  { id: "sampling-ugc", templateId: "T01", label: "Seated unbox", note: "Face in frame. Lifts a pair of shoes out of a box." },
  { id: "sampling-ugc-1", templateId: "T02", label: "Close-up hold", note: "Face in frame. Holds products toward the camera." },
  { id: "1bbd7505", templateId: "T09", label: "Bathroom dropper", note: "Face in frame. Holds a bottle and lifts the dropper." },
  { id: "80426232", templateId: "T09", label: "Mirror jar", note: "Face in frame. Opens a jar at a mirror." },
  { id: "8b87301e", templateId: "F07", label: "Hands unbox", note: "Hands only. Lifts an item out of a box." },
  { id: "download", templateId: "F10", label: "Tabletop hold", note: "One hand holds the item on a table. No face." },
];

export const UGC_TEMPLATES: UgcTemplate[] = FACTORY_RECIPES.map((recipe) => ({
  id: recipe.id,
  family: recipe.family,
  title: recipe.name,
  blurb: recipe.beats.join(" · "),
  face: recipe.family === "talent" ? "in-frame" : "out",
  action: `Follow this order. Do not copy the person or the product in the reference clip: ${recipe.beats.join(", ")}.`,
}));

export const TEMPLATE_FILE_INSTRUCTIONS = "File this reference clip on one listed template. Talent keeps a face in frame. Faceless and Slideshow keep the face out. Use the description when it says what the hands do and whether a face is visible. If that action is still unclear, choose UNFILED. Do not invent a template.";

export function templateChoiceCriteria() {
  const criteria: Record<string, string> = {
    UNFILED: "The action is not clear enough to file. Leave the clip unfiled.",
  };
  for (const recipe of FACTORY_RECIPES) {
    const face = recipe.family === "talent" ? "Face stays in frame." : "Face stays out of frame.";
    criteria[recipe.id] = `${recipe.name}. ${face} ${recipe.beats.join(", ")}.`;
  }
  return criteria;
}

export function templateIdFromChoice(choice: string) {
  if (!choice || choice === "UNFILED") return "";
  return ugcTemplate(choice)?.id || "";
}

export function referenceAction(template: UgcTemplate, note: string) {
  const detail = note.replace(/\s+/g, " ").trim();
  if (!detail) return template.action;
  return `Follow the motion of this reference. Do not copy the person, the product, logos, or any burned-in words. ${detail}`;
}

/** A stored clip id used to be the template id. The clip's template wins. An unfiled clip stays unfiled. */
export function alignWizardClip(
  draft: { templateId?: string; referenceId?: string },
  clips: { id: string; templateId: string }[],
) {
  const byId = new Map(clips.map((row) => [row.id, row]));
  const pinned = byId.get(String(draft.referenceId || ""));
  if (pinned) return { templateId: ugcTemplate(pinned.templateId)?.id || "", referenceId: pinned.id };
  const asClip = byId.get(String(draft.templateId || ""));
  if (asClip) return { templateId: ugcTemplate(asClip.templateId)?.id || "", referenceId: asClip.id };
  const templateId = ugcTemplate(String(draft.templateId || ""))?.id || "";
  return { templateId, referenceId: "" };
}

export function ugcTemplate(id: string) {
  return UGC_TEMPLATES.find((row) => row.id === id) || null;
}

export type WizardDraft = {
  id: string;
  updatedAt: string;
  catalogProductId: string;
  market: string;
  locale: string;
  listingId: string;
  productImageUrl: string;
  dialog: string;
  hook: WizardHook;
  look: CreatorLook | null;
  stillUrl: string;
  stillAspect: string;
  stillSource: "generated" | "upload" | "saved" | "";
  stillJobId: string;
  stillError: string;
  voiceId: string;
  varyCreator: boolean;
  ugcMode: UgcMode;
  replaceProduct: boolean;
  replaceCreator: boolean;
  replaceDialogue: boolean;
  audioPolicy: AudioPolicy;
  captionPolicy: CaptionPolicy;
  referenceEvidenceStatus: string;
  referenceEvidenceNote: string;
  blueprintBeats: BlueprintBeat[];
  marketPack: MarketBranch[];
  volume: number;
  durationSec: WizardDuration;
  targetDurationSeconds: number;
  durationChoice: "preset" | "custom";
  videoModel: string;
  scriptWriter: "gpt-6-astra" | "gpt-6.1-sol";
  scriptModelReturned: string;
  scriptRequestId: string;
  speechMode: "" | "talking" | "voiceover" | "silent";
  referenceSpeechMode: "" | "talking" | "voiceover" | "silent" | "unknown";
  creatorMode: "saved" | "generate" | "upload";
  savedCharacterId: string;
  personaRole: string;
  personaEnergy: string;
  personaEmotion: string;
  personaDialect: string;
  personaSetting: string;
  scriptForSeconds: number;
  dialogArchive: string;
  timingStale: boolean;
  brief: string;
  styleStory: boolean;
  styleDelivery: boolean;
  styleCamera: boolean;
  styleEditing: boolean;
  ratio: WizardRatio;
  clipJobIds: string[];
  clipError: string;
  templateId: string;
  referenceId: string;
  productLink: string;
  referenceBrief: string;
  referenceBriefFor: string;
};

const TESTIMONIAL = /\b(my skin|i have been|i am a fan|i'm a fan|glowing|glowy|hasilnya|kulit saya|dulu|pernah pakai)\b/i;
const PRICE = /[$€£]|\b(?:usd|idr|myr|sgd|thb|rm|rp)\b|\b(?:discount|% off|harga)\b/i;
const STARTS_WITH_I = /^(i |i'm |i’ve )/i;

const HOOK_LINE: Record<WizardHook, string> = {
  auto: "Open with the clearest confirmed fact, said the way a person would.",
  question: "Open with one question a buyer would ask. The question must be answerable from the facts.",
  pattern: "Open by interrupting a routine, then land on a confirmed fact.",
  social: "Open with social proof only when a confirmed fact already says it. Otherwise open with a question about a confirmed feature.",
  pov: "Open in second person, about a confirmed use.",
  whisper: "Secret reveal is the opening idea, not a whisper voice. Open on a private observation or question, then show one product detail. Delivery stays in the Delivery line: pace, tone, and pauses. Do not fake quiet with filler words. Do not hype and do not list features.",
  bold: "Bold claim first: the first spoken line is the strongest confirmed feature, said plainly. Do not intensify it past the fact. Later beats show that feature instead of repeating it.",
};

const COUNTRY: Record<string, string> = {
  MY: "Malaysian appearance",
  ID: "Indonesian appearance",
  SG: "Singaporean appearance",
  TH: "Thai appearance",
  US: "American appearance",
};

export function emptyWizardDraft(id: string): WizardDraft {
  return {
    id,
    updatedAt: new Date().toISOString(),
    catalogProductId: "",
    market: "MY",
    locale: "en-MY",
    listingId: "",
    productImageUrl: "",
    dialog: "",
    hook: "auto",
    look: null,
    stillUrl: "",
    stillAspect: "",
    stillSource: "",
    stillJobId: "",
    stillError: "",
    voiceId: "",
    varyCreator: false,
    ugcMode: "duplicate",
    replaceProduct: true,
    replaceCreator: false,
    replaceDialogue: false,
    audioPolicy: "preserve",
    captionPolicy: "keep",
    referenceEvidenceStatus: "",
    referenceEvidenceNote: "",
    blueprintBeats: [],
    marketPack: [],
    volume: 1,
    durationSec: 15,
    targetDurationSeconds: 15,
    durationChoice: "preset",
    videoModel: "dreamina-seedance-2-5-260628",
    scriptWriter: "gpt-6-astra",
    scriptModelReturned: "",
    scriptRequestId: "",
    speechMode: "",
    referenceSpeechMode: "",
    creatorMode: "generate",
    savedCharacterId: "",
    personaRole: "",
    personaEnergy: "",
    personaEmotion: "",
    personaDialect: "",
    personaSetting: "",
    scriptForSeconds: 0,
    dialogArchive: "",
    timingStale: false,
    brief: "",
    styleStory: true,
    styleDelivery: true,
    styleCamera: true,
    styleEditing: true,
    ratio: "9:16",
    clipJobIds: [],
    clipError: "",
    templateId: "",
    referenceId: "",
    productLink: "",
    referenceBrief: "",
    referenceBriefFor: "",
  };
}

export function isWizardHook(value: string): value is WizardHook {
  return WIZARD_HOOKS.some((row) => row.id === value);
}

export function clampVolume(value: number) {
  if (!Number.isFinite(value)) return 1;
  return Math.min(10, Math.max(1, Math.round(value)));
}

export function parseDuration(value: number) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < DURATION_MIN || n > DURATION_MAX) return null;
  return n;
}

export function asDuration(value: number) {
  return parseDuration(value) ?? 15;
}

export function draftDuration(draft: { targetDurationSeconds?: number; durationSec?: number }) {
  return parseDuration(Number(draft.targetDurationSeconds ?? draft.durationSec)) ?? 15;
}

export function durationInputError(value: string) {
  const text = value.trim();
  if (!/^\d+$/.test(text)) return "Enter a positive whole number of seconds.";
  const n = Number(text);
  if (n < DURATION_MIN || n > DURATION_MAX) return `The finished video can be ${DURATION_MIN}–${DURATION_MAX} seconds.`;
  return "";
}

export function seedanceDurationRequest(seconds: number): { duration: number } | { error: string } {
  const n = parseDuration(seconds);
  if (n === null) return { error: "Duration is not a whole number of seconds in range." };
  if (n < SEEDANCE_MIN_SECONDS || n > SEEDANCE_MAX_SECONDS) {
    return {
      error: `Dreamina Seedance on BytePlus accepts one clip of ${SEEDANCE_MIN_SECONDS}–${SEEDANCE_MAX_SECONDS} seconds. The request sends that integer as duration. ${n}s is outside one clip. Extending a finished clip is a separate task, and this wizard does not chain those tasks or measure the exported file. The script can still be written for ${n}s.`,
    };
  }
  return { duration: n };
}

export function sameScriptModel(requested: string, returned: string) {
  if (!returned) return true;
  return returned === requested || returned.startsWith(`${requested}-`) || returned.startsWith(`${requested}.`);
}

export function scriptWriterRequest(model: string) {
  if (model !== "gpt-6-astra" && model !== "gpt-6.1-sol") {
    throw new Error(`Script writer ${model || "unset"} is not available. Choose Astra or Sol.`);
  }
  return { model, reasoning_effort: model === "gpt-6-astra" ? "medium" as const : "low" as const };
}

export function sourceEditLimit(model: string, seconds: number) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "The reference video has no measured duration.";
  if (seconds > 30 || seconds < 4) return `This reference is ${seconds}s. A Seedance edit needs a 4–30s source. Trim it, or switch to New UGC.`;
  if (model.includes("2-0") && seconds > 15) return `Seedance 2.0 accepts a reference video up to 15s. This source is ${seconds}s. Use Seedance 2.5 or a shorter source.`;
  return "";
}

export function scriptChangeRequired(input: { mode?: UgcMode; replaceDialogue?: boolean }) {
  if (input.mode === "duplicate") return false;
  if (!input.mode || input.mode === "new") return true;
  return input.replaceDialogue === true;
}

/** Seedance edit tasks reject a fixed ratio and duration. -1 keeps the reference length. A face clip is not sent, so it is a new generation. */
export function seedanceEditFields(mode: UgcMode, sendsReferenceVideo = true) {
  if (mode === "new" || !sendsReferenceVideo) return null;
  return { duration: -1, ratio: "adaptive" as const };
}

export function dreaminaRoles(input: { mode: UgcMode; replaceProduct: boolean; replaceCreator: boolean; faceInFrame?: boolean }) {
  if (input.mode === "new") return ["text", "reference_image", "reference_image"];
  if (input.mode === "duplicate" && input.faceInFrame) return ["text", "reference_image"];
  const roles = ["text", "reference_video"];
  if (input.replaceProduct) roles.push("reference_image");
  if (input.replaceCreator) roles.push("reference_image");
  return roles;
}

const PRODUCT_URL = /https?:\/\/[^\s"'<>)\]]+/gi;

export function extractProductLinks(text: string) {
  const found: string[] = [];
  for (const match of text.match(PRODUCT_URL) || []) {
    const url = match.replace(/[.,;:]+$/g, "");
    if (url.length > 12 && url.length < 300 && !found.includes(url)) found.push(url);
  }
  return found.slice(0, 5);
}

export type ReferenceBrief = {
  productName: string;
  productLinks: string[];
  message: string;
  keeps: ["product", "spoken message"];
  changes: ["avatar", "background", "voice language"];
  model: string;
};

/** Keeps a model link only when that exact URL is already in the evidence. */
export function acceptReferenceBrief(raw: string, evidenceText: string, model = "deepseek/deepseek-v4-flash"): ReferenceBrief {
  const allowed = extractProductLinks(evidenceText);
  let productName = "";
  let message = "";
  let links: string[] = [];
  try {
    const text = raw.replace(/```json/gi, "").replace(/```/g, "").trim();
    const parsed = JSON.parse(text) as { productName?: unknown; productLinks?: unknown; message?: unknown };
    productName = String(parsed.productName || "").replace(/\s+/g, " ").trim().slice(0, 120);
    message = String(parsed.message || "").replace(/\s+/g, " ").trim().slice(0, 400);
    const rows = Array.isArray(parsed.productLinks) ? parsed.productLinks : [];
    links = rows.map((row) => String(row).trim()).filter((url) => allowed.includes(url));
  } catch {
    productName = "";
    message = "";
    links = [];
  }
  return {
    productName,
    productLinks: (links.length ? links : allowed).slice(0, 5),
    message,
    keeps: ["product", "spoken message"],
    changes: ["avatar", "background", "voice language"],
    model,
  };
}

/** Duplicate keeps the product and the offer. Person, background, and spoken language change. */
export function duplicateEditPrompt(input: { locale: string; market: string; silent: boolean; blueprint?: string; take?: number; takes?: number; productLink?: string; faceInFrame?: boolean; action?: string }) {
  const take = input.take && input.takes && input.takes > 1
    ? `Take ${input.take} of ${input.takes}. Use a different person and a different background from the other takes.`
    : "";
  if (input.faceInFrame) {
    return [
      "Create a new ad. No reference video is attached.",
      "The only product is the one in the attached image. Do not add a second product.",
      "A new generated adult holds that one product. Do not copy a real person.",
      `The person fits ${input.market}. The background is an everyday setting that fits ${input.market}.`,
      input.action ? `Motion, using only that product: ${input.action}` : "",
      take,
      input.productLink ? `The product link is ${input.productLink}. Keep that product.` : "",
      input.silent ? "No spoken audio." : `Spoken language ${input.locale}. A short product demo. Do not add medical claims.`,
    ].filter(Boolean).join("\n");
  }
  return [
    "Edit the reference video. Do not start a new video from a still.",
    "Keep the product shown in the source. Do not swap the product or the packaging.",
    input.productLink ? `The product link from this video is ${input.productLink}. Keep that product.` : "",
    "Keep the offer and the spoken message. Do not invent a new pitch.",
    `Replace the person with a different generated adult who fits ${input.market}. Do not copy the reference face. No face photo is attached.`,
    `Change the background to a different everyday setting that fits ${input.market}. Keep the product handling, the cuts, and the timing.`,
    take,
    input.blueprint || "",
    input.silent
      ? "Keep the source audio. Do not add a voice."
      : `Replace the spoken audio. Spoken language ${input.locale}. Translate the same message. Do not add claims.`,
    input.silent
      ? "Keep on-screen text."
      : "Replace on-screen text into the spoken language. Keep the same message.",
    "Follow the reference motion. Keep the same product in frame.",
  ].filter(Boolean).join("\n");
}

export function duplicateLockText(beats: BlueprintBeat[], market: string, audio: "keep" | "translate") {
  const lines = [`Locked beats. Keep the product and these time windows. The person and the background change for ${market}.`];
  for (const beat of beats) {
    const span = `${beat.start.toFixed(1)}-${beat.end.toFixed(1)}s`;
    const speech = audio === "keep"
      ? " Keep this window silent."
      : " Translate the same spoken message in this window. Do not change the offer.";
    lines.push(`${span} KEEP the product handling. REPLACE the person. CHANGE the background.${speech}`);
  }
  if (!beats.length) lines.push("No beat windows were measured. Keep the product, the cuts, and the timing. Change the person and the background.");
  return lines.join("\n");
}

export function editPrompt(input: { replaceProduct: boolean; replaceCreator: boolean; replaceDialogue: boolean; audioPolicy: AudioPolicy; captionPolicy: CaptionPolicy; actionPlan: string; dialog: string; locale: string; blueprint?: string }) {
  return [
    "Edit the reference video. Do not start a new video from a still.",
    "Keep the performance, cuts, framing, and timing except for a named change.",
    input.blueprint || "",
    input.audioPolicy === "preserve" ? "Keep the source audio. Do not synthesize a new voice." : `Replace the spoken audio. Spoken language ${input.locale}.`,
    input.captionPolicy === "keep" ? "Keep on-screen text that is not a named target." : input.captionPolicy === "remove" ? "Remove burned-in captions." : "Replace the targeted on-screen text in the spoken language.",
    input.replaceProduct ? "Replace the product with the product image. Do not keep the reference product." : "Keep the product shown in the source.",
    input.replaceCreator ? "Replace the person with the creator image." : "Keep the person in the source.",
    input.actionPlan,
    input.replaceDialogue ? input.dialog : "Keep the spoken lines.",
  ].filter(Boolean).join("\n");
}

export function generationLimit(seconds: number) {
  const request = seedanceDurationRequest(seconds);
  return "error" in request ? request.error : "";
}

export type ActionFit = "compatible" | "adapt" | "different";

export function productActionPlan(referenceNote: string, facts: string[]) {
  const ref = referenceNote || "";
  const product = facts.join(" ");
  const refDrop = /\b(dropper|serum|pipette|pump bottle)\b/i.test(ref);
  const prodDrop = /\b(dropper|serum|pipette)\b/i.test(product);
  const prodPad = /\b(pad|wipe|swipe|toner)\b/i.test(product);
  if (refDrop && prodPad && !prodDrop) {
    return {
      fit: "adapt" as const,
      reason: "The reference handles a dropper. This product is a pad, so those actions do not transfer.",
      plan: "Keep the framing and the delivery. Replace the dropper lift with holding the pad, showing one side, then the other side of the same pad. Do not bring the serum bottle, dropper, or reference brand into the scene. Use an application step only when a confirmed fact states it.",
    };
  }
  if (refDrop && !prodDrop) {
    return {
      fit: "different" as const,
      reason: "The reference depends on a dropper this product does not have.",
      plan: "Do not copy the dropper. Hold this product and show one confirmed use from the listing.",
    };
  }
  return {
    fit: "compatible" as const,
    reason: "The reference action can be performed with this product.",
    plan: "Follow the reference motion and put this product in the hands.",
  };
}

export const WIZARD_MARKETS = [
  { id: "ID", label: "Indonesia", locale: "id-ID" },
  { id: "MY", label: "Malaysia", locale: "ms-MY" },
  { id: "SG", label: "Singapore", locale: "en-SG" },
  { id: "TH", label: "Thailand", locale: "th-TH" },
  { id: "US", label: "United States", locale: "en-US" },
] as const;

export type BlueprintBeat = {
  start: number;
  end: number;
  action: string;
  speech: string;
  productTouch: "keep" | "replace";
};

export type MarketBranch = { market: string; locale: string };

const HAND_ACTION = /\b(dropper|serum|pipette|pump)\b/i;

export function cleanMarketPack(value: unknown, primary: string): MarketBranch[] {
  const rows = Array.isArray(value) ? value : [];
  const home = primary.trim().toUpperCase();
  const out: MarketBranch[] = [];
  for (const row of rows) {
    const market = String((row && typeof row === "object" ? (row as { market?: unknown }).market : row) || "").trim().toUpperCase();
    const known = WIZARD_MARKETS.find((item) => item.id === market);
    if (!known || market === home || out.some((item) => item.market === market)) continue;
    const requested = String((row && typeof row === "object" ? (row as { locale?: unknown }).locale : "") || "");
    const locale = requested === "en-MY" && market === "MY" ? "en-MY" : known.locale;
    out.push({ market, locale });
  }
  return out;
}

export function cleanBlueprintBeats(value: unknown): BlueprintBeat[] {
  if (!Array.isArray(value)) return [];
  const beats: BlueprintBeat[] = [];
  for (const row of value) {
    if (!row || typeof row !== "object") continue;
    const item = row as { start?: unknown; end?: unknown; action?: unknown; speech?: unknown; productTouch?: unknown };
    const start = Math.round(Number(item.start) * 10) / 10;
    const end = Math.round(Number(item.end) * 10) / 10;
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    beats.push({
      start,
      end,
      action: String(item.action || "").replace(/\s+/g, " ").trim().slice(0, 240),
      speech: String(item.speech || "").replace(/\s+/g, " ").trim().slice(0, 240),
      productTouch: item.productTouch === "replace" ? "replace" : "keep",
    });
  }
  return beats.slice(0, 24);
}

function speechInside(start: number, end: number, segments: { startSec: number; endSec: number; text: string }[]) {
  return segments
    .filter((row) => row.endSec > start + 0.05 && row.startSec < end - 0.05)
    .map((row) => row.text.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(" ");
}

/** Windows come from sampled frames, otherwise from cuts. A video with neither stays one window. */
export function buildBlueprint(input: {
  durationSec: number;
  cuts?: number[] | null;
  frames?: { start: number; end: number; action: string }[];
  segments?: { startSec: number; endSec: number; text: string }[];
}): BlueprintBeat[] {
  const span = Math.round(Math.max(0, input.durationSec) * 10) / 10;
  const frames = (input.frames || [])
    .map((row) => ({
      start: Math.max(0, Math.round(row.start * 10) / 10),
      end: Math.round(Math.min(span || row.end, row.end) * 10) / 10,
      action: row.action.replace(/\s+/g, " ").trim(),
    }))
    .filter((row) => row.end > row.start && row.action);
  let windows = frames.map((row) => ({ start: row.start, end: row.end, action: row.action }));
  if (!windows.length && span > 0) {
    const points = [0, ...(input.cuts || []).filter((time) => time > 0.2 && time < span - 0.2), span]
      .map((time) => Math.round(time * 10) / 10)
      .filter((time, index, all) => all.indexOf(time) === index)
      .sort((a, b) => a - b);
    windows = [];
    for (let index = 0; index < points.length - 1; index += 1) {
      windows.push({ start: points[index], end: points[index + 1], action: "Follow the reference motion in this window." });
    }
  }
  const segments = input.segments || [];
  return windows.slice(0, 24).map((row) => ({
    start: row.start,
    end: row.end,
    action: row.action.slice(0, 240),
    speech: speechInside(row.start, row.end, segments).slice(0, 240),
    productTouch: "keep" as const,
  }));
}

export function markProductTouch(beats: BlueprintBeat[], fit: ActionFit): BlueprintBeat[] {
  if (fit === "compatible") return beats.map((beat) => ({ ...beat, productTouch: "keep" as const }));
  return beats.map((beat) => ({ ...beat, productTouch: HAND_ACTION.test(beat.action) ? "replace" as const : "keep" as const }));
}

export function blueprintLockText(beats: BlueprintBeat[], plan: string, audio: "keep" | "replace") {
  const lines = ["Locked beats. Keep the cuts, framing, and these time windows."];
  for (const beat of beats) {
    const span = `${beat.start.toFixed(1)}-${beat.end.toFixed(1)}s`;
    const handling = beat.productTouch === "replace"
      ? `${span} REPLACE the product handling only. ${plan} Keep this window.`
      : `${span} KEEP the action and the framing.`;
    const speech = audio === "keep" ? " KEEP the spoken audio." : " REPLACE the spoken audio inside this window. Do not speak the source line.";
    lines.push(handling + speech);
  }
  if (!beats.length) lines.push("No beat windows were measured. Keep the source cuts, framing, and timing.");
  lines.push("Source speech is style, not a claim about this SKU.");
  return lines.join("\n");
}

export function countryBranch(market: string, locale: string, speechMode: SpeechMode) {
  const silent = speechMode === "silent";
  return {
    market,
    locale,
    audioPolicy: (silent ? "preserve" : "translate") as AudioPolicy,
    captionPolicy: "replace" as CaptionPolicy,
    replaceDialogue: !silent,
    wantsVoice: speechMode === "talking" || speechMode === "voiceover",
  };
}

/** A stored failure names an old model when the draft has since moved to another one. */
export function staleModelError(error: string, currentModel: string) {
  const named = error.match(/dreamina-seedance-[\w.-]+/);
  return Boolean(named && currentModel && named[0] !== currentModel);
}

export function clipJobCount(volume: number, countries: number) {
  const extra = Number.isFinite(countries) ? Math.max(0, Math.round(countries)) : 0;
  return clampVolume(volume) + extra;
}

export function countryPackIssues(input: { mode?: UgcMode; rows: { market: string; ready: boolean; reason: string }[] }) {
  if (!input.rows.length) return [];
  if (!input.mode || input.mode === "new") return ["Country versions clone the reference. Switch to Duplicate or Adapt."];
  return input.rows.filter((row) => !row.ready).map((row) => row.reason || `${row.market} is not ready.`);
}

export function blueprintScriptIssues(input: {
  dialog: string;
  durationSec: number;
  beats: { start: number; end: number }[];
  facts: string[];
  sourceSpeech: string[];
  speechMode: SpeechMode;
}) {
  const issues = dialogIssues(input.dialog, input.durationSec, input.speechMode === "unknown" ? "" : input.speechMode);
  const scriptBeats = parseScriptBeats(input.dialog);
  if (input.speechMode === "silent" && scriptBeats.some((beat) => beat.spoken.trim())) {
    issues.push("This reference is silent. A country version does not add a voice.");
  }
  if (scriptBeats.length && Number(scriptBeats[0].start) > 0.5) issues.push("The script leaves the opening of the source.");
  const factText = input.facts.join(" ").toLowerCase();
  const spoken = scriptBeats.map((beat) => beat.spoken.toLowerCase());
  for (const line of input.sourceSpeech) {
    const phrase = line.toLowerCase().replace(/\s+/g, " ").trim();
    if (phrase.split(" ").filter(Boolean).length < 4) continue;
    if (spoken.some((row) => row.includes(phrase)) && !factText.includes(phrase)) {
      issues.push("A source line is spoken as a claim. Use this market's listing facts.");
      break;
    }
  }
  return issues;
}

export function asRatio(value: string): WizardRatio {
  if (value === "16:9" || value === "1:1") return value;
  return "9:16";
}

export function spokenProductName(name: string) {
  const head = name.split("|")[0].replace(/\s+for\s+.*/i, "").trim();
  return head || name;
}

export function descriptionFromFacts(facts: { statement: string }[]) {
  return facts
    .map((fact) => fact.statement.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

export function wordBudget(durationSec: number) {
  return Math.max(8, Math.floor((durationSec - 0.8) * 2.3));
}

export const WIZARD_SCRIPT_LIMIT = 4000;

export function seedanceUsdPerSec() {
  return RATE_CARDS.find((row) => row.model === "seedance-2-5")?.usd || 0.0738;
}

export function wizardCostUsd(durationSec: number, volume: number) {
  const total = seedanceUsdPerSec() * durationSec * clampVolume(volume);
  return Math.round(total * 100) / 100;
}

const BEAT = /(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)s\s+(?:Action|Visual):/gi;

export function localeLabel(locale: string) {
  const labels: Record<string, string> = {
    "ms-MY": "Malay (Malaysia)",
    "en-MY": "English (Malaysia)",
    "id-ID": "Indonesian",
    "en-SG": "English (Singapore)",
    "th-TH": "Thai",
    "en-US": "English (United States)",
  };
  return labels[locale] || locale || "Language unset";
}

export function scriptProvenance(input: { dialog: string; model: string }) {
  if (!input.dialog.trim()) return "No script yet.";
  if (!input.model.trim()) return "Legacy draft. No writer model was recorded for this text.";
  return `Written by ${input.model}.`;
}

export type SpeechMode = "talking" | "voiceover" | "silent" | "unknown";

export function inferSpeechMode(input: {
  filePresent: boolean;
  hasAudio?: boolean | null;
  speechError?: string | null;
  segments?: { text: string }[];
  frames?: { action: string }[];
  visionError?: string | null;
}): SpeechMode {
  if (!input.filePresent || input.speechError) return "unknown";
  const words = (input.segments || []).some((row) => row.text.trim());
  if (input.hasAudio === false || !words) return "silent";
  if (input.visionError || !(input.frames || []).length) return "unknown";
  const speaking = (input.frames || []).some((row) => /\b(speaks?|speaking|talks?|talking|says|mouth)\b/i.test(row.action));
  return speaking ? "talking" : "voiceover";
}

export function resolvedSpeechMode(selected: string, recommended: string): SpeechMode {
  if (selected === "talking" || selected === "voiceover" || selected === "silent") return selected;
  if (recommended === "talking" || recommended === "voiceover" || recommended === "silent") return recommended;
  return "unknown";
}

export function speechModeLine(mode: string) {
  if (mode === "talking") return "Speech mode: talking demo. The creator speaks through the discovery. A quiet beat needs a Delivery reason such as a held detail or a pause. Calm energy changes pace. It does not delete the words.";
  if (mode === "voiceover") return "Speech mode: off-screen voiceover. Keep the spoken lines. Do not put the reference speaker on camera.";
  if (mode === "silent") return "Speech mode: silent demo. Empty VO is valid. Delivery must say what the quiet beat shows.";
  return "Speech mode: unknown. Analysis did not establish talking, voiceover, or silent. Do not invent the mode, and do not fill the ad with empty VO by default.";
}

export function resolveHookApproach(hook: WizardHook, input: { speechMode: string; action: string }) {
  if (hook !== "auto") {
    const named = WIZARD_HOOKS.find((row) => row.id === hook);
    return { id: hook, label: named?.label || hook, reason: HOOK_LINE[hook] };
  }
  if (input.speechMode === "silent") {
    return { id: "auto" as const, label: "Auto · held detail", reason: "Auto uses a held product detail because the reference reads as a silent demo." };
  }
  if (/\b(pad|texture|tekstur|label|side|dropper|jar)\b/i.test(input.action)) {
    return { id: "auto" as const, label: "Auto · visible detail", reason: "Auto opens on one visible product detail. The short product name comes later, not as the full catalog title." };
  }
  return { id: "auto" as const, label: "Auto · question", reason: "Auto opens with one question a buyer can answer from a confirmed fact." };
}

export function dialogIssues(dialog: string, durationSec: number, speechMode = "") {
  const text = dialog.replace(/\r\n/g, "\n").trim();
  const issues: string[] = [];
  if (!text) issues.push("Dialog is empty.");
  if (text.length > WIZARD_SCRIPT_LIMIT) issues.push(`Dialog is over ${WIZARD_SCRIPT_LIMIT} characters.`);
  const beats = [...text.matchAll(BEAT)];
  if (beats.length < 2) issues.push("Script needs timed action beats.");
  else {
    const end = Math.max(...beats.map((row) => Number(row[2])));
    if (end < durationSec - 1.5 || end > durationSec + 1.5) issues.push(`Script ends near ${end}s. This ad is ${durationSec}s.`);
  }
  const spoken = [...text.matchAll(/(?:Spoken|VO):\s*"([^"]*)"/g)].map((row) => row[1].trim()).filter(Boolean);
  if (spoken.some((line) => STARTS_WITH_I.test(line))) issues.push("Dialog starts with I.");
  if (spoken.some((line) => TESTIMONIAL.test(line))) issues.push("Dialog uses a source testimonial or a skin-result claim.");
  if (PRICE.test(text)) issues.push("Dialog names a price.");
  const speech = spoken.join(" ");
  if (speech) {
    const sec = estimateSpeechSec(speech, "CREATOR_SPEAKS");
    if (sec > durationSec) issues.push(`Dialog is about ${sec}s. This ad is ${durationSec}s.`);
  }
  if (speechMode === "talking" && beats.length >= 2) {
    const parsed = parseScriptBeats(text);
    const spokenCount = parsed.filter((beat) => beat.spoken.trim()).length;
    const quietWithoutReason = parsed.filter((beat) => !beat.spoken.trim() && !/\b(silent|pause|held|quiet|senyap|jeda)\b/i.test(beat.delivery)).length;
    if (spokenCount < 2 && quietWithoutReason > 0) {
      issues.push("A talking demo needs spoken lines across the discovery, or an explicit silence reason on each quiet beat.");
    }
  }
  return issues;
}

export function dialogUserPrompt(input: {
  name: string;
  market: string;
  locale: string;
  hook: WizardHook;
  durationSec: number;
  action: string;
  order: string;
  actionPlan: string;
  style: string;
  persona: string;
  dialect: string;
  referenceEvidence: string;
  speechMode?: string;
  recommendedSpeechMode?: string;
  facts: { id: string; statement: string }[];
  referenceLines: string[];
}) {
  return [
    `target_duration_seconds: ${input.durationSec}`,
    `The chosen length is ${input.durationSec} seconds. That is the finished video, including pauses, demonstration, and the ending. Write the video-generation script for exactly that length.`,
    `Recompose the story for this length. Do not speed up the speech, stretch a shorter script, or cut the ending off a longer one.`,
    `Product to show and name: ${spokenProductName(input.name)}. Do not recite a marketplace listing title or list every feature.`,
    `Market ${input.market}. VO language ${input.locale}. Dialect: ${input.dialect || "not specified"}. Market does not decide the language. The locale does.`,
    `Speaking persona: ${input.persona || "not specified"}. Do not infer the persona from skin tone or gender. Emotion is separate from speaking energy.`,
    speechModeLine(resolvedSpeechMode(input.speechMode || "", input.recommendedSpeechMode || "")),
    `Template order: ${input.order}`,
    `Reference evidence:\n${input.referenceEvidence}`,
    `Reference motion. Do not copy the reference person, the reference product, logos, or burned-in words: ${input.action}`,
    `Product action plan: ${input.actionPlan}`,
    `Follow from the reference: ${input.style}`,
    resolveHookApproach(input.hook, { speechMode: resolvedSpeechMode(input.speechMode || "", input.recommendedSpeechMode || ""), action: input.action }).reason,
    `Each beat is one line. Visual is the physical action. Shot is the framing. Gaze is where the creator looks. VO is the spoken line, or VO: "" when silent. Delivery is pace, expression, and the reason for a pause.`,
    `Example: 0.0-4.0s Visual: brings one pad into view. Shot: close phone frame. Gaze: lens, then the pad. VO: "words" Delivery: friendly, then a short pause.`,
    `Beats cover 0.0 through ${input.durationSec}.0 with no gap and no overlap. VO across the ad stays under about ${wordBudget(input.durationSec)} words.`,
    "A 10-second script is one compact idea. A longer script develops that idea with more visual evidence. Do not fill extra time with repeated actions and empty VO. A silent beat is allowed only when Delivery says why, such as a held product detail or a pause the reference uses.",
    "Write around one concrete situation, a clear opening, one visible product detail or demonstration, and a payoff that fits that situation.",
    "Use natural spoken language. Do not read the catalog title, list every feature, or repeat an action just to fill the duration. A silent beat is valid. Do not force a spoken line into every beat.",
    "Speak only confirmed product facts. Reference lines are style, not claims about this SKU. Do not transfer another product's claims. Do not invent personal usage, reviews, ingredients, or results.",
    "Do not start a VO line with I. No price, currency, discount, or percentage.",
    `Confirmed product facts:\n${input.facts.map((fact) => `- ${fact.statement}`).join("\n") || "- none"}`,
    `Reference lines, do not speak these as this product's result:\n${input.referenceLines.map((line) => `- ${line}`).join("\n") || "- none"}`,
    "Also write a one-paragraph brief: audience, one angle, emotion, what the viewer sees, hook, and CTA or no spoken CTA.",
    'Return ONLY JSON {"brief":string,"dialog":string}. Keep the beat line breaks inside dialog.',
  ].join("\n");
}

export function variantUserPrompt(input: {
  name: string;
  market: string;
  locale: string;
  durationSec: number;
  count: number;
  base: string;
  action: string;
  facts: { id: string; statement: string }[];
}) {
  return [
    `Product label to speak: ${spokenProductName(input.name)}. Do not recite a marketplace listing title.`,
    `Market ${input.market}. Spoken language ${input.locale}.`,
    `The reference action, keep this shape and do not copy the reference product or the reference person: ${input.action}`,
    `Write ${input.count} alternate video-generation scripts. Each uses the same beat shape as the base script, covers ${input.durationSec} seconds, and changes the spoken lines without changing the reference motion.`,
    `Do not repeat this opening VO line: ${input.base.match(/(?:Spoken|VO):\s*"([^"]*)"/)?.[1] || input.base.slice(0, 80)}`,
    "Do not start with I. No price, currency, discount, percentage, or skin-result claim.",
    `Confirmed facts, use only these: ${JSON.stringify(input.facts)}`,
    'Return ONLY JSON {"dialogs":string[]}',
  ].join("\n");
}

export function creatorStillPrompt(look: CreatorLook, market: string) {
  const parsed = parseCreatorLook(look);
  const country = COUNTRY[(market || "").toUpperCase()] || "adult appearance for the selected market";
  return [
    `Photoreal photograph of one adult ${parsed.presentation}, age range ${ageRangeLabel(parsed.age)}, ${parsed.hair}, ${parsed.skin}, wearing ${parsed.wardrobe}.`,
    `${country}. Waist-up, facing the camera, plain indoor wall, soft daylight.`,
    "Hands out of frame. No product, no bottle, no jar, no logo, no readable text, no extra people.",
    "Ordinary adult. Not a celebrity. Not a child.",
  ].join(" ");
}

export function seedancePrompt(input: { dialog: string; locale: string; ratio: WizardRatio; action: string; durationSec?: number; actionPlan?: string; camera?: boolean; editing?: boolean; voice?: string; varyCreator?: boolean; audioPolicy?: AudioPolicy }) {
  const frame = input.ratio === "9:16" ? "Vertical 9:16" : input.ratio === "1:1" ? "Square 1:1" : "Widescreen 16:9";
  return [
    "@Image1 is the selected creator. Keep that face, body, and clothes. This person is not the person in the reference video.",
    "@Image2 is the product. Use that exact product in the action. Do not redraw the label and do not use the product from the reference.",
    `Reference action: ${input.action}`,
    `${frame}. Spoken language ${input.locale}.`,
    input.voice && input.audioPolicy !== "preserve" ? `Voice style: ${input.voice}. This is a style note for new speech. It is not an Azure voice id.` : "",
    input.varyCreator ? "The operator allowed pose and expression to vary. Keep the same face." : "Use this same creator and voice in every ad. Do not vary the identity.",
    input.durationSec ? `Finished duration ${input.durationSec} seconds. Do not shorten or extend it.` : "",
    input.actionPlan ? `Product handling: ${input.actionPlan}` : "",
    input.camera === false ? "Camera may depart from the reference framing." : "Camera follows the Visual framing, angle, and movement in the script.",
    input.editing === false ? "Editing may use one continuous shot." : "Editing follows the beat cuts and transitions in the script.",
    "Follow this timed script. Visual is the scene. Only the VO lines are said. If the face is in frame, the mouth matches those words.",
    compileDialog(input.dialog.trim()),
    "No burned-in captions. No price. No shop watermark.",
  ].filter(Boolean).join("\n");
}

export function isCreatorStillUrl(url: string) {
  if (!url.startsWith("/api/media/")) return false;
  if (url.includes("/ugc-references/") || url.includes("/ugc-templates/")) return false;
  return /\.(png|jpe?g|webp)(?:\?|$)/i.test(url);
}

export type ScriptBeat = {
  start: string;
  end: string;
  visual: string;
  spoken: string;
  shot: string;
  gaze: string;
  delivery: string;
  onScreen: string;
};

const FIELD_LABELS = "Spoken|VO|Shot|Gaze|Delivery|On-screen";

function scriptField(rest: string, label: string) {
  const match = rest.match(new RegExp(`(?:^|\\s)${label}:\\s*([\\s\\S]*?)(?=\\s+(?:${FIELD_LABELS}):|$)`, "i"));
  if (!match) return "";
  const value = match[1].trim();
  const quoted = value.match(/^"([^"]*)"/);
  return (quoted ? quoted[1] : value).trim();
}

export function parseScriptBeats(dialog: string): ScriptBeat[] {
  const beats: ScriptBeat[] = [];
  for (const line of dialog.replace(/\r\n/g, "\n").split("\n")) {
    const match = line.trim().match(/^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)s\s+(?:Action|Visual):\s*(.*)$/i);
    if (!match) continue;
    const rest = match[3];
    const cut = rest.search(new RegExp(`(?:^|\\s)(?:${FIELD_LABELS}):`, "i"));
    const visual = (cut > 0 ? rest.slice(0, cut) : cut === 0 ? "" : rest).trim();
    beats.push({
      start: match[1],
      end: match[2],
      visual,
      spoken: scriptField(rest, "VO") || scriptField(rest, "Spoken"),
      shot: scriptField(rest, "Shot"),
      gaze: scriptField(rest, "Gaze"),
      delivery: scriptField(rest, "Delivery"),
      onScreen: scriptField(rest, "On-screen"),
    });
  }
  return beats;
}

export function formatScriptBeats(beats: ScriptBeat[]) {
  return beats.map((beat) => {
    const parts = [`${beat.start}-${beat.end}s Visual: ${beat.visual.trim()}`, `VO: "${beat.spoken}"`];
    if (beat.shot.trim()) parts.push(`Shot: ${beat.shot.trim()}`);
    if (beat.gaze.trim()) parts.push(`Gaze: ${beat.gaze.trim()}`);
    if (beat.delivery.trim()) parts.push(`Delivery: ${beat.delivery.trim()}`);
    if (beat.onScreen.trim()) parts.push(`On-screen: ${beat.onScreen.trim()}`);
    return parts.join(" ");
  }).join("\n");
}

export function compileDialog(dialog: string) {
  const text = dialog.replace(/\r\n/g, "\n").trim();
  if (!text) return "";
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const beats = parseScriptBeats(text);
  if (beats.length < 2 || beats.length !== lines.length) return text;
  return formatScriptBeats(beats);
}

export function spokenScript(dialog: string) {
  return parseScriptBeats(dialog).map((beat) => beat.spoken.trim()).filter(Boolean).join("\n");
}

export function plannedSpeech(dialog: string) {
  const speech = spokenScript(dialog);
  const words = speech.split(/\s+/).filter(Boolean).length;
  return { words, speechSec: speech ? estimateSpeechSec(speech, "CREATOR_SPEAKS") : 0 };
}

export type PersonaFields = {
  personaRole: string;
  personaEnergy: string;
  personaEmotion: string;
  personaDialect: string;
  personaSetting: string;
};

export type PersonaSuggestion = {
  role: string;
  energy: string;
  emotion: string;
  dialect: string;
  setting: string;
};

export function personaUserPrompt(input: { brief: string; evidence: string; locale: string; market: string; action: string }) {
  return [
    "Suggest a speaking persona for this ad.",
    "Do not mention or infer skin, gender, age, or appearance. Those traits are not evidence for language, role, or emotion.",
    `Spoken language locale already chosen by the operator: ${input.locale || "unset"}. Market ${input.market} does not choose the language.`,
    `Reference action: ${input.action || "none"}`,
    `Creative brief: ${input.brief || "none yet"}`,
    `Reference evidence:\n${input.evidence || "Reference video file: missing."}`,
    "role is a perspective such as a beauty enthusiast. energy is speaking style. emotion is the intended feeling. dialect fits the chosen locale. setting is wardrobe and place that fit the reference action.",
    'Return ONLY JSON {"role":string,"energy":string,"emotion":string,"dialect":string,"setting":string}.',
  ].join("\n");
}

export function applyPersonaSuggestions(current: PersonaFields, suggestion: PersonaSuggestion) {
  const next = { ...current };
  const filled: (keyof PersonaFields)[] = [];
  const pairs: [keyof PersonaFields, string][] = [
    ["personaRole", suggestion.role],
    ["personaEnergy", suggestion.energy],
    ["personaEmotion", suggestion.emotion],
    ["personaDialect", suggestion.dialect],
    ["personaSetting", suggestion.setting],
  ];
  for (const [key, value] of pairs) {
    const clean = value.replace(/\s+/g, " ").trim();
    if (!current[key].trim() && clean) {
      next[key] = clean;
      filled.push(key);
    }
  }
  return { next, filled };
}

export function wizardReviewPatch(current: WizardDraft, body: Record<string, unknown>, durationSec: number) {
  const dialog = String(body.dialog ?? current.dialog ?? "");
  const textChanged = (key: keyof WizardDraft) => typeof body[key] === "string" && body[key] !== (current[key] || "");
  const persona = (["personaRole", "personaEnergy", "personaEmotion", "personaDialect", "personaSetting", "voiceId"] as const).some((key) => textChanged(key));
  const locale = typeof body.locale === "string" && body.locale !== (current.locale || "");
  const hook = typeof body.hook === "string" && isWizardHook(body.hook) && body.hook !== current.hook;
  const trait = (["styleStory", "styleDelivery", "styleCamera", "styleEditing"] as const).some((key) => body[key] !== undefined && Boolean(body[key]) !== (current[key] !== false));
  const speech = typeof body.speechMode === "string" && body.speechMode !== (current.speechMode || "");
  const duration = durationSec !== draftDuration(current);
  const review = dialog.trim().length > 0 && (persona || locale || hook || trait || speech || duration);
  const clear = body.timingStale === false && !review;
  return {
    timingStale: review ? true : clear ? false : Boolean(current.timingStale),
    dialogArchive: review ? (current.dialogArchive || dialog) : (typeof body.dialogArchive === "string" ? body.dialogArchive : (current.dialogArchive || "")),
  };
}

const CREATOR_JOB_STALE_MS = 12 * 60 * 1000;

export function creatorJobView(input: { status?: string; updatedAt?: string; now?: number; stillUrl?: string }) {
  const now = input.now ?? Date.now();
  const updated = input.updatedAt ? Date.parse(input.updatedAt) : Number.NaN;
  const active = input.status === "running" || input.status === "queued";
  if (active && Number.isFinite(updated) && now - updated > CREATOR_JOB_STALE_MS) return "timed-out" as const;
  if (input.status === "queued") return "queued" as const;
  if (input.status === "running") return "generating" as const;
  if (input.status === "failed") return "failed" as const;
  if (input.status === "completed" || isCreatorStillUrl(input.stillUrl || "")) return "ready" as const;
  return "idle" as const;
}

export function reuseActiveCreatorJob(status?: string) {
  return status === "running" || status === "queued";
}

export type EvidencePiece = {
  filePresent: boolean;
  fileError?: string;
  durationSec?: number | null;
  width?: number | null;
  height?: number | null;
  cuts?: number[] | null;
  sceneError?: string | null;
  hasAudio?: boolean | null;
  meanVolumeDb?: number | null;
  maxVolumeDb?: number | null;
  segments?: { startSec: number; endSec: number; text: string }[];
  speechError?: string | null;
  frames?: { start: number; end: number; action: string }[];
  framing?: string | null;
  pacing?: string | null;
  demo?: string | null;
  visionError?: string | null;
};

function evidenceLine(label: string, value: string) {
  return `${label}: ${value}`;
}

export function formatReferenceEvidence(input: EvidencePiece) {
  if (!input.filePresent) {
    const text = [
      evidenceLine("Reference video file", "missing"),
      input.fileError || "The template clip is not on disk.",
      evidenceLine("Timestamped transcript", "not run"),
      evidenceLine("Sampled frames", "not run"),
      evidenceLine("Speaking pace", "not measured"),
      evidenceLine("Tone", "not measured. No audio-tone model ran."),
      evidenceLine("Expression", "not observed"),
      evidenceLine("Story progression", "not analyzed"),
      evidenceLine("Product reveal", "not observed"),
      evidenceLine("Framing", "not observed"),
      evidenceLine("Movement", "not observed"),
      evidenceLine("Editing rhythm", "not measured"),
      "A template name, poster, or URL is not reference evidence.",
      "Do not invent speech, shots, or product claims from this gap.",
    ].join("\n");
    return { status: "missing" as const, speechMode: "unknown" as const, text, summary: "Reference video file missing. Transcript and frames were not run." };
  }
  const segments = input.segments || [];
  let transcript = evidenceLine("Timestamped transcript", "not run");
  if (input.speechError) transcript = evidenceLine("Timestamped transcript", `failed. ${input.speechError}`);
  else if (input.hasAudio === false) transcript = evidenceLine("Timestamped transcript", "none. The file has no audio track.");
  else if (segments.length) {
    const lines = segments.slice(0, 40).map((row) => `${row.startSec.toFixed(1)}-${row.endSec.toFixed(1)}s "${row.text}"`);
    const pauses: string[] = [];
    for (let i = 1; i < segments.length; i += 1) {
      const gap = segments[i].startSec - segments[i - 1].endSec;
      if (gap >= 0.25) pauses.push(`Pause ${segments[i - 1].endSec.toFixed(1)}-${segments[i].startSec.toFixed(1)}s`);
    }
    transcript = ["Timestamped transcript:", ...lines, ...(pauses.length ? pauses : ["Pauses: none at 0.25s or longer."])].join("\n");
  } else if (input.hasAudio) transcript = evidenceLine("Timestamped transcript", "none. Speech analysis returned no words.");

  let pace = evidenceLine("Speaking pace", "not measured");
  if (segments.length) {
    const words = segments.reduce((sum, row) => sum + row.text.split(/\s+/).filter(Boolean).length, 0);
    const start = segments[0].startSec;
    const end = segments[segments.length - 1].endSec;
    const span = Math.max(0.1, end - start);
    pace = evidenceLine("Speaking pace", `${words} words from ${start.toFixed(1)}s to ${end.toFixed(1)}s, about ${(words / span).toFixed(1)} words per second.`);
  } else if (input.speechError) pace = evidenceLine("Speaking pace", `not measured. ${input.speechError}`);

  const loudness = input.meanVolumeDb == null ? "Loudness: not measured." : `Loudness: mean ${input.meanVolumeDb} dB${input.maxVolumeDb == null ? "" : `, max ${input.maxVolumeDb} dB`}.`;
  const tone = evidenceLine("Tone", "not measured. No compatible audio-tone model is configured.");
  const expression = input.pacing
    ? evidenceLine("Expression", `not labeled by a face model. Frame note: ${input.pacing}`)
    : evidenceLine("Expression", "not observed");
  const frames = input.visionError
    ? evidenceLine("Sampled frames", `failed. ${input.visionError}`)
    : (input.frames || []).length
      ? ["Sampled frames:", ...(input.frames || []).slice(0, 12).map((row) => `${row.start.toFixed(1)}-${row.end.toFixed(1)}s ${row.action}`)].join("\n")
      : evidenceLine("Sampled frames", "none. Visual analysis returned no actions.");
  const story = (input.frames || []).length
    ? evidenceLine("Story progression", (input.frames || []).slice(0, 8).map((row) => row.action).join(" Then "))
    : evidenceLine("Story progression", input.visionError ? `not analyzed. ${input.visionError}` : "not analyzed");
  const reveal = evidenceLine("Product reveal", input.demo || (input.visionError ? `not observed. ${input.visionError}` : "not observed"));
  const framing = evidenceLine("Framing", input.framing || (input.visionError ? `not observed. ${input.visionError}` : "not observed"));
  const movement = (input.frames || []).length
    ? evidenceLine("Movement", (input.frames || []).slice(0, 8).map((row) => row.action).join("; "))
    : evidenceLine("Movement", "not observed");
  const editing = input.sceneError
    ? evidenceLine("Editing rhythm", `failed. ${input.sceneError}`)
    : input.cuts
      ? evidenceLine("Editing rhythm", input.cuts.length ? `${input.cuts.length} cuts at ${input.cuts.map((time) => `${time.toFixed(1)}s`).join(", ")}` : "no cuts detected")
      : evidenceLine("Editing rhythm", "not measured");
  const speechMode = inferSpeechMode(input);
  const speechModeText = evidenceLine("Reference speech mode", speechMode === "talking" ? "talking demo" : speechMode === "voiceover" ? "off-screen voiceover" : speechMode === "silent" ? "silent demo" : "unknown");
  const failed = Boolean(input.speechError || input.visionError || input.sceneError);
  const thin = !segments.length || !(input.frames || []).length || !input.cuts;
  const status = failed ? "partial" as const : thin ? "partial" as const : "ready" as const;
  const text = [
    `Reference video file: present. ${input.width || "?"}x${input.height || "?"} , ${input.durationSec ?? "unknown"}s.`,
    transcript,
    pace,
    loudness,
    tone,
    expression,
    frames,
    story,
    reveal,
    framing,
    movement,
    editing,
    speechModeText,
    "Product claims stay in the confirmed facts. Do not treat this reference as a claim about the selected SKU.",
  ].join("\n");
  const summary = [
    status,
    input.speechError ? "transcript failed" : segments.length ? "transcript ready" : "transcript empty",
    input.visionError ? "frames failed" : (input.frames || []).length ? "frames ready" : "frames empty",
  ].join(" · ");
  return { status, speechMode, text, summary };
}

export function wizardBlockers(input: {
  templateId: string;
  templateReady: boolean;
  productImageUrl: string;
  listingReview: string;
  eligibleFactCount: number;
  dialog: string;
  durationSec: number;
  scriptForSeconds?: number;
  stillUrl: string;
  stillAspect: string;
  ratio: string;
  stillSource: WizardDraft["stillSource"];
  volume: number;
  timingStale?: boolean;
  speechMode?: string;
  scriptModelReturned?: string;
  mode?: UgcMode;
  replaceProduct?: boolean;
  replaceCreator?: boolean;
  replaceDialogue?: boolean;
  productLink?: string;
  faceInFrame?: boolean;
  sourceSeconds?: number;
  sourceReady?: boolean;
  actionFit?: "compatible" | "adapt" | "different";
  videoModel?: string;
}) {
  const issues: string[] = [];
  const editing = input.mode === "duplicate" || input.mode === "adapt";
  const duplicate = input.mode === "duplicate";
  const needsScript = scriptChangeRequired({ mode: input.mode, replaceDialogue: input.replaceDialogue });
  const needsPerson = duplicate ? false : (!input.mode || input.mode === "new" || input.replaceCreator === true);
  const needsProduct = duplicate ? false : (!input.mode || input.mode === "new" || input.replaceProduct !== false);
  if (!ugcTemplate(input.templateId)) issues.push("Pick a UGC template.");
  else if (!input.templateReady) issues.push("Upload a reference clip for this template.");
  if (editing && !input.sourceReady) issues.push("The reference video file is not available to the edit request.");
  if (editing) {
    const sourceLimit = sourceEditLimit(input.videoModel || "", input.sourceSeconds || 0);
    if (sourceLimit) issues.push(sourceLimit);
  }
  if (input.mode === "duplicate" && (input.actionFit === "adapt" || input.actionFit === "different")) {
    issues.push("Switch to Adapt UGC. This reference action does not fit the product.");
  }
  if (input.mode === "duplicate" && input.faceInFrame && !input.productImageUrl) {
    issues.push("Add the product photo. A face reference is not sent to Seedance.");
  }
  if (needsProduct && (!input.productImageUrl.startsWith("/api/media/") || input.productImageUrl.includes("/ugc-references/"))) {
    issues.push("Choose a catalog photo of this SKU.");
  }
  if (needsProduct && input.listingReview !== "REVIEWED") issues.push("Confirm this market's shop as the same physical SKU before generating.");
  if (needsScript && input.eligibleFactCount < 1) issues.push("No confirmed fact can go into the script yet.");
  if (!editing) {
    const limit = generationLimit(input.durationSec);
    if (limit) issues.push(limit);
    if (input.scriptForSeconds && input.scriptForSeconds !== input.durationSec) issues.push("The script was written for a different duration. Adapt it before generating.");
  }
  if (needsScript) issues.push(...dialogIssues(input.dialog, input.durationSec, input.speechMode || ""));
  if (needsPerson && !isCreatorStillUrl(input.stillUrl)) issues.push("Generate the person, or upload an adult photo.");
  if (needsScript && input.dialog.trim() && !input.scriptModelReturned) issues.push("This is a legacy or manual draft. Adapt it before generating.");
  if (needsScript && input.timingStale) issues.push("The script needs review before generating.");
  if (input.mode !== "duplicate" && input.stillSource === "generated" && input.stillAspect && input.stillAspect !== input.ratio) {
    issues.push("The person photo was made for a different ratio. Generate it again.");
  }
  if (clampVolume(input.volume) !== input.volume) issues.push("Volume is 1 to 10 ads.");
  return issues;
}
