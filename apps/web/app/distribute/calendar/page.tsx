"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Btn, inputClass, Page, Pill, Surface, TextLink } from "@/components/ui";
import { AFFILIATE_DISCLOSURE } from "@/lib/affiliate-skill";

type Account = {
  id: string;
  platform: string;
  accountName: string;
  handle?: string;
  platformUserId?: string;
  status: string;
  connectionState: string;
  hasToken: boolean;
  targetKey: string;
};
type Destination = { picked: Account[]; mode: string; boardId: string; approvedFor: string; changed?: boolean };
const emptyDestination: Destination = { picked: [], mode: "direct", boardId: "", approvedFor: "" };

function selectable(a: Account) {
  return a.status === "active" && Boolean(a.targetKey?.trim());
}

function sameLogin(a: Account, picked: Account) {
  return selectable(a) && a.id === picked.id && a.targetKey === picked.targetKey &&
    a.platform === picked.platform && a.platformUserId === picked.platformUserId && a.hasToken === picked.hasToken;
}

function refreshDestination(current: Destination | undefined, accounts: Account[]): Destination {
  if (!current) {
    const connected = accounts.filter((a) => a.hasToken);
    const picked = (connected.length ? connected : accounts.slice(0, 1)).filter(selectable);
    return { ...emptyDestination, picked };
  }
  // A background refresh must never transfer consent or silently drop one recipient.
  if (current.picked.some((picked) => !accounts.some((a) => sameLogin(a, picked)))) {
    return { ...emptyDestination, changed: true };
  }
  return current;
}

type Board = { id: string; name: string };
type BoardResult = { owner: string; targetKey: string; boards: Board[]; note: string };
type Media = { url: string; label: string };
type Character = { id: string; name: string; media: Media[] };
type Post = {
  id: string;
  accountId: string;
  targetKey?: string;
  platform: string;
  mediaUrl: string;
  caption: string;
  scheduledAt?: string;
  createdAt?: string;
  status: string;
  approval: string;
};

function startOfWeek(d: Date) {
  const x = new Date(d);
  const day = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - day);
  x.setHours(0, 0, 0, 0);
  return x;
}

function localDay(d: Date) {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function dayKey(raw: string) {
  if (!raw) return "";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 10);
  return localDay(d);
}

function fileLabel(url: string) {
  const clean = url.split("?")[0] || url;
  const name = clean.split("/").pop() || url;
  return name.length > 42 ? `${name.slice(0, 18)}…${name.slice(-16)}` : name;
}

function suggestMode(selected: Account[], video: boolean) {
  if (!selected.length) return "export";
  if (selected.some((a) => a.platform === "tiktok")) return "inbox";
  if (selected.some((a) => a.platform === "youtube") && !video) return "export";
  if (selected.some((a) => a.platform === "pinterest") && video) return "export";
  if (selected.every((a) => a.hasToken && a.platform !== "instagram" && a.platform !== "threads")) return "direct";
  return "export";
}

