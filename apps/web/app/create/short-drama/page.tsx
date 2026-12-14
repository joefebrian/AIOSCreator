"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, BookOpen, Check, Clapperboard, Download, Film, FolderOpen, Image as Photo, PencilLine, Play, Plus, Save } from "lucide-react";
import { CatalogDialog, CatalogImage, Gallery } from "@/components/commerce/ProductGallery";
import type { Drama, DramaEpisode, DramaShot, DramaStage } from "@/lib/drama";
import { episodeInputs, ROLES, spokenLines } from "@/lib/drama-story";
import { holdReasons } from "@/lib/drama-gates";
import { reviewReport } from "@/lib/drama-review";
import { pollJob, readJson, type JobRow } from "@/lib/http";
import { originalSrc } from "@/lib/media-url";
import { motionOnlyPrompt } from "@/lib/still-motion-split";
import { COPY } from "@/lib/ugc-v3/studio";
import { MODELS, StoryForm, type Brief, type Library } from "./StoryForm";
import "./drama.css";

const stages: [DramaStage, string][] = [
  ["script", "Naskah"], ["assets", "Referensi"], ["board", "Storyboard"], ["review", "Cek & render"], ["export", "Hasil"],
];
const acts = { setup: "Situasi awal", rise: "Konflik", turn: "Titik balik", close: "Penutup" };
const kinds = { character: "Pemeran", scene: "Lokasi", prop: "Properti" };
const beatNames = ["Pembuka", "Konflik", "Petunjuk", "Titik balik", "Penutup"];

async function post<T>(url: string, body: object) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = await readJson<T & { error?: string }>(res);
  if (!res.ok) throw new Error(json.error || "Permintaan gagal.");
  return json;
}
const api = (body: object) => post<Drama>("/api/drama", body);

