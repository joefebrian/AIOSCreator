import { isAutoConfirmBlocked, listingConfirmationOk, textInListing } from "./catalog-fact-gate";
import { presentFact } from "./fact-evidence";

function check(name: string, ok: boolean) {
  if (!ok) {
    console.error("fail", name);
    process.exitCode = 1;
  }
}

const listing = "medicube Zero Pore Pad 2.0. Two textured sides. Use after cleansing.";
check("quote is in the listing", textInListing("Two textured sides", listing));
check("short quote refused", !textInListing("Pad", listing));
check("verbatim fact confirms", listingConfirmationOk({ statement: "Two textured sides.", basis: "Two textured sides", listing }));
check("paraphrase basis refused", !listingConfirmationOk({ statement: "Two textured sides.", basis: "The pad has two different textures.", listing }));
check("testimonial blocked", isAutoConfirmBlocked("Look how glowy my skin looks."));
check("testimonial confirm refused", !listingConfirmationOk({ statement: "Look how glowy my skin looks.", basis: "Two textured sides", listing }));
check("percent result stays unconfirmed", !listingConfirmationOk({ statement: "Pores look 50% smaller.", basis: "Pores look 50% smaller.", listing: "Pores look 50% smaller after one week." }));
check("ingredient percent can confirm", listingConfirmationOk({ statement: "Dual-Textured Pad with 4.5% AHA Lactic Acid.", basis: "4.5% AHA Lactic Acid", listing: "Dual-Textured Pad with 4.5% AHA Lactic Acid." }));
const shop = presentFact({ statement: "Witness a significant reduction in pores.", state: "CONFIRMED", sourceLevel: "LISTING", kind: "LISTING", reviewBasis: "Published on the Amazon listing." });
check("amazon description is a sku fact", shop.status === "Confirmed for this SKU" && shop.eligible);
const video = presentFact({ statement: "Look how glowy my skin looks.", state: "CONFIRMED", provenance: { claimClass: "source_appearance", referenceId: "ref" } });
check("ugc video line stays unconfirmed", video.status === "Needs review" && !video.eligible);
const kept = presentFact({ statement: "Look how glowy my skin looks.", state: "CONFIRMED", reviewBasis: "Quote from the reference video.", provenance: { claimClass: "source_appearance", referenceId: "ref" } });
check("unaccepted quote is not a sku fact", kept.status === "Source quote kept" && !kept.eligible);
const accepted = presentFact({ statement: "Look how glowy my skin looks.", state: "CONFIRMED", reviewBasis: "video based on mediacube ad campaign", provenance: { claimClass: "source_appearance", referenceId: "ref", acceptedForSku: true } });
check("operator confirm accepts the quote", accepted.status === "Confirmed for this SKU" && accepted.eligible);

if (process.exitCode) console.error("catalog fact gate failed");
else console.log("ok");
