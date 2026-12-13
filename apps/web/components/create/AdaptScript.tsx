import { useState } from "react";
import { Languages } from "lucide-react";
import { COPY, type Variant } from "@/lib/ugc-v3/studio";

type Translation = Pick<Variant, "market" | "locale" | "lines">;
export function AdaptScript({ source, variants, allowQwen, onClose, onApply }: {
  source: Variant; variants: Variant[]; allowQwen: boolean; onClose: () => void; onApply: (rows: Translation[]) => void;
}) {
  const [provider, setProvider] = useState("local");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [rows, setRows] = useState<Translation[]>([]);
  const [excluded, setExcluded] = useState<string[]>([]);
  const targets = variants.filter((item) => item.market !== source.market).map(({ market, locale }) => ({ market, locale }));
  const chosen = rows.filter((row) => !excluded.includes(row.market));
  const cloud = provider === "qwen";
  async function adapt() {
    setBusy(true); setError("");
    try {
      const res = await fetch("/api/ugc/recreate/adapt", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source: { market: source.market, locale: source.locale, lines: source.lines }, targets, provider, confirmed: true }),
      });
      const result = await res.json();
      if (!res.ok) throw Error(result.error);
      setRows(result.variants);
    } catch (err) { setError(err instanceof Error ? err.message : "Gagal mengadaptasi naskah."); }
    finally { setBusy(false); }
  }
  return <>
    <h2><Languages size={17} />Adaptasi dari {source.market}</h2>
    <p lang={source.locale}>{source.lines.join(" ")}</p>
    {rows.length ? <>
      <p className="fc-muted">Cek arti, klaim dan panjang teks. Hanya negara yang dicentang akan memakai naskah ini.</p>
      {rows.map((row) => <div key={row.market} className="fc-summary">
        <label className="fc-check"><input type="checkbox" checked={!excluded.includes(row.market)} onChange={(e) => setExcluded(e.target.checked ? excluded.filter((id) => id !== row.market) : [...excluded, row.market])} />
          {row.market} · {COPY[row.locale].language}</label>
        <div lang={row.locale}>{row.lines.map((line, i) => <p key={i}>{line}</p>)}</div>
      </div>)}
    </> : <>
      <p className="fc-muted">Tujuan {targets.map((row) => row.market).join(", ")}. Cek hasilnya dulu sebelum mengganti naskah.</p>
      <select value={provider} aria-label="Penerjemah" disabled={busy} onChange={(e) => setProvider(e.target.value)}>
        <option value="local">LM Studio · Lokal · $0</option>
        <option value="qwen" disabled={!allowQwen}>Qwen · Cloud · {allowQwen ? "Estimasi $0.01" : "Perlu key Qwen"}</option>
      </select>
      <p className="fc-muted">{cloud ? "Naskah dan pilihan bahasa dikirim ke Qwen di DashScope." : "Jalankan model chat di LM Studio pada mesin server, port 1234."}</p>
    </>}
    {error && <p role="alert" className="fc-alert">{error}</p>}
    <div className="fc-between">
      <button className="fc-secondary" disabled={busy} onClick={onClose}>Batal</button>
      {rows.length ? <button className="fc-primary" disabled={!chosen.length} onClick={() => onApply(chosen)}>Terapkan ke {chosen.length} negara</button> :
        <button className="fc-primary" disabled={busy} onClick={() => void adapt()}>{busy ? "Mengadaptasi…" : cloud ? "Kirim ke Qwen · ~$0.01" : "Adaptasi lokal"}</button>}
    </div>
  </>;
}
