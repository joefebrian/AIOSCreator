// Browser-safe contract. Only ./analyze imports Node or starts a process.
export const limits = { mib: 96, seconds: 120, shots: 96 };
export const maxBytes = limits.mib * 1024 * 1024;
export const detection = { cutScore: 0.20, minGapSec: 0.45, sampleSec: 0.2, quietDb: -35, quietSec: 0.45 };
export type Span = { startSec: number; endSec: number };
export type Sample = { atSec: number; score: number; index: number };
export type Shot = Span & { id: string; frames: number[] };
export type Analysis = {
  version: "aios.video-analysis.v1";
  source: { sha256: string; durationSec: number; width: number; height: number;
    fps: number | null; videoCodec: string; audioCodec: string | null };
  detection: typeof detection;
  candidates: { atSec: number; score: number }[];
  quiet: Span[] | null;
  shots: Shot[];
};
// Thumbnails are indexed by their measured time. Kept out of the text exports.
export type AnalysisResult = { report: Analysis; thumbnails: Record<string, string> };
export const lenses = {
  ugc: { name: "UGC Recreate", prompt: "Hook, cara produk diperlihatkan, atau ajakan di akhir.",
    idea: "Cara memperlihatkan produk sendiri tanpa meniru klaim." },
  drama: { name: "Short Drama", prompt: "Gerak kamera, arah tatapan, reaksi, atau dialog yang berlanjut.",
    idea: "Ritme, blocking, atau sambungan suara untuk adegan baru." },
  research: { name: "Research", prompt: "Apa yang terlihat atau terdengar di bagian ini?",
    idea: "Hipotesis yang mau diuji dan data yang masih diperlukan." },
};
export type Lens = keyof typeof lenses;
export type Notes = { observation: string; ideas: Partial<Record<Lens, string>> };
export type Review = Record<string, Notes>;
export const ms = (n: number) => Math.round(n * 1000) / 1000;
export function time(sec: number) {
  const n = Math.round(sec * 1000);
  return [String(Math.floor(n / 60000)).padStart(2, "0"),
    String(Math.floor(n / 1000) % 60).padStart(2, "0") + "." + String(n % 1000).padStart(3, "0")].join(":");
}

export function shotPlan(samples: Sample[], duration: number) {
  const candidates = samples.filter(s => s.atSec > 0 && s.atSec < duration && s.score > detection.cutScore)
    .map(({ atSec, score }) => ({ atSec, score }));
  // A flash or camera shake can produce several peaks. Keep the strongest nearby
  // boundary, but retain the raw candidates for a later review of fast edits.
  const cuts: number[] = [];
  for (const c of [...candidates].sort((a, b) => b.score - a.score)) {
    if (c.atSec < 0.15 || duration - c.atSec < 0.15) continue;
    if (cuts.every(t => ms(Math.abs(t - c.atSec)) >= detection.minGapSec)) cuts.push(c.atSec);
  }
  const edges = [0, ...cuts.sort((a, b) => a - b), duration];
  const shots = edges.slice(1).map((endSec, i) => {
    const startSec = edges[i];
    const inShot = samples.filter(s => s.atSec >= startSec && s.atSec < endSec);
    const frames: number[] = [];
    if (inShot.length) {
      for (const fraction of [0.08, 0.5, 0.92]) {
        const target = startSec + (endSec - startSec) * fraction;
        const nearest = inShot.reduce((a, b) => Math.abs(a.atSec - target) <= Math.abs(b.atSec - target) ? a : b);
        if (!frames.includes(nearest.atSec)) frames.push(nearest.atSec);
      }
    }
    return { id: "S" + String(i + 1).padStart(2, "0"), startSec, endSec, frames };
  });
  return { candidates, shots };
}

export function audioLabel(shot: Span, quiet: Span[] | null) {
  if (quiet === null) return "Tanpa trek audio";
  const seconds = ms(quiet.reduce((sum, q) =>
    sum + Math.max(0, Math.min(shot.endSec, q.endSec) - Math.max(shot.startSec, q.startSec)), 0));
  return seconds ? seconds + " dtk suara rendah" : "Trek audio";
}
