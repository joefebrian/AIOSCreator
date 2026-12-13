"use client";

import { useEffect, useMemo, useState } from "react";
import { Btn, EmptyState, Pill, inputClass } from "@/components/ui";
import { claimWarning } from "@/lib/ugc-v3/carousel/claims";
import { presentSlide, type PeopleMode } from "@/lib/ugc-v3/carousel/people";

type Engine = { id: string; label?: string; usd: number; faceSim: number | null; note: string; recommendWhen: string; mode?: "cloud" | "local"; price?: string; license?: string; research?: boolean; enabled?: boolean; disabledReason?: string };
type OverlayBox = { text: string; x: number; y: number; w: number; size: number; style: string; align: "left" | "center" | "right"; emoji: string };
const DRAFT_KEY = "ugc-carousel-draft";

function readDraft(): { engineId?: string; peopleMode?: PeopleMode } {
  if (typeof window === "undefined") return {};
  try { return JSON.parse(localStorage.getItem(DRAFT_KEY) || "{}") as { engineId?: string; peopleMode?: PeopleMode }; } catch { return {}; }
}

function writeDraft(patch: { engineId?: string; peopleMode?: PeopleMode }) {
  const next = { ...readDraft(), ...patch };
  localStorage.setItem(DRAFT_KEY, JSON.stringify(next));
}
type Brand = { id: string; productId: string; name: string; category: string; audience: string; tone: string; market: string; register: string; claims: { id: string; text: string }[] };
type SlidePat = { index: number; role: string; imageType: string; faceVisible: boolean; personVisible: boolean; productVisible?: boolean; text: string };
type Starter = { id: string; name: string; why: string; aspect: "9:16" | "4:5"; slides: SlidePat[] };
type Hook = { id: string; mechanism: string; score: number; reason: string; adapted: string; faceVisible: boolean };
type CarouselSlide = { slide: number; role?: string; text?: string; alt?: string[]; model?: string; usd?: number };
type CarouselJob = { id: string; starterId: string; brandId: string; engineId?: string; reason?: string; slides: CarouselSlide[] };
type Product = { id: string; title: string; image: string };
type Person = { id: string; name: string };
type Take = { durationSec: number; pass: boolean };
type VideoJob = { id: string; skillId: string; spent: number; finalUrl?: string; takes?: Take[] };

const ADHISTI = "120ad4e4-cbcd-42b6-84ad-7de087b2b0d1";
const focus = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#652DFF]";
const VIDEO_STEPS = ["Sample", "Swap", "Script", "Plates", "Render", "Video"];
const CAROUSEL_STEPS = ["Sample", "DNA", "Brand & Produk", "Copy", "Gambar", "Export"];

function pad(n: number) {
  return String(n).padStart(2, "0");
}

