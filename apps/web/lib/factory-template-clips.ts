import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { jevChoose } from "./jev";
import { dataRoot } from "./paths";
import { spendStatus } from "./spend-cap";
import { logCloudUsage } from "./cloud-usage";
import {
  SEEDED_TEMPLATE_CLIPS,
  TEMPLATE_FILE_INSTRUCTIONS,
  templateChoiceCriteria,
  templateIdFromChoice,
  ugcTemplate,
  type TemplateClip,
} from "./factory-wizard";

const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";
const FFPROBE = process.env.FFPROBE_PATH || "ffprobe";
const TEMPLATE_MAX_BYTES = 80 * 1024 * 1024;

type StoredClip = {
  id: string;
  templateId: string;
  seconds: number;
  label: string;
  note: string;
  createdAt: string;
};

function templateDir() {
  return path.join(dataRoot(), "media", "ugc-templates");
}

function catalogPath() {
  return path.join(dataRoot(), "db", "ugc-template-clips.json");
}

function runBin(bin: string, args: string[]) {
  return new Promise<string>((resolve, reject) => {
    const child = spawn(bin, args, { windowsHide: true });
    let err = "";
    let out = "";
    child.stdout.on("data", (chunk: Buffer) => { out += chunk.toString(); });
    child.stderr.on("data", (chunk: Buffer) => { err += chunk.toString(); });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve(out.trim());
      else reject(new Error(`${bin} failed (${code}). ${err.slice(-300)}`));
    });
  });
}

function safeClipId(id: string) {
  return /^[A-Za-z0-9-]{4,80}$/.test(id);
}

function readCatalog(): StoredClip[] {
  const file = catalogPath();
  if (!fs.existsSync(file)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as { clips?: StoredClip[] };
    return Array.isArray(parsed.clips) ? parsed.clips.filter((row) => row && safeClipId(row.id)) : [];
  } catch {
    return [];
  }
}

function writeCatalog(clips: StoredClip[]) {
  const file = catalogPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ clips }, null, 2));
  fs.renameSync(tmp, file);
}

function secondsOf(id: string) {
  const meta = path.join(templateDir(), `${id}.json`);
  if (!fs.existsSync(meta)) return 0;
  try {
    return Math.max(0, Math.round(Number(JSON.parse(fs.readFileSync(meta, "utf8")).seconds) || 0));
  } catch {
    return 0;
  }
}

function hasVideo(id: string) {
  return safeClipId(id) && fs.existsSync(path.join(templateDir(), `${id}.mp4`));
}

function publish(row: StoredClip): TemplateClip {
  return {
    id: row.id,
    templateId: ugcTemplate(row.templateId)?.id || "",
    seconds: row.seconds,
    label: row.label || row.id,
    note: row.note || "",
    videoUrl: `/api/media/ugc-templates/${row.id}.mp4`,
    posterUrl: `/api/media/ugc-templates/${row.id}.jpg`,
  };
}

function ensureCatalog() {
  const dir = templateDir();
  const clips = readCatalog();
  const known = new Set(clips.map((row) => row.id));
  let changed = false;
  if (fs.existsSync(dir)) {
    for (const seed of SEEDED_TEMPLATE_CLIPS) {
      if (known.has(seed.id) || !hasVideo(seed.id)) continue;
      clips.push({
        id: seed.id,
        templateId: seed.templateId,
        seconds: secondsOf(seed.id),
        label: seed.label,
        note: seed.note,
        createdAt: new Date(0).toISOString(),
      });
      known.add(seed.id);
      changed = true;
    }
    for (const name of fs.readdirSync(dir)) {
      const match = /^([A-Za-z0-9-]{4,80})\.mp4$/.exec(name);
      if (!match || known.has(match[1]) || !ugcTemplate(match[1])) continue;
      clips.push({
        id: match[1],
        templateId: match[1],
        seconds: secondsOf(match[1]),
        label: ugcTemplate(match[1])?.title || match[1],
        note: "",
        createdAt: new Date(0).toISOString(),
      });
      known.add(match[1]);
      changed = true;
    }
  }
  if (changed) writeCatalog(clips);
  return clips.filter((row) => hasVideo(row.id));
}

export function listTemplateClips() {
  return ensureCatalog()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.label.localeCompare(b.label))
    .map(publish);
}

export function clipById(id: string) {
  return listTemplateClips().find((row) => row.id === id) || null;
}

/** On-disk template mp4. A poster URL is not a reference file. */
export function templateClipPath(id: string) {
  if (!hasVideo(id)) return "";
  return path.join(templateDir(), `${id}.mp4`);
}

export function moveTemplateClip(id: string, templateId: string) {
  const template = ugcTemplate(templateId);
  if (!template) throw new Error("Unknown template.");
  const clips = ensureCatalog();
  const row = clips.find((item) => item.id === id);
  if (!row) throw new Error("That reference is not in the catalog.");
  row.templateId = template.id;
  writeCatalog(clips);
  const clip = publish(row);
  return { clip, clips: listTemplateClips() };
}

