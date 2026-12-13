"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Btn, Page, Pill, Surface, inputClass } from "@/components/ui";
import { cn } from "@/lib/cn";
import { pollJob } from "@/lib/http";
import { thumbSrc } from "@/lib/media-url";
import { episodeGates, holdReasons, seriesGates } from "@/lib/drama-gates";
import { reviewHolds, reviewReport } from "@/lib/drama-review";
import { DRAMA_STYLES, dramaStylePrefix } from "@/lib/drama-style";
import { MOTION_ONLY_RULE, motionOnlyPrompt } from "@/lib/still-motion-split";

type Shot = {
  id: string;
  index: number;
  episodeIndex: number;
  title: string;
  summary: string;
  dialogue: string;
  durationSec: number;
  imagePrompt: string;
  videoPrompt: string;
  framing: string;
  camera: string;
  emotion: string;
  location: string;
  wardrobe: string;
  cast: string[];
  stillUrl?: string;
  videoUrl?: string;
};

type Asset = {
  id: string;
  code: string;
  kind: "character" | "scene" | "prop";
  name: string;
  role: string;
  prompt: string;
  lock?: string;
  imageUrl?: string;
};

type Episode = {
  id: string;
  index: number;
  title: string;
  hook: string;
  screenplay: string;
  timeline: string;
  sound: string;
  refs: string;
  tail: string;
  blocking?: string;
  videoUrl?: string;
};

type Drama = {
  id: string;
  title: string;
  logline: string;
  hook: string;
  script: string;
  characterId?: string;
  characterName?: string;
  style?: string;
  stylePrefix?: string;
  videoModel?: string;
  stage: "script" | "assets" | "board" | "review" | "export";
  acts?: { setup: string; rise: string; turn: string; close: string };
  assets: Asset[];
  episodes: Episode[];
  shots: Shot[];
  episodeUrl?: string;
};

type Character = { id: string; name: string; identityUrl: string | null };

const STAGES = [
  { id: "script", label: "1 Script" },
  { id: "assets", label: "2 Assets" },
  { id: "board", label: "3 Board" },
  { id: "review", label: "4 Review" },
  { id: "export", label: "5 Episode" },
] as const;

const DRAMA_MODELS = [
  { id: "seedance-2-5", label: "Seedance 2.5", note: "BytePlus directly. Character plates are registered as virtual portraits, then referenced as Image 1, Image 2. The next episode continues the previous clip." },
  { id: "grok-imagine-video", label: "Grok Imagine Video 1.5", note: "Each episode starts from one still. Up to 15s. Extra plates are not sent." },
  { id: "kling-3-0-std", label: "Kling 3.0 Standard", note: "Each episode starts from one still. Extra plates are not sent." },
  { id: "wan-3-0", label: "Wan 3.0 Prime", note: "Each episode starts from the opening still and can take a few extra plates." },
  { id: "wan-3-0-std", label: "Wan 3.0", note: "Each episode starts from the opening still and can take a few extra plates." },
] as const;

function statusOf(s: Shot) {
  if (s.videoUrl) return "video";
  if (s.stillUrl) return "still";
  if (s.imagePrompt) return "prepared";
  return "draft";
}

function platesFor(drama: Drama, opening?: string) {
  const rows: { code: string; name: string; url: string }[] = [];
  for (const asset of drama.assets || []) {
    if (asset.imageUrl) rows.push({ code: asset.code, name: asset.name, url: asset.imageUrl });
  }
  if (opening && !rows.some((row) => row.url === opening)) rows.push({ code: "OPEN", name: "opening frame", url: opening });
  return rows.slice(0, 8);
}

