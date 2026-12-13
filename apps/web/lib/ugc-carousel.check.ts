import { approveCarouselBrief, buildCarouselDraft, carouselCaptionLines, carouselStillBlocker, editCarouselLine, listingFactsForSku, onImageLine, setCarouselAngle, setCarouselMarket, stillPromptFor } from "./ugc-carousel";
import type { EvidenceFact } from "./fact-evidence";

function check(name: string, ok: boolean) {
  if (!ok) throw new Error(name);
  console.log("ok", name);
}

const basis = "Published on the Amazon listing.";
function fact(id: string, statement: string, extra: Partial<EvidenceFact> = {}): EvidenceFact {
  return { id, skuId: "sku-1", statement, state: "CONFIRMED", sourceLevel: "LISTING", kind: "LISTING", reviewBasis: basis, ...extra };
}

const facts = listingFactsForSku(
  [
    fact("f1", "Two textured sides for daily pad use"),
    fact("f2", "Seventy pads in one jar"),
    fact("f3", "Use after cleansing on dry skin"),
    fact("price", "Now only RM 49.90 today"),
    fact("link", "Buy it at https://shop.example/pads today"),
    fact("stat", "Pores look 50% smaller"),
    fact("ugc", "My skin looks glowy", { provenance: { referenceId: "clip" } }),
    fact("other", "A different sku fact", { skuId: "sku-2" }),
  ],
  "sku-1",
);
check("listing facts skip ugc, other sku, and stay eligible", facts.map((row) => row.id).join(",") === "f1,f2,f3,price,link,stat");

const draft = buildCarouselDraft({
  productId: "prod-1",
  productTitle: "Zero Pore Pad",
  skuId: "sku-1",
  facts,
});
check("three facts make five slides", draft.slides.map((row) => row.role).join(",") === "cover,point,point,point,close");
check("price and percent stay off the slides", draft.slides.every((row) => !/RM|%|https/i.test(row.onImage)));
check("prompts wait for approval", draft.slides.every((row) => row.stillPrompt === "") && draft.approved === false);
check("malaysia close has no shop url", draft.market === "MY" && draft.slides.at(-1)?.onImage === "Tengok di kedai");

const approved = approveCarouselBrief(draft);
check("approval writes a still prompt", approved.approved && approved.slides.every((row) => row.stillPrompt.includes("9:16")));
check(
  "selling lines stay out of the still prompt",
  approved.slides.filter((row) => row.role !== "cover").every((row) => !row.stillPrompt.includes(row.onImage)),
);
check("still prompt forbids drawn text", approved.slides.every((row) => row.stillPrompt.includes("Do not draw words") && row.stillPrompt.includes("not a person")));
check("problem-aware still is set in the market", approved.slides.every((row) => row.stillPrompt.includes("Malaysian home")));
check(
  "point slides do not repeat the same beat",
  approved.slides.find((row) => row.id === "point-1")?.stillPrompt !== approved.slides.find((row) => row.id === "point-3")?.stillPrompt,
);
check("generate waits for an approved problem-aware brief", carouselStillBlocker({ ...draft, market: "MY" }, "cover") === "Approve the brief before generating a still.");
check("generate waits for a market", carouselStillBlocker({ ...approved, market: "" as "MY" }, "cover") === "Pick a market before generating a still.");
const us = setCarouselMarket(approved, "US", "Zero Pore Pad");
check("market change clears approval and switches the close", !us.approved && us.slides.at(-1)?.onImage === "See it on the shop" && us.slides.every((row) => row.stillPrompt === ""));
const listicle = approveCarouselBrief(setCarouselAngle(draft, "listicle"));
check("listicle does not generate yet", carouselStillBlocker(listicle, "cover").includes("Problem-aware"));

const edited = editCarouselLine(approved, "point-1", "Soft textured sides");
check("an edit clears approval and prompts", !edited.approved && edited.slides.every((row) => row.stillPrompt === ""));

const angled = setCarouselAngle(draft, "listicle");
const cover = stillPromptFor(angled, { role: "cover", id: "cover" });
const other = stillPromptFor({ ...angled, angle: "problem-aware" }, { role: "cover", id: "cover" });
check("cover angle changes the still scene only", cover !== other && !cover.includes("Soft textured"));

const short = buildCarouselDraft({
  productId: "prod-2",
  productTitle: "Zero Pore Pad",
  skuId: "sku-1",
  facts: facts.filter((row) => row.id === "f1"),
});
check("one fact stays shorter than five", short.slides.length === 3 && /shorter than five/.test(short.note));

const empty = buildCarouselDraft({ productId: "prod-3", productTitle: "Jar", skuId: "", facts: [] });
check("no fact means no slides", empty.slides.length === 0 && /No confirmed listing fact/.test(empty.note));

const priced = buildCarouselDraft({
  productId: "prod-4",
  productTitle: "Zero Pore Pad",
  skuId: "sku-1",
  facts: facts.filter((row) => row.id === "price" || row.id === "stat" || row.id === "link"),
});
check("price, link, and percent facts do not become slides", priced.slides.length === 0);

let rejected = false;
try {
  editCarouselLine(draft, "cover", "one two three four five six seven eight nine");
} catch {
  rejected = true;
}
check("nine words are rejected", rejected);
check(
  "a title stops before the subtitle dash",
  onImageLine("Korean Chic Chiffon Shirt with Puffed Sleeves - Round Neckline").line === "Korean Chic Chiffon Shirt with Puffed Sleeves",
);
check("caption wraps onto short lines", carouselCaptionLines("CIVAGO tumbler straw stainless steel", 16).length === 3);

console.log("ugc carousel checks passed");
