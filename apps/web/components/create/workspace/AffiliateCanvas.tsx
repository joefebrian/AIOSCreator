"use client";

import { TARGET_MARKETS } from "@/lib/markets";

import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { studioVideoPrompt } from "@/lib/character-prompts";
import { readJson, type JobRow } from "@/lib/http";
import { thumbSrc } from "@/lib/media-url";
import { inferCategory } from "@/lib/product-category";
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
    <div className="cw-video-group" role="group" aria-label={label}>
      <p className="cw-video-label">{label}</p>
      <div className="cw-video-actions">
        {options.map((row) => (
          <button
            key={row.id}
            type="button"
            onClick={() => onChange(row.id)}
            aria-pressed={value === row.id}
            className="cw-video-chip"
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

type Frame = { url: string; origin: "character" | "history" | "muse" };
type Operation = { kind: "script" | "muse"; revision: number; frameRevision: number; source: string };

function newDraft(characterId: string, productId: string, revision: number, neutral = "") {
  return {
    characterId, productId, revision, neutral,
    frame: null as Frame | null,
    frameRevision: 0,
    script: null as ScriptPack | null,
    operation: null as Operation | null,
    copyToken: null as symbol | null,
    copying: "",
    copied: "", manualUrl: "", error: "",
  };
}

type Draft = ReturnType<typeof newDraft>;

function changeContext(prev: Draft, characterId: string, productId: string) {
  if (characterId === prev.characterId && productId === prev.productId) return prev;
  return newDraft(characterId, productId, prev.revision + 1, characterId === prev.characterId ? prev.neutral : "");
}

// pollJob has no cancellation hook during its delay. Stop locally before the
// next read if the user left this operation. The server job keeps running.
async function pollMuse(id: string, owns: () => boolean) {
  while (owns()) {
    const res = await fetch(`/api/jobs/${id}`);
    if (!owns()) return;
    const job = await readJson<JobRow>(res);
    if (!owns()) return;
    if (!res.ok) throw new Error(job.error || `job HTTP ${res.status}`);
    if (job.status === "failed") throw new Error(job.error || "try-on failed");
    if (job.status === "completed") return job.mediaUrl;
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}

export function AffiliateCanvas({
  name,
  characterId,
  identity,
  stills,
  engineId,
  durationSec = 8,
  onMotion,
  actionSlot,
  onProductChange,
}: {
  actionSlot?: HTMLElement | null;
  onProductChange?: (id: string) => void;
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
  const [draft, setDraft] = useState(() => newDraft(characterId, "", 0));
  const [catalog, setCatalog] = useState<CatalogSlice | null | undefined>(undefined);
  const [angle, setAngle] = useState<(typeof ANGLES)[number]["id"]>("hold");
  const [scene, setScene] = useState<(typeof SCENES)[number]["id"]>("still");
  const [background, setBackground] = useState<(typeof BACKGROUNDS)[number]["id"]>("still");
  const [mood, setMood] = useState<(typeof MOODS)[number]["id"]>("still");
  const [campaignFormat, setCampaignFormat] = useState("");
  // Publish every transition synchronously to event/async handlers as well
  // as to React. A second click can arrive before the next DOM commit.
  const active = useRef(draft);
  const live = useRef(false);
  const motionClick = useRef(false);
  const copyTimer = useRef<number | undefined>(undefined);
  const publish = useCallback((change: Partial<Draft>) => {
    if (!live.current) return;
    const next = { ...active.current, ...change };
    active.current = next;
    setDraft(next);
  }, []);

  const selectProduct = useCallback((person: string, sku: string) => {
    const next = changeContext(active.current, person, sku);
    if (next === active.current) return;
    window.clearTimeout(copyTimer.current);
    publish(next);
  }, [publish]);

  useLayoutEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      window.clearTimeout(copyTimer.current);
    };
  }, []);

  useLayoutEffect(() => {
    selectProduct(characterId, active.current.productId);
  }, [characterId, selectProduct]);

  const { productId, copied, manualUrl, error, script, operation, frame } = draft;
  const busy = operation?.kind;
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
  // The first three labels come from identity slots. On-model history
  // carries no SKU metadata, so it always requires an explicit selection.
  const neutralPlates = plates.filter((s) => ["Headshot", "3/4", "Full body"].includes(s.label));
  const validNeutral = (url: string) => Boolean(url && (url === identity || neutralPlates.some((p) => p.url === url)));
  const neutral = validNeutral(draft.neutral) ? draft.neutral : neutralPlates[0]?.url || identity || "";
  const still = frame?.origin === "muse" || (frame?.origin === "history" && plates.some((s) => s.url === frame.url))
    ? frame.url
    : neutral;

  // A refreshed character slot can also change the source without a click.
  useLayoutEffect(() => {
    const current = active.current;
    if (current.operation?.kind === "muse" && current.operation.source !== still) {
      publish({ operation: null, frameRevision: current.frameRevision + 1 });
    }
  }, [still, publish]);

  function chooseFrame(url: string) {
    if (active.current.revision !== draft.revision) return;
    const fromIdentity = validNeutral(url);
    publish({
      frame: { url, origin: fromIdentity ? "character" : "history" },
      neutral: fromIdentity ? url : neutral,
      frameRevision: active.current.frameRevision + 1,
      operation: active.current.operation?.kind === "muse" ? null : active.current.operation,
      error: "",
    });
  }

  useEffect(() => {
    const format = new URLSearchParams(window.location.search).get("format") || "";
    setCampaignFormat(format);
    const shot = ANGLES.find((row) => row.label.toLowerCase() === format.toLowerCase());
    if (shot) setAngle(shot.id);
    else if (/unbox/i.test(format)) setAngle("unboxing");
    else if (/review/i.test(format)) setAngle("review");
  }, []);

  useEffect(() => {
    let pending = true;
    async function loadProducts() {
      const response = await fetch("/api/commerce/products");
      if (!pending) return;
      const json = await response.json();
      const list = (json.products || []) as Product[];
      if (!pending) return;
      setProducts(list);
      const current = active.current;
      if (current.productId) return;
      const q = new URLSearchParams(window.location.search).get("product");
      const linked = list.find((p) => /^https?:\/\//i.test(p.affiliateUrl || ""));
      const initial = list.find((p) => p.id === q) || linked || list[0];
      if (initial) selectProduct(current.characterId, initial.id);
    }
    void loadProducts().catch(() => undefined);
    return () => { pending = false; };
  }, [selectProduct]);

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

  const product = products.find((p) => p.id === productId);
  const identityIndex = product?.imageRoles?.indexOf("identity") ?? -1;
  const skuImg = identityIndex >= 0 ? product?.images?.[identityIndex] || "" : "";
  const [browse, setBrowse] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const writer = useRef<HTMLButtonElement>(null);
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

  const generateClip = useEffectEvent(() => {
    if (!live.current) return;
    const current = active.current;
    if (current.revision !== draft.revision || current.frame !== frame || current.script !== script ||
        draft.characterId !== characterId || !product || product.id !== productId) {
      publish({ error: "Check the active product and first frame before generating." });
      return;
    }
    const imageUrl = still;
    if (!imageUrl) {
      publish({ error: "Pick a still first. The clip opens on that picture." });
      return;
    }
    if (!script?.hook?.trim()) {
      if (current.operation?.kind === "script") return;
      publish({ error: "Write the script first. HOOK (0–2s) is required." });
      return;
    }
    const setting = settingLine(scene, background, mood);
    const motion = studioVideoPrompt({ character: name, product: product?.title, durationSec, aspect: "9:16", scene: setting });
    const prompt = i2vPromptFromScript(
      script,
      setting ? `${motion} Keep the same person. Setting: ${setting}.` : motion,
    );
    if (motionClick.current) return;
    motionClick.current = true;
    queueMicrotask(() => { motionClick.current = false; });
    onMotion({
      imageUrl,
      prompt,
      durationSec,
      engineId,
      sound: true,
      extraUrls: skuImg ? [skuImg] : [],
      productId: product?.id,
    });
  });

  useLayoutEffect(() => {
    const onBar = () => generateClip();
    window.addEventListener("creatoros:affiliate-generate", onBar);
    return () => window.removeEventListener("creatoros:affiliate-generate", onBar);
  }, []);

  useLayoutEffect(() => {
    const picker = dialog.current;
    if (!browse || !picker) return;
    const trigger = opener.current;
    picker.showModal();
    picker.querySelector("input")?.focus();
    return () => {
      picker.close();
      trigger?.focus({ preventScroll: true });
    };
  }, [browse]);

  async function copyLink(key: string, url: string) {
    if (active.current.revision !== draft.revision) return;
    if (active.current.copying === key) return;
    const copyToken = Symbol();
    const owns = () => live.current && active.current.copyToken === copyToken;
    window.clearTimeout(copyTimer.current);
    publish({ copyToken, copying: key, copied: "", manualUrl: "" });
    try {
      await navigator.clipboard.writeText(url);
      if (!owns()) return;
      publish({ copying: "", copied: key });
      copyTimer.current = window.setTimeout(() => {
        if (owns()) publish({ copied: "", copyToken: null });
      }, 1200);
    } catch {
      if (owns()) publish({ manualUrl: url, copying: "", copyToken: null });
    }
  }

  function begin(kind: Operation["kind"]) {
    const current = active.current;
    if (!live.current || current !== draft || current.operation || !product || current.characterId !== characterId) return;
    // Object identity distinguishes repeated attempts even on A → B → A.
    const token = { kind, revision: current.revision, frameRevision: current.frameRevision, source: still };
    publish({ operation: token, error: "" });
    return () => {
      const now = active.current;
      return live.current && now.operation === token && now.revision === token.revision &&
        (kind !== "muse" || now.frameRevision === token.frameRevision);
    };
  }

  async function writeScript() {
    const owns = begin("script");
    if (!owns) return;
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
      if (!owns()) return;
      const json = await res.json();
      if (!owns()) return;
      if (!res.ok) throw new Error(json.error || "script failed");
      publish({ script: json.script || null });
    } catch (err) {
      if (owns()) publish({ error: err instanceof Error ? err.message : String(err) });
    } finally {
      if (owns()) publish({ operation: null });
    }
  }

  async function museOnModel() {
    if (!still || !skuImg) {
      publish({ error: productId && !skuImg ? "This SKU has no pack shot. A model photo is not used as the product." : "Pick a plate and a SKU first." });
      return;
    }
    const owns = begin("muse");
    if (!owns) return;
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
      if (!owns()) return;
      const json = await res.json();
      if (!owns()) return;
      if (!res.ok) throw new Error(json.error || "try-on failed");
      const jobId = json.jobId || json.id;
      if (!jobId) throw new Error("no job");
      const url = await pollMuse(jobId, owns);
      if (owns() && url) publish({ frame: { url, origin: "muse" }, neutral });
    } catch (err) {
      if (owns()) publish({ error: err instanceof Error ? err.message : String(err) });
    } finally {
      if (owns()) publish({ operation: null });
    }
  }

  const needsScript = !script?.hook?.trim();
  const guidance = error || needsScript ? (
    <div className="cw-affiliate-guidance">
      <span role={error ? "alert" : "status"}>
        {error || (!product ? "Choose a product first." : busy === "script" ? "Writing your script…" : "Write a script with a hook before generating a clip.")}
      </span>
      {needsScript && product && !busy ? (
        <button type="button" onClick={() => {
          writer.current?.scrollIntoView({ block: "center" });
          writer.current?.focus({ preventScroll: true });
        }}>Go to script</button>
      ) : null}
    </div>
  ) : null;
  const preview = still;
  const openLine = !preview
    ? "Pick a still. The clip has to open on a picture."
    : plateOpen
      ? "The video starts on this character photo."
      : "The video starts on this still.";

  return (
    <div className="cw-video">
      <div className="cw-video-head">
        <h2 className="cw-video-title">Affiliate video</h2>
        <span className="cw-video-note">@{name} · {durationSec}s</span>
      </div>
      {actionSlot ? createPortal(guidance, actionSlot) : guidance}
      <div className="cw-video-columns">
        <section className="cw-video-card" data-product-id={product?.id || ""}>
          <h3 className="cw-video-label">Product</h3>
          <button
            type="button"
            ref={opener}
            onClick={() => setBrowse(true)}
            aria-haspopup="dialog"
            className="cw-video-product"
          >
            <span className="cw-video-preview">
              {product && skuCover(product) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbSrc(skuCover(product), 480)} alt="" />
              ) : (
                <span className="cw-video-note">No photo</span>
              )}
            </span>
            <span className="cw-video-group">
              <span className="cw-video-label">{product?.title || "Browse the catalog"}</span>
              <span className="cw-video-note">{meta || "Catalog"}</span>
              {product && (shopName(product.provider) || product.market) ? (
                <span className="cw-video-note">{[shopName(product.provider), product.market?.toUpperCase()].filter(Boolean).join(" · ")}</span>
              ) : null}
              <span className="cw-video-actions">
                <span className="cw-video-btn">Browse products</span>
                {product ? <span className="cw-video-note">{skuImg ? "Pack shot" : "No pack shot"}</span> : null}
              </span>
            </span>
          </button>
          {listingLines.length ? (
            <details className="cw-video-details">
              <summary>Product details</summary>
              <ul className="cw-video-note">
                {listingLines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </details>
          ) : null}
        </section>
        <section className="cw-video-card">
          <div className="cw-video-head">
            <h3 className="cw-video-label">First frame</h3>
            <span className="cw-video-note">{pickedStill?.label || "Still"}</span>
          </div>
          <div className="cw-video-preview">
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbSrc(preview, 480)} alt={`First frame for ${name}`} />
            ) : (
              <span className="cw-video-note">No still yet</span>
            )}
          </div>
          <p className="cw-video-note">{openLine}</p>
          {plates.length ? (
            <div className="cw-video-thumbs" role="group" aria-label="Choose a first frame">
              {plates.map((s, index) => (
                <button
                  key={s.url}
                  type="button"
                  title={s.label}
                  onClick={() => chooseFrame(s.url)}
                  aria-pressed={still === s.url}
                  className="cw-video-thumb"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={thumbSrc(s.url, 120)} alt="" />
                  <span>{plateLabel(index)}</span>
                </button>
              ))}
            </div>
          ) : null}
          {skuImg ? (
            <button
              type="button"
              disabled={!still || Boolean(busy)}
              onClick={() => void museOnModel()}
              className="cw-video-btn"
            >
              {busy === "muse" ? "Muse try-on…" : "Put the SKU on this still"}
            </button>
          ) : product ? (
            <p className="cw-video-note">No pack shot, so the still stays as it is.</p>
          ) : null}
        </section>
      </div>
      <section className="cw-video-card">
        <h3 className="cw-video-label">Script</h3>
        {campaignFormat ? <p className="cw-video-note">Campaign format: {campaignFormat}.</p> : null}
        <div className="cw-video-actions" role="group" aria-label="Video angle">
          {ANGLES.map((a) => (
            <button
              key={a.id}
              type="button"
              title={a.hint}
              onClick={() => setAngle(a.id)}
              aria-pressed={angle === a.id}
              className="cw-video-chip"
            >
              {a.label}
            </button>
          ))}
        </div>
        <p className="cw-video-note">{angleHint}</p>
        <details className="cw-video-details">
          <summary>Scene, background and mood</summary>
          <ChipRow label="Scene" value={scene} options={SCENES} onChange={setScene} />
          <ChipRow label="Background" value={background} options={BACKGROUNDS} onChange={setBackground} />
          <ChipRow label="Mood" value={mood} options={MOODS} onChange={setMood} />
        </details>
        {settingLine(scene, background, mood) ? <p className="cw-video-note">Setting: {settingLine(scene, background, mood)}.</p> : null}
        <div className="cw-video-actions">
          <button
            type="button"
            ref={writer}
            disabled={!productId || Boolean(busy)}
            onClick={() => void writeScript()}
            className="cw-video-btn cw-video-primary"
          >
            {busy === "script" ? "Writing…" : script ? "Rewrite script" : "Write script"}
          </button>
          <p className="cw-video-note">The clip uses this script for its spoken lines.</p>
        </div>
        {script?.hook ? (
          <div className="cw-video-script" aria-live="polite">
            <p className="cw-video-label">{script.title}</p>
            <p><strong>0–2s</strong> · {script.hook}</p>
            {script.firstFrame || script.hookVisual ? (
              <p className="cw-video-note">On screen · {script.firstFrame || script.hookVisual}</p>
            ) : null}
            {(script.beats || []).map((b, i) => (
              <p key={`${b.t}-${i}`}>
                <strong>{b.t}</strong> · {b.spoken}
              </p>
            ))}
            {script.cta ? <p><strong>CTA</strong> · {script.cta}</p> : null}
          </div>
        ) : null}
      </section>
      <section className="cw-video-card">
        <div className="cw-video-head">
          <h3 className="cw-video-label">Affiliate links</h3>
          {product ? (
            <Link href={`/commerce/products?product=${product.id}`} className="cw-video-link">
              Products
            </Link>
          ) : null}
        </div>
        {catalog === undefined ? (
          <p className="cw-video-note">Checking tracked links…</p>
        ) : rows.length ? (
          <div data-affiliate-offer className="cw-video-offers">
            {rows.map((row) => (
              <div key={row.key} data-market={row.market || "sku"} className="cw-video-offer">
                <div className="cw-video-offer-info">
                  <p className="text-[12px] font-semibold text-[#111827]">
                    {row.label}
                    {row.shop ? <span className="font-normal text-[#6B7280]"> · {row.shop}</span> : null}
                  </p>
                  <p className="cw-video-note">
                    {row.url ? hostOf(row.url) : "No tracked link yet"}
                    {row.review ? ` · ${row.review}` : ""}
                    {row.extra ? ` · ${row.extra}` : ""}
                  </p>
                </div>
                <div className="cw-video-actions">
                  {row.url ? (
                    <button
                      type="button"
                      aria-label={`Copy ${row.market || "SKU"} link`}
                      onClick={() => void copyLink(row.key, row.url)}
                      className="cw-video-link"
                    >
                      {copied === row.key ? "Copied" : "Copy"}
                    </button>
                  ) : null}
                  {row.url ? (
                    <a href={row.url} target="_blank" rel="noreferrer" className="cw-video-link">
                      Open tracked link
                    </a>
                  ) : null}
                  {row.shopUrl ? (
                    <a href={row.shopUrl} target="_blank" rel="noreferrer" title="Shop listing, not the tracked link" className="cw-video-link cw-video-shop">
                      Shop listing
                    </a>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="cw-video-note">
            <p className="text-[12px] text-[#4B5563]">No tracked link on this SKU yet.</p>
            {httpsUrl(product?.sourceUrl) ? (
              <a href={product?.sourceUrl} target="_blank" rel="noreferrer" className="cw-video-link">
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
            className="cw-video-field"
          />
        ) : null}
        <p className="cw-video-note">{disclosure}</p>
      </section>
      {browse && typeof document !== "undefined"
        ? createPortal(
            <dialog
              ref={dialog}
              className="cw-browse-dialog"
              aria-label="Browse SKUs"
              onCancel={() => setBrowse(false)}
              onClick={() => setBrowse(false)}
              onKeyDown={(event) => {
                if (event.key !== "Tab") return;
                const nodes = event.currentTarget.querySelectorAll<HTMLElement>("button:enabled, input:enabled, a[href]");
                const first = nodes[0];
                const last = nodes[nodes.length - 1];
                if (document.activeElement === (event.shiftKey ? first : last)) {
                  event.preventDefault();
                  (event.shiftKey ? last : first)?.focus();
                }
              }}
            >
              <div
                className="cw-video-catalog flex max-h-[min(86vh,44rem)] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between gap-3 border-b border-[#E5E7EB] px-4 py-3">
                  <p className="text-sm font-semibold text-[#111827]">Pick a SKU</p>
                  <button type="button" onClick={() => setBrowse(false)} className="cw-video-link">
                    Close
                  </button>
                </div>
                <div className="border-b border-[#E5E7EB] px-4 py-3">
                  <input
                    value={skuQuery}
                    onChange={(e) => setSkuQuery(e.target.value)}
                    placeholder="Search the catalog"
                    aria-label="Search SKU"
                    className="cw-video-field"
                  />
                  <div className="cw-video-categories" role="group" aria-label="Category">
                    <button
                      type="button"
                      onClick={() => setSkuCat("All")}
                      aria-pressed={skuCat === "All"}
                      className="cw-video-chip"
                    >
                      All
                    </button>
                    {skuCats.map(([name, n]) => (
                      <button
                        key={name}
                        type="button"
                        onClick={() => setSkuCat(name)}
                        aria-pressed={skuCat === name}
                        className="cw-video-chip"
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
                              selectProduct(characterId, row.id);
                              if (!on) onProductChange?.(row.id);
                              setBrowse(false);
                            }}
                            aria-pressed={on}
                            className="cw-video-item"
                          >
                            {photo ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={thumbSrc(photo, 320)} alt="" className="aspect-square w-full bg-[#F3F4F8] object-contain" />
                            ) : (
                              <span className="grid aspect-square place-items-center bg-[#F3F4F8] text-[11px] text-[#9CA3AF]">No photo</span>
                            )}
                            <span className="block px-2 py-1.5">
                              <span className="block text-[11px] text-[#58667b]">
                                {[inferCategory(row), shopName(row.provider), row.market?.toUpperCase()].filter(Boolean).join(" · ")}
                              </span>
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
                        <Link href="/commerce/products" className="cw-video-link">
                          Products
                        </Link>
                      )}
                      {products.length ? null : "."}
                    </p>
                  )}
                </div>
              </div>
            </dialog>,
            document.body,
          )
        : null}
    </div>
  );
}
