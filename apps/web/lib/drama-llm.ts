import { storyDirection, type StoryContext } from "./drama-story";
import { randomUUID } from "node:crypto";
import { llmClient, llmConfig, llmModel } from "./llm";
import { assertSpendAllowed } from "./spend-cap";
import type { DramaActs, DramaAsset, DramaAssetKind, DramaEntities, DramaEpisode, DramaShot, ShotSize } from "./drama";
import { dramaEpisodeCount, dramaStylePrefix } from "./drama-style";
import { freezeStillPrompt, MOTION_ONLY_RULE, motionOnlyPrompt, STILL_FRAME_RULE } from "./still-motion-split";

const SIZES = new Set<ShotSize>(["ECU", "CU", "MCU", "MS", "WS"]);

function sizeOf(v: unknown): ShotSize {
  const s = String(v || "");
  const upper = s.toUpperCase() as ShotSize;
  if (SIZES.has(upper)) return upper;
  if (/MCU|近景|medium close/i.test(s)) return "MCU";
  if (/ECU|大特写|extreme close/i.test(s)) return "ECU";
  if (/\bCU\b|特写|close-up|close up/i.test(s)) return "CU";
  if (/\bMS\b|中景|\bmedium\b/i.test(s)) return "MS";
  if (/WS|全景|远景|wide|long shot/i.test(s)) return "WS";
  return "MCU";
}

function parseJson(raw: string) {
  const cleaned = raw.replace(/```json/gi, "").replace(/```/g, "").trim();
  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
    throw new Error("Breakdown did not return JSON");
  }
}

function kindOf(code: string, raw: unknown): DramaAssetKind {
  const k = String(raw || "").toLowerCase();
  if (k === "scene" || k === "prop" || k === "character") return k;
  if (code.startsWith("S")) return "scene";
  if (code.startsWith("P")) return "prop";
  return "character";
}

function asActs(raw: unknown): DramaActs {
  const row = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    setup: String(row.setup || row.qi || ""),
    rise: String(row.rise || row.cheng || ""),
    turn: String(row.turn || row.zhuan || ""),
    close: String(row.close || row.he || ""),
  };
}

