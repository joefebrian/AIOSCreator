"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Check, ChevronLeft, ChevronRight, Clapperboard, Copy, Download, ExternalLink, Images, ImagePlus, MoreHorizontal, PackageOpen, Pencil, Plus, Search, Star, Trash2, Upload, Video, X } from "lucide-react";
import { ProductDetail } from "@/components/commerce/ProductDetail";
import { CatalogDialog, CatalogImage, Gallery } from "@/components/commerce/ProductGallery";
import { inferCategory, PRODUCT_CATEGORIES } from "@/lib/product-category";
import { catalogPhotos } from "@/lib/product-photos";
import type { Product } from "@/lib/products";
import { readJson } from "@/lib/http";
import "./catalog.css";

const MARKET_COUNTRY: Record<string, string> = {
  com: "United States",
  us: "United States",
  "co.id": "Indonesia",
  id: "Indonesia",
  "com.my": "Malaysia",
  my: "Malaysia",
  sg: "Singapore",
  "com.sg": "Singapore",
  "co.th": "Thailand",
  th: "Thailand",
  "co.uk": "United Kingdom",
  uk: "United Kingdom",
  gb: "United Kingdom",
  de: "Germany",
  "co.jp": "Japan",
  jp: "Japan",
  "com.au": "Australia",
  au: "Australia",
  ca: "Canada",
  fr: "France",
  it: "Italy",
  es: "Spain",
  "com.br": "Brazil",
  br: "Brazil",
  in: "India",
  "com.mx": "Mexico",
  mx: "Mexico",
  "com.ph": "Philippines",
  ph: "Philippines",
  vn: "Vietnam",
  tw: "Taiwan",
  "co.kr": "South Korea",
  kr: "South Korea",
};

function productCountry(p: { market?: string; sourceUrl?: string }) {
  const market = (p.market || "").toLowerCase();
  if (MARKET_COUNTRY[market]) return MARKET_COUNTRY[market];
  try {
    const host = new URL(p.sourceUrl || "").hostname.replace(/^www\./, "").toLowerCase();
    const amazon = host.match(/^amazon\.([a-z.]+)$/);
    if (amazon && MARKET_COUNTRY[amazon[1]]) return MARKET_COUNTRY[amazon[1]];
    const shopee = host.match(/(?:^|\.)shopee\.([a-z.]+)$/);
    if (shopee && MARKET_COUNTRY[shopee[1]]) return MARKET_COUNTRY[shopee[1]];
  } catch {
    /* manual SKU */
  }
  return market || "Other";
}

const SHOP: Record<string, string> = {
  amazon: "Amazon",
  ebay: "eBay",
  shopee: "Shopee",
  aliexpress: "AliExpress",
  "tiktok-shop": "TikTok Shop",
  tokopedia: "Tokopedia",
  lazada: "Lazada",
  other: "SKU",
};

type Ad = { id: string; source: string; heroStatus: string; videoUrl?: string; productId?: string };
type Payload = { products: Product[]; product?: Product; referenceAds?: Ad[]; amazonAssociateTag?: string; warning?: string; error?: string };
type Panel = "photos" | "edit" | "tools";
type ProductEdit = { title: string; brand: string; price: string; affiliateUrl: string; features: string; category: string };
const EMPTY: ProductEdit = { title: "", brand: "", price: "", affiliateUrl: "", features: "", category: "" };
const accepted = "image/png,image/jpeg,image/webp";
function displayPrice(p: Product) {
  return p.price && (p.currency && !/^(Rp|RM|\$|S\$)/i.test(p.price) ? p.currency + " " : "") + p.price;
}

