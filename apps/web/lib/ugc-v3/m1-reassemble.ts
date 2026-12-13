import path from "node:path";
import { dataRoot } from "../paths";
import { whisperWords } from "./asr";
import { assembleCut } from "./edit/assemble";

const id = "2fe334fd-b257-4694-97c6-44a2cd925803";
const dir = path.join(dataRoot(), "media", "ugc-v3", "jobs", id);
const take = path.join(dir, "take.mp4");
const voice = path.join(dir, "voice.wav");

whisperWords(take, 16).then((words) => assembleCut({
  takes: [{ file: take, lipSync: true }],
  voiceWav: voice,
  words,
  dir,
})).then((cut) => {
  console.log(cut.final);
}).catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
