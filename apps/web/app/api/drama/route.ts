import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { characterThumbUrl, getCharacter, listCharacters } from "@/lib/characters";
import { isMinorLook } from "@/lib/character-types";
import { isStory, type StoryContext } from "@/lib/drama-story";
import { localAsset, productOptions } from "@/lib/ugc-v3/studio-data";
import { createDrama, deleteDrama, getDrama, listDramas, patchAsset, patchDrama, patchEpisode, patchShot } from "@/lib/drama";
import type { DramaActs, DramaEpisode, DramaShot, DramaStage } from "@/lib/drama";
import { breakdownDrama } from "@/lib/drama-llm";
import { dramaEpisodeCount, dramaStylePrefix, isDramaStyle } from "@/lib/drama-style";
import { stitchDrama } from "@/lib/drama-stitch";
import { SpendCapError } from "@/lib/spend-cap";
import { generateStill } from "@/lib/stills";
import { dramaMediaDir } from "@/lib/paths";
import { imageEngine } from "@/lib/engines";
import { freezeStillPrompt } from "@/lib/still-motion-split";

export const runtime = "nodejs";
export const maxDuration = 300;

const STAGES = new Set<DramaStage>(["script", "assets", "board", "review", "export"]);

export async function GET() {
  const characters = listCharacters().filter((c) => !isMinorLook(c.look) && localAsset(characterThumbUrl(c) || ""))
    .map((c) => ({ id: c.id, name: c.name, thumbUrl: characterThumbUrl(c), markets: c.markets || [] }));
  return NextResponse.json({ dramas: listDramas(), characters, products: productOptions() });
}

export async function DELETE(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { id?: string };
  if (!body.id || !deleteDrama(body.id)) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}

