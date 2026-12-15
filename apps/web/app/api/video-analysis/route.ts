import { maxBytes } from "@/lib/video-analysis";
import { analyzeVideo, AnalysisError, tooBig } from "@/lib/video-analysis/analyze";

export const runtime = "nodejs";
export const maxDuration = 180;

let active = false;
const response = (data: unknown, status: number) =>
  Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });

// Accept a single binary body. No filenames, URLs or client-supplied ffmpeg options.
export async function POST(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site")
    return response({ error: "Buka Video Analysis dari AIOS." }, 403);
  const mime = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (!mime || !["video/mp4", "video/quicktime", "video/webm", "application/octet-stream"].includes(mime))
    return response({ error: "Kirim satu file video." }, 415);
  if (!request.body) return response({ error: "Pilih video." }, 400);
  if (Number(request.headers.get("content-length")) > maxBytes) return response({ error: tooBig }, 413);
  if (active) return response({ error: "Server sedang menganalisis video lain. Coba lagi sebentar." }, 429);
  active = true;
  try {
    return response(await analyzeVideo(request.body, request.signal), 200);
  } catch (err) {
    if (err instanceof AnalysisError) return response({ error: err.message }, err.status);
    return response({ error: "Server gagal memproses video." }, 500);
  } finally {
    active = false;
  }
}
