import fs from "node:fs";
import path from "node:path";
import { dataRoot } from "../../paths";
import { ensureBrands, listStarters, renderCarousel, topHooks } from "./run";

function trace(row: unknown) {
  const line = JSON.stringify(row);
  console.log(line);
  fs.mkdirSync(path.join(dataRoot(), "media", "ugc-v3", "carousel"), { recursive: true });
  fs.appendFileSync(path.join(dataRoot(), "media", "ugc-v3", "carousel", "run.log"), `${line}\n`);
}

const reason = "Person slides need the measured 0.891 face score. Outfit lock stays on.";

async function main() {
  const brands = ensureBrands();
  const medicube = brands[0];
  const tumbler = brands[1];
  const starters = listStarters();
  const daily = starters.find((row) => row.id === "daily_routine");
  const how = starters.find((row) => row.id === "how_i_use_it");
  if (!daily || !how) throw new Error("Starters missing.");
  const characterId = "120ad4e4-cbcd-42b6-84ad-7de087b2b0d1";
  const engineId = "qwen-image-3.0";
  const first = await renderCarousel({ id: "daily-medicube", starter: daily, brand: medicube, characterId, engineId, reason });
  const second = await renderCarousel({
    id: "daily-tumbler",
    starter: { ...daily, dna: { ...daily.dna, sampleId: first.id, id: "recreate-from-daily-medicube" } },
    brand: tumbler,
    characterId,
    engineId,
    reason: "Recreate the daily_routine DNA onto a tumbler, because it is also a thing you repeat every day.",
  });
  const third = await renderCarousel({ id: "how-tumbler", starter: how, brand: tumbler, characterId, engineId, reason: "Product-led slides. Same engine, chosen explicitly, not preselected in the UI." });
  const hooks = topHooks(medicube);
  const alt = hooks[1]?.adapted || "rutinitas malam aku yang nggak aku skip";
  const variantStarter = JSON.parse(JSON.stringify(daily)) as typeof daily;
  if (variantStarter.dna.slides[0].text) variantStarter.dna.slides[0].text.content = alt;
  const variant = await renderCarousel({
    id: "daily-medicube-hook2",
    starter: variantStarter,
    brand: medicube,
    characterId,
    engineId,
    reason: "Hook library #2. Only slide 1 is rendered again.",
    onlySlides: [1],
    seedFrom: first.dir,
  });
  trace({ first: first.zip, second: second.zip, third: third.zip, variant: variant.zip, spent: variant.spent });
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  try {
    fs.appendFileSync(path.join(dataRoot(), "media", "ugc-v3", "carousel", "run.log"), `${JSON.stringify({ error: message })}\n`);
  } catch { /* log dir may be missing */ }
  console.error(message);
  process.exitCode = 1;
});
