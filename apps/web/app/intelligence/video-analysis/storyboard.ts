import { time, type AnalysisResult } from "@/lib/video-analysis";

// One row per shot. Split tall sheets so mobile devices need only a small canvas.
export async function storyboard({ report, thumbnails }: AnalysisResult, page: number) {
  const rows = report.shots.slice(page * 16, (page + 1) * 16);
  const canvas = document.createElement("canvas");
  canvas.width = 1216;
  canvas.height = 110 + rows.length * 232;
  const c = canvas.getContext("2d");
  if (!c) throw new Error("Canvas unavailable");
  c.fillStyle = "#0e1021";
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.fillStyle = "white";
  c.font = "bold 28px system-ui";
  c.fillText("AIOS   /   Video Analysis", 32, 48);
  c.font = "18px system-ui";
  c.fillStyle = "#c6b9ff";
  c.fillText(time(report.source.durationSec) + "   ·   " + report.shots.length + " shot   ·   " + report.source.sha256.slice(0, 12), 32, 79);
  c.fillText("Storyboard    " + (page + 1) + " / " + Math.ceil(report.shots.length / 16), 1000, 50);
  for (const [i, shot] of rows.entries()) {
    const y = 110 + i * 232;
    c.fillStyle = i % 2 ? "#1b1d32" : "#15182b";
    c.fillRect(0, y, canvas.width, 232);
    c.fillStyle = "#cabdff";
    c.font = "bold 25px system-ui";
    c.fillText(shot.id, 32, y + 85);
    c.fillStyle = "white";
    c.font = "18px monospace";
    c.fillText(time(shot.startSec), 32, y + 120);
    c.fillText(time(shot.endSec), 32, y + 148);
    for (const [j, at] of shot.frames.entries()) {
      const img = new Image();
      img.src = thumbnails[at];
      await img.decode();
      const factor = Math.min(324 / img.naturalWidth, 170 / img.naturalHeight);
      const w = img.naturalWidth * factor, h = img.naturalHeight * factor;
      const center = 342 + j * 342;
      c.drawImage(img, center - w / 2, y + 101 - h / 2, w, h);
      c.fillStyle = "#d4d8e8";
      c.fillText(time(at), center - 54, y + 212);
    }
  }
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Export failed")), "image/jpeg", 0.9));
}
