"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Camera, ArrowUpRight, ChevronDown, Clapperboard, CopyPlus, Ellipsis, Film, Globe, Image as ImageIcon, Images, LockKeyhole, Pencil, ScanFace, Shirt, Sliders, ShoppingBag, SlidersHorizontal, Trash2, WandSparkles } from "lucide-react";
import { MARKETS } from "@/lib/markets";
import "./CharacterWorkspace.css";
import "./CharacterCompose.css";
import "./workspace/CharacterVideo.css";
import "./CharacterControls.css";
import { createPortal } from "react-dom";
import { isMinorLook, type Character, type CharacterSlot } from "@/lib/character-types";
import { cn } from "@/lib/cn";
import { CountryChips } from "@/components/CountryChips";
import { useGpu } from "@/components/GpuStatus";
import { CharacterGallery, type GalleryJob } from "@/components/create/CharacterGallery";
import { PRESET_CATEGORIES, presetBlurb, presetLabel, presetNegative, presetPreview, presetPrompt, subjectPlate, type PresetCategory, type PresetOption } from "@/lib/prompt-presets";
import { SHOT_PRESETS, compileShotPrompt, editUsesShot, type ShotPreset } from "@/lib/shot-presets";
import { isProductMediaUrl } from "@/lib/media-kind";
import { thumbSrc } from "@/lib/media-url";
import { ProductPicker } from "@/components/create/ProductPicker";
import { MAX_PRODUCT_PHOTOS, selectProductUrls, uploadProductFiles } from "./productPhotos";
import { compileCharacterPrompt, looksLikeNewPhotoshoot } from "@/lib/prompt-compile";
import { quoteMotionBar } from "@/lib/cloud-rates";
import { isWanEngine } from "@/lib/job-gpu";
import { AffiliateCanvas } from "@/components/create/workspace/AffiliateCanvas";
import { useSelectionTask } from "@/components/create/workspace/useSelectionTask";
import { I2VCanvas } from "@/components/create/workspace/I2VCanvas";
import { SoonCanvas } from "@/components/create/workspace/SoonCanvas";
import { ReplicateCanvas } from "@/components/create/workspace/ReplicateCanvas";
import { CloneVideoGate } from "@/components/video-analysis/CloneVideoGate";
import { IMAGE_TOOLS, VIDEO_TOOLS, WORKSPACE_I2V_ENGINES } from "@/components/create/workspace/tools";
import { PAID_I2V_ENGINES } from "@/lib/paid-i2v";
import { IMAGE_ASPECTS } from "@/lib/image-aspect";
import { PRODUCT_CATEGORIES } from "@/lib/product-category";

type PickedChip = { id: string; label: string; prompt: string; negative?: string };

const TRYON_IDS = ["grok-imagine-tryon", "kling-image-omni"];
const PRODUCT_TRYON_IDS = ["muse-image-1.0", "qwen-image-3.0", "kling-image-omni", "grok-imagine-tryon", "qwen-image-2.1"];
const GENERATE_ENGINE_IDS = [
  "qwen-image-2.1",
  "qwen-image-2.1-gguf",
  "qwen-image-2.1-viggle",
  "grok-imagine",
  "muse-image-1.0",
  "qwen-image-3.0",
  "seedream-5-pro",
  "seedream-5-lite",
  "seedream-4-5",
  "gpt-image-2.5",
  "gpt-image-2.5-flare",
  "nano-banana",
];
const EDIT_STILL_ENGINE_IDS = [
  "qwen-image-2.1",
  "qwen-image-2.1-gguf",
  "qwen-image-2.1-viggle",
  "grok-imagine",
  "muse-image-1.0",
  "qwen-image-3.0",
  "seedream-5-pro",
];
type ProductFraming = "headshot" | "three_quarter" | "full";

type EngineStatus = { id: string; status: string };
type ImageChoice = {
  id: string;
  initial?: boolean;
  pending?: { previous: string; scope: string };
  rejectedFor?: string;
};

// Initial settings are read-only. Don't keep posting a fallback the server
// rejected or replaced. A manual selection or a tool change allows a new pick.
function alignImageChoice(choice: ImageChoice, id: string, scope: string): ImageChoice {
  if (choice.initial) return { id };
  if (choice.rejectedFor === scope) return choice;
  if (id !== choice.id) return { id, pending: { previous: choice.id, scope } };
  return choice.rejectedFor ? { id } : choice;
}

function imageEngineForTool(tool: string, imageMode: string, id: string, engines: EngineStatus[]) {
  const ready = (key: string) => engines.some((e) => e.id === key && e.status === "ready");
  if (tool === "try-on") {
    if (PRODUCT_TRYON_IDS.includes(id)) return id;
    return ["muse-image-1.0", "qwen-image-2.1"].find(ready) ?? id;
  }
  const allowed = tool === "generate-image" && imageMode === "chat" ? GENERATE_ENGINE_IDS
    : tool === "edit-image" ? EDIT_STILL_ENGINE_IDS : null;
  if (!allowed || allowed.includes(id)) return id;
  if (ready("qwen-image-2.1")) return "qwen-image-2.1";
  return engines.find((e) => allowed.includes(e.id) && e.status === "ready")?.id ?? id;
}

function motionEngineForTool(tool: string, id: string, engines: EngineStatus[]) {
  const allowed: readonly string[] | null = tool === "clone-video" ? PAID_I2V_ENGINES
    : tool === "affiliate" ? WORKSPACE_I2V_ENGINES : null;
  const ready = (key: string) => engines.some((e) => e.id === key && e.status === "ready");
  if (!allowed || (allowed.includes(id) && (tool === "affiliate" || ready(id)))) return id;
  return allowed.find(ready) ?? id;
}

const ACTION_COLOR = "#6035db";

type Clip = GalleryJob;

// Drafts and pending selections belong to a single character, across tool changes.
export function CharacterStudio(props: Parameters<typeof StudioForCharacter>[0]) {
  return <StudioForCharacter key={props.character.id} {...props} />;
}

