import fs from "node:fs";
import { getWanAccount } from "../api-providers";
import { assertSpendAllowed } from "../spend-cap";
import { logCloudUsage } from "../cloud-usage";
import { COPY } from "./studio";
import type { TargetLocale } from "../markets";

const MODEL = "qwen-audio-3.1-tts-flash";
const VOICE = "longanhuan_v3.1";

export const VOICE_SCRIPT =
  "Gue baru cobain pad ini tadi malem. Jujur ya, teksturnya ringan banget, nggak lengket. ... Wanginya kalem, nggak nyelekit. Pori di hidung gue keliatan lebih rapi. Habis cuci muka gue swipe dua sisi.";

/** Indonesian female system voice on DashScope Singapore. id is a language hint, not a separate model. */
export async function qwenIndonesianVoice(dest: string, text = VOICE_SCRIPT, rate = 1) {
  return qwenVoice(dest, text, rate, "id-ID");
}

export async function qwenVoice(dest: string, text: string, rate: number, locale: TargetLocale, jobId?: string) {
  const profile = COPY[locale];
  const started = Date.now();
  const acc = getWanAccount();
  if (!acc?.apiKey) throw new Error("Qwen TTS needs the Singapore Wan key.");
  assertSpendAllowed({ model: "qwen3-vl-plus", tokens: 200_000 });
  const root = acc.baseURL.replace(/\/api\/v1\/?$/, "");
  const res = await fetch(`${root}/api/v1/services/audio/tts/SpeechSynthesizer`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${acc.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: MODEL,
      input: {
        text,
        voice: VOICE,
        format: "wav",
        sample_rate: 24000,
        language_hints: [profile.hint],
        instruction: "Speak naturally in " + profile.language + ", like a casual call with a friend.",
        rate,
      },
    }),
    signal: AbortSignal.timeout(120_000),
  });
  const json = (await res.json().catch(() => ({}))) as {
    output?: { audio?: { url?: string } };
    message?: string;
    code?: string;
  };
  if (!res.ok || !json.output?.audio?.url) {
    const message = json.message || json.code || `Qwen TTS HTTP ${res.status}`;
    throw new Error(message.slice(0, 400));
  }
  logCloudUsage({ at: new Date().toISOString(), accountId: acc.id, providerId: "dashscope", model: MODEL,
    kind: "voice", ms: Date.now() - started, ok: true, estimatedUsd: 0.08, jobId });
  const audio = await fetch(json.output.audio.url, { signal: AbortSignal.timeout(120_000) });
  if (!audio.ok) throw new Error(`Qwen TTS download HTTP ${audio.status}`);
  fs.writeFileSync(dest, Buffer.from(await audio.arrayBuffer()));
  return { url: json.output.audio.url, model: MODEL, voice: VOICE, bytes: fs.statSync(dest).size };
}
