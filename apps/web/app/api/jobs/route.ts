import { NextResponse } from "next/server";
import { comfyQueueBusy } from "@/lib/comfy";
import { jobOccupiesGpu } from "@/lib/job-gpu";
import { jobBelongsToCharacter, listJobs, listOpenJobs, liveModules, updateJob } from "@/lib/store";

export const runtime = "nodejs";

const STALE_MS = 12 * 60 * 1000;

async function reapStaleRunningJobs() {
  const gpuBusy = await comfyQueueBusy();
  if (gpuBusy) return;
  const now = Date.now();
  for (const j of listJobs()) {
    if (!jobOccupiesGpu(j)) continue;
    const t = Date.parse(j.updatedAt || j.createdAt);
    if (!Number.isFinite(t) || now - t < STALE_MS) continue;
    updateJob(j.id, { status: "failed", error: "stale - GPU idle, job process died" });
  }
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const characterId = url.searchParams.get("characterId") || "";
  const productId = url.searchParams.get("productId") || "";
  const source = url.searchParams.get("source") || "";
  const live = url.searchParams.get("live") === "1";
  if (live) {
    return NextResponse.json({ jobs: listOpenJobs() });
  }
  await reapStaleRunningJobs();
  const all = listJobs();
  let scoped = all;
  if (characterId) scoped = scoped.filter((j) => jobBelongsToCharacter(j, characterId));
  if (productId) scoped = scoped.filter((j) => j.productId === productId || (j.input || "").includes(productId));
  if (source) scoped = scoped.filter((j) => j.source === source).slice(0, 12);
  const modules = liveModules(all);
  return NextResponse.json({
    jobs: scoped,
    liveModules: modules,
    modulesLive: modules.length,
    modulesTotal: 7,
  });
}
