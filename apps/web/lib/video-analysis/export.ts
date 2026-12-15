import { audioLabel, lenses, ms, time, type Analysis, type Review, type Lens } from "./index";

export const lensKeys = Object.keys(lenses) as Lens[];

export function manifest(report: Analysis, review: Review) {
  return { ...report, review: { status: "draft", byShot: review } };
}

// Treat notes as literal text even if the file is later rendered as Markdown.
const literal = (text: string) => text.trim().split(/\r?\n/).map(line => "    " + line).join("\n");
export function videoMarkdown(r: Analysis, review: Review) {
  const { durationSec, width, height, fps, sha256 } = r.source;
  const out = ["# Video Analysis", "",
    [time(durationSec), width + " × " + height, fps ? fps + " fps" : "", r.shots.length + " shot"].filter(Boolean).join(" · "),
    "", "Sumber SHA-256 `" + sha256 + "`", "",
    "Perkiraan potongan berdasarkan perubahan visual. Catatan dan ide ditulis saat review. Semua masih berupa draf.", "",
    "## Audio", "",
    r.quiet === null ? "Tanpa trek audio." : !r.quiet.length ? "Tidak terdeteksi jeda di bawah ambang suara."
      : r.quiet.map(q => "- " + time(q.startSec) + " – " + time(q.endSec)).join("\n"),
    "", "Ambang suara " + r.detection.quietDb + " dB selama minimal " + r.detection.quietSec + " detik.", ""];
  for (const shot of r.shots) {
    out.push("## " + shot.id + " · " + time(shot.startSec) + " – " + time(shot.endSec), "",
      ms(shot.endSec - shot.startSec) + " detik · " + audioLabel(shot, r.quiet),
      "", "Frame sampel di " + shot.frames.map(time).join(", ") + ".", "");
    const notes = review[shot.id];
    if (notes?.observation.trim()) out.push("### Pengamatan", "", literal(notes.observation), "");
    for (const key of lensKeys) {
      const idea = notes?.ideas[key];
      if (idea?.trim()) out.push("### Ide untuk " + lenses[key].name, "", literal(idea), "");
    }
  }
  return out.join("\n");
}

// Restore only the editable layer. The server's timings, audio and thumbnails
// always win, even if an imported file contains different measured data.
export function restoreNotes(report: Analysis, json: string): Review {
  const file = JSON.parse(json) as ReturnType<typeof manifest>;
  if (file?.version !== report.version || file?.source?.sha256 !== report.source.sha256
    || !Array.isArray(file.shots) || file.shots.length !== report.shots.length
    || !file.review?.byShot || typeof file.review.byShot !== "object" || Array.isArray(file.review.byShot)) {
    throw new Error("Different source or schema");
  }
  const notes: Review = {};
  const safe = (text: unknown) => {
    if (typeof text !== "string" || text.length > 1600) throw new Error("Invalid note");
    return text;
  };
  for (const [i, shot] of report.shots.entries()) {
    const saved = file.shots[i];
    if (saved?.id !== shot.id || saved.startSec !== shot.startSec || saved.endSec !== shot.endSec)
      throw new Error("Different shot boundaries");
    const n = file.review.byShot[shot.id];
    if (n === undefined) continue;
    if (!n || !n.ideas || typeof n.ideas !== "object" || Array.isArray(n.ideas)) throw new Error("Invalid note");
    const value = { observation: safe(n.observation), ideas: {} as Review[string]["ideas"] };
    for (const k of lensKeys) if (n.ideas[k] !== undefined) value.ideas[k] = safe(n.ideas[k]);
    notes[shot.id] = value;
  }
  if (Object.keys(notes).length !== Object.keys(file.review.byShot).length) throw new Error("Unknown shot");
  return notes;
}
