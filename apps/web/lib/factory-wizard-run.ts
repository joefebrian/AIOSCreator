import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { logCloudUsage } from "./cloud-usage";
import { factoryOpenRouterConfig } from "./providers";
import { clipById, templateClipPath } from "./factory-template-clips";
import { byteplusDreaminaVideo } from "./byteplus-dreamina";
import { getHiggsfieldAccount } from "./api-providers";
import { higgsfieldGenjutsuMotion } from "./higgsfield";
import { presentFact } from "./fact-evidence";
import { narrationVoice } from "./factory-voice";
import { buildReferenceEvidence, readStoredBrief, writeStoredBrief } from "./factory-wizard-evidence";
import {
  applyPersonaSuggestions,
  asDuration,
  asRatio,
  blueprintLockText,
  blueprintScriptIssues,
  cleanMarketPack,
  countryBranch,
  countryPackIssues,
  clipJobCount,
  creatorStillPrompt,
  descriptionFromFacts,
  dialogIssues,
  dialogUserPrompt,
  acceptReferenceBrief,
  duplicateEditPrompt,
  duplicateLockText,
  editPrompt,
  markProductTouch,
  scriptChangeRequired,
  draftDuration,
  isCreatorStillUrl,
  isWizardHook,
  dreaminaModel,
  personaUserPrompt,
  productActionPlan,
  scriptWriterRequest,
  sameScriptModel,
  referenceAction,
  resolvedSpeechMode,
  reuseActiveCreatorJob,
  seedancePrompt,
  ugcTemplate,
  spokenProductName,
  variantUserPrompt,
  wizardBlockers,
  wizardCostUsd,
  type PersonaSuggestion,
  type WizardDraft,
  type WizardHook,
} from "./factory-wizard";
import { patchWizardDraft } from "./factory-wizard-store";
import { waitForGpuIdle } from "./gpu-gate";
import { parseImageAspect, sizeForAspect } from "./image-aspect";
import { factoryScriptLlm, llmClient } from "./llm";
import { menuAsset } from "./media-menu";
import { dataRoot, mediaUrlToPath } from "./paths";
import { skuIdentityUrl } from "./product-import";
import { getProduct, listProducts } from "./products";
import { catalogDisplayName, readSharedCatalog } from "./shared-catalog";
import { assertSpendAllowed, SpendCapError } from "./spend-cap";
import { generateStill } from "./stills";
import { getJob, insertJob, updateJob, type Job } from "./store";
import { parseCreatorLook } from "./factory-native-audio";
import { FACTORY_V2_MARKETS } from "./ugc-factory-v2";

export type WizardImage = { url: string; role: string };
export type WizardFact = { id: string; statement: string; source: string };
export type WizardListing = { id: string; marketplace: string; variantReview: string; sourceUrl: string };

export type WizardSheet = {
  skuId: string;
  name: string;
  spokenName: string;
  market: string;
  locale: string;
  locales: string[];
  images: WizardImage[];
  facts: WizardFact[];
  withheld: number;
  description: string;
  referenceLines: string[];
  listings: WizardListing[];
};

export function listWizardProducts() {
  return listProducts()
    .slice(0, 200)
    .map((product) => ({
      id: product.id,
      title: product.title,
      image: skuIdentityUrl(product) || (product.images || []).find((url) => url.startsWith("/api/media/") && !url.includes("/ugc-references/")) || "",
    }));
}

export function wizardMarkets() {
  return FACTORY_V2_MARKETS.map((row) => ({ id: row.id, label: row.label, locales: [...row.locales], currency: row.currency }));
}

function plates(product: NonNullable<ReturnType<typeof getProduct>>): WizardImage[] {
  const images = product.images || [];
  const roles = product.imageRoles || [];
  const rows = images
    .map((url, index) => ({ url, role: roles[index] || "other" }))
    .filter((row) => row.url.startsWith("/api/media/") && !row.url.includes("/ugc-references/") && !row.url.includes("/characters/"));
  const rank: Record<string, number> = { identity: 0, packaging: 1, detail: 2, usage: 3, other: 4 };
  return rows.sort((a, b) => (rank[a.role] ?? 9) - (rank[b.role] ?? 9));
}

