"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";

type Preset = { id: string; name: string; baseURL: string; model: string; hint: string };
type Row = { id: string; name: string; baseURL: string; model: string; keyHint: string; createdAt: string };
type Payload = {
  presets: Preset[];
  activeId: string | null;
  providers: Row[];
  active: { source: string; name: string; baseURL: string; model: string; keyHint: string } | null;
  revamp?: {
    mode: "lmstudio" | "openrouter" | null;
    lmstudio: { name: string; model: string; baseURL: string; keyHint: string } | null;
    openrouter: { name: string; model: string; baseURL: string; keyHint: string } | null;
    active: { name: string; model: string; baseURL: string; keyHint: string } | null;
  } | null;
};

type Pipe = { id: string; name: string; baseURL: string; ready: boolean; keyHint: string; accounts?: number };
type AccountRow = {
  id: string;
  providerId: string;
  name: string;
  label: string;
  baseURL: string;
  ready: boolean;
  tier: string;
  status: string;
  keyHint: string;
  email?: string;
  okCount?: number;
  failCount?: number;
  lastUsedAt?: string;
  lastError?: string;
  lastBalanceUsd?: number;
  lastUsedUsd?: number;
  lastQuotaAt?: string;
  quotaUsername?: string;
  weekOk?: number;
  weekFail?: number;
};
type UsageLog = {
  at: string;
  ok: boolean;
  status?: number;
  ms: number;
  model: string;
  providerId: string;
  providerName: string;
  accountId: string;
  accountLabel: string;
  apiHost: string;
  error?: string;
};
type Usage = {
  days: number;
  total: number;
  ok: number;
  fail: number;
  spendUsd?: number;
  costPerOk?: number;
  byModel: { model: string; ok: number; fail: number; spendUsd?: number; costPerOk?: number }[];
  byProvider?: { providerId: string; name: string; ok: number; fail: number; spendUsd?: number; costPerOk?: number }[];
  log?: UsageLog[];
  accounts: AccountRow[];
};
type MapRow = { model: string; routes: { id: string; name: string; ready: boolean; wired?: boolean; keyed?: boolean }[] };

const MODEL_LABEL: Record<string, string> = {
  "gpt-image-2.5": "GPT Image 2.5 Sunburst",
  "gpt-image-2.5-flare": "GPT Image 2.5 Flare",
  "grok-imagine": "Grok Imagine 2.0",
  "grok-imagine-tryon": "Grok Imagine try-on",
  "kling-image-omni": "Kling Image Omni",
  "kolors-virtual-try-on": "Kolors try-on v1.5",
  "grok-imagine-video": "Grok Imagine Video 1.5",
  "muse-video-2": "Muse Video 2",
  "gpt-image-2": "GPT Image 2",
  "seedream-5-pro": "Seedream 5.0",
  "seedream-5-lite": "Seedream 5.0 Lite",
  "muse-image-1.0": "Muse Image 1.0",
  "qwen-image-3.0": "Qwen Image 3.0 Pro",
  "seedream-4-5": "Seedream 4.5",
  "nano-banana": "Nano Banana 2.1",
  "seedance-2-5": "Seedance 2.5 I2V",
  "seedance-2-5-extend": "Seedance 2.5 Extend",
  "kling-3-0-std": "Kling 3.0 Standard I2V",
  "marketing-studio-image": "Marketing Studio Image",
  "seedance-2-0": "Seedance 2.0",
  "kling-2-6": "Kling 2.6",
  "kling-3-0": "Kling 3.0",
  "dreamactor-v2": "DreamActor V2",
  "wan-3-0": "Wan 3.0 Prime",
  "wan-3-0-std": "Wan 3.0",
};

