import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { getCharacter, listCharactersLite } from "@/lib/characters";
import { createDrama, deleteDrama, getDrama, listDramas, patchAsset, patchDrama, patchEpisode, patchShot } from "@/lib/drama";
import type { DramaEpisode, DramaShot, DramaStage } from "@/lib/drama";
import { breakdownDrama } from "@/lib/drama-llm";
import { dramaEpisodeCount, dramaStylePrefix, isDramaStyle } from "@/lib/drama-style";
import { stitchDrama } from "@/lib/drama-stitch";
import { SpendCapError } from "@/lib/spend-cap";
import { generateStill } from "@/lib/stills";
import { dramaMediaDir, mediaUrlToPath } from "@/lib/paths";
import { imageEngine } from "@/lib/engines";
import { freezeStillPrompt } from "@/lib/still-motion-split";

export const runtime = "nodejs";
export const maxDuration = 300;

const STAGES = new Set<DramaStage>(["script", "assets", "board", "review", "export"]);

export async function GET() {
  return NextResponse.json({ dramas: listDramas(), characters: listCharactersLite() });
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
      const row = createDrama({
        title: body.title || "",
        script,
        characterId: char?.id,
        characterName: char?.name,
        style,
      });
      const broken = await breakdownDrama(script, { characterName: char?.name, style, episodeCount });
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
        stage: "assets",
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
      const identity = char?.identityUrl ? mediaUrlToPath(char.identityUrl) : undefined;
      const prompt = [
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
      const { buffer } = await generateStill(prompt, identity ? { face: identity } : undefined, engine);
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
      const char = asset.kind === "character" && drama.characterId ? getCharacter(drama.characterId) : undefined;
      const identity = char?.identityUrl ? mediaUrlToPath(char.identityUrl) : undefined;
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
        stillUrl: body.stillUrl,
        videoUrl: body.videoUrl,
        stillJobId: body.stillJobId,
        videoJobId: body.videoJobId,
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