export function loadWizardSheet(catalogProductId: string, market: string, locale: string): WizardSheet {
  const product = getProduct(catalogProductId);
  if (!product) throw new Error("Choose a catalog product.");
  const catalog = readSharedCatalog();
  const link = catalog.legacy.find((row) => row.productId === product.id);
  if (!link) throw new Error("This product is not in the shared catalog yet.");
  const marketRow = FACTORY_V2_MARKETS.find((row) => row.id === market);
  if (!marketRow) throw new Error("Choose a market.");
  const locales: string[] = [...marketRow.locales];
  const pickedLocale = locales.includes(locale) ? locale : locales[0];
  const facts = catalog.facts.filter((row) => row.skuId === link.skuId);
  const listing = facts.flatMap((row) => {
    const view = presentFact(row);
    if (!view.eligible || view.source !== "listing" || row.provenance?.referenceId || row.kind === "REFERENCE") return [];
    return [{ id: row.id, statement: row.statement, source: view.sourceLabel }];
  });
  const fromVideo = facts.flatMap((row) => {
    if (row.state === "REJECTED" || row.state === "CONFLICTED") return [];
    if (!row.provenance?.referenceId && row.kind !== "REFERENCE") return [];
    const statement = row.statement.replace(/\s+/g, " ").trim();
    if (!statement || listing.some((item) => item.statement === statement)) return [];
    return [{ id: row.id, statement, source: "UGC" }];
  });
  const eligible = [...listing, ...fromVideo];
  const name = catalogDisplayName(product.id, market, pickedLocale) || product.title;
  return {
    skuId: link.skuId,
    name,
    spokenName: spokenProductName(name),
    market,
    locale: pickedLocale,
    locales,
    images: plates(product),
    facts: eligible,
    withheld: facts.length - eligible.length,
    description: descriptionFromFacts(listing),
    referenceLines: fromVideo.map((row) => row.statement),
    listings: catalog.listings
      .filter((row) => row.skuId === link.skuId && row.market === market)
      .map((row) => ({ id: row.id, marketplace: row.marketplace, variantReview: row.variantReview, sourceUrl: row.sourceUrl })),
  };
}

export function marketReadiness(catalogProductId: string) {
  return FACTORY_V2_MARKETS.map((market) => {
    try {
      const sheet = loadWizardSheet(catalogProductId, market.id, market.locales[0]);
      const listing = sheet.listings[0];
      const facts = sheet.facts.filter((row) => row.source !== "UGC").length;
      if (!listing) return { market: market.id, label: market.label, locale: sheet.locale, ready: false, reason: `${market.id} has no shop on this SKU.` };
      if (listing.variantReview !== "REVIEWED") return { market: market.id, label: market.label, locale: sheet.locale, ready: false, reason: `${market.id} shop is not confirmed as the same SKU.` };
      if (facts < 1) return { market: market.id, label: market.label, locale: sheet.locale, ready: false, reason: `${market.id} has no confirmed listing fact.` };
      return { market: market.id, label: market.label, locale: sheet.locale, ready: true, reason: "" };
    } catch (err) {
      return { market: market.id, label: market.label, locale: market.locales[0], ready: false, reason: err instanceof Error ? err.message : `${market.id} is not ready.` };
    }
  });
}

