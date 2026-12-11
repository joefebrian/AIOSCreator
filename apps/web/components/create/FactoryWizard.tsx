"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { CREATOR_HAIR, CREATOR_SKIN, CREATOR_WARDROBE, type CreatorLook } from "@/lib/factory-native-audio";
import {
  DREAMINA_MODELS,
  TEMPLATE_FAMILIES,
  DURATION_PRESETS,
  SEEDANCE_ENDPOINT,
  SEEDANCE_MAX_SECONDS,
  SEEDANCE_MIN_SECONDS,
  SEEDANCE_MODEL_ID,
  SEEDANCE_PROVIDER,
  UGC_TEMPLATES,
  WIZARD_HOOKS,
  asRatio,
  clipJobCount,
  countryPackIssues,
  creatorJobView,
  dialogIssues,
  draftDuration,
  durationInputError,
  formatScriptBeats,
  generationLimit,
  localeLabel,
  parseScriptBeats,
  plannedSpeech,
  productActionPlan,
  resolveHookApproach,
  resolvedSpeechMode,
  scriptProvenance,
  staleModelError,
  ugcTemplate,
  wizardBlockers,
  wizardCostUsd,
  type ScriptBeat,
  type TemplateClip,
  type WizardDraft,
  type WizardHook,
  type WizardRatio,
} from "@/lib/factory-wizard";
import { Btn, inputClass } from "@/components/ui";
import { cn } from "@/lib/cn";
import { thumbSrc } from "@/lib/media-url";

type Product = { id: string; title: string; image: string };
type Market = { id: string; label: string; locales: string[]; currency: string };
type Sheet = {
  name: string;
  spokenName: string;
  locale: string;
  locales: string[];
  images: { url: string; role: string }[];
  facts: { id: string; statement: string; source: string }[];
  withheld: number;
  description: string;
  referenceLines?: string[];
  listings: { id: string; marketplace: string; variantReview: string; sourceUrl: string }[];
  pack?: { market: string; label: string; locale: string; ready: boolean; reason: string }[];
};
type JobRow = { id: string; status?: string; mediaUrl?: string; error?: string; progress?: string; updatedAt?: string };
type FactoryCreatorRow = {
  id: string;
  name: string;
  stillUrl: string;
  voiceId?: string;
  look?: CreatorLook | null;
  personaRole?: string;
  personaEnergy?: string;
  personaEmotion?: string;
  personaDialect?: string;
  personaSetting?: string;
};
type SavedCreator = { id: string; name: string; identityUrl?: string; thumbUrl?: string | null };

const STEPS = ["Reference", "Changes", "Creator", "Variants", "Results"];

