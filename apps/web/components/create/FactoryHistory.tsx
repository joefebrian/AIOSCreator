import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Copy, Download, Image as Photo, Pencil, Video } from "lucide-react";
import { isActive, type Batch, type Result, type StudioData, type Variant } from "@/lib/ugc-v3/studio";

export type PreviousVideo = { id: string; finalUrl?: string; market: string; skillId: string; spent: number };
type Slides = { id: string; brandId: string; starterId: string; slides: { text: string }[] };
const statuses = { done: "Selesai", review: "Cek hasil", queued: "Antre", running: "Diproses", error: "Gagal", cancelled: "Dibatalkan" };

export function FactoryHistory({ data, restore, onBack, onEdit }: {
  data: StudioData & { jobs: PreviousVideo[] };
  restore: (batch: Batch, rows: Variant[]) => void;
  onBack: () => void;
  onEdit: (id: string, lines: string[]) => void;
}) {
  const [albums, setAlbums] = useState<Slides[]>([]);
  const [error, setError] = useState("");
  const [stopping, setStopping] = useState("");
  const [older, setOlder] = useState<Batch[]>([]);
  const [more, setMore] = useState(data.batches.length === 30);
  const batches = [...data.batches, ...older.filter((old) => !data.batches.some((item) => item.id === old.id))];
  const seen = new Set(batches.flatMap((batch) => batch.results.map((row) => row.id)));
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/ugc/carousel?archive=1", { signal: controller.signal }).then(async (res) => {
      if (!res.ok) throw Error();
      setAlbums((await res.json()).jobs);
    }).catch(() => { if (!controller.signal.aborted) setError("Arsip carousel belum bisa dimuat."); });
    return () => controller.abort();
  }, []);

  async function stop(id: string) {
    setStopping(id);
    try {
      const res = await fetch("/api/ugc/recreate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "stop", id }) });
      if (!res.ok) throw Error();
    } catch { setStopping(""); setError("Antrean belum berhasil dihentikan."); }
  }
  async function loadMore() {
    try {
      const res = await fetch("/api/ugc/recreate?history=1&offset=" + batches.length);
      if (!res.ok) throw Error();
      const page: Batch[] = (await res.json()).batches;
      setOlder([...older, ...page]); setMore(page.length === 30);
    } catch { setError("Riwayat belum bisa dimuat."); }
  }
  function edit(id: string, lines: string[]) {
    setOlder((list) => list.map((batch) => ({ ...batch, results: batch.results.map((row) => row.id === id ? { ...row, lines } : row) })));
    onEdit(id, lines);
  }

  return <section className="fc-history">
    <div className="fc-between"><h2>Hasil produksi</h2><button className="fc-link" onClick={onBack}>Buat versi baru</button></div>
    {error && <p className="fc-alert" role="alert">{error}</p>}
    {!batches.length && <div className="fc-block fc-panel">Hasil video dan carousel muncul di sini setelah diproses.</div>}
    {batches.map((batch, i) => {
      const carousel = batch.recipe.mode === "carousel";
      const finished = batch.results.filter((item) => item.file).length;
      const incomplete = batch.results.filter((item) => item.status === "error" || item.status === "cancelled");
      const total = batch.results.reduce((sum, item) => sum + item.spent, 0);
      return <details className="fc-panel fc-batch" key={batch.id} open={i === 0 || isActive(batch)}>
        <summary><span>{carousel ? <Photo size={17} /> : <Video size={17} />}{batch.name}</span>
          <span className="fc-muted">{new Date(batch.createdAt).toLocaleString("id-ID")} · {batch.recipe.engine} · {finished}/{batch.results.length} · $${total.toFixed(3)}</span></summary>
        <div className="fc-between fc-block-actions">
          <button className="fc-link" onClick={() => restore(batch, batch.results)}><Copy size={14} />Duplikat pengaturan</button>
          {!isActive(batch) && finished > 0 && <a download href={"/api/ugc/recreate/download?id=" + batch.id}><Download size={14} />Unduh ZIP · {finished} negara</a>}
          {!isActive(batch) && incomplete.length > 0 && <button className="fc-link" onClick={() => restore(batch, incomplete)}>Tinjau ulang {incomplete.length} versi</button>}
          {batch.results.some((row) => row.status === "queued") && <button className="fc-secondary" disabled={stopping === batch.id} onClick={() => void stop(batch.id)}>
            {stopping === batch.id ? "Menunggu proses aktif selesai" : "Batalkan sisa antrean"}</button>}
        </div>
        {batch.results.map((row) => <div key={row.id} className="fc-block">
          <div className="fc-between">
            <strong>{row.market} · {row.locale}</strong>
            <span className={"fc-status fc-" + row.status}>{row.status === "running" ? row.step : statuses[row.status]} · $${row.spent.toFixed(3)}</span>
          </div>
          {row.error && <p className="fc-alert">{row.error}</p>}
          {row.providerJobId && <small className="fc-muted">Job {row.providerJobId}</small>}
          {row.qc && <p className="fc-muted">Selisih kata {Math.round(row.qc.wer * 100)}%{row.qc.face != null && " · Skor wajah " + row.qc.face.toFixed(2)}{row.status === "review" && " · Periksa manual sebelum dipakai."}</p>}
          {row.file && (carousel ? <Album id={row.id} lines={row.lines} market={row.market} disabled={isActive(batch)} onEdit={edit} /> :
            <div className="fc-output">
              <video controls playsInline preload="none" src={row.file} />
              <div><p lang={row.locale}>{row.lines.join(" ")}</p><Files row={row} /></div>
            </div>)}
        </div>)}
      </details>;
    })}
    {more && <button className="fc-secondary" onClick={() => void loadMore()}>Muat riwayat sebelumnya</button>}
    {data.jobs.map((job) => <details key={job.id} className="fc-panel fc-batch"><summary>Video · {job.market} · {job.skillId}</summary>
      <div className="fc-block"><video className="max-h-72" controls preload="none" src={job.finalUrl} /><a href={job.finalUrl} download>Unduh video</a></div>
    </details>)}
    {albums.filter((item) => !seen.has(item.id)).map((album) => <details key={album.id} className="fc-panel fc-batch">
      <summary>Carousel · {album.brandId} · {album.starterId}</summary>
      <div className="fc-block"><Album id={album.id} lines={album.slides.map((item) => item.text)} market={album.brandId} onEdit={edit} /></div>
    </details>)}
  </section>;
}

