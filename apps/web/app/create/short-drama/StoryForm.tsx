"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Check, Clapperboard, Film, NotebookPen, Package, Plus, RotateCcw, SlidersHorizontal } from "lucide-react";
import { ProductChooser } from "@/components/commerce/ProductGallery";
import type { Drama } from "@/lib/drama";
import { DRAMA_STYLES, type DramaStyle } from "@/lib/drama-style";
import { EMPTY_STORY, GENRES, isStory, ROLES, type Story } from "@/lib/drama-story";
import { isTargetMarket, TARGET_MARKETS, type TargetLocale } from "@/lib/markets";
import { COPY, marketById, SCENES, type ProductOption } from "@/lib/ugc-v3/studio";

export const MODELS = [
  ["seedance-2-5", "Seedance 2.5"],
  ["wan-3-0", "Wan 3.0 Prime"],
  ["wan-3-0-std", "Wan 3.0"],
  ["kling-3-0-std", "Kling 3.0 Standard"],
  ["grok-imagine-video", "Grok Imagine Video 1.5"],
  ["muse-video-2", "Muse Video 2"],
] as const;

export type Library = {
  dramas: Drama[];
  products: ProductOption[];
  characters: { id: string; name: string; thumbUrl?: string; markets: string[] }[];
};
export type Brief = {
  title: string; script: string; story: Story; characterId: string;
  style: DramaStyle; videoModel: string; episodeCount: number;
};

const beats = ["Pembuka", "Konflik", "Petunjuk", "Titik balik", "Penutup"];
const examples = {
  Romansa: {
    title: "Struk Kedua", role: "gift",
    lines: ["“Kamu beli dua? Satunya buat siapa?”", "Raka meraih struk itu. Naya mundur.", "Dua bungkus identik tergeletak di sofa.", "“Yang satu buat ibumu. Aku mau kenalan.”", "Naya membuka pintu. “Bu, masuk.”"],
  },
  Misteri: {
    title: "Pesanan Besok", role: "clue",
    lines: ["“Aku nggak pernah pesan ini.”", "Kurir menyodorkan foto bukti pesanan.", "Di foto, Sari memegang barang yang sama.", "Jam dinding di belakangnya jatuh. Persis di foto.", "Kurir berbisik, “Foto itu diambil besok.”"],
  },
  Keluarga: {
    title: "Masih Ingat", role: "gift",
    lines: ["“Bu, aku pindah malam ini.”", "Ibu menyelipkan bungkusan ke koper Lila.", "Lila membuka pita yang diikat simpul ganda.", "“Ibu masih ingat yang aku mau?”", "“Yang Ibu lupa cuma cara bilang maaf.”"],
  },
  Komedi: {
    title: "Bukti Terakhir", role: "spark",
    lines: ["“Katanya kita sepakat hemat?”", "Dito menyembunyikan paket di balik badan.", "Mira menyambar paket dan membaca namanya.", "“Lho, ini punyaku.” Dito tersenyum lega.", "Bel berbunyi. “Mas Dito, tujuh paket!”"],
  },
  Bebas: {
    title: "Pintu Sebelah", role: "clue",
    lines: ["Dua tetangga berebut paket tanpa nama.", "“Alamatnya jelas. Nomor delapan.”", "Keduanya menunjuk pintu masing-masing.", "Ada angka delapan di kedua pintu.", "Satu pintu lagi terbuka. “Paket saya?”"],
  },
} as const;

function fromProject(d: Drama): Brief {
  const { market, locale, role, productId, genre, scene, ending } = d.story || EMPTY_STORY;
  return { story: { market, locale, role, productId, genre, scene, ending }, script: d.script, title: d.title, style: d.style,
    characterId: d.characterId || "", videoModel: d.videoModel || MODELS[0][0], episodeCount: d.episodes.length || 1 };
}

function initialBrief(source?: Drama): Brief {
  if (source) return fromProject(source);
  const query = new URLSearchParams(location.search);
  const country = query.get("market");
  const market = isTargetMarket(country) ? country : "ID";
  const languages = marketById(market).locales;
  const locale = languages.find((l) => l === query.get("locale")) || languages[0];
  const productId = query.get("product") || "";
  const scene = SCENES.find((row) => row.id !== "match" && row.id === query.get("scene"))?.id || "";
  const blank = { title: "", script: "", style: "cinematic" as const, episodeCount: 1, videoModel: MODELS[0][0],
    characterId: query.get("character") || "", story: { ...EMPTY_STORY, market, locale, productId, scene } };
  try {
    const saved = JSON.parse(localStorage.getItem(draftKey(query)) || "null") as Brief | null;
    if (saved && isStory(saved.story) && typeof saved.script === "string" &&
        (!productId || saved.story.productId === productId) &&
        (!query.has("market") || saved.story.market === market) &&
        (!query.has("locale") || saved.story.locale === locale)) {
      if (query.has("character")) saved.characterId = blank.characterId;
      if (query.has("scene")) saved.story.scene = scene;
      return saved;
    }
  } catch { /* the form also works without storage */ }
  return blank;
}