const PIPE_HINT: Record<string, string> = {
  openai: "Official GPT Image 2.",
  meta: "Meta Muse. One key from dev.meta.ai for Muse Image 1.0 ($0.01/image) and Muse Video 2 ($0.08/s, 720p).",
  xai: "Grok Imagine stills + video. XAI_API_KEY. Adult 18+ UGC. Not the LLM key.",
  higgsfield: "Higgsfield. Seedance 2.5 + Marketing Studio Image + Kling 3.0 Standard I2V. Key ID + secret.",
  byteplus: "BytePlus ModelArk ap-southeast-1. Seedream 5.0 / 5.0 Lite / 4.5. ARK API key.",
  kling: "Official Kling Motion Control 3.0.",
  wavespeed: "Listed, not wired yet.",

  dashscope: "Alibaba Singapore. Qwen LLM + Qwen Image 3.0 use compatible-mode. Wan 3.0 video is a separate key/host. Don't mix.",
  gemini: "Google Gemini. Nano Banana 2.1. AI Studio key. Paid tier — free quota for this model is 0.",
};

const CARD = "scroll-mt-6 overflow-hidden rounded-xl border border-[#E6E8EE] bg-white";
const SPLIT = "grid gap-x-10 gap-y-5 p-5 md:p-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)]";
const H2 = "text-[17px] font-semibold tracking-tight text-[#0B0F2B]";
const BODY = "text-[13px] leading-relaxed text-[#4B5563]";
const INPUT =
  "mt-1.5 h-10 w-full rounded-lg border border-[#D8DCE6] bg-white px-3 text-sm! font-normal! text-[#0B0F2B] outline-none transition-colors placeholder:text-[#6B7280] focus:border-[#652DFF] focus:ring-2 focus:ring-[#652DFF]/25";
const BUTTON =
  "h-9 shrink-0 rounded-lg border border-[#D8DCE6] bg-white px-3.5 text-[13px]! font-semibold! text-[#0B0F2B] transition-colors [&:hover:enabled]:border-[#652DFF] [&:hover:enabled]:text-[#652DFF] disabled:cursor-not-allowed disabled:opacity-45";
const PRIMARY =
  "h-10 shrink-0 rounded-lg bg-[#652DFF] px-4 text-[13px]! font-semibold! text-white transition-colors [&:hover:enabled]:bg-[#5424D6] disabled:cursor-not-allowed disabled:bg-[#E6E8EE] disabled:text-[#6B7280]";
const DANGER =
  "h-9 shrink-0 rounded-lg px-2.5 text-[13px]! font-medium! text-[#B91C1C] transition-colors [&:hover:enabled]:bg-[#FEF2F2] disabled:cursor-not-allowed disabled:opacity-45";
const SUMMARY =
  "flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-semibold text-[#0B0F2B] [&::-webkit-details-marker]:hidden";

const SECTIONS = [
  { id: "cloud", label: "Image and video accounts" },
  { id: "scripts", label: "Script writing" },
  { id: "characters", label: "Character prompts" },
  { id: "voice", label: "Voice" },
  { id: "cookies", label: "Research cookies" },
];

const TIER_LABEL: Record<string, string> = { gratis: "Free", murah: "Low cost", paid: "Paid" };
const STATUS_LABEL: Record<string, string> = { live: "Working", limited: "Limited", dead: "Not working" };

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-[13px] font-medium text-[#374151]">
      {label}
      {children}
    </label>
  );
}

function Status({ tone, children }: { tone: "ready" | "warn" | "off" | "muted"; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-[13px] font-normal",
        tone === "ready" && "text-[#047857]",
        tone === "warn" && "text-[#B45309]",
        tone === "off" && "text-[#B91C1C]",
        tone === "muted" && "text-[#4B5563]",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "h-1.5 w-1.5 shrink-0 rounded-full",
          tone === "ready" && "bg-[#10B981]",
          tone === "warn" && "bg-[#F59E0B]",
          tone === "off" && "bg-[#EF4444]",
          tone === "muted" && "bg-[#9CA3AF]",
        )}
      />
      {children}
    </span>
  );
}

function Fold({ title, children, className }: { title: ReactNode; children: ReactNode; className?: string }) {
  return (
    <details className={cn("group", className)}>
      <summary className={SUMMARY}>
        {title}
        <ChevronDown aria-hidden size={18} className="shrink-0 text-[#4B5563] transition-transform group-open:rotate-180" />
      </summary>
      <div className="pt-4">{children}</div>
    </details>
  );
}

