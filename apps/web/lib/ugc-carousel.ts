import { presentFact, type EvidenceFact } from "./fact-evidence";

export const ON_IMAGE_WORD_CAP = 8;

export const COVER_ANGLES = [
  { id: "problem-aware", label: "Problem-aware" },
  { id: "listicle", label: "Listicle" },
  { id: "objection-handling", label: "Objection-handling" },
] as const;

export type CoverAngle = (typeof COVER_ANGLES)[number]["id"];
export type CarouselRole = "cover" | "point" | "close";

export const CAROUSEL_MARKETS = [
  { id: "ID", label: "Indonesia", locale: "id-ID", close: "Lihat di toko", place: "an ordinary Indonesian home" },
  { id: "MY", label: "Malaysia", locale: "ms-MY", close: "Tengok di kedai", place: "an ordinary Malaysian home" },
  { id: "SG", label: "Singapore", locale: "en-SG", close: "See it on the shop", place: "an ordinary Singapore flat" },
  { id: "TH", label: "Thailand", locale: "th-TH", close: "ดูในร้าน", place: "an ordinary Thai home" },
  { id: "PH", label: "Philippines", locale: "fil-PH", close: "Tingnan sa shop", place: "a home in the Philippines" },
  { id: "AU", label: "Australia", locale: "en-AU", close: "Check the listing", place: "an Australian home" },
  { id: "US", label: "United States", locale: "en-US", close: "See it on the shop", place: "an ordinary American home" },
] as const;

export type CarouselMarketId = (typeof CAROUSEL_MARKETS)[number]["id"];

export type ListingFact = { id: string; statement: string };

export type UgcCarouselSlide = {
  id: string;
  role: CarouselRole;
  onImage: string;
  factId: string | null;
  source: string;
  stillPrompt: string;
  imageUrl: string;
  warnings: string[];
};

export type UgcCarouselDraft = {
  productId: string;
  productTitle: string;
  skuId: string;
  market: CarouselMarketId;
  locale: string;
  angle: CoverAngle;
  slides: UgcCarouselSlide[];
  approved: boolean;
  note: string;
  updatedAt: string;
};

const SKIP = /\b(i used|i have been|my skin|glowy|glowing|i am a fan|huge fan|this fixed|for two weeks)\b|\d+(?:\.\d+)?\s*%/i;
const URL_RE = /https?:\/\/\S+|www\.\S+/i;
const PRICE_RE = /(?:[$€£]|rm|rp|usd|sgd)\s?\d[\d.,]*/i;

const COVER_SCENE: Record<CoverAngle, string> = {
  "problem-aware": "The product sits in the everyday place it is used, with that real situation around it.",
  listicle: "One physical detail of the product is centered and sharp.",
  "objection-handling": "The package detail is visible as the object itself, held still.",
};

export function isCoverAngle(value: string): value is CoverAngle {
  return COVER_ANGLES.some((row) => row.id === value);
}

export function carouselMarket(id?: string) {
  return CAROUSEL_MARKETS.find((row) => row.id === id) || CAROUSEL_MARKETS[1];
}

export function isCarouselMarket(value: string): value is CarouselMarketId {
  return CAROUSEL_MARKETS.some((row) => row.id === value);
}

export function listingFactsForSku(facts: EvidenceFact[], skuId: string): ListingFact[] {
  return facts.flatMap((row) => {
    if (row.skuId !== skuId) return [];
    const view = presentFact(row);
    if (!view.eligible || view.source !== "listing" || row.provenance?.referenceId || row.kind === "REFERENCE") return [];
    const statement = row.statement.replace(/\s+/g, " ").trim();
    if (!statement) return [];
    return [{ id: row.id || statement, statement }];
  });
}

export function carouselCaptionLines(text: string, width = 28) {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > width && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines.slice(0, 5);
}

export function onImageLine(statement: string) {
  const cleaned = statement.replace(/\s+/g, " ").trim();
  if (!cleaned || SKIP.test(cleaned) || URL_RE.test(cleaned) || PRICE_RE.test(cleaned)) return { line: "", trimmed: false, skipped: true };
  const head = cleaned.split(/\s+[-–—|]\s+/)[0] || cleaned;
  const words = head.split(" ").filter((word) => /[\p{L}\p{N}]/u.test(word));
  if (!words.length) return { line: "", trimmed: false, skipped: true };
  return { line: words.slice(0, ON_IMAGE_WORD_CAP).join(" "), trimmed: words.length > ON_IMAGE_WORD_CAP, skipped: false };
}

function slide(input: {
  id: string;
  role: CarouselRole;
  onImage: string;
  factId: string | null;
  source: string;
  warnings: string[];
}): UgcCarouselSlide {
  return { ...input, stillPrompt: "", imageUrl: "" };
}

