/** One source for commerce, reference drafts, characters and UGC. First locale is the creation default. */
export const TARGET_MARKETS = [
  { id: "ID", label: "Indonesia", locales: ["id-ID"], currency: "IDR" },
  { id: "MY", label: "Malaysia", locales: ["ms-MY", "en-MY"], currency: "MYR" },
  { id: "SG", label: "Singapore", locales: ["en-SG"], currency: "SGD" },
  { id: "TH", label: "Thailand", locales: ["th-TH"], currency: "THB" },
  { id: "PH", label: "Philippines", locales: ["fil-PH", "en-PH"], currency: "PHP" },
  { id: "US", label: "United States", locales: ["en-US"], currency: "USD" },
  { id: "AU", label: "Australia", locales: ["en-AU"], currency: "AUD" },
] as const;

export type TargetMarket = (typeof TARGET_MARKETS)[number]["id"];
export type TargetLocale = (typeof TARGET_MARKETS)[number]["locales"][number];

export function isTargetMarket(id: unknown): id is TargetMarket {
  return TARGET_MARKETS.some((market) => market.id === id);
}

// Previously assigned Japanese characters must still round-trip.
export const MARKETS = [...TARGET_MARKETS, { id: "JP", label: "Japan" }] as const;
export type MarketId = (typeof MARKETS)[number]["id"];

/** Setting line for a person who is already allowed in this market. */
export function marketRegionLine(market?: string) {
  const id = market?.trim().toUpperCase();
  const label = id === "US" ? "the United States" : MARKETS.find((item) => item.id === id)?.label;
  if (!label) return "";
  return `Market is ${label}. The person is an adult from ${label}, in an everyday room there. Keep that country. Do not swap in a person from somewhere else.`;
}

const SHOP_MARKET: Record<string, MarketId> = {
  "co.id": "ID",
  id: "ID",
  "com.my": "MY",
  my: "MY",
  sg: "SG",
  "com.sg": "SG",
  "co.th": "TH",
  th: "TH",
  "co.jp": "JP",
  jp: "JP",
  ph: "PH",
  "com.ph": "PH",
  au: "AU",
  "com.au": "AU",
  com: "US",
  us: "US",
};

export function marketIdFromShop(raw?: string): MarketId | "" {
  const key = (raw || "").trim().toLowerCase().replace(/^www\./, "");
  return Object.hasOwn(SHOP_MARKET, key) ? SHOP_MARKET[key] : "";
}

export function cleanMarkets(value: unknown): MarketId[] {
  const ids = Array.isArray(value) ? value : [];
  const known = new Set<string>(MARKETS.map((market) => market.id));
  const out: MarketId[] = [];
  for (const id of ids) {
    const key = String(id || "").trim().toUpperCase();
    if (!known.has(key) || out.includes(key as MarketId)) continue;
    out.push(key as MarketId);
  }
  return out;
}

/** Shop country for a catalog SKU. Empty when the listing host is unknown. */
export function productMarketId(product: { market?: string; sourceUrl?: string }): MarketId | "" {
  const direct = marketIdFromShop(product.market);
  if (direct) return direct;
  try {
    const host = new URL(product.sourceUrl || "").hostname.replace(/^www\./, "").toLowerCase();
    const amazon = host.match(/^amazon\.([a-z.]+)$/);
    if (amazon) return marketIdFromShop(amazon[1]);
    const shopee = host.match(/(?:^|\.)shopee\.([a-z.]+)$/);
    if (shopee) return marketIdFromShop(shopee[1]);
    if (host === "shop.tiktok.com") {
      const country = new URL(product.sourceUrl || "").pathname.match(/^\/([a-z]{2})\//i)?.[1];
      return marketIdFromShop(country);
    }
  } catch {
    /* manual SKU */
  }
  return "";
}
