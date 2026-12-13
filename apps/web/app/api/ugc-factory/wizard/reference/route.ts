import { NextResponse } from "next/server";
import { addTemplateClip, moveTemplateClip } from "@/lib/factory-template-clips";

export const runtime = "nodejs";
export const maxDuration = 180;

export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Choose a video file." }, { status: 400 });
  try {
    if (String(form.get("op") || "") === "move") {
      const moved = moveTemplateClip(String(form.get("clipId") || ""), String(form.get("templateId") || ""));
      return NextResponse.json(moved);
    }
    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "Choose a video file." }, { status: 400 });
    const saved = await addTemplateClip(file, form.get("localOnly") !== "true");
    return NextResponse.json(saved);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Upload failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
