export type GateRow = { id: string; ok: boolean; hard: boolean; text: string };

type GateAsset = { kind: string; name?: string; prompt?: string; lock?: string };
type GateShot = { episodeIndex: number; framing: string; durationSec: number };
type GateEpisode = { index: number; hook?: string; timeline?: string; tail?: string; blocking?: string; sound?: string };
type GateDrama = {
  title?: string;
  hook?: string;
  assets?: GateAsset[];
  episodes?: GateEpisode[];
  shots?: GateShot[];
};

function row(id: string, ok: boolean, hard: boolean, text: string): GateRow {
  return { id, ok, hard, text };
}

export function seriesGates(drama: GateDrama): GateRow[] {
  const title = (drama.title || "").trim();
  const people = (drama.assets || []).filter((a) => a.kind === "character");
  const places = (drama.assets || []).filter((a) => a.kind === "scene");
  return [
    row("title", Boolean(title) && !/^untitled/i.test(title), true, "Series title is set"),
    row("hook", Boolean((drama.hook || "").trim()), true, "Series hook is one sell line"),
    row("cast", people.length > 0 && people.length <= 4, people.length === 0 || people.length > 4, people.length ? `${people.length} characters (keep it to 4)` : "At least one character plate"),
    row("places", places.length <= 3, false, places.length ? `${places.length} locations (keep it to 3)` : "No location plate yet"),
    row(
      "locks",
      people.every((p) => (p.lock || p.prompt || "").trim()),
      false,
      "Each character has a lock phrase or a plate prompt",
    ),
  ];
}

export function episodeGates(drama: GateDrama, episodeIndex: number): GateRow[] {
  const ep = (drama.episodes || []).find((e) => e.index === episodeIndex);
  const beats = (drama.shots || []).filter((s) => s.episodeIndex === episodeIndex);
  const framings = new Set(beats.map((b) => b.framing).filter(Boolean));
  const seconds = beats.reduce((n, b) => n + (Number(b.durationSec) || 0), 0);
  const timeline = ep?.timeline || "";
  return [
    row("ep-hook", Boolean((ep?.hook || "").trim()), true, "Episode ends on a hook"),
    row("open", /0\s*-\s*3/.test(timeline), true, "Timeline opens at 0–3s"),
    row("close", /12\s*-\s*15/.test(timeline), true, "Timeline lands on 12–15s"),
    row("tail", Boolean((ep?.tail || "").trim()), true, "Tail frame is written for the next episode"),
    row("block", Boolean((ep?.blocking || "").trim()), false, "Opening positions: who stands where"),
    row("beats", beats.length >= 3 && beats.length <= 5, true, `${beats.length || 0} beats (3–5)`),
    row("frames", beats.length < 2 || framings.size > 1, false, "Framing changes inside the episode"),
    row("time", seconds >= 12 && seconds <= 16, false, `Beats add up to ${seconds || 0}s`),
    row("sound", /effect|no music/i.test(ep?.sound || ""), false, "Sound is effects only, no score"),
  ];
}

export function holdReasons(drama: GateDrama, episodeIndex: number) {
  return [...seriesGates(drama), ...episodeGates(drama, episodeIndex)].filter((g) => g.hard && !g.ok).map((g) => g.text);
}
