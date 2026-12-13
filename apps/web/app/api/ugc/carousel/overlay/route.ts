import { NextResponse } from "next/server";
import { cleanLines, editBatchSlide } from "@/lib/ugc-v3/batches";
import { reburnSlide } from "@/lib/ugc-v3/carousel/run";
import type { OverlayStyle } from "@/lib/ugc-v3/carousel/overlay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await req.json() as {
    id?: string;
    slide?: number;
    text?: string;
    style?: OverlayStyle;
    position?: "top" | "center" | "bottom";
    align?: "left" | "center" | "right";
    y?: number;
    x?: number;
    size?: number;
    emoji?: string;
  };
  if (!body.id || !body.slide || !body.text) return NextResponse.json({ error: "Butuh carousel, slide, dan teks." }, { status: 400 });
  try {
    const { id, slide } = body;
    const [text] = cleanLines([body.text], 1, 90);
    const result = await editBatchSlide(id, slide, text, () => reburnSlide(id, slide, {
      text,
      style: body.style,
      position: body.position,
      align: body.align,
      y: body.y,
      x: body.x,
      size: body.size,
      emoji: body.emoji?.slice(0, 10),
    }));
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Overlay gagal.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
