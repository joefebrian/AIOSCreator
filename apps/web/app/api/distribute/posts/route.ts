import { NextResponse } from "next/server";
import { listCharacters } from "@/lib/characters";
import { withDistributionLock } from "@/lib/distribution-store";
import { createPublications, listPublications, type NewPublication } from "@/lib/publications";
import { getSocialAccount, listSocialAccounts, publicAccount, targetKey } from "@/lib/social-accounts";
import type { PublishMode, SocialPlatform } from "@/lib/social-accounts";
import type { Approval, Privacy } from "@/lib/publications";
import { disclosureIssue } from "@/lib/affiliate-skill";
import { resolvePinterestBoard } from "@/lib/social-publish";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json({
    posts: listPublications(),
    accounts: listSocialAccounts().map(publicAccount),
    characters: listCharacters().map((c) => {
      const media: { url: string; label: string }[] = [];
      const push = (url: string | null | undefined, label: string) => {
        if (!url || media.some((item) => item.url === url)) return;
        media.push({ url, label });
      };
      push(c.identityUrl, "Headshot");
      for (const slot of c.slots || []) push(slot.url, slot.label || slot.key);
      for (const edit of (c.edits || []).slice(0, 8)) {
        const when = edit.createdAt ? new Date(edit.createdAt).toLocaleString() : "";
        push(edit.url, when ? `Edit · ${when}` : "Edit");
      }
      return { id: c.id, name: c.name, media };
    }),
  });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    accountId?: string;
    accountIds?: string[];
    targets?: { accountId: string; targetKey: string }[];
    characterId?: string;
    mediaUrl?: string;
    mediaType?: "image" | "video";
    caption?: string;
    title?: string;
    tags?: string;
    categoryId?: string;
    commercial?: boolean;
    disclosure?: string;
    mode?: PublishMode;
    privacy?: Privacy;
    madeForKids?: boolean;
    containsSyntheticMedia?: boolean;
    approval?: Approval;
    scheduledAt?: string;
    boardId?: string;
  };
  if (!body || (body.accountIds !== undefined && !Array.isArray(body.accountIds))) {
    return NextResponse.json({ error: "Invalid accounts" }, { status: 400 });
  }
  const ids = [...new Set([...(body.accountIds || []), body.accountId].filter(Boolean) as string[])];
  if (!ids.length) return NextResponse.json({ error: "pick an account" }, { status: 400 });
  const mediaUrl = (body.mediaUrl || "").trim();
  if (!mediaUrl) return NextResponse.json({ error: "mediaUrl required" }, { status: 400 });
  const commercial = body.commercial === true;
  const disclosure = (body.disclosure || "").trim();
  const issue = disclosureIssue({ commercial, disclosure });
  if ((body.approval || "pending") === "approved" && issue) return NextResponse.json({ error: issue }, { status: 400 });
  const mediaType = body.mediaType || (/\.mp4($|\?)/i.test(mediaUrl) ? "video" : "image");
  const scheduledAt = body.scheduledAt || undefined;
  const conflict = () => NextResponse.json({
    code: "TARGET_CHANGED", error: "Login changed or unavailable. Choose a login again.",
  }, { status: 409 });
  const targets = body.targets;
  if (!Array.isArray(targets) || targets.length !== ids.length ||
      targets.some(t => !t || !ids.includes(t.accountId) || typeof t.targetKey !== "string" || !t.targetKey)) {
    return conflict();
  }
  const expected = new Map(targets.map(t => [t.accountId, t.targetKey]));
  if (expected.size !== ids.length) return conflict();
  const pending: NewPublication[] = [];
  for (const id of ids) {
    const account = getSocialAccount(id);
    const key = targetKey(account);
    if (!account || !key || key !== expected.get(id)) return conflict();
    const mode: PublishMode =
      body.mode ||
      (account.platform === "tiktok"
        ? "inbox"
        : account.platform === "threads" || account.platform === "instagram"
          ? "export"
          : account.accessToken
            ? "direct"
            : "export");
    let boardId: string | undefined;
    let boardName: string | undefined;
    if (account.platform === "pinterest" && mode === "direct" && mediaType === "image") {
      try {
        const board = await resolvePinterestBoard(account, body.boardId);
        boardId = board.id;
        boardName = board.name;
      } catch (err) {
        const message = err instanceof Error ? err.message : "Pick a Pinterest board";
        return NextResponse.json({ error: message }, { status: 400 });
      }
    }
    pending.push({
      accountId: account.id,
      targetKey: key,
      platform: account.platform as SocialPlatform,
      characterId: body.characterId || account.defaultCharacterId,
      mediaUrl,
      mediaType,
      caption: (body.caption || "").trim(),
      title: body.title,
      tags: body.tags,
      categoryId: body.categoryId,
      commercial,
      disclosure,
      boardId,
      boardName,
      mode,
      privacy: body.privacy || (account.platform === "youtube" ? "private" : "public"),
      madeForKids: Boolean(body.madeForKids),
      containsSyntheticMedia: body.containsSyntheticMedia !== false,
      approval: body.approval || "pending",
      scheduledAt,
      status: scheduledAt ? "scheduled" : "draft",
    });
  }
  // Board lookup may have yielded. Revalidate every destination under the
  // same lock as relinking, and write all rows or none of them.
  const rows = withDistributionLock(() => {
    if (pending.some(item => targetKey(getSocialAccount(item.accountId)) !== item.targetKey)) return;
    return createPublications(pending);
  });
  if (!rows) return conflict();
  return NextResponse.json({ ok: true, posts: rows, post: rows[0] }, { status: 201 });
}
