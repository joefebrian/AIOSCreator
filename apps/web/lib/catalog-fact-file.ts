import { isPublishedListingBasis, isResultClaim, isSourceTestimonial, marketplaceListingBasis } from "./fact-evidence";
import { getProduct } from "./products";
import { applyListingConfirmations, readSharedCatalog, type CatalogFact } from "./shared-catalog";

function fromUgcVideo(fact: CatalogFact) {
  if (fact.provenance?.acceptedForSku) return false;
  return Boolean(fact.provenance?.referenceId) || fact.sourceType === "ugc" || fact.provenance?.claimClass === "source_appearance";
}

function fromShopListing(fact: CatalogFact) {
  if (fromUgcVideo(fact)) return false;
  if (fact.sourceType === "manual" || fact.sourceType === "image" || fact.sourceType === "campaign") return false;
  return fact.sourceType === "listing" || fact.sourceLevel === "LISTING" || fact.kind === "LISTING";
}

function needsShopConfirm(fact: CatalogFact) {
  if (!fromShopListing(fact) || isSourceTestimonial(fact)) return false;
  if (fact.state === "REJECTED" || fact.state === "CONFLICTED") return false;
  const basis = (fact.reviewBasis || "").trim();
  if (fact.state === "CONFIRMED" && isPublishedListingBasis(basis)) return false;
  if (fact.state === "CONFIRMED" && basis.length >= 8 && !isResultClaim(fact.statement)) return false;
  return fact.state === "EXTRACTED" || fact.state === "CONFIRMED";
}

/** Marketplace description lines are the brand's own SKU copy. UGC video lines are not. */
export async function fileListingFacts(skuId: string) {
  const db = readSharedCatalog();
  const sku = db.skus.find((row) => row.id === skuId);
  if (!sku) throw new Error("SKU not found");
  const product = sku.legacyProductId ? getProduct(sku.legacyProductId) : null;
  const basis = marketplaceListingBasis(product?.provider);
  const facts = db.facts.filter((fact) => fact.skuId === sku.id);
  const candidates = facts.filter(needsShopConfirm);
  const held = facts.filter((fact) => fact.state !== "REJECTED" && fact.state !== "CONFLICTED" && (fromUgcVideo(fact) || isSourceTestimonial(fact))).length;
  if (!candidates.length) {
    return { confirmed: 0, skipped: held, already: true, skuId: sku.id };
  }
  const applied = applyListingConfirmations(sku.id, candidates.map((fact) => ({ factId: fact.id, basis })));
  return { confirmed: applied.confirmed, skipped: held, already: false, skuId: sku.id };
}
