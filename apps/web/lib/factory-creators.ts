import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { parseCreatorLook, type CreatorLook } from "./factory-native-audio";
import { isCreatorStillUrl, type PersonaFields } from "./factory-wizard";
import { dataRoot, ensureDataDirs } from "./paths";

export type FactoryCreator = PersonaFields & {
  id: string;
  name: string;
  stillUrl: string;
  voiceId: string;
  look: CreatorLook | null;
  createdAt: string;
};

type Db = { creators: FactoryCreator[] };

function filePath() {
  ensureDataDirs();
  return path.join(dataRoot(), "db", "factory-creators.json");
}

function readDb(): Db {
  const file = filePath();
  if (!fs.existsSync(file)) return { creators: [] };
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as Db;
    return { creators: Array.isArray(parsed.creators) ? parsed.creators : [] };
  } catch {
    return { creators: [] };
  }
}

function writeDb(db: Db) {
  const file = filePath();
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, file);
}

export function listFactoryCreators() {
  return readDb().creators.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function saveFactoryCreator(input: {
  name?: string;
  stillUrl: string;
  voiceId?: string;
  look?: CreatorLook | null;
} & Partial<PersonaFields>) {
  if (!isCreatorStillUrl(input.stillUrl)) throw new Error("Select a creator photo before saving.");
  const db = readDb();
  const row: FactoryCreator = {
    id: randomUUID(),
    name: (input.name || "").trim() || "Saved creator",
    stillUrl: input.stillUrl,
    voiceId: input.voiceId || "",
    look: input.look ? parseCreatorLook(input.look) : null,
    personaRole: input.personaRole || "",
    personaEnergy: input.personaEnergy || "",
    personaEmotion: input.personaEmotion || "",
    personaDialect: input.personaDialect || "",
    personaSetting: input.personaSetting || "",
    createdAt: new Date().toISOString(),
  };
  db.creators.push(row);
  writeDb(db);
  return row;
}