export default function CalendarPage() {
  const [posts, setPosts] = useState<Post[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [week, setWeek] = useState(() => startOfWeek(new Date()));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [destination, setDestination] = useState<Destination>();
  const { picked, mode, boardId, approvedFor } = destination ?? emptyDestination;
  const loadVersion = useRef(0);
  const [characterId, setCharacterId] = useState("");
  const [mediaUrl, setMediaUrl] = useState("");
  const [caption, setCaption] = useState("");
  const [commercial, setCommercial] = useState(true);
  const [disclosure, setDisclosure] = useState(AFFILIATE_DISCLOSURE);
  const [title, setTitle] = useState("");
  const [tags, setTags] = useState("");
  const [privacy, setPrivacy] = useState("private");
  const [kids, setKids] = useState(false);
  const [scheduledAt, setScheduledAt] = useState("");
  const [boardResult, setBoardResult] = useState<BoardResult>();

  const load = useCallback((signal?: AbortSignal) => {
    const version = ++loadVersion.current;
    return fetch("/api/distribute/posts", { cache: "no-store", signal })
      .then(async (res) => {
        const json = await res.json();
        if (signal?.aborted || version !== loadVersion.current) return;
        if (!res.ok || !Array.isArray(json.accounts)) throw new Error(json.error || "Could not refresh logins.");
        const rows: Account[] = json.accounts;
        if (new Set(rows.map((a) => a.id)).size !== rows.length) throw new Error("Duplicate login IDs. Check Accounts.");
        setPosts(json.posts || []);
        setAccounts(rows);
        setDestination((current) => refreshDestination(current, rows));
        setCharacters(json.characters || []);
      })
      .catch((err) => {
        if (signal?.aborted || version !== loadVersion.current) return;
        setAccounts([]);
        setDestination((current) => current && refreshDestination(current, []));
        setError(err instanceof Error ? err.message : String(err));
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const refresh = () => {
      if (!signal.aborted) void load(signal);
    };
    refresh();
    const t = setInterval(() => {
      void fetch("/api/distribute/tick", { method: "POST", signal }).then(refresh, refresh);
    }, 30000);
    return () => {
      clearInterval(t);
      controller.abort();
    };
  }, [load]);

  const days = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(week);
      d.setDate(week.getDate() + i);
      return d;
    });
  }, [week]);

  const mediaOptions = useMemo(() => characters.find((c) => c.id === characterId)?.media || [], [characters, characterId]);
  const selected = picked.filter((p) => accounts.some((a) => sameLogin(a, p)));
  const accountIds = selected.map((a) => a.id);
  const video = /\.mp4($|\?)/i.test(mediaUrl);
  const wantsYoutube = selected.some((a) => a.platform === "youtube");
  const pinLogins = selected.filter((a) => a.platform === "pinterest" && a.hasToken);
  const pinLogin = pinLogins.length === 1 ? pinLogins[0] : undefined;
  const wantBoard = Boolean(pinLogin) && mode === "direct" && !video;
  const boardOwner = wantBoard ? pinLogin?.id : undefined;
  const boardTarget = wantBoard ? pinLogin?.targetKey : undefined;
  const currentBoards = boardResult && boardResult.owner === boardOwner && boardResult.targetKey === boardTarget
    ? boardResult : undefined;
  const boards = currentBoards?.boards ?? [];
  const boardsNote = currentBoards?.note;
  const needsSeparateBoards = pinLogins.length > 1 && mode === "direct" && !video;
  const ready = selected.length > 0 && selected.length === picked.length && !needsSeparateBoards &&
    (!wantBoard || boards.some((b) => b.id === boardId));
  const targets = selected.map((a) => ({ accountId: a.id, targetKey: a.targetKey }));
  const approvalKey = JSON.stringify([targets, mode, wantBoard ? boardId : ""]);
  const approve = ready && approvedFor === approvalKey;
  const today = localDay(new Date());
  const pickedDay = scheduledAt.slice(0, 10);
  const range = `${days[0].toLocaleDateString(undefined, { month: "short", day: "numeric" })} – ${days[6].toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;

  function applyAccounts(next: Account[]) {
    setDestination({ ...emptyDestination, picked: next, mode: suggestMode(next, video) });
  }

  function changeMode(next: string) {
    setDestination((current) => current && { ...current, mode: next, boardId: "", approvedFor: "" });
  }

  useEffect(() => {
    if (!boardOwner || !boardTarget) return;
    const controller = new AbortController();
    const { signal } = controller;
    const binding = { owner: boardOwner, targetKey: boardTarget };
    void fetch(`/api/distribute/boards?accountId=${encodeURIComponent(boardOwner)}`, { cache: "no-store", signal })
      .then(async (res) => {
        const json = await res.json();
        if (signal.aborted) return;
        if (!res.ok || json.error) {
          setBoardResult({ ...binding, boards: [], note: json.error || "Could not load boards." });
          return;
        }
        const rows = ((json.boards || []) as Board[]).filter((b) => b.id && b.name);
        setBoardResult({ ...binding, boards: rows, note: rows.length ? "" : "This login has no board yet." });
      })
      .catch(() => {
        if (!signal.aborted) setBoardResult({ ...binding, boards: [], note: "Could not load boards." });
      });
    return () => controller.abort();
  }, [boardOwner, boardTarget]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !ready || (approve && commercial && !disclosure.trim())) return;
    setDestination((current) => current && { ...current, approvedFor: "" });
    setBusy("create");
    setError("");
    try {
      const res = await fetch("/api/distribute/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountIds,
          targets,
          characterId: characterId || undefined,
          mediaUrl,
          caption,
          commercial,
          disclosure: commercial ? disclosure.trim() : "",
          title,
          tags: wantsYoutube ? tags : undefined,
          privacy: wantsYoutube ? privacy : undefined,
          madeForKids: wantsYoutube ? kids : false,
          scheduledAt: scheduledAt || undefined,
          mode,
          boardId: wantBoard ? boardId : undefined,
          approval: approve ? "approved" : "pending",
          containsSyntheticMedia: true,
        }),
      });
      if (res.status === 409) {
        setDestination({ ...emptyDestination, changed: true });
        await load();
      }
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "create failed");
      setCaption("");
      setTitle("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy("");
    }
  }

  return (
    <Page
      kicker="DISTRIBUTE"
      title="Calendar"
      description="One still or video, one or more logins. Approve before it can publish. Due posts run while this page is open."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-1 text-[13px] font-semibold text-[#4B5563]">{range}</span>
          <Btn
            variant="ghost"
            type="button"
            onClick={() => {
              const n = new Date(week);
              n.setDate(n.getDate() - 7);
              setWeek(startOfWeek(n));
            }}
          >
            Previous
          </Btn>
          <Btn variant="ghost" type="button" onClick={() => setWeek(startOfWeek(new Date()))}>
            Today
          </Btn>
          <Btn
            variant="ghost"
            type="button"
            onClick={() => {
              const n = new Date(week);
              n.setDate(n.getDate() + 7);
              setWeek(startOfWeek(n));
            }}
          >
            Next
          </Btn>
        </div>
      }
    >
      {error ? <p className="mb-4 text-sm text-[#B91C1C]">{error}</p> : null}

      <div className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {days.map((d) => {
          const key = localDay(d);
          const items = posts.filter((p) => dayKey(p.scheduledAt || p.createdAt || "") === key);
          const isToday = key === today;
          const isPick = key === pickedDay;
          return (
            <Surface key={key} className={`min-h-[8.5rem] p-3 ${isPick ? "ring-2 ring-[#652DFF]" : ""} ${isToday ? "bg-[#F6F3FF]" : ""}`}>
              <button type="button" className="text-left text-[12px] font-semibold" onClick={() => setScheduledAt(`${key}T10:00`)}>
                {d.toLocaleDateString(undefined, { weekday: "short", day: "numeric" })}
                {isToday ? <span className="ml-1 font-normal text-[#652DFF]">today</span> : null}
              </button>
              <div className="mt-2 space-y-1.5">
                {items.map((p) => {
                  const account = accounts.find((a) => a.id === p.accountId && a.targetKey && a.targetKey === p.targetKey);
                  return (
                    <a key={p.id} href={`/distribute/queue?post=${p.id}`} className="block rounded-lg bg-white/80 px-1.5 py-1 text-[11px] text-[#374151]">
                      <Pill tone={p.status === "published" || p.status === "exported" ? "ready" : p.status === "failed" ? "off" : p.approval === "approved" && account ? "on" : "muted"}>
                        {p.platform}
                      </Pill>
                      <span className="mt-0.5 block truncate">
                        {p.scheduledAt ? new Date(p.scheduledAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) + " · " : ""}
                        {account?.handle ? `@${account.handle} · ` : ""}
                        {p.caption || p.status}
                      </span>
                    </a>
                  );
                })}
              </div>
            </Surface>
          );
        })}
      </div>

      <Surface>
        <p className="text-sm font-semibold">Schedule</p>
        <p className="mt-1 text-[13px] text-[#6B7280]">
          Connected logins publish. Others get an export pack. <TextLink href="/distribute/accounts">Accounts</TextLink>
        </p>
        <form onSubmit={create} className="mt-4 grid gap-3 md:grid-cols-2">
          <fieldset className="md:col-span-2" disabled={Boolean(busy)}>
            <legend className="text-[11px] font-semibold tracking-[0.16em] text-[#6B7280]">Logins</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {accounts.map((a) => {
                const on = accountIds.includes(a.id);
                return (
                  <button
                    key={a.id}
                    type="button"
                    aria-pressed={on}
                    disabled={!selectable(a)}
                    onClick={() => applyAccounts(on ? selected.filter((item) => item.id !== a.id) : [...selected, a])}
                    className={`rounded-full border px-3 py-1.5 text-[13px] font-semibold ${on ? "border-[#652DFF] bg-[#F6F3FF] text-[#3B1D9A]" : "border-[#E6E8EE] text-[#4B5563]"}`}
                  >
                    {a.handle ? `@${a.handle}` : a.accountName} · {a.platform}
                    {a.platformUserId ? ` · ID ${a.platformUserId}` : ""}
                    {a.status !== "active" ? " · paused" : !selectable(a) ? " · verify login" : a.hasToken ? "" : " · export"}
                  </button>
                );
              })}
              {accounts.length === 0 ? (
                <p className="text-[13px] text-[#9CA3AF]">
                  Add a login in <TextLink href="/distribute/accounts">Accounts</TextLink> first.
                </p>
              ) : null}
            </div>
            {destination?.changed ? (
              <p role="alert" className="mt-2 text-[13px] text-[#B91C1C]">
                The destination changed or could not be verified. Choose your logins and board again before approving.
              </p>
            ) : null}
          </fieldset>
          <label className="text-[11px] font-semibold tracking-[0.16em] text-[#6B7280]">
            Character
            <select
              className={inputClass}
              disabled={Boolean(busy)}
              value={characterId}
              onChange={(e) => {
                setCharacterId(e.target.value);
                setMediaUrl("");
                changeMode(mode);
              }}
            >
              <option value="">None</option>
              {characters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-[11px] font-semibold tracking-[0.16em] text-[#6B7280]">
            When
            <input className={inputClass} type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} />
          </label>
          <label className="text-[11px] font-semibold tracking-[0.16em] text-[#6B7280] md:col-span-2">
            Media
            <select
              className={inputClass}
              disabled={Boolean(busy)}
              value={mediaOptions.some((m) => m.url === mediaUrl) ? mediaUrl : ""}
              onChange={(e) => {
                const url = e.target.value;
                setMediaUrl(url);
                changeMode(suggestMode(selected, /\.mp4($|\?)/i.test(url)));
              }}
            >
              <option value="">{characterId ? "Pick from this character…" : "Pick a character, or paste a path"}</option>
              {mediaOptions.map((m) => (
                <option key={m.url} value={m.url}>
                  {m.label} · {fileLabel(m.url)}
                </option>
              ))}
            </select>
            <input
              className={inputClass}
              disabled={Boolean(busy)}
              placeholder="/api/media/…"
              value={mediaUrl}
              onChange={(e) => {
                setMediaUrl(e.target.value);
                changeMode(suggestMode(selected, /\.mp4($|\?)/i.test(e.target.value)));
              }}
              required
            />
            {mediaUrl ? (
              <div className="mt-2 h-28 w-28 overflow-hidden rounded-xl border border-[#E6E8EE] bg-[#F8F8FB]">
                {video ? (
                  <video src={mediaUrl} className="h-full w-full object-cover" muted />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={mediaUrl} alt="" className="h-full w-full object-cover" />
                )}
              </div>
            ) : null}
          </label>
          <label className="text-[11px] font-semibold tracking-[0.16em] text-[#6B7280] md:col-span-2">
            Caption
            <textarea className={inputClass} rows={3} value={caption} onChange={(e) => setCaption(e.target.value)} />
          </label>
          <label className="flex items-center gap-2 text-[13px] font-semibold md:col-span-2">
            <input type="checkbox" checked={commercial} onChange={(e) => setCommercial(e.target.checked)} />
            Affiliate post
          </label>
          {commercial ? (
            <label className="text-[11px] font-semibold tracking-[0.16em] text-[#6B7280] md:col-span-2">
              Disclosure
              <textarea className={inputClass} rows={2} value={disclosure} onChange={(e) => setDisclosure(e.target.value)} />
            </label>
          ) : null}
          {wantsYoutube || selected.some((a) => a.platform === "pinterest") ? (
            <label className="text-[11px] font-semibold tracking-[0.16em] text-[#6B7280]">
              Title
              <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
          ) : null}
          {wantsYoutube ? (
            <>
              <label className="text-[11px] font-semibold tracking-[0.16em] text-[#6B7280]">
                Privacy
                <select className={inputClass} value={privacy} onChange={(e) => setPrivacy(e.target.value)}>
                  <option value="private">Private</option>
                  <option value="unlisted">Unlisted</option>
                  <option value="public">Public</option>
                </select>
              </label>
              <label className="text-[11px] font-semibold tracking-[0.16em] text-[#6B7280]">
                Tags
                <input className={inputClass} placeholder="comma separated" value={tags} onChange={(e) => setTags(e.target.value)} />
              </label>
              <label className="flex items-center gap-2 text-[13px] font-semibold">
                <input type="checkbox" checked={kids} onChange={(e) => setKids(e.target.checked)} />
                Made for kids
              </label>
            </>
          ) : null}
          <label className="text-[11px] font-semibold tracking-[0.16em] text-[#6B7280]">
            Mode
            <select className={inputClass} disabled={Boolean(busy) || !destination} value={mode} onChange={(e) => changeMode(e.target.value)}>
              <option value="direct">Direct</option>
              <option value="inbox">Inbox</option>
              <option value="export">Export pack</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-[13px] font-semibold">
            <input
              type="checkbox"
              disabled={Boolean(busy) || !ready}
              checked={approve}
              onChange={(e) => {
                const key = e.target.checked ? approvalKey : "";
                setDestination((current) => current && { ...current, approvedFor: key });
              }}
            />
            Approve now
          </label>
          {video && selected.some((a) => a.platform === "pinterest") ? (
            <p className="text-[12px] text-[#6B7280] md:col-span-2">Pinterest direct is a still. A video on that login uses Export.</p>
          ) : null}
          {wantBoard ? (
            <label className="text-[11px] font-semibold tracking-[0.16em] text-[#6B7280]">
              Board
              <select
                className={inputClass}
                disabled={Boolean(busy)}
                value={boardId}
                onChange={(e) => {
                  const id = e.target.value;
                  setDestination((current) => current && { ...current, boardId: id, approvedFor: "" });
                }}
              >
                <option value="">Choose board</option>
                {boards.map((board) => (
                  <option key={board.id} value={board.id}>
                    {board.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {needsSeparateBoards ? (
            <p className="text-[12px] text-[#6B7280] md:col-span-2">Each Pinterest login needs its own board. Schedule one login at a time.</p>
          ) : null}
          {boardsNote ? <p className="text-[12px] text-[#B91C1C] md:col-span-2">{boardsNote}</p> : null}
          <div className="md:col-span-2">
            <Btn type="submit" disabled={busy === "create" || !ready || (approve && commercial && !disclosure.trim())}>
              {busy === "create" ? "Saving…" : "Add to calendar"}
            </Btn>
          </div>
        </form>
      </Surface>
    </Page>
  );
}