function stageOf(raw: unknown): DramaStage | null {
  const value = raw === "generate" ? "board" : raw;
  return typeof value === "string" && STAGES.has(value as DramaStage) ? (value as DramaStage) : null;
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    action?: string;
    story?: unknown;
    acts?: DramaActs;
    hook?: string;
    logline?: string;
    shots?: DramaShot[];
    id?: string;
    shotId?: string;
    assetId?: string;
    episodeId?: string;
    title?: string;
    script?: string;
    characterId?: string;
    style?: string;
    videoModel?: string;
    episodeCount?: number;
    stillUrl?: string;
    videoUrl?: string;
    stillJobId?: string;
    videoJobId?: string;
    stage?: string;
    prompt?: string;
    lock?: string;
    shot?: Partial<DramaShot>;
    episode?: Partial<DramaEpisode>;
  };
  try {
    if (body.action === "create") {
      const script = (body.script || "").trim();
      if (!script) return NextResponse.json({ error: "paste a script or logline" }, { status: 400 });
      const char = body.characterId ? getCharacter(body.characterId) : undefined;
      const style = body.style && isDramaStyle(body.style) ? body.style : "photoreal";
      const episodeCount = dramaEpisodeCount(body.episodeCount);
      let story: StoryContext | undefined;
      if (body.story !== undefined) {
        const raw = body.story;
        if (!isStory(raw)) return NextResponse.json({ error: "Periksa pengaturan cerita." }, { status: 400 });
        if (body.characterId && (!char || isMinorLook(char.look) || !char.markets?.includes(raw.market) || !localAsset(characterThumbUrl(char) || ""))) {
          return NextResponse.json({ error: "Periksa foto dan izin pemeran di negara ini." }, { status: 400 });
        }
        const { genre, role, productId, market, locale, ending, scene } = raw;
        const item = productId ? productOptions().find((p) => p.id === productId) : undefined;
        if (productId && !item) return NextResponse.json({ error: "Produk tidak ditemukan. Pilih ulang dari katalog." }, { status: 400 });
        story = { genre, role, productId, market, locale, ending, scene,
          product: item && { name: item.names[locale] || item.name, image: item.image, facts: item.facts } };
      }
      // A failed model request must not leave an empty series in the operator's library.
      const broken = await breakdownDrama(script, { characterName: char?.name, style, episodeCount, story });
      const row = createDrama({
        story,
        title: body.title || "",
        script,
        characterId: char?.id,
        characterName: char?.name,
        style,
      });
      const next = patchDrama(row.id, {
        title: body.title?.trim() || broken.title,
        logline: broken.logline,
        hook: broken.hook,
        acts: broken.acts,
        stylePrefix: broken.stylePrefix || dramaStylePrefix(style),
        entities: broken.entities,
        assets: broken.assets,
        episodes: broken.episodes,
        shots: broken.shots,
        stage: "script",
        style,
        videoModel: body.videoModel || "seedance-2-5",
      });
      return NextResponse.json(next);
    }

    if (body.action === "model") {
      const next = patchDrama(String(body.id || ""), { videoModel: body.videoModel || "seedance-2-5" });
      if (!next) return NextResponse.json({ error: "not found" }, { status: 404 });
      return NextResponse.json(next);
    }

    if (body.action === "stage") {
      const stage = stageOf(body.stage);
      if (!stage) return NextResponse.json({ error: "bad stage" }, { status: 400 });
      const next = patchDrama(String(body.id || ""), { stage });
      if (!next) return NextResponse.json({ error: "not found" }, { status: 404 });
      return NextResponse.json(next);
    }

    if (body.action === "save-board") {
      const drama = getDrama(String(body.id || ""));
      const ep = drama?.episodes.find((e) => e.id === body.episode?.id);
      if (!drama || !ep || !body.episode || !Array.isArray(body.shots)) {
        return NextResponse.json({ error: "Episode tidak ditemukan." }, { status: 404 });
      }
      const text = (value: unknown, fallback: string) => typeof value === "string" ? value.trim() : fallback;
      const shots = drama.shots.map((s) => {
        const edit = s.episodeIndex === ep.index && body.shots?.find((item) => item.id === s.id);
        if (!edit) return s;
        return { ...s, title: text(edit.title, s.title), dialogue: text(edit.dialogue, s.dialogue),
          summary: text(edit.summary, s.summary), camera: text(edit.camera, s.camera),
          framing: ["ECU", "CU", "MCU", "MS", "WS"].includes(edit.framing) ? edit.framing : s.framing,
          location: text(edit.location, s.location), wardrobe: text(edit.wardrobe, s.wardrobe),
          imagePrompt: text(edit.imagePrompt, s.imagePrompt), videoPrompt: text(edit.videoPrompt, s.videoPrompt) };
      });
      const edit = body.episode;
      const episodes = drama.episodes.map((e) => e.id !== ep.id ? e : { ...e, hook: text(edit.hook, e.hook),
        screenplay: text(edit.screenplay, e.screenplay), timeline: text(edit.timeline, e.timeline).replace(/(\d)\s*[–—]\s*(?=\d)/g, "$1-"),
        sound: text(edit.sound, e.sound), tail: text(edit.tail, e.tail), blocking: text(edit.blocking, e.blocking) });
      const acts = { ...drama.acts };
      for (const key of Object.keys(acts) as (keyof DramaActs)[]) acts[key] = text(body.acts?.[key], acts[key]);
      return NextResponse.json(patchDrama(drama.id, { shots, episodes, acts,
        title: text(body.title, drama.title) || drama.title, hook: text(body.hook, drama.hook), logline: text(body.logline, drama.logline) }));
    }

    if (body.action === "save-shot") {
      const next = patchShot(String(body.id || ""), String(body.shotId || ""), body.shot || {});
      if (!next) return NextResponse.json({ error: "not found" }, { status: 404 });
      return NextResponse.json(next);
    }

    if (body.action === "rename") {
      const title = (body.title || "").trim();
      if (!title) return NextResponse.json({ error: "title required" }, { status: 400 });
      const next = patchDrama(String(body.id || ""), { title });
      if (!next) return NextResponse.json({ error: "not found" }, { status: 404 });
      return NextResponse.json(next);
    }

    if (body.action === "save-asset") {
      const patch: { prompt?: string; lock?: string } = {};
      if (typeof body.prompt === "string") patch.prompt = body.prompt;
      if (typeof body.lock === "string") patch.lock = body.lock;
      const next = patchAsset(String(body.id || ""), String(body.assetId || ""), patch);
      if (!next) return NextResponse.json({ error: "not found" }, { status: 404 });
      return NextResponse.json(next);
    }

    if (body.action === "save-episode") {
      const src = body.episode || {};
      const next = patchEpisode(String(body.id || ""), String(body.episodeId || ""), {
        hook: src.hook,
        screenplay: src.screenplay,
        timeline: src.timeline,
        sound: src.sound,
        refs: src.refs,
        tail: src.tail,
        blocking: src.blocking,
      });
      if (!next) return NextResponse.json({ error: "not found" }, { status: 404 });
      return NextResponse.json(next);
    }

    if (body.action === "still") {
      const drama = getDrama(String(body.id || ""));
      const shot = drama?.shots.find((s) => s.id === body.shotId);
      if (!drama || !shot) return NextResponse.json({ error: "shot not found" }, { status: 404 });
      const char = drama.characterId ? getCharacter(drama.characterId) : undefined;
      const identity = char ? localAsset(characterThumbUrl(char) || "") : undefined;
      if (drama.story && drama.characterId && (!char || isMinorLook(char.look) || !char.markets?.includes(drama.story.market) || !identity)) {
        return NextResponse.json({ error: "Periksa foto dan izin pemeran di negara ini." }, { status: 400 });
      }
      const product = drama.story?.product;
      const photo = product?.image ? localAsset(product.image) : "";
      if (product?.image && !photo) {
        return NextResponse.json({ error: "Foto produk sudah tidak tersedia. Buat versi baru dengan foto dari katalog." }, { status: 400 });
      }
      const prompt = [
        photo ? "Use the catalog reference for " + product?.name + " only if visible in this beat. Preserve the item, never copy a catalog model." : "",
        char ? `Same person as @${char.name}. Keep the exact face, hair, and identity.` : "",
        drama.stylePrefix,
        shot.framing ? `${shot.framing} framing.` : "",
        shot.location ? `Location: ${shot.location}.` : "",
        shot.wardrobe ? `Wardrobe: ${shot.wardrobe}.` : "",
        shot.emotion ? `Expression: ${shot.emotion}.` : "",
        freezeStillPrompt(shot.imagePrompt, true),
        "One beat, one location, 9:16. No readable text.",
      ]
        .filter(Boolean)
        .join(" ");
      const engine = imageEngine().id;
      const { buffer } = await generateStill(prompt, { face: identity, extra: photo ? [photo] : [] }, engine, { aspect: "9:16" });
      const dir = dramaMediaDir(drama.id);
      fs.mkdirSync(dir, { recursive: true });
      const dest = path.join(dir, `${shot.id}.png`);
      fs.writeFileSync(dest, buffer);
      const stillUrl = `/api/media/drama/${drama.id}/${shot.id}.png`;
      return NextResponse.json(patchShot(drama.id, shot.id, { stillUrl }));
    }

    if (body.action === "asset-still") {
      const drama = getDrama(String(body.id || ""));
      const asset = drama?.assets.find((a) => a.id === body.assetId);
      if (!drama || !asset) return NextResponse.json({ error: "asset not found" }, { status: 404 });
      if (asset.code === "P01" && drama.story?.product?.image) {
        return NextResponse.json({ error: "Foto produk mengikuti katalog." }, { status: 400 });
      }
      const linkedLead = asset.kind === "character" && asset.code === "C01" && drama.characterId;
      const char = linkedLead ? getCharacter(linkedLead) : undefined;
      const identity = char ? localAsset(characterThumbUrl(char) || "") : undefined;
      if (drama.story && linkedLead && (!char || isMinorLook(char.look) || !char.markets?.includes(drama.story.market) || !identity)) {
        return NextResponse.json({ error: "Periksa foto dan izin pemeran di negara ini." }, { status: 400 });
      }
      const prompt = [
        asset.kind === "character" && char ? `Same person as @${char.name}. Keep the exact face.` : "",
        drama.stylePrefix,
        asset.kind === "character" ? "Full body, front view, plain white background, shoes visible, arms at the sides, neutral face." : "",
        asset.kind === "scene" ? "Empty location plate. No people. No readable text." : "",
        asset.kind === "prop" ? "One object on a plain white background. No people. No readable text." : "",
        asset.prompt,
      ]
        .filter(Boolean)
        .join(" ");
      const engine = imageEngine().id;
      const { buffer } = await generateStill(prompt, identity ? { face: identity } : undefined, engine);
      const dir = dramaMediaDir(drama.id);
      fs.mkdirSync(dir, { recursive: true });
      const file = `asset-${asset.code.replace(/[^a-z0-9-]/gi, "")}.png`;
      fs.writeFileSync(path.join(dir, file), buffer);
      const imageUrl = `/api/media/drama/${drama.id}/${file}`;
      return NextResponse.json(patchAsset(drama.id, asset.id, { imageUrl }));
    }

    if (body.action === "link") {
      const next = patchShot(String(body.id || ""), String(body.shotId || ""), {
        ...(body.stillUrl ? { stillUrl: body.stillUrl, stillJobId: body.stillJobId } : {}),
        ...(body.videoUrl ? { videoUrl: body.videoUrl, videoJobId: body.videoJobId } : {}),
      });
      if (!next) return NextResponse.json({ error: "not found" }, { status: 404 });
      return NextResponse.json(next);
    }

    if (body.action === "link-episode") {
      const next = patchEpisode(String(body.id || ""), String(body.episodeId || ""), {
        videoUrl: body.videoUrl,
        videoJobId: body.videoJobId,
      });
      if (!next) return NextResponse.json({ error: "not found" }, { status: 404 });
      return NextResponse.json(next);
    }

    if (body.action === "stitch") {
      const drama = getDrama(String(body.id || ""));
      if (!drama) return NextResponse.json({ error: "not found" }, { status: 404 });
      const episodeUrls = drama.episodes.map((e) => e.videoUrl).filter(Boolean) as string[];
      const shotUrls = drama.shots.map((s) => s.videoUrl).filter(Boolean) as string[];
      const urls = episodeUrls.length >= 2 ? episodeUrls : shotUrls;
      if (urls.length < 2) return NextResponse.json({ error: "need at least two episode clips" }, { status: 400 });
      const episodeUrl = await stitchDrama(drama.id, urls);
      return NextResponse.json(patchDrama(drama.id, { episodeUrl, stage: "export" }));
    }

    return NextResponse.json({ error: "unknown action" }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status = err instanceof SpendCapError ? 402 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
