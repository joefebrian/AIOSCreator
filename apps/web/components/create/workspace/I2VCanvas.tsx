"use client";

import { useSelectionTask } from "./useSelectionTask";
import { useState } from "react";
import { CharacterSelectContent, type SelectAsset } from "@/components/create/CharacterSelectContent";
import { thumbSrc } from "@/lib/media-url";

export type I2VStill = { url: string; label: string };

export function I2VCanvas({
  name,
  refImage,
  setRefImage,
  identity,
  stills,
  inspiration,
  prompt,
  setPrompt,
}: {
  name: string;
  refImage: string;
  setRefImage: (v: string) => void;
  identity: string | null;
  stills: I2VStill[];
  inspiration: SelectAsset[];
  prompt: string;
  setPrompt: (v: string) => void;
}) {
  const [picker, setPicker] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const upload = useSelectionTask(refImage);
  function beginUpload() {
    setUploadError("");
    return upload.begin();
  }

  function choose(url: string) {
    upload.invalidate();
    setUploadError("");
    setRefImage(url);
  }
  const library = stills.filter((s) => s.url);
  const generation: SelectAsset[] = library.map((s) => ({ url: s.url, kind: "image", label: s.label }));

  return (
    <div className="cw-video">
      <div className="cw-video-head">
        <h2 className="cw-video-title">Image to video</h2>
        <span className="cw-video-note">@{name}</span>
      </div>
      <div className="cw-video-columns cw-video-motion">
        <section className="cw-video-card">
          <h3 className="cw-video-label">First frame</h3>
          <div className="cw-video-preview">
            {refImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbSrc(refImage, 720)} alt={`First frame for ${name}`} />
            ) : (
              <p className="cw-video-note">Choose an image of @{name} or upload a reference.</p>
            )}
          </div>
          {library.length ? (
            <div className="cw-video-thumbs" role="group" aria-label="Available first frames">
              {library.map((s) => {
                const on = s.url === refImage;
                return (
                  <button
                    key={s.url}
                    type="button"
                    title={s.label}
                    aria-pressed={on}
                    onClick={() => choose(s.url)}
                    className="cw-video-thumb"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={thumbSrc(s.url, 160)} alt={s.label} loading="lazy" decoding="async" />
                  </button>
                );
              })}
            </div>
          ) : null}
          <div className="cw-video-actions">
            <button type="button" onClick={() => setPicker(true)} className="cw-video-btn cw-video-primary">
              Select content
            </button>
            {identity && identity !== refImage ? (
              <button type="button" onClick={() => choose(identity)} className="cw-video-btn">
                Use identity
              </button>
            ) : null}
            <label className="cw-video-btn">
              Upload
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  e.target.value = "";
                  const owns = beginUpload();
                  try {
                    const form = new FormData();
                    form.append("file", f);
                    form.append("kind", "character");
                    const res = await fetch("/api/media/upload", { method: "POST", body: form });
                    if (!owns()) return;
                    const json = await res.json();
                    if (!owns()) return;
                    if (!res.ok || !json.mediaUrl) throw new Error("Upload failed");
                    choose(json.mediaUrl);
                  } catch {
                    if (owns()) setUploadError("Upload failed. Please try again.");
                  }
                }}
              />
            </label>
          </div>
          {uploadError ? <p role="alert">{uploadError}</p> : null}
        </section>
        <label className="cw-video-card">
          <span className="cw-video-label">Motion prompt</span>
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={6}
            placeholder="Natural blink and breath, slight body sway…"
            className="cw-video-field"
          />
          <span className="cw-video-note">Describe the movement of the person and the camera.</span>
        </label>
      </div>
      <CharacterSelectContent
        open={picker}
        onClose={() => setPicker(false)}
        onPick={choose}
        beginUpload={beginUpload}
        name={name}
        kind="image"
        generation={generation}
        inspiration={inspiration}
        uploadKind="character"
      />
    </div>
  );
}
