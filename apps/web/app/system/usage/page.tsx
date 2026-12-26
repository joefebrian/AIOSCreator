"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { GROK_IMAGINE_QUOTE, grokImagineStillUsd, grokImagineVideoUsd, money } from "@/lib/cloud-rates";

type ModelRow = {
  model: string;
  label: string;
  providerName: string;
  ok: number;
  fail: number;
  spendUsd: number;
  costPerOk: number;
  units: number;
  unit?: string;
  rateUsd?: number;
  rateNote?: string;
  avgMs: number;
};

type ProviderRow = {
  providerId: string;
  name: string;
  ok: number;
  fail: number;
  spendUsd: number;
  costPerOk: number;
};

type LogRow = {
  at: string;
  ok: boolean;
  status?: number;
  ms: number;
  model: string;
  kind?: string;
  durationSec?: number;
  units?: number;
  unit?: string;
  estimatedUsd?: number;
  source?: string;
  providerName: string;
  accountLabel: string;
  apiHost: string;
  error?: string;
};

type AccountRow = {
  id: string;
  name: string;
  label: string;
  ready: boolean;
  lastBalanceUsd?: number;
  weekOk: number;
  weekFail: number;
  spendUsd: number;
  costPerOk: number;
};

type RateRow = { model: string; label: string; provider: string; unit: string; usd: number; note: string };

type Cap = {
  enabled: boolean;
  period: "month" | "30d" | "7d" | "all";
  capUsd: number;
  spentUsd: number;
  remainingUsd: number;
  pct: number;
  warn: boolean;
  blocked: boolean;
  message: string;
};

type Dash = {
  days: number;
  total: number;
  ok: number;
  fail: number;
  spendUsd: number;
  costPerOk: number;
  scriptUgc?: { label: string; calls: number; ok: number; fail: number; tokens: number; spendUsd: number };
  byModel: ModelRow[];
  byProvider: ProviderRow[];
  log: LogRow[];
  accounts: AccountRow[];
  rates: RateRow[];
  cap?: Cap;
};

const RANGES = [
  { days: 1, label: "24h" },
  { days: 7, label: "7d" },
  { days: 30, label: "30d" },
  { days: 0, label: "All" },
];

const CARD = "overflow-hidden rounded-xl border border-[#E6E8EE] bg-white";
const H2 = "text-[15px] font-semibold text-[#0B0F2B]";
const TH = "px-5 py-2.5 text-[13px] font-medium text-[#4B5563]";
const NUM = "text-right tabular-nums";
const CONTROL =
  "h-10 rounded-lg border border-[#D8DCE6] bg-white px-3 text-sm! font-normal! text-[#0B0F2B] tabular-nums outline-none transition-colors focus:border-[#652DFF] focus:ring-2 focus:ring-[#652DFF]/25";
const BUTTON =
  "h-10 shrink-0 rounded-lg border border-[#D8DCE6] bg-white px-4 text-[13px]! font-semibold! text-[#0B0F2B] transition-colors [&:hover]:border-[#652DFF] [&:hover]:text-[#652DFF]";
const SUMMARY =
  "flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 [&::-webkit-details-marker]:hidden";

const PERIOD_TEXT: Record<Cap["period"], string> = { month: "this month", "7d": "in 7 days", "30d": "in 30 days", all: "all time" };

function rateText(usd: number, unit?: string) {
  if (unit === "token") return usd ? `${money(usd * 1_000_000)} / 1M tokens` : "See note";
  return `${money(usd)} / ${unit || "unit"}`;
}

function unitLabel(unit?: string, n?: number) {
  if (!unit) return "—";
  const count = n ?? 0;
  if (unit === "sec") return `${count}s`;
  if (unit === "image") return `${count} img`;
  if (unit === "token") return `${count.toLocaleString()} tok`;
  return `${count} clip`;
}

