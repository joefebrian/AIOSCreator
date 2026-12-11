import { after, NextResponse } from "next/server";
import { parseCreatorLook } from "@/lib/factory-native-audio";
import { listFactoryCreators, saveFactoryCreator } from "@/lib/factory-creators";
import { listTemplateClips } from "@/lib/factory-template-clips";
import {
  alignWizardClip,
  asDuration,
  asRatio,
  cleanMarketPack,
  draftDuration,
  clampVolume,
  emptyWizardDraft,
  isCreatorStillUrl,
  isWizardHook,
  markProductTouch,
  wizardReviewPatch,
  type WizardDraft,
} from "@/lib/factory-wizard";
import { buildReferenceEvidence } from "@/lib/factory-wizard-evidence";
import {
  attachUploadedStill,
  beginCreatorStill,
  beginWizardClips,
  readDuplicateReference,
  listWizardProducts,
  loadWizardSheet,
  marketReadiness,
  renderCreatorStill,
  renderWizardClips,
  SpendCapError,
  suggestWizardPersona,
  wizardMarkets,
  writeWizardDialog,
} from "@/lib/factory-wizard-run";
import { latestWizardDraft, patchWizardDraft, readWizardDraft } from "@/lib/factory-wizard-store";

export const runtime = "nodejs";
export const maxDuration = 1800;

function fail(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  const status = err instanceof SpendCapError ? 402 : 400;
  return NextResponse.json({ error: message }, { status });
}

export async function GET() {
  return NextResponse.json({
    products: listWizardProducts(),
    markets: wizardMarkets(),
    draft: alignedDraft(latestWizardDraft()),
    clips: listTemplateClips(),
    creators: listFactoryCreators(),
  });
}

function durationPatch(current: WizardDraft, body: Record<string, unknown>) {
  const next = asDuration(Number(body.targetDurationSeconds ?? body.durationSec ?? draftDuration(current)));
  const review = wizardReviewPatch(current, body, next);
  return {
    durationSec: next,
    targetDurationSeconds: next,
    timingStale: review.timingStale,
    dialogArchive: review.dialogArchive,
    scriptForSeconds: current.scriptForSeconds || 0,
    durationChoice: body.durationChoice === "custom" || body.durationChoice === "preset" ? body.durationChoice : (current.durationChoice || "preset"),
    videoModel: typeof body.videoModel === "string" && body.videoModel ? body.videoModel : (current.videoModel || "dreamina-seedance-2-5-260628"),
    scriptWriter: body.scriptWriter === "gpt-6.1-sol" ? "gpt-6.1-sol" : (body.scriptWriter === "gpt-6-astra" ? "gpt-6-astra" : (current.scriptWriter || "gpt-6-astra")),
    creatorMode: body.creatorMode === "saved" || body.creatorMode === "upload" || body.creatorMode === "generate" ? body.creatorMode : (current.creatorMode || "generate"),
    savedCharacterId: typeof body.savedCharacterId === "string" ? body.savedCharacterId : (current.savedCharacterId || ""),
    personaRole: typeof body.personaRole === "string" ? body.personaRole : (current.personaRole || ""),
    personaEnergy: typeof body.personaEnergy === "string" ? body.personaEnergy : (current.personaEnergy || ""),
    personaEmotion: typeof body.personaEmotion === "string" ? body.personaEmotion : (current.personaEmotion || ""),
    personaDialect: typeof body.personaDialect === "string" ? body.personaDialect : (current.personaDialect || ""),
    personaSetting: typeof body.personaSetting === "string" ? body.personaSetting : (current.personaSetting || ""),
    styleStory: body.styleStory === undefined ? current.styleStory !== false : Boolean(body.styleStory),
    styleDelivery: body.styleDelivery === undefined ? current.styleDelivery !== false : Boolean(body.styleDelivery),
    styleCamera: body.styleCamera === undefined ? current.styleCamera !== false : Boolean(body.styleCamera),
    styleEditing: body.styleEditing === undefined ? current.styleEditing !== false : Boolean(body.styleEditing),
  };
}