function StudioForCharacter({
  character,
  clips,
  busy,
  error,
  notice,
  elapsed,
  onGenSlot,
  onUpscale,
  onUpscaleVideo,
  onEdit,
  onVideoSet,
  onMotion,
  onReplicate,
  onDelete,
  onDeleteMedia,
  onToggleInspiration,
  onTogglePublic,
  sharedInspiration,
}: {
  character: Character;
  clips: Clip[];
  busy: string;
  error: string;
  notice?: string;
  elapsed: string;
  progress: string;
  onGenSlot: (slot: CharacterSlot, prompt: string) => void;
  onUpscale: (slot: "identity" | string) => void;
  onUpscaleVideo?: (mediaUrl: string) => void;
  onEdit: (opts: {
    baseUrl: string;
    prompt: string;
    mode: string;
    extraUrl?: string;
    extraUrls?: string[];
    aspect?: string;
    presetPrompt?: string;
    presetBlocks?: Record<string, string>;
    presetPlate?: "headshot" | "three_quarter" | "full";
    shotId?: string;
    clonePose?: "character" | "look";
    engineId?: string;
    count?: number;
  }) => void;
  onVideoSet: () => void;
  onMotion: (opts: {
    imageUrl: string;
    prompt: string;
    durationSec: number;
    motionUrl?: string;
    engineId?: string;
    sound?: boolean;
    extraUrls?: string[];
    orientation?: "image" | "video";
    productId?: string;
  }) => void;
  onReplicate: (opts: { url: string; engineId: string; draftOnly: boolean; variation: string }) => void;
  onDelete: (typed: string) => void;
  onDeleteMedia?: (url: string) => void;
  onToggleInspiration?: (item: { url: string; kind: "image" | "video"; label: string }) => void;
  onTogglePublic: (next: boolean) => void;
  sharedInspiration?: Character["inspiration"];
}) {
  const router = useRouter();
  const gpu = useGpu();
  const params = useSearchParams();
  const tool = params.get("tool") || "generate-image";
  const isTryOn = tool === "try-on";
  const isFaceSwap = tool === "face-swap";
  const isEditStill = tool === "edit-image";
  const isEditWorkspace = isTryOn || isFaceSwap || isEditStill;
  const [prompt, setPrompt] = useState("");
  const [editPrompt, setEditPrompt] = useState("");
  const [tryOnNotes, setTryOnNotes] = useState("");
  const [swapPose, setSwapPose] = useState("");
  // A Gallery selection also supersedes pending work if the same image is picked twice.
  const [referenceRevision, setReferenceRevision] = useState(0);
  const referenceKey = character.id + ":" + referenceRevision;
  const [affiliateSlot, setAffiliateSlot] = useState<HTMLElement | null>(null);
  const [picked, setPicked] = useState<Record<string, PickedChip>>({});
  const [shotId, setShotId] = useState("");
  const [openCat, setOpenCat] = useState<string | null>(null);
  const [customDraft, setCustomDraft] = useState("");
  const [presetCats, setPresetCats] = useState<PresetCategory[]>(PRESET_CATEGORIES);
  const [qty, setQty] = useState(1);
  const [aspect, setAspect] = useState("9:16");
  const [imageEngines, setImageEngines] = useState<
    {
      id: string;
      kind?: string;
      name: string;
      status: string;
      nativeSize?: string;
      cloud?: boolean;
      via?: { id: string; name: string; canGenerate: boolean; reason: string };
    }[]
  >([]);
  const [imageChoice, setImageChoice] = useState<ImageChoice>({ id: "" });
  const [engineBeforeTryOn, setEngineBeforeTryOn] = useState("");
  const imageEngineId = imageChoice.id;
  const characterImageEngines = imageEngines.filter((e) => e.id !== "reactor");
  const generateEngines = GENERATE_ENGINE_IDS.map((id) => characterImageEngines.find((e) => e.id === id)).filter(
    (e): e is (typeof characterImageEngines)[number] => Boolean(e),
  );
  const editStillEngines = EDIT_STILL_ENGINE_IDS.map((id) => characterImageEngines.find((e) => e.id === id)).filter(
    (e): e is (typeof characterImageEngines)[number] => Boolean(e),
  );
  const editProductEngines = [...characterImageEngines]
    .filter((e) => PRODUCT_TRYON_IDS.includes(e.id))
    .sort((a, b) => PRODUCT_TRYON_IDS.indexOf(a.id) - PRODUCT_TRYON_IDS.indexOf(b.id));
  const characterImageId =
    tool === "generate-image" && TRYON_IDS.includes(imageEngineId)
      ? characterImageEngines.find((e) => e.id === "qwen-image-2.1")?.id ||
        characterImageEngines.find((e) => e.status === "ready")?.id ||
        imageEngineId
      : imageEngineId;

  const faceUrl = character.slots.find((s) => s.key === "headshot")?.url || character.identityUrl || "";
  const [durationSec, setDurationSec] = useState(5);
  const [motionEngineId, setMotionEngineId] = useState("wan-3-0-std");
  const [motionEngines, setMotionEngines] = useState<{ id: string; name: string; status: string; cloud?: boolean }[]>([]);
  const nextMotionEngine = motionEngineForTool(tool, motionEngineId, motionEngines);
  if (nextMotionEngine !== motionEngineId) setMotionEngineId(nextMotionEngine);
  const [refImage, setRefImage] = useState(faceUrl);
  const [editMode, setEditMode] = useState("chat");
  const lastEdit = character.edits?.[0]?.url || "";
  const [stillBase, setStillBase] = useState(lastEdit || faceUrl);
  const baseUpload = useSelectionTask(isEditStill ? editMode : null);
  function setEditBase(url: string) {
    if (isFaceSwap) setSwapPose(url);
    else if (isEditStill) {
      baseUpload.invalidate();
      setStillBase(url);
    }
  }
  function identityPlate(url: string) {
    return url === character.identityUrl || url === character.identityUrl4k;
  }
  const [editExtra, setEditExtra] = useState("");
  const [editExtras, setEditExtras] = useState<string[]>(["", "", ""]);
  const [editProducts, setEditProducts] = useState<string[]>([]);
  const [productFraming, setProductFraming] = useState<ProductFraming>("full");
  const plateUrl = (key: string) => character.slots.find((s) => s.key === key && s.url)?.url || "";
  const productPlates: Record<ProductFraming, string> = {
    headshot: plateUrl("headshot") || character.identityUrl || "",
    three_quarter: plateUrl("three_quarter_body"),
    full: plateUrl("front"),
  };
  if (isTryOn && !productPlates[productFraming]) {
    const next = productPlates.full ? "full" : productPlates.three_quarter ? "three_quarter" : "headshot";
    if (next !== productFraming) setProductFraming(next);
  }
  const productPerson =
    productPlates[productFraming] || productPlates.full || productPlates.three_quarter || productPlates.headshot;
  const editBase = isFaceSwap ? swapPose : isTryOn ? productPerson : stillBase;
  const [pickBase, setPickBase] = useState(true);
  const [banner, setBanner] = useState(true);
  const [imageMode, setImageMode] = useState<"chat" | "sheet" | "pose-real">("chat");
  const acceptsReference = tool === "image-to-video" || isFaceSwap || isEditStill ||
    (tool === "generate-image" && imageMode === "pose-real");
  const [poseRef, setPoseRef] = useState("");
  const [lookRef, setLookRef] = useState("");
  const [cloneSlot, setCloneSlot] = useState<"pose" | "look">("look");
  const [clonePose, setClonePose] = useState<"character" | "look">("character");
  const [cloneNote, setCloneNote] = useState("");
  const [poseHint, setPoseHint] = useState("");
  const [replicateUrl, setReplicateUrl] = useState("");
  const [replicateVariation, setReplicateVariation] = useState("");
  const [replicateDraft, setReplicateDraft] = useState(false);
  const [confirmDel, setConfirmDel] = useState("");
  const [referencesOpen, setReferencesOpen] = useState(false);
  const toolbar = useRef<HTMLDivElement>(null);
  const pendingToolFocus = useRef<string | null>(null);
  useEffect(() => {
    // The tool picker is keyed by the route. Restore focus only after a selection in this toolbar.
    const restore = pendingToolFocus.current === tool;
    pendingToolFocus.current = null;
    if (!restore || document.activeElement !== document.body) return;
    const picker = toolbar.current?.querySelector<HTMLSelectElement>(".cw-tools > select");
    if (picker?.offsetWidth) picker.focus();
    else toolbar.current?.querySelector<HTMLElement>('.cw-choices [aria-current="page"], .cw-soon summary')?.focus();
  }, [tool]);
  const [engineNames, setEngineNames] = useState<Record<string, string>>({});
  const [name, setName] = useState(character.name);
  const [markets, setMarkets] = useState<string[]>(character.markets || []);
  const [profile, setProfile] = useState({ name: character.name, markets: character.markets });
  if (profile.name !== character.name || profile.markets !== character.markets) {
    setProfile({ name: character.name, markets: character.markets });
    setName(character.name);
    setMarkets(character.markets || []);
  }
  const [library, setLibrary] = useState<
    { id: string; name: string; identityUrl: string | null; thumbUrl?: string | null; poseUrl?: string | null }[]
  >([]);
  const publicOn = character.visibility === "public";

  useEffect(() => {
    fetch("/api/characters?lite=1")
      .then((r) => r.json())
      .then((j) =>
        setLibrary(
          (
            (j.characters || []) as {
              id: string;
              name: string;
              identityUrl: string | null;
              thumbUrl?: string | null;
              poseUrl?: string | null;
            }[]
          ).filter((c) => c.thumbUrl || c.identityUrl || c.poseUrl),
        ),
      )
      .catch(() => undefined);
  }, []);

  async function saveName() {
    const next = name.trim() || "Untitled character";
    if (next === character.name) return;
    const res = await fetch(`/api/characters/${character.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: next }),
    });
    if (!res.ok) {
      setName(character.name);
      return;
    }
    setName(next);
    router.refresh();
  }

  async function saveMarkets(next: string[]) {
    const previous = markets;
    setMarkets(next);
    const res = await fetch(`/api/characters/${character.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markets: next }),
    });
    if (!res.ok) setMarkets(previous);
  }

  useEffect(() => {
    fetch("/api/settings/presets")
      .then((r) => r.json())
      .then((j) => {
        if (Array.isArray(j.categories) && j.categories.length) setPresetCats(j.categories);
      })
      .catch(() => undefined);
  }, [character.edits?.length]);

  useEffect(() => {
    fetch("/api/settings/engines")
      .then((r) => r.json())
      .then((j) => {
        const all = ((j.engines || []) as {
          id: string;
          kind: string;
          name: string;
          status: string;
          nativeSize?: string;
          cloud?: boolean;
          via?: { id: string; name: string; canGenerate: boolean; reason: string };
        }[]) || [];
        const names: Record<string, string> = {};
        for (const e of all) names[e.id] = e.name;
        setEngineNames(names);
        const rows = all.filter((e) => e.kind === "image" && e.id !== "native-4k");
        setImageEngines(rows);
        const qwen21 = rows.find((e) => e.id === "qwen-image-2.1" && e.status === "ready");
        const selected = j.selected?.image as string | undefined;
        const saved =
          selected && GENERATE_ENGINE_IDS.includes(selected) && rows.some((e) => e.id === selected)
            ? selected
            : "";
        const initialId = saved || qwen21?.id || rows.find((e) => e.status === "ready")?.id || "";
        setImageChoice((current) => current.id ? current : { id: initialId, initial: true });
        const motion = all.filter((e) => e.kind === "motion" && (WORKSPACE_I2V_ENGINES as readonly string[]).includes(e.id));
        setMotionEngines(motion);
        const wanStd = motion.find((e) => e.id === "wan-3-0-std" && e.status === "ready");
        setMotionEngineId(
          wanStd?.id ||
            motion.find((e) => e.status === "ready")?.id ||
            "wan-3-0-std",
        );
      })
      .catch(() => undefined);
  }, []);

  const activeImage = imageEngines.find((e) => e.id === characterImageId);
  const creditLabel = !activeImage
    ? "—"
    : activeImage.cloud
      ? activeImage.via?.canGenerate
        ? "Paid · ready"
        : "Paid · need API key"
      : "Free · local 3060";

  // Keep the pre-try-on choice across tool switches. Apply the destination
  // tool's restrictions before persisting a single new engine selection.
  if (isTryOn && imageEngineId && !engineBeforeTryOn) setEngineBeforeTryOn(imageEngineId);
  if (!isTryOn && engineBeforeTryOn) setEngineBeforeTryOn("");
  const preferred = !isTryOn && engineBeforeTryOn ? engineBeforeTryOn : imageEngineId;
  const nextImageEngine = imageEngineForTool(tool, imageMode, preferred, characterImageEngines);
  const imageScope = tool === "generate-image" ? tool + ":" + imageMode : tool;
  const alignedChoice = alignImageChoice(imageChoice, nextImageEngine, imageScope);
  if (alignedChoice !== imageChoice) setImageChoice(alignedChoice);

  function pickImageEngine(id: string) {
    setImageChoice({ id, pending: { previous: imageEngineId, scope: imageScope } });
    if (TRYON_IDS.includes(id) && (isTryOn || isEditStill)) setTool("try-on");
  }

  useEffect(() => {
    // Initial settings and server acknowledgements have no pending write.
    const { id, pending } = imageChoice;
    if (!pending) return;
    let stale = false;
    const settle = (next: ImageChoice) => {
      setImageChoice((current) => current === imageChoice ? next : current);
    };
    const rollback = () => settle({ id: pending.previous, rejectedFor: pending.scope });
    void fetch("/api/settings/engines", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "image", id }),
    }).then(async (res) => {
      if (stale) return;
      if (!res.ok) {
        rollback();
        return;
      }
      const json = (await res.json()) as {
        engines?: typeof imageEngines;
        selected?: { image?: string };
      };
      if (stale) return;
      if (json.engines) setImageEngines(json.engines.filter((e) => e.kind === "image" && e.id !== "native-4k"));
      const saved = json.selected?.image || id;
      settle(saved === id ? { id } : { id: saved, rejectedFor: pending.scope });
      window.dispatchEvent(new Event("creatoros:engines"));
    }).catch(() => { if (!stale) rollback(); });
    return () => { stale = true; };
  }, [imageChoice]);

  const workspaceCats = isMinorLook(character.look) ? presetCats.filter((c) => !c.nsfw) : presetCats;
  const shotPresets = isMinorLook(character.look) ? SHOT_PRESETS.filter((s) => !s.nsfw) : SHOT_PRESETS;
  const readyTools = useMemo(
    () => new Set<string>([...VIDEO_TOOLS, ...IMAGE_TOOLS].filter((t) => t.ready).map((t) => t.id)),
    [],
  );
  const selectedReady = readyTools.has(tool);
  const bodyLockUrl = character.slots.find((s) => s.key === "front" && s.url)?.url || "";
  const sheetStill = tool === "generate-image" && imageMode === "sheet";
  const canGenerateImage =
    imageMode === "pose-real"
      ? Boolean(character.identityUrl && bodyLockUrl && lookRef)
      : imageMode === "sheet"
        ? Boolean(character.identityUrl)
        : Boolean(character.identityUrl && bodyLockUrl);
  const needsDirection = tool === "generate-image" && imageMode === "chat"
    && !shotPresets.some((shot) => shot.id === shotId)
    && !workspaceCats.some((cat) => picked[cat.id]?.prompt?.trim())
    && !compileCharacterPrompt(prompt).creative.trim();
  const canI2V = Boolean(refImage);
  const canEdit = isTryOn
    ? Boolean(productPerson && editProducts.length)
    : isFaceSwap
      ? Boolean(character.identityUrl && editBase && !identityPlate(editBase))
      : Boolean(editBase) &&
        (editMode === "chat"
          ? Boolean(editPrompt.trim()) || editExtras.some(Boolean)
          : editMode === "retouch"
            ? Boolean(editPrompt.trim())
            : true);

  function pickProductFraming(next: ProductFraming) {
    if (!productPlates[next]) return;
    setProductFraming(next);
    setAspect(next === "full" ? "9:16" : "3:4");
  }

  function setTool(id: string, product = params.get("product")) {
    const query = new URLSearchParams({ tool: id });
    const format = params.get("format");
    if (product) query.set("product", product);
    if (format) query.set("format", format);
    router.replace(`/create/characters/${character.id}/workspace?${query}`);
  }

  function pickOption(categoryId: string, optionId: string, customText?: string) {
    if (optionId.startsWith("custom:") || customText) {
      const text = customText || optionId.replace(/^custom:/, "");
      setPicked((cur) => ({ ...cur, [categoryId]: { id: "custom", label: text.slice(0, 24), prompt: text, negative: "" } }));
    } else {
      const opt = presetCats.find((c) => c.id === categoryId)?.options.find((o) => o.id === optionId);
      const fromCatalog = presetLabel(categoryId, optionId);
      const rawLabel = opt?.label || fromCatalog || "";
      const label = !rawLabel || /^g-[0-9a-f]/i.test(rawLabel) ? fromCatalog || "Look" : rawLabel;
      const rawPrompt = opt?.prompt?.trim() || presetPrompt(categoryId, optionId) || "";
      const fragment = /^g-[0-9a-f]+$/i.test(rawPrompt) ? label : rawPrompt || label;
      const negative = opt?.negative || presetNegative(categoryId, optionId);
      setPicked((cur) => ({ ...cur, [categoryId]: { id: optionId, label, prompt: fragment, negative } }));
    }
    setCustomDraft("");
  }

  function editChip(categoryId: string, prompt: string) {
    setPicked((cur) => {
      const prev = cur[categoryId];
      if (!prev) return cur;
      return { ...cur, [categoryId]: { ...prev, prompt } };
    });
  }

  function clearCategory(categoryId: string) {
    setPicked((cur) => {
      const next = { ...cur };
      delete next[categoryId];
      return next;
    });
  }

  function generate() {
    if (tool === "generate-image") {
      if (imageMode === "sheet") {
        const sheet = character.slots.find((s) => s.key === "sheet");
        if (!sheet) return;
        void Promise.resolve(onGenSlot(sheet, ""));
        return;
      }
      if (imageMode === "pose-real") {
        if (!character.identityUrl || !bodyLockUrl) {
          setPoseHint("Need FACE + BODY lock. Run Image set first.");
          return;
        }
        if (!lookRef) {
          setPoseHint("Pick a look / illustration. Face + body stay; clothes come from the photo.");
          return;
        }
        setPoseHint("");
        onEdit({
          baseUrl: faceUrl || character.identityUrl,
          prompt: cloneNote.trim(),
          mode: "pose-real",
          extraUrl: lookRef,
          aspect,
          clonePose,
          engineId: imageEngineId,
        });
        return;
      }
      if (!character.identityUrl || !bodyLockUrl) {
        setPoseHint("Need FACE + BODY lock. Run Image set first.");
        return;
      }
      const shot = shotPresets.find((s) => s.id === shotId);
      if (shot) {
        setPoseHint("");
        onEdit({
          baseUrl: character.identityUrl,
          prompt: prompt.trim(),
          shotId: shot.id,
          mode: "chat",
          aspect,
          engineId: imageEngineId,
          count: qty,
        });
        return;
      }
      const blocks: Record<string, string> = {};
      for (const cat of workspaceCats) {
        const chip = picked[cat.id]?.prompt?.trim();
        if (chip) blocks[cat.id] = chip;
      }
      const compiled = compileCharacterPrompt(prompt);
      const hasBlocks = Object.keys(blocks).length > 0;
      if (!hasBlocks && !compiled.creative.trim()) return;
      setPoseHint("");
      onEdit({
        baseUrl: character.identityUrl,
        prompt: hasBlocks
          ? compiled.creative
          : compiled.negative
            ? `${compiled.creative}\nNegative prompt: ${compiled.negative}`
            : compiled.creative,
        ...(hasBlocks
          ? { presetBlocks: blocks, presetPlate: subjectPlate(picked.subject?.id || "") }
          : { presetPrompt: compiled.creative }),
        mode: "chat",
        aspect,
        engineId: imageEngineId,
        count: qty,
      });
      return;
    }
    if (tool === "affiliate") {
      window.dispatchEvent(new Event("creatoros:affiliate-generate"));
      return;
    }
    if (tool === "complete-set") {
      if (!character.identityUrl) return;
      onVideoSet();
      return;
    }
    if (tool === "image-to-video") {
      if (!refImage) return;
      onMotion({ imageUrl: refImage, prompt, durationSec, engineId: motionEngineId, sound: true });
      return;
    }
    if (tool === "clone-video") {
      if (!replicateUrl.trim() || !character.identityUrl) return;
      onReplicate({
        url: replicateUrl.trim(),
        engineId: motionEngineId,
        draftOnly: replicateDraft,
        variation: replicateVariation,
      });
      return;
    }
    if (isTryOn || isFaceSwap || isEditStill) {
      if (isTryOn) {
        const person = productPerson;
        if (!person || !editProducts.length) {
          setPoseHint("Pick a baseline plate and a SKU (clothes, jewelry, bag…).");
          return;
        }
        setPoseHint("");
        onEdit({
          baseUrl: person,
          prompt: tryOnNotes.trim(),
          mode: "product",
          extraUrl: editProducts[0],
          extraUrls: editProducts,
          aspect,
          engineId: imageEngineId,
        });
        return;
      }
      if (isFaceSwap) {
        const lock = character.identityUrl || "";
        if (!lock) {
          setPoseHint("Need FACE lock. Run Image set first.");
          return;
        }
        if (!editBase || identityPlate(editBase)) {
          setPoseHint("Pick another character's still (pose / clothes) or upload. Not this identity plate.");
          return;
        }
        setPoseHint("");
        onEdit({ baseUrl: editBase, prompt: "", mode: "face-swap", aspect, engineId: imageEngineId });
        return;
      }
      if (!editBase) return;
      if (editMode === "chat") {
        const extraStill = editExtras.filter(Boolean);
        if (!extraStill.length && looksLikeNewPhotoshoot(editPrompt)) {
          setPoseHint("Backdrop only changes the place. Clothes go in Edit image.");
          return;
        }
        if (!editPrompt.trim() && !extraStill.length) {
          setPoseHint("Type the new place, or upload Image 2/3/4.");
          return;
        }
        setPoseHint("");
        onEdit({
          baseUrl: editBase,
          prompt: editPrompt,
          mode: "scene",
          extraUrl: editExtras.find(Boolean) || editExtra || undefined,
          extraUrls: editExtras.filter(Boolean),
          aspect,
          engineId: imageEngineId,
        });
        return;
      }
      if (editMode === "retouch") {
        if (!editPrompt.trim()) {
          setPoseHint("Describe an outfit, such as a navy linen jacket.");
          return;
        }
        setPoseHint("");
        onEdit({
          baseUrl: editBase,
          prompt: editPrompt,
          mode: "retouch",
          extraUrl: editExtras.find(Boolean) || undefined,
          extraUrls: editExtras.filter(Boolean),
          aspect,
          engineId: imageEngineId,
        });
        return;
      }
      setPoseHint("");
      onEdit({
        baseUrl: editBase,
        prompt: editPrompt,
        mode: editMode,
        extraUrl: editExtra || undefined,
        aspect,
        engineId: imageEngineId,
      });
    }
  }

  const jobById = new Map(clips.map((j) => [j.id, j]));
  const jobByUrl = new Map(clips.filter((j) => j.mediaUrl).map((j) => [j.mediaUrl as string, j]));
  const stills = [
    ...(character.identityUrl
      ? [
          {
            slot: "identity" as const,
            url: character.identityUrl,
            url4k: character.identityUrl4k,
            label: "Identity",
            upscaled: Boolean(character.identityUrl4k || character.identityUpscaled),
            createdAt:
              jobById.get(character.identityJobId || "")?.createdAt ||
              jobByUrl.get(character.identityUrl)?.createdAt ||
              character.createdAt,
          },
        ]
      : []),
    ...character.slots
      .filter((s) => s.url && s.url !== character.identityUrl)
      .map((s) => ({
        slot: s.key,
        url: s.url!,
        url4k: s.url4k || undefined,
        label: s.key === "sheet" ? "Sheet" : s.label,
        upscaled: Boolean(s.url4k || s.upscaled),
        createdAt: (s.jobId && jobById.get(s.jobId)?.createdAt) || jobByUrl.get(s.url!)?.createdAt || character.updatedAt,
      })),
    ...(character.edits ?? []).map((e) => ({
      slot: e.id,
      url: e.url,
      url4k: e.url4k,
      label: e.mode === "product" ? "On-model" : e.mode === "chat" ? "Edit" : e.mode,
      upscaled: Boolean(e.url4k || e.upscaled),
      createdAt: e.createdAt || (e.jobId && jobById.get(e.jobId)?.createdAt) || jobByUrl.get(e.url)?.createdAt || "",
    })),
  ];
  const seenStill = new Set(stills.map((s) => s.url));
  for (const job of clips) {
    if (!job.mediaUrl || seenStill.has(job.mediaUrl) || /\.mp4($|\?)/i.test(job.mediaUrl)) continue;
    if (isProductMediaUrl(job.mediaUrl)) continue;
    stills.push({
      slot: job.id,
      url: job.mediaUrl,
      url4k: undefined,
      label: job.model || "Generate",
      upscaled: Boolean(job.upscaled),
      createdAt: job.createdAt || "",
    });
    seenStill.add(job.mediaUrl);
  }
  stills.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));

  const sunburst = characterImageEngines.find((e) => e.id === "gpt-image-2.5");
  const cloudImage = sheetStill || Boolean(activeImage?.cloud);
  const needImageKey = sheetStill
    ? imageEngines.length > 0 && sunburst?.status !== "ready"
    : (tool === "generate-image" || isTryOn || isEditStill) && cloudImage && activeImage?.status !== "ready";
  const motionCloud =
    (tool === "image-to-video" || tool === "affiliate") &&
    (isWanEngine(motionEngineId) || motionEngineId.startsWith("seedance") || motionEngineId.startsWith("kling") || motionEngineId === "grok-imagine-video" || motionEngineId === "muse-video-2");
  const gpuBusy = Boolean(busy) || (!cloudImage && !motionCloud && gpu.busy);
  const wanRow = motionEngines.find((e) => e.id === motionEngineId);
  const wanMissing =
    tool === "image-to-video" && isWanEngine(motionEngineId) && motionEngines.length > 0 && wanRow?.status !== "ready";
  const paidI2vReady = motionEngines.some((e) => (PAID_I2V_ENGINES as readonly string[]).includes(e.id) && e.status === "ready");
  const disabled =
    (tool !== "clone-video" && tool !== "affiliate" && gpuBusy) ||
    (tool === "affiliate" && Boolean(busy)) ||
    !selectedReady ||
    (tool === "generate-image" && (needImageKey || !canGenerateImage)) ||
    (tool === "image-to-video" && !canI2V) ||
    (tool === "complete-set" && !character.identityUrl) ||
    (isEditWorkspace && !canEdit) ||
    (tool === "affiliate" && !character.identityUrl && stills.length === 0) ||
    (tool === "clone-video" && (!replicateUrl.trim() || !character.identityUrl || !paidI2vReady));

  const marketLabel = MARKETS.find((row) => row.id === markets[0])?.label || "Markets";
  const updated = relativeTime(character.updatedAt);

  return (
    <div className="cw-workspace">
      <header className="cw-profile">
        <Link href="/create/characters" className="cw-back" aria-label="Back to characters" title="Characters">
          <ArrowLeft size={18} aria-hidden />
        </Link>
        <div className="cw-avatar">
          {faceUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbSrc(faceUrl, 96, character.updatedAt)} alt="" />
          ) : name.slice(0, 1).toUpperCase()}
        </div>
        <div className="cw-name">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => void saveName()}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
            title="Rename character"
            aria-label="Rename character"
          />
          <p>
            {character.identityUrl && bodyLockUrl ? <><LockKeyhole size={12} aria-hidden /> Face &amp; body locked</>
              : character.identityUrl ? "Face ready" : "Identity pending"}
            <span className="cw-visibility">{publicOn ? "Public" : "Private"}</span>
          </p>
        </div>
        <div className="cw-profile-actions">
          <WorkspaceMenu
            variant="markets"
            label={"Character markets, " + markets.length + " selected"}
            trigger={<><Globe size={16} aria-hidden /><span>{marketLabel}{markets.length > 1 ? " +" + (markets.length - 1) : ""}</span><ChevronDown size={14} aria-hidden /></>}
          >
            <strong>Character markets</strong>
            <p>Select one or more markets. Changes save automatically.</p>
            <CountryChips value={markets} onChange={(next) => void saveMarkets(next)} />
          </WorkspaceMenu>
          <Link className="cw-ugc" href={"/create/ugc?character=" + encodeURIComponent(character.id)}>Create UGC <ArrowUpRight size={14} aria-hidden /></Link>
        </div>
        <WorkspaceMenu variant="actions" label="Character settings" trigger={<Ellipsis size={20} aria-hidden />}>
          <div className="cw-social">
            <strong>{character.name}</strong>
            {updated ? <p>Updated {updated}</p> : null}
            <SocialRow character={character} />
          </div>
          <button type="button" role="switch" aria-checked={publicOn} onClick={() => onTogglePublic(!publicOn)}>
            Public <span className="cw-toggle" />
          </button>
          <Link href={`/create/characters/${character.id}`}><Pencil size={15} aria-hidden /> Update</Link>
          <button type="button" className="cw-danger" onClick={() => setConfirmDel(confirmDel ? "" : "open")} data-dismiss>
            <Trash2 size={15} aria-hidden /> Delete character
          </button>
        </WorkspaceMenu>
      </header>
      {confirmDel ? (
        <div className="cw-delete" role="group" aria-label="Confirm deletion">
          <label htmlFor="cw-delete-name">Type <strong>{character.name}</strong> to delete</label>
          <input
            id="cw-delete-name"
            value={confirmDel === "open" ? "" : confirmDel}
            onChange={(e) => setConfirmDel(e.target.value || "open")}
          />
          <button type="button" onClick={() => setConfirmDel("")}>Cancel</button>
          <button
            type="button"
            className="cw-danger"
            onClick={() => {
              const typed = confirmDel === "open" ? "" : confirmDel;
              onDelete(typed);
            }}
          >
            Confirm delete
          </button>
        </div>
      ) : null}

      <div className="cw-toolbar" ref={toolbar}>
        <WorkspaceTools key={tool} tool={tool} onSelect={(id) => {
          if (id !== tool) pendingToolFocus.current = id;
          setTool(id);
        }} />
        <button type="button" className="cw-show-context" aria-expanded={referencesOpen} aria-controls="cw-references"
          onClick={() => setReferencesOpen((open) => !open)}>
          <Images size={16} aria-hidden /> References
        </button>
      </div>
      <div className="cw-layout">
        <aside className="cw-context" id="cw-references" aria-label="Character references" data-open={referencesOpen}>
          <WorkspaceRail
            name={name}
            stamp={character.updatedAt}
            faceUrl={faceUrl}
            plates={productPlates}
            productFraming={productFraming}
            onFraming={pickProductFraming}
            isTryOn={isTryOn}
            isFaceSwap={isFaceSwap}
            isEditStill={isEditStill}
            imageMode={imageMode}
            editBase={editBase}
            setEditBase={setEditBase}
            editExtras={editExtras}
            editProducts={editProducts}
            lookRef={lookRef}
            picked={picked}
            shotLabel={shotPresets.find((s) => s.id === shotId)?.label || ""}
            lastStill={
              character.edits?.find((e) => e.url)?.url ||
              clips.find((c) => c.mediaUrl && !/\.(mp4|webm|mov)$/i.test(c.mediaUrl || ""))?.mediaUrl ||
              ""
            }
            videoHint={
              tool === "image-to-video" || tool === "complete-set" || tool === "affiliate" || tool === "clone-video"
            }
          />
        </aside>
        <div className="cw-canvas min-w-0">
          {tool === "generate-image" ? (
            <GenerateImageCanvas
              needsDirection={needsDirection}
              characterId={character.id}
              name={character.name}
              avatar={faceUrl}
              stamp={character.updatedAt}
              prompt={prompt}
              setPrompt={setPrompt}
              picked={picked}
              openCat={openCat}
              customDraft={customDraft}
              setCustomDraft={setCustomDraft}
              onToggleCat={(id) => setOpenCat((cur) => (cur === id ? null : id))}
              onPick={pickOption}
              onEditChip={editChip}
              onClear={clearCategory}
              categories={workspaceCats}
              shots={shotPresets}
              shotId={shotId}
              onShot={setShotId}
              hair={character.look?.hair || ""}
              shotStills={(character.edits || []).map((edit) => ({ url: edit.url, prompt: edit.prompt, shotId: edit.shotId }))}
              banner={banner}
              setBanner={setBanner}
              imageMode={imageMode}
              setImageMode={setImageMode}
              poseRef={poseRef}
              setPoseRef={setPoseRef}
              lookRef={lookRef}
              referenceKey={referenceKey}
              setLookRef={setLookRef}
              poseHint={poseHint}
              skipRevamp={cloudImage && imageMode !== "chat"}
              onGenerate={generate}
              onEnterClone={() => {
                pickImageEngine("muse-image-1.0");
              }}
              cloneNote={cloneNote}
              setCloneNote={setCloneNote}
              libraryStills={[
                ...stills.map((s) => ({ url: s.url, label: s.label })),
                ...(sharedInspiration ?? character.inspiration ?? [])
                  .filter((p) => p.kind === "image")
                  .map((p) => ({ url: p.url, label: p.label || "Inspiration" })),
              ].filter((s, i, a) => a.findIndex((x) => x.url === s.url) === i)}
              identityUrl={faceUrl || character.identityUrl}
              cloneSlot={cloneSlot}
              setCloneSlot={setCloneSlot}
              clonePose={clonePose}
              setClonePose={setClonePose}
              hasFaceLock={Boolean(character.identityUrl)}
              threeQuarterUrl={productPlates.three_quarter}
              bodyLockUrl={bodyLockUrl}
            />
          ) : tool === "affiliate" ? (
            <AffiliateCanvas
              actionSlot={affiliateSlot}
              onProductChange={(id) => setTool("affiliate", id)}
              name={character.name}
              characterId={character.id}
              identity={character.identityUrl}
              stills={[
                faceUrl ? { url: faceUrl, label: "Headshot" } : null,
                productPlates.three_quarter ? { url: productPlates.three_quarter, label: "3/4" } : null,
                productPlates.full ? { url: productPlates.full, label: "Full body" } : null,
                ...(character.edits || [])
                  .filter((e) => e.mode === "product" && e.url)
                  .slice(0, 3)
                  .map((e) => ({ url: e.url, label: "On-model" })),
              ].filter((s): s is { url: string; label: string } => Boolean(s))}
              engineId={motionEngineId}
              durationSec={durationSec}
              onMotion={(opts) => onMotion({ ...opts, engineId: opts.engineId || motionEngineId })}
            />
          ) : tool === "complete-set" ? (
            <section className="cw-edit">
              <h2>Video set</h2>
              <p>Three 5-second clips with Wan 3.0 Prime. Missing photos are created first with GPT Image 2.5 Sunburst and may cost extra.</p>
              <ul className="cw-set-grid">
                {([
                  ["Headshot", "Blink and breathe", plateUrl("headshot")],
                  ["3/4 body", "Hands visible", plateUrl("three_quarter_body")],
                  ["Full body", "Feet planted", plateUrl("front")],
                ] as const).map(([label, motion, src]) => (
                  <li key={label}>
                    {src ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={thumbSrc(src, 320, character.updatedAt)} alt={label} />
                    ) : <div className="cw-missing">Photo needed</div>}
                    <strong>{label}</strong>
                    <span>{motion}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : tool === "clone-video" ? (
            <CloneVideoGate
              name={character.name}
              fallback={<ReplicateCanvas
                url={replicateUrl}
                setUrl={setReplicateUrl}
                variation={replicateVariation}
                setVariation={setReplicateVariation}
                draftOnly={replicateDraft}
                setDraftOnly={setReplicateDraft}
                engineId={motionEngineId}
                setEngineId={setMotionEngineId}
                engines={motionEngines}
              />}
            />
          ) : tool === "image-to-video" ? (
            <I2VCanvas
              key={referenceKey}
              name={character.name}
              refImage={refImage}
              setRefImage={setRefImage}
              identity={character.identityUrl}
              stills={stills.map((s) => ({ url: s.url, label: s.label }))}
              inspiration={(sharedInspiration ?? character.inspiration ?? []).map((p) => ({
                url: p.url,
                kind: p.kind,
                label: p.label,
              }))}
              prompt={prompt}
              setPrompt={setPrompt}
            />
          ) : isEditWorkspace ? (
            <EditImageCanvas
              key={isFaceSwap ? referenceKey : character.id}
              surface={isTryOn ? "try-on" : isFaceSwap ? "face-swap" : "edit"}
              name={character.name}
              identity={isTryOn ? productPerson || character.identityUrl : faceUrl || character.identityUrl}
              stills={stills}
              mode={editMode}
              setMode={setEditMode}
              base={editBase}
              setBase={setEditBase}
              beginBaseUpload={baseUpload.begin}
              extra={editExtra}
              setExtra={setEditExtra}
              extras={editExtras}
              setExtras={setEditExtras}
              products={editProducts}
              setProducts={setEditProducts}
              plates={productPlates}
              framing={productFraming}
              onFraming={pickProductFraming}
              stamp={character.updatedAt}
              pickBase={pickBase}
              setPickBase={setPickBase}
              prompt={isTryOn ? tryOnNotes : editPrompt}
              setPrompt={isTryOn ? setTryOnNotes : setEditPrompt}
              tryOnEngines={editProductEngines}
              tryOnEngineId={characterImageId}
              onTryOnEngine={pickImageEngine}
              picked={picked}
              openCat={openCat}
              customDraft={customDraft}
              setCustomDraft={setCustomDraft}
              onToggleCat={(id) => setOpenCat((cur) => (cur === id ? null : id))}
              onPick={pickOption}
              onEditChip={editChip}
              onClear={clearCategory}
              categories={workspaceCats}
              library={library.filter((c) => c.id !== character.id && (c.poseUrl || c.thumbUrl || c.identityUrl))}
            />
          ) : (
            <SoonCanvas tool={tool} />
          )}

          {/* Recreate the sticky toolbar on tool changes so Safari repaints its controls. */}
          <div key={tool} className="cw-output" role="group" aria-label="Output settings">
            {tool === "affiliate" ? <aside ref={setAffiliateSlot} /> : null}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 text-[12px]">
            {tool === "generate-image" ? (
              <>
                <span className="mr-auto text-[11px] font-semibold tracking-wide text-[#6B7280]">
                  {imageMode === "sheet"
                    ? "Image set · Headshot · 3/4 · Full"
                    : imageMode === "pose-real"
                      ? "Clone · Muse"
                      : activeImage?.cloud
                        ? "Paid"
                        : "GPU"}
                </span>
                {imageMode === "pose-real" ? (
                  <span className="text-[12px] font-semibold text-[#111827]">Muse Image 1.0</span>
                ) : imageMode === "sheet" ? (
                  <span className="text-[12px] font-semibold text-[#111827]">GPT Image 2.5 Sunburst</span>
                ) : (
                <BarSelect
                  label="Model"
                  value={characterImageId}
                  onChange={pickImageEngine}
                  title={activeImage?.nativeSize ? `Native ${activeImage.nativeSize}` : undefined}
                >
                    <optgroup label="GPU">
                      {generateEngines
                        .filter((e) => !e.cloud)
                        .map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.name}
                            {!e.cloud && e.status !== "ready" ? " · soon" : ""}
                          </option>
                        ))}
                    </optgroup>
                    <optgroup label="Paid">
                      {generateEngines
                        .filter((e) => e.cloud)
                        .map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.name}
                            {e.status === "ready" ? " · Paid" : " · need key"}
                          </option>
                        ))}
                    </optgroup>
                </BarSelect>
                )}
                {imageMode === "chat" ? (
                <BarSelect label="Qty" value={String(qty)} onChange={(v) => setQty(Number(v))}>
                    {[1, 2, 3, 4].map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                </BarSelect>
                ) : null}
                <AspectField value={aspect} onChange={setAspect} />
              </>
            ) : isEditWorkspace ? (
              <>
                <span className="mr-auto font-semibold text-[#111827]">
                  {isTryOn
                    ? `Try-on · ${productFraming === "full" ? "full body" : productFraming === "three_quarter" ? "3/4" : "headshot"} + SKU`
                    : isFaceSwap
                      ? `Face swap · @${name}`
                      : editMode === "chat"
                        ? "Edit this still · pose & clothes stay"
                        : editMode === "retouch"
                          ? "Edit this still · clothes follow the note"
                          : creditLabel}
                </span>
                {isTryOn || isFaceSwap ? null : (
                  <BarSelect
                    label="Model"
                    value={characterImageId}
                    onChange={pickImageEngine}
                    title={activeImage?.nativeSize ? `Native ${activeImage.nativeSize}` : undefined}
                  >
                      <optgroup label="GPU">
                        {editStillEngines
                          .filter((e) => !e.cloud)
                          .map((e) => (
                            <option key={e.id} value={e.id}>
                              {e.name}
                              {!e.cloud && e.status !== "ready" ? " · soon" : ""}
                            </option>
                          ))}
                      </optgroup>
                      <optgroup label="Paid">
                        {editStillEngines
                          .filter((e) => e.cloud)
                          .map((e) => (
                            <option key={e.id} value={e.id}>
                              {e.name}
                              {e.status === "ready" ? " · Paid" : " · need key"}
                            </option>
                          ))}
                      </optgroup>
                  </BarSelect>
                )}
                {isTryOn ? (
                  <BarSelect
                    label="Model"
                    value={PRODUCT_TRYON_IDS.includes(characterImageId) ? characterImageId : "muse-image-1.0"}
                    onChange={pickImageEngine}
                    title={activeImage?.nativeSize ? `Native ${activeImage.nativeSize}` : undefined}
                  >
                    <optgroup label="GPU">
                      {editProductEngines
                        .filter((e) => !e.cloud)
                        .map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.name}
                            {e.status !== "ready" ? " · soon" : ""}
                          </option>
                        ))}
                    </optgroup>
                    <optgroup label="Paid">
                      {editProductEngines
                        .filter((e) => e.cloud)
                        .map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.name}
                            {e.status === "ready" ? " · Paid" : " · need key"}
                          </option>
                        ))}
                    </optgroup>
                  </BarSelect>
                ) : null}
                {editMode === "upscale" && isEditStill ? null : <AspectField value={aspect} onChange={setAspect} />}
                {isFaceSwap ? <span className="text-[#6B7280]">ReActor · @{name} face on this pose</span> : null}
              </>
            ) : tool === "image-to-video" ? (
              <>
                <span className="mr-auto font-semibold text-[#111827]">{quoteMotionBar(motionEngineId, durationSec)}</span>
                <label className="cw-motion-model">
                  Model
                  <span className="cw-motion-choice">
                    <select
                      value={motionEngineId}
                      onChange={(e) => setMotionEngineId(e.target.value)}
                    >
                      {motionEngines.map((e) => (
                        <option key={e.id} value={e.id} disabled={e.status !== "ready"}>
                          {motionModelLabel(e)}
                        </option>
                      ))}
                    </select>
                    <span aria-hidden="true">{wanRow ? motionModelLabel(wanRow) : "No model selected"}</span>
                    <ChevronDown aria-hidden size={15} />
                  </span>
                </label>
                <label className="cw-motion-duration">
                  Duration
                  <select value={durationSec} onChange={(e) => setDurationSec(Number(e.target.value))} className="rounded-md border border-[#E5E7EB] px-1 py-1">
                    {[5, 8, 10, 15].map((n) => (
                      <option key={n} value={n}>
                        {n}s
                      </option>
                    ))}
                  </select>
                </label>
                <span>720P · 9:16</span>
              </>
            ) : tool === "complete-set" ? (
              <>
                <span className="mr-auto font-semibold text-[#111827]">
                  3× Wan 5s · ~$2.10
                  {character.slots.filter((s) => ["headshot", "three_quarter_body", "front"].includes(s.key) && s.url).length < 3
                    ? " + stills"
                    : ""}
                </span>
                <span>720P · 9:16</span>
              </>
            ) : tool === "clone-video" ? (
              <>
                <span className="mr-auto font-semibold text-[#111827]">
                  {replicateDraft ? "Stills only" : quoteMotionBar(motionEngineId, 6)} · max 3 scenes
                </span>
                <span>Paid I2V · 9:16</span>
              </>
            ) : tool === "affiliate" ? (
              <>
                <span className="mr-auto text-[11px] font-semibold tracking-wide text-[#6B7280]">From the selected still</span>
                <label className="flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-[#6B7280]">
                  Model
                  <select
                    aria-label="Video model"
                    value={motionEngineId}
                    onChange={(e) => setMotionEngineId(e.target.value)}
                    className="h-8 min-w-[12.5rem] rounded-lg border border-[#E5E7EB] bg-white px-2 text-[12px] font-semibold text-[#111827] outline-none"
                  >
                    {motionEngines.map((e) => (
                      <option key={e.id} value={e.id} disabled={e.status !== "ready"}>
                        {e.name}
                        {e.status !== "ready" ? " · need key" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-[#6B7280]">
                  Duration
                  <select aria-label="Duration" value={durationSec} onChange={(e) => setDurationSec(Number(e.target.value))} className="h-8 rounded-lg border border-[#E5E7EB] bg-white px-2 text-[12px] font-semibold text-[#111827]">
                    {[5, 8, 10, 15].map((n) => (
                      <option key={n} value={n}>
                        {n}s
                      </option>
                    ))}
                  </select>
                </label>
                <span>720P · 9:16</span>
              </>
            ) : (
              <span className="mr-auto text-[#6B7280]">Soon</span>
            )}
            <button
              type="button"
              disabled={needImageKey || wanMissing ? false : disabled}
              title={
                tool === "generate-image" && imageMode !== "sheet" && !bodyLockUrl
                  ? "Need FACE + BODY lock. Open Image set, then Generate set."
                  : undefined
              }
              onClick={(event) => {
                if (needImageKey || wanMissing) return router.push("/system/settings");
                if (needsDirection) {
                  const field = event.currentTarget.closest(".cw-canvas")?.querySelector<HTMLTextAreaElement>(".cw-compose-input textarea");
                  field?.scrollIntoView({ block: "center" });
                  field?.focus({ preventScroll: true });
                }
                generate();
              }}
              className="cw-run"
              style={
                gpuBusy
                  ? { background: "#F3F4F8", color: "#6B7280" }
                  : !needImageKey && !wanMissing && !disabled
                    ? { background: ACTION_COLOR, color: "#fff" }
                    : { background: "#E5E7EB", color: "#111827" }
              }
            >
              {needImageKey
                ? "Add key in Settings"
                : wanMissing
                  ? "Add Wan key in Settings"
                  : gpuBusy
                    ? `GPU busy${elapsed ? ` · ${elapsed}` : ""}`
                    : tool === "generate-image" && imageMode !== "sheet" && !bodyLockUrl
                      ? "Need body lock"
                    : tool === "clone-video"
                      ? replicateDraft
                        ? "Draft stills"
                        : "Replicate"
                      : isTryOn
                        ? "Try on"
                        : isFaceSwap || isEditStill
                          ? "Apply edit"
                        : tool === "affiliate"
                          ? "Generate clip"
                          : tool === "generate-image"
                            ? imageMode === "sheet" ? "Generate set" : imageMode === "pose-real" ? "Clone image" : "Generate image"
                            : tool === "complete-set" ? "Generate video set"
                            : tool === "image-to-video" ? "Generate video"
                            : "Generate"}
            </button>
            </div>
          {(poseHint || error || notice) ? (
            <p role="status" className="border-t border-[#F3F4F8] px-4 py-1.5 text-[12px] leading-snug text-[#6B7280]">
              {error ? <span className="font-semibold text-[#E11D48]">{error}</span> : null}
              {!error && poseHint ? <span className="font-semibold text-[#E11D48]">{poseHint}</span> : null}
              {!error && !poseHint && notice ? notice : null}
            </p>
          ) : null}
          </div>

          {tool === "generate-image" ||
          tool === "image-to-video" ||
          tool === "complete-set" ||
          tool === "affiliate" ||
          isEditWorkspace ||
          tool === "clone-video" ? (
            <CharacterGallery
              character={character}
              jobs={clips}
              engineNames={engineNames}
              busy={busy}
              gpuBusy={gpuBusy}
              onUpscale={onUpscale}
              onUpscaleVideo={onUpscaleVideo}
              onDeleteMedia={(url, item) => {
                const lock = item.slot === "identity" ? "FACE LOCK" : item.slot === "front" ? "BODY LOCK" : item.kind === "video" ? "video" : "still";
                if (!window.confirm(`Delete this ${lock}? File is removed from disk.`)) return;
                onDeleteMedia?.(url);
              }}
              onToggleInspiration={onToggleInspiration}
              focusKind={
                tool === "image-to-video" || tool === "complete-set" || tool === "affiliate" || tool === "clone-video"
                  ? "video"
                  : "image"
              }
              sharedInspiration={sharedInspiration}
              onUseAsReference={!acceptsReference ? undefined : (item, url) => {
                if (item.kind !== "image" || !url) return;
                const pose = isFaceSwap || (tool === "generate-image" && cloneSlot === "pose");
                if (pose && (item.id === "identity" || item.slot === "identity" || identityPlate(item.url) || identityPlate(url))) {
                  setPoseHint("Pose can't be this identity plate. Pick another still.");
                  return;
                }
                if (!isEditStill) setReferenceRevision((n) => n + 1);
                if (pose) setPoseHint("");
                if (tool === "image-to-video") setRefImage(url);
                else if (isFaceSwap || isEditStill) setEditBase(url);
                else if (cloneSlot === "look") setLookRef(url);
                else setPoseRef(url);
              }}
              referenceLabel={
                tool === "image-to-video" ? "Add" : tool === "generate-image" && imageMode === "pose-real" ? (cloneSlot === "look" ? "Look" : "Pose") : "Use as ref"
              }
              referenceAlways={tool === "image-to-video" || (tool === "generate-image" && imageMode === "pose-real")}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}

function RailThumb({
  url,
  stamp,
  label,
  on,
  onClick,
  empty,
}: {
  url?: string;
  stamp?: string;
  label: string;
  on?: boolean;
  onClick?: () => void;
  empty?: string;
}) {
  const inner = url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={thumbSrc(url, 160, stamp)} alt={label} className="h-full w-full object-contain" />
  ) : (
    <span className="grid h-full place-items-center px-0.5 text-center text-[8px] leading-tight text-[#9CA3AF]">{empty || "—"}</span>
  );
  const cls = cn(
    "overflow-hidden rounded-lg border bg-[#F3F4F6]",
    on ? "border-[#6742e8] ring-2 ring-[#6742e8]/25" : "border-[#E5E7EB]",
    !url && "bg-[#F9FAFB]",
  );
  if (onClick) {
    return (
      <button type="button" title={label} aria-pressed={on} onClick={onClick} disabled={!url} className={cn(cls, "w-full")}>
        <div className="aspect-[3/4]">{inner}</div>
      </button>
    );
  }
  return (
    <div className={cls} title={label}>
      <div className="aspect-[3/4]">{inner}</div>
    </div>
  );
}

function WorkspaceRail({
  name,
  stamp,
  faceUrl,
  plates,
  productFraming,
  onFraming,
  isTryOn,
  isFaceSwap,
  isEditStill,
  imageMode,
  editBase,
  setEditBase,
  editExtras,
  editProducts,
  lookRef,
  picked,
  shotLabel,
  lastStill,
  videoHint,
}: {
  name: string;
  stamp?: string;
  faceUrl: string;
  plates: Record<ProductFraming, string>;
  productFraming: ProductFraming;
  onFraming: (v: ProductFraming) => void;
  isTryOn: boolean;
  isFaceSwap: boolean;
  isEditStill: boolean;
  imageMode: string;
  editBase: string;
  setEditBase: (v: string) => void;
  editExtras: string[];
  editProducts: string[];
  lookRef: string;
  picked: Record<string, PresetOption>;
  shotLabel: string;
  lastStill: string;
  videoHint: boolean;
}) {
  const baseSrc = isEditStill || isFaceSwap ? editBase : isTryOn ? editBase || plates[productFraming] || plates.full : faceUrl;
  const baseLabel = isTryOn
    ? productFraming === "full"
      ? "Full body"
      : productFraming === "three_quarter"
        ? "3/4"
        : "Headshot"
    : isFaceSwap
      ? "Pose still"
      : isEditStill
        ? "Edit base"
        : `@${name}`;
  const locks: { id: ProductFraming; label: string; url: string }[] = [
    { id: "headshot", label: "Headshot", url: plates.headshot },
    { id: "three_quarter", label: "3/4 body", url: plates.three_quarter },
    { id: "full", label: "Full body", url: plates.full },
  ];
  const stack = Object.values(picked)
    .map((p) => p.label)
    .filter(Boolean);
  const extras = editExtras.filter(Boolean);
  const takeThumbs = isTryOn
    ? editProducts
    : isEditStill
      ? extras
      : imageMode === "pose-real" && lookRef
        ? [lookRef]
        : [];
  const platesPick = isTryOn || isEditStill;
  const showBase = isTryOn || isFaceSwap || isEditStill;
  const takeTitle = isTryOn
    ? `${baseLabel} · ${editProducts.length} product${editProducts.length === 1 ? "" : "s"}`
    : isFaceSwap
      ? editBase
        ? "Pose still is set"
        : "Pick a pose still"
      : isEditStill
        ? extras.length
          ? `${extras.length} extra reference${extras.length === 1 ? "" : "s"}`
          : "Freestyle. No extra references."
        : imageMode === "sheet"
          ? "Builds the plate set"
          : imageMode === "pose-real"
            ? lookRef
              ? "Look is set"
              : "Pick a look"
            : shotLabel
              ? shotLabel
              : stack.length
                ? stack.slice(0, 3).join(" · ")
                : "No shot selected";
  const showTake = !videoHint && (showBase || imageMode !== "chat" || Boolean(shotLabel || stack.length));

  return (
    <div className="cw-rail">
      {showBase ? (
        <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
          {baseSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbSrc(baseSrc, 320, stamp)} alt={baseLabel} className="cw-base" />
          ) : (
            <div className="grid h-[120px] place-items-center px-3 text-center text-[12px] text-[#6B7280]">
              {isFaceSwap ? "Pick a pose still" : "Pick a still to edit"}
            </div>
          )}
          <p className="truncate px-2.5 py-2 text-[12px] font-semibold text-[#111827]">{baseLabel}</p>
        </div>
      ) : null}

      <div>
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <h2>Identity references</h2>
          {platesPick ? <span className="cw-subtle">Select to use</span>
            : faceUrl && plates.full ? <LockKeyhole aria-label="Locked" size={14} className="cw-subtle" /> : null}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {locks.map((p) => {
            const on = isTryOn ? productFraming === p.id : isEditStill && Boolean(p.url) && editBase === p.url;
            return (
              <div key={p.id} className="min-w-0">
                <RailThumb
                  url={p.url}
                  stamp={stamp}
                  label={p.label}
                  on={on}
                  onClick={
                    p.url && platesPick
                      ? () => {
                          if (isTryOn) onFraming(p.id);
                          else setEditBase(p.url);
                        }
                      : undefined
                  }
                  empty="None"
                />
                <p className={cn("mt-1 text-center text-[11px] font-semibold", on ? "text-[#E11D48]" : "text-[#374151]")}>{p.label}</p>
              </div>
            );
          })}
        </div>
      </div>

      {showTake ? (
        <section className="cw-take">
          <h2>Current selection</h2>
          <p>{takeTitle}</p>
          {takeThumbs.length ? (
            <div className="mt-2 grid grid-cols-4 gap-1">
              {takeThumbs.slice(0, 8).map((url) => (
                <RailThumb key={url} url={url} stamp={stamp} label="Reference" />
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      <div className="cw-result">
        <h2>Last image</h2>
        {lastStill ? (
          isEditStill ? (
            <button
              type="button"
              onClick={() => setEditBase(lastStill)}
              className="mt-2 w-full overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#F3F4F6]"
              title="Use as edit base"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbSrc(lastStill, 320, stamp)} alt="Use last image as edit base" className="cw-preview" />
            </button>
          ) : (
            <a
              href={lastStill}
              target="_blank"
              rel="noreferrer"
              className="mt-2 block overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#F3F4F6]"
              title="Open the latest still"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbSrc(lastStill, 320, stamp)} alt="Open last image in a new tab" className="cw-preview" />
            </a>
          )
        ) : (
          <p className="mt-1 text-[12px] text-[#6B7280]">No saved image yet.</p>
        )}
      </div>
    </div>
  );
}

function relativeTime(iso?: string) {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "";
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m ago`;
  if (s < 86400) return `${Math.max(1, Math.round(s / 3600))}h ago`;
  const d = Math.round(s / 86400);
  return d === 1 ? "yesterday" : `${d}d ago`;
}

function SocialRow({ character }: { character: Character }) {
  const accounts = character.socialAccounts ?? [];
  const connected = accounts.filter((a) => a.status === "connected");
  const followers = connected.reduce((n, a) => n + (a.followers || 0), 0);
  const href = `/distribute/accounts?character=${character.id}`;
  return (
    <p className="mt-0.5 truncate text-[11px] text-[#6B7280]">
      <span className="font-semibold text-[#111827]">{followers.toLocaleString()}</span> followers
      {connected.length ? ` · ${connected.length} connected` : ""}
      {" · "}
      <Link href={href} className="font-semibold text-[#E11D48] hover:underline">
        {connected.length ? "Accounts" : "Connect accounts"}
      </Link>
    </p>
  );
}

function BarSelect({
  label,
  value,
  onChange,
  children,
  title,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  children: ReactNode;
  title?: string;
}) {
  return (
    <label className="flex items-center gap-1.5 text-[11px] font-medium text-[#6B7280]" title={title}>
      {label}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 rounded-lg border border-[#E5E7EB] bg-white px-2 text-[12px] font-semibold text-[#111827] outline-none focus:border-[#C4C9D4]"
      >
        {children}
      </select>
    </label>
  );
}

function AspectField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <BarSelect label="Aspect" value={value} onChange={onChange}>
      {IMAGE_ASPECTS.map((n) => (
        <option key={n}>{n}</option>
      ))}
    </BarSelect>
  );
}

function WorkspaceMenu({ variant, label, trigger, children }: {
  variant: "markets" | "actions" | "soon";
  label: string;
  trigger: ReactNode;
  children: ReactNode;
}) {
  const details = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const closeOutside = (event: Event) => {
      const el = details.current;
      if (el?.open && event.target instanceof Node && !el.contains(event.target)) el.open = false;
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
    };
  }, []);
  function dismiss() {
    const el = details.current;
    if (!el) return;
    el.open = false;
    el.querySelector("summary")?.focus();
  }
  return (
    <details className={"cw-menu cw-" + variant} ref={details}
      onKeyDown={(e) => {
        if (e.key === "Escape" && details.current?.open) {
          e.stopPropagation();
          dismiss();
        }
      }}
      onClick={(e) => {
        if (e.target instanceof Element && e.target.closest("[data-dismiss]")) dismiss();
      }}
    >
      <summary aria-label={label} title={label}>{trigger}</summary>
      <div className="cw-pop">{children}</div>
    </details>
  );
}

const toolIcons = {
  "generate-image": WandSparkles,
  "try-on": Shirt,
  "face-swap": ScanFace,
  "edit-image": SlidersHorizontal,
  affiliate: ShoppingBag,
  "image-to-video": Clapperboard,
  "complete-set": Film,
  "clone-video": CopyPlus,
};

function motionModelLabel(model: { name: string; status: string; cloud?: boolean }) {
  return model.name + (model.status !== "ready" ? " · need key" : model.cloud ? " · Paid" : " · GPU");
}

function workspaceToolLabel(entry: { id: string; label: string }) {
  if (entry.id === "clone-video") return "Clone video";
  return entry.id === "complete-set" ? "Video set" : entry.label;
}

function WorkspaceTools({ tool, onSelect }: { tool: string; onSelect: (id: string) => void }) {
  const [video, setVideo] = useState(() => VIDEO_TOOLS.some((entry) => entry.id === tool));
  const active = [...IMAGE_TOOLS, ...VIDEO_TOOLS].find((entry) => entry.id === tool);
  const family = video ? VIDEO_TOOLS : IMAGE_TOOLS;
  const soon = VIDEO_TOOLS.filter((entry) => !entry.ready);
  return (
    <nav className="cw-tools" aria-label="Character tools">
      <select aria-label="Choose a character tool" value={tool} onChange={(e) => onSelect(e.target.value)}>
        {!active ? <option value={tool}>Choose tool</option> : null}
        <optgroup label="Image">
          {IMAGE_TOOLS.map((entry) => <option key={entry.id} value={entry.id}>{workspaceToolLabel(entry)}</option>)}
        </optgroup>
        <optgroup label="Video">
          {VIDEO_TOOLS.filter((entry) => entry.ready).map((entry) => <option key={entry.id} value={entry.id}>{workspaceToolLabel(entry)}</option>)}
        </optgroup>
        <optgroup label="Coming soon">
          {soon.map((entry) => <option key={entry.id} value={entry.id}>{workspaceToolLabel(entry)} · Soon</option>)}
        </optgroup>
      </select>
      <div className="cw-family" role="group" aria-label="Browse tools">
        <button type="button" onClick={() => setVideo(false)} aria-pressed={!video}><ImageIcon aria-hidden size={15} /> Image</button>
        <button type="button" onClick={() => setVideo(true)} aria-pressed={video}><Clapperboard aria-hidden size={15} /> Video</button>
      </div>
      <div className="cw-choices">
        {family.map((entry) => {
          if (!entry.ready) return null;
          const Icon = toolIcons[entry.id as keyof typeof toolIcons];
          return (
            <button key={entry.id} type="button" aria-current={tool === entry.id ? "page" : undefined} onClick={() => onSelect(entry.id)}>
              {Icon ? <Icon size={16} aria-hidden /> : null}
              {workspaceToolLabel(entry)}
            </button>
          );
        })}
      </div>
      <WorkspaceMenu variant="soon" label="More video tools, coming soon"
        trigger={<>{active && !active.ready ? active.label : "More"} <ChevronDown size={14} aria-hidden /></>}>
        <strong>Coming soon</strong>
        {soon.map((entry) => (
          <button key={entry.id} type="button" aria-current={entry.id === tool ? "page" : undefined} data-dismiss onClick={() => onSelect(entry.id)}>
            {workspaceToolLabel(entry)}
          </button>
        ))}
      </WorkspaceMenu>
    </nav>
  );
}

function PoseRefDrop({
  value,
  onChange,
  title = "POSE / SCENE",
  hint,
  library,
  active,
  onFocusSlot,
}: {
  value: string;
  onChange: (v: string) => void;
  title?: string;
  hint?: string;
  library?: { url: string; label: string }[];
  active?: boolean;
  onFocusSlot?: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const upload = useSelectionTask(value);
  const [pending, setPending] = useState<{ value: string } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const busy = pending?.value === value;
  function choose(url: string) {
    upload.invalidate();
    setPending(null);
    setFailure(null);
    onChange(url);
  }
  async function send(file: File) {
    const owns = upload.begin();
    setPending({ value });
    setFailure(null);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("kind", "character");
      const res = await fetch("/api/media/upload", { method: "POST", body: form });
      if (!owns()) return;
      const json = await res.json();
      if (!owns()) return;
      if (!res.ok || !json.mediaUrl) throw new Error("Upload failed");
      choose(json.mediaUrl);
    } catch {
      if (owns()) setFailure(value);
    } finally {
      if (owns()) setPending(null);
    }
  }
  return (
    <div className="mt-2">
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          onFocusSlot?.();
          inputRef.current?.click();
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const f = e.dataTransfer.files?.[0];
          if (f) void send(f);
        }}
        className={cn(
          "flex w-full items-center gap-3 rounded-xl border border-dashed bg-[#F9FAFB] px-3 py-2 text-left",
          active ? "border-[#E11D48]" : "border-[#E5E7EB]",
        )}
      >
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbSrc(value, 160)} alt="" className="h-14 w-14 rounded-lg object-cover" />
        ) : (
          <span className="grid h-14 w-14 place-items-center rounded-lg bg-white text-[11px] text-[#9CA3AF]">+</span>
        )}
        <span className="min-w-0">
          <span className="block text-[12px] font-semibold">{title}</span>
          <span className="block text-[11px] text-[#6B7280]">
            {hint ||
              (value
                ? "Keep this pose, camera, and café. Click to replace."
                : "Drop the photo you used to call Image 2. Optional if the scene is text-only.")}
          </span>
        </span>
        {value ? (
          <span
            className="ml-auto text-[11px] font-semibold text-[#9CA3AF]"
            onClick={(e) => {
              e.stopPropagation();
              choose("");
            }}
          >
            ×
          </span>
        ) : null}
      </button>
      {failure === value ? <p role="alert">Upload failed. Please try again.</p> : null}
      {library?.length ? (
        <div className="mt-2 flex gap-1 overflow-x-auto pb-1">
          {library.slice(0, 24).map((s, i) => (
            <button
              key={`${s.url}#${i}`}
              type="button"
              title={s.label}
              onClick={() => {
                onFocusSlot?.();
                choose(s.url);
              }}
              className={cn(
                "h-12 w-9 shrink-0 overflow-hidden rounded-md border",
                value === s.url ? "border-[#E11D48]" : "border-[#E5E7EB]",
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbSrc(s.url, 120)} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      ) : null}
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void send(f);
          e.target.value = "";
        }}
      />
    </div>
  );
}

function PresetOptionRow({
  catId,
  catNegative,
  opt,
  on,
  onPick,
}: {
  catId: string;
  catNegative?: string;
  opt: PresetOption;
  on: boolean;
  onPick: () => void;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState(false);
  const [box, setBox] = useState<{ top: number; left: number } | null>(null);
  const [broken, setBroken] = useState(false);
  const preview = opt.preview || presetPreview(catId, opt.id);
  const showThumb = Boolean(preview) && !broken;
  const negative = [catNegative, opt.negative].filter(Boolean).join(", ");

  function place() {
    const rect = rowRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = 220;
    const height = 360;
    let left = rect.right + 10;
    if (left + width > window.innerWidth - 8) left = Math.max(8, rect.left - width - 10);
    let top = Math.min(rect.top, window.innerHeight - height - 8);
    if (top < 8) top = 8;
    setBox({ top, left });
    setHover(true);
  }

  return (
    <div ref={rowRef} className="relative" onMouseEnter={place} onMouseLeave={() => setHover(false)}>
      <button
        type="button"
        onClick={onPick}
        aria-pressed={on}
        className={cn("flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left", on ? "bg-[#111827] text-white" : "hover:bg-[#F3F4F8]")}
      >
        {showThumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbSrc(preview, 96)} alt="" className="h-12 w-9 shrink-0 rounded object-cover" onError={() => setBroken(true)} />
        ) : (
          <span className={cn("grid h-12 w-9 shrink-0 place-items-center rounded text-[10px] font-semibold", on ? "bg-white/15" : "bg-[#F3F4F8] text-[#6B7280]")}>
            {opt.label.slice(0, 1)}
          </span>
        )}
        <span className="min-w-0">
          <span className="block truncate text-[12px] font-semibold">
            {opt.label}
            {opt.learned ? <span className="ml-1 text-[9px] font-normal opacity-70">custom</span> : null}
          </span>
          <span className={cn("block truncate text-[11px] leading-snug", on ? "text-white/70" : "text-[#6B7280]")}>
            {presetBlurb(opt.prompt)}
          </span>
        </span>
      </button>
      {hover && box
        ? createPortal(
            <div
              className="pointer-events-none fixed z-50 w-[220px] overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-lg"
              style={{ top: box.top, left: box.left }}
            >
              {showThumb ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbSrc(preview, 480)} alt="" className="aspect-[3/4] w-full object-cover" />
              ) : (
                <div className="aspect-[3/4] w-full bg-[#F3F4F8] p-3 text-[12px] leading-snug text-[#4B5563]">
                  No preview available.
                </div>
              )}
              <div className="space-y-1 p-2 text-[11px] leading-snug">
                <p className="font-semibold text-[#111827]">{opt.label}</p>
                <p className="text-[#4B5563]">{presetBlurb(opt.prompt, 160)}</p>
                {negative ? (
                  <p className="text-[#6B7280]">
                    <span className="font-semibold">Avoid · </span>
                    {presetBlurb(negative, 96)}
                  </p>
                ) : null}
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

function shotGlance(text: string) {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > 110 ? `${line.slice(0, 107)}…` : line;
}

function descriptionWithShot(prev: string, text: string, previous: string[]) {
  const cur = prev.trim();
  const next = text.trim();
  for (const block of previous) {
    if (!block || block === next) continue;
    if (cur === block) return next;
    if (cur.startsWith(block)) {
      const rest = cur.slice(block.length).trim();
      return rest ? `${next}\n\n${rest}` : next;
    }
  }
  if (!cur || cur === next) return next;
  if (cur.startsWith(next)) return prev;
  return `${next}\n\n${cur}`;
}

function ShotPicker({
  shots,
  shotId,
  onShot,
  onAdd,
  hair,
  stills,
}: {
  shots: ShotPreset[];
  shotId: string;
  onShot: (id: string) => void;
  onAdd: (text: string) => void;
  hair: string;
  stills: { url: string; prompt?: string; shotId?: string }[];
}) {
  const [shown, setShown] = useState(false);
  const [popId, setPopId] = useState("");
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !popId) return;
    const trigger = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [popId]);
  const [hoverId, setHoverId] = useState("");
  const [hoverBox, setHoverBox] = useState<{ top: number; left: number } | null>(null);
  const shot = shots.find((s) => s.id === popId);
  const selected = shots.find((s) => s.id === shotId);
  const plate = shot?.plate === "headshot" ? "Headshot" : shot?.plate === "three_quarter" ? "3/4" : "Full body";
  const photos = shot
    ? stills.filter((s) => s.url && !/\.mp4($|\?)/i.test(s.url) && editUsesShot(shot, s))
    : [];
  const hoverShot = shots.find((s) => s.id === hoverId);
  const hoverPhotos = hoverShot
    ? stills.filter((item) => item.url && !/\.mp4($|\?)/i.test(item.url) && editUsesShot(hoverShot, item))
    : [];
  const hoverPhoto = hoverPhotos[hoverPhotos.length - 1];
  const hoverLine = hoverShot ? shotGlance(hoverShot.background || hoverShot.outfit) : "";

  function placeShot(id: string, el: HTMLButtonElement) {
    const rect = el.getBoundingClientRect();
    const width = 220;
    const height = 340;
    let left = rect.right + 10;
    if (left + width > window.innerWidth - 8) left = Math.max(8, rect.left - width - 10);
    let top = Math.min(rect.top, window.innerHeight - height - 8);
    if (top < 8) top = 8;
    setHoverBox({ top, left });
    setHoverId(id);
  }
  const blocks = shot
    ? [
        ["1. Subject", `${plate}. Hair length stays${hair ? ` (${hair})` : ""}. Styling can tie, loosen, or sweep.`],
        ["2. Pose and expression", shot.pose],
        ["3. Outfit and accessories", shot.outfit],
        ["4. Hairstyle and makeup", `${shot.hair} ${shot.makeup}`],
        ["5. Lighting", shot.light],
        ["6. Texture and color", shot.texture],
        ["7. Camera", shot.camera],
        ["8. Background", shot.background],
      ]
    : [];
  return (
    <div className="cw-compose-panel">
      <button type="button" className="cw-compose-disclosure" aria-expanded={shown} onClick={() => setShown((v) => !v)}>
        <Camera size={19} aria-hidden />
        <strong>Shots</strong>
        <span>{selected ? selected.label + (selected.nsfw ? " · 18+" : "") : "Choose a scene"}</span>
        <i aria-hidden className="cw-compose-arrow" />
      </button>
      {shown ? (
        <div className="cw-compose-shots">
          {shots.map((s) => {
            const on = s.id === shotId;
            const count = stills.filter((item) => item.url && !/\.mp4($|\?)/i.test(item.url) && editUsesShot(s, item)).length;
            return (
              <button
                key={s.id}
                type="button"
                onMouseEnter={(e) => placeShot(s.id, e.currentTarget)}
                onMouseLeave={() => setHoverId("")}
                onClick={() => {
                  setHoverId("");
                  onShot(s.id);
                  setPopId(s.id);
                }}
                className="cw-compose-shot"
                aria-pressed={on}
                aria-haspopup="dialog"
              >
                {s.label}
                {s.nsfw ? " · 18+" : ""}
                {count ? ` · ${count}` : ""}
              </button>
            );
          })}
        </div>
      ) : null}
      {hoverShot && hoverBox
        ? createPortal(
            <div
              className="pointer-events-none fixed z-50 w-[220px] overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-lg"
              style={{ top: hoverBox.top, left: hoverBox.left }}
            >
              {hoverPhoto ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbSrc(hoverPhoto.url, 480)} alt="" className="aspect-[3/4] w-full object-cover" />
              ) : (
                <div className="aspect-[3/4] w-full bg-[#F3F4F8] p-3 text-[12px] leading-snug text-[#4B5563]">
                  No images yet for this shot.
                </div>
              )}
              <div className="space-y-1 p-2 text-[11px] leading-snug">
                <p className="font-semibold text-[#111827]">
                  {hoverShot.label}
                  {hoverShot.nsfw ? " · 18+" : ""}
                  {hoverPhotos.length ? ` · ${hoverPhotos.length}` : ""}
                </p>
                {hoverLine ? <p className="text-[#4B5563]">{hoverLine}</p> : null}
              </div>
            </div>,
            document.body,
          )
        : null}
      {shot ? (
        <dialog ref={dialogRef} aria-label={shot.label} className="cw-compose-dialog"
          onClick={(event) => { if (event.target === event.currentTarget) setPopId(""); }}
          onCancel={() => setPopId("")}
        >
          <div className="p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[13px] font-semibold text-[#111827]">
                  {shot.label}
                  {shot.nsfw ? " · 18+" : ""}
                </p>
                <p className="mt-1 text-[13px] text-[#52617B]">Shot selected. Close to keep it or copy its details into your prompt.</p>
              </div>
              <button type="button" className="text-[16px] leading-none text-[#6B7280]" onClick={() => setPopId("")} aria-label="Close">
                ×
              </button>
            </div>
            {photos.length ? (
              <div className="mt-2 grid grid-cols-4 gap-1.5">
                {photos.map((photo) => (
                  <a key={photo.url} href={photo.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg bg-[#F3F4F8]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={thumbSrc(photo.url, 240)} alt={`View ${shot.label} result`} className="aspect-[3/4] w-full object-cover" />
                  </a>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-[12px] text-[#52617B]">No images yet for this shot.</p>
            )}
            <details className="mt-3">
              <summary className="cursor-pointer text-[13px] font-semibold text-[#475569]">Shot details</summary>
              <div className="mt-2 space-y-1.5 text-[11px] leading-snug text-[#4B5563]">
                {blocks.map(([title, body]) => (
                  <p key={title}>
                    <span className="font-semibold text-[#111827]">{title}. </span>
                    {body}
                  </p>
                ))}
                <p>
                  <span className="font-semibold text-[#111827]">Visible. </span>
                  {shot.must.join("; ")}.
                </p>
              </div>
            </details>
            <div className="mt-3 flex items-center justify-between gap-2">
              <button
                type="button"
                className="cw-compose-link"
                onClick={() => {
                  onShot("");
                  setPopId("");
                }}
              >
                Remove shot
              </button>
              <button
                type="button"
                className="cw-compose-copy"
                onClick={() => {
                  onShot(shot.id);
                  onAdd(compileShotPrompt(shot, hair));
                  setPopId("");
                }}
              >
                Copy shot into prompt
              </button>
            </div>
          </div>
        </dialog>
      ) : null}
    </div>
  );
}

function PresetPicker({
  expanded,
  onExpand,
  paused,
  categories,
  picked,
  openCat,
  customDraft,
  setCustomDraft,
  onToggleCat,
  onPick,
  onEditChip,
}: {
  expanded: boolean;
  onExpand: () => void;
  paused: boolean;
  categories: PresetCategory[];
  picked: Record<string, PickedChip>;
  openCat: string | null;
  customDraft: string;
  setCustomDraft: (v: string) => void;
  onToggleCat: (id: string) => void;
  onPick: (categoryId: string, optionId: string, customText?: string) => void;
  onEditChip: (categoryId: string, prompt: string) => void;
}) {
  const count = categories.filter((cat) => picked[cat.id]).length;
  return (
    <div className="cw-compose-panel">
      <button type="button" className="cw-compose-disclosure" aria-expanded={expanded} onClick={onExpand}>
        <Sliders size={19} aria-hidden />
        <strong>Presets</strong>
        <span>{paused ? count + " selected · not applied" : count ? count + " selected" : "Pose, outfit, lighting and framing"}</span>
        <i aria-hidden className="cw-compose-arrow" />
      </button>
      <div hidden={!expanded} className="cw-compose-categories space-y-2">
        <p>{paused ? "Remove the selected shot to apply presets." : "Choose one option per category."}</p>
        {categories.map((cat) => {
          const chip = picked[cat.id];
          const open = openCat === cat.id;
          return (
            <div key={cat.id} className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
              <button
                type="button"
                onClick={() => onToggleCat(cat.id)}
                className="cw-compose-category"
                aria-expanded={open}
              >
                <span>
                  {cat.label}
                  {cat.nsfw ? <span className="ml-1 text-[10px] font-normal opacity-80">18+</span> : null}
                  {chip ? <span className="ml-1 font-normal opacity-80">· {chip.label}</span> : null}
                </span>
                <i className="cw-compose-arrow" aria-hidden="true" />
              </button>
              {open ? (
                <div className="space-y-1 p-2">
                  {cat.options.map((opt) => {
                    const on = chip?.id === opt.id;
                    return (
                      <PresetOptionRow
                        key={opt.id}
                        catId={cat.id}
                        catNegative={cat.negative}
                        opt={opt}
                        on={on}
                        onPick={() => onPick(cat.id, opt.id)}
                      />
                    );
                  })}
                  {chip ? (
                    <label className="block pt-1 text-[11px] font-semibold text-[#6B7280]">
                      Edit prompt
                      <textarea
                        value={chip.prompt}
                        onChange={(e) => onEditChip(cat.id, e.target.value)}
                        rows={3}
                        className="mt-1 w-full resize-y rounded-lg border border-[#E5E7EB] px-2 py-1.5 text-[13px] font-normal text-[#111827]"
                      />
                    </label>
                  ) : null}
                  <form
                    className="flex gap-1 pt-1"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const t = customDraft.trim();
                      if (!t) return;
                      onPick(cat.id, "custom", t);
                    }}
                  >
                    <input
                      value={openCat === cat.id ? customDraft : ""}
                      onChange={(e) => setCustomDraft(e.target.value)}
                      aria-label={`Custom ${cat.label} prompt`}
                      placeholder="Custom prompt…"
                      className="min-w-0 flex-1 rounded-md border border-[#E5E7EB] px-2 py-1 text-[12px]"
                    />
                    <button type="submit" className="cw-compose-link">
                      Add
                    </button>
                  </form>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PresetChips({
  categories,
  picked,
  onToggleCat,
  onClear,
}: {
  categories: PresetCategory[];
  picked: Record<string, PickedChip>;
  onToggleCat: (id: string) => void;
  onClear: (id: string) => void;
}) {
  const selected = categories.filter((cat) => picked[cat.id]);
  if (!selected.length) return null;
  return (
    <div className="cw-compose-chips" role="group" aria-label="Selected presets">
      {selected.map((cat) => {
        const chip = picked[cat.id];
        return (
          <div key={cat.id}>
            <button type="button" title={cat.label} onClick={() => onToggleCat(cat.id)}>
              {chip.label}{cat.nsfw ? " · 18+" : ""}{!chip.prompt.trim() ? " · empty" : ""}
            </button>
            <button type="button" aria-label={`Remove ${chip.label}`} onClick={() => onClear(cat.id)}>×</button>
          </div>
        );
      })}
    </div>
  );
}

function GenerateImageCanvas({
  needsDirection,
  characterId,
  name,
  avatar,
  prompt,
  setPrompt,
  picked,
  openCat,
  customDraft,
  setCustomDraft,
  onToggleCat,
  onPick,
  onEditChip,
  onClear,
  categories,
  shots,
  shotId,
  onShot,
  hair,
  shotStills,
  banner,
  setBanner,
  imageMode,
  setImageMode,
  lookRef,
  referenceKey,
  setLookRef,
  poseHint,
  skipRevamp,
  onEnterClone,
  libraryStills,
  identityUrl,
  setCloneSlot,
  clonePose,
  setClonePose,
  cloneNote,
  setCloneNote,
  hasFaceLock,
  threeQuarterUrl,
  bodyLockUrl,
  stamp,
}: {
  needsDirection: boolean;
  characterId: string;
  name: string;
  avatar: string | null;
  stamp?: string;
  prompt: string;
  setPrompt: (v: string) => void;
  picked: Record<string, PickedChip>;
  openCat: string | null;
  customDraft: string;
  setCustomDraft: (v: string) => void;
  onToggleCat: (id: string) => void;
  onPick: (categoryId: string, optionId: string, customText?: string) => void;
  onEditChip: (categoryId: string, prompt: string) => void;
  onClear: (categoryId: string) => void;
  categories: PresetCategory[];
  shots: ShotPreset[];
  shotId: string;
  onShot: (id: string) => void;
  hair: string;
  shotStills: { url: string; prompt?: string; shotId?: string }[];
  banner: boolean;
  setBanner: (v: boolean) => void;
  imageMode: "chat" | "sheet" | "pose-real";
  setImageMode: (v: "chat" | "sheet" | "pose-real") => void;
  poseRef: string;
  setPoseRef: (v: string) => void;
  lookRef: string;
  referenceKey: string;
  setLookRef: (v: string) => void;
  poseHint: string;
  skipRevamp?: boolean;
  onGenerate?: () => void;
  onEnterClone?: () => void;
  libraryStills?: { url: string; label: string }[];
  identityUrl?: string | null;
  cloneSlot?: "pose" | "look";
  setCloneSlot?: (v: "pose" | "look") => void;
  clonePose?: "character" | "look";
  setClonePose?: (v: "character" | "look") => void;
  cloneNote?: string;
  setCloneNote?: (v: string) => void;
  hasFaceLock: boolean;
  threeQuarterUrl?: string;
  bodyLockUrl?: string;
}) {
  const router = useRouter();
  const stack = categories.map((c) => picked[c.id]?.prompt).filter(Boolean);
  const armedShot = shots.find((s) => s.id === shotId);
  const [library, setLibrary] = useState<{ id: string; name: string; identityUrl: string | null; thumbUrl?: string | null }[]>([]);
  const [pickFace, setPickFace] = useState(false);
  const [revampBusy, setRevampBusy] = useState(false);
  const [revampNote, setRevampNote] = useState("");
  useEffect(() => {
    fetch("/api/characters?lite=1")
      .then((r) => r.json())
      .then((j) =>
        setLibrary(
          (
            (j.characters || []) as {
              id: string;
              name: string;
              identityUrl: string | null;
              thumbUrl?: string | null;
              poseUrl?: string | null;
            }[]
          ).filter((c) => c.thumbUrl || c.identityUrl || c.poseUrl),
        ),
      )
      .catch(() => undefined);
  }, []);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const presetPanel = useRef<HTMLDivElement>(null);
  const views = [
    { label: "Headshot", url: identityUrl },
    { label: "Three-quarter", url: threeQuarterUrl },
    { label: "Full body", url: bodyLockUrl },
  ];

  function editPreset(id: string) {
    setPresetsOpen(true);
    if (id !== openCat) onToggleCat(id);
    requestAnimationFrame(() => {
      const button = presetPanel.current?.querySelectorAll<HTMLButtonElement>(".cw-compose-category");
      const category = button?.[categories.findIndex((c) => c.id === id)];
      const selected = category?.parentElement?.querySelector<HTMLElement>('button[aria-pressed="true"], textarea');
      (selected ?? category)?.focus();
    });
  }

  return (
    <div className="cw-compose">
      <div className="cw-compose-heading">
        <h2>Generate image</h2>
        <div className="cw-compose-modes" role="group" aria-label="Image mode">
          <button type="button" onClick={() => setImageMode("chat")} aria-pressed={imageMode === "chat"}>
            Prompt
          </button>
          <button type="button" onClick={() => setImageMode("sheet")} aria-pressed={imageMode === "sheet"}>
            Image set
          </button>
          <button
            type="button"
            onClick={() => {
              setImageMode("pose-real");
              onEnterClone?.();
            }}
            aria-pressed={imageMode === "pose-real"}
          >
            Clone image
          </button>
        </div>
      </div>

      {imageMode === "sheet" ? (
        <section aria-label="Character image set" className="cw-compose-pane">
          <h3>Reference photos for {name}</h3>
          <p>Generate set fills in missing views and combines all three photos. Existing views are kept.</p>
          <div className="cw-compose-views">
            {views.map(({ label, url }) => (
              <figure key={label}>
                {url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={thumbSrc(url, 560, stamp)} alt={`${name}, ${label}`} />
                ) : (
                  <div className="cw-compose-missing">Missing</div>
                )}
                <figcaption>{label}</figcaption>
              </figure>
            ))}
          </div>
          <p>Model · GPT Image 2.5 Sunburst</p>
        </section>
      ) : null}

      {imageMode === "pose-real" ? (
        <section aria-label="Clone image" className="cw-compose-pane">
          <div className="cw-compose-clone">
            <div>
              <h3>Character</h3>
              <div className="cw-compose-views">
                {views.filter((_, index) => index !== 1).map(({ label, url }) => (
                  <figure key={label}>
                    {url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={thumbSrc(url, 360, stamp)} alt={`${name}, ${label}`} />
                    ) : (
                      <div className="cw-compose-missing">Missing</div>
                    )}
                    <figcaption>{label}</figcaption>
                  </figure>
                ))}
              </div>
              {hasFaceLock && bodyLockUrl ? (
                <p>{name} · Face and body locked</p>
              ) : (
                <p className="cw-compose-warning">Complete the image set first.</p>
              )}
            </div>
            <div className="cw-compose-look">
              <h3>Outfit reference <span>Required</span></h3>
              <PoseRefDrop
                key={referenceKey}
                value={lookRef}
                onChange={(u) => {
                  setLookRef(u);
                  setCloneSlot?.("look");
                }}
                title={lookRef ? "Change outfit photo" : "Upload or drop an image"}
                hint={lookRef ? `Use this outfit for ${name}.` : "Choose an outfit photo from your device or library."}
                active
                onFocusSlot={() => setCloneSlot?.("look")}
                library={libraryStills}
              />
              {lookRef ? (
                <button type="button" className="cw-compose-link" onClick={() => { setLookRef(""); setCloneSlot?.("look"); }}>
                  Remove outfit reference
                </button>
              ) : null}
            </div>
          </div>
          <div className="cw-compose-poses" role="group" aria-label="Pose source">
            <strong>Use pose from</strong>
            <button type="button" onClick={() => setClonePose?.("character")} aria-pressed={clonePose === "character"}>
              Character
            </button>
            <button type="button" onClick={() => setClonePose?.("look")} aria-pressed={clonePose === "look"}>
              Outfit photo
            </button>
          </div>
          <label className="cw-compose-note">
            Pose and background <span>Optional</span>
            <textarea
              value={cloneNote || ""}
              onChange={(e) => setCloneNote?.(e.target.value)}
              rows={3}
              placeholder="Leaning on a café counter by a sunlit window"
            />
          </label>
          {poseHint ? <p role="status" className="cw-compose-warning">{poseHint}</p> : null}
        </section>
      ) : null}

      {imageMode === "chat" ? (
      <>
        <div className="cw-compose-flow">
          <section aria-label="Image description" className="cw-compose-editor" onKeyDown={(e) => {
            if (e.key === "Escape" && pickFace) { e.stopPropagation(); setPickFace(false); }
          }}>
            <div className="cw-compose-top">
              <div className="cw-compose-switcher" onBlur={(e) => {
                if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setPickFace(false);
              }}>
                <button
                  type="button"
                  onClick={() => setPickFace((v) => !v)}
                  className="cw-compose-person"
                  aria-expanded={pickFace}
                  aria-label={`Switch character, currently ${name}`}
                  title="Switch character or type @ in the prompt"
                >
                  {avatar ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={thumbSrc(avatar, 96, stamp)} alt="" />
                  ) : null}
                  <span>@{name}</span>
                  <i aria-hidden="true" className="cw-compose-arrow" />
                </button>
                {pickFace ? (
                  <div className="cw-compose-people" role="group" aria-label="Switch character">
                    {library.length === 0 ? <p>No other photos available yet.</p> : null}
                    {library.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        aria-current={c.id === characterId}
                        onClick={() => {
                          setPickFace(false);
                          if (c.id !== characterId) router.push(`/create/characters/${c.id}/workspace?tool=generate-image`);
                        }}
                      >
                        {c.thumbUrl || c.identityUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={thumbSrc(c.thumbUrl || c.identityUrl || "", 96)} alt="" />
                        ) : null}
                        <span>@{c.name}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
              {!hasFaceLock || !bodyLockUrl ? (
                <p className="cw-compose-warning">
                  Missing {!hasFaceLock ? "face" : "body"} reference.{" "}
                  <button className="cw-compose-link" type="button" onClick={() => setImageMode("sheet")}>Open image set</button>
                </p>
              ) : banner ? (
                <div className="cw-compose-lock">
                  <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <rect x="4" y="10" width="16" height="11" rx="3" /><path d="M7 10V7a5 5 0 0 1 10 0v3M12 14v3" />
                  </svg>
                  Using locked references
                  <button type="button" aria-label="Dismiss lock status" onClick={() => setBanner(false)}>×</button>
                </div>
              ) : null}
            </div>
            {shotId ? (
              <div className="cw-compose-selected">
                <strong>Shot · {armedShot?.label || shotId}{armedShot?.nsfw ? " · 18+" : ""}</strong>
                <button type="button" className="cw-compose-link" onClick={() => onShot("")}>Remove shot</button>
              </div>
            ) : null}
            <label className="cw-compose-input">
              <span>{armedShot ? "Additional direction" : "Describe your image"}</span>
              <textarea
                value={prompt}
                onChange={(e) => {
                  const v = e.target.value;
                  setPrompt(v);
                  if (v.endsWith("@")) setPickFace(true);
                }}
                rows={4}
                placeholder={armedShot
                  ? "Add details to the selected shot…"
                  : "A candid portrait at a sidewalk café, soft afternoon light, relaxed smile…"}
              />
            </label>
            {armedShot || needsDirection ? (
              <p role="status" className="cw-direction-hint">
                {armedShot
                  ? "Presets paused. The selected shot overrides presets until you remove it."
                  : "Write a prompt, choose a shot or combine presets."}
              </p>
            ) : null}
            <PresetChips categories={categories} picked={picked} onToggleCat={editPreset} onClear={onClear} />
            {stack.length ? (
              <details className="cw-compose-stack">
                <summary>{armedShot ? "Preset text · not applied" : "View preset text"}</summary>
                <p>{stack.join(" · ")}</p>
              </details>
            ) : null}
            {poseHint ? <p role="status" className="cw-compose-warning">{poseHint}</p> : null}
          </section>
          <div className="cw-compose-extras">
            <ShotPicker
              shots={shots}
              shotId={shotId}
              onShot={onShot}
              hair={hair}
              stills={shotStills}
              onAdd={(text) => {
                const previous = shots.map((s) => compileShotPrompt(s, hair).trim());
                setPrompt(descriptionWithShot(prompt, text, previous));
              }}
            />
            <div ref={presetPanel}>
              <PresetPicker
                expanded={presetsOpen}
                onExpand={() => setPresetsOpen((open) => !open)}
                paused={Boolean(armedShot)}
                categories={categories}
                picked={picked}
                openCat={openCat}
                customDraft={customDraft}
                setCustomDraft={setCustomDraft}
                onToggleCat={onToggleCat}
                onPick={onPick}
                onEditChip={onEditChip}
              />
            </div>
            <div className="cw-compose-hint" role="status" data-has-shot={Boolean(armedShot)}>
              {imageMode === "chat" || skipRevamp ? null : (
                <button
                  type="button"
                  disabled={revampBusy || !prompt.trim()}
                  onClick={() => {
                    setRevampBusy(true);
                    setRevampNote("");
                    void fetch(`/api/characters/${characterId}?op=revamp-prompt`, {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ prompt }),
                    })
                      .then(async (res) => {
                        const json = await res.json();
                        if (!res.ok) throw new Error(json.error || "revamp failed");
                        if (json.prompt) setPrompt(json.prompt);
                        setRevampNote(
                          json.revamped
                            ? (json.warnings || []).join(" ") || "Revamped."
                            : "Already short — left as-is.",
                        );
                      })
                      .catch((err) => setRevampNote(err instanceof Error ? err.message : String(err)))
                      .finally(() => setRevampBusy(false));
                  }}
                  className="text-[11px] font-semibold text-[#E11D48] disabled:text-[#D1D5DB]"
                >
                  {revampBusy ? "Revamping…" : "Revamp prompt"}
                </button>
                )}
            </div>
          {imageMode === "chat" ? null : revampNote ? <p className="mt-1 text-[11px] text-[#9A3412]">{revampNote}</p> : null}
          </div>
        </div>
        </>
      ) : null}
    </div>
  );
}

function EditImageCanvas({
  surface = "edit",
  name,
  identity,
  stills,
  mode,
  setMode,
  base,
  setBase,
  beginBaseUpload,
  extra,
  setExtra,
  extras,
  setExtras,
  products,
  setProducts,
  plates,
  framing,
  onFraming,
  stamp,
  pickBase,
  setPickBase,
  prompt,
  setPrompt,
  tryOnEngines,
  tryOnEngineId,
  onTryOnEngine,
  picked,
  openCat,
  customDraft,
  setCustomDraft,
  onToggleCat,
  onPick,
  onEditChip,
  categories,
  library,
}: {
  surface?: "edit" | "try-on" | "face-swap";
  name: string;
  identity: string | null;
  stills: { slot: string; url: string; label: string }[];
  mode: string;
  setMode: (v: string) => void;
  base: string;
  setBase: (v: string) => void;
  beginBaseUpload: () => () => boolean;
  extra: string;
  setExtra: (v: string) => void;
  extras?: string[];
  setExtras: React.Dispatch<React.SetStateAction<string[]>>;
  products: string[];
  setProducts: (v: string[]) => void;
  plates: Record<ProductFraming, string>;
  framing: ProductFraming;
  onFraming: (v: ProductFraming) => void;
  stamp?: string;
  pickBase: boolean;
  setPickBase: (v: boolean) => void;
  prompt: string;
  setPrompt: (v: string) => void;
  tryOnEngines: { id: string; name: string; status: string; cloud?: boolean }[];
  tryOnEngineId: string;
  onTryOnEngine: (id: string) => void;
  picked: Record<string, PickedChip>;
  openCat: string | null;
  customDraft: string;
  setCustomDraft: (v: string) => void;
  onToggleCat: (id: string) => void;
  onPick: (categoryId: string, optionId: string, customText?: string) => void;
  onEditChip: (categoryId: string, prompt: string) => void;
  onClear: (id: string) => void;
  categories: PresetCategory[];
  library: { id: string; name: string; identityUrl: string | null; thumbUrl?: string | null; poseUrl?: string | null }[];
}) {
  const modes =
    surface === "try-on" || surface === "face-swap"
      ? []
      : [
          { id: "chat", label: "Backdrop" },
          { id: "retouch", label: "Edit image" },
          { id: "upscale", label: "Upscale" },
          { id: "bg", label: "Remove background" },
        ];
  const pane = surface === "try-on" ? "product" : surface === "face-swap" ? "face-swap" : mode;
  return (
    <div className="cw-edit">
      <h2>{surface === "try-on" ? "Try-on" : surface === "face-swap" ? "Face swap" : "Edit still"}</h2>
      {modes.length ? (
      <div className="cw-edit-modes" role="group" aria-label="Edit mode">
        {modes.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setMode(m.id)}
            aria-pressed={mode === m.id}
          >
            {m.label}
          </button>
        ))}
      </div>
      ) : null}
      {pane === "product" ? (
        <ProductPane
          plates={plates}
          framing={framing}
          onFraming={onFraming}
          stamp={stamp}
          products={products}
          setProducts={setProducts}
          prompt={prompt}
          setPrompt={setPrompt}
          tryOnEngines={tryOnEngines}
          tryOnEngineId={tryOnEngineId}
          onTryOnEngine={onTryOnEngine}
        />
      ) : pane === "face-swap" ? (
        <FaceSwapPane
          name={name}
          identity={identity}
          stills={stills}
          base={base}
          setBase={setBase}
          extra={extra}
          setExtra={setExtra}
          pickBase={pickBase}
          setPickBase={setPickBase}
          library={library}
        />
      ) : (
        <EditChatPane
          name={name}
          stills={stills}
          base={base}
          setBase={setBase}
          beginBaseUpload={beginBaseUpload}
          setPickBase={setPickBase}
          extra={extra}
          setExtra={setExtra}
          extras={extras}
          setExtras={setExtras}
          prompt={prompt}
          setPrompt={setPrompt}
          mode={mode}
          picked={picked}
          openCat={openCat}
          customDraft={customDraft}
          setCustomDraft={setCustomDraft}
          onToggleCat={onToggleCat}
          onPick={onPick}
          onEditChip={onEditChip}
          categories={categories}
        />
      )}
    </div>
  );
}

function EditChatPane({
  name,
  stills,
  base,
  setBase,
  beginBaseUpload,
  setPickBase,
  extras,
  setExtras,
  prompt,
  setPrompt,
  mode,
}: {
  name: string;
  stills: { slot: string; url: string; label: string }[];
  base: string;
  setBase: (v: string) => void;
  beginBaseUpload: () => () => boolean;
  setPickBase: (v: boolean) => void;
  extra: string;
  setExtra: (v: string) => void;
  extras?: string[];
  setExtras: React.Dispatch<React.SetStateAction<string[]>>;
  prompt: string;
  setPrompt: (v: string) => void;
  mode: string;
  picked: Record<string, PickedChip>;
  openCat: string | null;
  customDraft: string;
  setCustomDraft: (v: string) => void;
  onToggleCat: (id: string) => void;
  onPick: (categoryId: string, optionId: string, customText?: string) => void;
  onEditChip: (categoryId: string, prompt: string) => void;
  categories: PresetCategory[];
}) {
  // A base selection must not cancel independent uploads to Image 2, 3 or 4.
  const uploads = [useSelectionTask(mode), useSelectionTask(mode), useSelectionTask(mode)];
  const [errors, setErrors] = useState<Record<number, string>>({});

  function updateExtra(i: number, url: string) {
    setExtras((prev) => prev.map((value, index) => index === i ? url : value));
  }

  async function uploadImage(file: File, i = -1) {
    const owns = i < 0 ? beginBaseUpload() : uploads[i].begin();
    setErrors((prev) => ({ ...prev, [i]: "" }));
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("kind", "character");
      const res = await fetch("/api/media/upload", { method: "POST", body: form });
      if (!owns()) return;
      const json = await res.json();
      if (!owns()) return;
      if (!res.ok || !json.mediaUrl) throw new Error("Upload failed");
      if (i < 0) setBase(json.mediaUrl);
      else updateExtra(i, json.mediaUrl);
    } catch {
      if (owns()) setErrors((prev) => ({ ...prev, [i]: "Upload failed. Please try again." }));
    }
  }

  return (
    <>
      <div className={mode === "upscale" ? "cw-overwrite" : "cw-helper"}>
        {mode === "retouch"
          ? "Describe a new outfit. Keep the face, pose and location."
          : mode === "chat"
            ? "Describe the new setting or add a reference. Pose and clothes stay the same."
            : mode === "upscale"
              ? "Upscaling to 4K replaces the low-resolution file."
              : "Choose an image to remove its background."}
      </div>
      <div className="cw-edit-fields">
        <div className="rounded-xl border border-[#E2E5EE] p-3">
          <p className="text-[12px] font-semibold">Base image</p>
          {base ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={base} alt="" className="mt-2 aspect-[3/4] w-full rounded-lg object-cover" />
          ) : null}
          <p className="mt-2 text-[11px] font-semibold text-[#6B7280]">Library · @{name}</p>
          <label className="mt-2 flex w-full cursor-pointer justify-center rounded-lg bg-[#6035DB] py-3 text-[12px] font-semibold text-white">
            Upload image
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void uploadImage(f);
              }}
            />
          </label>
          {errors[-1] ? <p role="alert">{errors[-1]}</p> : null}
          {stills.length ? (
            <div className="mt-2 grid max-h-72 grid-cols-3 gap-1 overflow-auto">
              {stills.map((s) => (
                <button
                  key={s.slot}
                  type="button"
                  onClick={() => {
                    setBase(s.url);
                    setPickBase(false);
                  }}
                  className={cn("overflow-hidden rounded-md border", base === s.url ? "border-[#6035DB]" : "border-[#E5E7EB]")}
                  aria-label={s.label}
                  aria-pressed={base === s.url}
                  title={s.label}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={thumbSrc(s.url, 240)} alt="" className="aspect-square w-full object-cover" loading="lazy" decoding="async" />
                </button>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-[11px] text-[#9CA3AF]">No stills yet. Generate first, or upload.</p>
          )}
        </div>
        <div className="flex flex-col rounded-xl border border-[#E2E5EE] p-3">
          <label htmlFor="cw-note" className="text-[13px] font-semibold">Edit description</label>
          <textarea
            id="cw-note"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={6}
            maxLength={20000}
            placeholder={
              mode === "upscale"
                ? "Optional. Generate will 4K-upscale the base still and replace the low-res file."
                : mode === "retouch"
                  ? "A navy linen jacket with rolled sleeves."
                  : mode === "bg"
                    ? "Optional. Remove the background."
                    : "The new place. Pose and clothes stay."
            }
            className="mt-2 min-h-[130px] w-full flex-1 resize-y text-[14px] outline-none"
          />
          <p className="mt-2 text-right text-[12px] text-[#9CA3AF]">{prompt.length}/20000</p>
          {mode === "chat" || mode === "retouch" ? (
            <div className="mt-3 border-t border-[#E2E5EE] pt-3">
              <p className="text-[11px] font-semibold tracking-[0.14em] text-[#9CA3AF]">OPTIONAL REFERENCES</p>
              <p className="mt-0.5 text-[11px] leading-snug text-[#9CA3AF]">
                {mode === "retouch"
                  ? "Add up to three outfit references."
                  : "Add up to three references for the place, lighting or objects."}
              </p>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {[0, 1, 2].map((i) => {
                  const url = extras?.[i] || "";
                  return (
                    <div key={i} className="overflow-hidden rounded-lg border border-[#E2E5EE] bg-[#F1EFFF]/40">
                      {url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={thumbSrc(url, 240)} alt="" className="aspect-square w-full object-cover" />
                      ) : (
                        <div className="grid aspect-square place-items-center text-[11px] font-semibold text-[#9CA3AF]">
                          Image {i + 2}
                        </div>
                      )}
                      <div className="flex border-t border-[#E2E5EE]">
                        <label className="flex-1 cursor-pointer py-1.5 text-center text-[11px] font-semibold text-[#6035DB]">
                          Upload
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="sr-only"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              e.target.value = "";
                              if (f) void uploadImage(f, i);
                            }}
                          />
                        </label>
                        {errors[i] ? <p role="alert">{errors[i]}</p> : null}
                        {url ? (
                          <button
                            type="button"
                            onClick={() => {
                              uploads[i].invalidate();
                              setErrors((prev) => ({ ...prev, [i]: "" }));
                              updateExtra(i, "");
                            }}
                            className="px-2 text-[11px] text-[#9CA3AF]"
                          >
                            ×
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}

function FaceSwapPane({
  name,
  identity,
  base,
  setBase,
  setPickBase,
  library,
}: {
  name: string;
  identity: string | null;
  stills: { slot: string; url: string; label: string }[];
  base: string;
  setBase: (v: string) => void;
  extra: string;
  setExtra: (v: string) => void;
  pickBase: boolean;
  setPickBase: (v: boolean) => void;
  library: { id: string; name: string; identityUrl: string | null; thumbUrl?: string | null; poseUrl?: string | null }[];
}) {
  const [donorId, setDonorId] = useState("");
  const [donorName, setDonorName] = useState("");
  const [donorStills, setDonorStills] = useState<{ url: string; label: string }[]>([]);
  const [donorBusy, setDonorBusy] = useState(false);
  const [poseError, setPoseError] = useState("");
  const pose = useSelectionTask();

  function beginPose(id: string, label: string) {
    const owns = pose.begin();
    setBase("");
    setDonorStills([]);
    setDonorId(id);
    setDonorName(label);
    setDonorBusy(true);
    setPoseError("");
    setPickBase(false);
    return owns;
  }

  async function loadDonor(id: string, fallbackName: string, fallbackPose: string) {
    const owns = beginPose(id, fallbackName);
    try {
      const res = await fetch(`/api/characters/${id}`);
      if (!owns()) return;
      if (!res.ok) throw new Error("Donor unavailable");
      const row = await res.json();
      if (!owns()) return;
      if (row.id && row.id !== id) throw new Error("Unexpected donor");
      const seen = new Set<string>();
      const next: { url: string; label: string }[] = [];
      const push = (url?: string | null, label?: string) => {
        const u = (url || "").trim();
        if (!u || seen.has(u)) return;
        seen.add(u);
        next.push({ url: u, label: label || "Still" });
      };
      push(row.identityUrl, "Identity");
      for (const s of row.slots || []) push(s.url, s.label || s.key);
      for (const e of row.edits || []) push(e.url, "Edit");
      if (!next.length) throw new Error("No donor photos");
      setDonorStills(next);
      setDonorName(row.name || fallbackName);
      const pick = next.find((s) => s.url === fallbackPose) || next.find((s) => s.url !== row.identityUrl) || next[0];
      if (pick) setBase(pick.url);
    } catch {
      if (!owns()) return;
      setDonorStills(fallbackPose ? [{ url: fallbackPose, label: fallbackName }] : []);
      setPoseError(fallbackPose
        ? "Couldn't load donor photos. Select the saved photo below to use it, or choose another source."
        : "Couldn't load donor photos. Choose another source.");
    } finally {
      if (owns()) setDonorBusy(false);
    }
  }

  return (
    <>
      <div className="cw-lock-line">
        <div className="min-w-0 flex-1 text-[12px] text-[#34364C]">
          <strong>{identity ? "Locked face" : "Face reference needed"} · @{name}</strong><br />The selected photo supplies the pose and outfit.
        </div>
        {identity ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbSrc(identity, 96)} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" title={`FACE lock @${name}`} />
        ) : (
          <span className="shrink-0 text-[11px] text-[#34364C]">Need FACE lock</span>
        )}
      </div>
      <div className="cw-pose-grid">
        <div className="rounded-xl border border-[#E2E5EE] p-3">
          <p className="text-[12px] font-semibold">Choose a pose source</p>
          <p className="mt-0.5 text-[11px] text-[#6B7280]">Choose a character or upload a photo.</p>
          {library.length ? (
            <div className="mt-2 grid max-h-72 grid-cols-4 gap-1.5 overflow-auto">
              {library.map((c) => {
                const pose = c.poseUrl || c.identityUrl || c.thumbUrl || "";
                if (!pose) return null;
                return (
                  <button
                    key={c.id}
                    type="button"
                    title={c.name}
                    onClick={() => void loadDonor(c.id, c.name, pose)}
                    aria-pressed={donorId === c.id}
                    className={cn("overflow-hidden rounded-md border", donorId === c.id ? "border-[#6035DB]" : "border-[#E5E7EB]")}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={thumbSrc(c.thumbUrl || pose, 96)} alt="" className="aspect-square w-full object-cover" />
                    <p className="truncate px-0.5 py-0.5 text-center text-[10px] font-semibold">{c.name}</p>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="mt-2 text-[11px] text-[#9CA3AF]">Need another character with a still.</p>
          )}
          <label className="mt-2 flex w-full cursor-pointer justify-center rounded-lg border border-[#E5E7EB] py-2 text-[12px] font-semibold">
            Upload pose photo
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                e.target.value = "";
                const owns = beginPose("", "Upload");
                try {
                  const form = new FormData();
                  form.append("file", f);
                  form.append("kind", "character");
                  const res = await fetch("/api/media/upload", { method: "POST", body: form });
                  if (!owns()) return;
                  const json = await res.json();
                  if (!owns()) return;
                  if (!res.ok || !json.mediaUrl) throw new Error("Upload failed");
                  setDonorStills([{ url: json.mediaUrl, label: "Upload" }]);
                  setBase(json.mediaUrl);
                } catch {
                  if (owns()) setPoseError("Upload failed. Choose a pose or try again.");
                } finally {
                  if (owns()) setDonorBusy(false);
                }
              }}
            />
          </label>
        </div>
        <div className="rounded-xl border border-[#E2E5EE] p-3">
          <p className="text-[12px] font-semibold">Pose and outfit{donorName ? ` · ${donorName}` : ""}</p>
          <p className="mt-0.5 text-[11px] text-[#6B7280]">Select the photo to use with @{name}.</p>
          {poseError ? <p role="alert">{poseError}</p> : null}
          {base && base !== identity ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbSrc(base, 480)} alt="" className="mt-2 aspect-[3/4] w-full rounded-lg object-cover" />
          ) : (
            <div className="mt-2 grid aspect-[3/4] place-items-center rounded-lg border border-dashed border-[#E2E5EE] text-[12px] text-[#9CA3AF]">
              {donorBusy ? "Loading…" : donorId ? "Pick a still" : "Pick a character first"}
            </div>
          )}
          {donorStills.length ? (
            <div className="mt-2 grid max-h-64 grid-cols-4 gap-1 overflow-auto">
              {donorStills.map((s) => (
                <button
                  key={s.url}
                  type="button"
                  title={s.label}
                  onClick={() => {
                    pose.invalidate();
                    setPoseError("");
                    setBase(s.url);
                    setPickBase(false);
                  }}
                  aria-label={s.label}
                  aria-pressed={base === s.url}
                  className={cn("overflow-hidden rounded-md border", base === s.url ? "border-[#6035DB]" : "border-[#E5E7EB]")}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={thumbSrc(s.url, 160)} alt="" className="aspect-square w-full object-cover" loading="lazy" decoding="async" />
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}

function ProductPane({
  plates,
  framing,
  onFraming,
  stamp,
  products,
  setProducts,
  prompt,
  setPrompt,
}: {
  plates: Record<ProductFraming, string>;
  framing: ProductFraming;
  onFraming: (v: ProductFraming) => void;
  stamp?: string;
  products: string[];
  setProducts: (v: string[]) => void;
  prompt: string;
  setPrompt: (v: string) => void;
  tryOnEngines: { id: string; name: string; status: string; cloud?: boolean }[];
  tryOnEngineId: string;
  onTryOnEngine: (id: string) => void;
}) {
  const skuMax = MAX_PRODUCT_PHOTOS;
  const room = skuMax - products.length;
  const fileRef = useRef<HTMLInputElement>(null);
  const [skuCategory, setSkuCategory] = useState("");
  const [skuHint, setSkuHint] = useState("");
  const upload = useSelectionTask(products);
  function chooseProducts(next: string[]) {
    upload.invalidate();
    setSkuHint("");
    setProducts(selectProductUrls(products, next));
  }
  const baselines: { id: ProductFraming; label: string }[] = [
    { id: "headshot", label: "Headshot" },
    { id: "three_quarter", label: "3/4" },
    { id: "full", label: "Full body" },
  ];
  function openUpload() {
    if (!skuCategory) {
      setSkuHint("Pick a category first.");
      return;
    }
    // Opening a new picker supersedes the old batch even if the user cancels.
    upload.invalidate();
    setSkuHint("");
    fileRef.current?.click();
  }
  async function addFiles(files: File[]) {
    if (!skuCategory) {
      setSkuHint("Pick a category first.");
      return;
    }
    const owns = upload.begin();
    setSkuHint("");
    const result = await uploadProductFiles(products, files, owns, async (file) => {
      const form = new FormData();
      form.append("file", file);
      form.append("kind", "product");
      form.append("category", skuCategory);
      const res = await fetch("/api/media/upload", { method: "POST", body: form });
      if (!owns()) return {};
      const json = await res.json();
      if (!res.ok || !json.mediaUrl) return { error: json.error || "Upload failed." };
      return { mediaUrl: json.mediaUrl };
    });
    if (!result || !owns()) return;
    if (result.products !== products) setProducts(result.products);
    setSkuHint(result.hint);
  }
  return (
    <div className="cw-try">
      <div className="cw-frame-row">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold text-[#111827]">Choose framing</p>
          <p className="text-[11px] text-[#9CA3AF]">From the image set</p>
        </div>
        <div className="flex gap-1.5">
          {baselines.map((b) => {
            const url = plates[b.id];
            const on = framing === b.id;
            return (
              <button
                key={b.id}
                type="button"
                disabled={!url}
                aria-pressed={on}
                title={url ? b.label : "Create the missing photo in Image set"}
                onClick={() => onFraming(b.id)}
                className={cn(
                  "cw-frame shrink-0 overflow-hidden rounded-lg border text-center",
                  on ? "border-[#6035DB]" : "border-[#E5E7EB]",
                  !url && "opacity-40",
                )}
              >
                {url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={thumbSrc(url, 160, stamp)} alt="" className="aspect-[3/4] w-full object-cover" />
                ) : (
                  <div className="grid aspect-[3/4] place-items-center bg-[#F9FAFB] text-[8px] leading-tight text-[#9CA3AF]">—</div>
                )}
                <p className={cn("px-0.5 py-0.5 text-[12px] font-semibold leading-none", on ? "text-[#6035DB]" : "text-[#6B7280]")}>
                  {b.label}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-xl border border-[#E6E8EE] bg-white p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[13px] font-semibold text-[#111827]">Product photos · {products.length}/{skuMax}</p>
            <p className="text-[11px] text-[#9CA3AF]">First photo is primary. Select from the catalog or upload by category.</p>
          </div>
          {room > 0 ? (
            <div className="flex items-center gap-2">
              <select
                value={skuCategory}
                onChange={(e) => {
                  upload.invalidate();
                  setSkuCategory(e.target.value);
                  if (e.target.value) setSkuHint("");
                }}
                aria-label="SKU category"
                className="h-7 rounded-lg border border-[#E5E7EB] bg-white px-2 text-[11px] font-semibold text-[#111827] outline-none focus:border-[#C4C9D4]"
              >
                <option value="">Category</option>
                {PRODUCT_CATEGORIES.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
              <button type="button" onClick={openUpload} className="text-[11px] font-semibold text-[#6035DB]">
                {products.length ? "Add view" : "Upload"}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  e.target.value = "";
                  if (files.length) void addFiles(files);
                  else upload.invalidate();
                }}
              />
            </div>
          ) : (
            <span className="text-[10px] text-[#9CA3AF]">Full</span>
          )}
        </div>
        {skuHint ? <p className="mt-1 text-[11px] font-medium text-[#6035DB]">{skuHint}</p> : null}
        <div className="mt-1.5 grid w-full grid-cols-3 gap-1.5 sm:max-w-[48rem] sm:grid-cols-6">
          {Array.from({ length: skuMax }, (_, i) => (
            <div key={i} className="relative">
              {products[i] ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={products[i]} alt="" className="aspect-square w-full rounded-lg bg-[#F9FAFB] object-contain" />
                  <button
                    type="button"
                    aria-label={`Remove product photo ${i + 1}`}
                    onClick={() => chooseProducts(products.filter((_, j) => j !== i))}
                    className="absolute right-0.5 top-0.5 rounded-full bg-white/90 px-1 text-[10px] font-semibold text-[#6B7280]"
                  >
                    ×
                  </button>
                </>
              ) : (
                <div className="grid aspect-square place-items-center rounded-lg border border-dashed border-[#E5E7EB] text-[10px] text-[#D1D5DB]">
                  {i + 1}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <ProductPicker
        values={products}
        max={skuMax}
        reloadKey={products.join("|")}
        onPick={(url) => {
          if (products.includes(url)) chooseProducts(products.filter((u) => u !== url));
          else if (products.length < skuMax) chooseProducts([...products, url]);
        }}
      />

      <input
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        aria-label="Styling notes"
        placeholder="Optional styling notes"
        className="w-full rounded-lg border border-[#E5E7EB] px-3 py-1.5 text-[13px] outline-none"
      />
    </div>
  );
}