async function glance(poster: string) {
  if (!fs.existsSync(poster) || fs.statSync(poster).size < 400) return "";
  const { configuredVisionClient } = await import("./media-to-prompt");
  let client: ReturnType<typeof configuredVisionClient>;
  try {
    client = configuredVisionClient();
  } catch {
    return "";
  }
  if (!client.apiKey || /openrouter\/free/i.test(client.model) || client.model === "qwen3.7-plus") return "";
  if (spendStatus(0.02).blocked) return "";
  const started = Date.now();
  try {
    const { default: OpenAI } = await import("openai");
    const openai = new OpenAI({ apiKey: client.apiKey, baseURL: client.baseURL, timeout: 25_000, defaultHeaders: client.headers });
    const completion = await openai.chat.completions.create({
      model: client.model,
      temperature: 0.1,
      max_tokens: 80,
      messages: [
        { role: "system", content: "Describe one video frame in one sentence. Say whether a face is in frame, what the hands do, and what object is held. Do not name a brand. Do not invent speech." },
        {
          role: "user",
          content: [
            { type: "text", text: "What kind of UGC action is this?" },
            { type: "image_url", image_url: { url: `data:image/jpeg;base64,${fs.readFileSync(poster).toString("base64")}` } },
          ],
        },
      ],
      ...(/dashscope|aliyuncs/i.test(client.baseURL) ? { extra_body: { enable_thinking: false } } : {}),
    } as import("openai").default.Chat.ChatCompletionCreateParamsNonStreaming);
    const text = (completion.choices[0]?.message?.content || "").replace(/\s+/g, " ").trim().slice(0, 240);
    const tokens = (completion.usage?.prompt_tokens || 0) + (completion.usage?.completion_tokens || 0);
    logCloudUsage({
      at: new Date().toISOString(),
      accountId: "dashscope",
      providerId: "dashscope",
      model: client.model,
      ok: true,
      ms: Date.now() - started,
      baseURL: client.baseURL,
      kind: "ugc-template-file",
      tokens,
      units: tokens,
      unit: "token",
    });
    return text;
  } catch {
    return "";
  }
}

async function fileWithJev(input: { label: string; seconds: number; width: number; height: number; note: string }) {
  try {
    const choice = await jevChoose({
      state: input,
      instructions: TEMPLATE_FILE_INSTRUCTIONS,
      criteria: templateChoiceCriteria(),
    });
    return { templateId: templateIdFromChoice(choice), error: "" };
  } catch (err) {
    return { templateId: "", error: err instanceof Error ? err.message : "Jev did not file this clip." };
  }
}

export async function addTemplateClip(file: File, autoFile = true) {
  if (!file || file.size < 1000) throw new Error("That file is empty.");
  if (file.size > TEMPLATE_MAX_BYTES) throw new Error("Reference clips stay under 80 MB.");
  const ext = path.extname(file.name || "").toLowerCase();
  if (![".mp4", ".mov", ".webm"].includes(ext)) throw new Error("Upload an mp4, mov, or webm.");
  const id = randomUUID();
  const dir = templateDir();
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, `${id}.mp4`);
  const poster = path.join(dir, `${id}.jpg`);
  const incoming = path.join(dir, `${id}.upload${ext}`);
  fs.writeFileSync(incoming, Buffer.from(await file.arrayBuffer()));
  try {
    if (ext === ".mp4") fs.copyFileSync(incoming, dest);
    else await runBin(FFMPEG, ["-y", "-i", incoming, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart", dest]);
    try {
      await runBin(FFMPEG, ["-y", "-ss", "0.4", "-i", dest, "-frames:v", "1", "-q:v", "3", poster]);
    } catch {
      fs.rmSync(poster, { force: true });
    }
    let seconds = 0;
    let width = 0;
    let height = 0;
    try {
      const probed = await runBin(FFPROBE, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", dest]);
      seconds = Math.max(0, Math.floor(Number(probed) || 0));
    } catch {
      seconds = 0;
    }
    try {
      const size = await runBin(FFPROBE, ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", dest]);
      const [w, h] = size.split(",").map((part) => Number(part) || 0);
      width = w || 0;
      height = h || 0;
    } catch {
      width = 0;
      height = 0;
    }
    fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ seconds }));
    const label = path.basename(file.name || id, ext).replace(/[_-]+/g, " ").trim().slice(0, 80) || "Reference";
    if (!width || !height || !seconds) throw new Error("Video tidak terbaca. Periksa file dan FFprobe.");
    const note = autoFile ? await glance(poster) : "";
    const filed = autoFile ? await fileWithJev({ label, seconds, width, height, note }) : { templateId: "", error: "" };
    const row: StoredClip = {
      id,
      templateId: filed.templateId,
      seconds,
      label,
      note,
      createdAt: new Date().toISOString(),
    };
    const clips = ensureCatalog();
    clips.push(row);
    writeCatalog(clips);
    return { clip: publish(row), clips: listTemplateClips(), jevError: filed.error };
  } catch (err) {
    fs.rmSync(dest, { force: true });
    fs.rmSync(poster, { force: true });
    fs.rmSync(path.join(dir, `${id}.json`), { force: true });
    throw err;
  } finally {
    fs.rmSync(incoming, { force: true });
  }
}
