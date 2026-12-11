import fs from "node:fs";
import path from "node:path";
import { templateClipPath } from "./factory-template-clips";
import { buildBlueprint, formatReferenceEvidence, type EvidencePiece, type ReferenceBrief } from "./factory-wizard";
import { measurePlayableVideo } from "./ugc-reference-import";
import { observeStoredFrames, transcribeStoredAudio } from "./ugc-references";

type CachePart = {
  size: number;
  mtimeMs: number;
  measured?: EvidencePiece;
  speech?: { segments: EvidencePiece["segments"]; error: string | null };
  vision?: { frames: EvidencePiece["frames"]; framing: string | null; pacing: string | null; demo: string | null; error: string | null };
};

function cacheFile(video: string) {
  return video.replace(/\.mp4$/i, ".evidence.json");
}

function readCache(video: string, size: number, mtimeMs: number): CachePart | null {
  const file = cacheFile(video);
  if (!fs.existsSync(file)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as CachePart;
    if (parsed.size !== size || parsed.mtimeMs !== mtimeMs) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(video: string, part: CachePart) {
  const file = cacheFile(video);
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(part));
  fs.renameSync(tmp, file);
}

/** Reads the template mp4. A missing file stays missing. Failed speech or frames stay failed in the packet. */
export async function buildReferenceEvidence(referenceId: string) {
  const video = templateClipPath(referenceId);
  if (!video) {
    const packet = formatReferenceEvidence({
      filePresent: false,
      fileError: referenceId ? `Clip ${referenceId} has no video file.` : "No reference clip is selected.",
    });
    return { ...packet, beats: [], cached: false };
  }
  const stat = fs.statSync(video);
  const cache = readCache(video, stat.size, stat.mtimeMs) || { size: stat.size, mtimeMs: stat.mtimeMs };
  let measured = cache.measured;
  if (!measured?.durationSec) {
    try {
      const probe = await measurePlayableVideo(video);
      measured = {
        filePresent: true,
        durationSec: Math.round(probe.durationSec * 10) / 10,
        width: probe.width,
        height: probe.height,
        cuts: probe.cuts,
        sceneError: probe.sceneError,
        hasAudio: probe.hasAudio,
        meanVolumeDb: probe.meanVolumeDb,
        maxVolumeDb: probe.maxVolumeDb,
      };
      cache.measured = measured;
    } catch (err) {
      const packet = formatReferenceEvidence({
        filePresent: true,
        fileError: err instanceof Error ? err.message : "The reference video could not be measured.",
        sceneError: err instanceof Error ? err.message : "The reference video could not be measured.",
        speechError: "not run because the video could not be measured",
        visionError: "not run because the video could not be measured",
      });
      return { ...packet, beats: [], status: "failed" as const, cached: false };
    }
  }
  if (!cache.speech || cache.speech.error) {
    if (measured.hasAudio === false) cache.speech = { segments: [], error: null };
    else {
      const speech = await transcribeStoredAudio(video, measured.durationSec || 0);
      cache.speech = { segments: speech.segments, error: speech.error };
    }
  }
  if (!cache.vision || cache.vision.error) {
    const visual = await observeStoredFrames(video, measured.durationSec || 0);
    cache.vision = {
      frames: visual.note.actions,
      framing: visual.note.framing,
      pacing: visual.note.pacing,
      demo: visual.note.demo,
      error: visual.error,
    };
  }
  writeCache(video, cache);
  const beats = buildBlueprint({
    durationSec: measured?.durationSec || 0,
    cuts: measured?.cuts,
    frames: cache.vision?.frames,
    segments: cache.speech?.segments,
  });
  const packet = formatReferenceEvidence({
    ...measured,
    filePresent: true,
    segments: cache.speech?.segments || [],
    speechError: cache.speech?.error,
    frames: cache.vision?.frames || [],
    framing: cache.vision?.framing,
    pacing: cache.vision?.pacing,
    demo: cache.vision?.demo,
    visionError: cache.vision?.error,
  });
  return { ...packet, beats, cached: false };
}

export function evidenceCachePath(referenceId: string) {
  const video = templateClipPath(referenceId);
  return video ? cacheFile(video) : path.join(referenceId, "missing");
}

function briefFile(video: string) {
  return video.replace(/\.mp4$/i, ".brief.json");
}

export function readStoredBrief(referenceId: string, size: number, mtimeMs: number): ReferenceBrief | null {
  const video = templateClipPath(referenceId);
  if (!video) return null;
  const file = briefFile(video);
  if (!fs.existsSync(file)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as { size?: number; mtimeMs?: number; brief?: ReferenceBrief };
    if (parsed.size !== size || parsed.mtimeMs !== mtimeMs || !parsed.brief) return null;
    return parsed.brief;
  } catch {
    return null;
  }
}

export function writeStoredBrief(referenceId: string, size: number, mtimeMs: number, brief: ReferenceBrief) {
  const video = templateClipPath(referenceId);
  if (!video) return;
  const file = briefFile(video);
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ size, mtimeMs, brief }));
  fs.renameSync(tmp, file);
}
