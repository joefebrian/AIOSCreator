import fs from "node:fs";
import {
  COMPLETE_SET_ENGINE,
  COMPLETE_SET_KEYS,
  COMPLETE_SET_PROMPTS,
  SLOT_DEFS,
  type SlotKey,
} from "./character-prompts";
import { getCharacter, setSlot } from "./characters";
import { characterSlotFile, characterSlotUrl, mediaUrlToPath } from "./paths";
import { generateStill } from "./stills";
import { characterStillRefs } from "./still-refs";
import { updateJob } from "./store";

function plateOnDisk(id: string, key: SlotKey): string | undefined {
  const slot = getCharacter(id)?.slots.find((s) => s.key === key);
  if (!slot?.url) return undefined;
  const path = mediaUrlToPath(slot.url);
  return fs.existsSync(path) ? path : undefined;
}

/** Plates still missing, in protocol order: headshot, 3/4, full body. */
export function missingPlateKeys(id: string): SlotKey[] {
  return COMPLETE_SET_KEYS.filter((key) => !plateOnDisk(id, key));
}

/**
 * Headshot, then 3/4, then full body.
 * A plate that already has a file is left as it is.
 * A failed plate throws and the later plates do not start.
 */
export async function ensurePlateOrder(id: string, jobId: string): Promise<string[]> {
  const paths: string[] = [];
  const n = COMPLETE_SET_KEYS.length;
  for (let i = 0; i < n; i++) {
    const key = COMPLETE_SET_KEYS[i]!;
    const def = SLOT_DEFS.find((s) => s.key === key);
    const prompt = COMPLETE_SET_PROMPTS[key] || def?.prompt || "";
    updateJob(jobId, { progress: `${i + 1}/${n} ${def?.label || key}` });
    const existing = plateOnDisk(id, key);
    if (existing) {
      paths.push(existing);
      continue;
    }
    const row = getCharacter(id);
    if (!row) throw new Error("character missing");
    const { buffer } = await generateStill(prompt, characterStillRefs(row), COMPLETE_SET_ENGINE, {
      kind: "restyle",
    });
    const dest = characterSlotFile(id, key, "png");
    const mediaUrl = characterSlotUrl(id, key, "png");
    fs.writeFileSync(dest, buffer);
    setSlot(id, key, { url: mediaUrl, jobId, prompt, upscaled: false });
    paths.push(dest);
  }
  return paths;
}
