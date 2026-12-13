import fs from "node:fs";
import path from "node:path";

function mimeOf(file: string) {
  const lower = file.toLowerCase();
  if (lower.endsWith(".wav")) return "audio/wav";
  if (lower.endsWith(".mp4")) return "video/mp4";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  return "audio/mpeg";
}

async function assertFileUrl(url: string) {
  const probe = await fetch(url, { headers: { Range: "bytes=0-15" }, signal: AbortSignal.timeout(30_000) });
  const type = (probe.headers.get("content-type") || "").toLowerCase();
  if (!probe.ok || type.includes("text/html")) throw new Error("The public URL did not return the media file.");
  return url;
}

/** Wan and Seedance accept reference audio only as a public https URL. tmpfiles is up; uguu.se did not resolve. */
export async function publicHttpsUrl(file: string) {
  if (/^https:\/\//i.test(file)) return assertFileUrl(file);
  const buf = fs.readFileSync(file);
  const name = path.basename(file).replace(/[^\w.-]+/g, "_") || "media.bin";
  const form = new FormData();
  form.set("file", new Blob([new Uint8Array(buf)], { type: mimeOf(file) }), name);
  const res = await fetch("https://tmpfiles.org/api/v1/upload", {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(180_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Reference audio needs a public URL. The temporary host failed (${res.status}).`);
  let page = "";
  try {
    page = String((JSON.parse(text) as { data?: { url?: string } }).data?.url || "");
  } catch {
    page = "";
  }
  if (!page.startsWith("https://tmpfiles.org/")) throw new Error("Reference audio needs a public URL. The temporary host did not return one.");
  const listing = page.includes("/dl/") ? page : page.replace("https://tmpfiles.org/", "https://tmpfiles.org/dl/");
  const html = await (await fetch(listing, { signal: AbortSignal.timeout(30_000) })).text();
  const direct = html.match(/https:\/\/tmpfiles\.org\/dl\/\d+\.[a-z0-9]+\/[^"'\\\s>]+/i)?.[0] || "";
  if (!direct) throw new Error("Reference audio needs a public URL. The temporary host did not return a file.");
  return assertFileUrl(direct);
}
