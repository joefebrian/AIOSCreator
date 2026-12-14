import fs from "node:fs";
import path from "node:path";
import { getDashscopeImageAccount, getWanAccount, hasApiProvider } from "../api-providers";
import { characterThumbUrl, listCharacters } from "../characters";
import { isMinorLook } from "../character-types";
import { presentFact } from "../fact-evidence";
import { TARGET_MARKETS, productMarketId, type TargetMarket } from "../markets";
import { dataRoot, mediaUrlToPath } from "../paths";
import { catalogPhotos } from "../product-photos";
import { listProducts } from "../products";
import { readSharedCatalog } from "../shared-catalog";
import { listingMatchStatus } from "../shopee-affiliate-link";
import { spendStatus } from "../spend-cap";
import { storedReferenceVideos } from "../ugc-references";
import { carouselSettings, quoteSlot, requireSlot } from "./catalog";
import { carouselSpent, listStarters } from "./carousel/run";
import { listSampleLibrary } from "./samples";
import { whisperKey } from "./asr";
import type { Engine, Listing, ProductOption, Sample, StudioData } from "./studio";

export function localAsset(url: string) {
  if (!url?.startsWith("/api/media/") || url.includes("..") || url.includes("\\")) return "";
  const file = mediaUrlToPath(url);
  const root = path.resolve(dataRoot(), "media") + path.sep;
  return path.resolve(file).startsWith(root) && fs.statSync(file, { throwIfNoEntry: false })?.isFile() ? file : "";
}

type Catalog = ReturnType<typeof readSharedCatalog>;

export function listingFor(db: Catalog, skuId: string, market: TargetMarket): Listing {
  const preferred = db.preferences.find((entry) => entry.market === market && entry.skuId === skuId);
  const choices = db.listings.filter((row) => row.skuId === skuId && row.market === market && row.variantReview !== "REJECTED");
  const listing = preferred ? choices.find((row) => row.id === preferred.listingId) : choices[0];
  if (!listing) return { state: "missing" };
  const shop = { platform: listing.marketplace, listingId: listing.id };
  const country = productMarketId({ sourceUrl: listing.sourceUrl });
  if ((country && country !== market) || listing.availability === "UNAVAILABLE" || listing.marketProvisional || listingMatchStatus(listing) !== "confirmed") {
    return { ...shop, state: "review" };
  }
  // A superseded URL must never come back after a revocation.
  const dest = db.destinations.filter((row) => row.listingId === listing.id).sort((a, b) => b.version - a.version)[0];
  if (!dest?.trackedUrl || !/^https?:\/\//i.test(dest.trackedUrl) || dest.market !== market ||
      dest.reviewState === "EXPIRED" || dest.reviewState === "UNAVAILABLE") return { ...shop, state: "unlinked" };
  const linkCountry = productMarketId({ sourceUrl: dest.trackedUrl });
  if (dest.reviewState !== "REVIEWED" || (linkCountry && linkCountry !== market)) return { ...shop, state: "saved" };
  return { ...shop, state: "ready", url: dest.trackedUrl, destinationId: dest.id };
}

export function productOptions(): ProductOption[] {
  const products = listProducts();
  const db = readSharedCatalog(products);
  return products.map((product) => {
    const sku = db.skus.find((row) => row.legacyProductId === product.id);
    const skuId = sku?.id || "";
    const photos = catalogPhotos(product).filter(localAsset);
    return {
      id: product.id, skuId, name: sku?.shortName || product.title, title: product.title, provider: product.provider,
      image: photos[0] || "", photos, brand: product.brand, providerProductId: product.providerProductId,
      names: Object.fromEntries(db.localNames.filter((item) => item.skuId === skuId).map((item) => [item.locale, item.name])),
      facts: db.facts.filter((item) => item.skuId === skuId && presentFact(item).eligible && item.statement !== product.title)
        .map((item) => item.statement).slice(0, 12),
      listings: Object.fromEntries(TARGET_MARKETS.map(({ id }) => [id, listingFor(db, skuId, id)])) as ProductOption["listings"],
    };
  });
}

export function sampleOptions(): Sample[] {
  const lib = listSampleLibrary();
  const clips = [...lib.groups.flatMap((group) => group.clips), ...lib.loose];
  const stored = storedReferenceVideos().flatMap((ref) => {
    if (!ref.mediaUrl || !localAsset(ref.mediaUrl)) return [];
    return [{
      id: "ref-" + ref.id, label: [ref.platform, ref.creator, ref.id.slice(0, 6)].filter(Boolean).join(" · "),
      videoUrl: ref.mediaUrl, posterUrl: ref.posterUrl || "", seconds: ref.durationSec || 0, skillId: "", templateId: "",
      productId: ref.productId, note: ref.analysis?.pattern?.hook || "",
    }];
  });
  return [...stored, ...clips];
}

export function studioData(): Omit<StudioData, "batches"> {
  const cap = spendStatus();
  const wan = Boolean(getWanAccount()?.apiKey);
  const whisper = Boolean(whisperKey());
  const videoEngines = ["wan-std", "wan-prime"].map((id) => ({
    id, name: requireSlot(id).label + " · 720p", usd: quoteSlot(id, 1), available: wan && whisper,
    reason: [!wan && "Wan / Qwen TTS", !whisper && "OpenAI Whisper"].filter(Boolean).join(" + "),
  })).sort((a, b) => a.usd - b.usd);
  const config = carouselSettings();
  const engines: Engine[] = [{ id: "photos", name: "Foto produk", available: true, usd: 0 }];
  for (const item of config.engines.filter((item) => !item.research && ["muse-image-1.0", "qwen-image-3.0"].includes(item.id)).sort((a,b) => a.usd - b.usd)) {
    const available = item.id.startsWith("muse") ? hasApiProvider("meta") : Boolean(getDashscopeImageAccount());
    engines.push({ id: item.id, name: item.label || item.id, usd: item.usd, available, reason: available ? "" : "Perlu API key" });
  }
  return {
    products: productOptions(),
    samples: sampleOptions(),
    characters: listCharacters().filter((item) => !isMinorLook(item.look)).map((item) => {
      const thumb = characterThumbUrl(item) || "";
      return { id: item.id, name: item.name, thumb: localAsset(thumb) ? thumb : "", markets: item.markets || [] };
    }),
    presets: listStarters().map(({ id, name, dna }) => ({ id, name, aspect: dna.aspect, roles: dna.slides.map((row) => row.role) })),
    engines, videoEngines, budget: cap.enabled ? cap.remainingUsd : null,
    carouselBudget: Math.max(0, config.capUsd - carouselSpent()),
  };
}