export default function ShortDramaPage() {
  const [data, setData] = useState<Library>();
  const [id, setId] = useState("");
  const [copy, setCopy] = useState<Drama>();
  const [draft, setDraft] = useState<Drama>();
  const [epIndex, setEpIndex] = useState(0);
  const [beatIndex, setBeatIndex] = useState(0);
  const [history, setHistory] = useState(false);
  const [preview, setPreview] = useState<{ name: string; photos: string[] }>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [fromFactory, setFromFactory] = useState(false);
  const saved = data?.dramas.find((d) => d.id === id);
  const open = draft || saved;
  const ep = open?.episodes[epIndex];
  const beats = open?.shots.filter((s) => s.episodeIndex === ep?.index) || [];
  const shot = beats[beatIndex];
  const stage = open?.stage ?? "script";
  const step = stages.findIndex(([key]) => key === stage);
  const inputs = open && ep ? episodeInputs(open, ep) : null;
  const checks = open && ep ? reviewReport(open, ep.index).filter((r) => !r.ok) : [];
  const holds = open && ep ? [...new Set([...holdReasons(open, ep.index), ...checks.filter((r) => r.hard).map((r) => r.text)])] : [];
  const clips = open?.episodes.filter((e) => e.videoUrl).length || 0;
  const sku = open?.story?.product;
  const locked = !!busy;
  const backProduct = open?.story?.productId || (typeof window === "undefined" ? "" : new URLSearchParams(location.search).get("product"));
  const factoryUrl = "/create/ugc" + (backProduct ? "?product=" + encodeURIComponent(backProduct) : "");

  useEffect(() => {
    const abort = new AbortController();
    fetch("/api/drama", { signal: abort.signal }).then(async (res) => {
      const result = await readJson<Library>(res);
      if (!res.ok) throw new Error("Gagal memuat proyek.");
      if (abort.signal.aborted) return;
      const params = new URLSearchParams(location.search);
      setFromFactory(params.get("from") === "factory");
      setData(result);
      const project = result.dramas.find((d) => d.id === params.get("project"));
      if (project) setId(project.id);
    }).catch((err) => { if (!abort.signal.aborted) setError(err.message); });
    return () => abort.abort();
  }, []);

  useEffect(() => {
    if (!draft && !locked) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = true; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [draft, locked]);

  function update(row: Drama) {
    setData((prev) => prev && ({ ...prev, dramas: [row, ...prev.dramas.filter((d) => d.id !== row.id)] }));
    setDraft(undefined);
  }

  async function persist() {
    if (!draft) return;
    if (!ep) {
      update(await api({ action: "rename", id, title: draft.title }));
      return;
    }
    let next = await api({ action: "save-board", id, title: draft.title, hook: draft.hook, logline: draft.logline,
      acts: draft.acts, episode: ep, shots: beats });
    for (const asset of draft.assets) {
      if (asset.prompt !== saved?.assets.find((a) => a.id === asset.id)?.prompt) {
        next = await api({ action: "save-asset", id, assetId: asset.id, prompt: asset.prompt });
      }
    }
    update(next);
  }

  async function run(label: string, fn: () => Promise<void>, saveFirst = true) {
    if (busy) return false;
    setBusy(label); setError("");
    try {
      if (saveFirst) await persist();
      await fn();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Perubahan gagal disimpan.");
      document.querySelector("main")?.scrollTo(0, 0);
      return false;
    } finally { setBusy(""); }
  }

  function switchProject(project?: Drama, source?: Drama) {
    setId(project?.id || ""); setDraft(undefined); setCopy(source); setEpIndex(0); setBeatIndex(0); setHistory(false);
    const url = new URL(location.href);
    if (project) url.searchParams.set("project", project.id);
    else url.searchParams.delete("project");
    window.history.replaceState(window.history.state, "", url.pathname + url.search);
    document.querySelector("main")?.scrollTo(0, 0);
  }

  function create(brief: Brief) {
    return run("Menyusun naskah dan storyboard…", async () => {
      const row = await api({ action: "create", ...brief });
      update(row); switchProject(row);
    });
  }

  function go(next: DramaStage) {
    if (!open || next === stage) return;
    void run("Menyimpan…", async () => {
      update(await api({ action: "stage", id, stage: next }));
      document.querySelector("main")?.scrollTo(0, 0);
    });
  }

  function editEpisode(patch: Partial<DramaEpisode>) {
    if (!open || !ep) return;
    setDraft({ ...open, episodes: open.episodes.map((e) => e.id === ep.id ? { ...e, ...patch } : e) });
  }

  function editShot(beat: DramaShot, patch: Partial<DramaShot>) {
    if (!open) return;
    setDraft({ ...open, shots: open.shots.map((s) => s.id === beat.id ? { ...s, ...patch } : s) });
  }

  function still(shotId: string) {
    void run("Membuat gambar…", async () => update(await api({ action: "still", id, shotId })));
  }

  async function clip(beat?: DramaShot) {
    if (!open || !ep || !inputs || held || (beat && !beat.stillUrl)) return;
    const model = open.videoModel || MODELS[0][0];
    const last = beat && beats.find((s) => s.index === beat.index - 1);
    const previous = beat ? last?.videoUrl : inputs.previous;
    const extend = model === "seedance-2-5" && Boolean(previous);
    const request = {
      dramaId: id, characterId: open.characterId, aspect: "9:16", engineId: extend ? "seedance-2-5-extend" : model,
      imageUrl: beat ? beat.stillUrl : inputs.refs[0]?.url,
      extraUrls: beat ? [] : inputs.refs.slice(1).map((r) => r.url),
      durationSec: beat ? beat.durationSec : 15, motionUrl: extend ? previous : undefined,
      prompt: beat ? [motionOnlyPrompt(beat.videoPrompt, true), spokenLines([beat])].filter(Boolean).join("\n") : inputs.prompt,
    };
    const what = beat ? "adegan" : "episode";
    if (!window.confirm("Render " + what + " dengan " + model + "? Referensi dan naskah dikirim ke penyedia video. Biaya model berlaku." +
      (extend ? " Klip sebelumnya akan diunggah ke hosting sementara untuk disambung." : ""))) return;
    await run("Merender " + what + "…", async () => {
      const job = await post<JobRow>("/api/jobs/motion", request);
      const done = job.status === "completed" || job.status === "failed" ? job : await pollJob(job.id);
      if (done.status !== "completed" || !done.mediaUrl) throw new Error(done.error || "Klip belum tersedia.");
      const result = await api({ action: beat ? "link" : "link-episode", id, shotId: beat?.id, episodeId: ep.id, videoUrl: done.mediaUrl, videoJobId: done.id });
      update(result);
    });
  }

  const held = holds.length > 0;
  return <div className="sd-root">
    <header className="sd-row sd-header">
      <div>
        {fromFactory && <Link href={factoryUrl} className="sd-link"><ArrowLeft size={14} />UGC Factory</Link>}
        <h1>Short Drama</h1>
      </div>
      <div className="sd-actions">
        <button className="sd-outline" disabled={locked || !data} onClick={() => setHistory(true)}><FolderOpen size={16} />Proyek ({data?.dramas.length ?? 0})</button>
        {open && <button className="sd-primary" disabled={locked} onClick={() => void run("Menyimpan…", async () => switchProject())}><Plus size={15} />Cerita baru</button>}
      </div>
    </header>
    {error && <div className="sd-error" role="alert">{error} {!data && <button onClick={() => location.reload()}>Coba lagi</button>}</div>}
    {busy && <p className="sd-busy" role="status">{busy}</p>}
    {!data && !error && <div className="sd-box animate-pulse">Memuat proyek…</div>}
    {data && !open && <StoryForm key={copy?.id || "new"} data={data} source={copy} busy={locked} submit={create} cancel={() => switchProject(copy)} />}
    {history && data && <CatalogDialog title="Proyek Short Drama" onClose={() => setHistory(false)}>
      {!data.dramas.length && <p>Belum ada proyek. Susun naskah pertama untuk menyimpannya di sini.</p>}
      {data.dramas.map((row) => <button className="sd-history" key={row.id} disabled={locked} onClick={() => {
        setHistory(false); void run("Membuka proyek…", async () => switchProject(row));
      }}>
        <Film size={17} /><span><b>{row.title}</b><small>{row.episodes.length} episode · {row.episodes.filter((e) => e.videoUrl).length} klip · {row.story?.market || row.style}</small></span><ArrowRight size={15} />
      </button>)}
    </CatalogDialog>}
    {preview && <CatalogDialog title={preview.name} onClose={() => setPreview(undefined)}><Gallery item={preview} index={0} onChange={() => {}} /></CatalogDialog>}
    {open && <fieldset className="sd-project" disabled={locked}>
      <section className="sd-box sd-overview">
        <div className="sd-row">
          <div className="sd-identity">
            {sku?.image && <button aria-label="Lihat produk" onClick={() => setPreview({ name: sku.name, photos: [sku.image] })}><CatalogImage name={sku.name} src={sku.image} size={140} /></button>}
            <div>
              <input aria-label="Judul seri" value={open.title} onChange={(e) => setDraft({ ...open, title: e.target.value })} />
              <small>{[open.story?.genre, open.story?.market, open.characterName, open.episodes.length + " episode", open.episodes.length * 15 + " detik"].filter(Boolean).join(" · ")}</small>
              {open.story && sku && <small>{sku.name} · {ROLES[open.story.role]}</small>}
            </div>
          </div>
          <div className="sd-actions">
            <button className="sd-link" onClick={() => void run("Menyimpan…", async () => switchProject(undefined, open))}><PencilLine size={15} />Buat versi baru</button>
            <button className="sd-outline" disabled={!draft} onClick={() => void run("Menyimpan…", async () => {})}>
              {draft ? <><Save size={15} />Simpan</> : <><Check size={15} />Tersimpan</>}
            </button>
          </div>
        </div>
        <nav className="sd-progress" aria-label="Tahap produksi">{stages.map(([key, label], i) =>
          <button key={key} aria-current={stage === key ? "step" : undefined} disabled={!ep && i > 0} onClick={() => go(key)}>
            <span>{i + 1}</span>{label}
          </button>)}</nav>
      </section>
      {ep && open.episodes.length > 1 && stage !== "export" && <div className="sd-choices">
        {open.episodes.map((row, i) => <button key={row.id} aria-pressed={epIndex === i} onClick={() => void run("Menyimpan…", async () => { setEpIndex(i); setBeatIndex(0); })}>
          Ep. {i + 1}{row.videoUrl && <Check size={14} />}
        </button>)}
      </div>}
      {stage === "script" && <section className="sd-box sd-form">
        <h2><BookOpen size={18} />Alur cerita</h2>
        <label>Inti cerita<textarea rows={2} value={open.logline} onChange={(e) => setDraft({ ...open, logline: e.target.value })} /></label>
        <label>Pertanyaan pembuka<input value={open.hook} onChange={(e) => setDraft({ ...open, hook: e.target.value })} /></label>
        <div className="sd-acts">{(Object.keys(acts) as (keyof Drama["acts"])[]).map((key) =>
          <label key={key}>{acts[key]}<textarea rows={3} value={open.acts[key]} onChange={(e) => setDraft({ ...open, acts: { ...open.acts, [key]: e.target.value } })} /></label>)}</div>
        <details><summary>Premis asli</summary><p className="whitespace-pre-wrap">{open.script}</p></details>
        {ep ? <>
          <h2 className="sd-divider"><Clapperboard size={17} />Ep. {epIndex + 1} · {ep.title}</h2>
          {beats.map((beat, i) => <div key={beat.id} className="sd-line">
            <div><b>{i * 3}–{(i + 1) * 3} dtk</b><small>{beatNames[i]}</small></div>
            <div><p>{beat.summary || beat.title}</p>
              <input aria-label={"Dialog " + (i + 1)} placeholder="Nama tokoh dan dialog, atau kosongkan untuk hening" value={beat.dialogue} onChange={(e) => editShot(beat, { dialogue: e.target.value })} /></div>
          </div>)}
          <label>Penutup episode<input value={ep.hook} onChange={(e) => editEpisode({ hook: e.target.value })} /></label>
        </> : <p>Naskah ini belum punya storyboard. Pilih “Buat versi baru” untuk menyusun ulang.</p>}
      </section>}
      {stage === "assets" && <div className="sd-assets">
        {open.assets.map((a) => {
          const catalogPhoto = a.code === "P01" && sku?.image;
          return <div className="sd-box sd-form" key={a.id}>
            <div><small>{a.code} · {kinds[a.kind]}</small><h2>{a.name}</h2><p>{a.role}</p></div>
            <button className="sd-plate" disabled={!a.imageUrl} onClick={() => a.imageUrl && setPreview({ name: a.name, photos: [a.imageUrl] })}>
              <CatalogImage name={a.name} src={a.imageUrl} size={480} /></button>
            {catalogPhoto ? <p className="sd-note">Foto utama dari katalog saat naskah dibuat.</p> : <>
              {a.lock && <small>{a.lock}</small>}
              <details><summary>Arahan gambar</summary><textarea rows={5} aria-label={"Arahan " + a.name} value={a.prompt} onChange={(e) => setDraft({ ...open,
                assets: open.assets.map((item) => item.id === a.id ? { ...item, prompt: e.target.value } : item) })} /></details>
              <button className="sd-outline" onClick={() => void run("Membuat referensi…", async () => update(await api({ action: "asset-still", id, assetId: a.id })))}>
                <Photo size={15} />{a.imageUrl ? "Buat ulang" : "Buat gambar"}
              </button>
            </>}
          </div>;
        })}
        {!open.assets.length && <p>Belum ada referensi. Buat gambar pembuka di Storyboard.</p>}
      </div>}
      {stage === "board" && ep && <section className="sd-box sd-form">
        <div className="sd-row"><h2><Film size={17} />{ep.title}</h2><small>9:16 · 15 detik</small></div>
        <div className="sd-cuts">{beats.map((beat, i) => <button key={beat.id} aria-pressed={beat.id === shot?.id} onClick={() => setBeatIndex(i)}>
          <div>{beat.stillUrl ? <CatalogImage src={beat.stillUrl} name={beat.title} /> : <span>{String(i + 1).padStart(2,"0")}</span>}</div>
          <b>{beat.title}</b><small>{i * 3}–{(i + 1) * 3}s · {beat.framing}{beat.videoUrl ? " · Klip" : ""}</small>
        </button>)}</div>
        {shot && <>
          <div className="sd-two">
            <label>Nama adegan<input value={shot.title} onChange={(e) => editShot(shot, { title: e.target.value })} /></label>
            <label>Dialog<input value={shot.dialogue} placeholder="Tanpa dialog" onChange={(e) => editShot(shot, { dialogue: e.target.value })} /></label>
          </div>
          <label>Arahan gambar<textarea value={shot.imagePrompt} rows={3} onChange={(e) => editShot(shot, { imagePrompt: e.target.value })} /></label>
          <details><summary>Detail kamera & klip per adegan</summary>
            <div className="sd-two">
              <label>Framing<select value={shot.framing} onChange={(e) => editShot(shot, { framing: e.target.value as DramaShot["framing"] })}>{["ECU", "CU", "MCU", "MS", "WS"].map((v) => <option key={v}>{v}</option>)}</select></label>
              <label>Kamera<input value={shot.camera} onChange={(e) => editShot(shot, { camera: e.target.value })} /></label>
              <label>Lokasi<input value={shot.location} onChange={(e) => editShot(shot, { location: e.target.value })} /></label>
              <label>Kostum<input value={shot.wardrobe} onChange={(e) => editShot(shot, { wardrobe: e.target.value })} /></label>
            </div>
            <label>Ringkasan<input value={shot.summary} onChange={(e) => editShot(shot, { summary: e.target.value })} /></label>
            <label>Gerak untuk klip adegan<textarea value={shot.videoPrompt} onChange={(e) => editShot(shot, { videoPrompt: e.target.value })} /></label>
            <button className="sd-outline" disabled={!shot.stillUrl || held} onClick={() => void clip(shot)}>Render adegan ini</button>
            {shot.videoUrl && <video src={shot.videoUrl} controls />}
          </details>
          <div className="sd-actions">
            <button className="sd-outline" onClick={() => still(shot.id)}><Photo size={16} />{beatIndex === 0 ? "Buat gambar pembuka" : "Buat gambar adegan " + (beatIndex + 1)}</button>
            {shot.stillUrl && <button className="sd-link" onClick={() => setPreview({ name: shot.title, photos: [shot.stillUrl!] })}>Perbesar gambar</button>}
          </div>
        </>}
        <h2 className="sd-divider">Arahan satu episode</h2>
        <label>Urutan aksi untuk video 15 detik<textarea rows={6} value={ep.timeline} onChange={(e) => editEpisode({ timeline: e.target.value })} /></label>
        <label>Skenario<textarea rows={5} value={ep.screenplay} onChange={(e) => editEpisode({ screenplay: e.target.value })} /></label>
        <div className="sd-two">
          <label>Posisi awal<textarea value={ep.blocking} onChange={(e) => editEpisode({ blocking: e.target.value })} /></label>
          <label>Gambar penutup<textarea value={ep.tail} onChange={(e) => editEpisode({ tail: e.target.value })} /></label>
        </div>
        <label>Efek suara<input value={ep.sound} onChange={(e) => editEpisode({ sound: e.target.value })} /></label>
      </section>}
      {stage === "review" && ep && inputs && <section className="sd-box sd-form">
        <h2><Play size={17} />Ep. {epIndex + 1} · {ep.title}</h2>
        <label>Model video<select value={open.videoModel} onChange={(e) => void run("Mengganti model…", async () => update(await api({ action: "model", id, videoModel: e.target.value })))}>
          {MODELS.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </select></label>
        <p className="sd-note">{open.videoModel?.startsWith("seedance") ? "Seedance memakai referensi dan menyambung klip sebelumnya untuk episode lanjutan." :
          open.videoModel?.startsWith("wan-") ? "Wan memakai gambar pembuka dan referensi yang tersedia." : "Model ini hanya memakai gambar pembuka."}</p>
        {!!inputs.refs.length && <div className="sd-refs">{inputs.refs.map((ref) =>
          <button key={ref.code} onClick={() => setPreview({ name: ref.name, photos: [ref.url] })}>
            <CatalogImage src={ref.url} name={ref.name} size={160} eager /><small>{ref.code}</small>
          </button>)}</div>}
        <div className="sd-two">
          <div><b>Urutan aksi</b><p className="whitespace-pre-line">{ep.timeline}</p></div>
          <div><b>Dialog</b><p className="whitespace-pre-line">{spokenLines(beats) || "Tanpa dialog"}</p></div>
        </div>
        {held && <div className="sd-error"><b>Periksa naskah dan storyboard</b>{holds.map((h) => <p key={h}>{h}</p>)}</div>}
        {inputs.missing && <p className="sd-note">{inputs.missing}</p>}
        <details><summary>Prompt video</summary><p className="whitespace-pre-wrap">{inputs.prompt}</p></details>
        {checks.some((r) => !r.hard) && <details><summary>Catatan tambahan</summary>{checks.filter((r) => !r.hard).map((r) => <p key={r.id}>{r.text}</p>)}</details>}
        <div className="sd-actions">
          {inputs.missing && !(inputs.extend && !inputs.previous) && <button className="sd-outline" onClick={() => go("board")}>Ke storyboard</button>}
          <button className="sd-primary" disabled={held || !!inputs.missing} onClick={() => void clip()}><Play size={15} />{ep.videoUrl ? "Render ulang" : "Render episode " + (epIndex + 1)}</button>
          <small>{clips}/{open.episodes.length} klip selesai</small>
        </div>
        {ep.videoUrl && <video src={ep.videoUrl} controls />}
      </section>}
      {stage === "export" && <section className="sd-box sd-form">
        <h2><Download size={17} />Hasil produksi</h2>
        <div className="sd-assets">{open.episodes.map((row, index) => <div className="sd-form" key={row.id}>
          <b>Ep. {index + 1} · {row.title}</b>
          {row.videoUrl ? <><video controls src={row.videoUrl} /><a className="sd-link" download href={originalSrc(row.videoUrl, true)}><Download size={15} />Unduh episode</a></> :
            <button className="sd-outline" onClick={() => { setEpIndex(index); setBeatIndex(0); go("review"); }}>Cek sebelum render</button>}
        </div>)}</div>
        {open.episodes.length > 1 && <button className="sd-primary" disabled={clips !== open.episodes.length} onClick={() => void run("Menggabungkan episode…", async () => update(await api({ action: "stitch", id })))}>
          Gabungkan episode ({clips}/{open.episodes.length})</button>}
        {open.episodeUrl && <><video src={open.episodeUrl} controls /><a className="sd-link" href={originalSrc(open.episodeUrl, true)} download>Unduh seri</a></>}
        {open.story && sku && <div className="sd-note"><b>Keterangan unggahan</b><p>{COPY[open.story.locale].disclosure} {COPY[open.story.locale].ai}</p></div>}
      </section>}
      <div className="sd-row sd-bottom">
        {step > 0 ? <button className="sd-outline" onClick={() => go(stages[step - 1][0])}><ArrowLeft size={15} />{stages[step - 1][1]}</button> : <span />}
        {draft && <small>Perubahan akan disimpan saat pindah tahap.</small>}
        {ep && step < stages.length - 1 && <button className="sd-primary" onClick={() => go(stages[step + 1][0])}>{stages[step + 1][1]}<ArrowRight size={15} /></button>}
      </div>
    </fieldset>}
  </div>;
}
