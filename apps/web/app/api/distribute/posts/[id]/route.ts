import { NextResponse } from "next/server";
import { disclosureIssue } from "@/lib/affiliate-skill";
import { deletePublication, getPublication, updatePublication, type Approval } from "@/lib/publications";
import { getSocialAccount, targetKey } from "@/lib/social-accounts";
import { withDistributionLock } from "@/lib/distribution-store";
import { publishNow } from "@/lib/social-publish";

export const runtime = "nodejs";
export const maxDuration = 600;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as { action?: string; approval?: Approval; targetKey?: string };
  const row = getPublication(id);
  if (!row) return NextResponse.json({ error: "not found" }, { status: 404 });
  const conflict = () => NextResponse.json({
    code: "TARGET_CHANGED", error: "Login changed or unavailable. Review the destination and approval.",
  }, { status: 409 });
  const approving = body.action === "approve" ? (body.approval || "approved") === "approved" : body.action === "publish" || body.action === "export";
  const issue = approving ? disclosureIssue(row) : "";
  if (issue) return NextResponse.json({ error: issue }, { status: 400 });
  if (body.action === "approve") {
    const next = withDistributionLock(() => {
      const current = getPublication(id);
      if (!current || current.status === "publishing") return;
      if (!approving) return updatePublication(id, { approval: body.approval });
      const account = getSocialAccount(current.accountId);
      const key = targetKey(account);
      if (!key || key !== body.targetKey || account?.platform !== current.platform ||
          (current.targetKey && current.targetKey !== key)) return;
      return updatePublication(id, { approval: "approved", targetKey: key, error: undefined });
    });
    return next ? NextResponse.json(next) : conflict();
  }
  if (body.action === "publish" || body.action === "export") {
    if (body.action === "publish" && row.approval !== "approved") {
      return NextResponse.json({ error: "approve first — PRD: no public post without approval" }, { status: 400 });
    }
    const next = await publishNow(row, body.action === "export");
    if (next.approval !== "approved" && next.status !== "exported") return conflict();
    return NextResponse.json(next);
  }
  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!deletePublication(id)) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
