"use client";

import { TARGET_MARKETS } from "@/lib/markets";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { studioVideoPrompt } from "@/lib/character-prompts";
import { pollJob } from "@/lib/http";
import { thumbSrc } from "@/lib/media-url";
import { inferCategory } from "@/lib/product-category";
import { cn } from "@/lib/cn";
import { AFFILIATE_DISCLOSURE } from "@/lib/affiliate-skill";
import { affiliateCopyTarget } from "@/lib/affiliate-copy";
import { i2vPromptFromScript, type ScriptPack } from "@/lib/ugc-script";

type Product = {
  id: string;
  title: string;
  brand?: string;
  images: string[];
  imageRoles?: ("identity" | "detail" | "usage" | "packaging" | "other")[];
  category?: string;
  price?: string;
  currency?: string;
  provider?: string;
  market?: string;
  affiliateUrl?: string;
  sourceUrl?: string;
  features?: string[];
  disclosure?: string;
};

type CatalogSlice = {
  skus: { id: string; legacyProductId: string | null }[];
  listings: { id: string; skuId: string; market: string | null; marketplace: string; sourceUrl: string; variantReview?: string }[];
  destinations: { listingId: string; trackedUrl: string | null; nativeProductRef: string | null; reviewState: string; version: number }[];
  preferences: { skuId: string; market: string; listingId: string }[];
};

type OfferRow = {
  key: string;
  market: string;
  label: string;
  shop: string;
  review: string;
  url: string;
  shopUrl: string;
  extra: string;
};

const MARKET_ORDER: string[] = TARGET_MARKETS.map((item) => item.id);
const MARKET_LABEL: Record<string, string> = Object.fromEntries(TARGET_MARKETS.map((item) => [item.id, item.label]));

function skuCover(p: Product) {
  const identityAt = p.imageRoles?.indexOf("identity") ?? -1;
  if (identityAt >= 0 && p.images[identityAt]) return p.images[identityAt];
  return p.images.find(Boolean) || "";
}