function LocalPreview({ file }: { file: File }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const src = URL.createObjectURL(file);
    if (ref.current) ref.current.src = src;
    return () => URL.revokeObjectURL(src);
  }, [file]);
  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={ref} alt={file.name} />;
}

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [ads, setAds] = useState<Ad[]>([]);
  const [tag, setTag] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [query, setQuery] = useState("");
  const [country, setCountry] = useState("");
  const [category, setCategory] = useState("");
  const [provider, setProvider] = useState("");
  const [filter, setFilter] = useState("all");
  const [detail, setDetail] = useState("");
  const [references, setReferences] = useState(false);
  const [panel, setPanel] = useState<Panel>("photos");
  const [activeId, setActiveId] = useState("");
  const [index, setIndex] = useState(0);
  const [edit, setEdit] = useState(EMPTY);
  const [instructions, setInstructions] = useState("");
  const [handle, setHandle] = useState("");
  const [add, setAdd] = useState(false);
  const [title, setTitle] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const selected = products.find((p) => p.id === detail);
  const current = products.find((p) => p.id === activeId);
  const photos = current ? catalogPhotos(current) : [];
  const img = photos[index] || photos[0];
  const locked = !!busy;

  const closeDetail = useCallback(() => {
    setDetail(""); setReferences(false); setActiveId("");
    const url = new URL(location.href);
    url.searchParams.delete("product"); url.searchParams.delete("tab");
    window.history.replaceState(window.history.state, "", url.pathname + url.search);
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    const params = new URLSearchParams(location.search);
    fetch("/api/commerce/products", { signal: abort.signal }).then(async (res) => {
      const json = await readJson<Payload>(res);
      if (!res.ok) throw new Error(json.error || "Gagal memuat katalog.");
      if (abort.signal.aborted) return;
      setProducts(json.products); setTag(!!json.amazonAssociateTag); setAds(json.referenceAds || []);
      const p = json.products.find((row) => row.id === params.get("product"));
      if (p) {
        setDetail(p.id);
        if (params.get("tab") === "photos") manage(p);
      } else if (params.has("product")) setError("Produk tidak ditemukan.");
      if (params.get("add") === "1") setAdd(true);
      setLoaded(true);
    }).catch((err) => { if (!abort.signal.aborted) { setError(err.message); setLoaded(true); } });
    function onNav(event: Event) {
      if ((event as CustomEvent<string>).detail === "/commerce/products") closeDetail();
    }
    window.addEventListener("creatoros:nav", onNav);
    return () => { abort.abort(); window.removeEventListener("creatoros:nav", onNav); };
  }, [closeDetail]);

  function openDetail(p: Product, focus = false) {
    setActiveId(""); setDetail(p.id); setReferences(focus); setError(""); setNote("");
    window.history.replaceState(window.history.state, "", "/commerce/products?product=" + encodeURIComponent(p.id));
    document.querySelector("main")?.scrollTo(0, 0);
  }

  function manage(p: Product, tab: Panel = "photos", start = 0) {
    setActiveId(p.id); setIndex(start); setPanel(tab); setError(""); setNote("");
    setHandle(p.instagramUsername || ""); setInstructions("");
    setEdit({ title: p.title, brand: p.brand || "", price: p.price || "", category: p.category || "",
      affiliateUrl: p.affiliateUrl || "", features: (p.features || []).join("\n") });
  }

  function close() {
    if (locked) return;
    setAdd(false); setActiveId(""); setError(""); setNote("");
    const url = new URL(location.href);
    if (url.searchParams.get("tab") === "photos") url.searchParams.delete("tab");
    url.searchParams.delete("add");
    window.history.replaceState(window.history.state, "", url.pathname + url.search);
  }

  function resetFilters() {
    setQuery(""); setCategory(""); setCountry(""); setProvider(""); setFilter("all");
  }

  async function run(label: string, task: () => Promise<void>) {
    if (busy) return;
    setBusy(label); setNote(""); setError("");
    try { await task(); }
    catch (err) { setError(err instanceof Error ? err.message : "Permintaan gagal."); }
    finally { setBusy(""); }
  }

  async function send(action: string, args: object) {
    const res = await fetch("/api/commerce/products", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...args }) });
    const json = await readJson<Payload>(res);
    if (!res.ok) throw new Error(json.error || "Gagal menyimpan produk.");
    if (json.products) setProducts(json.products);
    if (json.referenceAds) setAds(json.referenceAds);
    return json;
  }

  async function upload(product: Product, list: File[]) {
    if (list.length > 6 || list.length + product.images.length > 8) throw new Error("Pilih maksimal 6 foto sekaligus, hingga 8 foto per produk.");
    for (const file of list) {
      const form = new FormData();
      form.append("file", file); form.append("kind", "product");
      const res = await fetch("/api/media/upload", { method: "POST", body: form });
      const json = await readJson<{ mediaUrl: string; error?: string }>(res);
      if (!res.ok) throw new Error(json.error || "Gagal mengunggah foto.");
      await send("add-image", { id: product.id, mediaUrl: json.mediaUrl });
    }
    setIndex(0); setNote("Foto ditambahkan.");
  }

  function finishAdd() {
    setAdd(false); setTitle(""); setFiles([]); resetFilters();
    window.history.replaceState(window.history.state, "", "/commerce/products");
  }

  const cards = useMemo(() => products.map((p) => ({
    p, photos: catalogPhotos(p), country: productCountry(p), category: inferCategory(p),
  })), [products]);
  const categories = [...new Set(cards.map((c) => c.category))].sort();
  const providers = [...new Set(products.map((p) => p.provider))].sort();
  const countries = [...new Set(cards.map((c) => c.country))].sort();
  const withPhoto = cards.filter((c) => c.photos.length).length;
  const needle = query.trim().toLowerCase();
  const visible = cards.filter((c) =>
    (!country || c.country === country) && (!category || c.category === category) && (!provider || c.p.provider === provider) &&
    (filter === "all" || !!c.photos.length === (filter === "photo")) &&
    [c.p.title, c.p.brand, c.p.providerProductId, c.p.id, c.p.provider, c.category].join(" ").toLowerCase().includes(needle));
  const messages = <>
    {busy && <p className="pc-message" role="status">{busy}</p>}
    {error && <p className="pc-message" role="alert">{error}</p>}
    {note && <p className="pc-message" role="status">{note}</p>}
  </>;

  return <>
    {selected ? <ProductDetail key={selected.id + ":" + references} productId={selected.id} title={selected.title} image={catalogPhotos(selected)[0]} brand={selected.brand}
      instagramUsername={selected.instagramUsername} brandedMatches={selected.brandedMatches} openReferences={references}
      onPhoto={(url) => manage(selected, "photos", Math.max(0, catalogPhotos(selected).indexOf(url || "")))}
      onBrand={(brand) => setProducts((prev) => prev.map((row) => row.id === selected.id ? { ...row, brand: brand || undefined } : row))}
      onBack={closeDetail} /> :
    <div className="pc-root">
      <header className="pc-row pc-head">
        <h1>Products</h1>
        <button className="pc-primary" onClick={() => { setError(""); setNote(""); setAdd(true); }}><Plus size={17} />Tambah produk</button>
      </header>
      <div className="pc-filters">
        <div className="pc-row">
          <div className="pc-tabs" role="group" aria-label="Ketersediaan foto">
            {[["all", "Semua", cards.length], ["photo", "Ada foto", withPhoto], ["none", "Tanpa foto", cards.length - withPhoto]].map(([id, label, count]) =>
              <button key={id} aria-pressed={filter === id} onClick={() => setFilter(String(id))}>{label}<span>{count}</span></button>)}
          </div>
          <Link className="pc-link" href="/commerce/programs">Program afiliasi <ArrowUpRight size={14} /></Link>
        </div>
        <div className="pc-tools">
          <div className="pc-search"><Search size={17} />
            <input type="search" aria-label="Cari produk" placeholder="Cari nama, brand, atau SKU" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <select aria-label="Marketplace" value={provider} onChange={(e) => setProvider(e.target.value)}><option value="">Semua toko</option>
            {providers.map((shop) => <option key={shop} value={shop}>{SHOP[shop] || shop}</option>)}</select>
          <select aria-label="Negara" value={country} onChange={(e) => setCountry(e.target.value)}><option value="">Semua negara</option>
            {countries.map((name) => <option key={name}>{name}</option>)}</select>
          <select aria-label="Kategori" value={category} onChange={(e) => setCategory(e.target.value)}><option value="">Semua kategori</option>
            {categories.map((name) => <option key={name}>{name}</option>)}</select>
        </div>
      </div>
      <div className="pc-row pc-count">
        <span>{loaded ? visible.length + " produk" : "Memuat katalog…"}</span>
        {(needle || provider || category || country || filter !== "all") && <button className="pc-link" onClick={resetFilters}><X size={14} />Reset filter</button>}
      </div>
      {!add && !current && messages}
      {!loaded ? <div className="pc-grid animate-pulse">{[0,1,2,3].map((n) => <div key={n} className="pc-card aspect-square" />)}</div> :
        !visible.length ? <div className="pc-empty">
          <PackageOpen size={32} /><h2>{products.length ? "Produk tidak ditemukan" : error ? "Katalog belum termuat" : "Belum ada produk"}</h2>
          <p>{products.length ? "Ubah pencarian atau hapus filter." : "Impor dari marketplace atau tambahkan produk dengan foto sendiri."}</p>
          <button className="pc-outline" onClick={() => products.length ? resetFilters() : error ? location.reload() : setAdd(true)}>
            {products.length ? "Reset filter" : error ? "Coba lagi" : "Tambah produk"}</button>
        </div> : <ul className="pc-grid">{visible.map(({ p, photos, category }) =>
          <ProductCard key={p.id + ":" + (photos[0] || "")} item={p} photos={photos} category={category} manage={manage} detail={() => openDetail(p)} />)}</ul>}
      {loaded && <details className="pc-foot">
        <summary>Referensi iklan ({ads.length}) · Tag Amazon {tag ? "aktif" : "belum diatur"}</summary>
        {ads.map((ad) => <p key={ad.id}>{ad.source} · {ad.heroStatus} · {ad.videoUrl ? "Video tersimpan" : "Tanpa video"} · {ad.productId ? "Terhubung ke SKU" : "Belum terhubung"}</p>)}
      </details>}
    </div>}

    {add && <CatalogDialog title="Tambah produk" onClose={close}>
      <fieldset className="pc-form" disabled={locked}>
        {messages}
        <form onSubmit={(e) => {
          e.preventDefault();
          const url = new FormData(e.currentTarget).get("url");
          void run("Mengimpor…", async () => {
            const result = await send("import", { url });
            finishAdd();
            setNote(result.warning || (result.product ? "Produk berhasil diimpor." : "Referensi iklan disimpan."));
          });
        }}>
          <label>Impor dari tautan<input name="url" type="url" required placeholder="Link toko, Meta Ad Library, atau TikTok Creative Center" /></label>
          <small>Link iklan disimpan sebagai referensi terpisah.</small>
          <button className="pc-primary"><Download size={15} />Impor</button>
        </form>
        <form className="pc-section" onSubmit={(e) => {
          e.preventDefault();
          void run("Menambahkan produk…", async () => {
            const result = await send("create", { title: title.trim() });
            if (!result.product) throw new Error("Produk belum tersimpan.");
            finishAdd();
            if (files.length) {
              manage(result.product);
              await upload(result.product, files);
            } else manage(result.product, "edit");
          });
        }}>
          <label>Buat manual<input value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="Nama produk dan varian" /></label>
          <label className="pc-upload"><ImagePlus size={19} />Pilih hingga 6 foto
            <input type="file" accept={accepted} multiple onChange={(e) => {
              const list = [...(e.target.files || [])];
              if (list.length > 6) { setError("Pilih maksimal 6 foto."); e.target.value = ""; setFiles([]); return; }
              setFiles(list); setError("");
            }} /></label>
          {!!files.length && <div className="pc-files">{files.map((file, i) => <LocalPreview file={file} key={i} />)}</div>}
          <button className="pc-outline" disabled={!title.trim()}><Plus size={15} />Simpan produk</button>
        </form>
      </fieldset>
    </CatalogDialog>}

    {current && <CatalogDialog title={current.title} onClose={close}>
      <fieldset className="pc-form" disabled={locked}>
        <div className="pc-tabs">
          {(["photos", "edit", "tools"] as const).map((key, i) =>
            <button key={key} aria-pressed={panel === key} onClick={() => setPanel(key)}>{["Foto", "Edit produk", "Lainnya"][i]}</button>)}
        </div>
        {messages}
        {panel === "photos" && <>
          <Gallery item={{ name: current.title, photos }} index={index} onChange={setIndex} />
          <div className="pc-actions">
            <label className="pc-outline pc-upload"><Upload size={15} />Unggah foto
              <input type="file" accept={accepted} multiple onChange={(e) => {
                const list = [...(e.target.files || [])]; e.target.value = "";
                if (list.length) void run("Mengunggah foto…", () => upload(current, list));
              }} /></label>
            {current.images.some((u) => /^https?:/i.test(u)) && <button className="pc-outline" onClick={() => void run("Menyimpan foto…", async () => {
              await send("localize", { id: current.id }); setIndex(0);
            })}><Download size={15} />Simpan foto lokal</button>}
            {img && <>
              <button className="pc-outline" disabled={current.defaultImageUrl === img} onClick={() => void run("Menyimpan…", async () => {
                await send("set-default", { id: current.id, mediaUrl: img }); setIndex(0); setNote("Foto utama untuk UGC diperbarui.");
              })}><Star size={15} />{current.defaultImageUrl === img ? "Foto utama" : "Jadikan utama"}</button>
              <button className="pc-danger" aria-label="Hapus foto" onClick={() => {
                if (!window.confirm("Hapus foto ini dari produk?")) return;
                void run("Menghapus…", async () => { await send("remove-image", { id: current.id, mediaUrl: img }); setIndex(0); });
              }}><Trash2 size={15} />Hapus foto</button>
            </>}
          </div>
          {img && <details><summary>Bersihkan foto</summary>
            <form onSubmit={(e) => {
              e.preventDefault();
              void run("Memproses foto…", async () => {
                const result = await send("regen-photo", { id: current.id, mediaUrl: img, instruction: instructions });
                setIndex(0); setInstructions(""); setNote(result.warning || "Foto baru disimpan sebagai foto utama.");
              });
            }}>
              <input value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Misalnya, buat latar transparan" required />
              <button className="pc-outline" disabled={!instructions.trim() || photos.length >= 8}>Buat versi baru</button>
              {photos.length >= 8 && <small>Maksimal 8 foto. Kosongkan satu slot dulu.</small>}
            </form></details>}
        </>}
        {panel === "edit" && <form onSubmit={(e) => {
          e.preventDefault();
          void run("Menyimpan…", async () => {
            await send("patch", { id: current.id, ...edit, features: edit.features.split("\n").map((v) => v.trim()).filter(Boolean) });
            setNote("Perubahan disimpan.");
          });
        }}>
          <label>Nama produk<input required value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></label>
          <div className="pc-columns">
            <label>Brand<input value={edit.brand} maxLength={80} onChange={(e) => setEdit({ ...edit, brand: e.target.value })} /></label>
            <label>Harga<input value={edit.price} placeholder="Rp 89.000" onChange={(e) => setEdit({ ...edit, price: e.target.value })} /></label>
          </div>
          <label>Kategori<input list="pc-categories" value={edit.category} placeholder={inferCategory(current)} onChange={(e) => setEdit({ ...edit, category: e.target.value })} />
            <datalist id="pc-categories">{[...new Set([...PRODUCT_CATEGORIES, ...categories])].map((cat) => <option key={cat}>{cat}</option>)}</datalist></label>
          <label>Tautan afiliasi<input type="url" value={edit.affiliateUrl} placeholder="https://" onChange={(e) => setEdit({ ...edit, affiliateUrl: e.target.value })} /></label>
          <label>Fakta produk<textarea rows={4} value={edit.features} placeholder="Satu fakta per baris" onChange={(e) => setEdit({ ...edit, features: e.target.value })} /></label>
          <div className="pc-actions">
            <button className="pc-primary" disabled={!edit.title.trim()}><Check size={16} />Simpan</button>
            <button type="button" className="pc-outline" onClick={() => void run("Merapikan…", async () => {
              const result = await send("tidy-copy", { id: current.id, title: edit.title, features: edit.features.split("\n") });
              if (result.product) setEdit({ ...edit, features: result.product.features.join("\n") });
              setNote("Deskripsi dirapikan. Simpan perubahan lainnya secara terpisah.");
            })}>Rapikan deskripsi</button>
            {edit.affiliateUrl && <button type="button" className="pc-link" onClick={() => void run("Menyalin…", async () => {
              await navigator.clipboard.writeText(edit.affiliateUrl); setNote("Link disalin.");
            })}><Copy size={14} />Salin link</button>}
          </div>
        </form>}
        {panel === "tools" && <>
          <div className="pc-actions">
            <Link className="pc-outline" href={"/create/ugc?mode=faceless&product=" + encodeURIComponent(current.id)}>UGC tanpa wajah</Link>
            <Link className="pc-outline" href={"/create/ugc?tab=carousel&product=" + encodeURIComponent(current.id)}>Carousel</Link>
            <Link className="pc-outline" href={"/create/characters?product=" + encodeURIComponent(current.id)}>Characters</Link>
            {/^https?:\/\//i.test(current.affiliateUrl || current.sourceUrl) && <a className="pc-link" href={current.affiliateUrl || current.sourceUrl} target="_blank" rel="noreferrer">Buka toko<ExternalLink size={14} /></a>}
          </div>
          <form className="pc-section" onSubmit={(e) => {
            e.preventDefault();
            void run("Mencari referensi…", async () => {
              await send("branded-search", { id: current.id, instagramUsername: handle.trim().replace(/^@/, "") }); openDetail(current, true);
            });
          }}>
            <label>Instagram brand<input placeholder="@official" required value={handle} onChange={(e) => setHandle(e.target.value)} /></label>
            <div className="pc-actions">
              <button className="pc-outline">Cari referensi</button>
              {current.brandedMatches && <button className="pc-link" type="button" onClick={() => openDetail(current, true)}>Lihat referensi</button>}
            </div>
          </form>
          <div className="pc-section pc-row">
            <button className="pc-link" onClick={() => openDetail(current)}>Detail produk <ArrowUpRight size={15} /></button>
            <button className="pc-danger" onClick={() => {
              if (!window.confirm("Hapus “" + current.title + "” dari katalog?")) return;
              void run("Menghapus…", async () => { await send("delete", { id: current.id }); closeDetail(); });
            }}><Trash2 size={15} />Hapus produk</button>
          </div>
        </>}
      </fieldset>
    </CatalogDialog>}
  </>;
}

