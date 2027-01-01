import { NextResponse } from "next/server";
import { duePublications, getPublication } from "@/lib/publications";
import { publishNow } from "@/lib/social-publish";

export const runtime = "nodejs";
export const maxDuration = 600;

export async function POST() {
  const due = duePublications();
  const results = [];
  for (const post of due) {
    // A previous job may have yielded while this row was removed.
    if (getPublication(post.id)) results.push(await publishNow(post));
  }
  return NextResponse.json({ ran: results.length, results });
}
