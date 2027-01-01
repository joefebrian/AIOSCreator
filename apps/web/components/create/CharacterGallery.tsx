"use client";

import Link from "next/link";
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AFFILIATE_DISCLOSURE } from "@/lib/affiliate-skill";
import { cn } from "@/lib/cn";
import type { Character } from "@/lib/character-types";
import { isProductMediaUrl } from "@/lib/media-kind";
import { originalSrc, thumbSrc } from "@/lib/media-url";

export type GalleryJob = {
  id: string;
  kind?: string;
  status?: string;
  mediaUrl?: string;
  model?: string;
  provider?: string;
  input?: string;
  createdAt?: string;
  upscaled?: boolean;
  characterId?: string;
};

export type GalleryItem = {
  revision?: string;
  id: string;
  kind: "image" | "video";
  url: string;
  url4k?: string;
  label: string;
  prompt: string;
  model?: string;
  modelName?: string;
  provider?: string;
  createdAt?: string;
  slot?: string;
  upscaled: boolean;
};

// Empty segments stay empty, including on browsers that supply a display date
// for an unset native picker. A complete draft uses local YYYY-MM-DDTHH:mm.
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const timeFieldClass = "h-8 min-w-0 flex-1 rounded-lg border border-[#E5E7EB] px-1 py-1.5 text-[12px] font-normal text-[#111827]";

function localSchedule(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const date = new Date(value);
  const [year, month, day, hour, minute] = value.split(/[-T:]/).map(Number);
  // Reject rollover (e.g. 31 April) and skipped local times at DST transitions.
  if (!year || date.getFullYear() !== year || date.getMonth() + 1 !== month ||
      date.getDate() !== day || date.getHours() !== hour || date.getMinutes() !== minute) return null;
  return date;
}

type PublishDraft = {
  version: number;
  platform: string;
  accountId: string;
  accountKey: string;
  boardId: string | null;
  boardName: string;
  when: string;
  caption: string;
  commercial: boolean;
  disclosure: string;
};

// Approval and request state must never be part of a restored draft.
const emptyDraft: PublishDraft = {
  version: 0, platform: "", accountId: "", accountKey: "", boardId: "", boardName: "", when: "", caption: "",
  commercial: true, disclosure: AFFILIATE_DISCLOSURE,
};

type PublishLogin = {
  id: string;
  platform: string;
  accountName: string;
  handle?: string;
  platformUserId?: string;
  targetKey?: string;
  hasToken: boolean;
  status?: string;
};

function accountKey(login: PublishLogin) {
  return JSON.stringify([
    login.id, login.platform, login.platformUserId, login.targetKey, login.accountName, login.handle, login.status, login.hasToken,
  ]);
}

function accountFields(login: PublishLogin) {
  return { platform: login.platform, accountId: login.id, accountKey: accountKey(login), boardId: "", boardName: "" };
}

type PublishBoard = { id: string; name: string };

type PublishAttempt = {
  id: number;
  draft: PublishDraft;
  body: string;
  approval: "approved" | "pending";
  status: "saving" | "saved" | "rejected" | "unknown";
  error?: string;
};

const noBoard = { boardId: "", boardName: "" };
const noAccount = { accountId: "", accountKey: "", ...noBoard };

function revise(draft: PublishDraft, patch: Partial<PublishDraft>): PublishDraft {
  return { ...draft, ...patch, version: draft.version + 1 };
}

async function loadAccounts(): Promise<PublishLogin[]> {
  const res = await fetch("/api/distribute/accounts", { cache: "no-store" });
  if (!res.ok) throw new Error("Login lookup failed");
  const json = await res.json();
  if (json.error || !Array.isArray(json.accounts)) throw new Error("Invalid login list");
  return json.accounts.filter((a: PublishLogin) =>
    a.id && a.platform && typeof a.targetKey === "string" && a.targetKey && typeof a.hasToken === "boolean" && (a.status === undefined || a.status === "active"));
}

async function loadBoards(accountId: string): Promise<PublishBoard[]> {
  const res = await fetch(`/api/distribute/boards?accountId=${encodeURIComponent(accountId)}`, { cache: "no-store" });
  if (!res.ok) throw new Error("Board lookup failed");
  const json = await res.json();
  if (json.error || !Array.isArray(json.boards)) throw new Error("Invalid board list");
  return json.boards.filter((b: PublishBoard) => b.id && b.name);
}

function matchesBoard(row: PublishBoard, draft: PublishDraft) {
  return row.id === draft.boardId && row.name === draft.boardName;
}

const PLATFORM_LABEL: Record<string, string> = {
  pinterest: "Pinterest",
  youtube: "YouTube",
  tiktok: "TikTok",
  instagram: "Instagram",
  threads: "Threads",
  x: "X",
};

function publishMode(platform: string, hasToken: boolean, video: boolean) {
  if (platform === "tiktok") return "inbox";
  if ((platform === "youtube" && !video) || (platform === "pinterest" && video)) return "export";
  if (platform === "instagram" || platform === "threads") return "export";
  return hasToken ? "direct" : "export";
}

type Board = "generation" | "inspiration";
type Tab = "image" | "video" | "4k-image" | "4k-video";

const TABS: { id: Tab; label: string }[] = [
  { id: "image", label: "Image" },
  { id: "video", label: "Video" },
  { id: "4k-image", label: "4K Image" },
  { id: "4k-video", label: "4K Video" },
];

function jobPrompt(input?: string) {
  if (!input) return "";
  return input.split(" | ")[0]?.trim() || input;
}

function engineKey(model?: string) {
  return (model || "").replace(/-(ref|body)$/i, "");
}

function displayModel(model: string | undefined, engineNames: Record<string, string>) {
  const id = engineKey(model);
  return (id && engineNames[id]) || model;
}