export function buildCarouselDraft(input: {
  productId: string;
  productTitle: string;
  skuId: string;
  facts: ListingFact[];
  angle?: CoverAngle;
  market?: string;
  updatedAt?: string;
}): UgcCarouselDraft {
  const market = carouselMarket(input.market);
  const angle = input.angle && isCoverAngle(input.angle) ? input.angle : "problem-aware";
  const title = onImageLine(input.productTitle);
  const points = input.facts
    .map((fact) => ({ fact, line: onImageLine(fact.statement) }))
    .filter((row) => !row.line.skipped && row.line.line)
    .slice(0, 3);
  const note = !points.length
    ? input.facts.length
      ? "The confirmed listing facts are prices, links, or result claims, so they stay off the slides."
      : "No confirmed listing fact can go on a slide yet."
    : points.length < 3
      ? `This draft has ${points.length} confirmed listing fact${points.length === 1 ? "" : "s"}, so it is shorter than five slides.`
      : "";
  const slides: UgcCarouselSlide[] = [];
  if (points.length && title.line) {
    slides.push(
      slide({
        id: "cover",
        role: "cover",
        onImage: title.line,
        factId: null,
        source: "Product title",
        warnings: title.trimmed ? ["Trimmed to 8 words."] : [],
      }),
    );
    points.forEach((row, index) => {
      slides.push(
        slide({
          id: `point-${index + 1}`,
          role: "point",
          onImage: row.line.line,
          factId: row.fact.id,
          source: row.fact.statement,
          warnings: row.line.trimmed ? ["Trimmed to 8 words."] : [],
        }),
      );
    });
    slides.push(
      slide({
        id: "close",
        role: "close",
        onImage: market.close,
        factId: null,
        source: "Shop tag stays off the picture.",
        warnings: [],
      }),
    );
  }
  return {
    productId: input.productId,
    productTitle: input.productTitle,
    skuId: input.skuId,
    market: market.id,
    locale: market.locale,
    angle,
    slides,
    approved: false,
    note,
    updatedAt: input.updatedAt || new Date().toISOString(),
  };
}

const SLIDE_BEAT: Record<string, string> = {
  "point-1": "Three-quarter view of the product on a table. No person and no face.",
  "point-2": "A closer view of one material detail. The product stays whole. No person and no face.",
  "point-3": "The product is in use. A hand may enter from the side. The face stays out of frame.",
  close: "The product stands alone in another part of the room, not a centered pack shot. No person and no face.",
};

export function stillPromptFor(draft: Pick<UgcCarouselDraft, "productTitle" | "angle" | "market">, row: Pick<UgcCarouselSlide, "role" | "id">) {
  const market = carouselMarket(draft.market);
  const place = `The room is ${market.place}, with daylight from one window.`;
  const scene =
    row.role === "cover"
      ? draft.angle === "problem-aware"
        ? `The product is in the everyday problem it is bought for. ${place} The problem is the situation, not writing.`
        : `${COVER_SCENE[draft.angle]} ${place}`
      : `${SLIDE_BEAT[row.id || ""] || "The product is shown from a new angle."} ${place}`;
  const name = draft.productTitle.split(/\s+[-–—|]\s+/)[0]?.replace(/\s+/g, " ").trim() || draft.productTitle;
  return [
    "9:16 vertical still photograph.",
    "The reference image is the product, not a person. Keep that exact product.",
    `The product is ${name}.`,
    scene,
    "Do not replace the product with a face or attach it to a cheek.",
    "Do not draw words. The caption is added later.",
  ].join(" ");
}

export function carouselStillBlocker(draft: UgcCarouselDraft, slideId: string) {
  if (draft.angle !== "problem-aware") return "Still generation is on for Problem-aware.";
  if (!draft.market) return "Pick a market before generating a still.";
  if (!draft.approved) return "Approve the brief before generating a still.";
  const slide = draft.slides.find((row) => row.id === slideId);
  if (!slide?.stillPrompt) return "Approve the brief before generating a still.";
  return "";
}

function assertLine(onImage: string) {
  const line = onImage.replace(/\s+/g, " ").trim();
  const words = line.split(" ").filter(Boolean);
  if (!line) throw new Error("Each slide needs an on-image line.");
  if (words.length > ON_IMAGE_WORD_CAP) throw new Error("On-image line is capped at 8 words.");
  if (URL_RE.test(line) || PRICE_RE.test(line) || SKIP.test(line)) {
    throw new Error("Price, links, and result claims stay off the image.");
  }
  return line;
}

export function editCarouselLine(draft: UgcCarouselDraft, slideId: string, onImage: string): UgcCarouselDraft {
  if (!draft.slides.some((row) => row.id === slideId)) throw new Error("Slide not found.");
  const line = assertLine(onImage);
  return {
    ...draft,
    approved: false,
    updatedAt: new Date().toISOString(),
    slides: draft.slides.map((row) => (row.id === slideId ? { ...row, onImage: line, stillPrompt: "", imageUrl: "", warnings: [] } : { ...row, stillPrompt: "", imageUrl: "" })),
  };
}

export function setCarouselAngle(draft: UgcCarouselDraft, angle: CoverAngle): UgcCarouselDraft {
  return {
    ...draft,
    angle,
    approved: false,
    updatedAt: new Date().toISOString(),
    slides: draft.slides.map((row) => ({ ...row, stillPrompt: "", imageUrl: "" })),
  };
}

export function setCarouselMarket(draft: UgcCarouselDraft, marketId: string, productTitle?: string): UgcCarouselDraft {
  const market = carouselMarket(marketId);
  const title = productTitle ? onImageLine(productTitle) : null;
  return {
    ...draft,
    market: market.id,
    locale: market.locale,
    productTitle: productTitle || draft.productTitle,
    approved: false,
    updatedAt: new Date().toISOString(),
    slides: draft.slides.map((row) => {
      if (row.role === "cover" && title?.line) {
        return { ...row, onImage: title.line, stillPrompt: "", imageUrl: "", warnings: title.trimmed ? ["Trimmed to 8 words."] : [] };
      }
      if (row.role === "close") return { ...row, onImage: market.close, stillPrompt: "", imageUrl: "", warnings: [] };
      return { ...row, stillPrompt: "", imageUrl: "" };
    }),
  };
}

export function approveCarouselBrief(draft: UgcCarouselDraft): UgcCarouselDraft {
  if (!draft.slides.length) throw new Error("There is no brief to approve.");
  const slides = draft.slides.map((row) => ({ ...row, onImage: assertLine(row.onImage) }));
  return {
    ...draft,
    approved: true,
    updatedAt: new Date().toISOString(),
    slides: slides.map((row) => ({ ...row, stillPrompt: stillPromptFor(draft, row), imageUrl: "" })),
  };
}
