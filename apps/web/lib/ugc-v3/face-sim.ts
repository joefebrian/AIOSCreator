import { spawnSync } from "node:child_process";
import path from "node:path";

export type FaceSim = { available: boolean; cosine: number | null; note: string };

/** PRD target until M0 calibrates a different threshold. */
export const FACE_SIM_PASS = 0.55;

export function faceSimilarity(still: string, frame: string): FaceSim {
  const script = path.join(process.cwd(), "lib", "ugc-v3", "face_sim.py");
  const run = spawnSync("python", [script, still, frame], { encoding: "utf8", windowsHide: true });
  const line = (run.stdout || "").trim().split(/\r?\n/).filter(Boolean).pop() || "";
  try {
    const parsed = JSON.parse(line) as FaceSim;
    return {
      available: Boolean(parsed.available),
      cosine: typeof parsed.cosine === "number" ? parsed.cosine : null,
      note: parsed.note || "",
    };
  } catch {
    return { available: false, cosine: null, note: (run.stderr || line || "face sim returned no JSON").slice(0, 240) };
  }
}

export function faceSimPass(row: FaceSim) {
  return row.available && row.cosine != null && row.cosine >= FACE_SIM_PASS;
}
