"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";

type ShopeeMarkets = { id?: string; my?: string; th?: string; sg?: string; ph?: string };

type Program = {
  id: string;
  name: string;
  field: string;
  placeholder: string;
  hint: string;
  tag: string;
  live: boolean;
  markets?: ShopeeMarkets;
};

const SHOPEE_FIELDS: { id: keyof ShopeeMarkets; label: string }[] = [
  { id: "id", label: "Indonesia" },
  { id: "my", label: "Malaysia" },
  { id: "th", label: "Thailand" },
  { id: "sg", label: "Singapore" },
  { id: "ph", label: "Philippines" },
];

type Involve = { hasKey: boolean; hasSecret: boolean; offerMy: number; offerTh: number };

const CARD = "overflow-hidden rounded-xl border border-[#E6E8EE] bg-white";
const LABEL = "block text-[13px]! font-medium! text-[#374151]";
const INPUT =
  "h-10 rounded-lg border border-[#D8DCE6] bg-white px-3 text-sm! font-normal! text-[#0B0F2B] tabular-nums outline-none transition-colors placeholder:text-[#6B7280] focus:border-[#652DFF] focus:ring-2 focus:ring-[#652DFF]/25";
const SAVE =
  "h-10 shrink-0 rounded-lg border border-[#D8DCE6] bg-white px-4 text-[13px]! font-semibold! text-[#0B0F2B] transition-colors [&:hover:enabled]:border-[#652DFF] [&:hover:enabled]:text-[#652DFF] disabled:cursor-not-allowed disabled:opacity-45";
const HINTS: Record<string, string> = {
  amazon: "Your tag is added to amazon.com imports. Links you already pasted stay as they are. Japan and Singapore are not tagged.",
  shopee: "One affiliate ID per country. Short links you already pasted stay as they are.",
  aliexpress: "Paste the affiliate link on each product. This ID is only stored for scripts.",
  "tiktok-shop": "Not connected yet. For now, keep the shop link on each product.",
};

function statusLabel(p: Program) {
  if (p.id === "shopee") {
    const count = SHOPEE_FIELDS.filter((field) => p.markets?.[field.id]).length;
    return count ? `${count} of ${SHOPEE_FIELDS.length} countries` : "Not set";
  }
  return p.live ? "Saved" : "Not set";
}

