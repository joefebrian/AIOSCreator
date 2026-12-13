import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { captionCards, type CaptionWord } from "../plan";

function ffmpeg() {
  return process.env.FFMPEG_PATH || "ffmpeg";
}

function run(args: string[]) {
  const result = spawnSync(ffmpeg(), args, { encoding: "utf8", windowsHide: true });
  if (result.status !== 0) throw new Error((result.stderr || "ffmpeg failed").slice(-400));
}

function clock(sec: number) {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const milli = ms % 1000;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(milli).padStart(3, "0")}`;
}

function assTime(sec: number) {
  const cs = Math.max(0, Math.round(sec * 100));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const centi = cs % 100;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(centi).padStart(2, "0")}`;
}

export function writeCaptions(words: CaptionWord[], dir: string, wholeLines = false) {
  const cards = wholeLines ? words.map(({ w, start, end }) => ({ text: w, start, end })) : captionCards(words);
  const srt = cards.map((card, index) => `${index + 1}\n${clock(card.start)} --> ${clock(card.end)}\n${card.text}\n`).join("\n");
  const srtPath = path.join(dir, "captions.srt");
  fs.writeFileSync(srtPath, srt, "utf8");
  const events = cards.map((card) => `Dialogue: 0,${assTime(card.start)},${assTime(card.end)},Caption,,0,0,0,,${card.text.replace(/[\\{}\r\n]/g, " ")}`).join("\n");
  const ass = [
    "[Script Info]",
    "ScriptType: v4.00+",
    "PlayResX: 1080",
    "PlayResY: 1920",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    "Style: Caption,Arial," + (wholeLines ? 54 : 68) + ",&H00FFFFFF,&H000000FF,&H00000000,&H00000000,1,0,0,0,100,100,0,0,1,5,0,2,80,80,672,1",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    events,
    "",
  ].join("\n");
  const assPath = path.join(dir, "captions.ass");
  fs.writeFileSync(assPath, ass, "utf8");
  return { srtPath, assPath, cards };
}

function escapeFilter(file: string) {
  return file.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
}

/** One or more takes → 1080×1920, no bars. Lip-sync takes keep their audio. Voiceover takes use the master wav. */
export function assembleCut(opts: {
  takes: { file: string; lipSync: boolean }[];
  voiceWav: string;
  words: CaptionWord[];
  dir: string;
}) {
  fs.mkdirSync(opts.dir, { recursive: true });
  const nocap = path.join(opts.dir, "final_nocap.mp4");
  const final = path.join(opts.dir, "final.mp4");
  const scale = "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30";
  if (opts.takes.length === 1) {
    const take = opts.takes[0];
    const audioArgs = take.lipSync
      ? ["-map", "0:v:0", "-map", "0:a:0", "-af", "loudnorm=I=-16:TP=-1.5:LRA=11"]
      : ["-i", opts.voiceWav, "-map", "0:v:0", "-map", "1:a:0", "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-shortest"];
    run(["-y", "-i", take.file, ...audioArgs, "-vf", scale, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", "30", "-c:a", "aac", "-b:a", "160k", nocap]);
  } else {
    const list = path.join(opts.dir, "concat.txt");
    const parts: string[] = [];
    opts.takes.forEach((take, index) => {
      const part = path.join(opts.dir, `part-${index}.mp4`);
      const audioArgs = take.lipSync
        ? ["-map", "0:v:0", "-map", "0:a:0", "-af", "loudnorm=I=-16:TP=-1.5:LRA=11"]
        : ["-i", opts.voiceWav, "-map", "0:v:0", "-map", "1:a:0", "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-shortest"];
      run(["-y", "-i", take.file, ...audioArgs, "-vf", scale, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", "30", "-c:a", "aac", "-b:a", "160k", part]);
      parts.push(part);
    });
    fs.writeFileSync(list, parts.map((file) => `file '${file.replace(/'/g, "'\\''")}'`).join("\n"));
    run(["-y", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", nocap]);
  }
  const { srtPath, assPath } = writeCaptions(opts.words, opts.dir);
  run(["-y", "-i", nocap, "-vf", `ass='${escapeFilter(assPath)}'`, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "copy", final]);
  return { final, nocap, srt: srtPath };
}
