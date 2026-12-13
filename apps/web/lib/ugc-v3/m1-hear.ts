import path from "node:path";
import { whisperWords, wordErrorRate } from "./asr";

const file = process.argv[2];
const script = "Gue mau kasih liat medicube Toner Pads Zero Pore. Dua sisinya beda, yang timbul sama yang halus. Gue swipe habis cuci muka. Wanginya kalem, nggak nyelekit. Serius, ini yang paling gampang.";
whisperWords(file, 16).then((words) => {
  const heard = words.map((word) => word.w).join(" ");
  console.log(heard);
  console.log("WER", wordErrorRate(script, heard));
}).catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