export function CharacterGallery({
  character,
  jobs,
  engineNames,
  busy,
  gpuBusy,
  onUpscale,
  onUpscaleVideo,
  onDeleteMedia,
  onToggleInspiration,
  onUseAsReference,
  referenceLabel = "Use as ref",
  referenceAlways = false,
  focusKind,
  sharedInspiration,
}: {
  character: Character;
  jobs: GalleryJob[];
  engineNames: Record<string, string>;
  busy: string;
  gpuBusy: boolean;
  onUpscale: (slot: string) => void;
  onUpscaleVideo?: (mediaUrl: string) => void;
  onDeleteMedia?: (url: string, item: GalleryItem) => void;
  onToggleInspiration?: (item: GalleryItem) => void;
  onUseAsReference?: (item: GalleryItem, file: string) => void;
  referenceLabel?: string;
  referenceAlways?: boolean;
  focusKind?: "image" | "video";
  sharedInspiration?: Character["inspiration"];
}) {
  const [board, setBoard] = useState<Board>("generation");
  // A new tool can request a different media kind. Preserve manual tab
  // choices on ordinary re-renders and keep the rest of the Gallery mounted.
  const [active, setActive] = useState<{ focus: typeof focusKind; tab: Tab }>({
    focus: focusKind, tab: focusKind ?? "image",
  });
  const tab = active.focus === focusKind ? active.tab : focusKind ?? active.tab;
  if (active.focus !== focusKind) setActive({ focus: focusKind, tab });
  const pins = useMemo(() => sharedInspiration ?? character.inspiration ?? [], [sharedInspiration, character.inspiration]);
  const pinnedUrls = useMemo(() => new Set(pins.map((p) => p.url)), [pins]);
  const generated = useMemo(() => buildItems(character, jobs, engineNames), [character, jobs, engineNames]);
  const inspired = useMemo(
    () =>
      pins.map((p) => ({
        id: `insp-${p.url}`,
        kind: p.kind,
        url: p.url,
        label: p.label || "Inspiration",
        prompt: "",
        createdAt: p.addedAt,
        revision: p.addedAt,
        upscaled: false,
      })) satisfies GalleryItem[],
    [pins],
  );
  const items: GalleryItem[] = board === "inspiration" ? inspired : generated;
  const visible = board === "inspiration" ? items : items.filter((item) => inTab(item, tab));
  const counts = {
    image: items.filter((i) => inTab(i, "image")).length,
    video: items.filter((i) => inTab(i, "video")).length,
    "4k-image": items.filter((i) => inTab(i, "4k-image")).length,
    "4k-video": items.filter((i) => inTab(i, "4k-video")).length,
  };

  // A slot can be regenerated in place. Never use a saved GalleryItem as
  // evidence that its file and generation are still in the current gallery.
  const [selection, setSelection] = useState("");
  const assetKey = (item: GalleryItem) => JSON.stringify([
    character.id, board, item.kind, item.id, item.revision, item.url, tab, tabFile(item, tab),
  ]);
  const resolveSelection = () => selection ? visible.find((item) => assetKey(item) === selection) : undefined;
  const preview = resolveSelection();
  if (selection && !preview) setSelection("");
  const viewer = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const galleryHeading = useRef<HTMLHeadingElement>(null);
  // Safari and programmatic activations can leave activeElement on the body.
  // Keep the actual trigger across re-renders and restore it after unmount.
  const openAsset = preview ? selection : "";
  useLayoutEffect(() => {
    if (!openAsset) {
      const button = opener.current;
      if (!button) return;
      opener.current = null;
      const target = button.isConnected && !button.disabled ? button : galleryHeading.current;
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "nearest", inline: "nearest" });
      return;
    }
    const dialog = viewer.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    // Key events outside an embedded workspace never reach the dialog.
    // Leave in-dialog Escape to the browser and respect any higher modal.
    const doc = dialog.ownerDocument;
    const host = doc.defaultView?.frameElement?.ownerDocument;
    function onOutsideEscape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing || event.repeat ||
          event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (!dialog?.open || !dialog.isConnected) return;
      if (event.currentTarget === doc && dialog.contains(event.target as Node)) return;
      if (host?.querySelector("dialog:modal") || doc.querySelectorAll("dialog:modal").length !== 1) return;
      event.preventDefault();
      // Reuse onCancel, including its draft handling and focus restoration.
      if (typeof dialog.requestClose === "function") dialog.requestClose();
      else dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
    }
    doc.addEventListener("keydown", onOutsideEscape);
    host?.addEventListener("keydown", onOutsideEscape);
    return () => {
      doc.removeEventListener("keydown", onOutsideEscape);
      host?.removeEventListener("keydown", onOutsideEscape);
      if (dialog.open) dialog.close();
    };
  }, [openAsset]);
  const [copied, setCopied] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [choosingTime, setChoosingTime] = useState(false);
  const timeInput = useRef<HTMLSelectElement>(null);
  useLayoutEffect(() => {
    if (choosingTime) timeInput.current?.focus();
  }, [choosingTime]);
  const [logins, setLogins] = useState<PublishLogin[]>([]);
  const [drafts, setDrafts] = useState<Record<string, PublishDraft>>({});
  const draftKey = preview ? selection : "";
  const fields = drafts[draftKey] ?? emptyDraft;
  const { caption, when, commercial, disclosure } = fields;
  const [boards, setBoards] = useState<PublishBoard[]>([]);
  const [boardsNote, setBoardsNote] = useState("");
  const [accountNote, setAccountNote] = useState("");
  const [approvedTarget, setApprovedTarget] = useState("");
  const [captionBusy, setCaptionBusy] = useState(false);
  const [publishError, setPublishError] = useState("");
  const [checking, setChecking] = useState(false);

  // A submitted request outlives its dialog. Keep each receipt with the
  // exact draft that was sent, in component memory only.
  const [attempts, setAttempts] = useState<Record<string, PublishAttempt[]>>({});
  const nextId = useRef(0);
  const posting = useRef(new Set<string>());
  const history = attempts[draftKey] ?? [];
  const last = history.at(-1);
  const result = last?.draft.version === fields.version ? last : undefined;
  const unknown = history.filter((entry) => entry.status === "unknown");
  const publishBusy = checking || last?.status === "saving";

  // Only preflight and Revamp depend on the currently open form.
  const operation = useRef<symbol | null>(null);

  useLayoutEffect(() => () => { operation.current = null; }, [draftKey, publishOpen]);

  function resetPublishFeedback() {
    operation.current = null;
    setCaptionBusy(false);
    setApprovedTarget("");
    setChecking(false);
    setPublishError("");
  }

  function resetDestination() {
    setBoards([]);
    setBoardsNote("");
  }

  function resetAccounts() {
    setLogins([]);
    setAccountNote("");
    resetDestination();
  }

  function setPreview(item: GalleryItem | null) {
    resetPublishFeedback();
    resetAccounts();
    setCopied(false);
    setChoosingTime(false);
    setSelection(item ? assetKey(item) : "");
  }

  function updateDraft(patch: Partial<PublishDraft>) {
    resetPublishFeedback();
    setDrafts((prev) => ({ ...prev, [draftKey]: revise(prev[draftKey] ?? emptyDraft, patch) }));
  }

  // Revalidate destinations on every open. Remember even the first default
  // so a missing login or board cannot silently redirect a restored draft.
  useLayoutEffect(() => {
    if (!draftKey || !publishOpen) return;
    let stop = false;
    void loadAccounts().then((rows) => {
      if (stop) return;
      setLogins(rows);
      const preferred = rows.find((a) => a.platform === "pinterest" && a.hasToken) || rows.find((a) => a.hasToken) || rows[0];
      if (!preferred) setAccountNote("No active login. Connect an account in Distribute.");
      setDrafts((prev) => {
        const current = prev[draftKey];
        if (current) {
          if (!current.accountId || rows.some((a) => accountKey(a) === current.accountKey)) return prev;
          return { ...prev, [draftKey]: revise(current, noAccount) };
        }
        if (!preferred) return prev;
        // Only a brand-new draft may take the first board automatically.
        return { ...prev, [draftKey]: { ...emptyDraft, ...accountFields(preferred), boardId: null } };
      });
    }).catch(() => {
      if (stop) return;
      setAccountNote("Could not load logins. Reopen Add to publish to check again.");
      setDrafts((prev) => prev[draftKey]?.accountId
        ? { ...prev, [draftKey]: revise(prev[draftKey], noAccount) } : prev);
    });
    return () => { stop = true; };
  }, [publishOpen, draftKey]);

  const platform = fields.platform || "pinterest";
  const platformLogins = logins.filter((a) => a.platform === platform);
  const login = platformLogins.find((a) => a.id === fields.accountId && accountKey(a) === fields.accountKey);
  const platforms = [...new Set(logins.map((a) => a.platform))];
  const boardId = boards.find((b) => matchesBoard(b, fields))?.id || "";
  const requiresBoard = platform === "pinterest" && preview?.kind === "image" && !!login?.hasToken;
  const destinationReady = !!login?.targetKey && (!requiresBoard || !!boardId);

  useLayoutEffect(() => {
    if (!publishOpen || !requiresBoard || !login) return;
    let stop = false;
    void loadBoards(login.id).then((rows) => {
      if (stop) return;
      setBoards(rows);
      if (!rows.length) setBoardsNote("This login has no board yet.");
      setDrafts((prev) => {
        const current = prev[draftKey];
        if (!current || current.accountKey !== accountKey(login)) return prev;
        if (current.boardId === null && rows.length) {
          return { ...prev, [draftKey]: revise(current, { boardId: rows[0].id, boardName: rows[0].name }) };
        }
        if (current.boardId === "" || rows.some((b) => matchesBoard(b, current))) return prev;
        return { ...prev, [draftKey]: revise(current, noBoard) };
      });
    }).catch(() => {
      if (stop) return;
      setBoardsNote("Could not load boards. Reopen Add to publish to check again.");
      setDrafts((prev) => {
        const current = prev[draftKey];
        if (!current || current.accountKey !== accountKey(login)) return prev;
        return { ...prev, [draftKey]: revise(current, noBoard) };
      });
    });
    return () => { stop = true; };
  }, [publishOpen, draftKey, requiresBoard, login]);

  function pickPlatform(next: string) {
    if (next === platform) return;
    resetDestination();
    updateDraft({ ...noAccount, platform: next });
  }

  const video = preview?.kind === "video";
  const scheduled = localSchedule(when);
  const validTime = !when || !!scheduled;
  const [year = "", month = "", day = "", hour = "", minute = ""] = when.split(/[-T:]/);
  const parts = { year, month, day, hour, minute };
  function changeTime(part: keyof typeof parts, value: string) {
    const next = { ...parts, [part]: value };
    const time = `${next.year}-${next.month}-${next.day}T${next.hour}:${next.minute}`;
    updateDraft({ when: Object.values(next).some(Boolean) ? time : "" });
  }
  function timeSelect(part: "day" | "month" | "hour" | "minute", label: string, hint: string, count: number) {
    const offset = part === "month" || part === "day" ? 1 : 0;
    return (
      <select
        ref={part === "day" ? timeInput : undefined}
        aria-label={label}
        value={parts[part]}
        onChange={(e) => changeTime(part, e.target.value)}
        className={timeFieldClass}
      >
        <option value="">{hint}</option>
        {Array.from({ length: count }, (_, i) => {
          const value = String(i + offset).padStart(2, "0");
          return <option key={value} value={value}>{part === "month" ? months[i] : value}</option>;
        })}
      </select>
    );
  }
  const payload = login && preview ? {
    accountIds: [login.id],
    targets: [{ accountId: login.id, targetKey: login.targetKey }],
    characterId: character.id,
    mediaUrl: tabFile(preview, tab),
    mediaType: video ? "video" : "image",
    caption: caption.trim(),
    commercial,
    disclosure: commercial ? disclosure.trim() : "",
    boardId: login.platform === "pinterest" && !video ? boardId : undefined,
    mode: publishMode(login.platform, login.hasToken, video),
    approval: "pending",
    scheduledAt: scheduled?.toISOString(),
  } : null;
  const target = JSON.stringify([draftKey, fields.accountKey, fields.boardName, { ...payload, approval: "approved" }]);
  const approve = destinationReady && approvedTarget === target;
  const canSubmit = destinationReady && validTime && !publishBusy && !captionBusy && !(approve && commercial && !disclosure.trim());

  async function addToPublish() {
    if (!payload || !canSubmit || operation.current || posting.current.has(draftKey) || !preview || !login) return;
    const currentAsset = () => board === "generation"
      ? buildItems(character, jobs, engineNames).some((item) => inTab(item, tab) && assetKey(item) === selection)
      : pins.some((pin) => pin.url === preview.url && pin.addedAt === preview.revision && pin.kind === preview.kind);
    if (!currentAsset()) {
      setPreview(null);
      return;
    }

    // Claim the click before awaiting either lookup. Editing the form,
    // switching assets or closing the dialog cancels this intent only.
    const token = Symbol();
    operation.current = token;
    setApprovedTarget("");
    setChecking(true);
    setPublishError("");
    const owns = () => operation.current === token && currentAsset();
    function verifyAccount(accounts: PublishLogin[]) {
      const matches = accounts.filter((a) => a.id === fields.accountId);
      if (matches.length === 1 && accountKey(matches[0]) === fields.accountKey) return true;
      resetDestination();
      setLogins(accounts);
      updateDraft(noAccount);
      setAccountNote("Login changed or unavailable. Choose a login again.");
      return false;
    }
    let checkingBoard = false;
    try {
      const accounts = await loadAccounts();
      if (!owns() || !verifyAccount(accounts)) return;
      if (requiresBoard) {
        checkingBoard = true;
        const choices = await loadBoards(login.id);
        if (!owns()) return;
        if (!choices.some((b) => matchesBoard(b, fields))) {
          setBoards(choices);
          updateDraft(noBoard);
          setBoardsNote("Board changed or unavailable. Choose a board again.");
          return;
        }
        checkingBoard = false;
      }
      // A delayed response can describe a login that has since been replaced.
      // Start this independent read only after the previous checks have settled.
      // No await between verifying the final snapshot and dispatching the POST.
      const confirmed = await loadAccounts();
      if (!owns() || !verifyAccount(confirmed)) return;
    } catch {
      if (!owns()) return;
      if (checkingBoard) {
        resetDestination();
        updateDraft(noBoard);
        setBoardsNote("Could not verify boards. Reopen Add to publish and choose a board.");
      } else {
        resetAccounts();
        updateDraft(noAccount);
        setAccountNote("Could not verify logins. Reopen Add to publish and choose a login.");
      }
      return;
    } finally {
      if (operation.current === token) {
        operation.current = null;
        setChecking(false);
      }
    }

    // From here the POST belongs to the original asset and draft version.
    const approval = approve ? "approved" : "pending";
    const attempt: PublishAttempt = {
      id: ++nextId.current,
      draft: fields,
      body: JSON.stringify({ ...payload, approval }),
      approval,
      status: "saving",
    };
    posting.current.add(draftKey);
    setAttempts((prev) => ({ ...prev, [draftKey]: [...(prev[draftKey] ?? []), attempt] }));

    function finish(status: PublishAttempt["status"], error?: string) {
      setAttempts((prev) => ({
        ...prev,
        [draftKey]: prev[draftKey].map((entry) => entry.id === attempt.id ? { ...entry, status, error } : entry),
      }));
    }

    try {
      const res = await fetch("/api/distribute/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: attempt.body,
      });
      if (res.status >= 400 && res.status < 500 && res.status !== 408) {
        const rejection = await res.json().catch(() => null);
        if (rejection?.code === "TARGET_CHANGED") {
          // Only invalidate the exact login used by this attempt. A later edit
          // or another asset must keep its own draft and selected destination.
          setDrafts(prev => {
            const current = prev[draftKey];
            if (current?.accountKey !== fields.accountKey) return prev;
            return { ...prev, [draftKey]: revise(current, noAccount) };
          });
          setLogins(prev => prev.filter(item => accountKey(item) !== fields.accountKey));
        }
        finish("rejected", typeof rejection?.error === "string" && rejection.error || "Could not add");
        return;
      }
      const json = await res.json();
      const id = json?.post?.id || json?.posts?.[0]?.id;
      if (!res.ok || json?.ok === false || typeof id !== "string" || !id.trim()) throw new Error();
      finish("saved");
      setDrafts((prev) => {
        const current = prev[draftKey];
        if (!current || current.version !== attempt.draft.version) return prev;
        return { ...prev, [draftKey]: { ...current, caption: "" } };
      });
    } catch {
      finish("unknown");
    } finally {
      posting.current.delete(draftKey);
    }
  }

  async function revampCaption() {
    if (!preview || publishBusy || operation.current) return;
    const draft = caption.trim();
    const prompt = preview.prompt?.trim() || "";
    if (!draft && !prompt) {
      setPublishError("Write a caption, or open a still that has a prompt.");
      return;
    }
    const token = Symbol();
    operation.current = token;
    setApprovedTarget("");
    setCaptionBusy(true);
    setPublishError("");
    try {
      const res = await fetch("/api/distribute/caption", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platform,
          characterName: character.name,
          caption: draft,
          prompt,
        }),
      });
      const json = await res.json();
      if (operation.current !== token) return;
      if (!res.ok) throw new Error(json.error || "Could not revamp");
      if (!json.caption) throw new Error("Empty caption");
      updateDraft({ caption: json.caption });
    } catch (err) {
      if (operation.current === token) setPublishError(err instanceof Error ? err.message : String(err));
    } finally {
      if (operation.current === token) {
        operation.current = null;
        setCaptionBusy(false);
      }
    }
  }

  async function copyPrompt() {
    const text = preview?.prompt?.trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  const empty = visible.length === 0;

  return (
    <div className="cw-gallery border-t border-[#E5E7EB] px-4 py-5">
      <div className="flex flex-wrap items-end justify-center gap-4 text-[13px] font-semibold">
        <h2 ref={galleryHeading} tabIndex={-1} className="mr-auto text-[15px] font-semibold">Gallery</h2>
        <button
          type="button"
          aria-pressed={board === "generation"}
          onClick={() => setBoard("generation")}
          className={board === "generation" ? "border-b-2 border-[#111827] pb-1" : "pb-1 text-[#9CA3AF]"}
        >
          Generation
        </button>
        <button
          type="button"
          aria-pressed={board === "inspiration"}
          onClick={() => setBoard("inspiration")}
          className={board === "inspiration" ? "border-b-2 border-[#111827] pb-1" : "pb-1 text-[#9CA3AF]"}
        >
          Inspiration {pins.length ? pins.length : ""}
        </button>
      </div>
      <div className="mt-3 flex flex-wrap justify-center gap-1.5 text-[11px]">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={tab === t.id}
            onClick={() => setActive({ focus: focusKind, tab: t.id })}
            className={cn(
              "rounded-full px-2.5 py-0.5 font-semibold",
              tab === t.id ? "bg-[#111827] text-white" : "bg-[#F3F4F8] text-[#6B7280]",
            )}
          >
            {t.label} {counts[t.id]}
          </button>
        ))}
      </div>

      {empty ? (
        <p className="mt-6 text-center text-[13px] text-[#9CA3AF]">
          {board === "inspiration"
            ? "Pin a generation to this board. Pose and lighting only — not a second identity."
            : items.length === 0
              ? "It looks like this model is new for you. Let’s try it out!"
              : tab.startsWith("4k")
                ? "No 4K file for this character yet."
                : "Nothing in this tab yet."}
        </p>
      ) : (
        <div className="cw-gallery-grid mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {visible.map((item) => {
            const show4k = tab.startsWith("4k");
            const file = show4k ? item.url4k || item.url : item.url;
            const src = item.kind === "video" ? file : thumbSrc(file, 400);
            const neverUpscaled = !has4k(item);
            const upscaling = busy === `upscale-${item.slot}` || busy === `upscale-${item.id}`;
            return (
              <div
                key={`${item.id}-${tab}`}
                className="group relative cursor-pointer overflow-hidden rounded-xl bg-[#F3F4F8] text-left"
              >
                <button type="button" className="absolute inset-0 z-[1] rounded-xl focus-visible:outline-offset-[-3px]"
                  aria-label={`Preview ${item.label}`} style={{ outlineOffset: -3 }}
                  onClick={(event) => {
                    opener.current = event.currentTarget;
                    setPreview(item);
                  }} />
                {item.kind === "video" ? (
                  <video src={src} className="aspect-[3/4] w-full object-cover" muted playsInline preload="metadata" />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={src} alt={item.label} loading="lazy" decoding="async" className="aspect-[3/4] w-full object-cover" />
                )}
                <div className="absolute right-1.5 top-1.5 z-10 flex flex-row-reverse gap-1">
                  {onToggleInspiration ? (
                    <IconBtn
                      title={pinnedUrls.has(item.url) ? "Remove from Inspiration" : "Add to Inspiration"}
                      onClick={() => onToggleInspiration(item)}
                    >
                      <PinGlyph filled={pinnedUrls.has(item.url)} />
                    </IconBtn>
                  ) : null}
                  {onDeleteMedia && board === "generation" ? (
                    <IconBtn
                      title="Delete"
                      onClick={() => onDeleteMedia(item.url, item)}
                    >
                      <TrashGlyph />
                    </IconBtn>
                  ) : null}
                  {neverUpscaled ? (
                    <IconBtn
                      title="Upscale to 4K"
                      disabled={gpuBusy || upscaling}
                      onClick={() => {
                        if (item.kind === "video") onUpscaleVideo?.(item.url);
                        else if (item.slot) onUpscale(item.slot);
                      }}
                    >
                      {upscaling ? "…" : <FourKGlyph />}
                    </IconBtn>
                  ) : null}
                  <a
                    href={originalSrc(file, true)}
                    download
                    title="Download original"
                    onClick={(e) => e.stopPropagation()}
                    className={downloadClass()}
                  >
                    <DownloadGlyph />
                  </a>
                </div>
                {onUseAsReference && item.kind === "image" ? (
                  <button
                    type="button"
                    data-cw-reference=""
                    title={referenceLabel === "Add" ? "Use as first frame" : referenceLabel}
                    className={cn(
                      "absolute bottom-1.5 left-1.5 z-10 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-black",
                      referenceAlways || board === "inspiration" ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100",
                    )}
                    onClick={(e) => {
                      e.stopPropagation();
                      onUseAsReference(item, file);
                    }}
                  >
                    {referenceLabel}
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {preview ? (
        <dialog
          ref={viewer}
          aria-label={preview.label}
          className="m-auto w-full max-w-[min(1400px,96vw)] overflow-visible rounded-2xl bg-transparent p-0 backdrop:bg-black/55"
          onCancel={(event) => {
            event.preventDefault();
            setPreview(null);
          }}
          onClick={(e) => { if (e.target === e.currentTarget) setPreview(null); }}
        >
          <div
            className="max-h-[92vh] w-full max-w-[min(1400px,96vw)] overflow-auto rounded-2xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="grid gap-0 md:grid-cols-[minmax(0,1.1fr)_minmax(280px,0.9fr)]">
              <div className="bg-[#111827]">
                {preview.kind === "video" ? (
                  <video src={originalSrc(tabFile(preview, tab))} className="max-h-[80vh] w-full object-contain" controls autoPlay />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={originalSrc(tabFile(preview, tab))} alt={preview.label} className="max-h-[80vh] w-full object-contain" />
                )}
              </div>
              <div className="p-4 text-[13px]">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-[15px] font-semibold text-[#111827]">{preview.label}</h3>
                  <button type="button" className="text-[12px] text-[#6B7280]" onClick={() => setPreview(null)}>
                    Close
                  </button>
                </div>
                <dl className="mt-3 space-y-2 text-[12px]">
                  <Row k="Type" v={preview.kind === "video" ? "Video" : "Image"} />
                  <Row k="Character" v={character.name} />
                  <Row k="Model" v={preview.modelName || preview.model || "—"} />
                  {preview.model && preview.modelName ? <Row k="Engine id" v={preview.model} /> : null}
                  <Row k="Provider" v={preview.provider || "—"} />
                  <Row k="Created" v={preview.createdAt ? new Date(preview.createdAt).toLocaleString() : "—"} />
                  <Row k="File" v={tabFile(preview, tab)} />
                  <Row k="4K" v={has4k(preview) ? "Yes" : "No"} />
                </dl>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B7280]">Prompt</p>
                  <button
                    type="button"
                    disabled={!preview.prompt?.trim()}
                    onClick={() => void copyPrompt()}
                    className="text-[11px] font-semibold text-[#E11D48] disabled:text-[#D1D5DB]"
                  >
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
                <p className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-[#F3F4F8] p-2 text-[12px] leading-5 text-[#111827]">
                  {preview.prompt || "—"}
                </p>
                <div className="mt-4 flex flex-row-reverse justify-end gap-1">
                  {onUseAsReference && preview.kind === "image" ? (
                    <IconBtn
                      title={referenceLabel === "Add" ? "Use as first frame" : referenceLabel}
                      onClick={() => onUseAsReference(preview, tabFile(preview, tab))}
                    >
                      <span className="px-0.5 text-[9px] font-bold">{referenceAlways ? "ADD" : "REF"}</span>
                    </IconBtn>
                  ) : null}
                  {onToggleInspiration ? (
                    <IconBtn
                      title={pinnedUrls.has(preview.url) ? "Remove from Inspiration" : "Add to Inspiration"}
                      onClick={() => onToggleInspiration(preview)}
                    >
                      <PinGlyph filled={pinnedUrls.has(preview.url)} />
                    </IconBtn>
                  ) : null}
                  {onDeleteMedia && board === "generation" ? (
                    <IconBtn
                      title="Delete"
                      onClick={() => {
                        onDeleteMedia(preview.url, preview);
                        setPreview(null);
                      }}
                    >
                      <TrashGlyph />
                    </IconBtn>
                  ) : null}
                  {!has4k(preview) ? (
                    <IconBtn
                      title="Upscale to 4K"
                      disabled={gpuBusy}
                      onClick={() => {
                        if (preview.kind === "video") onUpscaleVideo?.(preview.url);
                        else if (preview.slot) onUpscale(preview.slot);
                      }}
                    >
                      <FourKGlyph />
                    </IconBtn>
                  ) : null}
                  <a href={originalSrc(tabFile(preview, tab), true)} download title="Download original" className={downloadClass()}>
                    <DownloadGlyph />
                  </a>
                </div>
                <div className="mt-4 border-t border-[#E6E8EE] pt-3">
                  <button
                    type="button"
                    className="text-[12px] font-semibold text-[#111827]"
                    onClick={() => {
                      resetPublishFeedback();
                      resetAccounts();
                      setChoosingTime(false);
                      setPublishOpen((open) => !open);
                    }}
                  >
                    Add to publish
                  </button>
                  {publishOpen ? (
                    <div className="mt-2 space-y-2">
                      {platforms.length ? (
                        <div className="flex flex-wrap gap-1.5">
                          {platforms.map((id) => (
                            <button
                              key={id}
                              type="button"
                              onClick={() => pickPlatform(id)}
                              className={cn(
                                "rounded-full px-2.5 py-1 text-[11px] font-semibold",
                                platform === id ? "bg-[#111827] text-white" : "bg-[#F3F4F8] text-[#374151]",
                              )}
                            >
                              {PLATFORM_LABEL[id] || id}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <p className="text-[12px] text-[#6B7280]">Connect a login on Distribute → Accounts.</p>
                      )}
                      {accountNote ? <p role="alert" className="text-[12px] text-[#B91C1C]">{accountNote}</p> : null}
                      {logins.length > 0 && !login ? (
                        <p role="alert" className="text-[12px] text-[#B91C1C]">Choose a current account before continuing.</p>
                      ) : null}
                      {platformLogins.length > 1 || (!login && platformLogins.length > 0) ? (
                        <select
                          value={login?.id || ""}
                          onChange={(e) => {
                            resetDestination();
                            const chosen = platformLogins.find((a) => a.id === e.target.value);
                            if (chosen) {
                              setAccountNote("");
                              updateDraft(accountFields(chosen));
                            }
                          }}
                          className="w-full rounded-lg border border-[#E5E7EB] px-2 py-1.5 text-[12px]"
                        >
                          {!login ? <option value="" disabled>Choose account</option> : null}
                          {platformLogins.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.handle ? `@${a.handle.replace(/^@/, "")}` : a.accountName}
                              {a.hasToken ? "" : " · not connected"}
                            </option>
                          ))}
                        </select>
                      ) : login ? (
                        <p className="text-[12px] text-[#6B7280]">
                          {login.handle ? `@${login.handle.replace(/^@/, "")}` : login.accountName}
                          {login.hasToken ? "" : " · not connected"}
                        </p>
                      ) : null}
                      {platform === "pinterest" && preview.kind !== "video" && login?.hasToken ? (
                        <label className="block text-[11px] font-semibold text-[#6B7280]">
                          Board
                          <select
                            value={boardId}
                            onChange={(e) => {
                              const chosen = boards.find((b) => b.id === e.target.value);
                              if (chosen) {
                                setBoardsNote("");
                                updateDraft({ boardId: chosen.id, boardName: chosen.name });
                              }
                            }}
                            className="mt-1 w-full rounded-lg border border-[#E5E7EB] px-2 py-1.5 text-[12px] font-normal text-[#111827]"
                          >
                            {!boardId ? <option value="" disabled>{boards.length ? "Choose board" : "No board yet"}</option> : null}
                            {boards.map((board) => (
                              <option key={board.id} value={board.id}>
                                {board.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      ) : null}
                      {requiresBoard && boards.length > 0 && !boardId ? (
                        <p role="alert" className="text-[12px] text-[#B91C1C]">Choose an available board before continuing.</p>
                      ) : null}
                      {boardsNote ? <p className="text-[12px] text-[#B91C1C]">{boardsNote}</p> : null}
                      <div role="group" aria-label="When">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-semibold text-[#6B7280]">When</span>
                            {!scheduled ? (
                              <span role="status" className="rounded-full bg-[#F3F4F8] px-2.5 py-1 text-[11px] font-semibold text-[#374151]">
                                No schedule
                              </span>
                            ) : null}
                          </div>
                          <button
                            type="button"
                            aria-expanded={!!when || choosingTime}
                            onClick={() => {
                              if (when) updateDraft({ when: "" });
                              setChoosingTime(!when && !choosingTime);
                            }}
                            className="rounded-lg border border-[#E5E7EB] px-2 py-1.5 text-[12px] font-semibold text-[#374151]"
                          >
                            {scheduled ? "Clear schedule" : when || choosingTime ? "Cancel" : "Set date and time"}
                          </button>
                        </div>
                        {when || choosingTime ? (
                          <div className="mt-1">
                            <div className="flex flex-wrap gap-2 text-[11px] font-semibold text-[#6B7280]">
                              <div style={{ flex: "3 1 192px" }}>
                                Date
                                <div className="mt-1 flex gap-1">
                                  {timeSelect("day", "Day", "DD", 31)}
                                  {timeSelect("month", "Month", "MMM", 12)}
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    aria-label="Year"
                                    placeholder="YYYY"
                                    maxLength={4}
                                    value={year}
                                    onChange={(e) => changeTime("year", e.target.value.replace(/\D/g, "").slice(0, 4))}
                                    className={timeFieldClass}
                                  />
                                </div>
                              </div>
                              <div style={{ flex: "2 1 128px" }}>
                                Local time (24h)
                                <div className="mt-1 flex items-center gap-1">
                                  {timeSelect("hour", "Hour", "HH", 24)}
                                  <span aria-hidden="true">:</span>
                                  {timeSelect("minute", "Minute", "MM", 60)}
                                </div>
                              </div>
                            </div>
                            {!validTime ? (
                              <p role="status" className="mt-1 text-[12px] text-[#B91C1C]">
                                {year.length === 4 && month && day && hour && minute
                                  ? "Choose a valid date and local time."
                                  : "Complete the date and time or cancel."}
                              </p>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                      <label className="block text-[11px] font-semibold text-[#6B7280]">
                        Caption
                        <textarea
                          value={caption}
                          onChange={(e) => updateDraft({ caption: e.target.value })}
                          placeholder="Caption"
                          rows={3}
                          className="mt-1 w-full resize-y rounded-lg border border-[#E5E7EB] px-2 py-1.5 text-[12px] font-normal text-[#111827]"
                        />
                      </label>
                      <button
                        type="button"
                        disabled={captionBusy || publishBusy || (!caption.trim() && !preview.prompt?.trim())}
                        onClick={() => void revampCaption()}
                        className="rounded-lg bg-[#F3F4F8] px-2.5 py-1.5 text-[11px] font-semibold text-[#111827] disabled:opacity-40"
                      >
                        {captionBusy ? "Revamping…" : "Revamp script"}
                      </button>
                      <label className="flex items-center gap-2 text-[12px] text-[#374151]">
                        <input type="checkbox" checked={commercial} onChange={(e) => updateDraft({ commercial: e.target.checked })} />
                        Affiliate post
                      </label>
                      {commercial ? (
                        <label className="block text-[11px] font-semibold text-[#6B7280]">
                          Disclosure
                          <textarea
                            value={disclosure}
                            onChange={(e) => updateDraft({ disclosure: e.target.value })}
                            rows={2}
                            className="mt-1 w-full resize-y rounded-lg border border-[#E5E7EB] px-2 py-1.5 text-[12px] font-normal text-[#111827]"
                          />
                        </label>
                      ) : null}
                      <label className="flex items-center gap-2 text-[12px] text-[#374151]">
                        <input type="checkbox" disabled={!destinationReady || !validTime || publishBusy || captionBusy} checked={approve} onChange={(e) => setApprovedTarget(e.target.checked ? target : "")} />
                        Approve so it posts at that time
                      </label>
                      <button
                        type="button"
                        disabled={!canSubmit}
                        onClick={() => void addToPublish()}
                        className="rounded-lg bg-[#111827] px-3 py-1.5 text-[12px] font-semibold text-white disabled:opacity-40"
                      >
                        {checking ? "Checking…" : publishBusy ? "Saving…" : "Add to publish"}
                      </button>
                      <p className="text-[11px] leading-4 text-[#6B7280]">
                        AI marks come off the copy that uploads. This library file stays. Without a schedule, this stays a draft. The clock runs while Calendar is open, or use Publish due now.
                      </p>
                      {result?.status === "saved" ? (
                        <p role="status" className="text-[12px] text-[#111827]">
                          Saved. {result.approval === "approved" ? "Approved" : "Pending"} attempt #{result.id}.
                        </p>
                      ) : null}
                      {result?.status === "rejected" ? (
                        <p role="alert" className="text-[12px] text-[#B91C1C]">{result.error}</p>
                      ) : null}
                      {unknown.length > 0 || result?.status === "saved" ? (
                        <p
                          role={unknown.length ? "alert" : "status"}
                          className={unknown.length ? "text-[12px] text-[#B91C1C]" : "text-[12px] text-[#111827]"}
                        >
                          {unknown.map((entry) => (
                            <span className="block" key={entry.id}>
                              {entry.approval === "approved" ? "Approved" : "Pending"} attempt #{entry.id} may have been saved.
                            </span>
                          ))}
                          {unknown.length ? "Check " : "Open "}
                          <Link className="font-semibold text-[#652DFF]" href="/distribute/queue" prefetch={false}>
                            Publish
                          </Link>
                          {unknown.length ? " before trying again." : " to review."}
                        </p>
                      ) : null}
                      {publishError ? <p className="text-[12px] text-[#B91C1C]">{publishError}</p> : null}
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </dialog>
      ) : null}
    </div>
  );
}

function has4k(item: GalleryItem) {
  if (item.kind === "image") return Boolean(item.url4k);
  return Boolean(item.upscaled);
}

function inTab(item: GalleryItem, tab: Tab) {
  if (tab === "image") return item.kind === "image" && !item.url4k;
  if (tab === "video") return item.kind === "video" && !item.upscaled;
  if (tab === "4k-image") return item.kind === "image" && Boolean(item.url4k);
  return item.kind === "video" && Boolean(item.upscaled);
}

function tabFile(item: GalleryItem, tab: Tab) {
  if (tab === "4k-image" && item.url4k) return item.url4k;
  return item.url;
}

function iconClass() {
  return "flex h-7 w-7 items-center justify-center rounded-md bg-black/70 text-white hover:bg-black";
}

function downloadClass() {
  return "flex h-7 w-7 items-center justify-center rounded-md bg-white text-[#111827] ring-1 ring-[#E6E8EE] hover:bg-[#F3F4F8]";
}

function IconBtn({
  title,
  disabled,
  onClick,
  children,
}: {
  title: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled) onClick();
      }}
      className={cn(iconClass(), disabled ? "cursor-default opacity-40" : "")}
    >
      {children}
    </button>
  );
}

function TrashGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M4 7h16M9 7V5h6v2m-8 0 1 14h8l1-14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function DownloadGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M12 3v12m0 0 4-4m-4 4-4-4M5 21h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function PinGlyph({ filled }: { filled: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden>
      <path
        d="M7 3h10v18l-5-3.2L7 21V3z"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function FourKGlyph() {
  return (
    <svg width="16" height="10" viewBox="0 0 32 20" aria-hidden>
      <text x="0" y="16" fill="currentColor" fontSize="16" fontWeight="800" fontFamily="ui-sans-serif, system-ui">
        4K
      </text>
    </svg>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#9CA3AF]">{k}</dt>
      <dd className="break-all text-[#111827]">{v}</dd>
    </div>
  );
}

function buildItems(character: Character, jobs: GalleryJob[], engineNames: Record<string, string>): GalleryItem[] {
  const byId = new Map(jobs.map((j) => [j.id, j]));
  const byUrl = new Map(jobs.filter((j) => j.mediaUrl).map((j) => [j.mediaUrl as string, j]));
  const out: GalleryItem[] = [];

  const pushImage = (opts: {
    id: string;
    url: string;
    url4k?: string | null;
    label: string;
    prompt?: string;
    jobId?: string;
    slot?: string;
    upscaled?: boolean;
    createdAt?: string;
    model?: string;
    provider?: string;
  }) => {
    if (!opts.url || isProductMediaUrl(opts.url)) return;
    const job = (opts.jobId && byId.get(opts.jobId)) || byUrl.get(opts.url);
    const model = opts.model || job?.model;
    out.push({
      id: opts.id,
      revision: JSON.stringify([opts.jobId, job?.id, job?.createdAt, opts.createdAt]),
      kind: "image",
      url: opts.url,
      url4k: opts.url4k || undefined,
      label: opts.label,
      prompt: opts.prompt || jobPrompt(job?.input) || "",
      model,
      modelName: displayModel(model, engineNames),
      provider: opts.provider || job?.provider,
      createdAt: job?.createdAt || opts.createdAt || character.updatedAt,
      slot: opts.slot,
      upscaled: Boolean(opts.url4k),
    });
  };

  if (character.identityUrl) {
    pushImage({
      id: "identity",
      url: character.identityUrl,
      url4k: character.identityUrl4k,
      label: "Identity",
      prompt: character.sourcePrompt,
      jobId: character.identityJobId,
      slot: "identity",
      upscaled: character.identityUpscaled,
      createdAt: character.createdAt,
    });
  }
  for (const s of character.slots) {
    if (!s.url) continue;
    pushImage({
      id: `slot-${s.key}`,
      url: s.url,
      url4k: s.url4k,
      label: s.key === "sheet" ? "Sheet" : s.label,
      prompt: s.prompt,
      jobId: s.jobId,
      slot: s.key,
      upscaled: s.upscaled,
    });
  }
  for (const e of character.edits ?? []) {
    if (!e.url) continue;
    pushImage({
      id: `edit-${e.id}`,
      url: e.url,
      url4k: e.url4k,
      label: e.mode === "product" ? "On-model" : e.mode === "face-swap" ? "Face swap" : e.mode === "chat" ? "Generate" : e.mode,
      prompt: e.prompt,
      jobId: e.jobId,
      slot: e.id,
      upscaled: e.upscaled,
      model: e.model,
      provider: e.provider,
      createdAt: e.createdAt,
    });
  }

  const used = new Set(out.map((i) => i.url));
  for (const job of jobs) {
    if (job.status && job.status !== "completed") continue;
    if (!job.mediaUrl) continue;
    if (isProductMediaUrl(job.mediaUrl)) continue;
    if (used.has(job.mediaUrl)) continue;
    const isVideo = job.kind === "motion" || /\.mp4($|\?)/i.test(job.mediaUrl);
    if (isVideo) {
      out.push({
        id: job.id,
        revision: job.createdAt,
        kind: "video",
        url: job.mediaUrl,
        label: "Video",
        prompt: jobPrompt(job.input),
        model: job.model,
        modelName: displayModel(job.model, engineNames),
        provider: job.provider,
        createdAt: job.createdAt,
        upscaled: Boolean(job.upscaled),
      });
      used.add(job.mediaUrl);
      continue;
    }
    out.push({
      id: job.id,
      revision: job.createdAt,
      kind: "image",
      url: job.mediaUrl,
      label: job.model || "Generate",
      prompt: jobPrompt(job.input),
      model: job.model,
      modelName: displayModel(job.model, engineNames),
      provider: job.provider,
      createdAt: job.createdAt,
      upscaled: Boolean(job.upscaled),
    });
    used.add(job.mediaUrl);
  }

  out.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
  return out;
}