export function FactoryWizard() {
  const [products, setProducts] = useState<Product[]>([]);
  const [markets, setMarkets] = useState<Market[]>([]);
  const [draft, setDraft] = useState<WizardDraft | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [query, setQuery] = useState("");
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [customVolume, setCustomVolume] = useState(false);
  const [clips, setClips] = useState<TemplateClip[]>([]);
  const clipStripRef = useRef<HTMLDivElement | null>(null);
  const [factoryCreators, setFactoryCreators] = useState<FactoryCreatorRow[]>([]);
  const [personaHint, setPersonaHint] = useState("");
  const [personaOpen, setPersonaOpen] = useState(false);
  const [creatorName, setCreatorName] = useState("");
  const idRef = useRef("");
  const pulledStill = useRef("");
  const dialogRef = useRef("");

  async function load() {
    const res = await fetch("/api/ugc-factory/wizard");
    const json = await res.json();
    setProducts(json.products || []);
    setMarkets(json.markets || []);
    setClips(json.clips || []);
    setFactoryCreators(json.creators || []);
    if (json.draft?.id) {
      idRef.current = json.draft.id;
      dialogRef.current = json.draft.dialog || "";
      setDraft(json.draft);
      if (json.draft.catalogProductId) {
        const sheetRes = await fetch("/api/ugc-factory/wizard", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ op: "sheet", catalogProductId: json.draft.catalogProductId, market: json.draft.market, locale: json.draft.locale }),
        });
        const sheetJson = await sheetRes.json();
        if (sheetRes.ok) setSheet(sheetJson);
      }
    }
  }

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    if (step !== 2) return;
    void fetch("/api/characters?lite=1").then((res) => res.json()).then((json) => setSavedCreators(json.characters || [])).catch(() => setSavedCreators([]));
  }, [step]);

  const jobKey = `${draft?.stillJobId || ""}:${(draft?.clipJobIds || []).join(",")}`;
  useEffect(() => {
    const ids = [draft?.stillJobId, ...(draft?.clipJobIds || [])].filter((id): id is string => Boolean(id));
    if (!ids.length) return;
    let stop = false;
    let timer = 0;
    async function tick() {
      const rows = await Promise.all(ids.map(async (id) => {
        const res = await fetch(`/api/jobs/${id}`);
        const json = await res.json();
        return { id, status: json.status, mediaUrl: json.mediaUrl, error: json.error, progress: json.progress, updatedAt: json.updatedAt } as JobRow;
      }));
      if (stop) return;
      setJobs(rows);
      const still = rows.find((row) => row.id === draft?.stillJobId);
      if (still?.status === "completed" && still.mediaUrl && still.mediaUrl !== draft?.stillUrl && pulledStill.current !== still.mediaUrl) {
        pulledStill.current = still.mediaUrl;
        const res = await fetch("/api/ugc-factory/wizard");
        const json = await res.json();
        if (!stop && json.draft) setDraft(json.draft);
      }
      if (rows.some((row) => row.status === "running" || row.status === "queued")) timer = window.setTimeout(() => void tick(), 3000);
    }
    void tick();
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [jobKey, draft?.stillJobId, draft?.stillUrl, draft?.clipJobIds]);

  async function post(body: Record<string, unknown>) {
    const res = await fetch("/api/ugc-factory/wizard", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || "Request failed");
    return json;
  }

  function ensureId() {
    if (!idRef.current) idRef.current = crypto.randomUUID();
    return idRef.current;
  }

  async function save(patch: Record<string, unknown>) {
    setError("");
    const json = await post({ op: "save", id: ensureId(), ...patch });
    setDraft(json.draft);
    if (json.sheet) setSheet(json.sheet);
    if (json.sheetError) setError(json.sheetError);
    return json.draft as WizardDraft;
  }

  const listing = sheet?.listings.find((row) => row.id === draft?.listingId) || sheet?.listings[0];
  const blockers = useMemo(() => {
    const wizardMode = draft?.ugcMode || "duplicate";
    if (wizardMode === "duplicate") {
      if (!draft?.referenceId) return ["Pick a reference video."];
    } else {
      if (!draft?.catalogProductId) return ["Choose a SKU."];
      if (!sheet) return ["Loading the SKU."];
    }
    if (!draft) return ["Pick a reference video."];
    return wizardBlockers({
      templateId: draft.templateId || "",
      templateReady: clips.some((row) => row.id === draft.referenceId && row.templateId === draft.templateId && Boolean(draft.templateId)),
      productImageUrl: draft.productImageUrl,
      listingReview: listing?.variantReview || "",
      eligibleFactCount: wizardMode === "duplicate" ? 0 : (sheet?.facts.filter((row) => row.source !== "UGC").length || 0),
      productLink: draft.productLink,
      faceInFrame: wizardMode === "duplicate" && ugcTemplate(draft.templateId || "")?.face === "in-frame",
      dialog: draft.dialog,
      durationSec: draftDuration(draft),
      scriptForSeconds: draft.scriptForSeconds,
      stillUrl: draft.stillUrl,
      stillAspect: draft.stillAspect,
      ratio: draft.ratio,
      stillSource: draft.stillSource,
      volume: draft.volume,
      timingStale: draft.timingStale,
      speechMode: resolvedSpeechMode(draft.speechMode, draft.referenceSpeechMode),
      scriptModelReturned: draft.scriptModelReturned,
      mode: draft.ugcMode || "duplicate",
      replaceProduct: draft.replaceProduct,
      replaceCreator: draft.replaceCreator,
      replaceDialogue: draft.replaceDialogue,
      sourceSeconds: clips.find((row) => row.id === draft.referenceId)?.seconds || 0,
      sourceReady: clips.some((row) => row.id === draft.referenceId),
      actionFit: wizardMode === "duplicate" ? "compatible" : productActionPlan(`${ugcTemplate(draft.templateId || "")?.action || ""} ${clips.find((row) => row.id === draft.referenceId)?.note || ""}`, (sheet?.facts || []).filter((row) => row.source !== "UGC").map((row) => row.statement)).fit,
      videoModel: draft.videoModel,
    }).concat(wizardMode === "duplicate" ? [] : countryPackIssues({
      mode: draft.ugcMode || "duplicate",
      rows: (draft.marketPack || []).map((row) => {
        const status = sheet?.pack?.find((item) => item.market === row.market);
        return { market: row.market, ready: Boolean(status?.ready), reason: status?.reason || `${row.market} is not ready.` };
      }),
    }));
  }, [draft, sheet, listing?.variantReview, clips]);

  const matches = products.filter((row) => row.title.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 8);
  const stillJob = jobs.find((row) => row.id === draft?.stillJobId);
  const creatorState = creatorJobView({ status: stillJob?.status, updatedAt: stillJob?.updatedAt, stillUrl: draft?.stillUrl });
  const creatorBusy = creatorState === "queued" || creatorState === "generating" || creatorState === "timed-out";
  const creatorReady = Boolean(draft?.stillUrl && /\.(png|jpe?g|webp)(?:\?|$)/i.test(draft.stillUrl) && !draft.stillUrl.includes("/ugc-templates/") && !draft.stillUrl.includes("/ugc-references/"));
  const clipJobs = (draft?.clipJobIds || []).map((id) => jobs.find((row) => row.id === id) || { id });
  const previewVideo = clipJobs.find((row) => row.mediaUrl)?.mediaUrl || "";
  const adCount = clipJobCount(draft?.volume || 1, (draft?.ugcMode || "duplicate") === "adapt" ? (draft?.marketPack || []).length : 0);
  const cost = wizardCostUsd(draft ? (draft.ugcMode === "new" ? draftDuration(draft) : (clips.find((row) => row.id === draft.referenceId)?.seconds || draftDuration(draft))) : 15, adCount);
  const [savedCreators, setSavedCreators] = useState<SavedCreator[]>([]);
  const [customText, setCustomText] = useState("");
  const [customPending, setCustomPending] = useState(false);
  const seconds = draft ? draftDuration(draft) : 15;
  const limitNote = generationLimit(seconds);

  async function pickProduct(product: Product) {
    setBusy("sku");
    setNotice("");
    try {
      await save({
        catalogProductId: product.id,
        market: draft?.market || "MY",
        locale: draft?.locale || "en-MY",
        dialog: "",
        productImageUrl: "",
      });
      setQuery("");
      setStep(1);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy("");
    }
  }

  async function writeDialog() {
    setBusy("dialog");
    setError("");
    try {
      const style = [
        draft?.styleStory !== false ? "storytelling" : "",
        draft?.styleDelivery !== false ? "delivery" : "",
        draft?.styleCamera !== false ? "camera and framing" : "",
        draft?.styleEditing !== false ? "editing rhythm" : "",
      ].filter(Boolean).join(", ");
      const json = await post({
        op: "write-dialog",
        id: ensureId(),
        durationSec: seconds,
        style,
        writer: draft?.scriptWriter || "gpt-6-astra",
      });
      dialogRef.current = json.draft?.dialog || "";
      setDraft(json.draft);
      setNotice(`Script saved. Writer returned ${json.model || json.draft?.scriptModelReturned || "no model id"}. Reference ${json.evidenceNote || "evidence was not attached"}. No video was started.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy("");
    }
  }

  async function reviseScript(label: string) {
    setBusy("dialog");
    setError("");
    try {
      if (label === "Match reference delivery") await save({ styleDelivery: true });
      const json = await post({ op: "write-dialog", id: ensureId(), durationSec: seconds, revision: label, previous: dialogRef.current || draft?.dialog || "" });
      dialogRef.current = json.draft?.dialog || "";
      setDraft(json.draft);
      setNotice(`${label} saved. Undo restores the previous script.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy("");
    }
  }

  async function suggestPersona() {
    setBusy("persona");
    setError("");
    try {
      const json = await post({ op: "suggest-persona", id: ensureId() });
      setDraft(json.draft);
      const suggestion = json.suggestions || {};
      const kept = [
        json.filled?.includes("personaRole") ? "" : suggestion.role,
        json.filled?.includes("personaEnergy") ? "" : suggestion.energy,
        json.filled?.includes("personaEmotion") ? "" : suggestion.emotion,
        json.filled?.includes("personaDialect") ? "" : suggestion.dialect,
        json.filled?.includes("personaSetting") ? "" : suggestion.setting,
      ].filter(Boolean);
      setPersonaHint(kept.length ? `Kept your text. Suggestion: ${kept.join(" · ")}` : "Filled the empty persona fields.");
      setNotice(`Persona suggestion returned ${json.model || "no model id"}. ${json.evidenceNote || ""}`.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy("");
    }
  }

  async function saveCreator() {
    setBusy("save-creator");
    setError("");
    try {
      const json = await post({ op: "save-creator", id: ensureId(), name: creatorName });
      setDraft(json.draft);
      setFactoryCreators(json.creators || []);
      setNotice(`Saved ${json.creator?.name || "creator"}. It can be reused on another ad.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy("");
    }
  }

  function fillEmptyPersona(row: FactoryCreatorRow) {
    return {
      ...(draft?.personaRole ? {} : { personaRole: row.personaRole || "" }),
      ...(draft?.personaEnergy ? {} : { personaEnergy: row.personaEnergy || "" }),
      ...(draft?.personaEmotion ? {} : { personaEmotion: row.personaEmotion || "" }),
      ...(draft?.personaDialect ? {} : { personaDialect: row.personaDialect || "" }),
      ...(draft?.personaSetting ? {} : { personaSetting: row.personaSetting || "" }),
    };
  }

  async function undoScript() {
    if (!draft?.dialogArchive) return;
    try {
      const restored = await save({ dialog: draft.dialogArchive, dialogArchive: draft.dialog, timingStale: false });
      dialogRef.current = restored?.dialog || "";
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy("");
    }
  }

  async function generatePerson() {
    setBusy("still");
    setError("");
    try {
      const look = draft?.look;
      if (!look) throw new Error("Choose the look first.");
      await save({ look });
      const json = await post({ op: "creator-still", id: ensureId() });
      setDraft(json.draft);
      setNotice("Generating the person. No video was started.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy("");
    }
  }

  async function uploadPerson(file: File) {
    setBusy("upload");
    setError("");
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("kind", "character");
      const res = await fetch("/api/media/upload", { method: "POST", body: form });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Upload failed");
      const saved = await post({ op: "attach-still", id: ensureId(), url: json.mediaUrl });
      setDraft(saved.draft);
      setNotice("Uploaded photo is the person plate.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy("");
    }
  }

  async function generateAds() {
    setBusy("generate");
    setError("");
    try {
      await save({ dialog: dialogRef.current });
      const json = await post({ op: "generate", id: ensureId() });
      setDraft(json.draft);
      setNotice(`Queued ${json.jobs?.length || 1} clip${json.jobs?.length === 1 ? "" : "s"}. About $${json.estimateUsd}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy("");
    }
  }

  function setLook(patch: Partial<CreatorLook>) {
    const next = { ...(draft?.look || {}), ...patch } as CreatorLook;
    setDraft((current) => current ? { ...current, look: next } : current);
    const ready = next.presentation && next.age && next.hair && next.skin && next.wardrobe;
    if (ready) void save({ look: next }).catch((err) => setError(err instanceof Error ? err.message : String(err)));
  }

  const template = ugcTemplate(draft?.templateId || "");
  const reference = clips.find((row) => row.id === draft?.referenceId) || null;
  const actionFit = productActionPlan(
    `${template?.action || ""} ${reference?.note || ""}`,
    (sheet?.facts || []).filter((row) => row.source !== "UGC").map((row) => row.statement),
  );
  const pickedClip = Boolean(template && reference && reference.templateId === template.id);
  const unfiledClips = clips.filter((row) => !row.templateId);
  const shownTemplateId = draft?.templateId || "";
  useEffect(() => {
    if (step !== 0 || !shownTemplateId) return;
    clipStripRef.current?.scrollIntoView({ block: "nearest" });
  }, [shownTemplateId, step]);

  async function addReference(file: File | null) {
    if (!file) return;
    setBusy("upload");
    setError("");
    try {
      const form = new FormData();
      form.set("file", file);
      const res = await fetch("/api/ugc-factory/wizard/reference", { method: "POST", body: form });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Upload failed");
      setClips(json.clips || []);
      const clip = json.clip as TemplateClip;
      await save({ templateId: clip.templateId || "", referenceId: clip.id });
      const filed = ugcTemplate(clip.templateId);
      setNotice(filed ? `Jev filed this on ${filed.id} · ${filed.title}.` : "Jev left this unfiled. Move it from the clip card.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy("");
    }
  }

  async function moveClip(clipId: string, templateId: string) {
    setBusy("move");
    setError("");
    try {
      const form = new FormData();
      form.set("op", "move");
      form.set("clipId", clipId);
      form.set("templateId", templateId);
      const res = await fetch("/api/ugc-factory/wizard/reference", { method: "POST", body: form });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Move failed");
      setClips(json.clips || []);
      if (draft?.referenceId === clipId) await save({ templateId, referenceId: clipId });
      const filed = ugcTemplate(templateId);
      setNotice(filed ? `Moved to ${filed.id} · ${filed.title}.` : "Moved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy("");
    }
  }

  const mode = draft?.ugcMode || "duplicate";
  const needsScript = mode === "new" || draft?.replaceDialogue === true;
  const needsCreator = mode === "new" || draft?.replaceCreator === true;
  const canStep = (index: number) => {
    if (index <= step) return true;
    if (index >= 1 && !pickedClip) return false;
    if (index >= 2 && mode !== "duplicate" && draft?.replaceProduct !== false && !draft?.productImageUrl) return false;
    if (index >= 3 && needsCreator && !creatorReady) return false;
    if (index >= 3 && needsScript && !draft?.dialog.trim()) return false;
    return true;
  };

  return (
    <div data-factory-wizard className="min-w-0 max-w-full">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[#652DFF]">UGC FACTORY</p>
          <h1 className="mt-0.5 text-[22px] font-black tracking-tight">{mode === "new" ? "New UGC" : mode === "adapt" ? "Adapt UGC" : "Duplicate UGC"}</h1>
          <div className="mt-2 flex flex-wrap gap-1">
            {([
              ["duplicate", "Duplicate"],
              ["adapt", "Adapt"],
              ["new", "New"],
            ] as const).map(([id, label]) => (
              <button key={id} type="button" aria-pressed={mode === id} className={cn("rounded-full border px-3 py-1 text-[12px] font-semibold", mode === id ? "border-[#111827] bg-[#111827] text-white" : "border-[#E6E8EE]")} onClick={() => void save({ ugcMode: id }).catch((err) => setError(err instanceof Error ? err.message : String(err)))}>{label}</button>
            ))}
          </div>
          <p className="mt-2 max-w-xl text-[12px] text-[#6B7280]">{mode === "duplicate" ? "Duplicate: Genjutsu keeps the clip's motion and product, and uses the person photo as the new avatar." : mode === "adapt" ? "Adapt: edit the reference clip when this SKU needs different handling." : "New: write a script and build the ad from a creator still. No reference clip."}</p>
        </div>
      </div>
      {notice ? <p className="mb-3 text-[12px] text-[#374151]">{notice}</p> : null}
      {error ? <p className="mb-3 text-[12px] text-[#B91C1C]">{error}</p> : null}
      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,280px)_minmax(0,1fr)]">
        <div className="min-w-0 lg:sticky lg:top-4 lg:self-start">
          <div className="overflow-hidden rounded-2xl border border-[#E6E8EE] bg-[#111827]">
            {previewVideo ? (
              <video className="aspect-[9/16] max-h-[70vh] w-full bg-black object-contain" controls playsInline src={previewVideo} />
            ) : reference ? (
              <video className="aspect-[9/16] max-h-[70vh] w-full bg-black object-contain" controls playsInline poster={`${reference.posterUrl}?v=${reference.seconds}`} src={`${reference.videoUrl}?v=${reference.seconds}`} />
            ) : (
              <div className="grid aspect-[9/16] max-h-[70vh] place-items-center px-4 text-center text-[12px] text-white/70">No reference video.</div>
            )}
          </div>
          <p className="mt-2 text-[11px] text-[#6B7280]">{previewVideo ? "Generated clip" : "Reference video"}</p>
          {sheet?.referenceLines?.length || draft?.referenceEvidenceNote ? (
            <details className="mt-2 text-[12px] text-[#6B7280]">
              <summary>Reference details</summary>
              <p className="mt-1">Style only. Not claims about this SKU.</p>
              {sheet?.referenceLines?.length ? <ul className="mt-1 grid gap-1 text-[#374151]">{sheet.referenceLines.map((line) => <li key={line}>{line}</li>)}</ul> : null}
              {draft?.referenceEvidenceNote ? <p className="mt-1">{draft.referenceEvidenceStatus === "ready" ? "Ready" : draft.referenceEvidenceStatus === "partial" || draft.referenceEvidenceStatus === "missing" ? "Failed" : "Pending"}. {draft.referenceEvidenceNote}</p> : null}
            </details>
          ) : null}
        </div>
        <div className="min-w-0">
          <div className="mb-3 flex gap-1 overflow-x-auto" role="tablist" aria-label="Wizard steps">
            {(mode === "duplicate" ? ["Reference", "Product", "Person", "Takes", "Results"] : mode === "adapt" ? ["Reference", "Changes", "Creator", "Variants", "Results"] : ["Recipe", "Script", "Creator", "Length", "Results"]).map((label, index) => (
              <button
                key={label}
                type="button"
                role="tab"
                aria-selected={step === index}
                disabled={!canStep(index)}
                className={cn("shrink-0 rounded-full px-3 py-1 text-[12px] font-semibold disabled:opacity-40", step === index ? "bg-[#111827] text-white" : "text-[#6B7280]")}
                onClick={() => canStep(index) && setStep(index)}
              >
                {index + 1}. {label}
              </button>
            ))}
          </div>

          {step === 0 ? (
            <section className="grid gap-3 rounded-2xl border border-[#E6E8EE] bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{mode === "new" ? "Recipe" : "Reference"}</p>
                  <p className="mt-1 text-[12px] text-[#6B7280]">{mode === "new" ? "Pick a recipe. Upload is optional." : "Upload a clip, then pick its type. The clips open under that card."}</p>
                </div>
                <NewReferenceButton busy={busy === "upload"} onFile={(file) => void addReference(file)} />
              </div>
              {unfiledClips.length ? (
                <div className="grid gap-2">
                  <p className="text-[12px] font-semibold">Not filed</p>
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-2">
                    {unfiledClips.map((clip) => (
                      <ReferenceClipCard key={clip.id} clip={clip} picked={draft?.referenceId === clip.id} busy={busy === "move" || busy === "upload"} onPick={() => void save({ templateId: clip.templateId, referenceId: clip.id }).catch((err) => setError(err instanceof Error ? err.message : String(err)))} onMove={(templateId) => void moveClip(clip.id, templateId)} />
                    ))}
                  </div>
                </div>
              ) : null}
              {TEMPLATE_FAMILIES.map((family) => (
                <div key={family.id} className="grid gap-2">
                  <p className="text-[11px] font-semibold tracking-[0.14em] text-[#652DFF]">{family.label.toUpperCase()}</p>
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-2">
                  {UGC_TEMPLATES.filter((row) => row.family === family.id)
                    .slice()
                    .sort((a, b) => Number(clips.every((item) => item.templateId !== a.id)) - Number(clips.every((item) => item.templateId !== b.id)))
                    .map((row) => {
                    const rows = clips.filter((item) => item.templateId === row.id);
                    const cover = (draft?.templateId === row.id && rows.find((item) => item.id === draft.referenceId)) || rows[0];
                    const selected = draft?.templateId === row.id;
                    return (
                      <Fragment key={row.id}>
                        <div className={cn("flex min-w-0 flex-col overflow-hidden rounded-xl border", selected ? "border-[#111827]" : "border-[#E6E8EE]")}>
                          <button
                            type="button"
                            className="flex min-w-0 flex-1 flex-col text-left"
                            aria-pressed={selected}
                            onClick={() => {
                              const keep = rows.some((item) => item.id === draft?.referenceId);
                              const referenceId = keep ? draft?.referenceId || "" : rows[0]?.id || "";
                              void save({ templateId: row.id, referenceId }).catch((err) => setError(err instanceof Error ? err.message : String(err)));
                            }}
                          >
                            {cover ? <img src={`${cover.posterUrl}?v=${cover.seconds}`} alt="" className="aspect-[9/16] w-full shrink-0 object-cover" /> : <span className="aspect-[9/16] w-full shrink-0 bg-[#F3F4F8]" />}
                            <span className="min-w-0 px-2 pt-2">
                              <span className="block truncate text-[13px] font-semibold">{row.id} · {row.title}</span>
                              <span className="mt-0.5 line-clamp-2 block text-[12px] text-[#6B7280]">{row.blurb}</span>
                              <span className="mt-1 block pb-2 text-[11px] text-[#9CA3AF]">{rows.length ? `${rows.length} reference${rows.length === 1 ? "" : "s"}` : "No clip"}</span>
                            </span>
                          </button>
                        </div>
                        {selected ? (
                          <div ref={clipStripRef} className="col-span-full rounded-xl border border-[#E6E8EE] bg-[#F7F7FB] p-2">
                            <p className="text-[12px] font-semibold">{row.id} · {rows.length ? `${rows.length} reference${rows.length === 1 ? "" : "s"}` : "No references yet"}</p>
                            {rows.length ? (
                              <div className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-2">
                                {rows.map((clip) => (
                                  <ReferenceClipCard key={clip.id} clip={clip} picked={draft?.referenceId === clip.id} busy={busy === "move" || busy === "upload"} onPick={() => void save({ templateId: clip.templateId, referenceId: clip.id }).catch((err) => setError(err instanceof Error ? err.message : String(err)))} onMove={(templateId) => void moveClip(clip.id, templateId)} />
                                ))}
                              </div>
                            ) : (
                              <div className="mt-2 flex flex-wrap items-center gap-2">
                                <p className="text-[12px] text-[#6B7280]">This type has no clip yet.</p>
                                <NewReferenceButton busy={busy === "upload"} onFile={(file) => void addReference(file)} />
                              </div>
                            )}
                          </div>
                        ) : null}
                      </Fragment>
                    );
                  })}
                  </div>
                </div>
              ))}
              <div className="flex justify-end">
                <Btn type="button" disabled={!pickedClip} onClick={() => setStep(1)}>Next</Btn>
              </div>
            </section>
          ) : null}

          {step === 1 ? (
            <section className="grid gap-4 rounded-2xl border border-[#E6E8EE] bg-white p-4">
              <div>
                <div className="flex min-w-0 items-center gap-3">
                  {draft?.productImageUrl ? <img src={thumbSrc(draft.productImageUrl, 120)} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover" /> : <span className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-[#F3F4F8] text-[10px] text-[#9CA3AF]">No photo</span>}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{sheet?.spokenName || "Choose a product"}</p>
                    <details className="mt-1 text-[12px] text-[#6B7280]">
                      <summary className="cursor-pointer font-semibold text-[#652DFF]">Product details</summary>
                      <textarea className={inputClass + " min-h-28"} readOnly value={sheet?.description || ""} placeholder="No confirmed facts for this SKU yet." aria-label="Product description" />
                      {sheet && sheet.withheld > 0 ? <p className="mt-1">{sheet.withheld} other statements stay out until they are confirmed for this SKU.</p> : null}
                      {sheet && sheet.listings.length > 1 ? (
                        <label className="mt-2 block font-semibold text-[#0B0F2B]">Shop
                          <select className={inputClass} aria-label="Shop listing" value={draft?.listingId || ""} onChange={(event) => void save({ listingId: event.target.value }).catch((err) => setError(err instanceof Error ? err.message : String(err)))}>
                            {sheet.listings.map((row) => <option key={row.id} value={row.id}>{row.marketplace} · {row.variantReview}</option>)}
                          </select>
                        </label>
                      ) : listing ? <p className="mt-2">Shop · {listing.marketplace} · {listing.variantReview}</p> : null}
                      {draft?.catalogProductId ? <a className="mt-2 inline-block font-semibold text-[#652DFF]" href={`/commerce/products?product=${draft.catalogProductId}`}>Edit facts</a> : null}
                    </details>
                  </div>
                </div>
                <input className={inputClass} placeholder="Search the catalog" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search SKU" />
                {query ? (
                  <div className="mt-2 grid gap-1">
                    {matches.map((row) => (
                      <button key={row.id} type="button" className="flex items-center gap-2 rounded-xl border border-[#E6E8EE] px-2 py-1.5 text-left text-[13px]" onClick={() => void pickProduct(row)} disabled={busy === "sku"}>
                        {row.image ? <img src={thumbSrc(row.image, 80)} alt="" className="h-10 w-10 rounded-lg object-cover" /> : <span className="grid h-10 w-10 place-items-center rounded-lg bg-[#F3F4F8] text-[10px] text-[#9CA3AF]">No photo</span>}
                        <span className="min-w-0 truncate">{row.title}</span>
                      </button>
                    ))}
                    {!matches.length ? <p className="text-[12px] text-[#6B7280]">No SKU matches.</p> : null}
                  </div>
                ) : null}
                {sheet ? <p className="mt-2 text-[12px] font-semibold">{sheet.spokenName}</p> : null}
                {sheet?.images.length ? (
                  <div className="mt-2 flex gap-2 overflow-x-auto">
                    {sheet.images.map((image) => (
                      <button key={image.url} type="button" className={cn("shrink-0 overflow-hidden rounded-xl border", draft?.productImageUrl === image.url ? "border-[#111827]" : "border-[#E6E8EE]")} onClick={() => void save({ productImageUrl: image.url }).catch((err) => setError(err instanceof Error ? err.message : String(err)))}>
                        <img src={thumbSrc(image.url, 160)} alt="" className="h-20 w-20 object-cover" />
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
              <label className="block text-[12px]">
                <span className="font-semibold">Market</span>
                <select
                  className={inputClass}
                  aria-label="Market"
                  value={draft?.market || "MY"}
                  onChange={(event) => {
                    const market = event.target.value;
                    const locale = markets.find((row) => row.id === market)?.locales[0] || "";
                    const marketPack = (draft?.marketPack || []).filter((row) => row.market !== market);
                    void save({ market, locale, marketPack }).catch((err) => setError(err instanceof Error ? err.message : String(err)));
                  }}
                >
                  {markets.map((row) => <option key={row.id} value={row.id}>{row.label}</option>)}
                </select>
              </label>
              <label className="block text-[12px] font-semibold">Spoken language
                <select className={inputClass} aria-label="Spoken language" value={draft?.locale || ""} onChange={(event) => void save({ locale: event.target.value }).catch((err) => setError(err instanceof Error ? err.message : String(err)))}>
                  {(sheet?.locales || markets.find((row) => row.id === (draft?.market || "MY"))?.locales || [draft?.locale || "en-MY"]).map((locale) => <option key={locale} value={locale}>{localeLabel(locale)}</option>)}
                </select>
              </label>
              {mode === "adapt" ? <div>
                <p className="text-[12px] font-semibold">Other countries</p>
                <p className="mt-1 text-[12px] text-[#6B7280]">Each ready country is one clone of this reference. Volume stays on this market. The voice can differ.</p>
                <div className="mt-2 flex flex-wrap gap-1">
                  {!sheet ? <p className="text-[12px] text-[#6B7280]">Choose a SKU to see which countries can be cloned.</p> : null}
                  {(sheet?.pack || []).filter((row) => row.market !== (draft?.market || "MY")).map((row) => {
                    const selected = (draft?.marketPack || []).some((item) => item.market === row.market);
                    return (
                      <button
                        key={row.market}
                        type="button"
                        aria-pressed={selected}
                        disabled={!row.ready && !selected}
                        title={row.ready ? row.locale : row.reason}
                        className={cn("rounded-full border px-3 py-1 text-[12px] font-semibold disabled:opacity-40", selected ? "border-[#111827] bg-[#111827] text-white" : "border-[#E6E8EE]")}
                        onClick={() => {
                          const current = draft?.marketPack || [];
                          const marketPack = selected ? current.filter((item) => item.market !== row.market) : [...current, { market: row.market, locale: row.locale }];
                          void save({ marketPack }).catch((err) => setError(err instanceof Error ? err.message : String(err)));
                        }}
                      >
                        {row.label}{row.ready ? "" : " · not ready"}
                      </button>
                    );
                  })}
                </div>
                {(draft?.blueprintBeats || []).length ? (
                  <ul className="mt-2 grid gap-1 text-[12px] text-[#374151]">
                    {draft?.blueprintBeats.map((beat) => (
                      <li key={`${beat.start}-${beat.end}`}>{beat.start.toFixed(1)}–{beat.end.toFixed(1)}s · {beat.productTouch === "replace" ? "Change the handling" : "Keep"} · {beat.action}</li>
                    ))}
                  </ul>
                ) : <p className="mt-2 text-[12px] text-[#6B7280]">Source beats are measured when a script is written or a clone is generated.</p>}
              </div> : null}
              <div className="grid gap-2 text-[12px]">
                {mode === "duplicate" ? <p className="font-semibold text-[#374151]">Generate uses the photo selected above as the only product.</p> : mode === "new" ? null : <>
                <label className="inline-flex items-center gap-2 font-semibold"><input type="checkbox" checked={draft?.replaceProduct !== false} onChange={(event) => void save({ replaceProduct: event.target.checked })} />Replace product</label>
                <label className="inline-flex items-center gap-2 font-semibold"><input type="checkbox" checked={draft?.replaceCreator === true} onChange={(event) => void save({ replaceCreator: event.target.checked })} />Replace person</label>
                <label className="inline-flex items-center gap-2 font-semibold"><input type="checkbox" checked={mode === "new" || draft?.replaceDialogue === true} disabled={mode === "new"} onChange={(event) => void save({ replaceDialogue: event.target.checked })} />Change dialogue</label>
                <label className="font-semibold">Audio
                  <select className={inputClass} aria-label="Audio policy" value={draft?.audioPolicy || "preserve"} onChange={(event) => void save({ audioPolicy: event.target.value })}>
                    <option value="preserve">Keep source audio</option>
                    <option value="replace">New speech</option>
                    <option value="translate">Translate speech</option>
                  </select>
                </label>
                <label className="font-semibold">Captions
                  <select className={inputClass} aria-label="Caption policy" value={draft?.captionPolicy || "keep"} onChange={(event) => void save({ captionPolicy: event.target.value })}>
                    <option value="keep">Keep untargeted text</option>
                    <option value="replace">Replace targeted text</option>
                    <option value="remove">Remove captions</option>
                  </select>
                </label>
                </>}
              </div>
              {needsScript ? <div>
                <p className="text-[12px] font-semibold">Duration</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {DURATION_PRESETS.map((preset) => {
                    const customActive = customPending || draft?.durationChoice === "custom" || !(DURATION_PRESETS as readonly number[]).includes(seconds);
                    const selected = !customActive && seconds === preset;
                    return (
                      <button key={preset} type="button" aria-pressed={selected} className={cn("rounded-full border px-3 py-1 text-[12px] font-semibold", selected ? "border-[#111827] bg-[#111827] text-white" : "border-[#E6E8EE]")} onClick={() => { setCustomPending(false); setCustomText(""); void save({ durationChoice: "preset", targetDurationSeconds: preset, durationSec: preset }).catch((err) => setError(err instanceof Error ? err.message : String(err))); }}>{preset}s</button>
                    );
                  })}
                  <label className="inline-flex items-center gap-2 text-[12px] font-semibold">
                    Custom
                    <input
                      className={inputClass + " mt-0 w-20" + ((customPending || draft?.durationChoice === "custom" || !(DURATION_PRESETS as readonly number[]).includes(seconds)) ? " border-[#111827]" : "")}
                      inputMode="numeric"
                      aria-label="Custom duration"
                      placeholder="23"
                      value={customPending ? customText : ((draft?.durationChoice === "custom" || !(DURATION_PRESETS as readonly number[]).includes(seconds)) ? String(seconds) : "")}
                      onChange={(event) => {
                        const value = event.target.value;
                        setCustomText(value);
                        setCustomPending(true);
                        if (!value.trim()) { setError("Enter a positive whole number of seconds."); return; }
                        const message = durationInputError(value);
                        if (message) { setError(message); return; }
                        setError("");
                        void save({ durationChoice: "custom", targetDurationSeconds: Number(value), durationSec: Number(value) }).then(() => setCustomPending(false)).catch((err) => setError(err instanceof Error ? err.message : String(err)));
                      }}
                    />
                  </label>
                </div>
                {limitNote ? <p className="mt-1 text-[12px] text-[#6B7280]">{limitNote}</p> : null}
                <div className="mt-3">
                  <p className="text-[12px] font-semibold">Follow reference for</p>
                  <div className="mt-2 flex flex-wrap gap-3 text-[12px]">
                    {([
                      ["styleStory", "Storytelling", "Order of the story"],
                      ["styleDelivery", "Delivery", "Pace, tone, pauses, and expression"],
                      ["styleCamera", "Camera", "Framing, angle, and movement"],
                      ["styleEditing", "Editing", "Cuts, transitions, and shot rhythm"],
                    ] as const).map(([key, label, help]) => (
                      <span key={key} className="inline-flex items-center gap-1">
                        <label className="inline-flex items-center gap-1">
                          <input type="checkbox" checked={draft?.[key] !== false} onChange={(event) => void save({ [key]: event.target.checked })} />
                          {label}
                        </label>
                        <button type="button" className="text-[#9CA3AF]" aria-label={help} title={help}>?</button>
                      </span>
                    ))}
                  </div>
                </div>
                <div className="mt-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="min-w-0 truncate text-[12px] text-[#374151]">{[draft?.personaRole, draft?.personaEnergy, draft?.personaEmotion, draft?.personaDialect, draft?.personaSetting].filter(Boolean).join(" · ") || "No persona yet."}</p>
                    <button type="button" className="shrink-0 text-[12px] font-semibold text-[#652DFF]" onClick={() => setPersonaOpen((open) => !open)}>{personaOpen ? "Close" : "Edit"}</button>
                  </div>
                  {personaOpen ? (
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <label className="text-[12px] font-semibold">Creator role
                        <input className={inputClass} aria-label="Creator role" value={draft?.personaRole || ""} placeholder="Beauty enthusiast" onChange={(event) => void save({ personaRole: event.target.value, timingStale: Boolean(draft?.dialog), dialogArchive: draft?.dialogArchive || draft?.dialog || "" })} />
                      </label>
                      <label className="text-[12px] font-semibold">Speaking energy
                        <input className={inputClass} aria-label="Speaking energy" value={draft?.personaEnergy || ""} placeholder="Calm, close" onChange={(event) => void save({ personaEnergy: event.target.value, timingStale: Boolean(draft?.dialog), dialogArchive: draft?.dialogArchive || draft?.dialog || "" })} />
                      </label>
                      <label className="text-[12px] font-semibold">Emotion
                        <input className={inputClass} aria-label="Emotion" value={draft?.personaEmotion || ""} onChange={(event) => void save({ personaEmotion: event.target.value, timingStale: Boolean(draft?.dialog), dialogArchive: draft?.dialogArchive || draft?.dialog || "" })} />
                      </label>
                      <label className="text-[12px] font-semibold">Dialect
                        <input className={inputClass} aria-label="Dialect" value={draft?.personaDialect || ""} placeholder={localeLabel(draft?.locale || "")} onChange={(event) => void save({ personaDialect: event.target.value, timingStale: Boolean(draft?.dialog), dialogArchive: draft?.dialogArchive || draft?.dialog || "" })} />
                      </label>
                      <label className="text-[12px] font-semibold sm:col-span-2">Wardrobe and setting
                        <input className={inputClass} aria-label="Wardrobe and setting" value={draft?.personaSetting || ""} placeholder="Bathroom, plain top" onChange={(event) => void save({ personaSetting: event.target.value, timingStale: Boolean(draft?.dialog), dialogArchive: draft?.dialogArchive || draft?.dialog || "" })} />
                      </label>
                      <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
                        <Btn type="button" variant="ghost" disabled={busy === "persona" || !draft?.referenceId} onClick={() => void suggestPersona()}>{busy === "persona" ? "Suggesting…" : "Suggest persona"}</Btn>
                        {personaHint ? <p className="text-[12px] text-[#6B7280]">{personaHint}</p> : null}
                      </div>
                    </div>
                  ) : null}
                </div>
                <details className="mt-2 text-[12px] text-[#6B7280]">
                  <summary>Advanced settings</summary>
                  <label className="mt-2 block font-semibold text-[#0B0F2B]">Script writer
                    <select className={inputClass} aria-label="Script writer" value={draft?.scriptWriter || "gpt-6-astra"} onChange={(event) => void save({ scriptWriter: event.target.value })}>
                      <option value="gpt-6-astra">gpt-6-astra · medium reasoning</option>
                      <option value="gpt-6.1-sol">gpt-6.1-sol · lower cost</option>
                    </select>
                  </label>
                  <p className="mt-1">{scriptProvenance({ dialog: draft?.dialog || "", model: draft?.scriptModelReturned || "" })}{draft?.scriptRequestId ? ` Request ${draft.scriptRequestId}.` : ""} Photos use the image generator. Video uses {draft?.videoModel || SEEDANCE_MODEL_ID}. Persona suggestions use gpt-6-luna and do not write the script.</p>
                  <p className="mt-1">Reference analysis: {draft?.referenceEvidenceStatus === "ready" ? "Ready" : draft?.referenceEvidenceStatus === "partial" || draft?.referenceEvidenceStatus === "missing" ? "Failed" : "Pending"}.{draft?.referenceEvidenceNote ? ` ${draft.referenceEvidenceNote}` : " Write reads the selected video. A poster is not analysis."}</p>
                  <label className="mt-2 block font-semibold text-[#0B0F2B]">Speech mode
                    <select className={inputClass} aria-label="Speech mode" value={draft?.speechMode || ""} onChange={(event) => void save({ speechMode: event.target.value, timingStale: Boolean(draft?.dialog), dialogArchive: draft?.dialogArchive || draft?.dialog || "" })}>
                      <option value="">Auto · {draft?.referenceSpeechMode === "talking" ? "talking demo" : draft?.referenceSpeechMode === "voiceover" ? "off-screen voiceover" : draft?.referenceSpeechMode === "silent" ? "silent demo" : "unknown until analysis"}</option>
                      <option value="talking">Talking demo</option>
                      <option value="voiceover">Off-screen voiceover</option>
                      <option value="silent">Silent demo</option>
                    </select>
                  </label>
                </details>
                <p className="mt-3 text-[12px] font-semibold">Hook approach</p>
                <div className="mt-2 flex flex-wrap gap-1">
                  {WIZARD_HOOKS.map((hook) => (
                    <button key={hook.id} type="button" className={cn("rounded-full border px-3 py-1 text-[12px] font-semibold", draft?.hook === hook.id ? "border-[#111827] bg-[#111827] text-white" : "border-[#E6E8EE]")} onClick={() => void save({ hook: hook.id satisfies WizardHook }).catch((err) => setError(err instanceof Error ? err.message : String(err)))}>{hook.label}</button>
                  ))}
                </div>
                <details className="mt-1 text-[12px] text-[#6B7280]">
                  <summary>Hook details</summary>
                  <p className="mt-1">{resolveHookApproach(draft?.hook || "auto", { speechMode: resolvedSpeechMode(draft?.speechMode || "", draft?.referenceSpeechMode || ""), action: actionFit.plan }).reason}</p>
                  <p className="mt-1">{actionFit.plan}</p>
                </details>
                <ScriptWorkspace
                  dialog={draft?.dialog || ""}
                  onChange={(next) => { dialogRef.current = next; setDraft((current) => current ? { ...current, dialog: next } : current); }}
                  onBlur={(next) => { void save({ dialog: next }).catch((err) => setError(err instanceof Error ? err.message : String(err))); }}
                />
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Btn type="button" variant="ghost" disabled={busy === "dialog" || customPending || !sheet?.facts.some((row) => row.source !== "UGC")} onClick={() => void writeDialog()}>{busy === "dialog" ? "Writing…" : customPending ? "Custom duration isn't valid" : draft?.dialog && draft.scriptForSeconds > 0 && draft.scriptForSeconds !== seconds ? `Update to ${seconds}s` : error ? "Retry" : draft?.dialog ? "Update script" : "Write script"}</Btn>
                  {draft?.dialog && draft.scriptForSeconds > 0 && draft.scriptForSeconds !== seconds ? <span className="text-[12px] text-[#92400E]">Duration mismatch.</span> : !customPending && error ? <span className="text-[12px] text-[#B91C1C]">Writing failed.</span> : draft?.dialog && (draft.timingStale || !draft.scriptModelReturned) ? <span className="text-[12px] text-[#92400E]">Needs update.</span> : null}
                  <details className="text-[12px]">
                    <summary className="cursor-pointer font-semibold text-[#652DFF]">Refine</summary>
                    <div className="mt-1 grid gap-1">
                      {["More natural", "Match reference delivery", "Rewrite opening", "Softer CTA"].map((label) => (
                        <button key={label} type="button" className="text-left font-semibold text-[#652DFF] disabled:opacity-45" disabled={busy === "dialog" || !draft?.dialog} onClick={() => void reviseScript(label)}>{label}</button>
                      ))}
                    </div>
                  </details>
                  {draft?.dialogArchive ? <button type="button" className="text-[12px] font-semibold text-[#374151]" onClick={() => void undoScript()}>Undo</button> : null}
                  <details className="text-[12px] text-[#6B7280]">
                    <summary>History</summary>
                    <p className="mt-1">{scriptProvenance({ dialog: draft?.dialog || "", model: draft?.scriptModelReturned || "" })}{draft?.scriptRequestId ? ` Request ${draft.scriptRequestId}.` : ""}</p>
                    {draft?.brief ? <p className="mt-1">{draft.brief}</p> : null}
                    {draft?.dialogArchive ? <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap">{draft.dialogArchive}</pre> : <p className="mt-1">No earlier version.</p>}
                    <p className="mt-1">{draft?.videoModel || SEEDANCE_MODEL_ID} via {SEEDANCE_PROVIDER}. A {seconds}s request sends duration {seconds} when it is between {SEEDANCE_MIN_SECONDS} and {SEEDANCE_MAX_SECONDS}.</p>
                  </details>
                </div>
              </div> : mode === "adapt" ? (
                <div className="grid gap-1 text-[12px] text-[#374151]">
                  <p className="font-semibold">Duration: Same as reference · {reference?.seconds || "—"}s</p>
                  <p>{actionFit.fit === "compatible" ? "The source performance stays. Only the checked changes are edited." : "This reference action does not fit the product."}</p>
                </div>
              ) : null}
              <div className="flex justify-between">
                <Btn type="button" variant="ghost" onClick={() => setStep(0)}>Back</Btn>
                <Btn type="button" disabled={mode !== "duplicate" && draft?.replaceProduct !== false && !draft?.productImageUrl} onClick={() => setStep(2)}>Continue</Btn>
              </div>
            </section>
          ) : null}

          {step === 2 ? (
            <section className="grid gap-3 rounded-2xl border border-[#E6E8EE] bg-white p-4">
              {!needsCreator ? (
                <div className="grid gap-2">
                  <p className="text-sm font-semibold">{mode === "duplicate" ? "Person changes" : "Person stays in the source"}</p>
                  <p className="text-[12px] text-[#6B7280]">{mode === "duplicate" ? "Duplicate uses a different generated adult for this market. No face photo. The background changes with them." : "Turn on Replace person in Changes when this edit should use a saved, generated, or uploaded creator."}</p>
                  <div className="flex justify-between">
                    <Btn type="button" variant="ghost" onClick={() => setStep(1)}>Back</Btn>
                    <Btn type="button" onClick={() => setStep(3)}>Continue</Btn>
                  </div>
                </div>
              ) : <div className="grid gap-3">
              <div>
                <p className="text-sm font-semibold">Creator</p>
                <p className="mt-1 text-[12px] text-[#6B7280]">{template?.face === "out" ? "This reference keeps the face out of frame. The photo is only so the hands match. The same photo and voice are reused for every ad unless you turn variation on." : "One adult for this market. The same photo and voice are reused for every ad unless you turn variation on."}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {([
                  ["saved", "Saved creator"],
                  ["generate", "Generate creator"],
                  ["upload", "Upload photo"],
                ] as const).map(([mode, label]) => (
                  <button key={mode} type="button" aria-pressed={draft?.creatorMode === mode} className={cn("rounded-full border px-3 py-1 text-[12px] font-semibold", draft?.creatorMode === mode ? "border-[#111827] bg-[#111827] text-white" : "border-[#E6E8EE]")} onClick={() => void save({ creatorMode: mode }).catch((err) => setError(err instanceof Error ? err.message : String(err)))}>{label}</button>
                ))}
              </div>
              <div className="rounded-xl border border-[#E6E8EE] p-3">
                <p className="text-[12px] font-semibold">Reference video</p>
                {reference ? (
                  <div className="mt-2 flex gap-3">
                    <img src={`${reference.posterUrl}?v=${reference.seconds}`} alt="" className="h-24 w-14 rounded-lg object-cover" />
                    <p className="text-[12px] text-[#374151]">Reference video · {reference.label} · {reference.seconds || "—"}s. This person is not the creator.</p>
                  </div>
                ) : <p className="mt-1 text-[12px] text-[#6B7280]">No reference video selected.</p>}
              </div>
              <div className="rounded-xl border border-[#111827] p-3">
                <p className="text-sm font-semibold">Selected creator</p>
                <p className="mt-1 text-[12px] text-[#6B7280]">{creatorState === "timed-out" ? "Timed out. The job is still marked running, so Retry stays off." : creatorState === "queued" ? "Queued." : creatorState === "generating" ? (stillJob?.progress || "Generating.") : creatorState === "failed" ? "Failed." : creatorReady ? "Ready." : "No creator selected yet."}</p>
                {creatorReady && draft?.stillUrl ? <img src={draft.stillUrl} alt="Selected creator" className="mt-2 aspect-[9/16] max-h-80 rounded-xl object-cover" /> : null}
                {draft?.stillError ? <p className="mt-2 text-[12px] text-[#B91C1C]">{draft.stillError}</p> : null}
                {stillJob?.error && creatorState === "failed" ? <p className="mt-1 text-[12px] text-[#B91C1C]">{stillJob.error}</p> : null}
              </div>
              {draft?.creatorMode === "saved" ? (
                <label className="block text-[12px] font-semibold">Saved creator
                  <select className={inputClass} aria-label="Saved creator" value={draft?.savedCharacterId || ""} onChange={(event) => {
                    const value = event.target.value;
                    const factory = factoryCreators.find((item) => item.id === value);
                    const character = savedCreators.find((item) => item.id === value);
                    const stillUrl = factory?.stillUrl || character?.identityUrl || character?.thumbUrl || "";
                    void save({
                      creatorMode: "saved",
                      savedCharacterId: value,
                      stillUrl,
                      stillSource: "saved",
                      ...(factory?.voiceId ? { voiceId: factory.voiceId } : {}),
                      ...(factory?.look ? { look: factory.look } : {}),
                      ...(factory ? fillEmptyPersona(factory) : {}),
                    }).catch((err) => setError(err instanceof Error ? err.message : String(err)));
                  }}>
                    <option value="">Choose a saved creator</option>
                    {factoryCreators.length ? <optgroup label="Saved in Factory">{factoryCreators.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</optgroup> : null}
                    <optgroup label="Character library">{savedCreators.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</optgroup>
                  </select>
                </label>
              ) : null}
              {draft?.creatorMode !== "saved" ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="text-[12px] font-semibold">Presentation
                    <select className={inputClass} aria-label="Presentation" value={draft?.look?.presentation || ""} onChange={(event) => setLook({ presentation: event.target.value as CreatorLook["presentation"] })}>
                      <option value="">Choose</option>
                      <option value="woman">Woman</option>
                      <option value="man">Man</option>
                    </select>
                  </label>
                  <label className="text-[12px] font-semibold">Age range
                    <select className={inputClass} aria-label="Age range" value={draft?.look?.age || ""} onChange={(event) => setLook({ age: event.target.value as CreatorLook["age"] })}>
                      <option value="">Choose</option>
                      <option value="20s">20–29 years</option>
                      <option value="30s">30–39 years</option>
                    </select>
                  </label>
                  <details className="sm:col-span-2 text-[12px]">
                    <summary className="font-semibold">Hair, skin, and wardrobe</summary>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <label className="font-semibold">Hair
                        <select className={inputClass} aria-label="Hair" value={draft?.look?.hair || ""} onChange={(event) => setLook({ hair: event.target.value })}>
                          <option value="">Choose</option>
                          {CREATOR_HAIR.map((row) => <option key={row} value={row}>{row}</option>)}
                        </select>
                      </label>
                      <label className="font-semibold">Skin
                        <select className={inputClass} aria-label="Skin" value={draft?.look?.skin || ""} onChange={(event) => setLook({ skin: event.target.value })}>
                          <option value="">Choose</option>
                          {CREATOR_SKIN.map((row) => <option key={row} value={row}>{row}</option>)}
                        </select>
                      </label>
                      <label className="font-semibold sm:col-span-2">Wardrobe
                        <select className={inputClass} aria-label="Wardrobe" value={draft?.look?.wardrobe || ""} onChange={(event) => setLook({ wardrobe: event.target.value })}>
                          <option value="">Choose</option>
                          {CREATOR_WARDROBE.map((row) => <option key={row} value={row}>{row}</option>)}
                        </select>
                      </label>
                    </div>
                  </details>
                </div>
              ) : null}
              <div className="rounded-xl bg-[#F8F8FB] p-3 text-[12px]">
                <p className="font-semibold">Persona</p>
                <p className="mt-1 text-[#374151]">{[draft?.personaRole, draft?.personaEnergy, draft?.personaEmotion, draft?.personaDialect, draft?.personaSetting].filter(Boolean).join(" · ") || "No persona yet. Suggest one on Preview & script."}</p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <input className={inputClass} aria-label="Creator role override" value={draft?.personaRole || ""} placeholder="Role" onChange={(event) => void save({ personaRole: event.target.value })} />
                  <input className={inputClass} aria-label="Speaking energy override" value={draft?.personaEnergy || ""} placeholder="Energy" onChange={(event) => void save({ personaEnergy: event.target.value })} />
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {draft?.creatorMode === "generate" ? <Btn type="button" disabled={!draft?.look || busy === "still" || creatorBusy} onClick={() => void generatePerson()}>{creatorBusy ? (creatorState === "timed-out" ? "Timed out" : (stillJob?.progress || "Generating…")) : creatorState === "failed" ? "Retry creator" : "Generate creator"}</Btn> : null}
                {draft?.creatorMode === "upload" ? (
                  <label className="inline-flex cursor-pointer items-center rounded-xl border border-[#E6E8EE] px-3.5 py-2 text-[13px] font-semibold">
                    Upload photo
                    <input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" aria-label="Upload creator photo" onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = "";
                      if (file) void uploadPerson(file);
                    }} />
                  </label>
                ) : null}
                {creatorReady ? (
                  <>
                    <input className={inputClass + " mt-0 w-40"} aria-label="Creator name" placeholder="Creator name" value={creatorName} onChange={(event) => setCreatorName(event.target.value)} />
                    <Btn type="button" variant="ghost" disabled={busy === "save-creator"} onClick={() => void saveCreator()}>{busy === "save-creator" ? "Saving…" : "Save creator"}</Btn>
                  </>
                ) : null}
              </div>
              <p className="text-[12px] text-[#6B7280]">{draft?.audioPolicy === "preserve" && mode !== "new" ? "Source audio stays. No new voice is generated." : "New speech is generated with the video. A voice name is only a style note."}</p>
              <div className="flex justify-between">
                <Btn type="button" variant="ghost" onClick={() => setStep(1)}>Back</Btn>
                <Btn type="button" disabled={(needsCreator && !creatorReady) || creatorBusy} onClick={() => setStep(3)}>Continue</Btn>
              </div>
            </div>}
            </section>
          ) : null}

          {step === 3 ? (
            <section className="grid gap-4 rounded-2xl border border-[#E6E8EE] bg-white p-4">
              <div>
                <p className="text-sm font-semibold">Variants</p>
                <p className="mt-1 text-[12px] text-[#6B7280]">{mode === "duplicate" ? "Each take is the same SKU with a new person and background." : mode === "adapt" ? "Volume is takes of this edit. Each other country is one clone." : `New ads are ${seconds} seconds.`} {mode === "new" ? "" : mode === "duplicate" ? "Length is chosen by the model." : `Duration follows the reference, ${reference?.seconds || "—"}s.`}</p>
                {mode === "duplicate" ? null : <label className="mt-2 inline-flex items-center gap-2 text-[12px] font-semibold">
                  <input type="checkbox" checked={draft?.varyCreator === true} onChange={(event) => void save({ varyCreator: event.target.checked })} />
                  Vary pose and expression. The same creator photo still goes to every ad.
                </label>}
                <div className="mt-2 flex flex-wrap gap-1">
                  {[1, 5, 10].map((count) => (
                    <button key={count} type="button" className={cn("rounded-full border px-3 py-1 text-[12px] font-semibold", !customVolume && draft?.volume === count ? "border-[#111827] bg-[#111827] text-white" : "border-[#E6E8EE]")} onClick={() => { setCustomVolume(false); void save({ volume: count }).catch((err) => setError(err instanceof Error ? err.message : String(err))); }}>x{count}</button>
                  ))}
                  <button type="button" className={cn("rounded-full border px-3 py-1 text-[12px] font-semibold", customVolume ? "border-[#111827] bg-[#111827] text-white" : "border-[#E6E8EE]")} onClick={() => setCustomVolume(true)}>Custom</button>
                </div>
                {customVolume ? <input className={inputClass + " max-w-[8rem]"} type="number" min={1} max={10} aria-label="Custom volume" value={draft?.volume || 1} onChange={(event) => void save({ volume: Number(event.target.value) }).catch((err) => setError(err instanceof Error ? err.message : String(err)))} /> : null}
              </div>
              <div>
                <p className="text-sm font-semibold">Video model</p>
                <select className={inputClass} aria-label="Video model" value={draft?.videoModel || DREAMINA_MODELS[0].id} onChange={(event) => void save({ videoModel: event.target.value })}>
                  {DREAMINA_MODELS.map((model) => <option key={model.id} value={model.id}>{model.label}</option>)}
                </select>
                <p className="mt-1 text-[12px] text-[#6B7280]">BytePlus Dreamina. One clip, 4–30 seconds, 720p, with audio. The dollar figure below is only a local estimate.</p>
              </div>
              <div>
                <p className="text-sm font-semibold">Duration</p>
                <p className="mt-1 text-[12px] text-[#6B7280]">Same finished length as the script. {seconds}s selected.{limitNote ? ` ${limitNote}` : ""}</p>
              </div>
              <div>
                <p className="text-sm font-semibold">Ratio</p>
                <div className="mt-2 flex gap-1">
                  {(["9:16", "16:9", "1:1"] as WizardRatio[]).map((ratio) => (
                    <button key={ratio} type="button" className={cn("rounded-full border px-3 py-1 text-[12px] font-semibold", draft?.ratio === ratio ? "border-[#111827] bg-[#111827] text-white" : "border-[#E6E8EE]")} onClick={() => void save({ ratio: asRatio(ratio) }).catch((err) => setError(err instanceof Error ? err.message : String(err)))}>{ratio}</button>
                  ))}
                </div>
              </div>
              <div className="flex justify-between">
                <Btn type="button" variant="ghost" onClick={() => setStep(2)}>Back</Btn>
                <Btn type="button" disabled={needsScript && !draft?.dialog.trim()} onClick={() => setStep(4)}>Next</Btn>
              </div>
            </section>
          ) : null}

          {step === 4 ? (
            <section className="grid gap-3 rounded-2xl border border-[#E6E8EE] bg-white p-4">
              <p className="text-sm font-semibold">{mode === "duplicate" ? "Duplicate · one product, new person" : mode === "adapt" ? `Adapt · same length as the reference, ${reference?.seconds || "—"}s` : `New · ${seconds}s`}</p>
              <p className="text-[12px] text-[#6B7280]">{mode === "duplicate" ? "Only the SKU photo is the product. A face clip is not sent." : `${draft?.audioPolicy === "preserve" && mode !== "new" ? "Audio: keep source." : "Audio: new speech."} ${draft?.captionPolicy === "keep" ? "Captions: keep untargeted text." : draft?.captionPolicy === "remove" ? "Captions: remove." : "Captions: replace targeted text."} ${(draft?.marketPack || []).length && mode === "adapt" ? " Country clones translate the speech and replace captions. A silent reference stays silent." : ""}`}</p>
              <ul className="grid gap-1 text-[12px]">
                {mode === "duplicate" ? <>
                  <Check done={pickedClip} label={template ? `${template.id} · ${template.title}` : "Reference"} />
                  <Check done={Boolean(draft?.productImageUrl)} label="One product photo" />
                  <Check done={Boolean(draft?.market && draft?.locale)} label={`${draft?.market || "Market"} · ${localeLabel(draft?.locale || "")}`} />
                </> : mode === "adapt" ? <>
                  <Check done={pickedClip} label={template ? `${template.id} · ${template.title}` : "Reference"} />
                  <Check done={draft?.replaceProduct === false || Boolean(draft?.productImageUrl)} label="Product" />
                  <Check done={Boolean(draft?.market && draft?.locale)} label={`${draft?.market || "Market"} · ${localeLabel(draft?.locale || "")}`} />
                </> : <>
                  <Check done={Boolean(draft?.dialog.trim())} label="Script" />
                  <Check done={Boolean(draft?.stillUrl)} label="Creator still" />
                  <Check done={Boolean(draft?.productImageUrl)} label="Product photo" />
                </>}
                <li className="text-[#374151]">{DREAMINA_MODELS.find((model) => model.id === (draft?.videoModel || DREAMINA_MODELS[0].id))?.label} · {mode === "new" ? seconds : (reference?.seconds || seconds)}s · {draft?.ratio || "9:16"} · hook {draft?.hook || "auto"} · {draft?.volume || 1} in {draft?.market || "MY"}{(draft?.marketPack || []).length && mode === "adapt" ? ` · ${(draft?.marketPack || []).map((row) => row.market).join(", ")}` : ""}</li>
              </ul>
              <p className="text-sm font-semibold">{adCount} ad{adCount === 1 ? "" : "s"} · ${cost.toFixed(2)}</p>
              {blockers.length ? <p className="text-[12px] text-[#B91C1C]">{blockers[0]}</p> : null}
              {draft?.clipError && !staleModelError(draft.clipError, draft.videoModel || "") ? <p className="text-[12px] text-[#B91C1C]">{draft.clipError}</p> : null}
              {draft?.clipError && staleModelError(draft.clipError, draft.videoModel || "") ? <p className="text-[12px] text-[#6B7280]">The last attempt failed on Seedance 2.0, which this account has not activated. That failure does not block the model selected now.</p> : null}
              {!clipJobs.length ? <p className="text-[12px] text-[#6B7280]">No video yet.</p> : null}
              {clipJobs.some((row) => row.status && !(row.error && staleModelError(row.error, draft?.videoModel || ""))) ? (
                <ul className="grid gap-1 text-[12px]">
                  {clipJobs.filter((row) => !(row.error && staleModelError(row.error, draft?.videoModel || ""))).map((row, index) => <li key={row.id}>Ad {index + 1} · {row.status || "queued"}{row.error ? ` · ${row.error}` : ""}</li>)}
                </ul>
              ) : null}
              <div className="flex justify-between">
                <Btn type="button" variant="ghost" onClick={() => setStep(3)}>Back</Btn>
                <Btn type="button" disabled={Boolean(blockers.length) || busy === "generate"} onClick={() => void generateAds()}>{busy === "generate" ? "Queuing…" : `Generate ${adCount} ad${adCount === 1 ? "" : "s"}`}</Btn>
              </div>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function NewReferenceButton({ busy, onFile }: { busy: boolean; onFile: (file: File | null) => void }) {
  return (
    <label className={cn("inline-flex cursor-pointer items-center rounded-xl bg-[#652DFF] px-3.5 py-2 text-[13px] font-semibold text-white", busy && "pointer-events-none opacity-45")}>
      {busy ? "Adding…" : "Upload"}
      <input
        className="sr-only"
        type="file"
        accept="video/mp4,video/webm,video/quicktime,.mp4,.mov,.webm"
        aria-label="New reference"
        disabled={busy}
        onChange={(event) => {
          const file = event.target.files?.[0] || null;
          event.target.value = "";
          onFile(file);
        }}
      />
    </label>
  );
}

function ReferenceClipCard({ clip, picked, busy, onPick, onMove }: { clip: TemplateClip; picked: boolean; busy: boolean; onPick: () => void; onMove: (templateId: string) => void }) {
  return (
    <div className={cn("flex min-w-0 flex-col overflow-hidden rounded-xl border bg-white", picked ? "border-[#111827]" : "border-[#E6E8EE]")}>
      <button type="button" className="flex min-w-0 flex-1 flex-col text-left" aria-pressed={picked} onClick={onPick}>
        <img src={`${clip.posterUrl}?v=${clip.seconds}`} alt="" className="aspect-[9/16] w-full shrink-0 object-cover" />
        <span className="min-w-0 px-2 pt-2">
          <span className="block truncate text-[13px] font-semibold">{clip.label}</span>
          <span className="mt-1 block pb-2 text-[11px] text-[#9CA3AF]">{clip.templateId ? `${clip.templateId} · ${clip.seconds || "—"}s` : "Not filed"}</span>
        </span>
      </button>
      <select
        className="mx-2 mb-2 rounded-lg border border-[#E6E8EE] bg-white px-1 py-1 text-[11px]"
        aria-label={`Move ${clip.label}`}
        value={clip.templateId}
        disabled={busy}
        onChange={(event) => {
          if (event.target.value) onMove(event.target.value);
        }}
      >
        {!clip.templateId ? <option value="">Not filed</option> : null}
        {TEMPLATE_FAMILIES.map((family) => (
          <optgroup key={family.id} label={family.label}>
            {UGC_TEMPLATES.filter((row) => row.family === family.id).map((row) => (
              <option key={row.id} value={row.id}>{row.id} · {row.title}</option>
            ))}
          </optgroup>
        ))}
      </select>
    </div>
  );
}

function Check({ done, label }: { done: boolean; label: string }) {
  return <li className={done ? "text-[#166534]" : "text-[#6B7280]"}>{done ? "Ready" : "Missing"} · {label}</li>;
}

function ScriptWorkspace({ dialog, onChange, onBlur }: { dialog: string; onChange: (next: string) => void; onBlur: (next: string) => void }) {
  const [tab, setTab] = useState<"script" | "scenes">("script");
  const [open, setOpen] = useState(0);
  const [screenOn, setScreenOn] = useState<Record<number, boolean>>({});
  const [spokenDraft, setSpokenDraft] = useState<string | null>(null);
  const beats = parseScriptBeats(dialog);
  function commit(nextBeats: ScriptBeat[], save: boolean) {
    const next = formatScriptBeats(nextBeats);
    onChange(next);
    if (save) onBlur(next);
  }
  if (beats.length < 2) {
    return dialog.trim() ? (
      <details className="mt-3 text-[12px] text-[#6B7280]">
        <summary>Current text</summary>
        <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap text-[#374151]">{dialog}</pre>
      </details>
    ) : null;
  }
  const canonical = beats.map((beat) => beat.spoken).join("\n");
  const timing = plannedSpeech(dialog);
  return (
    <div className="mt-3 min-w-0">
      <div className="flex gap-1" role="tablist" aria-label="Script view">
        {(["script", "scenes"] as const).map((id) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={cn("rounded-full border px-3 py-1 text-[12px] font-semibold", tab === id ? "border-[#111827] bg-[#111827] text-white" : "border-[#E6E8EE]")} onClick={() => setTab(id)}>{id === "script" ? "Script" : "Scenes"}</button>
        ))}
      </div>
      {tab === "script" ? (
        <div className="mt-2">
          <textarea
            className={inputClass + " min-h-32"}
            aria-label="Script"
            value={spokenDraft ?? canonical}
            onChange={(event) => setSpokenDraft(event.target.value)}
            onBlur={(event) => {
              const lines = event.target.value.split("\n");
              if (lines.length === beats.length) commit(beats.map((beat, index) => ({ ...beat, spoken: lines[index] })), true);
              setSpokenDraft(null);
            }}
          />
          <p className="mt-1 text-[12px] text-[#6B7280]">Estimated speech {timing.speechSec.toFixed(1)}s. A blank line keeps that scene silent.</p>
        </div>
      ) : (
        <div className="mt-2 grid gap-2">
          {beats.map((beat, index) => {
            const expanded = open === index;
            const showScreen = Boolean(beat.onScreen) || screenOn[index];
            return (
              <div key={`${beat.start}-${index}`} className="min-w-0 rounded-xl border border-[#E6E8EE] p-2">
                <button type="button" className="flex w-full min-w-0 items-center justify-between gap-2 text-left" aria-expanded={expanded} onClick={() => setOpen(expanded ? -1 : index)}>
                  <span className="min-w-0">
                    <span className="block text-[12px] font-semibold">{beat.start}–{beat.end}s · {beat.visual.split(/[.—]/)[0]?.trim().slice(0, 42) || `Scene ${index + 1}`}</span>
                    <span className="block truncate text-[12px] text-[#6B7280]">{beat.spoken || "Silent"}</span>
                  </span>
                </button>
                {expanded ? (
                  <div className="mt-2 grid gap-2">
                    <label className="text-[12px] font-semibold">Dialogue
                      <textarea className={inputClass} aria-label={`Scene ${index + 1} dialogue`} value={beat.spoken} onChange={(event) => commit(beats.map((row, rowIndex) => rowIndex === index ? { ...row, spoken: event.target.value } : row), false)} onBlur={(event) => commit(beats.map((row, rowIndex) => rowIndex === index ? { ...row, spoken: event.target.value } : row), true)} />
                    </label>
                    <label className="text-[12px] font-semibold">Action
                      <textarea className={inputClass} aria-label={`Scene ${index + 1} action`} value={beat.visual} onChange={(event) => commit(beats.map((row, rowIndex) => rowIndex === index ? { ...row, visual: event.target.value } : row), false)} onBlur={(event) => commit(beats.map((row, rowIndex) => rowIndex === index ? { ...row, visual: event.target.value } : row), true)} />
                    </label>
                    <label className="text-[12px] font-semibold">Delivery
                      <input className={inputClass} aria-label={`Scene ${index + 1} delivery`} value={beat.delivery} onChange={(event) => commit(beats.map((row, rowIndex) => rowIndex === index ? { ...row, delivery: event.target.value } : row), false)} onBlur={(event) => commit(beats.map((row, rowIndex) => rowIndex === index ? { ...row, delivery: event.target.value } : row), true)} />
                    </label>
                    <details className="text-[12px]">
                      <summary>Advanced</summary>
                      <div className="mt-2 grid gap-2">
                        <label className="font-semibold">Shot
                          <input className={inputClass} aria-label={`Scene ${index + 1} shot`} value={beat.shot} onChange={(event) => commit(beats.map((row, rowIndex) => rowIndex === index ? { ...row, shot: event.target.value } : row), false)} onBlur={(event) => commit(beats.map((row, rowIndex) => rowIndex === index ? { ...row, shot: event.target.value } : row), true)} />
                        </label>
                        <label className="font-semibold">Gaze
                          <input className={inputClass} aria-label={`Scene ${index + 1} gaze`} value={beat.gaze} onChange={(event) => commit(beats.map((row, rowIndex) => rowIndex === index ? { ...row, gaze: event.target.value } : row), false)} onBlur={(event) => commit(beats.map((row, rowIndex) => rowIndex === index ? { ...row, gaze: event.target.value } : row), true)} />
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <label className="font-semibold">Start
                            <input className={inputClass} aria-label={`Scene ${index + 1} start`} value={beat.start} onChange={(event) => commit(beats.map((row, rowIndex) => rowIndex === index ? { ...row, start: event.target.value } : row), false)} onBlur={(event) => commit(beats.map((row, rowIndex) => rowIndex === index ? { ...row, start: event.target.value } : row), true)} />
                          </label>
                          <label className="font-semibold">End
                            <input className={inputClass} aria-label={`Scene ${index + 1} end`} value={beat.end} onChange={(event) => commit(beats.map((row, rowIndex) => rowIndex === index ? { ...row, end: event.target.value } : row), false)} onBlur={(event) => commit(beats.map((row, rowIndex) => rowIndex === index ? { ...row, end: event.target.value } : row), true)} />
                          </label>
                        </div>
                      </div>
                    </details>
                    {showScreen ? (
                      <label className="text-[12px] font-semibold">On-screen text
                        <input className={inputClass} aria-label={`Scene ${index + 1} on-screen text`} value={beat.onScreen} onChange={(event) => commit(beats.map((row, rowIndex) => rowIndex === index ? { ...row, onScreen: event.target.value } : row), false)} onBlur={(event) => commit(beats.map((row, rowIndex) => rowIndex === index ? { ...row, onScreen: event.target.value } : row), true)} />
                      </label>
                    ) : (
                      <button type="button" className="text-left text-[12px] font-semibold text-[#652DFF]" onClick={() => setScreenOn((current) => ({ ...current, [index]: true }))}>Add on-screen text</button>
                    )}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
