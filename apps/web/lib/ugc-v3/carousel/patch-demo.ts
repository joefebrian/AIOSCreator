import fs from "node:fs";
import path from "node:path";
import { hasApiProvider } from "../../api-providers";
import { comfyStatus } from "../../comfy";
import { carouselSettings } from "../catalog";
import { bakePlate, ensureBrands, listStarters, patchSpent, renderCarousel } from "./run";

const catalog = path.join(process.cwd(), "lib", "ugc-v3", "ugc-v3.models.json");

function writeNotes(id: string, faceSim: number | null, outfitOk: boolean | null, labelOk: boolean | null) {
  const raw = JSON.parse(fs.readFileSync(catalog, "utf8")) as { carousel: { imageEngines: { id: string; faceSim: number | null; note: string; recommendWhen: string; research?: boolean }[] } };
  const row = raw.carousel.imageEngines.find((engine) => engine.id === id);
  if (!row) return;
  row.faceSim = faceSim;
  const face = faceSim == null ? "wajah tidak terukur" : `wajah ${faceSim.toFixed(3)}`;
  const outfit = outfitOk == null ? "outfit tidak terukur" : outfitOk ? "outfit ok" : "outfit meleset";
  const label = labelOk == null ? "label tidak terukur" : labelOk ? "label ok" : "label rusak";
  row.note = `${face}. ${outfit}. ${label}.`;
  const measured = raw.carousel.imageEngines.filter((engine) => typeof engine.faceSim === "number");
  const bestFace = measured.slice().sort((a, b) => Number(b.faceSim) - Number(a.faceSim))[0];
  const bestLabel = raw.carousel.imageEngines.find((engine) => /label ok/.test(engine.note));
  for (const engine of raw.carousel.imageEngines) {
    if (engine.id.startsWith("seedream")) engine.recommendWhen = "";
    else if (bestFace && engine.id === bestFace.id) engine.recommendWhen = bestLabel && engine.id === bestLabel.id ? "both" : "person";
    else if (bestLabel && engine.id === bestLabel.id && engine.id !== bestFace?.id) engine.recommendWhen = "product";
    else if (engine.recommendWhen === "person" || engine.recommendWhen === "product") engine.recommendWhen = "";
  }
  fs.writeFileSync(catalog, JSON.stringify(raw, null, 2));
}

async function main() {
  const muse = hasApiProvider("meta");
  const comfy = await comfyStatus().catch(() => ({ ok: false, error: "offline" }));
  const results = [];
  if (muse) {
    const row = await bakePlate("muse-image-1.0");
    results.push(row);
    console.log(JSON.stringify({ plate: row }));
  } else console.log(JSON.stringify({ engineId: "muse-image-1.0", skipped: "key missing" }));
  if (comfy.ok) {
    const row = await bakePlate("qwen-image-2.1");
    results.push(row);
    console.log(JSON.stringify({ plate: row }));
  } else console.log(JSON.stringify({ engineId: "qwen-image-2.1", skipped: "error" in comfy ? comfy.error : "comfy down" }));
  for (const row of results) writeNotes(row.engineId, row.faceSim, row.outfitOk, row.labelOk);
  const brands = ensureBrands();
  const starters = listStarters();
  const how = starters.find((row) => row.id === "how_i_use_it");
  const bag = starters.find((row) => row.id === "always_in_my_bag");
  if (!how || !bag) throw new Error("Starter hilang.");
  const engineId = "qwen-image-3.0";
  const reason = "Dipilih eksplisit. Face sim terukur 0.891 dan outfit lock sudah jalan. Muse dan Qwen 2.1 dicatat terpisah di picker.";
  const hands = await renderCarousel({
    id: "hands-medicube",
    starter: how,
    brand: brands[0],
    characterId: "120ad4e4-cbcd-42b6-84ad-7de087b2b0d1",
    engineId,
    peopleMode: "hands",
    ledger: "patch",
    reason,
  });
  const none = await renderCarousel({
    id: "none-tumbler",
    starter: bag,
    brand: brands[1],
    characterId: "120ad4e4-cbcd-42b6-84ad-7de087b2b0d1",
    engineId,
    peopleMode: "none",
    ledger: "patch",
    reason: "Tanpa orang. Produk ke-2 karena tumbler memang barang yang selalu dibawa, sama seperti isi tas.",
  });
  console.log(JSON.stringify({ plates: results, hands: hands.zip, none: none.zip, patch: patchSpent(), main: none.spent }, null, 2));
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