function ChipRow<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { id: T; label: string }[]; onChange: (id: T) => void }) {
  return (
    <div className="mt-2">
      <p className="text-[11px] font-semibold text-[#6B7280]">{label}</p>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {options.map((row) => (
          <button
            key={row.id}
            type="button"
            onClick={() => onChange(row.id)}
            className={cn("rounded-full px-2.5 py-1 text-[11px] font-semibold", value === row.id ? "bg-[#111827] text-white" : "border border-[#E5E7EB]")}
          >
            {row.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function shopName(provider?: string) {
  const id = (provider || "").toLowerCase();
  if (id === "tiktok-shop") return "TikTok Shop";
  if (id === "amazon") return "Amazon";
  if (id === "shopee") return "Shopee";
  if (id === "tokopedia") return "Tokopedia";
  if (id === "lazada") return "Lazada";
  if (id === "aliexpress") return "AliExpress";
  if (id === "ebay") return "eBay";
  if (id === "other" || !id) return "";
  return id.slice(0, 1).toUpperCase() + id.slice(1);
}

function money(price?: string, currency?: string) {
  const value = (price || "").trim();
  if (!value) return "";
  const unit = (currency || "").trim();
  if (!unit || /^(Rp|RM|S\$|\$|฿)/i.test(value) || value.toUpperCase().includes(unit.toUpperCase())) return value;
  return `${unit} ${value}`;
}

function httpsUrl(value?: string) {
  const url = (value || "").trim();
  return /^https?:\/\//i.test(url) ? url : "";
}

/** Shop URL stays a separate link. Copy only returns a saved tracked URL. */
function offerRows(product: Product, catalog: CatalogSlice | null): OfferRow[] {
  const rows: OfferRow[] = [];
  const seen = new Set<string>();
  const sku = catalog?.skus.find((row) => row.legacyProductId === product.id);
  if (sku && catalog) {
    const listings = catalog.listings.filter((row) => row.skuId === sku.id);
    const markets = [...new Set(listings.filter((row) => row.market && row.variantReview !== "REJECTED").map((row) => row.market as string))];
    markets.sort((a, b) => (MARKET_ORDER.indexOf(a) < 0 ? 99 : MARKET_ORDER.indexOf(a)) - (MARKET_ORDER.indexOf(b) < 0 ? 99 : MARKET_ORDER.indexOf(b)));
    for (const market of markets) {
      const group = listings.filter((row) => row.market === market && row.variantReview !== "REJECTED");
      const copy = affiliateCopyTarget({
        skuId: sku.id,
        market,
        listings: group,
        destinations: catalog.destinations,
        preferences: catalog.preferences,
      });
      const preferred = catalog.preferences.find((row) => row.skuId === sku.id && row.market === market);
      const listing = (preferred && group.find((row) => row.id === preferred.listingId)) || group[0];
      const url = copy.action === "copy" ? copy.url : "";
      if (url) seen.add(url);
      const shopUrl = httpsUrl(listing?.sourceUrl);
      rows.push({
        key: market,
        market,
        label: MARKET_LABEL[market] || market,
        shop: shopName(listing?.marketplace),
        review: listing?.variantReview === "REVIEWED" ? "Reviewed" : "Provisional",
        url,
        shopUrl: shopUrl && shopUrl !== url ? shopUrl : "",
        extra: group.length > 1 ? `${group.length} listings` : "",
      });
    }
  }
  const saved = httpsUrl(product.affiliateUrl);
  if (saved && !seen.has(saved)) {
    const shopUrl = httpsUrl(product.sourceUrl);
    const extra: OfferRow = {
      key: "product",
      market: (product.market || "").toUpperCase(),
      label: "Saved on this SKU",
      shop: shopName(product.provider),
      review: "",
      url: saved,
      shopUrl: shopUrl && shopUrl !== saved ? shopUrl : "",
      extra: "",
    };
    if (rows.some((row) => row.url)) rows.push(extra);
    else rows.unshift(extra);
  }
  return rows;
}

const ANGLES = [
  { id: "hold", label: "Hold", hint: "SKU in hand / on body, readable" },
  { id: "review", label: "Review", hint: "Honest take, hook in 2s" },
  { id: "unboxing", label: "Unboxing", hint: "Open, show, react" },
  { id: "talking", label: "Talking", hint: "To camera, product visible" },
  { id: "lifestyle", label: "Lifestyle", hint: "Use in scene, then CTA" },
] as const;

const SCENES = [
  { id: "still", label: "As still" },
  { id: "indoor", label: "Indoor" },
  { id: "outdoor", label: "Outdoor" },
  { id: "close", label: "Close" },
  { id: "wide", label: "Wide" },
] as const;

const BACKGROUNDS = [
  { id: "still", label: "As still" },
  { id: "plain", label: "Plain wall" },
  { id: "bedroom", label: "Bedroom" },
  { id: "cafe", label: "Cafe" },
  { id: "street", label: "Street" },
] as const;

const MOODS = [
  { id: "still", label: "As still" },
  { id: "soft", label: "Soft day" },
  { id: "bright", label: "Bright" },
  { id: "night", label: "Night" },
  { id: "warm", label: "Warm" },
] as const;

function settingLine(scene: string, background: string, mood: string) {
  const bits = [
    scene !== "still" ? SCENES.find((row) => row.id === scene)?.label : "",
    background !== "still" ? BACKGROUNDS.find((row) => row.id === background)?.label : "",
    mood !== "still" ? MOODS.find((row) => row.id === mood)?.label : "",
  ].filter(Boolean);
  return bits.join(", ");
}

export function AffiliateCanvas({
  name,
  characterId,
  identity,
  stills,
  engineId,
  durationSec = 8,
  onMotion,
}: {
  name: string;
  characterId: string;
  identity: string | null;
  stills: { url: string; label: string }[];
  engineId?: string;
  durationSec?: number;
  onMotion: (opts: {
    imageUrl: string;
    prompt: string;
    durationSec: number;
    engineId?: string;
    sound?: boolean;
    extraUrls?: string[];
    productId?: string;
  }) => void;
}) {
  const [products, setProducts] = useState<Product[]>([]);
  const [productId, setProductId] = useState("");
  const [catalog, setCatalog] = useState<CatalogSlice | null | undefined>(undefined);
  const [angle, setAngle] = useState<(typeof ANGLES)[number]["id"]>("hold");
  const [scene, setScene] = useState<(typeof SCENES)[number]["id"]>("still");
  const [background, setBackground] = useState<(typeof BACKGROUNDS)[number]["id"]>("still");
  const [mood, setMood] = useState<(typeof MOODS)[number]["id"]>("still");
  const [campaignFormat, setCampaignFormat] = useState("");
  const [script, setScript] = useState<ScriptPack | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const [manualUrl, setManualUrl] = useState("");
  const productRef = useRef(productId);
  productRef.current = productId;
  const plates = useMemo(() => {
    const seen = new Set<string>();
    const out: { url: string; label: string }[] = [];
    for (const s of stills) {
      if (!s.url || seen.has(s.url)) continue;
      seen.add(s.url);
      out.push(s);
    }
    return out.slice(0, 10);
  }, [stills]);
  const [still, setStill] = useState(plates[0]?.url || identity || "");

  useEffect(() => {
    const format = new URLSearchParams(window.location.search).get("format") || "";
    setCampaignFormat(format);
    const shot = ANGLES.find((row) => row.label.toLowerCase() === format.toLowerCase());
    if (shot) setAngle(shot.id);
    else if (/unbox/i.test(format)) setAngle("unboxing");
    else if (/review/i.test(format)) setAngle("review");
  }, []);

  useEffect(() => {
    fetch("/api/commerce/products")
      .then((r) => r.json())
      .then((j) => {
        const list = (j.products || []) as Product[];
        setProducts(list);
        const q = new URLSearchParams(window.location.search).get("product");
        const linked = list.find((p) => /^https?:\/\//i.test(p.affiliateUrl || ""));
        if (q && list.some((p) => p.id === q)) setProductId(q);
        else if (linked) setProductId(linked.id);
        else if (list[0]) setProductId(list[0].id);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let live = true;
    fetch("/api/commerce/catalog")
      .then((r) => r.json())
      .then((j) => {
        if (!live) return;
        setCatalog({
          skus: j.skus || [],
          listings: j.listings || [],
          destinations: j.destinations || [],
          preferences: j.preferences || [],
        });
      })
      .catch(() => {
        if (live) setCatalog(null);
      });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!still) setStill(plates[0]?.url || identity || "");
  }, [plates, identity, still]);

  useEffect(() => {
    setScript(null);
    setCopied("");
    setManualUrl("");
  }, [productId]);

  const product = products.find((p) => p.id === productId);
  const identityIndex = product?.imageRoles?.indexOf("identity") ?? -1;
  const skuImg = identityIndex >= 0 ? product?.images?.[identityIndex] || "" : "";
  const [browse, setBrowse] = useState(false);
  const [skuQuery, setSkuQuery] = useState("");
  const [skuCat, setSkuCat] = useState("All");
  const skuCats = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of products) {
      const cat = inferCategory(row);
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [products]);
  const skuBrowse = useMemo(() => {
    const q = skuQuery.trim().toLowerCase();
    return products.filter((row) => {
      const cat = inferCategory(row);
      if (skuCat !== "All" && cat !== skuCat) return false;
      if (!q) return true;
      return `${cat} ${row.title}`.toLowerCase().includes(q);
    });
  }, [products, skuQuery, skuCat]);
  const pickedStill = plates.find((s) => s.url === still);
  const plateOpen = pickedStill ? ["Headshot", "3/4", "Full body"].includes(pickedStill.label) : false;
  const rows = product && catalog !== undefined ? offerRows(product, catalog) : [];
  const listingLines = (product?.features || []).map((line) => line.trim()).filter(Boolean).slice(0, 3);
  const meta = [product ? inferCategory(product) : "", product?.brand, product ? money(product.price, product.currency) : ""].filter(Boolean).join(" · ");
  const storedDisclosure = (product?.disclosure || "").trim();
  const shopCount = new Set(rows.map((row) => row.shop).filter(Boolean)).size;
  const disclosure = shopCount <= 1 && storedDisclosure ? storedDisclosure : AFFILIATE_DISCLOSURE;
  const angleHint = ANGLES.find((row) => row.id === angle)?.hint || "";
  const plateLabel = (index: number) => {
    const label = plates[index]?.label || "Still";
    if (plates.filter((row) => row.label === label).length < 2) return label;
    const n = plates.slice(0, index + 1).filter((row) => row.label === label).length;
    return `${label} ${n}`;
  };

  const generateClip = useCallback(() => {
    const imageUrl = still || plates[0]?.url || identity || "";
    if (!imageUrl) {
      setError("Pick a still first. The clip opens on that picture.");
      return;
    }
    if (!script?.hook?.trim()) {
      setError("Write the script first. HOOK (0–2s) is required.");
      return;
    }
    const setting = settingLine(scene, background, mood);
    const motion = studioVideoPrompt({ character: name, product: product?.title, durationSec, aspect: "9:16", scene: setting });
    const prompt = i2vPromptFromScript(
      script,
      setting ? `${motion} Keep the same person. Setting: ${setting}.` : motion,
    );
    onMotion({
      imageUrl,
      prompt,
      durationSec,
      engineId,
      sound: true,
      extraUrls: skuImg ? [skuImg] : [],
      productId: product?.id,
    });
  }, [still, plates, identity, script, name, product, durationSec, engineId, skuImg, onMotion, scene, background, mood]);

  useEffect(() => {
    function onBar() {
      generateClip();
    }
    window.addEventListener("creatoros:affiliate-generate", onBar);
    return () => window.removeEventListener("creatoros:affiliate-generate", onBar);
  }, [generateClip]);

  useEffect(() => {
    if (!browse) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setBrowse(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [browse]);

  async function copyLink(key: string, url: string) {
    setManualUrl("");
    try {
      await navigator.clipboard.writeText(url);
      setCopied(key);
      window.setTimeout(() => setCopied((cur) => (cur === key ? "" : cur)), 1200);
    } catch {
      setManualUrl(url);
    }
  }

  async function writeScript() {
    if (!productId) return;
    const forId = productId;
    setBusy("script");
    setError("");
    try {
      const res = await fetch("/api/jobs/script", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId,
          characterId,
          angle,
          input: `Talent: ${name} (locked identity). Angle: ${angle}. ${settingLine(scene, background, mood) ? `Setting: ${settingLine(scene, background, mood)}. ` : ""}9:16 Short/Reels. HOOK spoken+visual required. Do not repeat the hook in later beats. Product in the story from frame 1.`,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "script failed");
      if (productRef.current !== forId) return;
      setScript(json.script || null);
    } catch (err) {
      if (productRef.current === forId) setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (productRef.current === forId) setBusy("");
    }
  }

  async function museOnModel() {
    if (!still || !skuImg) {
      setError(productId && !skuImg ? "This SKU has no pack shot. A model photo is not used as the product." : "Pick a plate and a SKU first.");
      return;
    }
    setBusy("muse");
    setError("");
    try {
      const res = await fetch(`/api/characters/${characterId}?op=edit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          baseUrl: still,
          extraUrl: skuImg,
          extraUrls: [skuImg],
          mode: "product",
          aspect: "9:16",
          prompt: `Photoreal 9:16 on-model UGC. Same woman. She holds or wears the exact SKU so it is fully readable. ${product?.title || ""}. One person. No watermark.`,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "try-on failed");
      const jobId = json.jobId || json.id;
      if (!jobId) throw new Error("no job");
      const job = await pollJob(jobId);
      if (job.status === "failed") throw new Error(job.error || "try-on failed");
      if (job.mediaUrl) setStill(job.mediaUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy("");
    }
  }

  const preview = still || plates[0]?.url || identity || "";
  const openLine = !preview
    ? "Pick a still. The clip has to open on a picture."
    : plateOpen
      ? "The first seconds are this plate. Wan starts on this picture, then moves."
      : "The first seconds are this still.";

  return (
    <div className="p-4">
      <p className="text-[11px] font-semibold tracking-[0.16em] text-[#9CA3AF]">AFFILIATE · @{name}</p>
      <h2 className="mt-1 text-lg font-black">Affiliate video</h2>
      <p className="mt-1 max-w-xl text-[12px] leading-snug text-[#6B7280]">One still, one SKU, one hook. Generate clip uses that still.</p>
      {error ? <p className="mt-2 text-[12px] font-semibold text-[#E11D48]">{error}</p> : null}

      <div className="mt-4 grid gap-5 lg:grid-cols-[200px_minmax(0,1fr)]">
        <div className="order-2 lg:order-1">
          <div className="mx-auto w-[140px] overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#F3F4F8] lg:mx-0 lg:w-full">
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbSrc(preview, 480)} alt="" className="aspect-[9/16] w-full object-cover" />
            ) : (
              <div className="grid aspect-[9/16] place-items-center px-3 text-center text-[11px] text-[#9CA3AF]">No still yet</div>
            )}
          </div>
          <p className="mt-1.5 text-[12px] font-semibold text-[#111827]">{pickedStill?.label || "Still"} · {durationSec}s</p>
          <p className="text-[11px] leading-snug text-[#6B7280]">{openLine}</p>
          {plates.length ? (
            <div className="mt-3">
              <p className="text-[12px] font-semibold">First frame</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {plates.map((s, index) => (
                  <button
                    key={s.url}
                    type="button"
                    title={s.label}
                    onClick={() => setStill(s.url)}
                    className={cn(
                      "w-14 overflow-hidden rounded-lg border",
                      still === s.url ? "border-[#E11D48]" : "border-[#E5E7EB]",
                    )}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={thumbSrc(s.url, 120)} alt="" className="aspect-[3/4] w-full object-cover" />
                    <p className="truncate px-0.5 py-0.5 text-center text-[9px] font-semibold text-[#6B7280]">{plateLabel(index)}</p>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {skuImg ? (
            <button
              type="button"
              disabled={!still || Boolean(busy)}
              onClick={() => void museOnModel()}
              className="mt-2 rounded-full border border-[#E5E7EB] px-3 py-1 text-[11px] font-semibold disabled:opacity-40"
            >
              {busy === "muse" ? "Muse try-on…" : "Put the SKU on this still"}
            </button>
          ) : product ? (
            <p className="mt-2 text-[11px] text-[#9CA3AF]">No pack shot, so the still stays as it is.</p>
          ) : null}
        </div>

        <div className="order-1 min-w-0 space-y-4 lg:order-2">
          <section data-product-id={product?.id || ""}>
            <p className="text-[12px] font-semibold">SKU</p>
            <button
              type="button"
              onClick={() => setBrowse(true)}
              className="mt-1.5 flex w-full items-center gap-3 rounded-xl border border-[#E5E7EB] bg-white p-2 text-left"
            >
              {product && skuCover(product) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbSrc(skuCover(product), 160)} alt="" className="h-16 w-16 shrink-0 rounded-lg border border-[#E5E7EB] object-contain bg-[#F3F4F8]" />
              ) : (
                <span className="grid h-16 w-16 shrink-0 place-items-center rounded-lg border border-[#E5E7EB] bg-[#F3F4F8] text-[10px] text-[#9CA3AF]">No photo</span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[11px] text-[#6B7280]">{meta || "Catalog"}</span>
                <span className="mt-0.5 block truncate text-[13px] font-semibold text-[#111827]">{product?.title || "Browse the catalog"}</span>
              </span>
              <span className="shrink-0 rounded-full bg-[#111827] px-3 py-1 text-[11px] font-semibold text-white">Browse</span>
            </button>

          </section>

          <section>
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-[12px] font-semibold">Where the click goes</p>
              {product ? (
                <Link href={`/commerce/products?product=${product.id}`} className="shrink-0 text-[11px] font-semibold text-[#652DFF]">
                  Products
                </Link>
              ) : null}
            </div>
            {catalog === undefined ? (
              <p className="mt-1.5 text-[11px] text-[#9CA3AF]">Checking tracked links…</p>
            ) : rows.length ? (
              <div data-affiliate-offer className="mt-1.5 overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
                {rows.map((row) => (
                  <div key={row.key} data-market={row.market || "sku"} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[#E5E7EB] px-3 py-2 last:border-b-0">
                    <div className="min-w-0 flex-1">
                      <p className="text-[12px] font-semibold text-[#111827]">
                        {row.label}
                        {row.shop ? <span className="font-normal text-[#6B7280]"> · {row.shop}</span> : null}
                      </p>
                      <p className="truncate text-[11px] text-[#6B7280]">
                        {row.url ? hostOf(row.url) : "No tracked link yet"}
                        {row.review ? ` · ${row.review}` : ""}
                        {row.extra ? ` · ${row.extra}` : ""}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-3">
                      {row.url ? (
                        <button
                          type="button"
                          aria-label={`Copy ${row.market || "SKU"} link`}
                          onClick={() => void copyLink(row.key, row.url)}
                          className="text-[12px] font-semibold text-[#652DFF]"
                        >
                          {copied === row.key ? "Copied" : "Copy"}
                        </button>
                      ) : null}
                      {row.url ? (
                        <a href={row.url} target="_blank" rel="noreferrer" className="text-[12px] font-semibold text-[#652DFF]">
                          Open
                        </a>
                      ) : null}
                      {row.shopUrl ? (
                        <a href={row.shopUrl} target="_blank" rel="noreferrer" title="Shop listing, not the tracked link" className="text-[12px] font-semibold text-[#6B7280]">
                          Shop
                        </a>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-1.5 rounded-xl border border-[#E5E7EB] bg-white px-3 py-2.5">
                <p className="text-[12px] text-[#4B5563]">No tracked link on this SKU yet.</p>
                {httpsUrl(product?.sourceUrl) ? (
                  <a href={product?.sourceUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block text-[12px] font-semibold text-[#652DFF]">
                    Open the shop listing
                  </a>
                ) : null}
              </div>
            )}
            {manualUrl ? (
              <input
                readOnly
                value={manualUrl}
                aria-label="Copy this link manually"
                onFocus={(event) => event.currentTarget.select()}
                className="mt-1.5 h-8 w-full rounded-lg border border-[#E5E7EB] px-2 text-[11px] text-[#111827]"
              />
            ) : null}
            <p className="mt-1.5 text-[11px] leading-snug text-[#6B7280]">{disclosure}</p>
          </section>

          {listingLines.length ? (
            <ul className="space-y-1">
              {listingLines.map((line) => (
                <li key={line} className="line-clamp-2 text-[12px] leading-snug text-[#6B7280]">{line}</li>
              ))}
            </ul>
          ) : null}

          <section>
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-[12px] font-semibold">Prompt</p>
              <button
                type="button"
                disabled={!productId || Boolean(busy)}
                onClick={() => void writeScript()}
                className="rounded-full border border-[#E5E7EB] px-3 py-1 text-[11px] font-semibold disabled:opacity-40"
              >
                {busy === "script" ? "Writing…" : script ? "Rewrite" : "Write"}
              </button>
            </div>
            <p className="mt-1 text-[12px] leading-snug text-[#6B7280]">Pick an angle, then Write. That text is the prompt. Generate clip starts on the still and speaks it.</p>
            {campaignFormat ? <p className="mt-1 text-[11px] text-[#6B7280]">Campaign format: {campaignFormat}.</p> : null}
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {ANGLES.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  title={a.hint}
                  onClick={() => setAngle(a.id)}
                  className={cn(
                    "rounded-full px-2.5 py-1 text-[11px] font-semibold",
                    angle === a.id ? "bg-[#E11D48] text-white" : "border border-[#E5E7EB]",
                  )}
                >
                  {a.label}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] text-[#6B7280]">{angleHint}</p>
            <ChipRow label="Scene" value={scene} options={SCENES} onChange={setScene} />
            <ChipRow label="Background" value={background} options={BACKGROUNDS} onChange={setBackground} />
            <ChipRow label="Mood" value={mood} options={MOODS} onChange={setMood} />
            {settingLine(scene, background, mood) ? <p className="mt-1.5 text-[11px] text-[#6B7280]">Setting: {settingLine(scene, background, mood)}.</p> : null}
            {script?.hook ? (
              <div className="mt-2 space-y-1.5 rounded-xl border border-[#E5E7EB] bg-white p-2.5 text-[12px]">
                <p className="font-semibold">{script.title}</p>
                <p className="text-[11px] font-semibold text-[#111827]">0–2s · {script.hook}</p>
                {script.firstFrame || script.hookVisual ? (
                  <p className="text-[11px] text-[#6B7280]">On screen · {script.firstFrame || script.hookVisual}</p>
                ) : null}
                {(script.beats || []).map((b, i) => (
                  <p key={`${b.t}-${i}`} className="text-[11px] text-[#4B5563]">
                    <span className="font-semibold text-[#111827]">{b.t}</span> · {b.spoken}
                  </p>
                ))}
                {script.cta ? <p className="text-[11px] text-[#6B7280]">CTA · {script.cta}</p> : null}
              </div>
            ) : null}
          </section>
        </div>
      </div>
      {browse && typeof document !== "undefined"
        ? createPortal(
            <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 sm:items-center" onClick={() => setBrowse(false)}>
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Browse SKUs"
                className="flex max-h-[min(86vh,44rem)] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between gap-3 border-b border-[#E5E7EB] px-4 py-3">
                  <p className="text-sm font-semibold text-[#111827]">Pick a SKU</p>
                  <button type="button" onClick={() => setBrowse(false)} className="text-[12px] font-semibold text-[#652DFF]">
                    Close
                  </button>
                </div>
                <div className="border-b border-[#E5E7EB] px-4 py-3">
                  <input
                    value={skuQuery}
                    onChange={(e) => setSkuQuery(e.target.value)}
                    placeholder="Search the catalog"
                    aria-label="Search SKU"
                    className="h-9 w-full rounded-full bg-[#F3F4F8] px-3 text-[13px] outline-none"
                    autoFocus
                  />
                  <div className="mt-2 flex flex-wrap gap-1" role="group" aria-label="Category">
                    <button
                      type="button"
                      onClick={() => setSkuCat("All")}
                      className={cn("shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold", skuCat === "All" ? "bg-[#111827] text-white" : "bg-[#F3F4F8] text-[#6B7280]")}
                    >
                      All
                    </button>
                    {skuCats.map(([name, n]) => (
                      <button
                        key={name}
                        type="button"
                        onClick={() => setSkuCat(name)}
                        className={cn("shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold", skuCat === name ? "bg-[#111827] text-white" : "bg-[#F3F4F8] text-[#6B7280]")}
                      >
                        {name}
                        <span className="ml-1 text-[10px] opacity-60">{n}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto p-4">
                  {skuBrowse.length ? (
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                      {skuBrowse.map((row) => {
                        const on = row.id === productId;
                        const photo = skuCover(row);
                        return (
                          <button
                            key={row.id}
                            type="button"
                            onClick={() => {
                              setProductId(row.id);
                              setBrowse(false);
                            }}
                            className={cn("overflow-hidden rounded-xl border text-left", on ? "border-[#111827] ring-1 ring-[#111827]" : "border-[#E5E7EB]")}
                          >
                            {photo ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={thumbSrc(photo, 320)} alt="" className="aspect-square w-full bg-[#F3F4F8] object-contain" />
                            ) : (
                              <span className="grid aspect-square place-items-center bg-[#F3F4F8] text-[11px] text-[#9CA3AF]">No photo</span>
                            )}
                            <span className="block px-2 py-1.5">
                              <span className="block text-[10px] font-semibold text-[#6B7280]">{inferCategory(row)}</span>
                              <span className="mt-0.5 line-clamp-2 text-[12px] font-semibold leading-snug text-[#111827]">{row.title}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-[13px] text-[#6B7280]">
                      {products.length ? "No SKU matches." : "No SKUs yet. Import on "}
                      {products.length ? null : (
                        <Link href="/commerce/products" className="font-semibold text-[#652DFF]">
                          Products
                        </Link>
                      )}
                      {products.length ? null : "."}
                    </p>
                  )}
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
