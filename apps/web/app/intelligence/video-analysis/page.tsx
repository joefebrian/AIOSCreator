"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AudioLines, Check, ChevronLeft, ChevronRight, FileJson, FileText, Film, GalleryHorizontal,
  ListVideo, LoaderCircle, NotebookPen, Pause, Play, RefreshCw, ScanLine, Upload, X,
} from "lucide-react";
import {
  audioLabel, lenses, limits, maxBytes, ms, time, type AnalysisResult, type Lens, type Review,
} from "@/lib/video-analysis";
import { lensKeys, manifest, restoreNotes, videoMarkdown } from "@/lib/video-analysis/export";
import { storyboard } from "./storyboard";
import s from "./video-analysis.module.css";

function download(name: string, blob: Blob) {
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 30000);
}

type Source = { file: File; url: string };

export default function AnalysisPage() {
  const [source, setSource] = useState<Source>();
  const [data, setData] = useState<AnalysisResult>();
  const [pending, setPending] = useState(false);
  const [over, setOver] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const task = useRef<AbortController | null>(null);

  useEffect(() => () => {
    task.current?.abort();
    if (source) URL.revokeObjectURL(source.url);
  }, [source]);

  function choose(file?: File) {
    if (!file || pending) return;
    if (file.size > maxBytes || !file.size || !/\.(mp4|mov|webm)$/i.test(file.name)) {
      setError("Pilih MP4, MOV, atau WebM hingga " + limits.mib + " MB.");
      return;
    }
    setError("");
    setSource({ file, url: URL.createObjectURL(file) });
  }

  async function analyze(file: File) {
    const controller = new AbortController();
    task.current = controller;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/video-analysis", {
        method: "POST", body: file, signal: controller.signal, headers: { "Content-Type": "application/octet-stream" },
      });
      const result = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) setError(result.error || "Analisis gagal. Coba potongan lebih pendek.");
      else setData(result);
    } catch {
      if (!controller.signal.aborted) setError("Koneksi ke AIOS terputus. Coba lagi.");
    } finally {
      if (task.current === controller) {
        task.current = null;
        setPending(false);
      }
    }
  }

  return <div className={s.page} lang="id">
    {data && source ? <Workspace data={data} source={source} reset={() => { setSource(undefined); setData(undefined); }} /> : <>
      <div className={s.header}><h1>Video Analysis</h1></div>
      <section className={s.empty}>
        <h2>Bedah video per shot</h2>
        <p>Tinjau perpindahan gambar, ritme, dan jeda audio dalam satu timeline.</p>
        <input ref={input} hidden type="file" accept=".mp4,.mov,.webm" aria-label="File video"
          onChange={e => { choose(e.target.files?.[0]); e.target.value = ""; }} />
        <div data-over={over} className={s.drop}
          onDragOver={e => { e.preventDefault(); if (!pending) setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={e => { e.preventDefault(); setOver(false); choose(e.dataTransfer.files[0]); }}>
          {source ? <>
            <video controls playsInline src={source.url} aria-label="Pratinjau video" />
            <strong>{source.file.name}</strong>
            <span>{(source.file.size / 1024 / 1024).toFixed(1)} MB</span>
            <div className={s.actions}>
              {pending ? <>
                <span role="status"><LoaderCircle className={s.spin} size={18} /> Menganalisis video…</span>
                <button className={s.btn} onClick={() => task.current?.abort()}><X /> Batalkan</button>
              </> : <>
                <button className={s.btn} onClick={() => input.current?.click()}>Ganti video</button>
                <button className={s.primary} onClick={() => analyze(source.file)}><ScanLine /> Analisis video</button>
              </>}
            </div>
          </> : <>
            <div className={s.art} aria-hidden="true"><Film /><ScanLine /><Film /></div>
            <strong>Tarik video ke sini</strong>
            <span>MP4, MOV, WebM · Maks. {limits.mib} MB · 2 menit</span>
            <button className={s.primary} onClick={() => input.current?.click()}><Upload /> Pilih video</button>
          </>}
        </div>
        {error && <div className={s.error} role="alert">{error}</div>}
        <p className={s.hint}>AIOS memproses file sementara di server sendiri. Tidak memakai kredit AI.</p>
      </section>
    </>}
  </div>;
}

function Workspace({ source, data, reset }: { source: Source; data: AnalysisResult; reset: () => void }) {
  const { report: r, thumbnails } = data;
  const { durationSec: duration, width, height, fps } = r.source;
  const [lens, setLens] = useState<Lens>("research");
  const [review, setReview] = useState<Review>({});
  const [now, setNow] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);
  const [sheet, setSheet] = useState<number>();
  const [restoreError, setRestoreError] = useState(false);
  const importFile = useRef<HTMLInputElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const stopAt = useRef<number | null>(null);
  const index = Math.max(0, r.shots.findIndex(x => now < x.endSec || x.endSec === duration));
  const current = r.shots[index];
  const sheetIndex = sheet ?? Math.floor(index / 16);
  const notes = review[current.id] || { observation: "", ideas: {} };
  const hasNotes = Object.keys(review).length > 0;
  const pages = Math.ceil(r.shots.length / 16);

  useEffect(() => {
    if (!hasNotes) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = true; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasNotes]);

  useEffect(() => {
    const scroll = list.current;
    const row = scroll?.children[index] as HTMLElement | undefined;
    if (!scroll || !row) return;
    function reveal() {
      if (!scroll || !row) return;
      const top = row.offsetTop;
      if (top < scroll.scrollTop || top + row.offsetHeight > scroll.scrollTop + scroll.clientHeight)
        scroll.scrollTop = Math.max(0, top - scroll.clientHeight / 3);
    }
    reveal();
    const resize = new ResizeObserver(reveal);
    resize.observe(scroll);
    return () => resize.disconnect();
  }, [index]);

  const jump = useCallback((t: number) => {
    stopAt.current = null;
    const video = player.current;
    if (video && !videoFailed) {
      video.pause();
      video.currentTime = t;
    }
    setNow(t);
    setSheet(undefined);
  }, [videoFailed]);

  function playShot() {
    const video = player.current;
    if (!video) return;
    if (playing) { video.pause(); return; }
    jump(current.startSec);
    stopAt.current = current.endSec;
    void video.play().catch(e => { if (e.name !== "AbortError") setVideoFailed(true); });
  }

  useEffect(() => {
    if (!playing) return;
    const video = player.current;
    if (!video) return;
    let frame: number;
    function tick() {
      if (!video) return;
      const end = stopAt.current;
      if (end !== null && video.currentTime >= end) {
        jump(Math.max(0, end - 0.001));
        return;
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, jump]);

  function update(text: string, idea = false) {
    const next = { ...review };
    const row = idea ? { ...notes, ideas: { ...notes.ideas, [lens]: text } } : { ...notes, observation: text };
    if (!row.observation && !Object.values(row.ideas).some(Boolean)) delete next[current.id];
    else next[current.id] = row;
    setReview(next);
  }

  async function loadNotes(file?: File) {
    if (!file) return;
    setRestoreError(false);
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error("Too large");
      const next = restoreNotes(r, await file.text());
      if (!hasNotes || window.confirm("Ganti semua catatan saat ini dengan catatan dari JSON?")) setReview(next);
    } catch { setRestoreError(true); }
  }

  async function saveSheet() {
    setExportError(false);
    setExporting(true);
    try { download("storyboard-" + (sheetIndex + 1) + ".jpg", await storyboard(data, sheetIndex)); }
    catch { setExportError(true); }
    finally { setExporting(false); }
  }

  return <>
    <header className={s.header}>
      <h1>Video Analysis</h1>
      <div className={s.actions}>
        <button className={s.btn} onClick={() => {
          if (!hasNotes || window.confirm("Catatan hanya ada di halaman ini. Tetap ganti video?")) reset();
        }}><RefreshCw /> Ganti video</button>
        <button className={s.btn} onClick={() => download("VIDEO.md", new Blob([videoMarkdown(r, review)], { type: "text/markdown" }))}><FileText /> VIDEO.md</button>
        <button className={s.primary} onClick={() => download("shots_manifest.json",
          new Blob([JSON.stringify(manifest(r, review), null, 2)], { type: "application/json" }))}><FileJson /> Unduh JSON</button>
      </div>
    </header>
    <div className={s.layout}>
      <div className={s.left}>
        <section className={s.card}>
          <div className={s.file}>
            <div><Film size={17} /><h2 title={source.file.name}>{source.file.name}</h2></div>
            <span>{width} × {height}{fps && " · " + Math.round(fps * 10) / 10 + " fps"}</span>
          </div>
          <div className={s.screen}>
            {videoFailed ? <div className={s.fallback}>
              <div style={{ backgroundImage: "url(" + thumbnails[current.frames.reduce((a,b) => Math.abs(now-a) < Math.abs(now-b) ? a : b)] + ")" }} />
              <p>Pemutar tidak mendukung codec ini. Frame sampel tetap tersedia.</p>
            </div> :
            <video ref={player} playsInline controls src={source.url} aria-label="Video sumber"
              onError={() => setVideoFailed(true)}
              onPause={() => { setPlaying(false); stopAt.current = null; }}
              onPlay={() => setPlaying(true)}
              onTimeUpdate={e => setNow(Math.min(e.currentTarget.currentTime, (stopAt.current ?? duration) - 0.001))}
              onSeeking={e => {
                if (stopAt.current && e.currentTarget.currentTime >= stopAt.current) stopAt.current = null;
              }} />}
          </div>
          <div className={s.transport}>
            <div className={s.between}>
              <div className={s.actions}>
                <button className={s.step} disabled={!index} onClick={() => jump(r.shots[index - 1].startSec)} aria-label="Shot sebelumnya"><ChevronLeft /></button>
                <button className={s.play} disabled={videoFailed} onClick={playShot}>
                  {playing ? <Pause /> : <Play />} {playing ? "Jeda" : "Putar " + current.id}
                </button>
                <button className={s.step} disabled={index === r.shots.length - 1} onClick={() => jump(r.shots[index + 1].startSec)} aria-label="Shot berikutnya"><ChevronRight /></button>
              </div>
              <span className={s.clock}><b>{time(now)}</b> / {time(duration)}</span>
            </div>
            <div className={s.track}>
              {r.shots.map(x => <span key={x.id} data-current={x === current} style={{ flexGrow: x.endSec - x.startSec }} />)}
              <i style={{ left: (now / duration * 100) + "%" }} />
              <input aria-label="Posisi video" type="range" min={0} max={duration} step="0.001" value={now}
                onChange={e => jump(Number(e.target.value))} />
            </div>
            <div className={s.caption}>
              <span><AudioLines size={15} />{audioLabel(current, r.quiet)}</span>
              <span>{current.id} · {time(current.startSec)} – {time(current.endSec)}</span>
            </div>
            {!!r.quiet?.length && <details className={s.quiet}><summary>{r.quiet.length} jeda suara di video</summary>
              {r.quiet.map(q => <button key={q.startSec} onClick={() => jump(q.startSec)}>{time(q.startSec)} – {time(q.endSec)}</button>)}
            </details>}
          </div>
        </section>
        <section className={s.card + " " + s.notes}>
          <div className={s.between}>
            <h2><NotebookPen size={16} /> Catatan {current.id}</h2>
            <select value={lens} onChange={e => setLens(e.target.value as Lens)} aria-label="Tujuan adaptasi">
              {lensKeys.map(key => <option key={key} value={key}>{lenses[key].name}</option>)}
            </select>
          </div>
          <div className={s.fields}>
            <label>Yang terlihat dan terdengar
              <textarea maxLength={1600} rows={3} placeholder={lenses[lens].prompt} value={notes.observation} onFocus={() => player.current?.pause()} onChange={e => update(e.target.value)} />
            </label>
            <label>Ide untuk {lenses[lens].name}
              <textarea maxLength={1600} rows={3} placeholder={lenses[lens].idea} value={notes.ideas[lens] || ""} onFocus={() => player.current?.pause()} onChange={e => update(e.target.value, true)} />
            </label>
          </div>
          <div className={s.between}>
            <p>Simpan JSON sebelum keluar agar catatan bisa dibuka lagi.</p>
            <input hidden type="file" accept=".json" ref={importFile} aria-label="File catatan JSON"
              onChange={e => { void loadNotes(e.target.files?.[0]); e.target.value = ""; }} />
            <button className={s.restore} onClick={() => importFile.current?.click()}>Buka catatan JSON</button>
          </div>
          {restoreError && <div className={s.error} role="alert">Gunakan JSON dari video dan susunan shot yang sama.</div>}
        </section>
      </div>
      <section className={s.card + " " + s.shots}>
        <div className={s.heading}>
          <div className={s.between}>
            <h2><ListVideo size={19} /> {r.shots.length} shot</h2>
            <span>Rata-rata {(duration / r.shots.length).toFixed(2)} dtk</span>
          </div>
          <p>Perkiraan dari perubahan gambar. Klik frame untuk cek waktunya.</p>
        </div>
        <div className={s.list} ref={list} aria-label="Daftar shot">
          {r.shots.map(x => <div key={x.id} className={s.row} data-current={x.id === current.id}>
            <button className={s.label} onClick={() => jump(x.startSec)} aria-current={x === current ? "true" : undefined}>
              <b>{x.id} {review[x.id] && <Check size={14} aria-label="Ada catatan" />}</b>
              <span>{time(x.startSec)}</span><em>{ms(x.endSec - x.startSec)} dtk</em>
            </button>
            <div className={s.frames}>
              {x.frames.map(at => <button key={at} aria-label={"Lihat " + x.id + " di " + time(at)}
                title={time(at)} onClick={() => jump(at)} style={{ backgroundImage: "url(" + thumbnails[at] + ")" }} />)}
            </div>
          </div>)}
        </div>
        <div className={s.sheet}>
          {pages > 1 && <select value={sheetIndex} onChange={e => setSheet(Number(e.target.value))} aria-label="Shot di storyboard">
            {Array.from({length: pages}, (_, i) => <option key={i} value={i}>{r.shots[i * 16].id} – {r.shots[Math.min(r.shots.length, (i + 1) * 16) - 1].id}</option>)}
          </select>}
          <button onClick={saveSheet} className={s.btn} disabled={exporting}><GalleryHorizontal /> Unduh storyboard</button>
          {exportError && <span className={s.error} role="alert">Storyboard gagal dibuat. Coba lagi.</span>}
        </div>
      </section>
    </div>
  </>;
}
