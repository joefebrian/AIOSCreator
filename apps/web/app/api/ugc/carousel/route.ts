import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { hasApiProvider } from "@/lib/api-providers";
import { comfyStatus } from "@/lib/comfy";
import { dataRoot } from "@/lib/paths";
import { carouselSettings } from "@/lib/ugc-v3/catalog";
import { carouselSpent, ensureBrands, listStarters, renderCarousel, topHooks } from "@/lib/ugc-v3/carousel/run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const registry = path.join(dataRoot(), "db", "ugc-v3-carousels.json");
  const jobs = fs.existsSync(registry) ? JSON.parse(fs.readFileSync(registry, "utf8")) : [];
  if (new URL(req.url).searchParams.has("archive")) {
    return NextResponse.json({ jobs: jobs.filter((entry: { id: string }) => !fs.existsSync(path.join(dataRoot(), "media", "ugc-v3", "carousel", entry.id, "batch.json"))) });
  }
  const brands = ensureBrands();
  const comfy = await comfyStatus().catch(() => ({ ok: false, error: "ComfyUI mati" }));
  const museReady = hasApiProvider("meta");
  return NextResponse.json({
    starters: listStarters().map((starter) => ({
      id: starter.id,
      name: starter.name,
      why: starter.why,
      bestFor: starter.bestFor,
      aspect: starter.dna.aspect,
      hook: starter.dna.hook,
      slides: starter.dna.slides.map((slide) => ({
        index: slide.index,
        role: slide.role,
        imageType: slide.imageType,
        faceVisible: slide.faceVisible,
        personVisible: slide.personVisible,
        productVisible: slide.productVisible,
        text: slide.text?.content || "",
        style: slide.text?.style || "plain_white",
        position: slide.text?.position || "bottom",
      })),
    })),
    brands,
    engines: carouselSettings().engines.map((engine) => {
      const seedream = engine.id.startsWith("seedream");
      const muse = engine.id === "muse-image-1.0";
      const local = engine.id === "qwen-image-2.1";
      const enabled = seedream ? false : muse ? museReady : local ? Boolean(comfy.ok) : true;
      const disabledReason = seedream
        ? "BytePlus menolak: butuh plan advanced atau premium."
        : muse && !museReady
          ? "Key Muse belum ada di Settings."
          : local && !comfy.ok
            ? "GPU worker / ComfyUI mati."
            : "";
      return { ...engine, enabled, disabledReason };
    }),
    spent: carouselSpent(),
    cap: carouselSettings().capUsd,
    hooks: Object.fromEntries(brands.map((brand) => [brand.id, topHooks(brand)])),
    jobs,
  });
}

export async function POST(req: Request) {
  const body = await req.json() as { starterId?: string; brandId?: string; characterId?: string; engineId?: string; peopleMode?: "face" | "hands" | "none" };
  if (body.engineId?.startsWith("seedream")) {
    return NextResponse.json({ error: "Seedream lewat BytePlus. Plan-nya belum aktif, jadi sesi ini tidak memanggilnya." }, { status: 400 });
  }
  if (!body.engineId || !body.starterId || !body.brandId || ((!body.peopleMode || body.peopleMode === "face") && !body.characterId)) {
    return NextResponse.json({ error: "Pilih starter, brand, creator, dan model gambar." }, { status: 400 });
  }
  const starter = listStarters().find((row) => row.id === body.starterId);
  const brand = ensureBrands().find((row) => row.id === body.brandId);
  if (!starter || !brand) return NextResponse.json({ error: "Starter atau brand tidak ada." }, { status: 400 });
  try {
    const result = await renderCarousel({
      starter,
      brand,
      characterId: body.characterId || "",
      engineId: body.engineId,
      peopleMode: body.peopleMode || "face",
      reason: "Model dipilih di halaman.",
    });
    return NextResponse.json({ id: result.id, spent: result.spent });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Generate gagal.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
