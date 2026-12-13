import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

export type OverlayStyle = "white_stroke" | "white_box_black_text" | "black_box_white_text" | "notes_app" | "plain_white" | "handwritten" | "other";

function fontFile() {
  const local = path.join(process.cwd(), "lib", "ugc-v3", "carousel", "fonts", "TikTokSans-latin-700.ttf");
  if (fs.existsSync(local)) return local;
  const roots = [
    path.join(process.cwd(), "node_modules", "@fontsource", "tiktok-sans"),
    path.join(process.cwd(), "apps", "web", "node_modules", "@fontsource", "tiktok-sans"),
  ];
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    const files = walk(root).filter((file) => /latin-400.*\.(woff|ttf|otf)$/i.test(file));
    if (files[0]) return files[0];
  }
  return "";
}

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of fs.readdirSync(dir)) {
    const abs = path.join(dir, name);
    if (fs.statSync(abs).isDirectory()) out.push(...walk(abs));
    else out.push(abs);
  }
  return out;
}

function escape(text: string) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function wrap(text: string, max: number) {
  const words = new Intl.Segmenter("th", { granularity: "word" });
  const letters = new Intl.Segmenter("th", { granularity: "grapheme" });
  const lines: string[] = [];
  let line = "";
  const flush = () => { if (line.trim()) lines.push(line.trim()); line = ""; };
  for (const { segment } of words.segment(text)) {
    if ((line + segment).length > max) flush();
    for (const { segment: char } of letters.segment(segment)) {
      if ((line + char).length > max) flush();
      if (line || char.trim()) line += char;
    }
  }
  flush();
  return lines;
}

export type OverlayAlign = "left" | "center" | "right";

export function textSvg(opts: {
  text: string;
  width: number;
  height: number;
  aspect: "9:16" | "4:5";
  style: OverlayStyle;
  position: "top" | "center" | "bottom";
  align?: OverlayAlign;
  y?: number;
  x?: number;
  size?: number;
  emoji?: string;
}) {
  const body = opts.emoji ? `${opts.text} ${opts.emoji}`.trim() : opts.text;
  const requested = Math.min(0.06, Math.max(0.032, opts.size || 0.046));
  const lines = wrap(body, Math.floor((opts.aspect === "4:5" ? 1.2 : 1.1) / requested));
  const minSize = Math.round(opts.width * 0.032);
  const size = Math.max(minSize, Math.round(opts.width * (opts.size ? requested : lines.length > 2 ? 0.04 : 0.046)));
  const topBan = opts.aspect === "9:16" ? 0.14 : 0.06;
  const bottomBan = opts.aspect === "9:16" ? 0.2 : 0.08;
  const rightBan = opts.aspect === "9:16" ? 0.12 : 0.06;
  const blockH = lines.length * size * 1.35 + size * 0.7;
  const maxW = opts.width * (1 - rightBan - 0.08);
  const width = Math.min(maxW, Math.max(size * 4, Math.max(...lines.map((line) => line.length)) * size * 0.58 + size));
  const yWant = typeof opts.y === "number"
    ? opts.y * opts.height
    : opts.position === "top"
      ? opts.height * (topBan + 0.04)
      : opts.position === "center"
        ? opts.height * 0.42
        : opts.height * (1 - bottomBan) - blockH;
  const yBase = Math.round(Math.min(opts.height * (1 - bottomBan) - blockH, Math.max(opts.height * topBan, yWant)));
  const align = opts.align || "center";
  const xWant = typeof opts.x === "number" ? opts.x * opts.width : (opts.width - width) / 2;
  const x = Math.round(Math.min(opts.width * (1 - rightBan) - width, Math.max(opts.width * 0.06, xWant)));
  const anchor = align === "left" ? "start" : align === "right" ? "end" : "middle";
  const textX = align === "left" ? x + size * 0.4 : align === "right" ? x + width - size * 0.4 : x + width / 2;
  const fill = opts.style === "black_box_white_text" ? "#111111" : opts.style === "notes_app" ? "#F7F3D8" : "#ffffff";
  const ink = opts.style === "white_box_black_text" || opts.style === "notes_app" ? "#111111" : "#ffffff";
  const box = opts.style === "white_box_black_text" || opts.style === "black_box_white_text" || opts.style === "notes_app";
  const height = blockH;
  const boxY = yBase - size * 0.2;
  const rect = box
    ? `<rect x="${x}" y="${boxY}" width="${width}" height="${height}" rx="12" fill="${fill}" />`
    : "";
  const shadow = opts.style === "plain_white" ? ` filter="url(#s)"` : "";
  const stroke = opts.style === "white_stroke" || opts.style === "plain_white" ? ` stroke="#111" stroke-width="${Math.max(4, Math.round(size * 0.07))}" paint-order="stroke"` : "";
  const tspans = lines.map((line, index) => `<tspan x="${textX}" dy="${index === 0 ? 0 : size * 1.25}">${escape(line)}</tspan>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${opts.width}" height="${opts.height}">
  <defs><filter id="s"><feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#000" flood-opacity="0.45"/></filter></defs>
  ${rect}
  <text${shadow}${stroke} x="${textX}" y="${yBase + size * 0.85}" text-anchor="${anchor}" font-family="TikTok Sans, Noto Sans Thai, Segoe UI Emoji, Arial" font-size="${size}" font-weight="700" fill="${ink}">${tspans}</text>
</svg>`;
}

export async function compositeSlide(
  image: Buffer,
  text: string,
  aspect: "9:16" | "4:5",
  style: OverlayStyle,
  position: "top" | "center" | "bottom",
  extra?: { align?: OverlayAlign; y?: number; x?: number; size?: number; emoji?: string },
) {
  const width = 1080;
  const height = aspect === "4:5" ? 1350 : 1920;
  const base = await sharp(image).resize(width, height, { fit: "cover", position: "centre" }).png().toBuffer();
  const svg = textSvg({ text, width, height, aspect, style, position, ...extra });
  const font = fontFile();
  try {
    const { Resvg } = await import("@resvg/resvg-js");
    const resvg = new Resvg(svg, { font: { fontFiles: font ? [font] : [], loadSystemFonts: true, defaultFontFamily: "TikTok Sans" } });
    const overlay = Buffer.from(resvg.render().asPng());
    return sharp(base).composite([{ input: overlay, top: 0, left: 0 }]).png().toBuffer();
  } catch {
    return sharp(base).composite([{ input: Buffer.from(svg), top: 0, left: 0 }]).png().toBuffer();
  }
}

export async function pasteProduct(slide: Buffer, product: Buffer, aspect: "9:16" | "4:5") {
  const width = 1080;
  const height = aspect === "4:5" ? 1350 : 1920;
  const base = await sharp(slide).resize(width, height, { fit: "cover" }).png().toBuffer();
  const cut = await sharp(product).resize(460, 460, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  const shadow = Buffer.from(`<svg width="520" height="80"><ellipse cx="260" cy="30" rx="180" ry="18" fill="#000" opacity="0.28"/></svg>`);
  return sharp(base).composite([
    { input: shadow, left: 280, top: height - 150 },
    { input: cut, left: 310, top: height - 620 },
  ]).png().toBuffer();
}
