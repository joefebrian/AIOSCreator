import fs from "node:fs";
import path from "node:path";
import { dataRoot, ensureDataDirs } from "./paths";
import { cleanBlueprintBeats, cleanMarketPack, emptyWizardDraft, type WizardDraft } from "./factory-wizard";

type Db = { drafts: WizardDraft[] };

function filePath() {
  ensureDataDirs();
  return path.join(dataRoot(), "db", "ugc-factory-wizard.json");
}

function readDb(): Db {
  const file = filePath();
  if (!fs.existsSync(file)) return { drafts: [] };
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as Db;
    return { drafts: Array.isArray(parsed.drafts) ? parsed.drafts : [] };
  } catch {
    return { drafts: [] };
  }
}

function writeDb(db: Db) {
  const file = filePath();
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, file);
}

export function normalizeWizardDraft(draft: WizardDraft): WizardDraft {
  const base = emptyWizardDraft(draft.id);
  const stillSource = draft.stillSource === "generated" || draft.stillSource === "upload" || draft.stillSource === "saved" ? draft.stillSource : "";
  const writer = draft.scriptWriter === "gpt-6.1-sol" ? "gpt-6.1-sol" : "gpt-6-astra";
  const ugcMode = draft.ugcMode === "adapt" || draft.ugcMode === "new" ? draft.ugcMode : "duplicate";
  const audioPolicy = draft.audioPolicy === "replace" || draft.audioPolicy === "translate" ? draft.audioPolicy : "preserve";
  const captionPolicy = draft.captionPolicy === "replace" || draft.captionPolicy === "remove" ? draft.captionPolicy : "keep";
  const speechMode = draft.speechMode === "talking" || draft.speechMode === "voiceover" || draft.speechMode === "silent" ? draft.speechMode : "";
  const referenceSpeechMode = draft.referenceSpeechMode === "talking" || draft.referenceSpeechMode === "voiceover" || draft.referenceSpeechMode === "silent" || draft.referenceSpeechMode === "unknown" ? draft.referenceSpeechMode : "";
  return { ...base, ...draft, id: draft.id, stillSource, scriptWriter: writer, varyCreator: Boolean(draft.varyCreator), speechMode, referenceSpeechMode, scriptRequestId: draft.scriptRequestId || "", ugcMode, audioPolicy, captionPolicy, replaceProduct: draft.replaceProduct !== false, replaceCreator: Boolean(draft.replaceCreator), replaceDialogue: Boolean(draft.replaceDialogue), blueprintBeats: cleanBlueprintBeats(draft.blueprintBeats), marketPack: cleanMarketPack(draft.marketPack, draft.market || base.market) };
}

export function readWizardDraft(id: string) {
  const row = readDb().drafts.find((item) => item.id === id);
  return row ? normalizeWizardDraft(row) : null;
}

export function latestWizardDraft() {
  const drafts = readDb().drafts;
  const row = drafts[drafts.length - 1];
  return row ? normalizeWizardDraft(row) : null;
}

export function saveWizardDraft(draft: WizardDraft) {
  const db = readDb();
  const index = db.drafts.findIndex((row) => row.id === draft.id);
  const next = { ...draft, updatedAt: new Date().toISOString() };
  if (index >= 0) db.drafts[index] = next;
  else db.drafts.push(next);
  db.drafts = db.drafts.slice(-20);
  writeDb(db);
  return next;
}

export function patchWizardDraft(id: string, patch: Partial<WizardDraft>) {
  const current = readWizardDraft(id) || emptyWizardDraft(id);
  return saveWizardDraft({ ...current, ...patch, id });
}
