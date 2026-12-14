"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronLeft, ChevronRight, Expand, ImageOff, PackageOpen, Search, X, ZoomIn, ZoomOut } from "lucide-react";
import { thumbSrc } from "@/lib/media-url";
import type { ProductOption } from "@/lib/ugc-v3/studio";
import s from "./ProductGallery.module.css";

export function CatalogDialog({ title, onClose, children, wide = false }: {
  title: string; onClose: () => void; children: ReactNode; wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog className={s.dialog} ref={ref} aria-label={title} data-wide={wide}
    onCancel={(e) => { e.preventDefault(); onClose(); }}
    onClick={(e) => { if (e.target === ref.current) onClose(); }}>
    <div className={s.head}>
      <h2>{title}</h2>
      <button type="button" className={s.icon} aria-label="Tutup" onClick={onClose}><X size={19} /></button>
    </div>
    <div className={s.body}>{children}</div>
  </dialog>;
}

export function CatalogImage({ src, name, size = 320, eager = false }: {
  src?: string; name: string; size?: number; eager?: boolean;
}) {
  const [failed, setFailed] = useState("");
  const url = size ? thumbSrc(src, size) : src;
  if (!url || failed === url) return <span className={s.empty}><ImageOff size={19} />{url ? "Foto gagal dimuat" : "Belum ada foto"}</span>;
  // Catalog media supports its own thumbnail API. The lightbox uses the original file.
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={s.image} src={url} alt={name} loading={eager ? "eager" : "lazy"} onError={() => setFailed(url)} />;
}

type PhotoSet = { name: string; photos: string[] };

export function Gallery({ item, index, onChange, children }: {
  item: PhotoSet; index: number; onChange: (index: number) => void; children?: ReactNode;
}) {
  const { name, photos } = item;
  const current = photos[index] ? index : 0;
  const [zoom, setZoom] = useState(false);
  function move(i: number) {
    if (!photos.length) return;
    onChange((i + photos.length) % photos.length);
    setZoom(false);
  }
  return <div className={s.gallery} onKeyDown={(e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      move(current + (e.key === "ArrowLeft" ? -1 : 1));
    }
  }}>
    <div className={s.stage}>
      <div className={s.viewport} data-zoom={zoom} key={photos[current]}>
        <CatalogImage src={photos[current]} name={name} size={0} eager />
      </div>
      {photos.length > 0 && <>
        <span className={s.count}>{current === 0 ? "Foto utama · " : ""}{current + 1} / {photos.length}</span>
        <button type="button" className={s.icon} aria-label={zoom ? "Perkecil" : "Perbesar"} onClick={() => setZoom(!zoom)}>
          {zoom ? <ZoomOut size={18} /> : <ZoomIn size={18} />}
        </button>
      </>}
      {photos.length > 1 && <>
        <button type="button" autoFocus className={s.icon} aria-label="Foto sebelumnya" onClick={() => move(current - 1)}><ChevronLeft size={20} /></button>
        <button type="button" className={s.icon} aria-label="Foto berikutnya" onClick={() => move(current + 1)}><ChevronRight size={20} /></button>
      </>}
    </div>
    {photos.length > 1 && <div className={s.strip}>{photos.map((url, i) =>
      <button key={url} type="button" onClick={() => move(i)} aria-pressed={current === i} aria-label={"Foto " + (i + 1)}>
        <CatalogImage src={url} name={name} size={128} />
      </button>)}</div>}
    {children}
  </div>;
}