function episodePrompt(drama: Drama, ep: Episode, plates: { code: string; name: string }[]) {
  const tags = plates.map((plate, i) => `@Image${i + 1} is ${plate.code} ${plate.name}.`).join(" ");
  return [
    drama.stylePrefix || dramaStylePrefix(drama.style || "photoreal"),
    "15 seconds, 9:16 vertical.",
    tags,
    MOTION_ONLY_RULE,
    motionOnlyPrompt(ep.timeline, true),
    `Sound: effects only. ${ep.sound || "No music. No burned-in subtitles."}`,
    ep.index > 0 ? "Continue the previous episode. Do not restart the story." : "The first three seconds are a hard image, line, or conflict.",
  ]
    .filter(Boolean)
    .join("\n");
}

export default function ShortDramaPage() {
  const [dramas, setDramas] = useState<Drama[]>([]);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [openId, setOpenId] = useState("");
  const [title, setTitle] = useState("");
  const [script, setScript] = useState("");
  const [characterId, setCharacterId] = useState("");
  const [style, setStyle] = useState<(typeof DRAMA_STYLES)[number]>("photoreal");
  const [episodeCount, setEpisodeCount] = useState(1);
  const [videoModel, setVideoModel] = useState<(typeof DRAMA_MODELS)[number]["id"]>("seedance-2-5");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [selId, setSelId] = useState("");
  const [epPick, setEpPick] = useState(0);
  const [draft, setDraft] = useState<Shot | null>(null);
  const [epDraft, setEpDraft] = useState<Episode | null>(null);
  const [titleDraft, setTitleDraft] = useState("");

  const open = dramas.find((d) => d.id === openId);
  const stage = open?.stage || "script";
  const episode = open?.episodes?.[Math.min(epPick, Math.max(0, (open?.episodes?.length || 1) - 1))];
  const board = epDraft?.id === episode?.id ? epDraft : episode;
  const beats = (open?.shots || []).filter((s) => s.episodeIndex === (episode?.index ?? 0));
  const sel = beats.find((s) => s.id === selId) || beats[0];

  const stats = useMemo(() => {
    const assets = open?.assets || [];
    const episodes = open?.episodes || [];
    return {
      plates: assets.filter((a) => a.imageUrl).length,
      plateTotal: assets.length,
      clips: episodes.filter((e) => e.videoUrl).length,
      episodeTotal: episodes.length,
      totalSec: episodes.length * 15,
    };
  }, [open]);

  async function load() {
    const res = await fetch("/api/drama");
    const json = (await res.json()) as { dramas?: Drama[]; characters?: Character[] };
    setDramas(json.dramas || []);
    setCharacters(json.characters || []);
  }

  useEffect(() => {
    void load();
    if (new URLSearchParams(location.search).get("from") !== "factory") return;
    try {
      const brief = JSON.parse(sessionStorage.getItem("aios.drama-brief") || "null");
      if (!brief || typeof brief.script !== "string") throw Error();
      setTitle(brief.title || "");
      setScript(brief.script);
      setCharacterId(brief.characterId || "");
      sessionStorage.removeItem("aios.drama-brief");
      window.history.replaceState(null, "", "/create/short-drama");
    } catch {
      setError("Brief belum terbaca. Buka lagi dari UGC Factory.");
    }
  }, []);

  useEffect(() => {
    if (sel) setDraft(sel);
  }, [sel?.id, openId]);

  useEffect(() => {
    if (episode) setEpDraft(episode);
  }, [episode?.id, openId]);

  useEffect(() => {
    setTitleDraft(open?.title || "");
  }, [open?.id, open?.title]);

  async function api(body: Record<string, unknown>) {
    const res = await fetch("/api/drama", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || "failed");
    return json as Drama;
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy("break");
    setError("");
    try {
      const json = await api({
        action: "create",
        title,
        script,
        characterId: characterId || undefined,
        style,
        videoModel,
        episodeCount,
      });
      setTitle("");
      setScript("");
      setOpenId(json.id);
      setEpPick(0);
      setSelId(json.shots?.[0]?.id || "");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy("");
    }
  }

  async function setStage(next: Drama["stage"]) {
    if (!open) return;
    await api({ action: "stage", id: open.id, stage: next });
    await load();
  }

  async function back() {
    if (!open) return;
    const order = ["script", "assets", "board", "review", "export"] as const;
    const i = order.indexOf(open.stage);
    if (i <= 0) return;
    await setStage(order[i - 1]);
  }

  function newSeries() {
    setOpenId("");
    setTitle("");
    setScript("");
    setError("");
    setEpPick(0);
    setSelId("");
  }

  async function rename(nextTitle: string) {
    if (!open) return;
    const titleValue = nextTitle.trim();
    if (!titleValue || titleValue === open.title) return;
    try {
      await api({ action: "rename", id: open.id, title: titleValue });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function saveShot() {
    if (!open || !draft) return;
    setBusy("save");
    try {
      await api({ action: "save-shot", id: open.id, shotId: draft.id, shot: draft });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy("");
    }
  }

  async function saveEpisode() {
    if (!open || !board) return;
    setBusy("save-ep");
    try {
      await api({ action: "save-episode", id: open.id, episodeId: board.id, episode: board });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy("");
    }
  }

  async function saveAsset(assetId: string, prompt: string) {
    if (!open) return;
    try {
      await api({ action: "save-asset", id: open.id, assetId, prompt });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function assetStill(assetId: string) {
    if (!open) return;
    setBusy(`asset-${assetId}`);
    setError("");
    try {
      await api({ action: "asset-still", id: open.id, assetId });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy("");
    }
  }

  async function still(shot: Shot) {
    if (!open) return;
    setBusy(`still-${shot.id}`);
    setError("");
    try {
      await api({ action: "still", id: open.id, shotId: shot.id });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy("");
    }
  }

  async function runClip(body: Record<string, unknown>, shotBusy: string) {
    if (!open) return;
    setBusy(shotBusy);
    setError("");
    try {
      const res = await fetch("/api/jobs/motion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as { id?: string; status?: string; mediaUrl?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "video failed");
      const done = json.status === "completed" && json.mediaUrl ? json : json.id ? await pollJob(json.id) : json;
      if (done.status === "failed") throw new Error(done.error || "video failed");
      if (!done.mediaUrl) throw new Error("video job returned no file");
      return done;
    } finally {
      setBusy("");
    }
  }

  async function video(shot: Shot) {
    if (!open) return;
    if (!shot.stillUrl) {
      setError("Make the beat still first.");
      return;
    }
    try {
      const model = open.videoModel || videoModel;
      const prevVideo = open.shots.filter((s) => s.index < shot.index && s.videoUrl).sort((a, b) => b.index - a.index)[0]?.videoUrl;
      const extend = model === "seedance-2-5" && Boolean(prevVideo);
      const done = await runClip(
        {
          imageUrl: shot.stillUrl,
          prompt: motionOnlyPrompt(shot.videoPrompt, true),
          durationSec: shot.durationSec,
          engineId: extend ? "seedance-2-5-extend" : model,
          motionUrl: extend ? prevVideo : undefined,
          characterId: open.characterId,
        },
        `video-${shot.id}`,
      );
      if (!done) return;
      await api({ action: "link", id: open.id, shotId: shot.id, videoUrl: done.mediaUrl, videoJobId: done.id });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function episodeClip(ep: Episode) {
    if (!open) return;
    const held = [...holdReasons(open, ep.index), ...reviewHolds(open, ep.index)];
    if (held.length) {
      setError(held.join(". ") + ".");
      return;
    }
    const opening = beats.find((beat) => beat.stillUrl)?.stillUrl;
    const plates = platesFor(open, opening);
    if (!plates.length) {
      setError("Make a plate or the opening still first.");
      return;
    }
    const model = open.videoModel || videoModel;
    const prev = [...(open.episodes || [])].reverse().find((row) => row.index < ep.index && row.videoUrl);
    const extend = model === "seedance-2-5" && ep.index > 0 && Boolean(prev?.videoUrl);
    const sent = extend ? plates.slice(0, 1) : plates;
    try {
      const done = await runClip(
        {
          imageUrl: sent[0].url,
          extraUrls: sent.slice(1).map((plate) => plate.url),
          prompt: episodePrompt(open, epDraft && epDraft.id === ep.id ? epDraft : ep, sent),
          durationSec: 15,
          engineId: extend ? "seedance-2-5-extend" : model,
          motionUrl: extend ? prev?.videoUrl : undefined,
          characterId: open.characterId,
          aspect: "9:16",
        },
        `ep-${ep.id}`,
      );
      if (!done) return;
      await api({ action: "link-episode", id: open.id, episodeId: ep.id, videoUrl: done.mediaUrl, videoJobId: done.id });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function stitch() {
    if (!open) return;
    setBusy("stitch");
    setError("");
    try {
      await api({ action: "stitch", id: open.id });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy("");
    }
  }

  function field<K extends keyof Shot>(key: K, value: Shot[K]) {
    setDraft((cur) => (cur ? { ...cur, [key]: value } : cur));
  }

  function epField<K extends keyof Episode>(key: K, value: Episode[K]) {
    setEpDraft((cur) => {
      const base = cur || episode;
      return base ? { ...base, [key]: value } : cur;
    });
  }

  const modelNote = DRAMA_MODELS.find((row) => row.id === (open?.videoModel || videoModel))?.note;
  const stageBtn =
    "rounded-full px-3 py-1.5 text-[12px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#652DFF] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-45";

  return (
    <Page
      kicker="CREATE · SHORT DRAMA"
      title="ShortDrama"
      description="Script, locked plates, a 15s board, then the episode. Extract uses the script model in Settings. Seedance runs only on the clip."
    >
      {open ? (
        <div className="mb-4 rounded-2xl border border-[#E6E8EE] bg-white px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <Btn type="button" variant="ghost" disabled={open.stage === "script" || Boolean(busy)} onClick={() => void back()}>
              Back
            </Btn>
            <label className="sr-only" htmlFor="series-title">
              Series title
            </label>
            <input
              id="series-title"
              className="min-w-0 flex-1 bg-transparent px-1 text-xl font-black tracking-tight text-[#0B0F2B] outline-none placeholder:text-[#6B7280] focus:rounded-lg focus:ring-2 focus:ring-[#652DFF]/30"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={() => void rename(titleDraft)}
              placeholder="Series title"
            />
            <Btn type="button" variant="ghost" onClick={newSeries}>
              New series
            </Btn>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {STAGES.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => void setStage(s.id)}
                className={cn(stageBtn, stage === s.id ? "bg-[#111827] text-white" : "bg-[#F3F4F8] text-[#374151]")}
              >
                {s.label}
              </button>
            ))}
            <span className="ml-auto text-[12px] text-[#4B5563]">
              {stats.plates}/{stats.plateTotal} plates · {stats.clips}/{stats.episodeTotal} episodes · {stats.totalSec}s
            </span>
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <div>
          {!open && (
            <Surface>
              <p className="text-[11px] font-semibold tracking-[0.16em] text-[#4B5563]">NEW SERIES</p>
              <p className="mt-1 text-[12px] leading-snug text-[#374151]">
                Paste a logline or a story. Extract writes the hook, the four acts, the plates, and one 15s board per episode. It calls the script model in Settings. Seedance is not called until you make a clip.
              </p>
              <form className="mt-3 space-y-2" onSubmit={(e) => void create(e)}>
                <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Series title" />
                <select className={inputClass} value={characterId} onChange={(e) => setCharacterId(e.target.value)}>
                  <option value="">Lock a character…</option>
                  {characters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <div className="flex flex-wrap gap-1.5">
                  {DRAMA_STYLES.map((row) => (
                    <button key={row} type="button" onClick={() => setStyle(row)} className={cn("rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#652DFF]", style === row ? "bg-[#111827] text-white" : "border border-[#E5E7EB] text-[#111827]")}>
                      {row}
                    </button>
                  ))}
                </div>
                <p className="text-[12px] text-[#6B7280]">{dramaStylePrefix(style)}</p>
                <label className="block text-[12px] font-semibold">
                  Episodes
                  <select className={`${inputClass} mt-1`} value={episodeCount} onChange={(e) => setEpisodeCount(Number(e.target.value))}>
                    <option value={1}>1 × 15s</option>
                    <option value={3}>3 × 15s</option>
                    <option value={5}>5 × 15s</option>
                  </select>
                </label>
                <label className="block text-[12px] font-semibold">
                  Video model
                  <select className={`${inputClass} mt-1`} value={videoModel} onChange={(e) => setVideoModel(e.target.value as (typeof DRAMA_MODELS)[number]["id"])}>
                    {DRAMA_MODELS.map((row) => (
                      <option key={row.id} value={row.id}>{row.label}</option>
                    ))}
                  </select>
                </label>
                <p className="text-[12px] text-[#6B7280]">{modelNote}</p>
                <textarea
                  className={`${inputClass} min-h-[10rem]`}
                  value={script}
                  onChange={(e) => setScript(e.target.value)}
                  placeholder="Paste a logline or a story. The board comes back as plates plus a 15s timeline."
                />
                <Btn type="submit" disabled={busy === "break" || !script.trim()}>
                  {busy === "break" ? "Breaking down…" : "Extract + storyboard"}
                </Btn>
                <p className="text-[12px] text-[#6B7280]">Extract uses the active script model. Right now that is Qwen 3.7 Plus. The video model above is only for the clip.</p>
              </form>
            </Surface>
          )}

          {open && stage === "script" ? (
            <Surface>
              <p className="text-[11px] font-semibold tracking-[0.16em] text-[#4B5563]">SCRIPT</p>
              {open.hook ? <p className="mt-2 text-lg font-black leading-snug text-[#0B0F2B]">{open.hook}</p> : null}
              {open.logline ? <p className="mt-2 text-[13px] leading-relaxed text-[#374151]">{open.logline}</p> : null}
              {open.acts ? (
                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  {(["setup", "rise", "turn", "close"] as const).map((key) =>
                    open.acts?.[key] ? (
                      <div key={key} className="rounded-xl bg-[#F3F4F8] px-3 py-2">
                        <p className="text-[11px] font-semibold capitalize text-[#4B5563]">{key}</p>
                        <p className="mt-1 text-[13px] leading-snug text-[#111827]">{open.acts[key]}</p>
                      </div>
                    ) : null,
                  )}
                </div>
              ) : null}
              {open.script ? (
                <details className="mt-4">
                  <summary className="cursor-pointer text-[12px] font-semibold text-[#374151]">Source</summary>
                  <textarea className={`${inputClass} min-h-[8rem]`} readOnly value={open.script} />
                </details>
              ) : null}
              <div className="mt-4 flex flex-wrap gap-1.5">
                {seriesGates(open).map((gate) => (
                  <Pill key={gate.id} tone={gate.ok ? "ready" : gate.hard ? "off" : "warn"}>
                    {gate.ok ? "Pass" : gate.hard ? "Hold" : "Check"} · {gate.text}
                  </Pill>
                ))}
              </div>
            </Surface>
          ) : null}

          {open && stage === "assets" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {(open.assets || []).map((asset) => (
                <Surface key={asset.id}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-semibold text-[#5424d6]">{asset.code} · {asset.kind}</p>
                      <p className="text-[15px] font-black">{asset.name}</p>
                      {asset.role ? <p className="mt-1 text-[12px] text-[#6B7280]">{asset.role}</p> : null}
                      {asset.lock ? <p className="mt-1 text-[12px] text-[#111827]">Lock · {asset.lock}</p> : null}
                    </div>
                    <Btn type="button" variant="ghost" disabled={busy === `asset-${asset.id}`} onClick={() => void assetStill(asset.id)}>
                      {busy === `asset-${asset.id}` ? "Plate…" : "Plate"}
                    </Btn>
                  </div>
                  {asset.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={thumbSrc(asset.imageUrl, 480)} alt="" className="mt-3 max-h-72 w-full rounded-lg object-cover" />
                  ) : (
                    <div className="mt-3 flex h-28 items-center justify-center rounded-lg border border-dashed border-[#D8DCE6] bg-[#F3F4F8] text-[12px] text-[#4B5563]">
                      No plate yet
                    </div>
                  )}
                  <textarea
                    key={`${asset.id}:${asset.prompt}`}
                    className={`${inputClass} mt-3 min-h-[6rem]`}
                    defaultValue={asset.prompt}
                    onBlur={(e) => {
                      if (e.target.value !== asset.prompt) void saveAsset(asset.id, e.target.value);
                    }}
                  />
                </Surface>
              ))}
              {!open.assets?.length ? <p className="text-[12px] text-[#9CA3AF]">No plates yet.</p> : null}
            </div>
          ) : null}

          {open && stage === "board" && board ? (
            <>
              <div className="mb-3 flex flex-wrap gap-1">
                {(open.episodes || []).map((ep, i) => (
                  <button
                    key={ep.id}
                    type="button"
                    onClick={() => {
                      setEpPick(i);
                      const first = open.shots.find((s) => s.episodeIndex === ep.index);
                      if (first) setSelId(first.id);
                    }}
                    className={cn(stageBtn, episode?.id === ep.id ? "bg-[#111827] text-white" : "bg-[#F3F4F8] text-[#374151]")}
                  >
                    E{ep.index + 1}
                    {ep.videoUrl ? " · clip" : ""}
                  </button>
                ))}
              </div>
              <Surface>
                <p className="text-[11px] font-semibold tracking-[0.16em] text-[#4B5563]">{board.title}</p>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <label className="block text-[12px] font-semibold text-[#111827]">
                    Hook
                    <input className={inputClass} value={board.hook} onChange={(e) => epField("hook", e.target.value)} />
                  </label>
                  <label className="block text-[12px] font-semibold text-[#111827]">
                    Sound
                    <input className={inputClass} value={board.sound} onChange={(e) => epField("sound", e.target.value)} />
                  </label>
                </div>
                <label className="mt-2 block text-[12px] font-semibold text-[#111827]">
                  Screenplay
                  <textarea className={`${inputClass} min-h-[6rem]`} value={board.screenplay} onChange={(e) => epField("screenplay", e.target.value)} />
                </label>
                <label className="mt-2 block text-[12px] font-semibold text-[#111827]">
                  15s timeline
                  <textarea className={`${inputClass} min-h-[8rem]`} value={board.timeline} onChange={(e) => epField("timeline", e.target.value)} />
                </label>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <label className="block text-[12px] font-semibold text-[#111827]">
                    Opening positions
                    <textarea className={`${inputClass} min-h-[4rem]`} value={board.blocking || ""} onChange={(e) => epField("blocking", e.target.value)} />
                  </label>
                  <label className="block text-[12px] font-semibold text-[#111827]">
                    Tail frame
                    <textarea className={`${inputClass} min-h-[4rem]`} value={board.tail} onChange={(e) => epField("tail", e.target.value)} />
                  </label>
                </div>
                <p className="mt-2 text-[12px] leading-relaxed text-[#374151]">{modelNote}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {episodeGates(open, board.index).map((gate) => (
                    <Pill key={gate.id} tone={gate.ok ? "ready" : gate.hard ? "off" : "warn"}>
                      {gate.ok ? "Pass" : gate.hard ? "Hold" : "Check"} · {gate.text}
                    </Pill>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Btn type="button" variant="ghost" disabled={busy === "save-ep"} onClick={() => void saveEpisode()}>
                    {busy === "save-ep" ? "Saving…" : "Save board"}
                  </Btn>
                  <Btn type="button" variant="ghost" disabled={Boolean(busy) || !beats[0]} onClick={() => beats[0] && void still(beats[0])}>
                    {busy === `still-${beats[0]?.id}` ? "Still…" : "Opening still"}
                  </Btn>
                  <Btn type="button" disabled={Boolean(busy)} onClick={() => void episodeClip(board)}>
                    {busy === `ep-${board.id}` ? "Clip…" : board.index === 0 || (open.videoModel || videoModel) !== "seedance-2-5" ? "Episode clip" : "Extend episode"}
                  </Btn>
                </div>
              </Surface>

              <div className="mb-3 mt-3 flex gap-2 overflow-x-auto pb-1">
                {beats.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSelId(s.id)}
                    className={cn("w-28 shrink-0 overflow-hidden rounded-xl border text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#652DFF]", sel?.id === s.id ? "border-[#652DFF]" : "border-[#E6E8EE]")}
                  >
                    <div className="aspect-[9/16] bg-[#F3F4F8]">
                      {s.stillUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={thumbSrc(s.stillUrl, 240)} alt="" className="h-full w-full object-cover" />
                      ) : null}
                    </div>
                    <div className="p-1.5">
                      <p className="text-[10px] font-semibold text-[#5424d6]">{s.framing} · {s.durationSec}s</p>
                      <p className="truncate text-[11px] font-semibold text-[#111827]">{s.title}</p>
                      <p className="text-[10px] text-[#4B5563]">{statusOf(s)}</p>
                    </div>
                  </button>
                ))}
              </div>

              {draft && sel?.id === draft.id ? (
                <Surface>
                  <p className="text-[11px] font-semibold tracking-[0.16em] text-[#4B5563]">BEAT</p>
                  <p className="mt-1 text-[12px] leading-snug text-[#374151]">A beat still is the repair plate. The episode clip uses the 15s timeline above.</p>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    <input className={inputClass} value={draft.title} onChange={(e) => field("title", e.target.value)} />
                    <input className={inputClass} value={draft.camera} onChange={(e) => field("camera", e.target.value)} placeholder="Camera" />
                    <select className={inputClass} value={draft.framing} onChange={(e) => field("framing", e.target.value)}>
                      {["ECU", "CU", "MCU", "MS", "WS"].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                    <input className={inputClass} value={draft.dialogue} onChange={(e) => field("dialogue", e.target.value)} placeholder="Dialogue" />
                    <input className={inputClass} value={draft.location} onChange={(e) => field("location", e.target.value)} placeholder="Location" />
                    <input className={inputClass} value={draft.wardrobe} onChange={(e) => field("wardrobe", e.target.value)} placeholder="Wardrobe" />
                  </div>
                  <textarea className={`${inputClass} mt-2 min-h-[4rem]`} value={draft.summary} onChange={(e) => field("summary", e.target.value)} />
                  <label className="mt-2 block text-[12px] font-semibold text-[#111827]">Beat still prompt</label>
                  <textarea className={`${inputClass} min-h-[5rem]`} value={draft.imagePrompt} onChange={(e) => field("imagePrompt", e.target.value)} />
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Btn type="button" variant="ghost" disabled={busy === "save"} onClick={() => void saveShot()}>
                      {busy === "save" ? "Saving…" : "Save beat"}
                    </Btn>
                    <Btn type="button" variant="ghost" disabled={Boolean(busy)} onClick={() => void still(draft)}>
                      {busy === `still-${draft.id}` ? "Still…" : "Beat still"}
                    </Btn>
                    <Btn type="button" variant="ghost" disabled={Boolean(busy) || !draft.stillUrl} onClick={() => void video(draft)}>
                      {busy === `video-${draft.id}` ? "Clip…" : "Beat clip"}
                    </Btn>
                  </div>
                </Surface>
              ) : null}
            </>
          ) : null}

          {open && stage === "review" ? (
            <div className="space-y-3">
              {(open.episodes || []).length > 1 ? (
                <div className="flex flex-wrap gap-1.5">
                  {(open.episodes || []).map((ep, i) => (
                    <button
                      key={ep.id}
                      type="button"
                      onClick={() => setEpPick(i)}
                      className={cn(stageBtn, episode?.id === ep.id ? "bg-[#111827] text-white" : "bg-[#F3F4F8] text-[#374151]")}
                    >
                      E{ep.index + 1}
                    </button>
                  ))}
                </div>
              ) : null}
              {(["Shuohao", "Manju", "Screenwriting", "Zenstory"] as const).map((group) => (
                <Surface key={group}>
                  <p className="text-[11px] font-semibold tracking-[0.16em] text-[#4B5563]">{group.toUpperCase()}</p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {reviewReport(open, episode?.index ?? 0)
                      .filter((item) => item.group === group)
                      .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
                      .map((item) => {
                        const skipped = item.text.includes("not applied");
                        return (
                          <Pill key={item.id} tone={skipped ? "muted" : item.ok ? "ready" : item.hard ? "off" : "warn"}>
                            {skipped ? "Skip" : item.ok ? "Pass" : item.hard ? "Hold" : "Check"} · {item.text}
                          </Pill>
                        );
                      })}
                  </div>
                </Surface>
              ))}
            </div>
          ) : null}

          {open && stage === "export" ? (
            <Surface>
              <p className="text-[11px] font-semibold tracking-[0.16em] text-[#4B5563]">EPISODE</p>
              <p className="mt-2 text-[13px] text-[#374151]">
                {stats.clips} / {stats.episodeTotal} episode clips. Stitch needs two.
              </p>
              <div className="mt-3 space-y-3">
                {(open.episodes || []).map((ep) => (
                  <div key={ep.id}>
                    <p className="text-[13px] font-semibold">{ep.title}</p>
                    {ep.videoUrl ? <video src={ep.videoUrl} controls className="mt-1 aspect-[9/16] max-w-[16rem] rounded-lg bg-black" /> : <p className="text-[12px] text-[#4B5563]">No clip yet.</p>}
                  </div>
                ))}
              </div>
              <Btn type="button" className="mt-3" disabled={busy === "stitch" || stats.clips < 2} onClick={() => void stitch()}>
                {busy === "stitch" ? "Stitching…" : "Stitch episodes"}
              </Btn>
              {open.episodeUrl ? <video src={open.episodeUrl} controls className="mt-3 w-full rounded-xl bg-black" /> : null}
            </Surface>
          ) : null}
          {error ? <p className="mt-3 text-[12px] text-red-600">{error}</p> : null}
        </div>

        <aside className="lg:sticky lg:top-4 lg:self-start">
          <p className="text-[11px] font-semibold tracking-[0.16em] text-[#4B5563]">SERIES</p>
          <div className="mt-2 space-y-2">
            {dramas.map((d) => {
              const clips = (d.episodes || []).filter((e) => e.videoUrl).length;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    setOpenId(d.id);
                    setEpPick(0);
                    setSelId(d.shots?.[0]?.id || "");
                  }}
                  className={cn("w-full rounded-xl border bg-white px-3 py-2 text-left text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#652DFF]", openId === d.id ? "border-[#652DFF]" : "border-[#E6E8EE]")}
                >
                  <p className="font-semibold text-[#111827]">{d.title || "Untitled series"}</p>
                  <p className="text-[11px] text-[#4B5563]">
                    {(d.episodes || []).length} episodes · {clips} clips · {d.stage}
                  </p>
                </button>
              );
            })}
            {!dramas.length ? <p className="text-[12px] text-[#9CA3AF]">None yet.</p> : null}
          </div>
          {open?.characterName ? (
            <p className="mt-4 text-[12px] text-[#4B5563]">
              Locked lead: <span className="font-semibold">{open.characterName}</span>
            </p>
          ) : null}
          {open && stage !== "script" ? (
            <div className="mt-3 flex flex-wrap gap-1">
              {(open.assets || []).map((asset) => (
                <Pill key={asset.id} tone={asset.imageUrl ? "ready" : "muted"}>
                  {asset.code}
                </Pill>
              ))}
            </div>
          ) : null}
          <Link href="/create/characters" className="mt-3 inline-block text-[12px] font-semibold text-[#652DFF]">
            Characters →
          </Link>
        </aside>
      </div>
    </Page>
  );
}
