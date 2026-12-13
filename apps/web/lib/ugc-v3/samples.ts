import fs from "node:fs";
import path from "node:path";
import { listTemplateClips } from "../factory-template-clips";
import type { Skill } from "./skills/_schema";

function skillDir() {
  const candidates = [
    path.join(process.cwd(), "lib", "ugc-v3", "skills"),
    path.join(process.cwd(), "apps", "web", "lib", "ugc-v3", "skills"),
  ];
  const hit = candidates.find((dir) => fs.existsSync(dir));
  if (!hit) throw new Error("UGC skills folder is missing.");
  return hit;
}

export function loadSkills(): Skill[] {
  return fs.readdirSync(skillDir())
    .filter((name) => name.endsWith(".skill.json"))
    .map((name) => JSON.parse(fs.readFileSync(path.join(skillDir(), name), "utf8")) as Skill);
}

export function loadSkill(id: string) {
  const skill = loadSkills().find((row) => row.id === id);
  if (!skill) throw new Error(`Unknown skill ${id}.`);
  return skill;
}

const FACE_REVIEW = new Set(["T02", "T09"]);

export function skillForTemplate(templateId: string, skills = loadSkills()) {
  const direct = skills.find((skill) => skill.legacyTypeIds.includes(templateId));
  if (direct) return direct.id;
  if (FACE_REVIEW.has(templateId)) return "talking-review";
  return "";
}

export function listSampleLibrary() {
  const skills = loadSkills();
  const clips = listTemplateClips().map((clip) => ({
    ...clip,
    skillId: skillForTemplate(clip.templateId, skills),
    typeLabel: clip.templateId || "—",
  }));
  const groups = skills.map((skill) => ({
    id: skill.id,
    name: skill.name,
    locked: skill.requiredAssets.includes("packaging"),
    lockReason: skill.requiredAssets.includes("packaging") ? "Butuh foto kotak tertutup." : "",
    clips: clips.filter((clip) => clip.skillId === skill.id),
  }));
  const loose = clips.filter((clip) => !clip.skillId);
  return { groups, loose };
}
