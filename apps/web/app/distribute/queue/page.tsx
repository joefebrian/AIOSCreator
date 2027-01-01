"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Btn, EmptyState, Page, Pill, Surface, TextLink } from "@/components/ui";
import { disclosureIssue } from "@/lib/affiliate-skill";

type Account = {
  id: string;
  platform: string;
  accountName: string;
  handle?: string;
  platformUserId?: string;
  status: string;
  targetKey: string;
};
type Post = {
  id: string;
  accountId: string;
  targetKey?: string;
  platform: string;
  caption: string;
  commercial?: boolean;
  disclosure?: string;
  title?: string;
  mediaUrl: string;
  mediaType?: string;
  status: string;
  approval: string;
  mode: string;
  boardId?: string;
  boardName?: string;
  scheduledAt?: string;
  error?: string;
  platformPostId?: string;
  exportPath?: string;
};

type Filter = "all" | "needs" | "scheduled" | "done" | "failed";

function destination(post: Post, accounts: Account[]) {
  const matches = accounts.filter((a) => a.id === post.accountId);
  const account = matches.length === 1 ? matches[0] : undefined;
  const available = account?.status === "active" && Boolean(account.targetKey?.trim());
  const changed = Boolean(account && (account.platform !== post.platform ||
    (available && post.targetKey && post.targetKey !== account.targetKey)));
  const canApprove = available && !changed;
  const bound = canApprove && Boolean(post.targetKey);
  return { account, changed, canApprove, bound };
}

function liveUrl(p: Post) {
  if (!p.platformPostId) return "";
  if (p.platform === "youtube") return `https://www.youtube.com/watch?v=${p.platformPostId}`;
  if (p.platform === "x") return `https://x.com/i/web/status/${p.platformPostId}`;
  if (p.platform === "pinterest") return `https://www.pinterest.com/pin/${p.platformPostId}`;
  return "";
}

function statusTone(status: string): "ready" | "off" | "muted" | "warn" {
  if (status === "published" || status === "exported") return "ready";
  if (status === "failed") return "off";
  if (status === "publishing") return "warn";
  return "muted";
}

