import type { StoryContext } from "./drama-story";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import { dramasFile } from "./paths";
import { dramaStylePrefix, isDramaStyle, type DramaStyle } from "./drama-style";

export type ShotStatus = "draft" | "prepared" | "still" | "video";
export type DramaStage = "script" | "assets" | "board" | "review" | "export";
export type ShotSize = "ECU" | "CU" | "MCU" | "MS" | "WS";
export type DramaAssetKind = "character" | "scene" | "prop";

export type DramaEntities = {
  characters: string[];
  scenes: string[];
  props: string[];
  costumes: string[];
};

export type DramaActs = {
  setup: string;
  rise: string;
  turn: string;
  close: string;
};

export type DramaAsset = {
  id: string;
  code: string;
  kind: DramaAssetKind;
  name: string;
  role: string;
  prompt: string;
  lock?: string;
  imageUrl?: string;
};

export type DramaEpisode = {
  id: string;
  index: number;
  title: string;
  hook: string;
  screenplay: string;
  timeline: string;
  sound: string;
  refs: string;
  tail: string;
  blocking: string;
  videoUrl?: string;
  videoJobId?: string;
};

export type DramaShot = {
  id: string;
  index: number;
  episodeIndex: number;
  title: string;
  summary: string;
  dialogue: string;
  durationSec: number;
  imagePrompt: string;
  videoPrompt: string;
  framing: ShotSize;
  camera: string;
  emotion: string;
  location: string;
  wardrobe: string;
  cast: string[];
  stillUrl?: string;
  videoUrl?: string;
  stillJobId?: string;
  videoJobId?: string;
};

export type Drama = {
  id: string;
  title: string;
  logline: string;
  hook: string;
  script: string;
  story?: StoryContext;
  characterId?: string;
  characterName?: string;
  aspect: "9:16";
  style: DramaStyle;
  stylePrefix: string;
  videoModel?: string;
  stage: DramaStage;
  acts: DramaActs;
  entities: DramaEntities;
  assets: DramaAsset[];
  episodes: DramaEpisode[];
  shots: DramaShot[];
  episodeUrl?: string;
  createdAt: string;
  updatedAt: string;
};

type Store = { dramas: Drama[] };

const EMPTY_ENTITIES: DramaEntities = { characters: [], scenes: [], props: [], costumes: [] };
const EMPTY_ACTS: DramaActs = { setup: "", rise: "", turn: "", close: "" };

function padCode(prefix: string, n: number) {
  return `${prefix}${String(n).padStart(2, "0")}`;
}

function migrateShot(s: Partial<DramaShot>, i: number): DramaShot {
  return {
    id: s.id || randomUUID(),
    index: s.index ?? i,
    episodeIndex: Number.isFinite(s.episodeIndex) ? Number(s.episodeIndex) : 0,
    title: s.title || `Beat ${i + 1}`,
    summary: s.summary || "",
    dialogue: s.dialogue || "",
    durationSec: Math.min(15, Math.max(2, Number(s.durationSec) || 3)),
    imagePrompt: s.imagePrompt || "",
    videoPrompt: s.videoPrompt || "",
    framing: (s.framing as ShotSize) || "MCU",
    camera: s.camera || "slow push-in",
    emotion: s.emotion || "",
    location: s.location || "",
    wardrobe: s.wardrobe || "",
    cast: Array.isArray(s.cast) ? s.cast : [],
    stillUrl: s.stillUrl,
    videoUrl: s.videoUrl,
    stillJobId: s.stillJobId,
    videoJobId: s.videoJobId,
  };
}

function migrateAsset(a: Partial<DramaAsset>, dramaId: string, i: number): DramaAsset {
  const kind: DramaAssetKind = a.kind === "scene" || a.kind === "prop" || a.kind === "character" ? a.kind : "character";
  const prefix = kind === "scene" ? "S" : kind === "prop" ? "P" : "C";
  const code = String(a.code || padCode(prefix, i + 1)).toUpperCase();
  return {
    id: a.id || `asset-${dramaId}-${code}`,
    code,
    kind,
    name: a.name || code,
    role: a.role || "",
    prompt: a.prompt || "",
    lock: a.lock || "",
    imageUrl: a.imageUrl,
  };
}

