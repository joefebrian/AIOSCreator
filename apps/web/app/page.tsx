import Link from "next/link";
import { ArrowUpRight, Clapperboard, Film, Image as Photo, Package, UserRound } from "lucide-react";
import { Pill } from "@/components/ui";
import { listJobs } from "@/lib/store";
import { listBatches } from "@/lib/ugc-v3/batches";
import { isActive } from "@/lib/ugc-v3/studio";
import "@/components/create/factory.css";

export const dynamic = "force-dynamic";

const formats = [
  { title: "Video", icon: Film, href: "/create/ugc", description: "Ikuti pembuka video referensi, buat konsep baru, atau potong video lokal." },
  { title: "Carousel", icon: Photo, href: "/create/ugc?tab=carousel", description: "Susun slide dari foto katalog atau gambar AI. Edit teks dan unduh ZIP." },
  { title: "Short Drama", icon: Clapperboard, href: "/create/ugc?tab=drama", description: "Siapkan dialog per negara dan lanjutkan ke storyboard per episode." },
];

export default function HomePage() {
  const jobs = listJobs().slice(0, 8);
  const recent = listBatches().slice(0, 5);
  return (
    <div className="fc-root">
      <div className="fc-header">
        <h1>Studio afiliasi</h1>
        <div className="flex gap-4">
          <Link href="/commerce/products"><Package size={16} />Produk</Link>
          <Link href="/create/characters"><UserRound size={16} />Kreator</Link>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        {formats.map(({ title, description, href, icon: Icon }, i) => (
          <Link className="group !block hover:!no-underline" key={title} href={href}>
            <div className={`h-full rounded-2xl border p-6 transition hover:border-[#8459ff] ${i ? "border-[#e2e5ee] bg-white text-[#13162c]" : "border-[#191637] bg-[#191637] text-white"}`}>
              <div className="flex items-center justify-between">
                <Icon size={24} className={i ? "text-[#652dff]" : "text-[#bba5ff]"} />
                <ArrowUpRight size={18} className="transition group-hover:translate-x-1" />
              </div>
              <div className="mt-8 text-xl font-bold tracking-tight">{title}</div>
              <p className="mt-1 text-[13px] font-normal leading-relaxed opacity-80">{description}</p>
            </div>
          </Link>
        ))}
      </div>
      <div className="fc-between mt-8 mb-3"><h2>Produksi terakhir</h2><Link href="/create/ugc?tab=history">Semua hasil <ArrowUpRight size={15} /></Link></div>
      <section className="fc-panel">
        {recent.map((batch) => <div key={batch.id} className="fc-block">
          <div className="fc-between">
            <strong>{batch.name}</strong>
            <span>{isActive(batch) ? "Diproses" : `${batch.results.filter((row) => row.file).length}/${batch.results.length} selesai`}</span>
          </div>
          <div className="fc-between fc-muted"><span>{batch.recipe.engine} · {batch.results.map((row) => row.market).join(" / ")}</span><span>{new Date(batch.createdAt).toLocaleDateString("id-ID")}</span></div>
        </div>)}
        {!recent.length && <div className="fc-block"><div className="fc-between">
          <span>Mulai dengan satu SKU untuk membuat versi di tujuh negara.</span>
          <Link href="/commerce/products">Buka katalog <ArrowUpRight size={15} /></Link>
        </div></div>}
      </section>
      {jobs.length > 0 && <details className="mt-6">
        <summary>Antrean studio lainnya</summary>
        <ul className="mt-2 overflow-hidden rounded-2xl border border-[#E6E8EE] bg-white">
          {jobs.map((job) => (
            <li
              key={job.id}
              className="flex items-center justify-between gap-3 border-b border-[#E6E8EE] px-4 py-3 text-sm last:border-b-0"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Pill tone={job.status === "completed" ? "ready" : job.status === "failed" ? "off" : "warn"}>
                  {job.status}
                </Pill>
                <span className="truncate">{jobLine(job)}</span>
              </span>
              <span className="shrink-0 text-[11px] text-[#9CA3AF]">{job.kind}</span>
            </li>
          ))}
        </ul>
      </details>}
    </div>
  );
}

function jobLine(job: { script?: { title?: string }; input?: string; kind: string }) {
  const raw = (job.script?.title || job.input || job.kind).replace(/\s+/g, " ").trim();
  return raw.length > 90 ? `${raw.slice(0, 87)}…` : raw;
}