export async function breakdownDrama(
  script: string,
  opts: { characterName?: string; style?: string; episodeCount?: number; story?: StoryContext } = {},
): Promise<{
  title: string;
  logline: string;
  hook: string;
  acts: DramaActs;
  stylePrefix: string;
  entities: DramaEntities;
  assets: DramaAsset[];
  episodes: DramaEpisode[];
  shots: DramaShot[];
}> {
  const episodeCount = dramaEpisodeCount(opts.episodeCount);
  const stylePrefix = dramaStylePrefix(opts.style || "photoreal");
  const lead = opts.characterName || "";
  const model = llmModel();
  if (!/127\.0\.0\.1:1234|localhost:1234|11434/.test(llmConfig().baseURL)) {
    assertSpendAllowed({ model, tokens: episodeCount >= 5 ? 24_000 : episodeCount >= 3 ? 16_000 : 10_000 });
  }
  const client = llmClient();
  const completion = await client.chat.completions.create({
    model,
    temperature: 0.4,
    max_tokens: episodeCount >= 5 ? 12000 : episodeCount >= 3 ? 7600 : 3500,
    messages: [
      {
        role: "system",
        content: `You break a story into a vertical short-drama production board. Return ONLY JSON.
Shape:
{
  "title":"",
  "hook":"an intriguing story question",
  "logline":"one sentence",
  "acts":{"setup":"","rise":"","turn":"","close":""},
  "assets":[{"code":"C01","kind":"character|scene|prop","name":"","role":"","lock":"one pasteable wardrobe phrase","prompt":""}],
  "episodes":[{
    "title":"",
    "hook":"the button at the end of this episode",
    "screenplay":"△ lines",
    "timeline":"0-3s: ...\\n3-6s: ...\\n6-9s: ...\\n9-12s: ...\\n12-15s: ...",
    "sound":"specific effects only",
    "refs":"C01 S01",
    "blocking":"one sentence: who stands where at second 0, and which way they face",
    "tail":"last frame: subject, background, light, framing, mood",
    "beats":[{
      "title":"",
      "summary":"a shootable action",
      "dialogue":"",
      "framing":"ECU|CU|MCU|MS|WS",
      "camera":"push in|pull out|pan|track|follow|orbit|crane|handheld",
      "emotion":"",
      "location":"",
      "wardrobe":"",
      "imagePrompt":"frozen frame for this beat",
      "videoPrompt":"what moves, the camera, and the timing for these 3 seconds"
    }]
  }]
}
Rules:
- Write exactly ${episodeCount} episode${episodeCount === 1 ? "" : "s"}. Each episode is 15 seconds, exactly 5 beats, 3 seconds each.
- "title" is required, two to six words. Do not leave it blank.
- At most 4 people and 3 places in the whole series. Each episode plays in 3 scenes or fewer.
- Character "lock" is one short phrase, wardrobe plus one visual mark, that can be pasted into every later prompt.
- "blocking" is one sentence of opening positions. No camera move in that sentence.
- Series shape is four acts: setup, rise, turn, close. A one-episode story still names all four, compressed.
- Episode 1 opens in the first 3 seconds on a hard image, a hard line, or a hard conflict. No slow biography.
- Each episode ends with an emotional hook or payoff. One clear turn per episode.
- Screenplay lines start with "△ " and describe only what a camera can shoot. No thoughts, no "realizes".
- Dialogue stays in the dialogue field. Mark inner or off-screen in the text when the mouth is not the source.
- Vary framing inside an episode.
- Assets: C01-C04 people, S01-S03 places, P01-P03 objects. Max 8 assets.
- Character prompt: full body, front, plain white background, shoes in frame, empty hands, neutral face, age and clothes. ${lead ? `C01 is the locked lead ${lead}. Do not redesign their face.` : "Invent no child."}
- Scene prompt: empty location, no people, no readable text.
- Prop prompt: one object, plain white background, no people, no readable text.
- Do not write minors. Adult fictional characters are allowed.
- ${STILL_FRAME_RULE}
- ${MOTION_ONLY_RULE}
- Timeline uses the five blocks 0-3, 3-6, 6-9, 9-12, 12-15 with a camera move and a visible action. Do not restate face, hair, or wardrobe in the timeline.
- The sound field lists effects only. Spoken lines go in beats. No score. No burned-in subtitles.
- Tail names subject, background, light, framing, and mood so the next episode can continue.
- Style for every image prompt: ${stylePrefix}
${opts.story ? storyDirection(opts.story, episodeCount) : ""}`,
      },
      { role: "user", content: script.slice(0, 12_000) },
    ],
  });
  const parsed = parseJson(completion.choices[0]?.message?.content || "");
  const assets: DramaAsset[] = (Array.isArray(parsed.assets) ? parsed.assets : [])
    .slice(0, 8)
    .map((row, i) => {
      const item = (row && typeof row === "object" ? row : {}) as Record<string, unknown>;
      const code = String(item.code || `C${String(i + 1).padStart(2, "0")}`).trim().toUpperCase();
      const kind = kindOf(code, item.kind);
      return {
        id: randomUUID(),
        code,
        kind,
        name: String(item.name || code),
        role: String(item.role || ""),
        prompt: String(item.prompt || ""),
        lock: String(item.lock || ""),
      } satisfies DramaAsset;
    })
    .filter((a) => a.name || a.prompt);

  const product = opts.story?.product;
  if (product) {
    const existing = assets.findIndex((a) => a.code === "P01");
    const prop = {
      id: randomUUID(), kind: "prop" as const, code: "P01", name: product.name,
      role: "Produk dari katalog", lock: "", prompt: product.name, imageUrl: product.image || undefined,
    };
    if (existing >= 0) assets.splice(existing, 1);
    if (assets.length >= 8) {
      const index = assets.findIndex((a) => a.kind === "prop");
      if (index >= 0) assets.splice(index, 1);
    }
    assets.push(prop);
  }

  const shots: DramaShot[] = [];
  const episodes: DramaEpisode[] = (Array.isArray(parsed.episodes) ? parsed.episodes : []).slice(0, episodeCount).map((row, epIndex) => {
    const item = (row && typeof row === "object" ? row : {}) as Record<string, unknown>;
    const beats = (Array.isArray(item.beats) ? item.beats : []).slice(0, 5);
    beats.forEach((beat, beatIndex) => {
      const b = (beat && typeof beat === "object" ? beat : {}) as Record<string, unknown>;
      shots.push({
        id: randomUUID(),
        index: shots.length,
        episodeIndex: epIndex,
        title: String(b.title || `Beat ${beatIndex + 1}`),
        summary: String(b.summary || ""),
        dialogue: String(b.dialogue || ""),
        durationSec: 3,
        imagePrompt: freezeStillPrompt(String(b.imagePrompt || ""), true),
        videoPrompt: motionOnlyPrompt(String(b.videoPrompt || ""), true),
        framing: sizeOf(b.framing),
        camera: String(b.camera || "slow push-in"),
        emotion: String(b.emotion || ""),
        location: String(b.location || ""),
        wardrobe: String(b.wardrobe || ""),
        cast: lead ? [lead] : [],
      });
    });
    const id = randomUUID();
    return {
      id,
      index: epIndex,
      title: String(item.title || `Episode ${epIndex + 1}`),
      hook: String(item.hook || ""),
      screenplay: String(item.screenplay || ""),
      timeline: String(item.timeline || "").replace(/(\d)\s*[–—]\s*(?=\d)/g, "$1-"),
      sound: String(item.sound || "Effects only. No music. No burned-in subtitles."),
      refs: String(item.refs || assets.map((a) => a.code).join(" ")),
      tail: String(item.tail || ""),
      blocking: String(item.blocking || ""),
    } satisfies DramaEpisode;
  });

  if (!episodes.length || !shots.length) throw new Error("Breakdown returned no episodes");

  if (opts.story && (episodes.length !== episodeCount || shots.length !== episodeCount * 5 ||
    !assets.some((asset) => asset.kind === "character" && asset.code === "C01") || assets.length > 8 ||
    new Set(assets.map((a) => a.code)).size !== assets.length)) {
    throw new Error("Naskah belum lengkap. Periksa premis dan coba susun ulang. Setiap episode perlu lima adegan dan pemeran.");
  }

  const names = {
    characters: assets.filter((a) => a.kind === "character").map((a) => a.name),
    scenes: assets.filter((a) => a.kind === "scene").map((a) => a.name),
    props: assets.filter((a) => a.kind === "prop").map((a) => a.name),
    costumes: [],
  } satisfies DramaEntities;

  return {
    title: String(parsed.title || "Short drama"),
    logline: String(parsed.logline || ""),
    hook: String(parsed.hook || ""),
    acts: asActs(parsed.acts),
    stylePrefix,
    entities: names,
    assets,
    episodes,
    shots,
  };
}