function migrateEpisode(e: Partial<DramaEpisode>, dramaId: string, i: number): DramaEpisode {
  return {
    id: e.id || `ep-${dramaId}-${i}`,
    index: e.index ?? i,
    title: e.title || `Episode ${i + 1}`,
    hook: e.hook || "",
    screenplay: e.screenplay || "",
    timeline: e.timeline || "",
    sound: e.sound || "Effects only. No music. No burned-in subtitles.",
    refs: e.refs || "",
    tail: e.tail || "",
    blocking: e.blocking || "",
    videoUrl: e.videoUrl,
    videoJobId: e.videoJobId,
  };
}

function assetsFromEntities(dramaId: string, ent: DramaEntities): DramaAsset[] {
  const rows: DramaAsset[] = [];
  ent.characters.forEach((name, i) => {
    if (name.trim()) rows.push(migrateAsset({ kind: "character", name: name.trim(), code: padCode("C", i + 1) }, dramaId, i));
  });
  ent.scenes.forEach((name, i) => {
    if (name.trim()) rows.push(migrateAsset({ kind: "scene", name: name.trim(), code: padCode("S", i + 1) }, dramaId, i));
  });
  ent.props.forEach((name, i) => {
    if (name.trim()) rows.push(migrateAsset({ kind: "prop", name: name.trim(), code: padCode("P", i + 1) }, dramaId, i));
  });
  return rows;
}

function episodeFromShots(dramaId: string, shots: DramaShot[]): DramaEpisode {
  let t = 0;
  const lines = shots.map((s) => {
    const start = t;
    t += s.durationSec;
    const line = s.summary || s.videoPrompt || s.title;
    return `${start}-${t}s: ${s.camera}. ${line}`;
  });
  return migrateEpisode(
    {
      id: `ep-${dramaId}-0`,
      index: 0,
      title: "Episode 1",
      timeline: lines.join("\n"),
      screenplay: shots
        .map((s) => (s.summary ? `△ ${s.summary}` : ""))
        .filter(Boolean)
        .join("\n"),
    },
    dramaId,
    0,
  );
}

function migrateDrama(d: Partial<Drama> & { id: string }): Drama {
  const shots = (d.shots || []).map(migrateShot);
  const episodes =
    Array.isArray(d.episodes) && d.episodes.length
      ? d.episodes.map((e, i) => migrateEpisode(e, d.id, i))
      : shots.length
        ? [episodeFromShots(d.id, shots)]
        : [];
  const entities = d.entities || EMPTY_ENTITIES;
  const assets =
    Array.isArray(d.assets) && d.assets.length ? d.assets.map((a, i) => migrateAsset(a, d.id, i)) : assetsFromEntities(d.id, entities);
  const style = d.style && isDramaStyle(d.style) ? d.style : "photoreal";
  const incomingStage = d.stage as string | undefined;
  const rawStage = incomingStage === "generate" ? "board" : incomingStage;
  const stage: DramaStage =
    rawStage === "script" || rawStage === "assets" || rawStage === "board" || rawStage === "review" || rawStage === "export"
      ? rawStage
      : d.episodeUrl || episodes.some((e) => e.videoUrl)
        ? "export"
        : shots.length
          ? "board"
          : "script";
  return {
    id: d.id,
    title: d.title || "Untitled",
    logline: d.logline || "",
    hook: d.hook || "",
    script: d.script || "",
    story: d.story,
    characterId: d.characterId,
    characterName: d.characterName,
    aspect: "9:16",
    style,
    stylePrefix: d.stylePrefix || dramaStylePrefix(style),
    videoModel: d.videoModel || "seedance-2-5",
    stage,
    acts: { ...EMPTY_ACTS, ...(d.acts || {}) },
    entities,
    assets,
    episodes,
    shots,
    episodeUrl: d.episodeUrl,
    createdAt: d.createdAt || new Date().toISOString(),
    updatedAt: d.updatedAt || new Date().toISOString(),
  };
}

function shotStatus(s: DramaShot): ShotStatus {
  if (s.videoUrl) return "video";
  if (s.stillUrl) return "still";
  if (s.imagePrompt && s.videoPrompt) return "prepared";
  return "draft";
}

