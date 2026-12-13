import fs from "node:fs";
import { listUsableAccounts } from "../api-providers";
import { assertSpendAllowed } from "../spend-cap";

export type TimedWord = { w: string; start: number; end: number };

export async function whisperWords(file: string, durationSec: number): Promise<TimedWord[]> {
  const rows = listUsableAccounts("openai");
  const llm = rows.find((row) => !/character/i.test(`${row.label} ${row.note || ""}`));
  const key = llm?.apiKey || process.env.OPENAI_API_KEY || "";
  if (!key) throw new Error("Whisper needs an OpenAI key.");
  assertSpendAllowed({ model: "qwen3-vl-plus", tokens: Math.max(25_000, Math.round(durationSec * 8_000)) });
  const bytes = fs.readFileSync(file);
  const form = new FormData();
  form.set("file", new Blob([new Uint8Array(bytes)]), "speech.wav");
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
  const a = reference.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
  const b = heard.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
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