function parseAstra(raw: string) {
  const text = raw.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```$/i, "").trim();
  return JSON.parse(text) as { dialog?: unknown; dialogs?: unknown };
}

async function astraText(user: string, writer = "gpt-6-astra") {
  const request = scriptWriterRequest(writer);
  const cfg = factoryScriptLlm(request.model);
  if (!cfg.apiKey) throw new Error("Factory script key missing. Astra and Sol are unavailable.");
  if (cfg.model !== request.model) {
    throw new Error(`Script writer ${request.model} was requested. The configured call would use ${cfg.model}. No fallback was made.`);
  }
  assertSpendAllowed({ model: cfg.model, tokens: 2500 });
  const client = llmClient(cfg);
  const started = Date.now();
  try {
    const completion = await client.chat.completions.create({
      model: cfg.model,
      reasoning_effort: request.reasoning_effort,
      messages: [
        { role: "system", content: "You write a UGC video script from confirmed product facts and the supplied reference evidence. Return JSON only. You do not generate a photo or a video." },
        { role: "user", content: user },
      ],
    });
    const usage = completion.usage;
    const inputTokens = usage?.prompt_tokens || 0;
    const outputTokens = usage?.completion_tokens || 0;
    logCloudUsage({
      at: new Date().toISOString(),
      accountId: "Script_UGC",
      providerId: "openai",
      model: "Script_UGC",
      ok: true,
      ms: Date.now() - started,
      baseURL: cfg.baseURL,
      kind: "Script_UGC",
      tokens: inputTokens + outputTokens,
      units: inputTokens + outputTokens,
      unit: "token",
      actualUsd: Math.round(((inputTokens / 1_000_000) * 10 + (outputTokens / 1_000_000) * 50) * 1_000_000) / 1_000_000,
    });
    const returned = completion.model || cfg.model;
    if (!sameScriptModel(cfg.model, returned)) {
      throw new Error(`Script writer ${cfg.model} was requested. The provider returned ${returned}. No fallback was used.`);
    }
    return { text: (completion.choices[0]?.message?.content || "").trim(), model: returned, requestId: completion.id || "" };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Astra did not return a dialog.";
    logCloudUsage({
      at: new Date().toISOString(),
      accountId: "Script_UGC",
      providerId: "openai",
      model: "Script_UGC",
      ok: false,
      ms: Date.now() - started,
      baseURL: cfg.baseURL,
      kind: "Script_UGC",
      tokens: 0,
      units: 0,
      unit: "token",
      error: message.slice(0, 160),
    });
    throw err;
  }
}

const FLASH_MODEL = "deepseek/deepseek-v4-flash";

export async function readDuplicateReference(referenceId: string) {
  const evidence = await buildReferenceEvidence(referenceId);
  const video = templateClipPath(referenceId);
  const stat = video && fs.existsSync(video) ? fs.statSync(video) : null;
  if (stat) {
    const stored = readStoredBrief(referenceId, stat.size, stat.mtimeMs);
    if (stored) return { ...evidence, brief: stored, cached: true as const };
  }
  let raw = "{}";
  let model = "evidence-only";
  const cfg = factoryOpenRouterConfig();
  if (cfg.apiKey && stat && evidence.status !== "failed") {
    assertSpendAllowed({ model: FLASH_MODEL, tokens: 1500 });
    const client = llmClient({ apiKey: cfg.apiKey, baseURL: cfg.baseURL, model: FLASH_MODEL, headers: cfg.headers, source: "settings", name: "DeepSeek Flash" });
    const started = Date.now();
    try {
      const completion = await client.chat.completions.create({
        model: FLASH_MODEL,
        temperature: 0.1,
        max_tokens: 400,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: "Summarize this UGC reference from the evidence. Return JSON only: {\"productName\":\"\",\"productLinks\":[],\"message\":\"\"}. Use only the evidence. Do not invent a product, a claim, or a URL. A productLinks entry must be copied exactly from the evidence. message is the spoken offer in one or two sentences, or empty when the video is silent. productName is the product named in the video, or empty." },
          { role: "user", content: evidence.text.slice(0, 8000) },
        ],
      });
      raw = (completion.choices[0]?.message?.content || "{}").trim();
      model = FLASH_MODEL;
      const tokens = (completion.usage?.prompt_tokens || 0) + (completion.usage?.completion_tokens || 0);
      logCloudUsage({
        at: new Date().toISOString(),
        accountId: "factory-openrouter",
        providerId: "openrouter",
        model: FLASH_MODEL,
        ok: true,
        ms: Date.now() - started,
        baseURL: cfg.baseURL,
        kind: "ugc-reference-brief",
        tokens,
        units: tokens,
        unit: "token",
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "DeepSeek Flash did not return a summary.";
      logCloudUsage({
        at: new Date().toISOString(),
        accountId: "factory-openrouter",
        providerId: "openrouter",
        model: FLASH_MODEL,
        ok: false,
        ms: Date.now() - started,
        baseURL: cfg.baseURL,
        kind: "ugc-reference-brief",
        tokens: 0,
        units: 0,
        unit: "token",
        error: message.replace(/sk-[A-Za-z0-9_-]+/g, "sk-…").slice(0, 160),
      });
      model = "evidence-only";
    }
  }
  const brief = acceptReferenceBrief(raw, evidence.text, model);
  if (stat) writeStoredBrief(referenceId, stat.size, stat.mtimeMs, brief);
  return { ...evidence, brief, cached: false as const };
}

function draftAction(draft: Pick<WizardDraft, "templateId" | "referenceId">) {
  const template = ugcTemplate(draft.templateId);
  if (!template) throw new Error("Pick a UGC template.");
  const clip = clipById(draft.referenceId);
  if (!clip || clip.templateId !== template.id) throw new Error("Pick a reference clip.");
  return referenceAction(template, clip.note);
}

function revisionScope(label: string) {
  if (label === "More natural") return "Rewrite only the VO lines so they sound spoken, with believable pace. Keep timestamps, Visual lines, and facts.";
  if (label === "Match reference delivery") return "Rewrite Delivery so pace, tone, pauses, and expression follow the reference. Keep Visual actions and facts.";
  if (label === "Rewrite opening") return "Rewrite only the first beat: its hook, Visual, VO, and Delivery. Copy every later beat unchanged.";
  if (label === "Softer CTA") return "Soften a spoken call to action in the last beat. If there is no spoken CTA, do not add one. Copy earlier beats unchanged.";
  return `Change only this: ${label}.`;
}

export async function writeWizardDialog(input: {
  catalogProductId: string;
  market: string;
  locale: string;
  hook: string;
  durationSec: number;
  templateId: string;
  referenceId: string;
  style?: string;
  revision?: string;
  previous?: string;
  writer?: string;
  persona?: string;
  dialect?: string;
  referenceEvidence?: string;
  speechMode?: string;
  recommendedSpeechMode?: string;
}) {
  if (!isWizardHook(input.hook)) throw new Error("Choose a hook.");
  const action = draftAction(input);
  const durationSec = asDuration(input.durationSec);
  const sheet = loadWizardSheet(input.catalogProductId, input.market, input.locale);
  const listingFacts = sheet.facts.filter((row) => row.source !== "UGC");
  if (!listingFacts.length) throw new Error("No confirmed product fact can go into the script yet.");
  const plan = productActionPlan(action, listingFacts.map((row) => row.statement));
  const prompt = [
    dialogUserPrompt({
      name: sheet.name,
      market: sheet.market,
      locale: sheet.locale,
      hook: input.hook,
      durationSec,
      action,
      order: ugcTemplate(input.templateId)?.blurb || "",
      actionPlan: `${plan.fit}. ${plan.reason} ${plan.plan}`,
      style: input.style || "storytelling, delivery, camera, and editing rhythm",
      persona: input.persona || "",
      dialect: input.dialect || "",
      speechMode: input.speechMode || "",
      recommendedSpeechMode: input.recommendedSpeechMode || "",
      referenceEvidence: input.referenceEvidence || "Timestamped transcript: not run. Sampled frames: not run. Do not invent speech or shots.",
      facts: listingFacts,
      referenceLines: sheet.facts.filter((row) => row.source === "UGC").map((row) => row.statement),
    }),
    input.revision ? `Revision: ${revisionScope(input.revision)} Keep the same facts, the same ${durationSec} second length, and copy every beat outside that scope unchanged.` : "",
    input.previous ? `Current script:\n${input.previous}` : "",
  ].filter(Boolean).join("\n\n");
  let dialog = "";
  let issues: string[] = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    const reply = await astraText(attempt === 0 ? prompt : `${prompt}\n\nRewrite. The previous line was refused: ${issues[0]}`, input.writer);
    const raw = reply.text;
    let parsed: { dialog?: unknown; brief?: unknown };
    try {
      parsed = parseAstra(raw);
    } catch {
      issues = ["Astra returned an unreadable dialog."];
      continue;
    }
    dialog = String(parsed.dialog || "").replace(/\r\n/g, "\n").trim();
    const mode = resolvedSpeechMode(input.speechMode || "", input.recommendedSpeechMode || "");
    issues = dialogIssues(dialog, durationSec, mode);
    if (!issues.length) return { dialog, brief: String(parsed.brief || "").trim(), model: reply.model, requestId: reply.requestId, actionFit: plan.fit, actionPlan: plan.plan, description: sheet.description, locale: sheet.locale, facts: sheet.facts };
  }
  throw new Error(issues[0] || "Astra did not return a usable dialog.");
}

async function alternateDialogs(input: {
  sheet: WizardSheet;
  hook: WizardHook;
  durationSec: number;
  count: number;
  base: string;
  action: string;
  writer?: string;
}) {
  if (input.count < 1) return [];
  const reply = await astraText(variantUserPrompt({
    name: input.sheet.name,
    market: input.sheet.market,
    locale: input.sheet.locale,
    durationSec: input.durationSec,
    count: input.count,
    base: input.base,
    action: input.action,
    facts: input.sheet.facts,
  }), input.writer);
  let parsed: { dialogs?: unknown };
  try {
    parsed = parseAstra(reply.text);
  } catch {
    throw new Error("Astra returned unreadable variants. No video was started.");
  }
  const rows = Array.isArray(parsed.dialogs) ? parsed.dialogs.map((row) => String(row || "").replace(/\r\n/g, "\n").trim()) : [];
  if (rows.length < input.count) throw new Error("Astra did not return enough variants. No video was started.");
  const dialogs = rows.slice(0, input.count);
  for (const dialog of dialogs) {
    const issues = dialogIssues(dialog, input.durationSec);
    if (issues.length) throw new Error(`${issues[0]} No video was started.`);
  }
  return dialogs;
}

function mediaOnDisk(url: string) {
  if (!url.startsWith("/api/media/")) return "";
  const file = mediaUrlToPath(url);
  return file && fs.existsSync(file) ? file : "";
}

function personFile(url: string) {
  if (!isCreatorStillUrl(url)) return "";
  return mediaOnDisk(url);
}

function productFile(url: string) {
  if (!url.startsWith("/api/media/") || url.includes("/ugc-references/") || url.includes("/characters/") || url.includes("/ugc-templates/")) return "";
  return mediaOnDisk(url);
}

function voiceLine(voice: string, wantsVoice: boolean) {
  if (!wantsVoice) return "Do not add a new voice.";
  if (!voice) return "";
  return `Voice style: ${voice}. The same name is reused for every take in this market. Matching the source voice is not required.`;
}

function openJob(input: { prompt: string; model: string; provider: string; kind: Job["kind"]; productId?: string }): Job {
  const now = new Date().toISOString();
  const job: Job = {
    id: randomUUID(),
    module: "production",
    kind: input.kind,
    input: input.prompt,
    status: "running",
    createdAt: now,
    updatedAt: now,
    model: input.model,
    provider: input.provider,
    productId: input.productId,
    source: "ugc-factory",
  };
  insertJob(job);
  return job;
}

export function beginCreatorStill(draft: WizardDraft) {
  const look = parseCreatorLook(draft.look);
  const ratio = asRatio(draft.ratio);
  const existing = draft.stillJobId ? getJob(draft.stillJobId) : undefined;
  if (existing && reuseActiveCreatorJob(existing.status)) {
    return { job: existing, prompt: existing.input, ratio, draft, reused: true };
  }
  const prompt = creatorStillPrompt(look, draft.market);
  const job = openJob({ prompt, model: "qwen-image-2.1", provider: "comfy", kind: "image", productId: draft.catalogProductId });
  const saved = patchWizardDraft(draft.id, { stillJobId: job.id, stillUrl: "", stillError: "", stillAspect: "", stillSource: "", creatorMode: "generate", look });
  return { job, prompt, ratio, draft: saved, reused: false };
}

export async function renderCreatorStill(jobId: string, draftId: string, prompt: string, ratio: string) {
  try {
    await waitForGpuIdle({ jobId, onWait: (msg) => updateJob(jobId, { progress: msg }) });
    const aspect = parseImageAspect(ratio);
    const canvas = sizeForAspect(aspect);
    const { buffer } = await generateStill(prompt, undefined, "qwen-image-2.1", {
      width: canvas.width,
      height: canvas.height,
      aspect,
    });
    const asset = menuAsset("ugc-factory", jobId, "png");
    fs.writeFileSync(asset.path, buffer);
    updateJob(jobId, { status: "completed", progress: undefined, mediaPath: asset.path, mediaUrl: asset.url });
    patchWizardDraft(draftId, { stillUrl: asset.url, stillAspect: ratio, stillSource: "generated", stillError: "" });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    updateJob(jobId, { status: "failed", error: message });
    patchWizardDraft(draftId, { stillError: message });
  }
}

export async function beginWizardClips(draft: WizardDraft) {
  const durationSec = draftDuration(draft);
  const ratio = asRatio(draft.ratio);
  const volume = draft.volume;
  const template = ugcTemplate(draft.templateId);
  if (!template) throw new Error("Pick a UGC template.");
  const action = draftAction(draft);
  const templateReady = true;
  const mode = draft.ugcMode || "duplicate";
  const duplicate = mode === "duplicate";
  const sheet = duplicate ? null : loadWizardSheet(draft.catalogProductId, draft.market, draft.locale);
  const listing = sheet?.listings.find((row) => row.id === draft.listingId) || sheet?.listings[0];
  if (sheet && !sheet.images.some((row) => row.url === draft.productImageUrl)) throw new Error("That photo is not on this SKU.");
  const market = sheet?.market || draft.market || "MY";
  const locale = sheet?.locale || draft.locale || "en-MY";
  const faceInFrame = duplicate && template.face === "in-frame";
  const needsScript = scriptChangeRequired({ mode, replaceDialogue: draft.replaceDialogue });
  const needsPerson = duplicate ? false : mode === "new" || draft.replaceCreator === true;
  const needsProduct = faceInFrame || (!duplicate && (mode === "new" || draft.replaceProduct !== false));
  const person = needsPerson || duplicate ? personFile(draft.stillUrl) : "";
  const product = needsProduct ? productFile(draft.productImageUrl) : "";
  const sourceVideo = templateClipPath(draft.referenceId);
  const sourceReady = Boolean(sourceVideo && fs.existsSync(sourceVideo));
  const sourceSeconds = clipById(draft.referenceId)?.seconds || 0;
  const listingFacts = (sheet?.facts || []).filter((row) => row.source !== "UGC").map((row) => row.statement);
  const fit = duplicate
    ? { fit: "compatible" as const, reason: "Duplicate keeps the product in the reference.", plan: "Follow the reference motion. Keep the same product in frame." }
    : productActionPlan(action, listingFacts);
  if (duplicate && !person) throw new Error("Add a person photo. Genjutsu uses it as the new avatar. No video was started.");
  if (duplicate && !sourceReady) throw new Error("The reference video is not on disk. No video was started.");
  if (needsPerson && !person) throw new Error("The person photo is not on disk.");
  if (needsProduct && !product) throw new Error("The product photo is not on disk.");
  const blockers = wizardBlockers({
    templateId: template.id,
    templateReady,
    productImageUrl: draft.productImageUrl,
    listingReview: listing?.variantReview || "",
    eligibleFactCount: listingFacts.length,
    productLink: draft.productLink,
    faceInFrame,
    speechMode: resolvedSpeechMode(draft.speechMode, draft.referenceSpeechMode),
    scriptModelReturned: draft.scriptModelReturned,
    dialog: draft.dialog,
    durationSec,
    scriptForSeconds: draft.scriptForSeconds,
    stillUrl: draft.stillUrl,
    stillAspect: draft.stillAspect,
    ratio,
    stillSource: draft.stillSource,
    volume,
    timingStale: draft.timingStale,
    mode,
    replaceProduct: draft.replaceProduct,
    replaceCreator: draft.replaceCreator,
    replaceDialogue: draft.replaceDialogue,
    sourceSeconds,
    sourceReady,
    actionFit: fit.fit,
    videoModel: draft.videoModel,
  });
  if (blockers.length) throw new Error(blockers[0]);
  const requested = duplicate ? [] : cleanMarketPack(draft.marketPack, draft.market);
  if (mode === "new" && requested.length) throw new Error("Country versions clone the reference. Switch to Duplicate or Adapt. No video was started.");
  const pack = requested;
  const readiness = pack.length ? marketReadiness(draft.catalogProductId) : [];
  const countryIssues = countryPackIssues({
    mode,
    rows: pack.map((row) => {
      const status = readiness.find((item) => item.market === row.market);
      return { market: row.market, ready: Boolean(status?.ready), reason: status?.reason || `${row.market} is not ready.` };
    }),
  });
  if (countryIssues.length) throw new Error(countryIssues[0]);
  const editing = mode === "duplicate" || mode === "adapt";
  const evidence = mode === "adapt" ? await buildReferenceEvidence(draft.referenceId || "") : null;
  const speechMode = evidence
    ? evidence.speechMode
    : duplicate
      ? (draft.speechMode === "silent" ? "silent" : "talking")
      : resolvedSpeechMode(draft.speechMode, draft.referenceSpeechMode);
  if (pack.length && speechMode === "unknown") throw new Error("The reference speech mode is unknown. Measure the reference before a country version. No video was started.");
  const beats = markProductTouch(evidence?.beats || [], fit.fit);
  const silent = speechMode === "silent";
  const newAudio = duplicate ? !silent : mode === "new" || draft.audioPolicy !== "preserve" || draft.replaceDialogue === true;
  const voice = newAudio && !silent ? (draft.voiceId || narrationVoice(locale, market)) : "";
  const editSeconds = mode === "new" ? durationSec : sourceSeconds;
  const lock = duplicate
    ? duplicateLockText(beats, market, silent ? "keep" : "translate")
    : editing ? blueprintLockText(beats, fit.plan, newAudio ? "replace" : "keep") : "";
  function duplicatePrompt(market: string, locale: string, spokenVoice: string, take = 1, takes = 1) {
    return [duplicateEditPrompt({
      locale,
      market,
      silent,
      blueprint: duplicateLockText(beats, market, silent ? "keep" : "translate"),
      take,
      takes,
      productLink: draft.productLink,
      faceInFrame,
      action: faceInFrame && template ? template.blurb : action,
    }), voiceLine(spokenVoice, !silent)].filter(Boolean).join("\n");
  }
  if (needsScript && editing) {
    const scriptIssues = blueprintScriptIssues({
      dialog: draft.dialog,
      durationSec: editSeconds,
      beats,
      facts: listingFacts,
      sourceSpeech: beats.map((beat) => beat.speech),
      speechMode,
    });
    if (scriptIssues.length) throw new Error(`${scriptIssues[0]} No video was started.`);
  }
  const base = mode === "new"
    ? draft.dialog.trim()
    : duplicate
      ? duplicatePrompt(market, locale, voice, 1, volume)
      : [editPrompt({
      replaceProduct: draft.replaceProduct !== false,
      replaceCreator: draft.replaceCreator === true,
      replaceDialogue: draft.replaceDialogue === true,
      audioPolicy: newAudio ? "replace" : "preserve",
      captionPolicy: draft.captionPolicy || "keep",
      actionPlan: fit.plan,
      dialog: draft.dialog,
      locale,
      blueprint: lock,
    }), voiceLine(voice, newAudio && !silent)].filter(Boolean).join("\n");
  const prompts: { dialog: string; locale: string; voice: string; generateAudio: boolean }[] = [];
  prompts.push({ dialog: base, locale, voice, generateAudio: newAudio && !silent });
  if (volume > 1 && needsScript && mode === "new" && sheet) {
    const alternates = await alternateDialogs({
      sheet,
      hook: draft.hook,
      durationSec,
      count: volume - 1,
      base: prompts[0].dialog,
      action,
      writer: draft.scriptWriter,
    });
    for (const dialog of alternates) prompts.push({ dialog, locale, voice, generateAudio: prompts[0].generateAudio });
  } else if (volume > 1 && duplicate) {
    prompts.length = 0;
    for (let take = 1; take <= volume; take += 1) {
      prompts.push({ dialog: duplicatePrompt(market, locale, voice, take, volume), locale, voice, generateAudio: !silent });
    }
  } else if (volume > 1) {
    while (prompts.length < volume) prompts.push({ ...prompts[0] });
  }
  for (const row of pack) {
    if (duplicate) {
      const countryVoice = silent ? "" : narrationVoice(row.locale, row.market);
      prompts.push({
        dialog: duplicatePrompt(row.market, row.locale, countryVoice),
        locale: row.locale,
        voice: countryVoice,
        generateAudio: !silent,
      });
      continue;
    }
    const branch = countryBranch(row.market, row.locale, speechMode);
    const countrySheet = loadWizardSheet(draft.catalogProductId, row.market, row.locale);
    const countryFacts = countrySheet.facts.filter((fact) => fact.source !== "UGC");
    const countryVoice = branch.wantsVoice ? narrationVoice(countrySheet.locale, countrySheet.market) : "";
    let dialog = "";
    if (branch.replaceDialogue) {
      const written = await writeWizardDialog({
        catalogProductId: draft.catalogProductId,
        market: row.market,
        locale: countrySheet.locale,
        hook: draft.hook,
        durationSec: editSeconds,
        templateId: draft.templateId,
        referenceId: draft.referenceId || "",
        style: "storytelling, delivery, camera, and editing rhythm",
        writer: draft.scriptWriter,
        persona: [draft.personaRole, draft.personaEnergy, draft.personaEmotion, draft.personaSetting].filter(Boolean).join(". "),
        dialect: draft.personaDialect || "",
        speechMode: speechMode === "unknown" ? "" : speechMode,
        recommendedSpeechMode: speechMode,
        referenceEvidence: [evidence?.text || "", lock].filter(Boolean).join("\n"),
      });
      const scriptIssues = blueprintScriptIssues({
        dialog: written.dialog,
        durationSec: editSeconds,
        beats,
        facts: countryFacts.map((fact) => fact.statement),
        sourceSpeech: beats.map((beat) => beat.speech),
        speechMode,
      });
      if (scriptIssues.length) throw new Error(`${row.market}: ${scriptIssues[0]} No video was started.`);
      dialog = written.dialog;
    }
    prompts.push({
      dialog: [editPrompt({
        replaceProduct: true,
        replaceCreator: draft.replaceCreator === true,
        replaceDialogue: branch.replaceDialogue,
        audioPolicy: branch.audioPolicy,
        captionPolicy: branch.captionPolicy,
        actionPlan: fit.plan,
        dialog,
        locale: countrySheet.locale,
        blueprint: blueprintLockText(beats, fit.plan, branch.wantsVoice ? "replace" : "keep"),
      }), voiceLine(countryVoice, branch.wantsVoice)].filter(Boolean).join("\n"),
      locale: countrySheet.locale,
      voice: countryVoice,
      generateAudio: branch.wantsVoice,
    });
  }
  const jobCount = clipJobCount(volume, pack.length);
  assertSpendAllowed({ model: "seedance-2-5", durationSec: editSeconds * jobCount });
  const jobs = prompts.map((row) => openJob({
    prompt: mode === "new" ? seedancePrompt({
      dialog: row.dialog,
      locale: row.locale,
      ratio,
      action: `${action} ${fit.plan}`,
      durationSec: editSeconds,
      actionPlan: fit.plan,
      camera: draft.styleCamera !== false,
      editing: draft.styleEditing !== false,
      voice: row.voice,
      varyCreator: draft.varyCreator === true,
      audioPolicy: "replace",
    }) : row.dialog,
    model: dreaminaModel(draft.videoModel || ""),
    provider: "byteplus",
    kind: "motion",
    productId: draft.catalogProductId,
  }));
  const saved = patchWizardDraft(draft.id, { clipJobIds: jobs.map((job) => job.id), clipError: "", locale, blueprintBeats: beats });
  return {
    draft: saved,
    jobs: jobs.map((job, index) => ({ id: job.id, dialog: prompts[index].dialog, locale: prompts[index].locale, voice: prompts[index].voice, generateAudio: prompts[index].generateAudio })),
    person,
    product,
    locale,
    ratio,
    durationSec: editSeconds,
    action,
    model: dreaminaModel(draft.videoModel || ""),
    mode,
    sourceVideo: mode === "new" ? "" : (sourceVideo || ""),
    replaceProduct: faceInFrame ? true : duplicate ? false : draft.replaceProduct !== false,
    replaceCreator: duplicate ? false : draft.replaceCreator === true,
    generateAudio: newAudio,
    camera: draft.styleCamera !== false,
    editing: draft.styleEditing !== false,
    voice,
    varyCreator: draft.varyCreator === true,
    estimateUsd: wizardCostUsd(editSeconds, jobCount),
  };
}

export async function renderWizardClips(input: {
  draftId: string;
  jobs: { id: string; dialog: string; locale?: string; voice?: string; generateAudio?: boolean }[];
  person: string;
  product: string;
  locale: string;
  ratio: WizardDraft["ratio"];
  durationSec: number;
  action: string;
  model: string;
  camera: boolean;
  editing: boolean;
  voice?: string;
  varyCreator?: boolean;
  mode?: "duplicate" | "adapt" | "new";
  sourceVideo?: string;
  replaceProduct?: boolean;
  replaceCreator?: boolean;
  generateAudio?: boolean;
}) {
  for (let index = 0; index < input.jobs.length; index++) {
    const job = input.jobs[index];
    try {
      const generateAudio = job.generateAudio ?? input.generateAudio;
      const buffer = input.mode === "duplicate"
        ? await (async () => {
          const account = getHiggsfieldAccount();
          if (!account?.apiKey) throw new Error("Add a Higgsfield key. Duplicate uses Genjutsu motion transfer.");
          if (!input.sourceVideo) throw new Error("The reference video is not on disk.");
          if (!input.person) throw new Error("Add a person photo. Genjutsu uses it as the new avatar.");
          return higgsfieldGenjutsuMotion(
            account.apiKey,
            input.sourceVideo,
            [input.person],
            "The image is the new person. Keep the motion, camera, timing, and the product already in the video. Do not add a second product.",
          );
        })()
        : await byteplusDreaminaVideo({
        person: input.person,
        product: input.product,
        prompt: input.mode && input.mode !== "new" ? job.dialog : seedancePrompt({
          dialog: job.dialog,
          locale: job.locale || input.locale,
          ratio: input.ratio,
          action: input.action,
          durationSec: input.durationSec,
          camera: input.camera,
          editing: input.editing,
          voice: job.voice ?? input.voice,
          varyCreator: input.varyCreator,
          audioPolicy: generateAudio ? "replace" : "preserve",
        }),
        seconds: input.durationSec,
        ratio: input.ratio,
        model: input.model,
        mode: input.mode || "new",
        sourceVideo: input.sourceVideo,
        replaceProduct: input.replaceProduct,
        replaceCreator: input.replaceCreator,
        generateAudio,
      });
      const asset = menuAsset("ugc-factory", job.id, "mp4");
      fs.writeFileSync(asset.path, buffer);
      updateJob(job.id, { status: "completed", progress: undefined, mediaPath: asset.path, mediaUrl: asset.url });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      updateJob(job.id, { status: "failed", error: message });
      patchWizardDraft(input.draftId, { clipError: message });
      for (const rest of input.jobs.slice(index + 1)) {
        updateJob(rest.id, { status: "failed", error: "Stopped because an earlier clip failed." });
      }
      return;
    }
  }
  patchWizardDraft(input.draftId, { clipError: "" });
}

export function attachUploadedStill(draftId: string, url: string) {
  if (!personFile(url)) throw new Error("That photo is not on disk.");
  return patchWizardDraft(draftId, { stillUrl: url, stillSource: "upload", creatorMode: "upload", stillAspect: "", stillError: "", stillJobId: "" });
}

function cleanPersona(raw: string): PersonaSuggestion {
  const parsed = JSON.parse(raw.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```$/i, "").trim()) as Record<string, unknown>;
  const text = (value: unknown) => String(value || "").replace(/\s+/g, " ").trim().slice(0, 180);
  return { role: text(parsed.role), energy: text(parsed.energy), emotion: text(parsed.emotion), dialect: text(parsed.dialect), setting: text(parsed.setting) };
}

