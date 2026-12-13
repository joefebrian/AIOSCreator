import { spawnSync } from "node:child_process";

function ffprobeBin() {
  const ffmpeg = process.env.FFMPEG_PATH || "ffmpeg";
  return ffmpeg.replace(/ffmpeg(\.exe)?$/i, "ffprobe$1");
}

export function mediaHasAudio(file: string) {
  const run = spawnSync(
    ffprobeBin(),
    ["-v", "error", "-select_streams", "a", "-show_entries", "stream=codec_type", "-of", "csv=p=0", file],
    { encoding: "utf8", windowsHide: true },
  );
  return run.status === 0 && /audio/.test(run.stdout || "");
}

export function extractFrame(video: string, dest: string, atSec = 1) {
  const ffmpeg = process.env.FFMPEG_PATH || "ffmpeg";
  const run = spawnSync(
    ffmpeg,
    ["-y", "-ss", String(atSec), "-i", video, "-frames:v", "1", dest],
    { encoding: "utf8", windowsHide: true },
  );
  return run.status === 0;
}
