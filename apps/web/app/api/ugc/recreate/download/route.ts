import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { ZipFile } from "yazl";
import { getBatch } from "@/lib/ugc-v3/batches";
import { isActive } from "@/lib/ugc-v3/studio";
import { localAsset } from "@/lib/ugc-v3/studio-data";

export const runtime = "nodejs";

export async function GET(req: Request) {
  try {
    const batch = getBatch(new URL(req.url).searchParams.get("id") || "");
    if (!batch) return NextResponse.json({ error: "Batch tidak ditemukan." }, { status: 404 });
    if (isActive(batch)) return NextResponse.json({ error: "Tunggu batch selesai." }, { status: 409 });
    const files: { file: string; name: string }[] = [];
    const carousel = batch.recipe.mode === "carousel";
    for (const row of batch.results) {
      if (!row.file) continue;
      const add = (url: string) => {
        const file = localAsset(url);
        if (!file) throw new Error("Ada file yang sudah dipindahkan atau dihapus.");
        files.push({ file, name: row.market + "/" + path.basename(file) });
      };
      if (carousel) {
        const folder = row.file.slice(0, row.file.lastIndexOf("/") + 1);
        row.lines.forEach((_, index) => add(folder + "slides/" + String(index + 1).padStart(2, "0") + ".png"));
      } else {
        for (const url of new Set([row.file, row.clean, row.subtitles])) if (url) add(url);
      }
      if (row.post) add(row.post);
    }
    if (!files.length) throw new Error("Belum ada file untuk diunduh.");
    const zip = new ZipFile();
    const output = zip.outputStream as Readable;
    zip.on("error", (error: Error) => output.destroy(error));
    // Already-compressed files are opened lazily. No second copy of a multi-market render on disk.
    for (const { file, name } of files) {
      zip.addReadStreamLazy(name, { compress: false, size: fs.statSync(file).size }, (ready) => {
        const input = fs.createReadStream(file);
        const abort = () => input.destroy();
        output.once("close", abort);
        input.once("close", () => output.off("close", abort));
        input.once("error", (err) => output.destroy(err));
        ready(null, input);
      });
    }
    const summary = batch.results.map(({ market, locale, status, file, spent }) => ({
      market, locale, status, included: Boolean(file), estimatedUsd: spent,
    }));
    zip.addBuffer(Buffer.from(JSON.stringify({ product: batch.name, batch: batch.id, results: summary }, null, 2)), "manifest.json");
    zip.end();
    return new Response(Readable.toWeb(output) as ReadableStream, {
      headers: {
        "Content-Type": "application/zip", "Cache-Control": "no-store",
        "Content-Disposition": `attachment; filename="UGC-${batch.results.map((row) => row.market).join("-")}-${batch.id.slice(0, 8)}.zip"`,
      },
    });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Unduhan gagal." }, { status: 400 });
  }
}
