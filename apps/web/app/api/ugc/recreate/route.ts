import { after, NextResponse } from "next/server";
import { getBatch, listBatches, queueBatch, stopBatch } from "@/lib/ugc-v3/batches";
import { previousVideos } from "@/lib/ugc-v3/recreate-run";
import { studioData } from "@/lib/ugc-v3/studio-data";

export const runtime = "nodejs";
export const maxDuration = 7200;

export async function GET(req: Request) {
  try {
    const params = new URL(req.url).searchParams;
    const id = params.get("id");
    if (id) {
      const batch = getBatch(id);
      if (batch) return NextResponse.json({ batch });
      const job = previousVideos().find((item) => item.id === id);
      return job ? NextResponse.json({ job }) : NextResponse.json({ error: "Job tidak ditemukan." }, { status: 404 });
    }
    if (params.has("history")) {
      const offset = Number(params.get("offset"));
      return NextResponse.json({ batches: listBatches(Number.isSafeInteger(offset) && offset > 0 ? offset : 0) });
    }
    return NextResponse.json({ ...studioData(), jobs: previousVideos(), batches: listBatches() });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Gagal membaca data." }, { status: 400 });
  }
}

export async function POST(req: Request) {
  if (!req.headers.get("content-type")?.startsWith("application/json")) {
    return NextResponse.json({ error: "Gunakan JSON." }, { status: 415 });
  }
  try {
    const body = await req.json();
    if (body.op === "stop") {
      stopBatch(String(body.id));
      return NextResponse.json({ ok: true });
    }
    if (!body.pack || body.confirmed !== true || typeof body.id !== "string") throw new Error("Periksa naskah, izin aset dan biaya di UGC Factory.");
    if (body.pack.keepActor && body.actorConsent !== true) throw new Error("Konfirmasi izin pemeran untuk semua negara tujuan.");
    const { batch, run } = await queueBatch(body.id, body.pack, body.approvedUsd);
    if (run) after(run);
    return NextResponse.json({ batch }, { status: run ? 202 : 200 });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Batch gagal." }, { status: 400 });
  }
}