function alignedDraft(draft: WizardDraft | null) {
  if (!draft) return null;
  const aligned = alignWizardClip(draft, listTemplateClips());
  if (aligned.templateId === draft.templateId && aligned.referenceId === (draft.referenceId || "")) return draft;
  return patchWizardDraft(draft.id, aligned);
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const op = String(body.op || "");
  try {
    if (op === "sheet") {
      const catalogProductId = String(body.catalogProductId || "");
      const sheet = loadWizardSheet(catalogProductId, String(body.market || "MY"), String(body.locale || ""));
      return NextResponse.json({ ...sheet, pack: marketReadiness(catalogProductId) });
    }
    if (op === "save") {
      const id = String(body.id || "").trim();
      if (!id) return NextResponse.json({ error: "Draft id required." }, { status: 400 });
      const current = readWizardDraft(id) || emptyWizardDraft(id);
      const market = String(body.market || current.market || "MY");
      const locale = String(body.locale || current.locale || "");
      const catalogProductId = String(body.catalogProductId ?? current.catalogProductId);
      const productChanged = Boolean(catalogProductId && catalogProductId !== current.catalogProductId);
      let look = current.look;
      if (body.look === null) look = null;
      else if (body.look && typeof body.look === "object") look = parseCreatorLook(body.look as WizardDraft["look"]);
      const hook = isWizardHook(String(body.hook || "")) ? String(body.hook) : current.hook;
      const aligned = alignWizardClip({
        templateId: String(body.templateId ?? current.templateId ?? ""),
        referenceId: String(body.referenceId ?? current.referenceId ?? ""),
      }, listTemplateClips());
      const dialogText = productChanged ? "" : String(body.dialog ?? current.dialog).slice(0, 4000);
      const dialogEdited = !productChanged && typeof body.dialog === "string" && dialogText !== current.dialog;
      const saved = patchWizardDraft(id, {
        catalogProductId,
        market,
        locale,
        listingId: String(body.listingId ?? current.listingId),
        productImageUrl: productChanged ? "" : String(body.productImageUrl ?? current.productImageUrl),
        dialog: dialogText,
        hook: hook as WizardDraft["hook"],
        look,
        volume: clampVolume(Number(body.volume ?? current.volume)),
        ...(typeof body.stillUrl === "string" && (body.stillUrl === "" || isCreatorStillUrl(body.stillUrl)) ? { stillUrl: body.stillUrl } : {}),
        ...(body.stillSource === "generated" || body.stillSource === "upload" || body.stillSource === "saved" ? { stillSource: body.stillSource } : {}),
        ...(typeof body.voiceId === "string" ? { voiceId: body.voiceId } : {}),
        ...(body.varyCreator !== undefined ? { varyCreator: Boolean(body.varyCreator) } : {}),
        ...(body.speechMode === "talking" || body.speechMode === "voiceover" || body.speechMode === "silent" || body.speechMode === "" ? { speechMode: body.speechMode } : {}),
        ...(body.ugcMode === "duplicate" || body.ugcMode === "adapt" || body.ugcMode === "new" ? { ugcMode: body.ugcMode } : {}),
        ...(body.audioPolicy === "preserve" || body.audioPolicy === "replace" || body.audioPolicy === "translate" ? { audioPolicy: body.audioPolicy } : {}),
        ...(body.captionPolicy === "keep" || body.captionPolicy === "replace" || body.captionPolicy === "remove" ? { captionPolicy: body.captionPolicy } : {}),
        ...(body.replaceProduct !== undefined ? { replaceProduct: Boolean(body.replaceProduct) } : {}),
        ...(body.replaceCreator !== undefined ? { replaceCreator: Boolean(body.replaceCreator) } : {}),
        ...(body.replaceDialogue !== undefined ? { replaceDialogue: Boolean(body.replaceDialogue) } : {}),
        ...(typeof body.productLink === "string" ? { productLink: body.productLink.trim().slice(0, 300) } : {}),
        ...(Array.isArray(body.marketPack) ? { marketPack: cleanMarketPack(body.marketPack, market) } : {}),
        ...durationPatch(current, body),
        ratio: asRatio(String(body.ratio || current.ratio)),
        templateId: aligned.templateId,
        referenceId: aligned.referenceId,
        ...(productChanged ? { clipJobIds: [], clipError: "", marketPack: [], blueprintBeats: [] } : {}),
        ...(dialogEdited ? { scriptModelReturned: "", scriptRequestId: "", timingStale: true, dialogArchive: current.dialogArchive || current.dialog } : {}),
      });
      if (catalogProductId) {
        try {
          const sheet = loadWizardSheet(catalogProductId, saved.market, saved.locale);
          const listing = sheet.listings.find((row) => row.id === saved.listingId) || sheet.listings[0];
          const image = sheet.images.find((row) => row.url === saved.productImageUrl) || sheet.images[0];
          const next = patchWizardDraft(id, {
            locale: sheet.locale,
            listingId: listing?.id || "",
            productImageUrl: image?.url || "",
          });
          return NextResponse.json({ draft: next, sheet: { ...sheet, pack: marketReadiness(catalogProductId) } });
        } catch (err) {
          return NextResponse.json({ draft: saved, sheetError: err instanceof Error ? err.message : String(err) });
        }
      }
      return NextResponse.json({ draft: saved });
    }
    if (op === "read-reference") {
      const id = String(body.id || "");
      const draft = readWizardDraft(id);
      if (!draft?.referenceId) return NextResponse.json({ error: "Pick a reference video first." }, { status: 400 });
      const read = await readDuplicateReference(draft.referenceId);
      const saved = patchWizardDraft(id, {
        referenceEvidenceStatus: read.status,
        referenceEvidenceNote: read.summary,
        referenceSpeechMode: read.speechMode,
        blueprintBeats: markProductTouch(read.beats || [], "compatible"),
        referenceBrief: JSON.stringify(read.brief),
        referenceBriefFor: draft.referenceId,
        productLink: draft.productLink || read.brief.productLinks[0] || "",
      });
      const note = read.brief.model === "deepseek/deepseek-v4-flash"
        ? "DeepSeek Flash saved the reference summary."
        : "The reference summary used the transcript and frames. DeepSeek Flash did not answer.";
      return NextResponse.json({ draft: saved, brief: read.brief, note, cached: read.cached });
    }
    if (op === "write-dialog") {
      const id = String(body.id || "");
      const draft = readWizardDraft(id);
      if (!draft?.catalogProductId) return NextResponse.json({ error: "Choose a SKU first." }, { status: 400 });
      const durationSec = asDuration(Number(body.durationSec) || draftDuration(draft));
      const evidence = await buildReferenceEvidence(draft.referenceId || "");
      const written = await writeWizardDialog({
        catalogProductId: draft.catalogProductId,
        market: draft.market,
        locale: draft.locale,
        hook: draft.hook,
        durationSec,
        templateId: draft.templateId,
        referenceId: draft.referenceId || "",
        style: String(body.style || ""),
        revision: String(body.revision || ""),
        previous: String(body.previous || draft.dialog || ""),
        writer: String(body.writer || draft.scriptWriter || "gpt-6-astra"),
        persona: [draft.personaRole, draft.personaEnergy, draft.personaEmotion, draft.personaSetting].filter(Boolean).join(". "),
        dialect: draft.personaDialect || "",
        speechMode: draft.speechMode,
        recommendedSpeechMode: evidence.speechMode,
        referenceEvidence: evidence.text,
      });
      const saved = patchWizardDraft(id, {
        dialog: written.dialog,
        dialogArchive: draft.dialog && draft.dialog !== written.dialog ? draft.dialog : draft.dialogArchive,
        brief: written.brief,
        locale: written.locale,
        durationSec,
        targetDurationSeconds: durationSec,
        scriptForSeconds: durationSec,
        timingStale: false,
        scriptModelReturned: written.model,
        scriptRequestId: written.requestId || "",
        referenceSpeechMode: evidence.speechMode,
        scriptWriter: (body.writer === "gpt-6.1-sol" ? "gpt-6.1-sol" : "gpt-6-astra"),
        referenceEvidenceStatus: evidence.status,
        referenceEvidenceNote: evidence.summary,
        blueprintBeats: markProductTouch(evidence.beats || [], written.actionFit),
      });
      return NextResponse.json({ draft: saved, ...written, evidenceStatus: evidence.status, evidenceNote: evidence.summary });
    }
    if (op === "suggest-persona") {
      const draft = readWizardDraft(String(body.id || ""));
      if (!draft) return NextResponse.json({ error: "Save the draft first." }, { status: 400 });
      const suggested = await suggestWizardPersona(draft);
      return NextResponse.json(suggested);
    }
    if (op === "save-creator") {
      const draft = readWizardDraft(String(body.id || ""));
      if (!draft?.stillUrl) return NextResponse.json({ error: "Select a creator photo first." }, { status: 400 });
      const savedCreator = saveFactoryCreator({
        name: String(body.name || ""),
        stillUrl: draft.stillUrl,
        voiceId: draft.voiceId,
        look: draft.look,
        personaRole: draft.personaRole,
        personaEnergy: draft.personaEnergy,
        personaEmotion: draft.personaEmotion,
        personaDialect: draft.personaDialect,
        personaSetting: draft.personaSetting,
      });
      const saved = patchWizardDraft(draft.id, { savedCharacterId: savedCreator.id, creatorMode: "saved", stillSource: "saved" });
      return NextResponse.json({ draft: saved, creator: savedCreator, creators: listFactoryCreators() });
    }
    if (op === "creator-still") {
      const draft = readWizardDraft(String(body.id || ""));
      if (!draft) return NextResponse.json({ error: "Save the draft first." }, { status: 400 });
      const started = beginCreatorStill(draft);
      if (!started.reused) {
        after(async () => {
          await renderCreatorStill(started.job.id, draft.id, started.prompt, started.ratio);
        });
      }
      return NextResponse.json({ draft: started.draft, job: started.job, reused: started.reused }, { status: 202 });
    }
    if (op === "attach-still") {
      const saved = attachUploadedStill(String(body.id || ""), String(body.url || ""));
      return NextResponse.json({ draft: saved });
    }
    if (op === "generate") {
      const draft = readWizardDraft(String(body.id || ""));
      if (!draft) return NextResponse.json({ error: "Save the draft first." }, { status: 400 });
      const started = await beginWizardClips(draft);
      after(async () => {
        await renderWizardClips({
          draftId: draft.id,
          jobs: started.jobs,
          person: started.person,
          product: started.product,
          locale: started.locale,
          ratio: started.ratio,
          durationSec: started.durationSec,
          action: started.action,
          model: started.model,
          camera: started.camera,
          editing: started.editing,
          voice: started.voice,
          varyCreator: started.varyCreator,
          mode: started.mode,
          sourceVideo: started.sourceVideo,
          replaceProduct: started.replaceProduct,
          replaceCreator: started.replaceCreator,
          generateAudio: started.generateAudio,
        });
      });
      return NextResponse.json({
        draft: started.draft,
        jobs: started.jobs.map((job) => job.id),
        estimateUsd: started.estimateUsd,
      }, { status: 202 });
    }
    return NextResponse.json({ error: "Unknown wizard op." }, { status: 400 });
  } catch (err) {
    return fail(err);
  }
}
