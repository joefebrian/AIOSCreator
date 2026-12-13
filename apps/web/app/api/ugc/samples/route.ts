import { NextResponse } from "next/server";
import { listSampleLibrary } from "@/lib/ugc-v3/samples";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json(listSampleLibrary());
}
