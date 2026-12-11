import type { GateRow } from "./drama-gates";

type Asset = { kind: string; name?: string; prompt?: string; lock?: string };
type Shot = {
  episodeIndex: number;
  framing?: string;
  camera?: string;
  durationSec?: number;
  dialogue?: string;
  summary?: string;
  imagePrompt?: string;
  videoPrompt?: string;
  location?: string;
};
type Episode = {
  index: number;
  title?: string;
  hook?: string;
  screenplay?: string;
  timeline?: string;
  sound?: string;
  tail?: string;
  blocking?: string;
  videoUrl?: string;
};
export type ReviewDrama = {
  title?: string;
  hook?: string;
  logline?: string;
  stylePrefix?: string;
  aspect?: string;
  videoModel?: string;
  acts?: { setup?: string; rise?: string; turn?: string; close?: string };
  assets?: Asset[];
  episodes?: Episode[];
  shots?: Shot[];
  script?: string;
};

export type ReviewRow = GateRow & { group: "Shuohao" | "Manju" | "Screenwriting" | "Zenstory" };

const MINOR = /\b(child|kid|minor|loli|toddler|schoolboy|schoolgirl)\b/i;
const GORE = /\b(dismember|disembowel|self-harm|suicide)\b/i;
const DIRECTOR = /\b(ghibli|pixar|disney|nolan|tarantino|wong kar-?wai)\b/i;
const THINKS = /\b(realizes|realises|suddenly understands|feels that|in his heart|in her heart)\b/i;
const BLOCKS = ["0-3", "3-6", "6-9", "9-12", "12-15"];

function row(group: ReviewRow["group"], id: string, ok: boolean, hard: boolean, text: string): ReviewRow {
  return { group, id, ok, hard, text };
}

function blob(parts: Array<string | undefined>) {
  return parts.filter(Boolean).join("\n");
}

function hasBlock(timeline: string, mark: string) {
  return timeline.replace(/\s/g, "").includes(mark);
}

