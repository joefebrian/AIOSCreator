import fs from "node:fs";
import { validatePack } from "./batches";
import { studioData } from "./studio-data";

// Offline replacement for the hard-coded paid demo. Pass a saved Factory brief.
const path = process.argv[2];
if (!path) throw new Error("Pass the path to a Factory JSON brief.");
const { recipe, variants, quote } = validatePack(JSON.parse(fs.readFileSync(path, "utf8")), studioData());
console.log(JSON.stringify({ recipe, variants, quote }, null, 2));
