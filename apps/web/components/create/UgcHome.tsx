"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AdaptScript } from "./AdaptScript";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Captions, Check, ChevronLeft, ChevronRight, Clapperboard, Download, Film, Globe2, History, Languages, Image as Photo, Play, RotateCcw, Video } from "lucide-react";
import { isTargetMarket, type TargetLocale, type TargetMarket } from "@/lib/markets";
import {
  COPY, draftLines, INITIAL, isActive, marketById, priceEach, SCENES,
  type Batch, type Listing, type ProductOption, type Recipe, type RequestPack, type StudioData, type Variant,
} from "@/lib/ugc-v3/studio";
import { FactoryControls } from "./FactoryControls";
import { FactoryHistory, type PreviousVideo } from "./FactoryHistory";
import "./factory.css";

type Props = { tab: string; productId: string; characterId: string; market?: string; locale?: string; sampleId?: string; faceless: boolean };
type Data = StudioData & { jobs: PreviousVideo[] };
type Draft = {
  recipe: Recipe; selected: TargetMarket[]; locales: Partial<Record<TargetMarket, TargetLocale>>;
  cast: Partial<Record<TargetMarket, string>>; edits: Record<string, Record<number, string>>;
};

const STATES: Record<Listing["state"], string> = {
  ready: "Link siap", review: "Cek SKU", missing: "Belum ada listing", unlinked: "Belum ada link", saved: "Cek link",
};
const tabs = [
  { id: "video", label: "Video", icon: Video },
  { id: "carousel", label: "Carousel", icon: Photo },
  { id: "drama", label: "Short Drama", icon: Clapperboard },
];

function keyFor(tab: string) { return "aios.factory.v1." + tab; }

function initialDraft(props: Props, data: Data): Draft {
  let saved: Draft | undefined;
  try { saved = JSON.parse(localStorage.getItem(keyFor(props.tab)) || "null") || undefined; } catch { /* storage unavailable */ }
  const tab = props.tab;
  const mode = tab === "carousel" ? "carousel" : tab === "drama" ? "drama" : "recreate";
  const recipe = { ...INITIAL, mode, starterId: data.presets[0]?.id || "", ...saved?.recipe } as Recipe;
  const product = data.products.find((item) => item.id === (props.productId || recipe.productId));
  recipe.productId = product?.id || "";
  if (props.sampleId) recipe.clipId = "ref-" + props.sampleId;
  if (!data.samples.some((item) => item.id === recipe.clipId)) recipe.clipId = "";
  if (props.faceless || props.characterId) {
    recipe.people = props.characterId ? "face" : "hands";
    recipe.keepActor = false;
    if (recipe.mode === "local") { recipe.mode = "recreate"; recipe.engine = ""; }
  }
  if (tab === "carousel" && !recipe.engine) recipe.engine = "photos";
  if (tab === "video" && !recipe.engine) recipe.engine = data.videoEngines.find((item) => item.available)?.id || "";
  const selected = Array.isArray(saved?.selected) ? saved.selected.filter(isTargetMarket) : [];
  const target = isTargetMarket(props.market) ? props.market : undefined;
  const locales = { ...saved?.locales };
  if (target) locales[target] = marketById(target).locales.find((locale) => locale === props.locale);
  const cast = { ...saved?.cast };
  if (props.characterId) {
    const person = data.characters.find((row) => row.id === props.characterId);
    const first = person?.markets.find(isTargetMarket);
    if (!target && first && (!selected.length || !person?.markets.includes(selected[0]))) selected.splice(0, selected.length, first);
    cast[target || selected[0] || "ID"] = props.characterId;
  }
  return { recipe, selected: target ? [target] : selected.length ? selected : ["ID"], locales, cast, edits: saved?.edits || {} };
}

function editKey(recipe: Recipe, locale: string) {
  return JSON.stringify([recipe.productId, locale, recipe.mode === "carousel" ? recipe.starterId : recipe.mode === "drama" ? "drama" : "video"]);
}

export function UgcHome(props: Props) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const abort = new AbortController();
    fetch("/api/ugc/recreate", { signal: abort.signal }).then(async (res) => {
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      setData(body);
    }).catch((e) => { if (!abort.signal.aborted) setError(e.message || "Gagal memuat katalog."); });
    return () => abort.abort();
  }, []);
  return data ? <Workspace {...props} initial={data} /> : <div className="fc-root">
    <h1>UGC Factory</h1>
    {error ? <p role="alert">{error} <button onClick={() => window.location.reload()}>Coba lagi</button></p> :
      <div className="fc-grid animate-pulse mt-5"><div className="fc-panel h-96" /><div className="fc-panel h-96" /></div>}
  </div>;
}

