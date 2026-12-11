/** CreatorOS side of the Affitor pack. Drafts and a disclosure line. No publish, no saved program ID. */

export const AFFILIATE_DISCLOSURE = "Affiliate link. I may earn a commission if you buy through it.";

export function disclosureIssue(input: { commercial?: boolean; disclosure?: string }): string {
  if (input.commercial !== true) return "";
  if ((input.disclosure || "").trim()) return "";
  return "Add the affiliate disclosure before this can be approved.";
}

/** Keeps the disclosure at the end when a platform caps the text. */
export function withDisclosure(caption: string, disclosure: string, limit: number): string {
  const note = disclosure.trim();
  const body = caption.trim();
  if (!note) return body.slice(0, limit);
  if (note.length >= limit) return note.slice(0, limit);
  const room = limit - note.length - 1;
  const head = body.slice(0, Math.max(0, room)).trim();
  return head ? `${head}\n${note}` : note;
}

/** One campaign experiment note. It does not write a spoken script or start a render. */
export function draftCampaignHook(angle: string, productName: string): string {
  const product = (productName.trim() || "the SKU").slice(0, 60);
  const label = (angle.trim() || "this angle").slice(0, 40);
  return `Opening line only. ${label}. Show ${product}. No price and no result claim.`.slice(0, 160);
}
