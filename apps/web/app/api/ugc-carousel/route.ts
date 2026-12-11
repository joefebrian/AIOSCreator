import { NextResponse } from "next/server";
import { approveCarouselProduct, generateCarouselStill, openCarouselProduct, readCarouselBoard, updateCarouselAngle, updateCarouselLine, updateCarouselMarket } from "@/lib/ugc-carousel-store";

export const runtime = "nodejs";
export const maxDuration = 900;

export async function GET() {
  return NextResponse.json(readCarouselBoard());
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    op?: string;
    productId?: string;
    angle?: string;
    market?: string;
    slideId?: string;
    onImage?: string;
    engineId?: string;
  };
  try {
    if (body.op === "open" && body.productId) return NextResponse.json(openCarouselProduct(body.productId));
    if (body.op === "market" && body.productId && body.market) return NextResponse.json(updateCarouselMarket(body.productId, body.market));
    if (body.op === "angle" && body.productId && body.angle) return NextResponse.json(updateCarouselAngle(body.productId, body.angle));
    if (body.op === "line" && body.productId && body.slideId) return NextResponse.json(updateCarouselLine(body.productId, body.slideId, body.onImage || ""));
    if (body.op === "approve" && body.productId) return NextResponse.json(approveCarouselProduct(body.productId));
    if (body.op === "generate" && body.productId && body.slideId) return NextResponse.json(await generateCarouselStill(body.productId, body.slideId, body.engineId));
    return NextResponse.json({ error: "Unknown carousel action." }, { status: 400 });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Carousel failed." }, { status: 400 });
  }
}
