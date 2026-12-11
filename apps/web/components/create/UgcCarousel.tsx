"use client";

import { useEffect, useMemo, useState } from "react";
import { Btn } from "@/components/ui";
import { CAROUSEL_MARKETS, COVER_ANGLES, type UgcCarouselDraft } from "@/lib/ugc-carousel";

type ProductRow = { id: string; title: string; thumb: string };
type MarketRow = { market: string; label: string; locale: string; ready: boolean; reason: string };
type ModelRow = { id: string; name: string; ready: boolean; cloud: boolean };
type Board = { products: ProductRow[]; draft: UgcCarouselDraft | null; markets?: MarketRow[]; models?: ModelRow[] };

const ROLE_LABEL: Record<string, string> = { cover: "Cover", point: "Point", close: "Close" };

function previewSrc(url: string, width: number) {
  if (!url.startsWith("/api/media/")) return url;
  const join = url.includes("?") ? "&" : "?";
  return `${url}${join}w=${width}`;
}

export function UgcCarousel() {
  const [board, setBoard] = useState<Board | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [lines, setLines] = useState<Record<string, string>>({});
  const [generating, setGenerating] = useState("");
  const [engineId, setEngineId] = useState("");

  useEffect(() => {
    void fetch("/api/ugc-carousel")
      .then((res) => res.json())
      .then((json: Board) => {
        setBoard(json);
        setLines(Object.fromEntries((json.draft?.slides || []).map((row) => [row.id, row.onImage])));
      })
      .catch(() => setError("The carousel list did not load."));
  }, []);

  useEffect(() => {
    const models = board?.models || [];
    if (!models.length) return;
    setEngineId((current) => {
      if (current && models.some((row) => row.id === current && row.ready)) return current;
      return models.find((row) => row.id === "qwen-image-2.1" && row.ready)?.id || models.find((row) => row.ready)?.id || "";
    });
  }, [board]);

  const products = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = board?.products || [];
    if (!q) return rows.slice(0, 40);
    return rows.filter((row) => row.title.toLowerCase().includes(q)).slice(0, 40);
  }, [board, query]);

  async function send(body: Record<string, string>) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/ugc-carousel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as Board & { error?: string };
      if (!res.ok) throw new Error(json.error || "Carousel failed.");
      setBoard(json);
      setLines(Object.fromEntries((json.draft?.slides || []).map((row) => [row.id, row.onImage])));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Carousel failed.");
    } finally {
      setBusy(false);
    }
  }

  const draft = board?.draft || null;
  const canGenerate = Boolean(draft && draft.angle === "problem-aware" && draft.approved && draft.market);

  return (
    <div>
      <p className="text-[11px] font-semibold tracking-[0.18em] text-[#652DFF]">UGC GENERATOR</p>
      <h1 className="mt-1 text-2xl font-black tracking-tight">UGC Carousel</h1>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#4B5563]">
        One catalog product becomes an unpublished 9:16 still list for one market. Problem-aware stills generate after the brief is approved. Nothing is posted.
      </p>
      <div className="mt-4 grid items-start gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
        <section className="rounded-xl border border-[#E5E7EB] bg-white p-3">
          <label className="block text-[12px] font-semibold text-[#111827]" htmlFor="carousel-product-search">
            Product
            <input
              id="carousel-product-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search the catalog"
              className="mt-2 h-8 w-full rounded-lg border border-[#E5E7EB] px-2 text-[12px] font-medium outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#652DFF]"
            />
          </label>
          <ul className="mt-2 max-h-[min(28rem,calc(100vh-14rem))] space-y-0.5 overflow-y-auto">
            {products.map((product) => {
              const active = draft?.productId === product.id;
              return (
                <li key={product.id}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void send({ op: "open", productId: product.id })}
                    className={`flex w-full min-w-0 items-center gap-2 rounded-lg px-1.5 py-1 text-left text-[12px] leading-snug focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#652DFF] ${active ? "bg-[#F3F0FF] font-semibold" : "hover:bg-[#F3F4F8]"}`}
                  >
                    {product.thumb ? <img src={previewSrc(product.thumb, 96)} alt="" className="h-9 w-9 shrink-0 rounded-md object-cover" /> : <span className="h-9 w-9 shrink-0 rounded-md bg-[#F3F4F8]" />}
                    <span className="line-clamp-2">{product.title}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
        <section className="min-w-0">
          {!draft ? <p className="text-sm text-[#4B5563]">Pick a product to draft the slides.</p> : null}
          {draft ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[12px] font-semibold text-[#6B7280]">Market</span>
                {(board?.markets || []).map((market) => (
                  <button
                    key={market.market}
                    type="button"
                    title={market.ready ? market.label : market.reason}
                    disabled={busy}
                    onClick={() => void send({ op: "market", productId: draft.productId, market: market.market })}
                    className={`rounded-full border px-3 py-1 text-[12px] font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#652DFF] ${draft.market === market.market ? "border-[#111827] bg-[#111827] text-white" : "border-[#E5E7EB] bg-white text-[#374151]"}`}
                    aria-pressed={draft.market === market.market}
                  >
                    {market.label}
                  </button>
                ))}
              </div>
              {!draft.market ? <p className="mt-2 text-[12px] font-semibold text-[#9A3412]">Pick a market. The still is set in that country.</p> : null}
              {draft.market ? (
                <p className="mt-2 text-[12px] text-[#4B5563]">
                  Stills are set in {CAROUSEL_MARKETS.find((market) => market.id === draft.market)?.place}. Listing lines stay the confirmed facts.
                </p>
              ) : null}
              {board?.markets?.find((market) => market.market === draft.market && !market.ready)?.reason ? (
                <p className="mt-1 text-[12px] text-[#9A3412]">{board.markets.find((market) => market.market === draft.market)?.reason}</p>
              ) : null}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-[12px] font-semibold text-[#6B7280]">Theme</span>
                {COVER_ANGLES.map((angle) => (
                  <button
                    key={angle.id}
                    type="button"
                    disabled={busy || !draft.slides.length}
                    onClick={() => void send({ op: "angle", productId: draft.productId, angle: angle.id })}
                    className={`rounded-full border px-3 py-1 text-[12px] font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#652DFF] ${draft.angle === angle.id ? "border-[#652DFF] bg-[#652DFF] text-white" : "border-[#E5E7EB] bg-white text-[#374151]"}`}
                    aria-pressed={draft.angle === angle.id}
                  >
                    {angle.label}
                  </button>
                ))}
                {canGenerate ? (
                  <label className="flex items-center gap-2 text-[12px] font-semibold text-[#6B7280]">
                    Model
                    <select
                      aria-label="Image model"
                      value={engineId}
                      onChange={(event) => setEngineId(event.target.value)}
                      className="h-8 max-w-[14rem] rounded-lg border border-[#E5E7EB] bg-white px-2 text-[12px] font-semibold text-[#111827] outline-none"
                    >
                      {(board?.models || []).map((model) => (
                        <option key={model.id} value={model.id} disabled={!model.ready}>
                          {model.name}
                          {model.ready ? (model.cloud ? " · Paid" : " · GPU") : " · need key"}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                <Btn type="button" disabled={busy || !draft.slides.length || draft.approved} onClick={() => void send({ op: "approve", productId: draft.productId })}>
                  {draft.approved ? "Brief approved" : "Approve brief"}
                </Btn>
              </div>
              {canGenerate ? (
                <p className="mt-2 text-[12px] text-[#4B5563]">Cover keeps the catalog photo and its line. Regenerate the other slides for a different scene.</p>
              ) : null}
              {draft.note ? <p className="mt-3 text-sm text-[#9A3412]">{draft.note}</p> : null}
              <div className="mt-3 grid grid-cols-2 gap-3 xl:grid-cols-5">
                {draft.slides.map((slide) => (
                  <article key={slide.id} className="flex min-w-0 flex-col rounded-xl border border-[#E5E7EB] bg-white p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">{ROLE_LABEL[slide.role] || slide.role}</p>
                    <div className="mx-auto mt-2 grid aspect-[9/16] w-[6.5rem] place-items-center overflow-hidden rounded-lg bg-[#F3F4F8] text-[11px] text-[#6B7280]">
                      {slide.imageUrl ? (
                        <img src={previewSrc(slide.imageUrl, 320)} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <span>{slide.stillPrompt ? "Ready" : "9:16"}</span>
                      )}
                    </div>
                    <label className="mt-3 block text-[12px] font-semibold" htmlFor={`line-${slide.id}`}>
                      On-image line
                      <textarea
                        id={`line-${slide.id}`}
                        value={lines[slide.id] ?? slide.onImage}
                        rows={3}
                        onChange={(event) => setLines((prev) => ({ ...prev, [slide.id]: event.target.value }))}
                        onBlur={() => {
                          const next = (lines[slide.id] ?? slide.onImage).replace(/\s+/g, " ").trim();
                          if (next !== slide.onImage) void send({ op: "line", productId: draft.productId, slideId: slide.id, onImage: next });
                        }}
                        className="mt-1 w-full resize-none rounded-lg border border-[#E5E7EB] px-2 py-1.5 text-[13px] font-medium leading-snug outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#652DFF]"
                      />
                    </label>
                    <p className="mt-1 text-[11px] text-[#6B7280]">{(lines[slide.id] ?? slide.onImage).trim().split(/\s+/).filter(Boolean).length} / 8 words</p>
                    {slide.warnings.map((warning) => (
                      <p key={warning} className="mt-1 text-[11px] text-[#9A3412]">
                        {warning}
                      </p>
                    ))}
                    <p className="mt-2 line-clamp-2 text-[11px] leading-snug text-[#6B7280]">{slide.source}</p>
                    {slide.stillPrompt ? (
                      <div className="mt-auto flex flex-col gap-1.5 pt-3">
                        <button
                          type="button"
                          className="h-8 whitespace-nowrap rounded-full border border-[#E5E7EB] bg-white px-3 text-[12px] font-semibold text-[#111827] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#652DFF]"
                          onClick={() => void navigator.clipboard.writeText(slide.stillPrompt)}
                        >
                          Copy prompt
                        </button>
                        {canGenerate ? (
                          <button
                            type="button"
                            disabled={busy || (slide.role !== "cover" && !engineId)}
                            className="h-8 whitespace-nowrap rounded-full bg-[#652DFF] px-3 text-[12px] font-semibold text-white disabled:opacity-45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#652DFF]"
                            onClick={() => {
                              setGenerating(slide.id);
                              void send({ op: "generate", productId: draft.productId, slideId: slide.id, engineId }).finally(() => setGenerating(""));
                            }}
                          >
                            {generating === slide.id ? "Generating still" : slide.role === "cover" ? "Use product photo" : slide.imageUrl ? "Regenerate still" : "Generate still"}
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </article>
                ))}
              </div>
            </>
          ) : null}
          {error ? <p className="mt-3 text-sm font-semibold text-[#B91C1C]">{error}</p> : null}
        </section>
      </div>
    </div>
  );
}
