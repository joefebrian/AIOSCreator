import fs from "node:fs";
import { logCloudUsage } from "../cloud-usage";
import { listUsableAccounts } from "../api-providers";
import { assertSpendAllowed } from "../spend-cap";

export type TimedWord = { w: string; start: number; end: number };

export function whisperKey() {
  const rows = listUsableAccounts("openai");
  const llm = rows.find((row) => !/character/i.test(`${row.label} ${row.note || ""}`));
  return llm?.apiKey || process.env.OPENAI_API_KEY || "";
}

export async function whisperWords(file: string, durationSec: number, language?: string, jobId?: string): Promise<TimedWord[]> {
  const started = Date.now();
  const key = whisperKey();
  if (!key) throw new Error("Whisper needs an OpenAI key.");
  assertSpendAllowed({ model: "qwen3-vl-plus", tokens: Math.max(50_000, Math.round(durationSec * 1_000)) });
  const bytes = fs.readFileSync(file);
  const form = new FormData();
  form.set("file", new Blob([new Uint8Array(bytes)], { type: file.endsWith(".mp4") ? "video/mp4" : "audio/wav" }), file.endsWith(".mp4") ? "video.mp4" : "speech.wav");
  if (language) form.set("language", language === "fil" ? "tl" : language);
  form.set("model", "whisper-1");
  form.set("response_format", "verbose_json");
  form.append("timestamp_granularities[]", "word");
  form.append("timestamp_granularities[]", "segment");
  const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body: form,
    signal: AbortSignal.timeout(180_000),
  });
  const raw = await res.text();
  if (!res.ok) throw new Error(raw.replace(/sk-[A-Za-z0-9_-]+/g, "sk-…").slice(0, 300));
  logCloudUsage({ at: new Date().toISOString(), accountId: "transcription", providerId: "openai", model: "whisper-1",
    kind: "transcription", ms: Date.now() - started, ok: true, estimatedUsd: 0.02, jobId });
  const parsed = JSON.parse(raw) as { words?: { word?: string; start?: number; end?: number }[] };
  return (parsed.words || [])
    .map((word) => ({
      w: String(word.word || "").trim(),
      start: Number(word.start) || 0,
      end: Number(word.end) || 0,
    }))
    .filter((word) => word.w);
}

export function wordErrorRate(reference: string, heard: string) {
  const tokens = (text: string) => {
    const normalized = text.toLowerCase().normalize("NFC");
    if (/[\u0E00-\u0E7F]/u.test(normalized)) {
      return [...new Intl.Segmenter("th", { granularity: "word" }).segment(normalized)].filter((word) => word.isWordLike).map((word) => word.segment);
    }
    return normalized.match(/[\p{L}\p{N}\p{M}]+/gu) || [];
  };
  const a = tokens(reference);
  const b = tokens(heard);
  const rows = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) rows[i][0] = i;
  for (let j = 0; j <= b.length; j++) rows[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
    }
  }
  if (!a.length) return b.length ? 1 : 0;
  return Math.round((rows[a.length][b.length] / a.length) * 1000) / 1000;
}