function statusTone(status: string, ready: boolean): "ready" | "warn" | "off" | "muted" {
  if (status === "limited") return "warn";
  if (status === "dead") return "off";
  if (ready) return "ready";
  return "muted";
}

export default function SettingsPage() {
  const [data, setData] = useState<Payload | null>(null);
  const [preset, setPreset] = useState("openrouter-free");
  const [name, setName] = useState("OpenRouter · free");
  const [baseURL, setBaseURL] = useState("https://openrouter.ai/api/v1");
  const [model, setModel] = useState("openrouter/free");
  const [apiKey, setApiKey] = useState("");
  const [revampKey, setRevampKey] = useState("");
  const [pipes, setPipes] = useState<Pipe[]>([]);
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [modelMap, setModelMap] = useState<MapRow[]>([]);
  const [pipeId, setPipeId] = useState("higgsfield");
  const [pipeBase, setPipeBase] = useState("https://api.higgsfield.ai");
  const [pipeKey, setPipeKey] = useState("");
  const [pipeLabel, setPipeLabel] = useState("");
  const [pipeTier, setPipeTier] = useState("gratis");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pipeError, setPipeError] = useState("");
  const [usage, setUsage] = useState<Usage | null>(null);
  const [pipeEmail, setPipeEmail] = useState("");
  const [vsBase, setVsBase] = useState("http://127.0.0.1:3900/v1");
  const [vsKey, setVsKey] = useState("");
  const [vsVoice, setVsVoice] = useState("default");
  const [vsProbe, setVsProbe] = useState<{ ok?: boolean; error?: string } | null>(null);
  const [cookieDraft, setCookieDraft] = useState("");
  const [cookieStatus, setCookieStatus] = useState<{
    saved: boolean;
    headerCount: number;
    netscapeCount: number;
    hosts: string[];
    updatedAt: string;
  } | null>(null);

  async function load() {
    const res = await fetch("/api/settings/llm");
    const json = (await res.json()) as Payload;
    setData(json);
    const pipesJson = await fetch("/api/settings/providers").then((r) => r.json());
    setPipes(pipesJson.providers || []);
    setAccounts(pipesJson.accounts || []);
    setModelMap(pipesJson.map || []);
    setUsage(pipesJson.usage || null);
    try {
      const cookies = await fetch("/api/research/cookies").then((r) => r.json());
      setCookieStatus(cookies);
      const vs = await fetch("/api/settings/voice").then((r) => r.json());
      if (vs.baseURL) setVsBase(vs.baseURL);
      if (vs.voice) setVsVoice(vs.voice);
      setVsProbe(vs.probe || null);
    } catch {
      /* ignore */
    }
  }

  useEffect(() => {
    void load();
  }, []);

  function applyPreset(id: string) {
    setPreset(id);
    const p = data?.presets.find((x) => x.id === id);
    if (!p) return;
    setName(p.name);
    setBaseURL(p.baseURL);
    setModel(p.model);
  }

  async function post(body: Record<string, unknown>) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/settings/llm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "failed");
      setApiKey("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const hint = data?.presets.find((p) => p.id === preset)?.hint;

  function applyPipe(id: string) {
    setPipeId(id);
    const p = pipes.find((x) => x.id === id);
    if (p) setPipeBase(p.baseURL);
  }

  async function postPipe(body: Record<string, unknown>) {
    setBusy(true);
    setPipeError("");
    try {
      const res = await fetch("/api/settings/providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "failed");
      setPipeKey("");
      setPipeLabel("");
      setPipeEmail("");
      setPipes(json.providers || []);
      setAccounts(json.accounts || []);
      setModelMap(json.map || []);
      setUsage(json.usage || null);
      window.dispatchEvent(new Event("creatoros:engines"));
    } catch (err) {
      setPipeError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const grouped = useMemo(
    () =>
      pipes
        .map((p) => ({
          ...p,
          rows: accounts.filter((a) => a.providerId === p.id),
        }))
        .filter((p) => p.rows.length > 0),
    [pipes, accounts],
  );

  const liveCloud = accounts.filter((a) => a.ready).length;

  const missing = modelMap.filter((row) => !row.routes.some((r) => r.ready));
  const modelName = (id: string) => MODEL_LABEL[id] || id;
  const savedActive = (data?.providers ?? []).some((p) => p.id === data?.activeId);
  const cookieDetail = cookieStatus?.hosts.length
    ? ` for ${cookieStatus.hosts.slice(0, 6).join(", ")}`
    : cookieStatus?.headerCount
      ? `, ${cookieStatus.headerCount} header cookies`
      : cookieStatus?.netscapeCount
        ? `, ${cookieStatus.netscapeCount} from cookies.txt`
        : "";

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 md:px-8">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-[#0B0F2B]">Settings</h1>
        <p className="mt-1.5 max-w-[90ch] text-sm leading-relaxed text-[#4B5563]">
          API keys and local services. Everything here is saved on this PC only.
        </p>
      </header>

      {error || pipeError ? (
        <div role="alert" className="sticky top-3 z-10 mt-5 rounded-lg border border-red-200 bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C]">
          {error ? <p>{error}</p> : null}
          {pipeError ? <p>{pipeError}</p> : null}
        </div>
      ) : null}

      <div className="mt-6 grid items-start gap-8 xl:grid-cols-[200px_minmax(0,1fr)]">
        <nav aria-label="Settings sections" className="hidden xl:sticky xl:top-8 xl:block">
          <ul className="space-y-1">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="block rounded-lg px-3 py-2 text-[13px] font-medium [&:hover]:bg-[#E6E8EE]/70">
                  <span className="text-[#374151]">{s.label}</span>
                </a>
              </li>
            ))}
          </ul>
          <div className="mt-6 border-t border-[#D8DCE6] px-3 pt-4 text-[13px] leading-relaxed text-[#4B5563]">
            <p>
              Last 7 days: {usage?.total ?? 0} calls, {usage?.fail ?? 0} failed, ${(usage?.spendUsd ?? 0).toFixed(2)} spent.
            </p>
            <Link href="/system/usage" className="mt-1 inline-block font-semibold underline decoration-[#652DFF]/40 underline-offset-4">
              <span className="text-[#652DFF]">See usage</span>
            </Link>
          </div>
        </nav>

        <div className="grid min-w-0 gap-6">
          <section id="cloud" className={CARD}>
            <div className="p-5 md:p-6">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h2 className={H2}>Image and video accounts</h2>
                <Status tone={liveCloud ? "ready" : "muted"}>{liveCloud ? `${liveCloud} working` : "No keys yet"}</Status>
              </div>
              <p className={cn(BODY, "mt-1.5 max-w-[80ch]")}>
                Free accounts are used first, then low cost, then paid. A rejected key is marked as not working. A rate-limited key is
                skipped for 15 minutes.
              </p>
              {modelMap.length ? (
                <Fold
                  className="mt-4 rounded-lg bg-[#F3F4F8] px-4 py-3"
                  title={
                    <span className="text-[13px]">
                      {modelMap.length - missing.length} of {modelMap.length} models ready
                      {missing.length ? (
                        <span className="font-normal text-[#4B5563]">
                          . Needs a key: {missing.slice(0, 3).map((row) => modelName(row.model)).join(", ")}
                          {missing.length > 3 ? ` and ${missing.length - 3} more` : ""}
                        </span>
                      ) : null}
                    </span>
                  }
                >
                  <ul className="grid gap-x-6 gap-y-2 text-[13px] sm:grid-cols-2 lg:grid-cols-3">
                    {modelMap.map((row) => {
                      const ready = row.routes.some((r) => r.ready);
                      return (
                        <li key={row.model} className="flex items-baseline justify-between gap-3">
                          <span className="min-w-0 text-[#0B0F2B]">{modelName(row.model)}</span>
                          <Status tone={ready ? "ready" : "muted"}>{ready ? "Ready" : "Needs key"}</Status>
                        </li>
                      );
                    })}
                  </ul>
                </Fold>
              ) : null}
            </div>

            <Fold className="border-t border-[#E6E8EE] px-5 py-4 md:px-6" title="Add an account">
              <form
                className="space-y-4 pb-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void postPipe({
                    action: "add",
                    providerId: pipeId,
                    baseURL: pipeBase,
                    apiKey: pipeKey,
                    label: pipeLabel,
                    email: pipeEmail,
                    tier: pipeTier,
                  });
                }}
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Provider">
                    <select value={pipeId} onChange={(e) => applyPipe(e.target.value)} className={INPUT}>
                      {pipes.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                          {p.accounts ? ` (${p.accounts} working)` : ""}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Cost tier">
                    <select value={pipeTier} onChange={(e) => setPipeTier(e.target.value)} className={INPUT}>
                      <option value="gratis">Free, used first</option>
                      <option value="murah">Low cost, used second</option>
                      <option value="paid">Paid, used last</option>
                    </select>
                  </Field>
                </div>
                {PIPE_HINT[pipeId] ? <p className={BODY}>{PIPE_HINT[pipeId]}</p> : null}
                <Field label="API key">
                  <input
                    type="password"
                    autoComplete="off"
                    value={pipeKey}
                    onChange={(e) => setPipeKey(e.target.value)}
                    placeholder="Adds a new account, does not replace one"
                    className={INPUT}
                  />
                </Field>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Name">
                    <input value={pipeLabel} onChange={(e) => setPipeLabel(e.target.value)} placeholder="gratis-1" className={INPUT} />
                  </Field>
                  <Field label="Account email">
                    <input value={pipeEmail} onChange={(e) => setPipeEmail(e.target.value)} placeholder="you@studio.com" className={INPUT} />
                  </Field>
                  <Field label="Base URL">
                    <input value={pipeBase} onChange={(e) => setPipeBase(e.target.value)} className={INPUT} />
                  </Field>
                </div>
                <button type="submit" disabled={busy || !pipeKey} className={PRIMARY}>
                  {busy ? "Saving…" : "Add account"}
                </button>
              </form>
            </Fold>

            {accounts.length === 0 ? (
              <p className={cn(BODY, "border-t border-[#E6E8EE] px-5 py-6 md:px-6")}>
                {data ? "No accounts yet. Open Add an account and paste your first key." : "Loading…"}
              </p>
            ) : (
              grouped.map((g) => (
                <div key={g.id} className="border-t border-[#E6E8EE] px-5 pt-4 pb-2 md:px-6">
                  <h3 className="text-[13px] font-semibold text-[#0B0F2B]">{g.name}</h3>
                  <ul>
                    {g.rows.map((a) => (
                      <li
                        key={a.id}
                        className="grid items-center gap-x-6 gap-y-2 py-3 lg:grid-cols-[minmax(0,4fr)_minmax(0,3fr)_176px_216px]"
                      >
                        <div className="min-w-0">
                          <p className="flex flex-wrap items-center gap-x-3 text-sm font-medium text-[#0B0F2B]">
                            <span className="break-all">{a.label}</span>
                            <span title={a.lastError}>
                              <Status tone={statusTone(a.status, a.ready)}>{STATUS_LABEL[a.status] || a.status}</Status>
                            </span>
                          </p>
                          <p className="mt-0.5 text-[13px] text-[#4B5563]">
                            {TIER_LABEL[a.tier] || a.tier}
                            {typeof a.lastBalanceUsd === "number" ? (
                              <span className={a.lastBalanceUsd > 0.05 ? "" : "font-semibold text-[#B45309]"}>
                                , ${a.lastBalanceUsd.toFixed(2)} left
                              </span>
                            ) : null}
                            {typeof a.lastUsedUsd === "number" ? `, $${a.lastUsedUsd.toFixed(2)} used` : ""}
                          </p>
                        </div>
                        <div className="min-w-0">
                          <input
                            defaultValue={a.email || ""}
                            aria-label={`Email for ${g.name} ${a.label}`}
                            placeholder="Add account email"
                            onBlur={(e) => {
                              if (e.target.value !== (a.email || "")) {
                                void postPipe({ action: "patch", id: a.id, email: e.target.value });
                              }
                            }}
                            className={cn(INPUT, "mt-0 h-9 border-transparent bg-[#F3F4F8] text-[13px]! [&:hover]:border-[#D8DCE6]")}
                          />
                          {a.quotaUsername ? <p className="mt-1 text-[13px] text-[#4B5563]">User: {a.quotaUsername}</p> : null}
                        </div>
                        <div className="min-w-0 text-[13px] text-[#4B5563] tabular-nums">
                          <p className="truncate font-mono text-[12px]">{a.keyHint}</p>
                          <p className="mt-0.5">
                            {(a.okCount || 0) + (a.failCount || 0)} calls
                            {a.lastUsedAt ? `, last ${a.lastUsedAt.slice(0, 10)}` : ""}
                          </p>
                        </div>
                        <div className="flex gap-1 lg:justify-end">
                          <button type="button" disabled={busy} className={BUTTON} onClick={() => void postPipe({ action: "probe", id: a.id })}>
                            Check
                          </button>
                          {a.status !== "live" ? (
                            <button type="button" disabled={busy} className={BUTTON} onClick={() => void postPipe({ action: "revive", id: a.id })}>
                              Revive
                            </button>
                          ) : null}
                          <button type="button" disabled={busy} className={DANGER} onClick={() => void postPipe({ action: "delete", id: a.id })}>
                            Delete
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ))
            )}
          </section>

          <section id="scripts" className={cn(CARD, SPLIT)}>
            <div>
              <h2 className={H2}>Script writing</h2>
              <p className={cn(BODY, "mt-1.5")}>The text model used for scripts and general writing. One model is in use at a time.</p>
            </div>
            <div className="min-w-0">
              {data?.active && !savedActive ? (
                <p className={cn(BODY, "mb-3")}>
                  In use: <span className="font-semibold text-[#0B0F2B]">{data.active.name}</span> ({data.active.model}, {data.active.keyHint})
                </p>
              ) : null}
              {(data?.providers ?? []).length === 0 ? (
                <p className={BODY}>{data ? "No saved model yet." : "Loading…"}</p>
              ) : (
                <ul className="divide-y divide-[#E6E8EE] rounded-lg border border-[#E6E8EE]">
                  {(data?.providers ?? []).map((p) => {
                    const on = data?.activeId === p.id;
                    return (
                      <li key={p.id} className="flex items-center justify-between gap-4 px-4 py-3">
                        <div className="min-w-0">
                          <p className="flex flex-wrap items-center gap-x-3 text-sm font-medium text-[#0B0F2B]">
                            {p.name}
                            {on ? <Status tone="ready">In use</Status> : null}
                          </p>
                          <p className="mt-0.5 truncate font-mono text-[12px] text-[#4B5563]">
                            {p.model}, {p.keyHint}
                          </p>
                        </div>
                        {on ? (
                          <button type="button" disabled={busy} className={BUTTON} onClick={() => void post({ action: "deactivate" })}>
                            Turn off
                          </button>
                        ) : (
                          <button type="button" disabled={busy} className={BUTTON} onClick={() => void post({ action: "activate", id: p.id })}>
                            Use this
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
              <Fold className="mt-4 rounded-lg border border-[#E6E8EE] px-4 py-3" title="Add a model">
                <form
                  className="space-y-4 pb-1"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void post({ action: "add", preset, name, baseURL, model, apiKey });
                  }}
                >
                  <Field label="Preset">
                    <select value={preset} onChange={(e) => applyPreset(e.target.value)} className={INPUT}>
                      {(data?.presets ?? []).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  {hint ? <p className={BODY}>{hint}</p> : null}
                  <Field label="API key">
                    <input
                      type="password"
                      autoComplete="off"
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      placeholder="sk-or-v1-…"
                      className={INPUT}
                    />
                  </Field>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Name">
                      <input value={name} onChange={(e) => setName(e.target.value)} className={INPUT} />
                    </Field>
                    <Field label="Model">
                      <input value={model} onChange={(e) => setModel(e.target.value)} className={INPUT} />
                    </Field>
                  </div>
                  <Field label="Base URL">
                    <input value={baseURL} onChange={(e) => setBaseURL(e.target.value)} className={INPUT} />
                  </Field>
                  <button type="submit" disabled={busy || !apiKey} className={PRIMARY}>
                    {busy ? "Saving…" : "Save and use"}
                  </button>
                </form>
              </Fold>
            </div>
          </section>

          <section id="characters" className={cn(CARD, SPLIT)}>
            <div>
              <h2 className={H2}>Character prompts</h2>
              <p className={cn(BODY, "mt-1.5")}>
                Rewrites character prompts. LM Studio runs on this PC. OpenRouter runs online with your key.
              </p>
            </div>
            <div className="min-w-0">
              <div role="group" aria-label="Prompt rewriter" className="inline-flex rounded-lg border border-[#D8DCE6] p-1">
                {(["lmstudio", "openrouter"] as const).map((mode) => {
                  const on = data?.revamp?.mode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      disabled={busy}
                      aria-pressed={on}
                      onClick={() => void post({ action: "revamp-mode", mode })}
                      className={cn(
                        "h-8 rounded-md px-4 text-[13px]! font-medium! transition-colors",
                        on ? "bg-[#652DFF]/10 text-[#5424D6]" : "text-[#4B5563] [&:hover]:text-[#0B0F2B]",
                      )}
                    >
                      {mode === "lmstudio" ? "LM Studio" : "OpenRouter"}
                    </button>
                  );
                })}
              </div>
              <p className={cn(BODY, "mt-3 break-words")}>
                {data?.revamp?.active
                  ? `In use: ${data.revamp.active.name}, ${data.revamp.active.model}, ${data.revamp.active.baseURL}`
                  : "Both are off. The script writing model is used instead, then a simple local rewrite."}
              </p>
              <form
                className="mt-4 flex items-end gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void post({ action: "revamp", apiKey: revampKey });
                  setRevampKey("");
                }}
              >
                <div className="min-w-0 flex-1">
                  <Field label="OpenRouter key (optional)">
                    <input
                      type="password"
                      autoComplete="off"
                      value={revampKey}
                      onChange={(e) => setRevampKey(e.target.value)}
                      placeholder={data?.revamp?.openrouter ? "Saved. Paste a new key to replace it." : "sk-or-v1-…"}
                      className={INPUT}
                    />
                  </Field>
                </div>
                <button type="submit" disabled={busy || !revampKey} className={cn(BUTTON, "h-10")}>
                  Save key
                </button>
              </form>
            </div>
          </section>

          <section id="voice" className={cn(CARD, SPLIT)}>
            <div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h2 className={H2}>Voice</h2>
                <Status tone={vsProbe?.ok ? "ready" : "off"}>{vsProbe?.ok ? "Online" : "Offline"}</Status>
              </div>
              <p className={cn(BODY, "mt-1.5")}>VoiceStudio makes voiceovers on this PC. Voice jobs wait while the GPU is busy.</p>
              {vsProbe?.ok ? null : (
                <p className={cn(BODY, "mt-2")}>
                  Start VoiceStudio, then save again to retry.{vsProbe?.error ? ` Last error: ${vsProbe.error}` : ""}
                </p>
              )}
            </div>
            <form
              className="min-w-0 space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void (async () => {
                setBusy(true);
                setError("");
                try {
                  const res = await fetch("/api/settings/voice", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ baseURL: vsBase, apiKey: vsKey || undefined, voice: vsVoice }),
                  });
                  const json = await res.json();
                  if (!res.ok) throw new Error(json.error || "failed");
                  setVsProbe(json.probe || null);
                  setVsKey("");
                } catch (err) {
                  setError(err instanceof Error ? err.message : String(err));
                } finally {
                  setBusy(false);
                }
              })();
              }}
            >
              <Field label="Base URL">
                <input value={vsBase} onChange={(e) => setVsBase(e.target.value)} className={INPUT} />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Default voice ID">
                  <input value={vsVoice} onChange={(e) => setVsVoice(e.target.value)} className={INPUT} />
                </Field>
                <Field label="API key (optional on this PC)">
                  <input type="password" autoComplete="off" value={vsKey} onChange={(e) => setVsKey(e.target.value)} placeholder="local" className={INPUT} />
                </Field>
              </div>
              <button type="submit" disabled={busy} className={cn(BUTTON, "h-10")}>
                Save voice settings
              </button>
            </form>
          </section>

          <section id="cookies" className={cn(CARD, SPLIT)}>
            <div>
              <h2 className={H2}>Research cookies</h2>
              <p className={cn(BODY, "mt-1.5")}>
                Lets{" "}
                <Link href="/intelligence/research" className="font-semibold underline decoration-[#652DFF]/40 underline-offset-4">
                  <span className="text-[#652DFF]">Research</span>
                </Link>{" "}
                open TikTok, YouTube, Instagram, and X pages that need a login. Cookies stay on this PC and are not shown again.
              </p>
              <p className="mt-3">
                <Status tone={cookieStatus?.saved ? "ready" : "muted"}>
                  {cookieStatus?.saved ? `Saved${cookieDetail}` : "Not saved. Only public pages work."}
                </Status>
              </p>
            </div>
            <div className="min-w-0">
              <Field label="Cookies">
                <textarea
                  value={cookieDraft}
                  onChange={(e) => setCookieDraft(e.target.value)}
                  rows={4}
                  placeholder="sessionid=…; tt_chain_token=… or paste cookies.txt"
                  className={cn(INPUT, "h-auto min-h-[6.5rem] py-2.5 leading-relaxed!")}
                />
              </Field>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy || !cookieDraft.trim()}
                  className={cn(BUTTON, "h-10")}
                  onClick={() => {
                    void (async () => {
                  setBusy(true);
                  setError("");
                  try {
                    const t = cookieDraft.trim();
                    const netscape = /^#\s*Netscape/i.test(t) || /\tTRUE\t/.test(t) || /\tFALSE\t/.test(t);
                    const res = await fetch("/api/research/cookies", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify(
                        netscape ? { netscape: t } : { header: t.replace(/^Cookie:\s*/i, "") },
                      ),
                    });
                    const json = await res.json();
                    if (!res.ok) throw new Error(json.error || "failed");
                    setCookieStatus(json);
                    setCookieDraft("");
                  } catch (err) {
                    setError(err instanceof Error ? err.message : String(err));
                  } finally {
                    setBusy(false);
                  }
                })();
                  }}
                >
                  Save cookies
                </button>
                <button
                  type="button"
                  disabled={busy || !cookieStatus?.saved}
                  className={cn(DANGER, "h-10")}
                  onClick={() => {
                    void (async () => {
                  await fetch("/api/research/cookies", { method: "DELETE" });
                  setCookieDraft("");
                  const json = await fetch("/api/research/cookies").then((r) => r.json());
                  setCookieStatus(json);
                })();
                  }}
                >
                  Clear saved cookies
                </button>
              </div>
              <Fold className="mt-4" title={<span className="text-[13px]">How to get cookies</span>}>
                <ol className={cn(BODY, "list-decimal space-y-1.5 pl-5")}>
                  <li>
                    Best option: export with the <strong>Get cookies.txt LOCALLY</strong> extension and paste the file here.
                  </li>
                  <li>Or open the site in Chrome while logged in and press F12.</li>
                  <li>Go to Network, pick the first document request, and copy the Cookie value under Request Headers.</li>
                </ol>
              </Fold>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