export function dramaShotStatus(s: DramaShot) {
  return shotStatus(s);
}

export function dramaReadyCount(d: Drama) {
  const prepared = d.shots.filter((s) => shotStatus(s) !== "draft").length;
  const stills = d.shots.filter((s) => s.stillUrl).length;
  const videos = d.episodes.filter((e) => e.videoUrl).length || d.shots.filter((s) => s.videoUrl).length;
  const totalSec = d.episodes.length ? d.episodes.length * 15 : d.shots.reduce((n, s) => n + (s.durationSec || 0), 0);
  return { prepared, stills, videos, total: d.shots.length, totalSec };
}

function readStore(): Store {
  const file = dramasFile();
  if (!fs.existsSync(file)) return { dramas: [] };
  try {
    const p = JSON.parse(fs.readFileSync(file, "utf8")) as Store;
    return { dramas: Array.isArray(p.dramas) ? p.dramas.map(migrateDrama) : [] };
  } catch {
    return { dramas: [] };
  }
}

function writeStore(store: Store) {
  fs.writeFileSync(dramasFile(), JSON.stringify(store, null, 2), "utf8");
}

export function listDramas() {
  return readStore().dramas.slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function getDrama(id: string) {
  return readStore().dramas.find((d) => d.id === id);
}

export function upsertDrama(row: Drama) {
  const store = readStore();
  const i = store.dramas.findIndex((d) => d.id === row.id);
  const next = migrateDrama({ ...row, updatedAt: new Date().toISOString() });
  if (i < 0) store.dramas.unshift(next);
  else store.dramas[i] = next;
  writeStore(store);
  return next;
}

export function createDrama(input: {
  title: string;
  script: string;
  story?: StoryContext;
  logline?: string;
  characterId?: string;
  characterName?: string;
  style?: DramaStyle;
}): Drama {
  const now = new Date().toISOString();
  const style = input.style && isDramaStyle(input.style) ? input.style : "photoreal";
  return upsertDrama({
    id: randomUUID(),
    title: input.title.trim() || "Untitled short drama",
    logline: (input.logline || "").trim(),
    hook: "",
    script: input.script.trim(),
    story: input.story,
    characterId: input.characterId,
    characterName: input.characterName,
    aspect: "9:16",
    style,
    stylePrefix: dramaStylePrefix(style),
    stage: "script",
    acts: EMPTY_ACTS,
    entities: EMPTY_ENTITIES,
    assets: [],
    episodes: [],
    shots: [],
    createdAt: now,
    updatedAt: now,
  });
}

export function patchDrama(id: string, patch: Partial<Drama>) {
  const cur = getDrama(id);
  if (!cur) return null;
  return upsertDrama({ ...cur, ...patch, id: cur.id, createdAt: cur.createdAt });
}

export function patchShot(dramaId: string, shotId: string, patch: Partial<DramaShot>) {
  const cur = getDrama(dramaId);
  if (!cur) return null;
  const shots = cur.shots.map((s) => (s.id === shotId ? migrateShot({ ...s, ...patch, id: s.id, index: s.index }, s.index) : s));
  return upsertDrama({ ...cur, shots });
}

export function patchAsset(dramaId: string, assetId: string, patch: Partial<DramaAsset>) {
  const cur = getDrama(dramaId);
  if (!cur) return null;
  const assets = cur.assets.map((a) => (a.id === assetId ? migrateAsset({ ...a, ...patch, id: a.id, code: a.code, kind: a.kind }, dramaId, 0) : a));
  return upsertDrama({ ...cur, assets });
}

export function patchEpisode(dramaId: string, episodeId: string, patch: Partial<DramaEpisode>) {
  const cur = getDrama(dramaId);
  if (!cur) return null;
  const episodes = cur.episodes.map((e) =>
    e.id === episodeId ? migrateEpisode({ ...e, ...patch, id: e.id, index: e.index }, dramaId, e.index) : e,
  );
  return upsertDrama({ ...cur, episodes });
}

export function deleteDrama(id: string) {
  const store = readStore();
  const n = store.dramas.length;
  store.dramas = store.dramas.filter((d) => d.id !== id);
  if (store.dramas.length === n) return false;
  writeStore(store);
  return true;
}