function Workspace(props: Props & { initial: Data }) {
  const router = useRouter();
  const [data, setData] = useState(props.initial);
  const [adapt, setAdapt] = useState(false);
  const [draft, setDraft] = useState(() => initialDraft(props, props.initial));
  const { recipe, selected, locales, cast, edits } = draft;
  const [current, setCurrent] = useState<TargetMarket>(selected[0]);
  const [history, setHistory] = useState(props.tab === "history");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [slide, setSlide] = useState(0);
  const [showText, setShowText] = useState(true);
  const [review, setReview] = useState(false);
  const [consent, setConsent] = useState(false);
  const pending = useRef({ id: "", body: "" });
  const active = data.batches.some(isActive);
  const product = data.products.find((item) => item.id === recipe.productId);
  const clip = data.samples.find((item) => item.id === recipe.clipId);
  const preset = data.presets.find((item) => item.id === recipe.starterId);
  const carousel = recipe.mode === "carousel";
  const drama = recipe.mode === "drama";
  const local = recipe.mode === "local";
  const cloudVideo = !local && !carousel && !drama;
  const needsClip = local || recipe.mode === "recreate";
  const needFace = !recipe.keepActor && !drama && !local && recipe.engine !== "photos" && recipe.people === "face";
  const engine = (carousel ? data.engines : data.videoEngines).find((item) => item.id === recipe.engine);
  const variants = selected.map((market): Variant => {
    const target = marketById(market);
    const locale = target.locales.find((id) => id === locales[market]) || target.locales[0];
    const lines = product ? draftLines(recipe, product, locale, preset) : [];
    return { market, locale, characterId: needFace || drama ? cast[market] || "" : "",
      lines: lines.map((line, i) => edits[editKey(recipe, locale)]?.[i] ?? line) };
  });
  const pack: RequestPack = { ...recipe, variants };
  const variant = variants.find((item) => item.market === current) || variants[0];
  const country = marketById(variant.market);
  const profile = COPY[variant.locale];
  const link = product?.listings[variant.market];
  const character = data.characters.find((item) => item.id === variant.characterId);
  const price = Number((selected.length * priceEach(recipe, engine?.usd || 0, preset?.roles.length || 0)).toFixed(4));
  const missingCast = variants.filter((item) => !data.characters.some((person) => person.id === item.characterId && person.thumb && person.markets.includes(item.market)));
  const canPay = data.budget == null || price <= data.budget + 0.0001;
  const issue = !product ? "Pilih produk untuk mulai."
    : needsClip && !clip ? "Pilih atau upload video referensi."
    : local && clip?.productId && clip.productId !== product.id ? "Pilih video untuk SKU yang sama."
    : needsClip && (recipe.start < 0 || !Number.isInteger(recipe.start) || !Number.isInteger(recipe.seconds) || recipe.seconds < 3 || recipe.seconds > (local ? 30 : 12) ||
        (clip?.seconds && recipe.start + recipe.seconds > Math.floor(clip.seconds))) ? "Periksa durasi dan awal cuplikan."
    : recipe.mode === "recreate" && clip?.skillId === "unbox" ? "Pilih referensi lain. Unboxing perlu foto kemasan tertutup."
    : !local && !drama && !product.image ? "Simpan foto produk di katalog dulu."
    : !local && !drama && !engine?.available ? "Pilih model yang tersedia."
    : drama && variant.characterId && missingCast.includes(variant) ? "Periksa izin kreator untuk " + current + "."
    : needFace && missingCast.length ? "Pilih kreator untuk " + missingCast.map((row) => row.market).join(", ") + "."
    : variants.some((row) => row.lines.some((line) => !line.trim() || line.length > (carousel || local ? 90 : 140))) ? "Periksa panjang teks di tiap negara."
    : cloudVideo && variants.some((row) => row.lines.join(" ").length > 260 || row.lines.join(" ").trim().split(/\s+/).length > 42) ? "Ringkas naskah tiap negara ke 42 kata dan 260 karakter."
    : !canPay || (carousel && price > data.carouselBudget + 0.0001) ? "Lewat batas biaya. Kurangi jumlah negara atau cek Usage."
    : active && !drama ? "Ada batch yang masih berjalan." : "";

  useEffect(() => {
    try { localStorage.setItem(keyFor(props.tab), JSON.stringify(draft)); } catch { /* editing still works */ }
  }, [draft, props.tab]);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const response = await fetch("/api/ugc/recreate?history=1");
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        if (cancelled) return;
        if (!result.batches.some(isActive)) {
          const update = await fetch("/api/ugc/recreate");
          if (update.ok && !cancelled) { setData(await update.json()); return; }
        }
        if (!cancelled) setData((prev) => ({ ...prev, batches: result.batches }));
      } catch {
        if (!cancelled) setError("Status belum termuat. Mencoba lagi…");
      }
      if (!cancelled) timer = setTimeout(poll, 3000);
    };
    timer = setTimeout(poll, 1500);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [active]);

  function carryDraft(tab: string) {
    if (props.tab === "history") return;
    try {
      const next = initialDraft({ ...props, tab, productId: recipe.productId, market: undefined, characterId: "", sampleId: undefined }, data);
      next.selected = selected;
      next.locales = locales;
      next.cast = { ...next.cast, ...cast };
      next.recipe.hook = recipe.hook;
      next.recipe.scene = recipe.scene === "match" && next.recipe.mode !== "recreate" ? "home" : recipe.scene;
      for (const row of variants) {
        const key = editKey(next.recipe, row.locale);
        const hook = edits[editKey(recipe, row.locale)]?.[0];
        if (hook && next.edits[key]?.[0] == null) next.edits[key] = { ...next.edits[key], 0: hook };
      }
      localStorage.setItem(keyFor(tab), JSON.stringify(next));
    } catch { /* The target can still open without saved drafts. */ }
  }

  function change(patch: Partial<Recipe>) {
    if (patch.people && patch.keepActor == null) patch.keepActor = false;
    setError(""); setSlide(0);
    setDraft((prev) => ({ ...prev, recipe: { ...prev.recipe, ...patch } }));
  }
  function setLine(i: number, text?: string) {
    const key = editKey(recipe, variant.locale);
    const values = { ...edits[key] };
    if (text === undefined) delete values[i]; else values[i] = text;
    setDraft({ ...draft, edits: { ...edits, [key]: values } });
  }
  function restore(batch: Batch, rows: Variant[]) {
    const next: Draft = { recipe: batch.recipe, cast: {}, selected: rows.map((row) => row.market), locales: {}, edits: {} };
    for (const row of rows) {
      next.cast[row.market] = row.characterId;
      next.locales[row.market] = row.locale;
      next.edits[editKey(batch.recipe, row.locale)] = { ...row.lines };
    }
    const tab = batch.recipe.mode === "carousel" ? "carousel" : "video";
    if (props.tab !== tab) {
      localStorage.setItem(keyFor(tab), JSON.stringify(next));
      router.push("/create/ugc?tab=" + tab);
    } else {
      setDraft(next); setCurrent(next.selected[0]); setSlide(0); setError(""); setHistory(false);
    }
  }

  async function submit() {
    if (!consent || busy || issue) return;
    setBusy(true); setError("");
    const body = JSON.stringify(pack);
    try {
      if (pending.current.body !== body) {
        const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, "0")).join("");
        pending.current = { body, id: hex.replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, "$1-$2-$3-$4-$5") };
      }
      const res = await fetch("/api/ugc/recreate", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: pending.current.id, pack, approvedUsd: price, confirmed: true, actorConsent: recipe.keepActor === true }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Batch gagal.");
      pending.current = { body: "", id: "" };
      setData((prev) => ({ ...prev, batches: [json.batch, ...prev.batches.filter((item) => item.id !== json.batch.id)] }));
      setHistory(true);
      document.querySelector("main")?.scrollTo(0, 0);
    } catch (err) { setError(err instanceof Error ? err.message : "Gagal mengirim batch."); }
    finally { setReview(false); setBusy(false); document.querySelector("main")?.scrollTo(0, 0); }
  }

  function openDrama() {
    if (!product) return;
    const scene = SCENES.find((item) => item.id === recipe.scene)?.prompt;
    const script = [`15-second affiliate short set in ${country.label}. Write dialogue in ${profile.language}.`,
      `Location: ${scene}. Open with a question or visual mystery. Introduce a small everyday conflict, reveal the product, then resolve it. Keep this opening line and CTA.`,
      ...variant.lines, "Do not invent results, testimonials, or prices.", profile.disclosure].join("\n");
    sessionStorage.setItem("aios.drama-brief", JSON.stringify({ title: product.name + " · " + variant.market, script, characterId: variant.characterId }));
    router.push("/create/short-drama?from=factory");
  }

  function saveBrief() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(pack, null, 2)], { type: "application/json" }));
    const el = document.createElement("a");
    el.href = url; el.download = `ugc-${selected.join("-")}.json`; el.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <div className="fc-root">
    <header className="fc-header">
      <h1>UGC Factory</h1>
      <nav className="fc-tabs" aria-label="Format">
        {tabs.map(({ id, label, icon: Icon }) => <Link key={id} aria-current={!history && props.tab === id ? "page" : undefined}
          href={`/create/ugc?tab=${id}${product ? "&product=" + encodeURIComponent(product.id) : ""}`}
          onClick={(event) => { if (props.tab === id) { event.preventDefault(); setHistory(false); } else if (!event.metaKey && !event.ctrlKey) carryDraft(id); }}><Icon size={16} />{label}</Link>)}
      </nav>
      <button className="fc-secondary" aria-pressed={history} onClick={() => props.tab === "history" ? router.push("/create/ugc") : setHistory(!history)}><History size={16} />{history ? "Kembali" : "Hasil"}{active && <i className="fc-live" />}</button>
    </header>
    {error && <p className="fc-alert" role="alert">{error}</p>}
    {history ? <FactoryHistory data={data} onEdit={(id, lines) => setData((prev) => ({
      ...prev, batches: prev.batches.map((batch) => ({ ...batch, results: batch.results.map((row) => row.id === id ? { ...row, lines } : row) })),
    }))} restore={restore} onBack={() => props.tab === "history" ? router.push("/create/ugc") : setHistory(false)} /> :
      <div className="fc-grid">
        <FactoryControls recipe={recipe} data={data} selected={selected} change={change} setError={setError}
          uploaded={(item) => {
            setData((prev) => ({ ...prev, samples: [item, ...prev.samples] }));
            change({ clipId: item.id, start: 0, seconds: Math.min(local ? 30 : 4, Math.floor(item.seconds)) });
          }}
          selectMarkets={(ids) => {
            setDraft({ ...draft, selected: ids });
            setCurrent(ids.find((id) => !selected.includes(id)) || (ids.includes(current) ? current : ids[0]));
          }}
        />
        <div className="fc-right">
          <section className="fc-panel">
            <div className="fc-block">
              <div className="fc-between"><h2><Globe2 size={17} />Versi per negara</h2>
                <button className="fc-link" disabled={!product} onClick={saveBrief}><Download size={14} />Brief</button>
              </div>
              <div className="fc-markets">{variants.map((item) => <button type="button" key={item.market}
                aria-label={"Edit " + item.market} aria-pressed={current === item.market} onClick={() => { setCurrent(item.market); setSlide(0); }}>
                {item.market}{needFace && missingCast.includes(item) && <i className="fc-warn" />}</button>)}</div>
              <div className="fc-between"><strong>{country.label}</strong>
                {country.locales.length > 1 ? <select className="fc-lang" aria-label="Bahasa" value={variant.locale}
                  onChange={(e) => setDraft({ ...draft, locales: { ...locales, [current]: e.target.value as TargetLocale } })}>
                  {country.locales.map((locale) => <option key={locale} value={locale}>{COPY[locale].language}</option>)}
                </select> : <span className="fc-muted">{profile.language}</span>}
              </div>
            </div>
            <div className="fc-preview">
              <div className="fc-monitor">
                <div className="fc-screen" style={{ aspectRatio: carousel && preset?.aspect === "4:5" ? "4 / 5" : "9 / 16" }}>
                  {needsClip && clip ? <ClipPlayer src={clip.videoUrl} start={recipe.start} seconds={recipe.seconds} /> :
                    product?.image ? <img src={product.photos[slide % product.photos.length]} alt={product.name} /> :
                    <div className="fc-blank"><Film size={36} strokeWidth={1.35} /><span>{needsClip ? "Pilih video" : "Pilih produk"}</span></div>}
                  {showText && variant.lines.length > 0 && <div className="fc-subtitle" lang={variant.locale}>{variant.lines[slide]}</div>}
                </div>
                <div className="fc-playbar">
                  <button aria-label="Sebelumnya" disabled={slide === 0} onClick={() => setSlide(slide - 1)}><ChevronLeft size={17} /></button>
                  <span>{variant.lines.length ? slide + 1 : 0} / {variant.lines.length}</span>
                  <button aria-label="Berikutnya" disabled={slide >= variant.lines.length - 1} onClick={() => setSlide(slide + 1)}><ChevronRight size={17} /></button>
                  <button aria-label="Teks pratinjau" aria-pressed={showText} onClick={() => setShowText(!showText)}><Captions size={18} /></button>
                </div>
                <small>{needsClip && clip ? `Referensi · ${recipe.start}–${recipe.start + recipe.seconds} dtk` : "Pratinjau teks"}</small>
              </div>
              <div className="fc-lines">
                {(needFace || drama) && <>
                  <label>Kreator untuk {current}
                    <select aria-label={"Kreator " + current} value={variant.characterId} onChange={(e) => setDraft({ ...draft, cast: { ...cast, [current]: e.target.value } })}>
                      <option value="">{drama ? "Pilih nanti" : "Pilih kreator"}</option>
                      {data.characters.map((item) => <option key={item.id} value={item.id} disabled={!item.markets.includes(current) || !item.thumb}>{item.name}{!item.thumb ? " · Tanpa foto" : !item.markets.includes(current) ? " · Cek izin" : ""}</option>)}
                    </select>
                  </label>
                  <div className="fc-between">
                    {character?.thumb && <img src={character.thumb} alt={character.name} className="fc-avatar" />}
                    <Link href="/create/characters">Kelola kreator</Link>
                    {character && selected.length > 1 && <button className="fc-link" onClick={() => {
                      const all = { ...cast };
                      for (const id of selected) if (character.markets.includes(id)) all[id] = character.id;
                      setDraft({ ...draft, cast: all });
                    }}>Pakai di negara berizin</button>}
                  </div>
                </>}
                {!product && <p className="fc-muted">Setelah produk dipilih, edit pembuka, isi dan ajakan untuk tiap negara di sini.</p>}
                {variant.lines.map((line, i) => {
                  const label = carousel ? `Slide ${i + 1} · ${preset?.roles[i] || ""}` : ["Hook", drama ? "Konflik & produk" : "Produk", "CTA"][i];
                  return <div key={i}>
                    <div className="fc-between">
                      <button className="fc-label" aria-pressed={i === slide} onClick={() => setSlide(i)}>{label}</button>
                      {edits[editKey(recipe, variant.locale)]?.[i] != null && <button className="fc-link" aria-label={"Reset " + label} onClick={() => setLine(i)}><RotateCcw size={13} /></button>}
                    </div>
                    <textarea rows={2} value={line} aria-label={label} lang={variant.locale} maxLength={carousel || local ? 90 : 140} onFocus={() => setSlide(i)} onChange={(e) => setLine(i, e.target.value)} />
                  </div>;
                })}
                {product && variants.length > 1 && <button className="fc-link" onClick={() => setAdapt(true)}>
                  <Languages size={15} />Adaptasi dari {current} ke negara lain
                </button>}
                {cloudVideo && product && <p className="fc-muted">{variant.lines.join(" ").trim().split(/\s+/).length} / 42 kata · Suara maks. 15 dtk</p>}
              </div>
            </div>
            {product && link && <ShopNote product={product} link={link} variant={variant} />}
            <div className="fc-block fc-submit">
              {!drama && <div className="fc-between"><span>{selected.length} negara · {carousel ? (preset?.roles.length || 0) * selected.length + " slide" : selected.length + " video"}</span>
                <strong>{price > 0 ? "Estimasi maks. " : "Lokal "}{"$" + price.toFixed(2)}</strong></div>}
              {price > 0 && <p className="fc-muted">{carousel ? "Termasuk pemeriksaan dan cadangan satu percobaan ulang per slide." : "Termasuk durasi referensi, satu render, suara dan pemeriksaan. Tidak ada render ulang otomatis."}</p>}
              {issue && <p className="fc-muted" role="status">{issue}</p>}
              <button className="fc-primary" disabled={!!issue || busy} onClick={() => {
                setError(""); if (drama) openDrama(); else { setConsent(false); setReview(true); }
              }}>{drama ? "Buka Short Drama · " + current : "Tinjau " + selected.length + " versi"}<ArrowRight size={16} /></button>
              {drama && <Link href="/create/short-drama">Lihat proyek drama</Link>}
            </div>
          </section>
          <div className="fc-between fc-muted"><Link href="/create/ugc/legacy">Wizard lanjutan</Link><Link href="/system/usage">Usage{data.budget != null ? " · Sisa $" + data.budget.toFixed(2) : ""}</Link></div>
        </div>
      </div>}
    {adapt && <ReviewDialog onClose={() => setAdapt(false)}>
      <AdaptScript source={variant} variants={variants} allowQwen={data.engines.some((item) => item.id === "qwen-image-3.0" && item.available)}
        onClose={() => setAdapt(false)} onApply={(rows) => {
          const values = { ...edits };
          for (const row of rows) values[editKey(recipe, row.locale)] = { ...row.lines };
          setDraft({ ...draft, edits: values });
          setSlide(0); setAdapt(false);
        }} />
    </ReviewDialog>}
    {review && <ReviewDialog onClose={() => !busy && setReview(false)}>
      <h2>Tinjau {variants.length} versi · {product?.name}</h2>
      {variants.map((item) => <div key={item.market} className="fc-summary">
        <strong>{item.market} · {COPY[item.locale].language}{item.characterId && " · " + data.characters.find((person) => person.id === item.characterId)?.name}</strong>
        <p lang={item.locale}>{item.lines.join(" ")}</p>
        <span className="fc-muted">{product?.listings[item.market].state === "ready" ? "Link terkonfirmasi disertakan" : "Draft tanpa link"}</span>
      </div>)}
      {cloudVideo && <p className="fc-alert">Foto dan naskah diproses di layanan cloud. {recipe.mode === "recreate" && "Cuplikan tanpa audio diunggah ke hosting publik sementara (Uguu atau Litterbox) agar Wan bisa membacanya. "}Audio untuk pengecekan diproses oleh Whisper.</p>}
      {carousel && price > 0 && <p className="fc-muted">Foto referensi dikirim ke {engine?.name}. Pemeriksaan visual memakai Qwen jika tersedia.</p>}
      <label className="fc-check"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />Saya punya izin untuk materi ini{recipe.keepActor ? ", termasuk izin pemeran dewasa untuk semua negara yang dipilih," : ""} dan sudah memeriksa naskah{price > 0 ? ", biaya dan proses cloud" : ""}.</label>
      <div className="fc-between"><button className="fc-secondary" disabled={busy} onClick={() => setReview(false)}>Kembali</button>
        <button className="fc-primary" disabled={!consent || busy} onClick={() => void submit()}><Play size={15} />{busy ? "Memulai…" : "Proses · $" + price.toFixed(2)}</button></div>
    </ReviewDialog>}
  </div>;
}