function ProductCard({ item: p, photos, category, manage, detail }: {
  item: Product; photos: string[]; category: string; manage: (p: Product, panel: Panel, index?: number) => void; detail: () => void;
}) {
  const [url, setUrl] = useState("");
  const index = Math.max(0, photos.indexOf(url));
  const encoded = encodeURIComponent(p.id);
  return <li className="pc-card">
    <div className="pc-image">
      <button className="pc-view" aria-label={"Lihat foto " + p.title} onClick={() => manage(p, "photos", index)}>
        {photos.length ? <CatalogImage src={photos[index]} name={p.title} size={480} /> :
          <span><ImagePlus size={26} />{p.images.length ? "Simpan foto lokal" : "Tambah foto"}</span>}
      </button>
      {photos.length > 1 && <>
        <button className="pc-prev" aria-label="Foto sebelumnya" onClick={() => setUrl(photos[(index + photos.length - 1) % photos.length])}><ChevronLeft size={17} /></button>
        <button className="pc-next" aria-label="Foto berikutnya" onClick={() => setUrl(photos[(index + 1) % photos.length])}><ChevronRight size={17} /></button>
      </>}
      {!!photos.length && <span className="pc-badge"><Images size={13} />{index + 1}/{photos.length}</span>}
      <button className="pc-more" aria-label={"Lainnya " + p.title} onClick={() => manage(p, "tools", index)}><MoreHorizontal size={17} /></button>
    </div>
    <div className="pc-meta">
      <div className="pc-row">
        <small>{SHOP[p.provider] || p.provider} · {category}</small>
        <button className="pc-edit" aria-label={"Edit " + p.title} onClick={() => manage(p, "edit", index)}><Pencil size={14} /></button>
      </div>
      <button className="pc-name" title={p.title} onClick={detail}>{p.title}</button>
      <div className="pc-row"><small>{displayPrice(p) || p.brand || p.providerProductId}</small>
        <button className="pc-link" onClick={detail}>Detail<ArrowUpRight size={13} /></button></div>
      <div className="pc-create">
        <Link href={"/create/ugc?product=" + encoded}><Video size={15} />Buat UGC</Link>
        <Link href={"/create/short-drama?product=" + encoded} title="Short Drama"><Clapperboard size={15} />Drama</Link>
      </div>
    </div>
  </li>;
}