export default function QueuePage() {
  const [posts, setPosts] = useState<Post[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [filter = "all", setFilter] = useState<Filter>();
  const [focus, setFocus] = useState("");

  const loadVersion = useRef(0);

  const load = useCallback((signal?: AbortSignal) => {
    const version = ++loadVersion.current;
    return fetch("/api/distribute/posts", { cache: "no-store", signal })
      .then(async (res) => {
        const json = await res.json();
        if (signal?.aborted || version !== loadVersion.current) return;
        if (!res.ok || !Array.isArray(json.accounts)) throw new Error(json.error || "Could not refresh logins.");
        setPosts(json.posts || []);
        setAccounts(json.accounts);
      })
      .catch((err) => {
        if (signal?.aborted || version !== loadVersion.current) return;
        setAccounts([]);
        setError(err instanceof Error ? err.message : String(err));
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const q = new URLSearchParams(window.location.search);
    void load(signal).then(() => {
      if (signal.aborted) return;
      setFocus(q.get("post") || "");
      const asked = q.get("filter");
      if (asked === "needs" || asked === "scheduled" || asked === "done" || asked === "failed") {
        setFilter((current) => current ?? asked);
      }
    });
    return () => controller.abort();
  }, [load]);

  async function act(post: Post, action: "approve" | "publish" | "export") {
    // Use the login displayed for this click. Never retry an approval against a refreshed identity.
    const { account, canApprove, bound } = destination(post, accounts);
    if (busy || !account || !canApprove || post.status === "publishing" || disclosureIssue(post)) return;
    if (action !== "approve" && !bound) return;
    if (action === "publish" && post.approval !== "approved") return;
    const { id } = post;
    setBusy(id + action);
    setError("");
    try {
      const res = await fetch(`/api/distribute/posts/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "approve" ? { action, targetKey: account.targetKey } : { action }),
      });
      if (res.status === 409) await load();
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "failed");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy("");
    }
  }

  const visible = posts.filter((p) => {
    if (filter === "needs") return p.status !== "published" && p.status !== "exported" &&
      (p.approval !== "approved" || !destination(p, accounts).bound);
    if (filter === "scheduled") return p.status === "scheduled" || p.status === "draft";
    if (filter === "done") return p.status === "published" || p.status === "exported";
    if (filter === "failed") return p.status === "failed";
    return true;
  });

  const filters: { id: Filter; label: string }[] = [
    { id: "all", label: "All" },
    { id: "needs", label: "Needs approval" },
    { id: "scheduled", label: "Scheduled" },
    { id: "done", label: "Done" },
    { id: "failed", label: "Failed" },
  ];

  return (
    <Page
      kicker="DISTRIBUTE"
      title="Publish"
      description="Approve a row, then publish it. Direct uses the connected login. Export writes a pack on this PC."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <TextLink href="/distribute/calendar">Calendar</TextLink>
          <Btn
            type="button"
            variant="ghost"
            disabled={Boolean(busy)}
            onClick={async () => {
              setBusy("tick");
              setError("");
              try {
                const res = await fetch("/api/distribute/tick", { method: "POST" });
                if (res.status === 409) await load();
                const json = await res.json();
                if (!res.ok) throw new Error(json.error || "tick failed");
                await load();
              } catch (err) {
                setError(err instanceof Error ? err.message : String(err));
              } finally {
                setBusy("");
              }
            }}
          >
            {busy === "tick" ? "Running…" : "Publish due now"}
          </Btn>
        </div>
      }
    >
      {error ? <p className="mb-4 text-sm text-[#B91C1C]">{error}</p> : null}
      <div className="mb-4 flex flex-wrap gap-2">
        {filters.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={`rounded-full px-3 py-1 text-[12px] font-semibold ${filter === f.id ? "bg-[#652DFF] text-white" : "bg-white text-[#4B5563] ring-1 ring-[#E6E8EE]"}`}
          >
            {f.label}
          </button>
        ))}
      </div>
      {posts.length === 0 ? (
        <EmptyState title="Nothing queued" body="Schedule a still from Calendar. It shows up here for approval." action={<TextLink href="/distribute/calendar">Open Calendar</TextLink>} />
      ) : visible.length === 0 ? (
        <EmptyState title="Nothing in this filter" body="Switch the filter, or schedule another post." />
      ) : (
        <div className="space-y-3">
          {visible.map((p) => {
            const { account, changed, canApprove, bound } = destination(p, accounts);
            const locked = Boolean(busy) || p.status === "publishing" || Boolean(disclosureIssue(p));
            const href = liveUrl(p);
            const done = p.status === "published" || p.status === "exported";
            const video = p.mediaType === "video" || /\.mp4($|\?)/i.test(p.mediaUrl);
            const who = account?.handle ? `@${account.handle}` : account?.accountName || p.platform;
            return (
              <Surface key={p.id} className={`flex flex-wrap items-start gap-3 ${focus === p.id ? "ring-2 ring-[#652DFF]" : ""}`}>
                <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-[#F3F4F8]">
                  {video ? (
                    <video src={p.mediaUrl} className="h-full w-full object-cover" muted />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.mediaUrl} alt="" className="h-full w-full object-cover" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">
                    {!bound && account ? "Current login · " : ""}{who}
                    {account?.platformUserId ? ` · ID ${account.platformUserId}` : ""}{" "}
                    <span className="font-normal text-[#6B7280]">· {p.platform} · {p.mode}</span>
                  </p>
                  <p className="mt-1 flex flex-wrap gap-1">
                    <Pill tone={statusTone(p.status)}>{p.status}</Pill>
                    <Pill tone={p.approval === "approved" && (bound || done) ? "on" : "warn"}>
                      {!done && !bound ? "Review destination" : p.approval}
                    </Pill>
                  </p>
                  {!done && !bound ? (
                    <p className="mt-1 text-[13px] text-[#B91C1C]">
                      {changed ? "The original destination changed. Recreate this post in Calendar."
                        : !canApprove ? "Login unavailable. Verify the account in Accounts and refresh."
                        : "This older post has no verified destination. Review the current login and approve it before publishing."}
                    </p>
                  ) : null}
                  <p className="mt-1 line-clamp-2 text-[13px] text-[#4B5563]">{p.caption || p.title || "No caption"}</p>
                  {p.disclosure ? <p className="mt-1 text-[12px] text-[#6B7280]">Disclosure · {p.disclosure}</p> : null}
                  {disclosureIssue(p) ? <p className="mt-1 text-[12px] text-[#B91C1C]">{disclosureIssue(p)}</p> : null}
                  {p.scheduledAt ? <p className="mt-1 text-[12px] text-[#6B7280]">{new Date(p.scheduledAt).toLocaleString()}</p> : null}
                  {p.boardName || p.boardId ? <p className="mt-1 text-[12px] text-[#6B7280]">Board · {p.boardName || p.boardId}</p> : null}
                  {href ? (
                    <a className="mt-1 inline-block text-[12px] font-semibold text-[#652DFF]" href={href} target="_blank" rel="noreferrer">
                      Open on {p.platform}
                    </a>
                  ) : null}
                  {p.exportPath ? (
                    <a className="mt-1 block text-[12px] font-semibold text-[#652DFF]" href={p.exportPath}>
                      Export pack
                    </a>
                  ) : null}
                  {p.error ? <p className="mt-1 text-[12px] text-[#B91C1C]">{p.error}</p> : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  {!done && canApprove && (!bound || p.approval !== "approved") ? (
                    <Btn type="button" disabled={locked} onClick={() => void act(p, "approve")}>
                      {bound ? "Approve" : "Confirm login and approve"}
                    </Btn>
                  ) : null}
                  {!done ? (
                    <Btn type="button" disabled={locked || !bound || p.approval !== "approved"} onClick={() => void act(p, "publish")}>
                      Publish
                    </Btn>
                  ) : null}
                  <Btn type="button" variant="ghost" disabled={locked || !bound} onClick={() => void act(p, "export")}>
                    Export
                  </Btn>
                  <Btn
                    type="button"
                    variant="danger"
                    disabled={Boolean(busy) || p.status === "publishing"}
                    onClick={async () => {
                      if (!window.confirm("Remove this queued post?")) return;
                      setBusy(p.id + "delete");
                      setError("");
                      try {
                        const res = await fetch(`/api/distribute/posts/${p.id}`, { method: "DELETE" });
                        const json = await res.json().catch(() => ({}));
                        if (!res.ok) throw new Error(json.error || "delete failed");
                        await load();
                      } catch (err) {
                        setError(err instanceof Error ? err.message : String(err));
                      } finally {
                        setBusy("");
                      }
                    }}
                  >
                    Delete
                  </Btn>
                </div>
              </Surface>
            );
          })}
        </div>
      )}
    </Page>
  );
}
