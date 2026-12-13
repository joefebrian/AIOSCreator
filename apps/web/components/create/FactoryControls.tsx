import Link from "next/link";
import { useRef, useState } from "react";
import { Camera, Check, Clapperboard, Film, Hand, Image as Photo, Package, Plus, Upload, UserRound, Video } from "lucide-react";
import { TARGET_MARKETS, type TargetMarket } from "@/lib/markets";
import { HOOKS, SCENES, type Mode, type Recipe, type Sample, type StudioData } from "@/lib/ugc-v3/studio";

export const VIDEO_MODES = [
  { id: "recreate", label: "Recreate", icon: Video, hint: "Ikuti gerakan dan tempo pembuka dengan produk, kreator atau latar baru." },
  { id: "concept", label: "Konsep baru", icon: Clapperboard, hint: "Buat video dari foto produk dan naskah tanpa video referensi." },
  { id: "local", label: "Edit lokal", icon: Film, hint: "Potong video asli ke 9:16 dan pasang teks lokal. Audio dihapus. Pastikan produk di video sama." },
] as const;

export function FactoryControls({ recipe, data, selected, change, selectMarkets, uploaded, setError }: {
  recipe: Recipe; data: StudioData; selected: TargetMarket[];
  change: (patch: Partial<Recipe>) => void; selectMarkets: (ids: TargetMarket[]) => void;
  uploaded: (clip: Sample) => void; setError: (error: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const { mode } = recipe;
  const carousel = mode === "carousel";
  const drama = mode === "drama";
  const local = mode === "local";
  const clip = data.samples.find((item) => item.id === recipe.clipId);
  const product = data.products.find((item) => item.id === recipe.productId);
  const engines = carousel ? data.engines : data.videoEngines;
  const photos = carousel && recipe.engine === "photos";
  const needsClip = local || mode === "recreate";
  const max = local ? 30 : 12;
  const duration = Math.floor(clip?.seconds || 0);
  const visible = data.samples.filter((item) => item.id === recipe.clipId ||
    [item.label, item.templateId, item.note].join(" ").toLowerCase().includes(filter.toLowerCase()));
  const shown = data.products.filter((item) => item.id === product?.id ||
    [item.title, item.name, item.provider].join(" ").toLowerCase().includes(query.toLowerCase()));
  function chooseMode(next: Mode) {
    const video = next === "concept" || next === "recreate";
    change({ mode: next, keepActor: next === "recreate" && !!recipe.keepActor,
      engine: video && !data.videoEngines.some((item) => item.id === recipe.engine) ? data.videoEngines.find((item) => item.available)?.id || "" : recipe.engine,
      people: video && recipe.people === "none" ? "hands" : recipe.people,
      scene: recipe.scene === "match" && next !== "recreate" ? "home" : recipe.scene,
      seconds: Math.min(recipe.seconds || 4, next === "local" ? 30 : 12) });
  }

  async function upload(file?: File) {
    if (!file || busy) return;
    setBusy(true);
    setError("");
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("localOnly", "true");
      const res = await fetch("/api/ugc-factory/wizard/reference", { method: "POST", body });
      const json = await res.json();
      if (!res.ok || !json.clip) throw new Error(json.error || "Upload gagal.");
      uploaded({ ...json.clip, skillId: "" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload gagal.");
    } finally {
      if (input.current) input.current.value = "";
      setBusy(false);
    }
  }

  return <section className="fc-panel fc-controls">
    {!carousel && !drama && <div className="fc-block">
      <div className="fc-switch">{VIDEO_MODES.map(({ id, label, icon: Icon }) =>
        <button type="button" key={id} aria-pressed={mode === id} onClick={() => chooseMode(id)}><Icon size={15} />{label}</button>)}</div>
      <p className="fc-muted">{VIDEO_MODES.find((opt) => opt.id === mode)?.hint}</p>
    </div>}
    <div className="fc-block">
      <div className="fc-between">
        <h2><Package size={17} />Produk</h2>
        <Link href="/commerce/products"><Plus size={14} />Impor produk</Link>
      </div>
      {data.products.length > 8 && <input placeholder="Cari nama atau marketplace" aria-label="Cari produk" value={query} onChange={(e) => setQuery(e.target.value)} />}
      <div className="fc-product">
        {product?.image ? <img alt="" src={product.image} /> : <span className="fc-icon"><Package size={20} /></span>}
        <div>
          <select aria-label="Produk" value={recipe.productId} onChange={(e) => change({ productId: e.target.value })}>
            <option value="">Pilih produk dari katalog</option>
            {shown.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.provider}</option>)}
          </select>
          {product && <div className="fc-between fc-muted"><span>{product.photos.length} foto lokal</span><Link href={"/commerce/products?product=" + encodeURIComponent(product.id)}>Kelola SKU</Link></div>}
        </div>
      </div>
      {!product && !data.products.length && <p className="fc-muted">Tambahkan produk Amazon, Shopee, TikTok Shop atau foto sendiri.</p>}
    </div>
    {needsClip && <div className="fc-block">
      <div className="fc-between">
        <h2><Film size={17} />Video referensi</h2>
        <button className="fc-link" type="button" disabled={busy} onClick={() => input.current?.click()}><Upload size={14} />{busy ? "Mengunggah…" : "Upload"}</button>
        <input className="hidden" type="file" ref={input} aria-label="Upload referensi" accept=".mp4,.mov,.webm" onChange={(e) => void upload(e.target.files?.[0])} />
      </div>
      {data.samples.length > 7 && <input aria-label="Cari referensi" placeholder="Cari video atau kode template" value={filter} onChange={(e) => setFilter(e.target.value)} />}
      {data.samples.length ? <select aria-label="Video referensi" value={clip?.id || ""} onChange={(e) => {
        const choice = data.samples.find((item) => item.id === e.target.value);
        change({ clipId: choice?.id || "", start: 0, seconds: Math.min(Math.floor(choice?.seconds || 4), local ? 30 : 4),
          people: choice?.skillId === "talking-review" ? "face" : choice?.skillId === "hands-demo" ? "hands" : recipe.people });
      }}>
        <option value="">Pilih video dari koleksi</option>
        {visible.map((item) => <option key={item.id} value={item.id}>{item.templateId ? item.templateId + " · " : ""}{item.label} {item.seconds ? " · " + item.seconds + "s" : ""}</option>)}
      </select> : <button type="button" className="fc-drop" disabled={busy} onClick={() => input.current?.click()}
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void upload(e.dataTransfer.files[0]); }}>
        <Upload size={22} />Pilih atau tarik video<span>MP4, MOV, WebM · Maks. 80 MB</span>
      </button>}
      {clip && <>
        <div className="fc-two">
          <label>Mulai (detik)<input type="number" min={0} max={duration ? Math.max(0, duration - 3) : 3600} value={recipe.start}
            onChange={(e) => change({ start: Number(e.target.value) })} /></label>
          <label>{local ? "Durasi" : "Ikuti pembuka"} (detik)<input type="number" min={3} max={max} value={recipe.seconds} onChange={(e) => change({ seconds: Number(e.target.value) })} /></label>
        </div>
        {duration > 3 && <input className="fc-range" aria-label="Geser awal cuplikan" type="range" step={1} min={0} max={Math.max(0, duration - recipe.seconds)} value={recipe.start} onChange={(e) => change({ start: Number(e.target.value) })} />}
        {clip.note && <details><summary>Catatan referensi</summary><p className="fc-muted">{clip.note}</p></details>}
      </>}
    </div>}
    {carousel && <div className="fc-block">
      <h2><Photo size={17} />Template</h2>
      <select aria-label="Template carousel" value={recipe.starterId} onChange={(e) => change({ starterId: e.target.value })}>
        {data.presets.map((preset) => <option key={preset.id} value={preset.id}>{preset.name} · {preset.roles.length} slide · {preset.aspect}</option>)}
      </select>
      <p className="fc-muted">{photos ? "Foto dipakai sesuai urutan katalog dan diulang kalau jumlahnya kurang." : "Setiap slide mengikuti format dan komposisi template."}</p>
    </div>}
    {!local && !drama && <div className="fc-block">
      <h2><Camera size={17} />{carousel ? "Sumber gambar" : "Model video"}</h2>
      <select aria-label="Model" value={recipe.engine} onChange={(e) => change({ engine: e.target.value })}>
        <option value="">Pilih model</option>
        {engines.map((item) => <option key={item.id} disabled={!item.available} value={item.id}>
          {item.name} · {item.usd ? "$" + item.usd.toFixed(3) + (carousel ? "/gambar" : "/dtk") : "Lokal · $0"}{!item.available ? " · " + item.reason : ""}
        </option>)}
      </select>
      {!engines.some((item) => item.available) && <Link href="/system/settings">Atur API di Settings</Link>}
      {!carousel && <label className="fc-check"><input type="checkbox" checked={recipe.captions} onChange={(e) => change({ captions: e.target.checked })} />Pasang subtitle di video</label>}
    </div>}
    {!local && !photos && <div className="fc-block">
      <h2><UserRound size={17} />Pemeran & latar</h2>
      {!drama && <div className="fc-switch">{([["face", "Kreator", UserRound], ["hands", "Tangan", Hand], ["none", "Produk", Package]] as const).map(([id, label, Icon]) =>
        (carousel || id !== "none") && <button key={id} aria-pressed={!recipe.keepActor && recipe.people === id} onClick={() => change({ people: id })}><Icon size={15} />{label}</button>)}
        {mode === "recreate" && <button aria-pressed={!!recipe.keepActor} onClick={() => change({ people: "face", keepActor: true })}>Pemeran asli</button>}
      </div>}
      {recipe.keepActor && <p className="fc-muted">Gunakan video pemeran dewasa yang berizin. Suara diganti dan kemiripan perlu dicek manual.</p>}
      <select aria-label="Latar" value={recipe.scene} onChange={(e) => change({ scene: e.target.value })}>
        {SCENES.filter((item) => mode === "recreate" || item.id !== "match").map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select>
    </div>}
    <div className="fc-block">
      <div className="fc-between"><h2>Negara tujuan</h2>
        <button className="fc-link" onClick={() => selectMarkets(selected.length === TARGET_MARKETS.length ? [selected[0]] : TARGET_MARKETS.map((item) => item.id))}>
          {selected.length === TARGET_MARKETS.length ? "Sisakan satu" : "Pilih semua"}
        </button>
      </div>
      <div className="fc-countries">{TARGET_MARKETS.map(({ id, label }) => {
        const active = selected.includes(id);
        return <button key={id} type="button" aria-pressed={active} onClick={() => {
          if (active && selected.length === 1) return;
          selectMarkets(active ? selected.filter((value) => value !== id) : [...selected, id]);
        }}><span>{id}</span>{label}{active && <Check size={14} />}</button>;
      })}</div>
    </div>
    <div className="fc-block">
      <label>Gaya pembuka
        <select aria-label="Gaya pembuka" value={recipe.hook} onChange={(e) => change({ hook: e.target.value as Recipe["hook"] })}>
          {HOOKS.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <p className="fc-muted">Perubahan gaya berlaku untuk semua negara. Teks yang sudah diedit tetap disimpan.</p>
    </div>
  </section>;
}