export function ProductChooser({ products, value, onChange, optional = false }: {
  products: ProductOption[]; value: string; onChange: (id: string) => void; optional?: boolean;
}) {
  const [choosing, setChoosing] = useState(false);
  const [view, setView] = useState<{ id: string; index: number }>();
  const [query, setQuery] = useState("");
  const [shop, setShop] = useState("");
  const selected = products.find((item) => item.id === value);
  const preview = products.find((item) => item.id === view?.id);
  const shops = [...new Set(products.map((p) => p.provider))].sort();
  const matches = products.filter((p) => (!shop || shop === p.provider) &&
    [p.name, p.title, p.provider, p.brand, p.providerProductId, p.id, p.skuId].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  function choose(id: string) {
    setChoosing(false);
    setView(undefined);
    onChange(id);
  }
  function browse() {
    setQuery(""); setShop(""); setChoosing(true);
  }
  return <div className={s.chooser}>
    {selected ? <div className={s.selection}>
      <button type="button" className={s.main} disabled={!selected.image} aria-label={"Lihat foto " + selected.name} onClick={() => setView({ id: value, index: 0 })}>
        <CatalogImage src={selected.image} name={selected.name} />
        {selected.image && <Expand size={16} />}
      </button>
      <div className={s.info}>
        <small>{selected.provider} · {selected.photos.length} foto</small>
        <b title={selected.title}>{selected.name}</b>
        <div className={s.links}>
          <button type="button" onClick={browse}>Ganti</button>
          <Link href={"/commerce/products?product=" + encodeURIComponent(value) + (selected.image ? "" : "&tab=photos")}>{selected.image ? "Kelola SKU" : "Tambah foto"}</Link>
          {optional && <button type="button" onClick={() => choose("")}>Lepas</button>}
        </div>
      </div>
      {selected.photos.length > 1 && <div className={s.strip}>{selected.photos.map((url, i) =>
        <button type="button" key={url} aria-label={"Pratinjau foto " + (i + 1)} title={i ? "Lihat foto" : "Foto utama"} aria-pressed={i === 0}
          onClick={() => setView({ id: value, index: i })}>
          <CatalogImage src={url} name={selected.name} size={128} />
        </button>)}</div>}
    </div> : <button type="button" className={s.pick} onClick={browse}>
      <PackageOpen size={21} /><span>Pilih produk dari katalog</span><Search size={17} />
    </button>}
    {choosing && <CatalogDialog title="Pilih produk" onClose={() => setChoosing(false)} wide>
      <div className={s.search}>
        <input autoFocus type="search" onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} aria-label="Cari produk" placeholder="Cari produk, brand, atau SKU" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select value={shop} aria-label="Marketplace" onChange={(e) => setShop(e.target.value)}>
          <option value="">Semua toko</option>
          {shops.map((key) => <option key={key} value={key}>{key}</option>)}
        </select>
      </div>
      <div className={s.results}>
        {matches.map((p) => <div className={s.option} key={p.id} data-selected={p.id === value}>
          <button type="button" className={s.thumb} aria-label={"Pratinjau " + p.name} disabled={!p.image} onClick={() => setView({ id: p.id, index: 0 })}>
            <CatalogImage src={p.image} name={p.name} />
            {p.image && <Expand size={15} />}
          </button>
          <button type="button" className={s.select} onClick={() => choose(p.id)} aria-pressed={p.id === value} aria-label={"Pilih " + p.name}>
            <b title={p.title}>{p.name}</b>
            <small>{p.provider} · {p.photos.length} foto</small>
            {p.providerProductId && <small title={p.providerProductId}>{p.providerProductId}</small>}
            {p.id === value && <Check size={16} />}
          </button>
        </div>)}
      </div>
      {!matches.length && <p className={s.noResults}>{products.length ? "Produk tidak ditemukan. Coba kata lain." : "Belum ada produk di katalog."}</p>}
      <div className={s.foot}><span>{matches.length} produk</span><Link href="/commerce/products?add=1">+ Tambah produk</Link></div>
    </CatalogDialog>}
    {view && preview && <CatalogDialog title={preview.name} onClose={() => setView(undefined)}>
      <Gallery item={preview} index={view.index} onChange={(index) => setView({ ...view, index })}>
        <div className={s.foot}>
          <p>{preview.title} · {preview.provider}</p>
          {choosing ? <button className={s.use} type="button" onClick={() => choose(preview.id)}>Pilih produk ini</button>
            : <Link href={"/commerce/products?product=" + encodeURIComponent(preview.id) + "&tab=photos"}>Kelola foto</Link>}
        </div>
      </Gallery>
    </CatalogDialog>}
  </div>;
}
