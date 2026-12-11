import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";

/** Top-center crop so Klein/Qwen do not ingest the kitchen behind a 3/4 identity plate. Headshots already are a face — do not cut the mouth off. `tight` is the nude face ref: face only, so a bust plate cannot set the head size. */
export function cropIdentityFace(src: string, dest: string, opts?: { tight?: boolean }): Promise<string> {
  if (!fs.existsSync(src)) return Promise.resolve(src);
  if (/-headshot\.(png|jpe?g|webp)$/i.test(src)) return Promise.resolve(src);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  return new Promise((resolve) => {
    const vf = opts?.tight
      ? "crop=min(iw\\,ih*0.72):ih*0.42:(iw-ow)/2:0"
      : "crop=min(iw\\,ih*3/4):ih*0.62:(iw-ow)/2:0";
    const child = spawn(FFMPEG, ["-y", "-i", src, "-vf", vf, dest], { windowsHide: true });
    child.on("error", () => resolve(src));
    child.on("close", (code) => {
      if (code === 0 && fs.existsSync(dest) && fs.statSync(dest).size > 1000) resolve(dest);
      else resolve(src);
    });
  });
}

/** Full-body plate used as a nude body ref. Its own face fights the identity crop, so the eyes, nose, and mouth are blurred. Hair and body stay. */
export function blurPlateFace(src: string, dest: string): Promise<string> {
  if (!fs.existsSync(src)) return Promise.resolve(src);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const vf =
    "[0:v]split[a][b];[b]boxblur=22:2[c];[a][c]blend=all_expr='if(lt(pow((X-W/2)/(W*0.09),2)+pow((Y-H*0.125)/(H*0.065),2),1),B,A)'";
  return new Promise((resolve) => {
    const child = spawn(FFMPEG, ["-y", "-i", src, "-filter_complex", vf, dest], { windowsHide: true });
    child.on("error", () => resolve(src));
    child.on("close", (code) => {
      if (code === 0 && fs.existsSync(dest) && fs.statSync(dest).size > 1000) resolve(dest);
      else resolve(src);
    });
  });
}
