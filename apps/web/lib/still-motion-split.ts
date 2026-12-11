/** Still is a frozen frame. Motion is what changes. Not a Soul ID workflow. */

const CAMERA_MOVE =
  /\b(dolly(?:\s+in|\s+out)?|push[-\s]?in|pull[-\s]?out|tracking shot|orbits?|orbiting|crane(?:\s+up|\s+down)?|handheld|zooms?(?:\s+in|\s+out)?|zooming|whip[-\s]?pan|camera (?:moves|follows|pushes|pulls|dollies|orbits|zooms))\b/i;

const TIME =
  /\b\d+\s*[–\-]\s*\d+\s*(?:seconds?|s)\b|\bthen\b|\bstarts to\b|\bbegins to\b|\bover the next\b|\ba moment later\b/i;

const ACT =
  /\b(walks?|runs?|turns?|blinks?|reaches?|steps?|nods?|shifts?|raises?|lowers?|lifts?|glances?|breathes?|inhales?|smiles?|opens?|closes?|settles?)\b/i;

const STARTS = /\b(walks?|runs?|steps forward|turns around|turns her|turns his|reaches for|sits down|stands up)\b/i;

const LOOK =
  /\b(wearing|wardrobe|hairstyle|hair|freckles|cheekbones|skin tone|dressed in|outfit|swimsuit|bodysuit|jacket|dress|the face|her face|his face)\b/i;

export const STILL_FRAME_RULE =
  "Still prompt: frozen frame only. Who, wardrobe, place, light, and a held pose. No camera move, no timestamp, no then, no start of an action.";

export const MOTION_ONLY_RULE =
  "Motion prompt: only what changes, the camera move, and the timing. Do not repeat face, hair, wardrobe, or the room. The still is already the first frame.";

function clauses(text: string): string[] {
  return text
    .replace(/\r\n/g, "\n")
    .split(/\n+|(?<=[.!?])\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function join(parts: string[]): string {
  return parts.join(" ").replace(/[ \t]{2,}/g, " ").trim();
}

function moves(sentence: string): boolean {
  return CAMERA_MOVE.test(sentence) || TIME.test(sentence) || ACT.test(sentence);
}

/** Drop camera moves and time from a still. A held pose stays. */
export function freezeStillPrompt(text: string, keepIfEmpty = false): string {
  const src = (text || "").trim();
  if (!src) return "";
  const kept = clauses(src).filter((sentence) => !CAMERA_MOVE.test(sentence) && !TIME.test(sentence) && !STARTS.test(sentence));
  const out = join(kept);
  return out || (keepIfEmpty ? src : "");
}

/** Drop appearance-only lines from a motion prompt. Action, camera, and time stay. */
export function motionOnlyPrompt(text: string, keepIfEmpty = false): string {
  const src = (text || "").trim();
  if (!src) return "";
  const kept = clauses(src).filter((sentence) => {
    if (/^(do not|don't|keep the|the still|the attached|camera\s*:|no\b)/i.test(sentence)) return true;
    if (LOOK.test(sentence) && !moves(sentence)) return false;
    return true;
  });
  const out = join(kept);
  return out || (keepIfEmpty ? src : "");
}