function Files({ row }: { row: Result }) {
  return <div className="fc-files">
    {([["Video", row.file], ["Tanpa teks", row.clean !== row.file ? row.clean : ""], ["Subtitle", row.subtitles], ["Caption", row.post]] as const)
      .map(([label, url]) => url ? <a key={label} download={row.market + "-" + url.split("/").pop()} href={url}><Download size={14} />{label}</a> : null)}
  </div>;
}


function Album({ id, lines, market, disabled, onEdit }: {
  id: string; lines: string[]; market: string; disabled?: boolean;
  onEdit: (id: string, lines: string[]) => void;
}) {
  const [saved, setSaved] = useState(lines);
  const [slide, setSlide] = useState(0);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [text, setText] = useState("");
  const [style, setStyle] = useState("white_box_black_text");
  const [position, setPosition] = useState("bottom");
  const [align, setAlign] = useState("center");
  const [size, setSize] = useState(4);
  const [version, setVersion] = useState("");
  const base = "/api/media/ugc-v3/carousel/" + id + "/";
  const src = base + "slides/" + String(slide + 1).padStart(2, "0") + ".png" + version;

  async function reburn() {
    setBusy(true); setNotice("");
    try {
      const res = await fetch("/api/ugc/carousel/overlay", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, slide: slide + 1, text: text.trim(), style, position, align, size: size / 100 }) });
      const result = await res.json();
      if (!res.ok) throw Error(result.error);
      const next = saved.map((line, i) => i === slide ? text.trim() : line);
      setSaved(next); onEdit(id, next); setVersion("?v=" + Date.now());
      setNotice(result.warning || "Slide, ZIP dan caption diperbarui."); setEditing(false);
    } catch (err) { setNotice(err instanceof Error ? err.message : "Gagal menyimpan slide."); }
    finally { setBusy(false); }
  }
  return <div className="fc-output">
    <div>
      <img loading="lazy" src={src} alt={saved[slide]} />
      <div className="fc-playbar">
        <button aria-label="Slide sebelumnya" disabled={editing || slide === 0} onClick={() => { setSlide(slide - 1); setNotice(""); }}><ChevronLeft size={16} /></button>
        <span>{slide + 1} / {saved.length}</span>
        <button aria-label="Slide berikutnya" disabled={editing || slide === saved.length - 1} onClick={() => { setSlide(slide + 1); setNotice(""); }}><ChevronRight size={16} /></button>
      </div>
    </div>
    <div>
      {editing ? <div className="fc-edit">
        <textarea aria-label="Teks slide" value={text} onChange={(e) => setText(e.target.value)} maxLength={90} />
        <div className="fc-two">
          <select aria-label="Gaya teks" value={style} onChange={(e) => setStyle(e.target.value)}>
            <option value="white_box_black_text">Kotak putih</option><option value="black_box_white_text">Kotak hitam</option>
            <option value="plain_white">Teks putih</option><option value="white_stroke">Garis tepi</option><option value="notes_app">Catatan</option>
          </select>
          <select aria-label="Posisi teks" value={position} onChange={(e) => setPosition(e.target.value)}>
            <option value="top">Atas</option><option value="center">Tengah</option><option value="bottom">Bawah</option>
          </select>
          <select aria-label="Perataan" value={align} onChange={(e) => setAlign(e.target.value)}>
            <option value="left">Rata kiri</option><option value="center">Tengah</option><option value="right">Rata kanan</option>
          </select>
          <input aria-label="Ukuran teks" type="range" min={3.2} max={6} step={0.2} value={size} onChange={(e) => setSize(Number(e.target.value))} />
        </div>
        <div className="fc-between"><button disabled={busy} className="fc-secondary" onClick={() => setEditing(false)}>Batal</button>
          <button disabled={busy || !text.trim()} className="fc-primary" onClick={() => void reburn()}>Simpan · $0</button></div>
      </div> : <>
        <p>{saved[slide]}</p>
        <button className="fc-link" disabled={disabled} onClick={() => { setText(saved[slide]); setEditing(true); setNotice(""); }}><Pencil size={14} />Edit teks</button>
        <div className="fc-files">
          <a download={market + "-carousel.zip"} href={base + "carousel.zip" + version}><Download size={14} />ZIP</a>
          <a download={market + "-" + (slide + 1) + ".png"} href={src}><Download size={14} />PNG</a>
          <a download={market + "-post.txt"} href={base + "post.txt" + version}><Download size={14} />Caption</a>
        </div>
      </>}
      {notice && <p className="fc-muted" role="status">{notice}</p>}
    </div>
  </div>;
}