function draftKey(query = new URLSearchParams(location.search)) {
  return "aios.drama.v2." + JSON.stringify([query.get("product"), query.get("market"), query.get("locale")]);
}

export function StoryForm({ data, source, busy, submit, cancel }: {
  data: Library; source?: Drama; busy: boolean; submit: (brief: Brief) => Promise<boolean>; cancel: () => void;
}) {
  const [draft, setDraft] = useState(() => initialBrief(source));
  const { story } = draft;
  const sample = examples[story.genre];
  const product = data.products.find((p) => p.id === story.productId);
  const eligible = data.characters.filter((c) => c.markets.includes(story.market) && c.thumbUrl);
  const validCast = !draft.characterId || eligible.some((c) => c.id === draft.characterId);
  const missing = !!story.productId && !product;
  const [storageError, setStorageError] = useState(false);
  function change(patch: Partial<Brief>) {
    const value = { ...draft, ...patch };
    setDraft(value);
    if (source) return;
    const url = new URL(location.href);
    const params = url.searchParams;
    const oldKey = draftKey(params);
    const changes = { product: value.story.productId, market: value.story.market, locale: value.story.locale,
      scene: value.story.scene, character: value.characterId };
    // Keep an edited handoff reloadable without overwriting the draft for the original SKU.
    for (const [field, selection] of Object.entries(changes)) {
      if (!params.has(field)) continue;
      if (selection) params.set(field, selection);
      else params.delete(field);
    }
    if (url.href !== location.href) window.history.replaceState(window.history.state, "", url.pathname + url.search);
    try {
      localStorage.setItem(draftKey(params), JSON.stringify(value));
      if (oldKey !== draftKey(params)) localStorage.removeItem(oldKey);
    } catch { setStorageError(true); }
  }
  function setStory(patch: Partial<Story>) { change({ story: { ...story, ...patch } }); }
  function useExample() {
    if (draft.script.trim() && !window.confirm("Ganti premis dan judul dengan contoh ini?")) return;
    document.getElementById("sd-premise")?.focus();
    change({ title: sample.title, script: sample.lines.join("\n"), story: { ...story, role: sample.role } });
  }
  return <form className="sd-start" onSubmit={async (e) => {
    e.preventDefault();
    if (!draft.script.trim() || !validCast || missing || busy) return;
    if (await submit(draft) && !source) {
      try { localStorage.removeItem(draftKey()); } catch { /* optional cache */ }
    }
  }}>
    <fieldset className="sd-box sd-form" disabled={busy}>
      <div className="sd-row">
        <h2><NotebookPen size={18} />{source ? "Versi baru" : "Cerita baru"}</h2>
        {source ? <button className="sd-link" type="button" onClick={cancel}>Batal</button> :
          draft.script && <button className="sd-link" type="button" onClick={() => {
            if (window.confirm("Kosongkan judul dan premis draf ini?")) change({ script: "", title: "" });
          }}><RotateCcw size={14} />Kosongkan</button>}
      </div>
      <div className="sd-choices" role="group" aria-label="Genre">
        {GENRES.map((genre) => <button key={genre} type="button" aria-pressed={story.genre === genre} onClick={() => setStory({ genre })}>{genre}</button>)}
      </div>
      <div className="sd-row sd-mobile-example">
        <button className="sd-link" type="button" onClick={() => document.getElementById("sd-sample")?.scrollIntoView({ block: "start" })}>
          <Clapperboard size={16} />Lihat contoh {story.genre.toLowerCase()}<ArrowRight size={14} />
        </button>
      </div>
      <label>Premis atau naskah
        <textarea id="sd-premise" rows={5} required value={draft.script} maxLength={12000} placeholder="Siapa yang menginginkan sesuatu? Apa yang menghalanginya? Misalnya, Naya menemukan dua paket identik di mobil tunangannya sehari sebelum pernikahan."
          onChange={(e) => change({ script: e.target.value })} />
      </label>
      <label>Judul <input value={draft.title} maxLength={120} placeholder="Kosongkan untuk usulan judul otomatis" onChange={(e) => change({ title: e.target.value })} /></label>
      <div className="sd-two">
        <label>Durasi seri<select value={draft.episodeCount} onChange={(e) => change({ episodeCount: Number(e.target.value) })}>
          {[1, 2, 3, 4, 5].map((n) => <option value={n} key={n}>{n} episode × 15 detik</option>)}
        </select></label>
        <label>Akhir cerita<select value={story.ending} onChange={(e) => setStory({ ending: e.target.value as Story["ending"] })}>
          <option value="payoff">Tuntas</option><option value="cliffhanger">Menggantung</option>
        </select></label>
      </div>
      <div className="sd-divider sd-row">
        <h2><Package size={18} />Produk <small>Opsional</small></h2>
        <Link className="sd-link" href="/commerce/products?add=1"><Plus size={14} />Tambah produk</Link>
      </div>
      <ProductChooser products={data.products} value={story.productId} onChange={(productId) => setStory({ productId })} optional />
      {missing && <p role="alert">Produk sudah tidak tersedia. <button type="button" className="sd-link" onClick={() => setStory({ productId: "" })}>Lanjut tanpa produk</button></p>}
      {product && <>
        <label>Peran produk<select value={story.role} onChange={(e) => setStory({ role: e.target.value as Story["role"] })}>
          {Object.entries(ROLES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        {!product.image && <p className="sd-note">Belum ada foto lokal. Naskah hanya memakai nama dan fakta produk.</p>}
      </>}
      <div className="sd-two sd-divider">
        <label>Negara & bahasa<select value={story.locale} onChange={(e) => {
          const locale = e.target.value as TargetLocale;
          const market = TARGET_MARKETS.find((m) => m.locales.some((l) => l === locale))!.id;
          change({ story: { ...story, market, locale }, characterId: market === story.market ? draft.characterId : "" });
        }}>{TARGET_MARKETS.map((m) => <optgroup label={m.label} key={m.id}>
          {m.locales.map((locale) => <option value={locale} key={locale}>{m.id} · {COPY[locale].language}</option>)}
        </optgroup>)}</select></label>
        <label>Pemeran utama<select value={draft.characterId} onChange={(e) => change({ characterId: e.target.value })}>
          <option value="">Tokoh fiksi dari naskah</option>
          {!validCast && <option disabled value={draft.characterId}>Cek izin pemeran</option>}
          {eligible.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select></label>
      </div>
      {!validCast && <p role="alert">Pilih pemeran yang punya foto dan izin untuk {story.market}.</p>}
      <details><summary><SlidersHorizontal size={15} />Latar & visual <span>{SCENES.find((s) => s.id === story.scene)?.label || "Sesuai naskah"} · {draft.style}</span></summary>
        <div className="sd-two">
          <label>Lokasi<select value={story.scene} onChange={(e) => setStory({ scene: e.target.value })}><option value="">Sesuai naskah</option>
            {SCENES.filter((s) => s.id !== "match").map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select></label>
          <label>Gaya visual<select value={draft.style} onChange={(e) => change({ style: e.target.value as DramaStyle })}>
            {DRAMA_STYLES.map((style) => <option key={style}>{style}</option>)}
          </select></label>
        </div>
      </details>
      {source && <p className="sd-note">Versi lama beserta klipnya tetap tersimpan.</p>}
      {storageError && <p className="sd-note">Browser tidak bisa menyimpan draf. Salin naskah sebelum keluar.</p>}
      <div className="sd-row sd-divider">
        <small>Model naskah di Settings · Belum membuat video</small>
        <button className="sd-primary" disabled={!draft.script.trim() || !validCast || missing || busy}>{busy ? "Menyusun…" : "Susun naskah & storyboard"}<ArrowRight size={16} /></button>
      </div>
    </fieldset>
    <aside className="sd-example" id="sd-sample">
      <div className="sd-film">
        <div className="sd-row"><span><Clapperboard size={16} />Contoh adegan</span><span>9:16 &nbsp; / &nbsp; 15 detik</span></div>
        <h2>{sample.title}</h2>
        <ol>{sample.lines.map((line, i) => <li key={i}>
          <time>{String(i * 3).padStart(2,"0")}–{String(i * 3 + 3).padStart(2,"0")}s</time>
          <div><b>{beats[i]}</b><p>{line}</p></div>
        </li>)}</ol>
        <button type="button" disabled={busy} onClick={useExample}><Plus size={16} />Pakai contoh ini</button>
      </div>
      <div className="sd-box sd-summary">
        <h2><Film size={17} />Rencana produksi</h2>
        <p><Check size={15} />{draft.episodeCount * 5} adegan · {draft.episodeCount * 15} detik · {COPY[story.locale].language}</p>
        <p><Check size={15} />{product ? "Produk sebagai " + ROLES[story.role].toLowerCase() : "Tanpa produk"}</p>
        <p><Check size={15} />{story.ending === "cliffhanger" ? "Akhir menggantung" : "Konflik selesai di episode terakhir"}</p>
      </div>
    </aside>
  </form>;
}