function ShopNote({ product, link, variant }: { product: ProductOption; link: Listing; variant: Variant }) {
  return <div className="fc-block fc-shop">
    <div className="fc-between">
      <strong>{link.state === "ready" && <Check size={14} />}{STATES[link.state]}{link.platform ? " · " + link.platform : ""}</strong>
      <Link href={`/commerce/products?product=${encodeURIComponent(product.id)}&tab=markets`}>Kelola link</Link>
    </div>
    <p className="fc-muted">{link.state !== "ready" && "Draft tanpa link. "}{COPY[variant.locale].disclosure}</p>
    {!!product.facts.length && <details><summary>Fakta produk dari katalog</summary>
      <ul>{product.facts.map((line, i) => <li key={i}>{line}</li>)}</ul>
    </details>}
  </div>;
}

function ClipPlayer({ src, start, seconds }: { src: string; start: number; seconds: number }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (ref.current) ref.current.currentTime = start; }, [start, src]);
  return <video ref={ref} controls muted playsInline preload="metadata" src={src}
    onPlay={(e) => { const v = e.currentTarget; if (v.currentTime < start || v.currentTime >= start + seconds - 0.1) v.currentTime = start; }}
    onTimeUpdate={(e) => { if (e.currentTarget.currentTime >= start + seconds) e.currentTarget.pause(); }} />;
}

function ReviewDialog({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return <dialog ref={ref} className="fc-dialog" aria-label="Tinjau produksi" onCancel={(e) => { e.preventDefault(); onClose(); }}>{children}</dialog>;
}