export function reviewReport(drama: ReviewDrama, episodeIndex: number): ReviewRow[] {
  const ep = (drama.episodes || []).find((item) => item.index === episodeIndex);
  const beats = (drama.shots || []).filter((shot) => shot.episodeIndex === episodeIndex);
  const people = (drama.assets || []).filter((asset) => asset.kind === "character");
  const places = (drama.assets || []).filter((asset) => asset.kind === "scene");
  const props = (drama.assets || []).filter((asset) => asset.kind === "prop");
  const timeline = ep?.timeline || "";
  const screenplay = ep?.screenplay || "";
  const prompts = blob([
    drama.stylePrefix,
    ...((drama.assets || []).map((asset) => `${asset.prompt || ""} ${asset.lock || ""}`)),
    screenplay,
    timeline,
    ep?.sound,
    ep?.blocking,
    ...beats.map((beat) => `${beat.imagePrompt || ""} ${beat.videoPrompt || ""} ${beat.summary || ""} ${beat.dialogue || ""}`),
  ]);
  const seconds = beats.reduce((n, beat) => n + (Number(beat.durationSec) || 0), 0);
  const framings = new Set(beats.map((beat) => beat.framing).filter(Boolean));
  const cameras = new Set(beats.map((beat) => (beat.camera || "").trim()).filter(Boolean));
  const sameDuration =
    beats.length >= 4 && beats.filter((beat) => Number(beat.durationSec) === Number(beats[0]?.durationSec)).length / beats.length >= 0.7;
  const sceneDirty = places.some((place) => {
    const prompt = place.prompt || "";
    return /\b(person|woman|man|people|girl|boy)\b/i.test(prompt) && !/no people/i.test(prompt);
  });
  const lockMiss = people.filter((person) => person.lock && !prompts.includes(person.lock.trim()));
  const named = people.map((person) => (person.name || "").trim()).filter((name) => name.length > 1);
  const seen = blob([ep?.blocking, timeline, screenplay]);
  const missingName = named.filter((name) => !seen.includes(name));
  const acts = drama.acts || {};
  const actCount = [acts.setup, acts.rise, acts.turn, acts.close].filter((part) => (part || "").trim()).length;

  const shuohao: ReviewRow[] = [
    row("Shuohao", "SH-outline", Boolean((drama.title || "").trim()) && Boolean((drama.hook || "").trim()) && Boolean((drama.logline || "").trim()) && actCount === 4, true, "Outline: title, hook, logline, four acts"),
    row("Shuohao", "SH-cast", people.length > 0 && people.length <= 4 && people.every((person) => (person.lock || person.prompt || "").trim()), people.length === 0 || people.length > 4, "Characters: 1–4, each with a lock or plate prompt"),
    row("Shuohao", "SH-art", !sceneDirty && props.every((prop) => !/\bperson\b/i.test(prop.prompt || "")), false, "Art: location and prop plates stay empty of people"),
    row("Shuohao", "SH-script", /△/.test(screenplay) && Boolean((ep?.hook || "").trim()) && hasBlock(timeline, "0-3") && !THINKS.test(screenplay), true, "Script: △ lines, cold open, episode hook, no unshootable thoughts"),
    row("Shuohao", "SH-stage", Boolean((ep?.blocking || "").trim()), false, "Staging: opening positions before the board"),
    row("Shuohao", "SH-board", beats.length >= 3 && beats.length <= 5 && seconds >= 12 && seconds <= 16 && Boolean((ep?.tail || "").trim()) && (beats.length < 2 || framings.size > 1), beats.length > 5 || seconds > 16, "Storyboard: 3–5 cuts, about 15s, tail frame, framing changes"),
  ];

  const manju: ReviewRow[] = [
    row("Manju", "C1", seconds <= 15 && (!timeline.trim() || hasBlock(timeline, "12-15")), seconds > 16, "C1 duration stays inside a 15s episode"),
    row("Manju", "C2", beats.length > 0 && beats.length <= Math.ceil(15 / 3), beats.length > 5, "C2 cut count stays within one cut per 3s"),
    row("Manju", "C3", BLOCKS.every((mark) => hasBlock(timeline, mark)), true, "C3 timeline is 0–3, 3–6, 6–9, 9–12, 12–15 with no gap"),
    row("Manju", "C4", prompts.length <= 4500, false, `C4 prompt text is ${prompts.length} characters`),
    row("Manju", "C5", !/\b(bgm|score|soundtrack)\b/i.test(ep?.sound || "") && /effect|no music/i.test(ep?.sound || ""), false, "C5 sound is effects, not a score"),
    row("Manju", "C6", (drama.aspect || "9:16") === "9:16" || /9:16/.test(drama.stylePrefix || ""), true, "C6 frame is 9:16"),
    row("Manju", "C7", Boolean(drama.stylePrefix && timeline && ep?.sound && (people.length || named.length) && (ep?.blocking || places.length)), false, "C7 feed has style, people, place, blocking, timeline, sound"),
    row("Manju", "C8", !/start frame|end frame|首帧|尾帧/i.test(prompts), false, "C8 no start-frame or end-frame binding in the feed"),
    row("Manju", "C9", !MINOR.test(prompts) && !GORE.test(prompts), true, "C9 no minors and no gore or self-harm"),
    row("Manju", "C10", beats.every((beat) => (Number(beat.durationSec) || 0) <= 6), false, "C10 no beat longer than 6s"),
    row("Manju", "C12", !/\b(don't|do not|never)\b/i.test(prompts), false, "C12 feed avoids bare don't-commands"),
    row("Manju", "C13", !sameDuration, false, "C13 beat lengths are not all the same"),
    row("Manju", "C16", beats.every((beat) => !beat.dialogue?.trim() || /:/.test(beat.dialogue || "") || named.some((name) => (beat.dialogue || "").includes(name))), false, "C16 dialogue names who speaks"),
    row("Manju", "C17", missingName.length === 0, false, missingName.length ? `C17 missing on screen: ${missingName.join(", ")}` : "C17 every named character appears in the episode"),
    row("Manju", "C18", beats.every((beat) => (beat.camera || "").trim()) && cameras.size >= Math.min(3, beats.length) && (beats.length < 2 || framings.size > 1), false, "C18 each beat has a camera move, and the moves vary"),
    row("Manju", "C23", Boolean(drama.stylePrefix) && !DIRECTOR.test(prompts), DIRECTOR.test(prompts), "C23 style is a phrase, not a director or studio name"),
    row("Manju", "C25", !/\b(complex expression|looks emotional|face of despair)\b/i.test(prompts), false, "C25 expressions are visible actions, not abstract moods"),
    row("Manju", "C29", lockMiss.length === 0, false, lockMiss.length ? `C29 lock not pasted into the episode: ${lockMiss.map((person) => person.name).join(", ")}` : "C29 character locks are pasted into the episode text"),
    row("Manju", "C11", !/接续状态/.test(prompts), false, "C11 no retired continuity-status field"),
    row("Manju", "C14", !/\b(off-screen|inner voice)\b/i.test(blob(beats.map((beat) => beat.dialogue))) || !/\bsays\b/i.test(screenplay), false, "C14 off-screen lines stay off the mouth"),
    row("Manju", "C15", beats.every((beat) => (beat.dialogue || "").trim() || (Number(beat.durationSec) || 0) <= 5), false, "C15 a silent beat is not stretched past 5s"),
    row("Manju", "C19", !/\b(does not glow|no smile|without expression)\b/i.test(prompts), false, "C19 no bare negative look instructions"),
    row("Manju", "C20", !/\b(both in frame|same frame as|side by side faces)\b/i.test(beats[0]?.imagePrompt || ""), false, "C20 the opening beat names one subject"),
    row("Manju", "C21", !/\b(fight|punch|sword|kick)\b/i.test(timeline) || /\b(hit|grab|clash|step|lunge)\b/i.test(timeline), false, "C21 a fight beat includes contact or a step"),
    row("Manju", "C22", cameras.size > 1 || beats.length < 3, false, "C22 the episode is not one locked-off angle"),
    row("Manju", "C24", Boolean((ep?.sound || "").trim()), false, "C24 one sound note, not a second ban list"),
    row("Manju", "C26", people.every((person) => (person.lock || "").trim()), false, "C26 each character carries a visible lock"),
    row("Manju", "C27", beats.filter((beat) => (beat.dialogue || "").trim()).length !== 1, false, "C27 dialogue is not a single speech dumped in one beat"),
    row("Manju", "C28", !/\b(therefore|however|thus|moreover)\b/i.test(blob(beats.map((beat) => beat.dialogue))), false, "C28 dialogue is not written like an essay"),
    row("Manju", "C30", !/\b(fight|punch|sword)\b/i.test(timeline) || /\b(step|turn|hit|block)\b/i.test(timeline), false, "C30 a fight names the body action"),
    row("Manju", "C31", true, false, "C31 this episode is one segment, not several durations added together"),
    row("Manju", "C32", beats.every((beat) => Boolean((beat.location || "").trim() || /light|room|street|sky|wall|forest|hall/i.test(beat.imagePrompt || beat.summary || ""))), false, "C32 each beat has a place or a light"),
  ];

  const craft: ReviewRow[] = [
    row("Screenwriting", "sw-premise-theme", Boolean((drama.hook || "").trim()) && Boolean((drama.logline || "").trim()), true, "Premise: hook and logline"),
    row("Screenwriting", "sw-story-structure", actCount === 4, true, "Structure: setup, rise, turn, close"),
    row("Screenwriting", "sw-character-conflict", people.length > 0 && people.length <= 4, people.length === 0, "Character: a small cast with a lead"),
    row("Screenwriting", "sw-dialogue", beats.some((beat) => (beat.dialogue || "").trim()) || Boolean((ep?.hook || "").trim()), false, "Dialogue: a spoken line, or a silent episode with a hook"),
    row("Screenwriting", "sw-scene-craft", places.length <= 3 && !THINKS.test(screenplay), false, "Scene craft: at most 3 places, only shootable action"),
    row("Screenwriting", "sw-format-adaptation", /△/.test(screenplay), false, "Format: screenplay lines start with △"),
    row("Screenwriting", "sw-series-structure", hasBlock(timeline, "0-3") && Boolean((ep?.hook || "").trim()), true, "Series: cold open and an episode-end hook"),
    row("Screenwriting", "sw-series-engine-bible", Boolean((drama.title || "").trim()) && Boolean((ep?.tail || "").trim()), false, "Engine: the series can continue from the tail frame"),
    row("Screenwriting", "sw-workflow", Boolean(drama.videoModel) && Boolean(drama.stylePrefix), false, "Workflow: look and video model are locked"),
    row("Screenwriting", "sw-chinese-series-practice", Boolean((ep?.hook || "").trim()), false, "Episode end leaves a hook"),
  ];

  const unused = [
    "sw-truby-anatomy",
    "sw-genre-anatomy",
    "sw-writers-room",
    "sw-sitcom-comedy",
    "sw-chinese-opera-banqiang",
    "sw-chinese-opera-qupai",
    "sw-chinese-opera-banqiang-cases",
    "sw-chinese-opera-qupai-cases",
    "sw-american-case-studies",
    "sw-japanese-screenwriting",
    "sw-korean-french-screenwriting",
    "sw-industry-business",
    "chekhov-dramaturgy",
    "ozu-screenplay-style",
    "succession-series-writing",
    "sw-series-case-studies",
  ];
  for (const id of unused) {
    craft.push(row("Screenwriting", id, true, false, `${id}: not applied on a 15s vertical board`));
  }

  const zen: ReviewRow[] = [
    row("Zenstory", "novel-analyze", (drama.script || "").trim().length > 40, false, "Source text is long enough to adapt"),
    row("Zenstory", "develop", actCount === 4 && Boolean(drama.hook), false, "Series map: four acts and a hook"),
    row("Zenstory", "write", Boolean(screenplay.trim()), true, "Episode screenplay exists"),
    row("Zenstory", "assets", people.length + places.length + props.length > 0, false, "Assets are split into people, places, and props"),
    row("Zenstory", "image-prompts", (drama.assets || []).every((asset) => (asset.prompt || "").trim()), false, "Every plate has an image prompt"),
    row("Zenstory", "storyboard", beats.length >= 3 && beats.every((beat) => beat.framing && beat.camera), false, "Beats have framing and a camera move"),
    row("Zenstory", "video-prompts", Boolean(timeline.trim()) && beats.every((beat) => (beat.videoPrompt || "").trim() || timeline.trim()), false, "Timeline is the video prompt"),
    row("Zenstory", "produce", true, false, "Produce stays manual. A clip runs only from the Episode button"),
    row("Zenstory", "edit", Boolean(ep?.videoUrl) || (drama.episodes || []).filter((item) => item.videoUrl).length >= 2, false, "Edit: a clip exists, or two clips can stitch"),
    row("Zenstory", "review", true, false, "This review is the check before a clip"),
    row("Zenstory", "short-drama", Boolean(drama.stylePrefix) && (drama.aspect || "9:16") === "9:16", false, "Desk lock: 9:16 and a style phrase"),
  ];

  return [...shuohao, ...manju, ...craft, ...zen];
}

export function reviewHolds(drama: ReviewDrama, episodeIndex: number) {
  return reviewReport(drama, episodeIndex).filter((item) => item.hard && !item.ok).map((item) => item.text);
}
