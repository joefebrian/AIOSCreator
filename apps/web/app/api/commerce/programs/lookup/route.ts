import { NextResponse } from "next/server";

export const runtime = "nodejs";

type Hit = {
  name?: string;
  url?: string;
  cookieDays?: number;
  stars?: number;
  commission?: { rate?: string; type?: string };
};

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("q")?.trim() || "";
  if (q.length < 2) return NextResponse.json({ error: "Type at least 2 characters." }, { status: 400 });
  const url = `https://openaffiliate.dev/api/programs?q=${encodeURIComponent(q)}&limit=5&utm_source=aioscreator`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return NextResponse.json({ error: "The directory did not answer." }, { status: 502 });
    const json = (await res.json()) as { programs?: Hit[] };
    const programs = (json.programs || []).slice(0, 5).map((row) => ({
      name: String(row.name || "").trim(),
      url: String(row.url || "").trim(),
      reward: [row.commission?.rate, row.commission?.type].filter(Boolean).join(" "),
      cookieDays: Number(row.cookieDays) || 0,
      stars: Number(row.stars) || 0,
    })).filter((row) => row.name);
    return NextResponse.json({
      programs,
      note: "Directory only. This does not save an affiliate ID.",
    });
  } catch {
    return NextResponse.json({ error: "The directory did not answer." }, { status: 502 });
  }
}