export async function suggestWizardPersona(draft: WizardDraft) {
  const evidence = await buildReferenceEvidence(draft.referenceId || "");
  let action = "";
  if (draft.templateId && draft.referenceId) {
    try { action = draftAction(draft); } catch { action = ""; }
  }
  let cfg;
  try {
    cfg = factoryScriptLlm("gpt-6-luna");
  } catch (err) {
    const message = err instanceof Error ? err.message : "Factory script key missing.";
    throw new Error(`Persona suggestion uses gpt-6-luna. ${message} No fallback was made.`);
  }
  if (cfg.model !== "gpt-6-luna") {
    throw new Error(`Persona suggestion uses gpt-6-luna. The configured call would use ${cfg.model}. No fallback was made.`);
  }
  assertSpendAllowed({ model: cfg.model, tokens: 1200 });
  const client = llmClient(cfg);
  const started = Date.now();
  let returned = "";
  let raw = "";
  try {
    const completion = await client.chat.completions.create({
      model: cfg.model,
      messages: [
        { role: "system", content: "You suggest a speaking persona from the brief and the reference evidence. Return JSON only. You do not write the full script, generate a photo, or generate a video." },
        { role: "user", content: personaUserPrompt({ brief: draft.brief, evidence: evidence.text, locale: draft.locale, market: draft.market, action }) },
      ],
    });
    returned = completion.model || cfg.model;
    raw = (completion.choices[0]?.message?.content || "").trim();
    const usage = completion.usage;
    logCloudUsage({
      at: new Date().toISOString(),
      accountId: "Script_UGC",
      providerId: "openai",
      model: "Script_UGC",
      ok: true,
      ms: Date.now() - started,
      baseURL: cfg.baseURL,
      kind: "Script_UGC",
      tokens: (usage?.prompt_tokens || 0) + (usage?.completion_tokens || 0),
      units: (usage?.prompt_tokens || 0) + (usage?.completion_tokens || 0),
      unit: "token",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "gpt-6-luna did not return a persona.";
    logCloudUsage({
      at: new Date().toISOString(),
      accountId: "Script_UGC",
      providerId: "openai",
      model: "Script_UGC",
      ok: false,
      ms: Date.now() - started,
      baseURL: cfg.baseURL,
      kind: "Script_UGC",
      tokens: 0,
      units: 0,
      unit: "token",
      error: message.slice(0, 160),
    });
    throw new Error(`Persona suggestion uses gpt-6-luna. ${message} No fallback was made.`);
  }
  if (!sameScriptModel("gpt-6-luna", returned)) {
    throw new Error(`Persona suggestion uses gpt-6-luna. The provider returned ${returned}. No fallback was used.`);
  }
  let suggestion: PersonaSuggestion;
  try {
    suggestion = cleanPersona(raw);
  } catch {
    throw new Error("gpt-6-luna returned an unreadable persona. Nothing was changed.");
  }
  const applied = applyPersonaSuggestions(draft, suggestion);
  const review = applied.filled.length > 0 && draft.dialog.trim().length > 0;
  const saved = patchWizardDraft(draft.id, {
    ...applied.next,
    ...(review ? { timingStale: true, dialogArchive: draft.dialogArchive || draft.dialog } : {}),
  });
  return { draft: saved, suggestions: suggestion, filled: applied.filled, model: returned, evidenceStatus: evidence.status, evidenceNote: evidence.summary };
}

export { buildReferenceEvidence };

export { SpendCapError };