function Status({ on, label }: { on: boolean; label: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-[13px]", on ? "text-[#047857]" : "text-[#4B5563]")}>
      <span aria-hidden className={cn("h-1.5 w-1.5 rounded-full", on ? "bg-[#10B981]" : "bg-[#9CA3AF]")} />
      {label}
    </span>
  );
}

function draftsFrom(rows: Program[]) {
  const draft: Record<string, string> = {};
  for (const row of rows) {
    draft[row.id] = row.tag;
    if (row.id === "shopee") {
      for (const field of SHOPEE_FIELDS) draft[`shopee.${field.id}`] = row.markets?.[field.id] || "";
    }
  }
  return draft;
}

export default function ProgramsPage() {
  const [programs, setPrograms] = useState<Program[]>([]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [involve, setInvolve] = useState<Involve>({ hasKey: false, hasSecret: false, offerMy: 0, offerTh: 0 });
  const [involveDraft, setInvolveDraft] = useState({ key: "", secret: "", offerMy: "", offerTh: "" });
  const [lookupQ, setLookupQ] = useState("");
  const [lookupRows, setLookupRows] = useState<{ name: string; url: string; reward: string; cookieDays: number; stars: number }[]>([]);
  const [lookupNote, setLookupNote] = useState("");

  async function load() {
    const res = await fetch("/api/commerce/programs");
    const json = await res.json();
    const rows = (json.programs || []) as Program[];
    const nextInvolve = (json.involve || { hasKey: false, hasSecret: false, offerMy: 0, offerTh: 0 }) as Involve;
    setPrograms(rows);
    setDraft(draftsFrom(rows));
    setInvolve(nextInvolve);
    setInvolveDraft({ key: "", secret: "", offerMy: nextInvolve.offerMy ? String(nextInvolve.offerMy) : "", offerTh: nextInvolve.offerTh ? String(nextInvolve.offerTh) : "" });
    setLoaded(true);
  }

  useEffect(() => {
    void load().catch((err) => {
      setError(err instanceof Error ? err.message : String(err));
      setLoaded(true);
    });
  }, []);

  async function save(id: string) {
    setBusy(id);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/commerce/programs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          id === "shopee"
            ? {
                id,
                indonesia: draft["shopee.id"] || "",
                my: draft["shopee.my"] || "",
                th: draft["shopee.th"] || "",
                sg: draft["shopee.sg"] || "",
                ph: draft["shopee.ph"] || "",
              }
            : { id, tag: draft[id] || "" },
        ),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "save failed");
      const rows = (json.programs || []) as Program[];
      setPrograms(rows);
      setDraft(draftsFrom(rows));
      setNotice(`${rows.find((p) => p.id === id)?.name || "Program"} saved.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy("");
    }
  }

  async function saveInvolveForm() {
    setBusy("involve");
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/commerce/programs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: "involve", ...involveDraft }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "save failed");
      const nextInvolve = json.involve as Involve;
      setInvolve(nextInvolve);
      setInvolveDraft({ key: "", secret: "", offerMy: nextInvolve.offerMy ? String(nextInvolve.offerMy) : "", offerTh: nextInvolve.offerTh ? String(nextInvolve.offerTh) : "" });
      setNotice("Involve Asia saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy("");
    }
  }

  async function lookup(event: React.FormEvent) {
    event.preventDefault();
    setBusy("lookup");
    setError("");
    setLookupNote("");
    setLookupRows([]);
    try {
      const res = await fetch(`/api/commerce/programs/lookup?q=${encodeURIComponent(lookupQ.trim())}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "lookup failed");
      setLookupRows(json.programs || []);
      setLookupNote(json.note || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy("");
    }
  }

  const ORDER = ["amazon", "shopee", "aliexpress", "tiktok-shop"];
  const sorted = [...programs].sort((a, b) => (ORDER.indexOf(a.id) + 1 || 99) - (ORDER.indexOf(b.id) + 1 || 99));
  const saved = programs.filter((p) => p.live).length;
  const involveSaved = involve.hasKey && involve.hasSecret;

  function row(p: Program) {
    const shopee = p.id === "shopee";
    return (
      <form
        key={p.id}
        className="grid gap-x-10 gap-y-4 p-5 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:p-6"
        onSubmit={(e) => {
          e.preventDefault();
          void save(p.id);
        }}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h3 className="text-[15px] font-semibold text-[#0B0F2B]">{p.name}</h3>
            <Status on={p.live} label={statusLabel(p)} />
          </div>
          <p className="mt-1.5 max-w-[52ch] text-[13px] leading-relaxed text-[#4B5563]">{HINTS[p.id] ?? p.hint}</p>
        </div>
        {shopee ? (
          <div>
            <div className="grid gap-x-3 gap-y-4 sm:grid-cols-2">
              {SHOPEE_FIELDS.map((field) => {
                const fieldName = field.id === "id" ? "shopee-indonesia" : `shopee-${field.id}`;
                return (
                  <label key={field.id} htmlFor={fieldName} className={LABEL}>
                    {field.label}
                    <input
                      id={fieldName}
                      name={fieldName}
                      value={draft[`shopee.${field.id}`] ?? ""}
                      placeholder="Affiliate ID"
                      inputMode="numeric"
                      autoComplete="off"
                      aria-label={`${field.label} Affiliate ID`}
                      onChange={(e) => setDraft((cur) => ({ ...cur, [`shopee.${field.id}`]: e.target.value }))}
                      className={cn(INPUT, "mt-1.5 w-full")}
                    />
                  </label>
                );
              })}
              <div className="flex items-end sm:justify-end">
                <button type="submit" disabled={busy === p.id} className={SAVE}>
                  {busy === p.id ? "Saving" : "Save"}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div>
            <label htmlFor={`program-${p.id}`} className={LABEL}>
              {p.field}
            </label>
            <div className="mt-1.5 flex gap-3">
              <input
                id={`program-${p.id}`}
                name={`program-${p.id}`}
                value={draft[p.id] ?? ""}
                placeholder={p.placeholder}
                autoComplete="off"
                onChange={(e) => setDraft((cur) => ({ ...cur, [p.id]: e.target.value }))}
                className={cn(INPUT, "min-w-0 flex-1")}
              />
              <button type="submit" disabled={busy === p.id} className={SAVE}>
                {busy === p.id ? "Saving" : "Save"}
              </button>
            </div>
          </div>
        )}
      </form>
    );
  }

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 md:px-8">
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-[#0B0F2B]">Affiliate Programs</h1>
          <p className="mt-1.5 max-w-[68ch] text-sm leading-relaxed text-[#4B5563]">
            Save your affiliate IDs once. Then import a listing on{" "}
            <Link href="/commerce/products" className="font-semibold underline decoration-[#652DFF]/40 underline-offset-4">
              <span className="text-[#652DFF]">Products</span>
            </Link>
            , check the click link under Price, and make the video.
          </p>
        </div>
        <p className="text-sm text-[#4B5563]">{loaded ? `${saved} of ${programs.length} set up` : "Loading"}</p>
      </header>

      <div aria-live="polite">
        {error ? <p className="mt-5 rounded-lg bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C]">{error}</p> : null}
        {notice ? <p className="mt-5 rounded-lg bg-[#ECFDF5] px-4 py-3 text-sm text-[#047857]">{notice}</p> : null}
      </div>

      <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <section aria-label="Your programs" className={cn(CARD, "min-h-[480px] divide-y divide-[#E6E8EE]")}>
          {sorted.map(row)}
        </section>
        <div className="grid items-start gap-6 md:grid-cols-2 xl:grid-cols-1">
          <form className={cn(CARD, "p-5")} onSubmit={(event) => void lookup(event)}>
            <h2 className="text-[15px] font-semibold text-[#0B0F2B]">Find other programs</h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[#4B5563]">
              Search the public directory. This does not change your saved IDs.
            </p>
            <div className="mt-4 flex gap-3">
              <label htmlFor="program-lookup" className="sr-only">
                Program name
              </label>
              <input
                id="program-lookup"
                name="program-lookup"
                value={lookupQ}
                onChange={(event) => setLookupQ(event.target.value)}
                placeholder="Program name"
                className={cn(INPUT, "min-w-0 flex-1")}
              />
              <button type="submit" disabled={busy === "lookup" || lookupQ.trim().length < 2} className={SAVE}>
                {busy === "lookup" ? "Searching" : "Look up"}
              </button>
            </div>
            {lookupNote ? <p className="mt-3 text-[13px] text-[#4B5563]">{lookupNote}</p> : null}
            {lookupRows.length ? (
              <ul className="mt-3 divide-y divide-[#E6E8EE]">
                {lookupRows.map((item) => (
                  <li key={item.name} className="py-2.5 text-[13px]">
                    <p className="font-semibold text-[#0B0F2B]">{item.name}</p>
                    {item.reward || item.cookieDays ? (
                      <p className="mt-0.5 text-[#4B5563]">
                        {[item.reward, item.cookieDays ? `${item.cookieDays} day cookie` : ""].filter(Boolean).join(", ")}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </form>

          <form
            className={cn(CARD, "p-5")}
            onSubmit={(e) => {
              e.preventDefault();
              void saveInvolveForm();
            }}
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h2 className="text-[15px] font-semibold text-[#0B0F2B]">Involve Asia</h2>
              <Status on={false} label={involveSaved ? "Saved, not used yet" : "Not set"} />
            </div>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[#4B5563]">
              You can store the key here, but imports do not use it for Shopee links.
            </p>
            <div className="mt-4 grid gap-4">
              <label htmlFor="involve-key" className={LABEL}>
                API key
                <input
                  id="involve-key"
                  name="involve-key"
                  className={cn(INPUT, "mt-1.5 w-full")}
                  type="password"
                  autoComplete="off"
                  value={involveDraft.key}
                  placeholder={involve.hasKey ? "Saved. Leave blank to keep." : "Publisher API key"}
                  onChange={(e) => setInvolveDraft((cur) => ({ ...cur, key: e.target.value }))}
                />
              </label>
              <label htmlFor="involve-secret" className={LABEL}>
                API secret
                <input
                  id="involve-secret"
                  name="involve-secret"
                  className={cn(INPUT, "mt-1.5 w-full")}
                  type="password"
                  autoComplete="off"
                  value={involveDraft.secret}
                  placeholder={involve.hasSecret ? "Saved. Leave blank to keep." : "Publisher API secret"}
                  onChange={(e) => setInvolveDraft((cur) => ({ ...cur, secret: e.target.value }))}
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label htmlFor="involve-offer-my" className={LABEL}>
                  Malaysia offer ID
                  <input
                    id="involve-offer-my"
                    name="involve-offer-my"
                    className={cn(INPUT, "mt-1.5 w-full")}
                    inputMode="numeric"
                    autoComplete="off"
                    value={involveDraft.offerMy}
                    placeholder="Offer ID"
                    onChange={(e) => setInvolveDraft((cur) => ({ ...cur, offerMy: e.target.value }))}
                  />
                </label>
                <label htmlFor="involve-offer-th" className={LABEL}>
                  Thailand offer ID
                  <input
                    id="involve-offer-th"
                    name="involve-offer-th"
                    className={cn(INPUT, "mt-1.5 w-full")}
                    inputMode="numeric"
                    autoComplete="off"
                    value={involveDraft.offerTh}
                    placeholder="Offer ID"
                    onChange={(e) => setInvolveDraft((cur) => ({ ...cur, offerTh: e.target.value }))}
                  />
                </label>
              </div>
            </div>
            <div className="mt-4 flex justify-end">
              <button type="submit" disabled={busy === "involve"} className={SAVE}>
                {busy === "involve" ? "Saving" : "Save"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
