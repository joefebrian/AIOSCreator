import fs from "node:fs";
import { NextResponse } from "next/server";
import { dataRoot } from "@/lib/paths";
import { getRecreateJob, listRecreateJobs, runRecreate } from "@/lib/ugc-v3/recreate-run";
import path from "node:path";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id") || "";
  if (!id) {
    const products = (JSON.parse(fs.readFileSync(path.join(dataRoot(), "db", "products.json"), "utf8")) as { products: { id: string; title: string; images?: string[] }[] }).products
      .map((row) => ({ id: row.id, title: row.title, image: row.images?.[0] || "" }));
    const characters = (JSON.parse(fs.readFileSync(path.join(dataRoot(), "db", "characters.json"), "utf8")) as { characters: { id: string; name: string }[] }).characters
      .map((row) => ({ id: row.id, name: row.name }));
    return NextResponse.json({ jobs: listRecreateJobs(), products, characters });
  }
  const job = getRecreateJob(id);
  if (!job) return NextResponse.json({ error: "Missing job." }, { status: 404 });
  return NextResponse.json({ job });
}

export async function POST(req: Request) {
  const body = await req.json() as { clipId?: string; skillId?: string; productId?: string; characterId?: string; market?: string };
  if (!body.clipId || !body.skillId || !body.productId) {
    return NextResponse.json({ error: "Pick a sample, a skill, and a product." }, { status: 400 });
  }
  try {
    const pending = runRecreate({
      clipId: body.clipId,
      skillId: body.skillId,
      productId: body.productId,
      characterId: body.characterId,
      market: body.market,
    });
    const job = await Promise.race([
      pending,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 600)),
    ]);
    if (job) return NextResponse.json({ job });
    void pending.catch(() => undefined);
    return NextResponse.json({ job: listRecreateJobs()[0] }, { status: 202 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Recreate failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