export function UgcHome({ tab }: { tab: string }) {
  const carousel = tab === "carousel";
  const steps = carousel ? CAROUSEL_STEPS : VIDEO_STEPS;
  const [mode, setMode] = useState<"recreate" | "concept">(carousel ? "concept" : "recreate");
  const [step, setStep] = useState(carousel ? 0 : 5);
  const [loading, setLoading] = useState(true);
  const [spent, setSpent] = useState(0);
  const [starters, setStarters] = useState<Starter[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [engines, setEngines] = useState<Engine[]>([]);
  const [hooks, setHooks] = useState<Record<string, Hook[]>>({});
  const [jobs, setJobs] = useState<CarouselJob[]>([]);
  const [videos, setVideos] = useState<VideoJob[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [starterId, setStarterId] = useState("");
  const [brandId, setBrandId] = useState("");
  const [jobId, setJobId] = useState("");
  const [characterId, setCharacterId] = useState(ADHISTI);
  const [engineId, setEngineId] = useState("");
  const [peopleMode, setPeopleMode] = useState<PeopleMode>("face");
  const [editOpen, setEditOpen] = useState(false);
  const [box, setBox] = useState<OverlayBox | null>(null);
  const [undo, setUndo] = useState<OverlayBox[]>([]);
  const [undoAt, setUndoAt] = useState(-1);
  const [editWarn, setEditWarn] = useState("");
  const [editCost, setEditCost] = useState<number | null>(null);
  const [slideAt, setSlideAt] = useState(0);
  const [textOn, setTextOn] = useState(true);
  const [locked, setLocked] = useState(false);
  const [showHooks, setShowHooks] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setStep(carousel ? 0 : 5);
  }, [carousel]);

  useEffect(() => {
    let live = true;
    Promise.all([
      fetch("/api/ugc/carousel").then((res) => res.json()),
      fetch("/api/ugc/recreate").then((res) => res.json()),
    ]).then(([car, rec]) => {
      if (!live) return;
      setStarters(car.starters || []);
      setBrands(car.brands || []);
      setEngines(car.engines || []);
      setHooks(car.hooks || {});
      setJobs(car.jobs || []);
      setSpent(Number(car.spent) || 0);
      setVideos(rec.jobs || []);
      setProducts(rec.products || []);
      setPeople(rec.characters || []);
      const saved = readDraft();
      const enginesNow = (car.engines || []) as Engine[];
      if (saved.engineId && enginesNow.some((row) => row.id === saved.engineId && row.enabled !== false)) setEngineId(saved.engineId);
      if (saved.peopleMode) setPeopleMode(saved.peopleMode);
      const firstJob = (car.jobs || [])[0];
      if (firstJob) {
        setJobId(firstJob.id);
        setStarterId(firstJob.starterId);
        setBrandId(firstJob.brandId);
      } else {
        if ((car.brands || [])[0]) setBrandId(car.brands[0].id);
        const starter = (car.starters || []).find((row: Starter) => row.id === "daily_routine") || (car.starters || [])[0];
        if (starter) setStarterId(starter.id);
      }
    }).catch(() => setError("Halaman belum bisa memuat data.")).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, []);

  const starter = starters.find((row) => row.id === starterId) || null;
  const brand = brands.find((row) => row.id === brandId) || null;
  const product = products.find((row) => row.id === brand?.productId);
  const person = people.find((row) => row.id === characterId) || people[0];
  const preview = jobs.find((row) => row.id === jobId) || jobs.find((row) => row.starterId === starterId && row.brandId === brandId) || null;
  const frames: CarouselSlide[] = preview?.slides?.length ? preview.slides : (starter?.slides || []).map((row) => ({ slide: row.index, role: row.role, text: row.text }));
  const frame = frames[slideAt] || frames[0];
  const aspect = starter?.aspect || "9:16";
  const personSlides = (starter?.slides || []).some((row) => row.personVisible);
  const estimate = ((starter?.slides.length || 0) * (engines.find((row) => row.id === engineId)?.usd || 0));
  const hookRows = brand ? hooks[brand.id] || [] : [];
  const session = carousel ? spent : 0;

  const videoCards = useMemo(() => videos.filter((row) => row.finalUrl), [videos]);

  function chooseEngine(id: string) {
    setEngineId(id);
    writeDraft({ engineId: id });
  }

  function choosePeople(mode: PeopleMode) {
    setPeopleMode(mode);
    writeDraft({ peopleMode: mode });
  }

  function openEdit() {
    const text = frame?.text || "";
    const next: OverlayBox = { text, x: 0.08, y: 0.72, w: 0.8, size: 0.044, style: "white_box_black_text", align: "center", emoji: "" };
    setBox(next);
    setUndo([next]);
    setUndoAt(0);
    setEditWarn(claimWarning(text, brand?.claims ? [] : []));
    setEditOpen(true);
    if (step < 4) setStep(4);
  }

  function pushBox(next: OverlayBox) {
    const stack = undo.slice(0, undoAt + 1);
    stack.push(next);
    setUndo(stack);
    setUndoAt(stack.length - 1);
    setBox(next);
    setEditWarn(claimWarning(next.text));
  }

  function pickSlide(next: number) {
    if (!frames.length) return;
    setSlideAt((next + frames.length) % frames.length);
  }

  async function generate() {
    if (!engineId || !starter || !brand) return;
    const ok = window.confirm(`Generate ${starter.slides.length} slide, sekitar $${estimate.toFixed(2)}?`);
    if (!ok) return;
    setBusy(true);
    setError("");
    const res = await fetch("/api/ugc/carousel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ starterId: starter.id, brandId: brand.id, characterId, engineId, peopleMode }),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(json.error || "Generate gagal.");
      return;
    }
    setJobId(json.id);
    setSpent(Number(json.spent) || spent);
    setStep(5);
  }

  function paintInspector(radioName: string) {
    return (
    <div className="space-y-4 text-[13px] text-[#111827]">
      <div>
        <p className="text-[12px] text-[#6B7280]">Brand</p>
        <p className="font-semibold">{brand?.name || "—"}</p>
        <p className="text-[12px] text-[#6B7280]">{brand ? `${brand.tone} · ${brand.register}` : ""}</p>
      </div>
      <div className="flex items-center gap-3">
        {product?.image ? <img src={product.image} alt="" className="h-12 w-12 rounded-lg object-cover" /> : <div className="h-12 w-12 rounded-lg bg-[#F3F4F8]" />}
        <div>
          <p className="text-[12px] text-[#6B7280]">Product</p>
          <p className="font-semibold">{brand?.name || "—"}</p>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <img src={`/api/media/characters/${characterId}-headshot.png`} alt="" className="h-10 w-10 rounded-full object-cover" />
        <div>
          <p className="text-[12px] text-[#6B7280]">Creator</p>
          <p className="font-semibold">{person?.name || "Adhisti"}</p>
        </div>
      </div>
      {carousel ? (
        <fieldset>
          <legend className="text-[12px] text-[#6B7280]">Orang di slide</legend>
          <div className="mt-2 space-y-1">
            {([["face", "Dengan wajah"], ["hands", "Tangan saja"], ["none", "Tanpa orang"]] as const).map(([id, label]) => (
              <label key={id} className="flex items-center gap-2">
                <input type="radio" name={`${radioName}-people`} className={focus} checked={peopleMode === id} onChange={() => choosePeople(id)} />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      <label className="block text-[12px] text-[#6B7280]">Market / bahasa
        <input className={inputClass} readOnly value={brand ? `${brand.market} · Indonesia · ${brand.register}` : "ID"} />
      </label>
      {carousel ? (
        <fieldset>
          <legend className="text-[12px] text-[#6B7280]">Model gambar</legend>
          <div className="mt-2 space-y-2">
            {engines.map((engine) => {
              const want = personSlides ? "person" : "product";
              const recommend = engine.enabled !== false && (engine.recommendWhen === want || engine.recommendWhen === "both");
              const blocked = engine.enabled === false || engine.id.startsWith("seedream");
              const price = engine.mode === "local" ? "lokal · GPU · sekitar 1–2 menit" : `$${Number(engine.usd || 0).toFixed(3)} / gambar`;
              return (
                <label key={engine.id} className={`block cursor-pointer rounded-lg border p-2 ${engineId === engine.id ? "border-[#652DFF]" : "border-[#E6E8EE]"} ${blocked ? "cursor-not-allowed opacity-60" : ""}`}>
                  <span className="flex items-center gap-2">
                    <input data-testid={`model-${engine.id}`} type="radio" name={radioName} className={focus} disabled={blocked} checked={engineId === engine.id} onChange={() => chooseEngine(engine.id)} />
                    <span className="whitespace-nowrap font-semibold">{engine.label || engine.id}</span>
                    {recommend ? <Pill tone="on">Rekomendasi</Pill> : null}
                    {engine.research ? <Pill tone="warn">Lisensi riset · cek sebelum iklan</Pill> : null}
                  </span>
                  <span className="mt-1 block text-[12px] text-[#6B7280]">{blocked ? (engine.disabledReason || "BytePlus menolak: butuh plan advanced atau premium.") : `${price} · ${engine.faceSim == null ? "wajah belum diukur" : `wajah ${engine.faceSim}`} · ${engine.note}`}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ) : (
        <p className="text-[12px] text-[#6B7280]">Video parkir. Biaya video sesi ini $0.00.</p>
      )}
      <p>
        <button type="button" className={`rounded-md bg-[#FEF3C7] px-2 py-0.5 text-[12px] font-semibold text-[#92400E] ${focus}`} title="Listing dan foto toko belum dikonfirmasi sebagai SKU yang sama." onClick={() => setStep(2)}>SKU belum dikunci</button>
      </p>
    </div>
    );
  }

  return (
    <div className="min-w-0 px-4 py-4 md:px-6">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[24px] font-semibold leading-none text-[#111827]">UGC Factory</h1>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1 rounded-lg bg-[#F3F4F8] p-1 text-[13px]">
            <a href="/create/ugc" className={`rounded-md px-3 py-1 ${focus} ${carousel ? "text-[#374151]" : "bg-white font-semibold text-[#111827]"}`}>Video</a>
            <a href="/create/ugc?tab=carousel" className={`rounded-md px-3 py-1 ${focus} ${carousel ? "bg-white font-semibold text-[#111827]" : "text-[#374151]"}`}>Carousel</a>
          </div>
          <div className="flex gap-1 rounded-lg bg-[#F3F4F8] p-1 text-[13px]">
            <button type="button" className={`rounded-md px-3 py-1 ${focus} ${mode === "recreate" ? "bg-white font-semibold" : "text-[#374151]"}`} onClick={() => setMode("recreate")}>Recreate</button>
            <button type="button" className={`rounded-md px-3 py-1 ${focus} ${mode === "concept" ? "bg-white font-semibold" : "text-[#374151]"}`} onClick={() => setMode("concept")}>Concept</button>
          </div>
          <span className="rounded-full bg-[#F3F4F8] px-3 py-1 text-[13px] text-[#111827]">Biaya sesi ${session.toFixed(2)}</span>
        </div>
      </header>
      {loading ? (
        <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)_320px]">
          <div className="h-64 animate-pulse rounded-xl bg-[#F3F4F8]" />
          <div className="h-96 animate-pulse rounded-xl bg-[#F3F4F8]" />
          <div className="hidden h-64 animate-pulse rounded-xl bg-[#F3F4F8] lg:block" />
        </div>
      ) : (
        <>
          <div className="mb-3 flex gap-2 overflow-x-auto lg:hidden">
            {steps.map((label, index) => (
              <button key={label} type="button" className={`shrink-0 rounded-lg px-3 py-2 text-[13px] ${focus} ${step === index ? "bg-[#652DFF] text-white" : "bg-[#F3F4F8] text-[#111827]"}`} onClick={() => setStep(index)}>{label}</button>
            ))}
          </div>
          <div className="grid items-start gap-4 lg:grid-cols-[280px_minmax(0,1fr)_320px]">
            <nav className="hidden lg:block" aria-label="Langkah">
              <ol className="space-y-1">
                {steps.map((label, index) => (
                  <li key={label}>
                    <button type="button" className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-[14px] ${focus} ${step === index ? "bg-[#F3EEFF] font-semibold text-[#652DFF]" : "text-[#111827]"}`} onClick={() => setStep(index)}>
                      <span className="w-5 text-[12px]">{index + 1}</span>{label}
                    </button>
                  </li>
                ))}
              </ol>
            </nav>
            <main className="min-w-0 pb-32 lg:pb-0">
              {carousel ? <CarouselCanvas
                mode={mode}
                step={step}
                starter={starter}
                starters={starters}
                brands={brands}
                brand={brand}
                jobs={jobs}
                preview={preview}
                frames={frames}
                frame={frame}
                aspect={aspect}
                slideAt={slideAt}
                textOn={textOn}
                locked={locked}
                engineId={engineId}
                estimate={estimate}
                busy={busy}
                error={error}
                showHooks={showHooks}
                hookRows={hookRows}
                onStarter={(id) => { setStarterId(id); setSlideAt(0); setLocked(false); const hit = jobs.find((row) => row.starterId === id && row.brandId === brandId); if (hit) setJobId(hit.id); }}
                onBrand={(id) => { setBrandId(id); const hit = jobs.find((row) => row.starterId === starterId && row.brandId === id); if (hit) setJobId(hit.id); }}
                onJob={(id) => { setJobId(id); setSlideAt(0); const hit = jobs.find((row) => row.id === id); if (hit) { setStarterId(hit.starterId); setBrandId(hit.brandId); } }}
                onSlide={pickSlide}
                onEdit={openEdit}
                badge={(() => {
                  const source = starter?.slides.find((row) => row.index === frame?.slide);
                  if (!source) return "";
                  const mapped = presentSlide({ imageType: source.imageType, personVisible: source.personVisible, faceVisible: source.faceVisible, productVisible: Boolean(source.productVisible), scene: "" }, peopleMode);
                  return mapped.mappedFrom ? `diubah: ${mapped.mappedFrom} → ${peopleMode === "hands" ? "tangan" : "tanpa orang"}` : "";
                })()}
                onText={() => setTextOn((value) => !value)}
                onLock={() => setLocked(true)}
                onHooks={() => setShowHooks(true)}
                onGenerate={generate}
              /> : <VideoGallery jobs={videoCards} />}
              {carousel && editOpen && box ? (
                <div className="mt-4 rounded-xl border border-[#E6E8EE] bg-white p-4 text-[13px]">
                  <p className="font-semibold">Edit teks · biaya $0</p>
                  <textarea className={`${inputClass} mt-2`} rows={3} value={box.text} onChange={(event) => pushBox({ ...box, text: event.target.value })} />
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(frame?.alt || []).map((alt) => <button key={alt} type="button" className={`rounded-lg border px-2 py-1 ${focus}`} onClick={() => pushBox({ ...box, text: alt })}>{alt}</button>)}
                  </div>
                  <label className="mt-3 block text-[12px] text-[#6B7280]">Posisi vertikal
                    <input type="range" min={0.16} max={0.74} step={0.01} value={box.y} className="mt-1 w-full" onChange={(event) => {
                      const y = Number(event.target.value);
                      const snapped = Math.abs(y - 0.18) < 0.04 ? 0.18 : Math.abs(y - 0.42) < 0.04 ? 0.42 : Math.abs(y - 0.7) < 0.04 ? 0.7 : y;
                      pushBox({ ...box, y: snapped });
                    }} />
                  </label>
                  <p className="text-[12px] text-[#6B7280]">Safe zone 9:16: atas 14%, bawah 20%, kanan 12%. 4:5: bawah 8%.</p>
                  <label className="mt-2 block text-[12px] text-[#6B7280]">Ukuran
                    <input type="range" min={0.032} max={0.07} step={0.002} value={box.size} className="mt-1 w-full" onChange={(event) => pushBox({ ...box, size: Number(event.target.value) })} />
                  </label>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {["white_stroke", "white_box_black_text", "black_box_white_text", "notes_app", "plain_white"].map((style) => (
                      <button key={style} type="button" className={`rounded-lg border px-2 py-1 ${focus} ${box.style === style ? "border-[#652DFF]" : "border-[#E6E8EE]"}`} onClick={() => pushBox({ ...box, style })}>{style}</button>
                    ))}
                  </div>
                  <div className="mt-2 flex gap-2">
                    {(["left", "center", "right"] as const).map((align) => (
                      <button key={align} type="button" className={`rounded-lg border px-2 py-1 ${focus}`} onClick={() => pushBox({ ...box, align })}>{align}</button>
                    ))}
                  </div>
                  <label className="mt-2 block text-[12px] text-[#6B7280]">Emoji
                    <input className={inputClass} value={box.emoji} onChange={(event) => pushBox({ ...box, emoji: event.target.value })} />
                  </label>
                  {editWarn ? <p className="mt-2 rounded-md bg-[#FEF3C7] px-2 py-1 text-[12px] text-[#92400E]">{editWarn} Export tetap bisa, dicatat sebagai manual override.</p> : null}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Btn type="button" variant="ghost" onClick={() => { if (undoAt > 0) { setUndoAt(undoAt - 1); setBox(undo[undoAt - 1]); } }}>Undo</Btn>
                    <Btn type="button" variant="ghost" onClick={() => { if (undoAt < undo.length - 1) { setUndoAt(undoAt + 1); setBox(undo[undoAt + 1]); } }}>Redo</Btn>
                    <Btn type="button" onClick={async () => {
                      if (!preview || !box) return;
                      const res = await fetch("/api/ugc/carousel/overlay", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: preview.id, slide: frame?.slide, text: box.text, style: box.style, y: box.y, x: box.x, size: box.size, align: box.align, emoji: box.emoji, position: box.y < 0.3 ? "top" : box.y > 0.6 ? "bottom" : "center" }) });
                      const json = await res.json();
                      setEditCost(Number(json.usd) || 0);
                      setEditWarn(json.warning || "");
                    }}>Terapkan · $0</Btn>
                  </div>
                  {editCost != null ? <p className="mt-2 text-[12px] text-[#15803D]">Overlay di-render ulang. Biaya ${editCost.toFixed(2)}. Gambar tidak digenerate lagi.</p> : null}
                  {preview?.slides?.some((row) => row.model === "qwen-image-2.1") ? <p className="mt-2 text-[12px] text-[#92400E]">Ada slide dari Qwen Image 2.1. Lisensinya riset. Cek sebelum dipakai untuk iklan.</p> : null}
                </div>
              ) : null}
            </main>
            <aside className="relative z-10 hidden rounded-xl border border-[#E6E8EE] bg-white p-4 lg:block">{paintInspector("model-desktop")}</aside>
          </div>
          <details className="fixed inset-x-0 bottom-0 z-20 max-h-[50vh] overflow-y-auto border-t border-[#E6E8EE] bg-white px-4 py-3 lg:hidden">
            <summary className={`cursor-pointer text-[14px] font-semibold ${focus}`}>Inspector</summary>
            <div className="pt-3">{paintInspector("model-mobile")}</div>
          </details>
        </>
      )}
    </div>
  );
}

function VideoGallery({ jobs }: { jobs: VideoJob[] }) {
  if (!jobs.length) {
    return <EmptyState title="Belum ada video selesai." action={<Btn type="button" onClick={() => window.location.reload()}>Muat ulang</Btn>} />;
  }
  return (
    <div className="flex flex-wrap gap-4">
      {jobs.map((job) => {
        const seconds = job.takes?.length ? Math.max(...job.takes.map((take) => take.durationSec || 0)) : 0;
        const pass = Boolean(job.takes?.length && job.takes.every((take) => take.pass));
        return (
          <article key={job.id} className="w-[180px] overflow-hidden rounded-xl border border-[#E6E8EE] bg-white">
            <video src={job.finalUrl} muted preload="metadata" className="aspect-[9/16] w-full bg-[#111827] object-cover" />
            <div className="space-y-1 p-3 text-[13px]">
              <p className="font-semibold text-[#111827]">{job.skillId}</p>
              <p className="text-[#6B7280]">{seconds ? `${seconds}s` : "—"} · ${job.spent.toFixed(2)}</p>
              <Pill tone={pass ? "ready" : "warn"}>{pass ? "QC lolos" : "QC gagal"}</Pill>
              <a className={`mt-1 block text-[13px] font-semibold text-[#652DFF] ${focus}`} href={job.finalUrl} download>Download</a>
            </div>
          </article>
        );
      })}
    </div>
  );
}

function CarouselCanvas(props: {
  mode: "recreate" | "concept";
  step: number;
  starter: Starter | null;
  starters: Starter[];
  brands: Brand[];
  brand: Brand | null;
  jobs: CarouselJob[];
  preview: CarouselJob | null;
  frames: { slide: number; role?: string; text?: string; alt?: string[] }[];
  frame?: { slide: number; role?: string; text?: string; alt?: string[] };
  aspect: "9:16" | "4:5";
  slideAt: number;
  textOn: boolean;
  locked: boolean;
  engineId: string;
  estimate: number;
  busy: boolean;
  error: string;
  showHooks: boolean;
  hookRows: Hook[];
  onStarter: (id: string) => void;
  onBrand: (id: string) => void;
  onJob: (id: string) => void;
  onSlide: (n: number) => void;
  onText: () => void;
  onEdit: () => void;
  badge?: string;
  onLock: () => void;
  onHooks: () => void;
  onGenerate: () => void;
}) {
  const count = props.starter?.slides.length || props.frames.length || 0;
  const src = props.preview && props.frame
    ? `/api/media/ugc-v3/carousel/${props.preview.id}/${props.textOn ? `slides/${pad(props.frame.slide)}.png` : `raw-${props.frame.slide}.jpg`}`
    : "";
  return (
    <div className="space-y-4">
      {!props.starter ? (
        <EmptyState title="Pilih satu starter." action={<Btn type="button" onClick={() => props.starters[0] && props.onStarter(props.starters[0].id)}>Lihat starter</Btn>} />
      ) : (
        <div className="mx-auto w-[250px]">
          <button type="button" className={`relative block w-full overflow-hidden rounded-xl bg-[#111827] ${focus} ${props.aspect === "4:5" ? "aspect-[4/5]" : "aspect-[9/16]"}`} onClick={props.onEdit}>
            {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : (
              <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center text-white">
                <span className="text-[12px] uppercase tracking-wide text-white/70">{props.frame?.role || "slide"}</span>
                {props.textOn ? <p className="text-[14px] font-semibold">{props.frame?.text}</p> : null}
              </div>
            )}
            {props.badge ? <span className="absolute left-2 top-2 rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-semibold text-[#92400E]">{props.badge}</span> : null}
          </button>
          <div className="mt-2 flex items-center justify-center gap-2">
            <button type="button" aria-label="Slide sebelumnya" className={`rounded-full bg-white px-2 py-1 text-[14px] ${focus}`} onClick={() => props.onSlide(props.slideAt - 1)}>‹</button>
            {props.frames.map((row, index) => (
              <button key={row.slide} type="button" aria-label={`Slide ${row.slide}`} className={`h-2 w-2 rounded-full ${focus} ${index === props.slideAt ? "bg-[#652DFF]" : "bg-[#D1D5DB]"}`} onClick={() => props.onSlide(index)} />
            ))}
            <button type="button" aria-label="Slide berikutnya" className={`rounded-full bg-white px-2 py-1 text-[14px] ${focus}`} onClick={() => props.onSlide(props.slideAt + 1)}>›</button>
          </div>
          <button type="button" className={`mx-auto mt-2 block text-[13px] text-[#652DFF] ${focus}`} onClick={props.onText}>{props.textOn ? "Sembunyikan teks" : "Tampilkan teks"}</button>
        </div>
      )}
      {props.step === 0 ? (
        <div className="grid gap-2">
          {(props.mode === "concept" ? props.starters : props.jobs).length ? null : <EmptyState title="Belum ada sampel." action={<Btn type="button" onClick={() => props.starters[0] && props.onStarter(props.starters[0].id)}>Lihat starter</Btn>} />}
          {props.mode === "concept" ? props.starters.map((row) => (
            <button key={row.id} type="button" className={`rounded-xl border p-3 text-left ${focus} ${props.starter?.id === row.id ? "border-[#652DFF]" : "border-[#E6E8EE]"}`} onClick={() => props.onStarter(row.id)}>
              <span className="block text-[14px] font-semibold">{row.name}</span>
              <span className="mt-1 block text-[13px] text-[#6B7280]">{row.why}</span>
              <span className="mt-2 flex gap-1">{row.slides.slice(0, 4).map((slide) => <span key={slide.index} className="rounded-md bg-[#F3F4F8] px-2 py-1 text-[12px]">{slide.imageType}</span>)}</span>
            </button>
          )) : props.jobs.map((row) => (
            <button key={row.id} type="button" className={`rounded-xl border p-3 text-left text-[14px] ${focus} ${props.preview?.id === row.id ? "border-[#652DFF]" : "border-[#E6E8EE]"}`} onClick={() => props.onJob(row.id)}>
              <span className="font-semibold">{row.id}</span>
              <span className="mt-1 block text-[13px] text-[#6B7280]">{row.reason}</span>
            </button>
          ))}
        </div>
      ) : null}
      {props.step === 1 && props.starter ? (
        <div className="space-y-2">
          {props.starter.slides.map((slide) => (
            <div key={slide.index} className="flex items-start gap-3 rounded-xl border border-[#E6E8EE] p-3">
              <div className={`flex w-16 shrink-0 items-center justify-center rounded-lg bg-[#F3F4F8] text-[11px] text-[#6B7280] ${props.aspect === "4:5" ? "aspect-[4/5]" : "aspect-[9/16]"}`}>{slide.imageType}</div>
              <div className="min-w-0">
                <p className="text-[12px] text-[#6B7280]">{slide.role}</p>
                <p className="text-[14px]">{slide.text}</p>
              </div>
            </div>
          ))}
          <Btn type="button" variant={props.locked ? "ghost" : "primary"} onClick={props.onLock}>{props.locked ? "DNA terkunci" : "Kunci DNA"}</Btn>
        </div>
      ) : null}
      {props.step === 2 ? (
        <div className="space-y-2">
          {props.brands.map((row) => (
            <button key={row.id} type="button" className={`block w-full rounded-xl border p-3 text-left ${focus} ${props.brand?.id === row.id ? "border-[#652DFF]" : "border-[#E6E8EE]"}`} onClick={() => props.onBrand(row.id)}>
              <span className="text-[14px] font-semibold">{row.name}</span>
              <span className="mt-1 block text-[13px] text-[#6B7280]">{row.audience}</span>
              <span className="mt-1 block text-[12px] text-[#6B7280]">{row.claims.map((claim) => claim.text).join(" · ")}</span>
            </button>
          ))}
        </div>
      ) : null}
      {props.step === 3 ? (
        <div className="space-y-3">
          {props.frames.map((slide) => (
            <div key={slide.slide} className="rounded-xl border border-[#E6E8EE] p-3 text-[14px]">
              <p>{slide.text}</p>
              {slide.alt?.length ? <p className="mt-1 text-[13px] text-[#6B7280]">{slide.alt.join(" · ")}</p> : <p className="mt-1 text-[13px] text-[#6B7280]">Dua alternatif ikut saat generate.</p>}
            </div>
          ))}
          <Btn type="button" variant="ghost" onClick={props.onHooks}>Cari hook buat brand ini</Btn>
          {props.showHooks ? (
            <ul className="space-y-2">
              {props.hookRows.map((hook, index) => (
                <li key={hook.id} className="rounded-xl border border-[#E6E8EE] p-3 text-[13px]">
                  <p className="font-semibold">#{index + 1} · {hook.mechanism} · {hook.score}</p>
                  <p className="mt-1">{hook.adapted}</p>
                  <p className="mt-1 text-[#6B7280]">{hook.reason}</p>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {props.step === 4 ? (
        <div className="space-y-2">
          <Btn type="button" disabled={!props.engineId || props.busy || !count} title={props.engineId ? "" : "Pilih model gambar dulu"} onClick={props.onGenerate}>
            {props.busy ? "Menggambar…" : props.engineId ? `Generate ${count} slide · ~$${props.estimate.toFixed(2)}` : "Pilih model gambar dulu"}
          </Btn>
          {!props.engineId ? <p className="text-[13px] text-[#6B7280]">Radio model tetap bisa diklik. Yang mati cuma tombol ini, sampai ada model.</p> : null}
          {props.error ? <p className="text-[13px] text-[#92400E]">{props.error}</p> : null}
        </div>
      ) : null}
      {props.step === 5 && props.preview ? (
        <p className="text-[14px]">
          <a className={`font-semibold text-[#652DFF] ${focus}`} href={`/api/media/ugc-v3/carousel/${props.preview.id}/carousel.zip`}>Download zip</a>
          <a className={`ml-4 font-semibold text-[#652DFF] ${focus}`} href={`/api/media/ugc-v3/carousel/${props.preview.id}/post.txt`}>post.txt</a>
        </p>
      ) : null}
    </div>
  );
}
