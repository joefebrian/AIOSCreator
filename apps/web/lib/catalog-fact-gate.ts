import { isResultClaim, isSourceTestimonial } from "./fact-evidence";

const STOP = new Set("this that with from your have been were they them into over under about women womens woman item product listing designed comes include includes available made".split(" "));

export function collapseText(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

export function isAutoConfirmBlocked(statement: string, claimClass?: string | null) {
  if (claimClass === "source_appearance") return true;
  if (isSourceTestimonial({ statement })) return true;
  return isResultClaim(statement);
}

export function textInListing(needle: string, listing: string) {
  const line = collapseText(needle).toLowerCase();
  if (line.length < 8) return false;
  return collapseText(listing).toLowerCase().includes(line);
}

export function statementSupported(statement: string, listing: string) {
  if (textInListing(statement, listing)) return true;
  const words = collapseText(statement)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 4 && !STOP.has(word));
  if (!words.length) return false;
  const hay = collapseText(listing).toLowerCase();
  const hits = words.filter((word) => hay.includes(word)).length;
  return hits >= Math.min(2, words.length) && hits / words.length >= 0.6;
}

/** A confirmation is allowed only when the basis is a listing quote and the statement is in that listing. */
export function listingConfirmationOk(input: { statement: string; basis: string; listing: string; claimClass?: string | null }) {
  if (isAutoConfirmBlocked(input.statement, input.claimClass)) return false;
  if (!textInListing(input.basis, input.listing)) return false;
  return statementSupported(input.statement, input.listing);
}