export default function UsagePage() {
  const [days, setDays] = useState(7);
  const [data, setData] = useState<Dash | null>(null);
  const [error, setError] = useState("");
  const [capDraft, setCapDraft] = useState("10");
  const [capNote, setCapNote] = useState("");

  useEffect(() => {
    setError("");
    fetch(`/api/settings/usage?days=${days}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(`usage HTTP ${r.status}`);
        const j = (await r.json()) as Dash;
        setData(j);
        if (j.cap) setCapDraft(String(j.cap.capUsd));
      })
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));
  }, [days]);
  const cap = data?.cap;
  const accounts = (data?.accounts || [])
    .filter((a) => a.ready || a.weekOk || a.weekFail)
    .sort((a, b) => b.spendUsd - a.spendUsd);
  const activeAccounts = accounts.filter((a) => a.weekOk || a.weekFail || typeof a.lastBalanceUsd === "number");
  const idleAccounts = accounts.filter((a) => !activeAccounts.includes(a));
  const imagineRows = [
    { job: "New image, 2K low", usd: grokImagineStillUsd(0), unit: "images" },
    { job: "Edit image, 1 reference", usd: grokImagineStillUsd(1), unit: "edits" },
    { job: "Edit image, 2 references", usd: grokImagineStillUsd(2), unit: "edits" },
    { job: "Video from image, 6s 720p", usd: grokImagineVideoUsd(6, 1).usd, unit: "clips" },
    { job: "Video from image, 15s 720p", usd: grokImagineVideoUsd(15, 1).usd, unit: "clips" },
  ];
  const num = (value: string) => (data ? value : "…");

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 md:px-8">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-[#0B0F2B]">Usage</h1>
        <p className="mt-1.5 max-w-[90ch] text-sm leading-relaxed text-[#4B5563]">
          Paid jobs sent from this PC, priced at list rates. Your provider invoice may differ. API keys are in{" "}
          <Link href="/system/settings" className="font-semibold underline decoration-[#652DFF]/40 underline-offset-4">
            <span className="text-[#652DFF]">Settings</span>
          </Link>
          .
        </p>
      </header>

      {error ? <p role="alert" className="mt-5 rounded-lg bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C]">{error}</p> : null}

      {cap ? (
        <section
          aria-label="Spend cap"
          className={cn(
            "mt-6 rounded-xl border p-5 md:p-6",
            cap.blocked ? "border-red-200 bg-[#FEF2F2]" : cap.warn ? "border-amber-200 bg-[#FFFBEB]" : "border-[#E6E8EE] bg-white",
          )}
        >
          <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
            <div className="min-w-0">
              <h2 className={H2}>Spend cap</h2>
              <p className="mt-2 text-sm text-[#4B5563]">
                <span className="text-[28px] leading-none font-bold tracking-tight text-[#0B0F2B] tabular-nums">{money(cap.spentUsd)}</span>{" "}
                of {money(cap.capUsd)} {PERIOD_TEXT[cap.period]}
              </p>
            </div>
            <form
              className="flex flex-wrap items-end gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                const totalUsd = Number(capDraft);
                if (!Number.isFinite(totalUsd) || totalUsd < 0) return;
                setCapNote("Saving…");
                void fetch("/api/settings/usage", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    enabled: data.cap!.enabled,
                    totalUsd,
                    period: data.cap!.period,
                  }),
                })
                  .then(async (r) => {
                    const j = await r.json();
                    if (!r.ok) throw new Error(j.error || "save failed");
                    setData((d) => (d ? { ...d, cap: j.cap } : d));
                    setCapNote("Saved.");
                  })
                  .catch((err) => setCapNote(err instanceof Error ? err.message : String(err)));
              }}
            >
              <button
                type="button"
                role="switch"
                aria-checked={cap.enabled}
                className="flex h-10 items-center gap-2.5 pr-2 text-[13px]! font-medium! text-[#374151]"
                onClick={() => {
                  void fetch("/api/settings/usage", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      enabled: !data.cap!.enabled,
                      totalUsd: data.cap!.capUsd,
                      period: data.cap!.period,
                    }),
                  })
                    .then((r) => r.json())
                    .then((j) => setData((d) => (d ? { ...d, cap: j.cap } : d)))
                    .catch(() => undefined);
                }}
              >
                <span aria-hidden className={cn("flex h-5 w-9 items-center rounded-full p-0.5 transition-colors", cap.enabled ? "bg-[#652DFF]" : "bg-[#9CA3AF]")}>
                  <span className={cn("h-4 w-4 rounded-full bg-white transition-transform", cap.enabled && "translate-x-4")} />
                </span>
                Block jobs over the cap
              </button>
              <label className="text-[13px] font-medium text-[#374151]">
                Period
                <select
                  className={cn(CONTROL, "mt-1.5 block w-36")}
                  value={cap.period}
                  onChange={(e) => {
                    const period = e.target.value as Cap["period"];
                    void fetch("/api/settings/usage", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ period, enabled: data.cap!.enabled, totalUsd: data.cap!.capUsd }),
                    })
                      .then((r) => r.json())
                      .then((j) => setData((d) => (d ? { ...d, cap: j.cap } : d)))
                      .catch(() => undefined);
                  }}
                >
                  <option value="month">This month</option>
                  <option value="7d">7 days</option>
                  <option value="30d">30 days</option>
                  <option value="all">All time</option>
                </select>
              </label>
              <label className="text-[13px] font-medium text-[#374151]">
                Cap (USD)
                <input
                  className={cn(CONTROL, "mt-1.5 block w-24")}
                  inputMode="decimal"
                  value={capDraft}
                  onChange={(e) => setCapDraft(e.target.value)}
                />
              </label>
              <button type="submit" className={BUTTON}>
                Save
              </button>
            </form>
          </div>
          <div className="mt-5 h-2 overflow-hidden rounded-full bg-[#E6E8EE]">
            <div
              className={cn("h-full rounded-full", cap.blocked ? "bg-red-500" : cap.warn ? "bg-amber-500" : "bg-[#652DFF]")}
              style={{ width: `${Math.min(100, Math.round(cap.pct * 100))}%` }}
            />
          </div>
          <p className="mt-3 text-[13px] leading-relaxed text-[#4B5563]">
            {cap.blocked || cap.warn || !cap.enabled ? <span className="font-semibold text-[#0B0F2B]">{cap.message} </span> : null}
            When on, paid cloud jobs stop before they pass the cap. You get a warning at 80%. Local GPU jobs are free.
          </p>
          <p aria-live="polite" className="text-[13px] text-[#4B5563]">{capNote}</p>
        </section>
      ) : null}

      <section aria-label="Activity" className="mt-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold tracking-tight text-[#0B0F2B]">Activity</h2>
          <div role="group" aria-label="Time range" className="flex rounded-lg border border-[#D8DCE6] bg-white p-1">
            {RANGES.map((r) => (
              <button
                key={r.label}
                type="button"
                aria-pressed={days === r.days}
                onClick={() => setDays(r.days)}
                className={cn(
                  "h-8 rounded-md px-3.5 text-[13px]! font-medium! transition-colors",
                  days === r.days ? "bg-[#652DFF]/10 text-[#5424D6]" : "text-[#4B5563] [&:hover]:text-[#0B0F2B]",
                )}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        <dl className={cn(CARD, "mt-4 grid grid-cols-2 gap-px bg-[#E6E8EE] lg:grid-cols-4")}>
          <Stat label="Spend" value={num(money(data?.spendUsd || 0))} hint="Successful jobs only" />
          <Stat label="Cost per result" value={num(money(data?.costPerOk || 0))} hint="Spend divided by results" />
          <Stat label="Results" value={num(String(data?.ok ?? 0))} hint={`${data?.fail ?? 0} failed, ${data?.total ?? 0} calls`} />
          <Stat
            label="Script writing"
            value={num(money(data?.scriptUgc?.spendUsd || 0))}
            hint={`${data?.scriptUgc?.ok ?? 0} scripts, ${(data?.scriptUgc?.tokens ?? 0).toLocaleString()} tokens`}
          />
        </dl>

        <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="grid min-w-0 gap-6">
            <div className={CARD}>
              <h3 className={cn(H2, "px-5 pt-5 pb-3")}>Cost by model</h3>
              {data?.byModel?.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-left text-[13px] text-[#374151]">
                    <thead className="border-b border-[#E6E8EE]">
                      <tr>
                        <th className={TH}>Model</th>
                        <th className={TH}>Rate</th>
                        <th className={cn(TH, NUM)}>Results</th>
                        <th className={cn(TH, NUM)}>Failed</th>
                        <th className={cn(TH, NUM)}>Used</th>
                        <th className={cn(TH, NUM)}>Spend</th>
                        <th className={cn(TH, NUM)}>Per result</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E6E8EE]">
                      {data.byModel.map((m) => (
                        <tr key={m.model} title={m.rateNote}>
                          <td className="px-5 py-3">
                            <p className="font-semibold text-[#0B0F2B]">{m.label}</p>
                            <p className="mt-0.5 text-[#4B5563]">{m.model}</p>
                            <p className="mt-0.5 text-[#4B5563]">{m.providerName}</p>
                          </td>
                          <td className="px-5 py-3">
                            <p className="whitespace-nowrap">{m.rateUsd != null ? rateText(m.rateUsd, m.unit) : "—"}</p>
                            {m.rateNote ? <p className="mt-0.5 max-w-[36ch] text-[#4B5563]">{m.rateNote}</p> : null}
                          </td>
                          <td className={cn("px-5 py-3", NUM)}>{m.ok}</td>
                          <td className={cn("px-5 py-3", NUM, m.fail > 0 && "font-semibold text-[#B91C1C]")}>{m.fail}</td>
                          <td className={cn("px-5 py-3 whitespace-nowrap", NUM)}>{unitLabel(m.unit, m.units)}</td>
                          <td className={cn("px-5 py-3 font-semibold text-[#0B0F2B]", NUM)}>{money(m.spendUsd)}</td>
                          <td className={cn("px-5 py-3", NUM)}>{m.ok ? money(m.costPerOk) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="px-5 pb-6 text-sm text-[#4B5563]">
                  {data ? "No paid jobs in this range. Pick a longer range to see older jobs." : error ? "Could not load usage." : "Loading…"}
                </p>
              )}
            </div>

            <div className={CARD}>
              <h3 className={cn(H2, "px-5 pt-5 pb-3")}>Job log</h3>
              {data?.log?.length ? (
                <div className="max-h-[560px] overflow-auto">
                  <table className="w-full min-w-[720px] text-left text-[13px] text-[#374151]">
                    <thead className="sticky top-0 bg-white shadow-[0_1px_0_#E6E8EE]">
                      <tr>
                        <th className={TH}>Time</th>
                        <th className={TH}>Model</th>
                        <th className={TH}>Account</th>
                        <th className={TH}>Status</th>
                        <th className={cn(TH, NUM)}>Size</th>
                        <th className={cn(TH, NUM)}>Cost</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E6E8EE]">
                      {data.log.map((row, i) => (
                        <tr key={`${row.at}-${i}`} className="align-top">
                          <td className="px-5 py-3 whitespace-nowrap tabular-nums">{new Date(row.at).toLocaleString()}</td>
                          <td className="px-5 py-3">
                            <p className="font-semibold text-[#0B0F2B]">{row.model}</p>
                            <p className="mt-0.5 text-[#4B5563]" title={row.apiHost}>{row.providerName}</p>
                          </td>
                          <td className="px-5 py-3">{row.accountLabel}</td>
                          <td className="px-5 py-3">
                            <p className={cn("font-semibold", row.ok ? "text-[#047857]" : "text-[#B91C1C]")}>
                              {row.ok ? "Done" : "Failed"}
                              {!row.ok && row.status != null ? ` (${row.status})` : ""}
                            </p>
                            {row.error ? <p className="mt-0.5 max-w-xs break-words text-[#4B5563]">{row.error}</p> : null}
                          </td>
                          <td className={cn("px-5 py-3 whitespace-nowrap", NUM)}>
                            {row.durationSec ? `${row.durationSec}s` : unitLabel(row.unit, row.units)}
                            <p className="mt-0.5 text-[#4B5563]">{(row.ms / 1000).toFixed(1)}s wait</p>
                          </td>
                          <td className={cn("px-5 py-3 font-semibold text-[#0B0F2B]", NUM)}>
                            {row.ok ? money(row.estimatedUsd || 0) : "$0"}
                            {row.ok && row.source === "estimate" ? <p className="mt-0.5 font-normal text-[#4B5563]">estimate</p> : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="px-5 pb-6 text-sm text-[#4B5563]">{data ? "No jobs in this range." : error ? "Could not load usage." : "Loading…"}</p>
              )}
            </div>
          </div>

          <div className="grid min-w-0 items-start gap-6 md:grid-cols-2 xl:grid-cols-1">
            {data?.byProvider?.length ? (
              <div className={CARD}>
                <h3 className={cn(H2, "px-5 pt-5 pb-2")}>By provider</h3>
                <ul className="divide-y divide-[#E6E8EE]">
                  {data.byProvider.map((p) => (
                    <SideRow key={p.providerId} name={p.name} value={money(p.spendUsd)} ok={p.ok} fail={p.fail} each={p.costPerOk} />
                  ))}
                </ul>
              </div>
            ) : null}
            {accounts.length ? (
              <div className={CARD}>
                <h3 className={cn(H2, "px-5 pt-5 pb-2")}>By account</h3>
                <ul className="divide-y divide-[#E6E8EE]">
                  {activeAccounts.map((a) => (
                    <SideRow
                      key={a.id}
                      name={a.name}
                      sub={a.label}
                      value={money(a.spendUsd)}
                      ok={a.weekOk}
                      fail={a.weekFail}
                      each={a.costPerOk}
                      balance={a.lastBalanceUsd}
                    />
                  ))}
                </ul>
                {idleAccounts.length ? (
                  <details className={cn("group", activeAccounts.length > 0 && "border-t border-[#E6E8EE]")}>
                    <summary className={cn(SUMMARY, "py-3 text-[13px] text-[#4B5563]")}>
                      {idleAccounts.length} connected, not used in this range
                      <ChevronDown aria-hidden size={16} className="shrink-0 transition-transform group-open:rotate-180" />
                    </summary>
                    <ul className="space-y-1.5 px-5 pb-4 text-[13px] text-[#374151]">
                      {idleAccounts.map((a) => (
                        <li key={a.id} className="break-words">
                          {a.name} <span className="text-[#4B5563]">({a.label})</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <section aria-label="Prices" className="mt-8">
        <h2 className="text-lg font-semibold tracking-tight text-[#0B0F2B]">Prices</h2>
        <div className={cn(CARD, "mt-4 divide-y divide-[#E6E8EE]")}>
          <details className="group">
            <summary className={SUMMARY}>
              <span>
                <span className="block text-[15px] font-semibold text-[#0B0F2B]">Price list</span>
                <span className="mt-0.5 block text-[13px] text-[#4B5563]">{data?.rates?.length ?? 0} models. Used to estimate the costs above.</span>
              </span>
              <ChevronDown aria-hidden size={18} className="shrink-0 text-[#4B5563] transition-transform group-open:rotate-180" />
            </summary>
            <div className="overflow-x-auto border-t border-[#E6E8EE]">
              <table className="w-full min-w-[720px] text-left text-[13px] text-[#374151]">
                <thead className="border-b border-[#E6E8EE]">
                  <tr>
                    <th className={TH}>Model</th>
                    <th className={TH}>Provider</th>
                    <th className={TH}>Price</th>
                    <th className={TH}>Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E8EE]">
                  {(data?.rates || []).map((r) => (
                    <tr key={r.model} className="align-top">
                      <td className="px-5 py-3 font-semibold text-[#0B0F2B]">{r.label}</td>
                      <td className="px-5 py-3">{r.provider}</td>
                      <td className="px-5 py-3 whitespace-nowrap tabular-nums">{rateText(r.usd, r.unit)}</td>
                      <td className="max-w-[60ch] px-5 py-3 leading-relaxed text-[#4B5563]">{r.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          <details className="group">
            <summary className={SUMMARY}>
              <span>
                <span className="block text-[15px] font-semibold text-[#0B0F2B]">Grok Imagine examples</span>
                <span className="mt-0.5 block text-[13px] text-[#4B5563]">What one job costs, and how many fit in $10.</span>
              </span>
              <ChevronDown aria-hidden size={18} className="shrink-0 text-[#4B5563] transition-transform group-open:rotate-180" />
            </summary>
            <div className="overflow-x-auto border-t border-[#E6E8EE]">
              <table className="w-full min-w-[480px] text-left text-[13px] text-[#374151]">
                <thead className="border-b border-[#E6E8EE]">
                  <tr>
                    <th className={TH}>Job</th>
                    <th className={cn(TH, NUM)}>Cost</th>
                    <th className={cn(TH, NUM)}>For $10</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E8EE]">
                  {imagineRows.map((r) => (
                    <tr key={r.job}>
                      <td className="px-5 py-3 text-[#0B0F2B]">{r.job}</td>
                      <td className={cn("px-5 py-3", NUM)}>{money(r.usd)}</td>
                      <td className={cn("px-5 py-3", NUM)}>
                        about {Math.floor(10 / r.usd)} {r.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="border-t border-[#E6E8EE] px-5 py-4 text-[13px] leading-relaxed text-[#4B5563]">
              Images use {GROK_IMAGINE_QUOTE.imageModel}: 1K low $0.04, 1K medium $0.06, 2K low $0.06, 2K medium $0.08, plus $0.01 per
              input image. Video uses {GROK_IMAGINE_QUOTE.videoModel} at 720p 9:16: 480p $0.08/s, 720p $0.14/s, 1080p $0.25/s.
            </p>
          </details>
        </div>
      </section>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="bg-white px-5 py-4">
      <dt className="text-[13px] font-medium text-[#4B5563]">{label}</dt>
      <dd className="mt-1.5 text-2xl font-bold tracking-tight text-[#0B0F2B] tabular-nums">{value}</dd>
      <dd className="mt-1 text-[13px] text-[#4B5563]">{hint}</dd>
    </div>
  );
}

function SideRow({
  name,
  sub,
  value,
  ok,
  fail,
  each,
  balance,
}: {
  name: string;
  sub?: string;
  value: string;
  ok: number;
  fail: number;
  each: number;
  balance?: number;
}) {
  const used = ok + fail > 0;
  return (
    <li className="flex items-start justify-between gap-4 px-5 py-3 text-[13px]">
      <div className="min-w-0">
        <p className="font-semibold text-[#0B0F2B]">{name}</p>
        {sub ? <p className="mt-0.5 break-words text-[#4B5563]">{sub}</p> : null}
        {typeof balance === "number" ? <p className="mt-0.5 text-[#4B5563]">Balance {money(balance)}</p> : null}
      </div>
      <div className="shrink-0 text-right tabular-nums">
        <p className={used ? "font-semibold text-[#0B0F2B]" : "text-[#4B5563]"}>{used ? value : "Not used"}</p>
        {used ? (
          <p className="mt-0.5 text-[#4B5563]">
            {ok} done{fail ? `, ${fail} failed` : ""}
          </p>
        ) : null}
        {ok ? <p className="mt-0.5 text-[#4B5563]">{money(each)} each</p> : null}
      </div>
    </li>
  );
}
