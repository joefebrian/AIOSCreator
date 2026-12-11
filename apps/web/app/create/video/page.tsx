"use client";

import { useEffect, useRef, useState } from "react";
import { Btn, Page, Surface } from "@/components/ui";
import { estimateUsd, money } from "@/lib/cloud-rates";
import { pollJob } from "@/lib/http";
import { cn } from "@/lib/cn";

type RefItem = { url: string; kind: "image" | "video"; name: string };
type Clip = { id: string; status: string; mediaUrl?: string; error?: string; createdAt?: string; input?: string };

const DURATIONS = [4, 5, 7, 10, 15];
const RATIOS = ["9:16", "16:9", "1:1"] as const;

function imageTag(index: number) {
  return `@Image ${index}`;
}

export default function FreestyleVideoPage() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [prompt, setPrompt] = useState("");
  const [refs, setRefs] = useState<RefItem[]>([]);
  const [ratio, setRatio] = useState<(typeof RATIOS)[number]>("9:16");
  const [duration, setDuration] = useState(5);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [progress, setProgress] = useState("");
  const [result, setResult] = useState("");
  const [recent, setRecent] = useState<Clip[]>([]);

  const images = refs.filter((item) => item.kind === "image");
  const video = refs.find((item) => item.kind === "video");

  useEffect(() => {
    fetch("/api/jobs?source=freestyle")
      .then((res) => res.json())
      .then((json) => setRecent(Array.isArray(json.jobs) ? json.jobs : []))
      .catch(() => undefined);
  }, [result]);

  function mention(tag: string) {
    setPrompt((cur) => (cur.includes(tag) ? cur : `${cur.trim()} ${tag}`.trim()));
  }

  async function addFiles(list: FileList | File[]) {
    const files = [...list];
    if (!files.length) return;
    setError("");
    setBusy("upload");
    try {
      const next = [...refs];
      for (const file of files) {
        const image = file.type.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(file.name);
        const videoFile = file.type.startsWith("video/") || /\.(mp4|webm|mov)$/i.test(file.name);
        if (!image && !videoFile) throw new Error("Use a png, jpeg, webp, mp4, webm, or mov.");
        if (image && next.filter((item) => item.kind === "image").length >= 3) throw new Error("Three images is the limit.");
        if (videoFile && next.some((item) => item.kind === "video")) throw new Error("One reference clip at a time.");
        const form = new FormData();
        form.set("file", file);
        const res = await fetch("/api/create/video", { method: "POST", body: form });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Upload failed.");
        const item: RefItem = { url: json.mediaUrl, kind: json.kind, name: file.name };
        if (videoFile) {
          const at = next.findIndex((row) => row.kind === "video");
          if (at >= 0) next.splice(at, 1);
        }
        next.push(item);
        if (image) mention(imageTag(next.filter((row) => row.kind === "image").length));
        if (videoFile) mention("@Video 1");
      }
      setRefs(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy("");
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function generate() {
    setError("");
    setProgress("");
    setBusy("generate");
    try {
      const res = await fetch("/api/create/video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          imageUrls: images.map((item) => item.url),
          videoUrl: video?.url || "",
          durationSec: duration,
          ratio,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Seedance did not start.");
      const job = await pollJob(json.id, (row) => setProgress(row.progress || "Seedance is drawing the clip…"));
      if (job.status === "failed") throw new Error(job.error || "Seedance failed.");
      if (!job.mediaUrl) throw new Error("Seedance finished with no video.");
      setResult(job.mediaUrl);
      setProgress("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setProgress("");
    } finally {
      setBusy("");
    }
  }

  return (
    <Page
      kicker="CREATE · VIDEO"
      title="Video"
      description="Seedance 2.5. Write a prompt and drop an image or a clip. No character lock. A face photo is refused until the BytePlus portrait library is subscribed."
    >
      <Surface className="mx-auto min-w-0 max-w-3xl">
        <div
          className="min-w-0 rounded-2xl border border-[#E6E8EE] bg-[#F8F9FC] p-3"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            if (event.dataTransfer.files.length) void addFiles(event.dataTransfer.files);
          }}
        >
          <div className="flex min-w-0 gap-3">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={Boolean(busy)}
              className="grid h-16 w-16 shrink-0 place-items-center rounded-xl border border-dashed border-[#D8DCE6] bg-white text-[11px] font-semibold text-[#6B7280] disabled:opacity-40"
            >
              {busy === "upload" ? "…" : "Add"}
            </button>
            <textarea
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              rows={4}
              placeholder="Describe the video. Mention a reference as @Image 1 or @Video 1."
              className="min-h-16 w-full min-w-0 resize-y bg-transparent text-sm text-[#0B0F2B] outline-none placeholder:text-[#9CA3AF]"
              aria-label="Video prompt"
            />
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime"
            multiple
            className="hidden"
            onChange={(event) => {
              if (event.target.files) void addFiles(event.target.files);
            }}
          />
          {refs.length ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {refs.map((item) => {
                const label = item.kind === "video" ? "@Video 1" : imageTag(images.findIndex((row) => row.url === item.url) + 1);
                return (
                  <div key={item.url} className="relative">
                    {item.kind === "image" ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.url} alt="" className="h-16 w-12 rounded-lg object-cover" />
                    ) : (
                      <video src={item.url} className="h-16 w-12 rounded-lg bg-black object-cover" muted />
                    )}
                    <button
                      type="button"
                      aria-label={`Remove ${label}`}
                      onClick={() => setRefs((cur) => cur.filter((row) => row.url !== item.url))}
                      className="absolute -right-1 -top-1 grid h-4 w-4 place-items-center rounded-full bg-[#111827] text-[10px] text-white"
                    >
                      ×
                    </button>
                    <p className="mt-0.5 w-12 truncate text-center text-[9px] font-semibold text-[#6B7280]">{label}</p>
                  </div>
                );
              })}
            </div>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-white px-2.5 py-1 text-[12px] font-semibold text-[#374151]">Seedance 2.5</span>
            <label className="text-[12px] font-semibold text-[#374151]">
              <span className="sr-only">Ratio</span>
              <select
                aria-label="Ratio"
                value={ratio}
                disabled={Boolean(video) || Boolean(busy)}
                onChange={(event) => setRatio(event.target.value as (typeof RATIOS)[number])}
                className="rounded-full border border-[#E6E8EE] bg-white px-2 py-1 disabled:opacity-50"
              >
                {RATIOS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <span className="text-[12px] font-semibold text-[#6B7280]">720p</span>
            <label className="text-[12px] font-semibold text-[#374151]">
              <span className="sr-only">Duration</span>
              <select
                aria-label="Duration"
                value={duration}
                disabled={Boolean(video) || Boolean(busy)}
                onChange={(event) => setDuration(Number(event.target.value))}
                className="rounded-full border border-[#E6E8EE] bg-white px-2 py-1 disabled:opacity-50"
              >
                {DURATIONS.map((item) => (
                  <option key={item} value={item}>
                    {item}s
                  </option>
                ))}
              </select>
            </label>
            {images.map((_, index) => (
              <button key={index} type="button" onClick={() => mention(imageTag(index + 1))} className="text-[12px] font-semibold text-[#652DFF]">
                {imageTag(index + 1)}
              </button>
            ))}
            {video ? (
              <button type="button" onClick={() => mention("@Video 1")} className="text-[12px] font-semibold text-[#652DFF]">
                @Video 1
              </button>
            ) : null}
          </div>
          <div className="mt-3 flex flex-col gap-2">
            <span className="text-[12px] font-semibold text-[#6B7280]">
              {video
                ? "Length follows the clip"
                : `~${money(estimateUsd({ model: "seedance-2-5", durationSec: duration, ok: true })?.usd || 0)} / ${duration}s`}
            </span>
            <Btn type="button" className="w-full whitespace-nowrap" disabled={Boolean(busy) || (!prompt.trim() && !refs.length)} onClick={() => void generate()}>
              {busy === "generate" ? "Generating…" : "Generate"}
            </Btn>
          </div>
        </div>
        {video ? <p className="mt-2 text-[12px] text-[#6B7280]">A reference clip keeps its own length and frame. Seedance accepts 4–30s.</p> : null}
        {progress ? <p className="mt-3 text-[13px] font-semibold text-[#374151]">{progress}</p> : null}
        {error ? <p className="mt-3 text-[13px] font-semibold text-[#E11D48]">{error}</p> : null}
        {result ? (
          <video src={result} controls className={cn("mt-4 w-full rounded-xl bg-black", ratio === "9:16" ? "max-h-[640px]" : "")} />
        ) : null}
      </Surface>
      {recent.length ? (
        <div className="mx-auto mt-6 max-w-3xl">
          <p className="text-[12px] font-semibold text-[#6B7280]">Recent</p>
          <div className="mt-2 flex gap-2 overflow-x-auto">
            {recent.map((clip) => (
              <button key={clip.id} type="button" onClick={() => clip.mediaUrl && setResult(clip.mediaUrl)} className="w-24 shrink-0 text-left">
                {clip.mediaUrl ? (
                  <video src={clip.mediaUrl} className="aspect-[9/16] w-full rounded-lg bg-black object-cover" muted />
                ) : (
                  <div className="grid aspect-[9/16] w-full place-items-center rounded-lg bg-white text-[10px] font-semibold text-[#9CA3AF]">
                    {clip.status}
                  </div>
                )}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </Page>
  );
}
