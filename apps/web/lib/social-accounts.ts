import { withDistributionLock, writeDistributionFile } from "./distribution-store";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { dataRoot, ensureDataDirs } from "./paths";

export const SOCIAL_PLATFORMS = ["youtube", "tiktok", "instagram", "threads", "x", "pinterest"] as const;
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];
export type AccountSubtype = "personal_rewards" | "business_shop" | "creator_hybrid_manual";
export type ConnectionState = "disconnected" | "connected" | "expired" | "error";
export type PublishMode = "direct" | "inbox" | "export";

export type SocialAppConfig = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
};

export type SocialApps = {
  publicBaseUrl?: string;
  youtube?: SocialAppConfig;
  tiktok?: SocialAppConfig;
  instagram?: SocialAppConfig;
  threads?: SocialAppConfig;
  x?: SocialAppConfig;
  pinterest?: SocialAppConfig;
};

export type SocialAccount = {
  id: string;
  platform: SocialPlatform;
  accountName: string;
  handle?: string;
  platformUserId?: string;
  // New on every login, even if the same provider ID is reconnected.
  bindingId?: string;
  niche?: string;
  country?: string;
  language?: string;
  defaultCharacterId?: string;
  accountSubtype: AccountSubtype;
  status: "active" | "paused";
  connectionState: ConnectionState;
  auditStatus: "unaudited" | "inbox_only" | "direct_ok";
  dailyQuotaRemaining?: number;
  tokenExpiry?: string;
  accessToken?: string;
  refreshToken?: string;
  scopes?: string[];
  extra?: Record<string, string>;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
};

type Store = { accounts: SocialAccount[]; apps: SocialApps };

function filePath() {
  ensureDataDirs();
  return path.join(dataRoot(), "db", "social-accounts.json");
}

function nowIso() {
  return new Date().toISOString();
}

function readStore(): Store {
  const file = filePath();
  if (!fs.existsSync(file)) return { accounts: [], apps: {} };
  const raw = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<Store>;
  if (!Array.isArray(raw.accounts)) throw new Error("Invalid account store");
  return { accounts: raw.accounts, apps: raw.apps || {} };
}

function writeStore(store: Store) {
  writeDistributionFile(filePath(), store);
}

export function socialApps(): SocialApps {
  return readStore().apps;
}

export type PublicAppConfig = { clientId: string; redirectUri: string; hasSecret: boolean };

export type PublicSocialApps = {
  publicBaseUrl?: string;
  youtube?: PublicAppConfig;
  tiktok?: PublicAppConfig;
  instagram?: PublicAppConfig;
  threads?: PublicAppConfig;
  x?: PublicAppConfig;
  pinterest?: PublicAppConfig;
};

/** Browser-safe app config. The client secret stays in data/db. */
export function publicApps(apps: SocialApps = socialApps()): PublicSocialApps {
  const row = (key: keyof Omit<SocialApps, "publicBaseUrl">): PublicAppConfig => {
    const app = apps[key];
    return {
      clientId: app?.clientId || "",
      redirectUri: app?.redirectUri || "",
      hasSecret: Boolean(app?.clientSecret?.trim()),
    };
  };
  return {
    publicBaseUrl: apps.publicBaseUrl,
    youtube: row("youtube"),
    tiktok: row("tiktok"),
    instagram: row("instagram"),
    threads: row("threads"),
    x: row("x"),
    pinterest: row("pinterest"),
  };
}

export function saveSocialApps(patch: SocialApps): SocialApps {
  return withDistributionLock(() => {
    const store = readStore();
    store.apps = { ...store.apps, ...patch };
    writeStore(store);
    return store.apps;
  });
}

export function listSocialAccounts(): SocialAccount[] {
  return readStore().accounts;
}

export function getSocialAccount(id: string): SocialAccount | undefined {
  const matches = readStore().accounts.filter((a) => a.id === id);
  return matches.length === 1 ? matches[0] : undefined;
}

// Public concurrency key. Contains no access or refresh credentials.
export function targetKey(row?: SocialAccount): string {
  if (!row || row.status !== "active") return "";
  // REV3 could retain a previous login's refresh token when replacing the
  // access token. A provider ID alone cannot verify a legacy credential pair.
  if ((row.accessToken || row.refreshToken) && !row.bindingId?.trim()) return "";
  return JSON.stringify([row.id, row.platform, row.platformUserId || null, row.bindingId || null, !!row.accessToken]);
}

type PublicSocialAccount = Omit<SocialAccount, "accessToken" | "refreshToken"> & {
  hasToken: boolean;
  targetKey: string;
};

export function publicAccount(row: SocialAccount): PublicSocialAccount {
  const account = { ...row, hasToken: Boolean(row.accessToken), targetKey: targetKey(row) };
  delete account.accessToken;
  delete account.refreshToken;
  return account;
}

export function upsertSocialAccount(input: Partial<SocialAccount> & { platform: SocialPlatform }): SocialAccount {
  return withDistributionLock(() => {
    const store = readStore();
    const now = nowIso();
    const existing = input.id ? store.accounts.find((a) => a.id === input.id) : undefined;
    const reconnect = input.accessToken !== undefined || input.refreshToken !== undefined || (existing && (
      input.platform !== existing.platform ||
      (input.platformUserId !== undefined && input.platformUserId !== existing.platformUserId)
    ));
    const row: SocialAccount = {
      bindingId: reconnect ? randomUUID() : existing?.bindingId,
      id: existing?.id || randomUUID(),
      platform: input.platform,
      accountName: input.accountName || existing?.accountName || input.platform,
      handle: reconnect ? input.handle : input.handle ?? existing?.handle,
      platformUserId: reconnect ? input.platformUserId : input.platformUserId ?? existing?.platformUserId,
      niche: input.niche ?? existing?.niche,
      country: input.country ?? existing?.country,
      language: input.language ?? existing?.language,
      defaultCharacterId: input.defaultCharacterId ?? existing?.defaultCharacterId,
      accountSubtype: input.accountSubtype || existing?.accountSubtype || "creator_hybrid_manual",
      status: input.status || existing?.status || "active",
      connectionState: input.connectionState || existing?.connectionState || "disconnected",
      auditStatus: input.auditStatus || existing?.auditStatus || (input.platform === "tiktok" ? "inbox_only" : "unaudited"),
      dailyQuotaRemaining: input.dailyQuotaRemaining ?? existing?.dailyQuotaRemaining,
      tokenExpiry: reconnect ? input.tokenExpiry : input.tokenExpiry ?? existing?.tokenExpiry,
      accessToken: reconnect ? input.accessToken : input.accessToken ?? existing?.accessToken,
      refreshToken: reconnect ? input.refreshToken : input.refreshToken ?? existing?.refreshToken,
      scopes: reconnect ? input.scopes : input.scopes ?? existing?.scopes,
      extra: reconnect ? input.extra : input.extra ?? existing?.extra,
      lastError: input.lastError,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    store.accounts = existing
      ? store.accounts.map((a) => (a.id === existing.id ? row : a))
      : [row, ...store.accounts];
    writeStore(store);
    return row;
  });
}

// Refreshes and asynchronous provider callbacks must not restore a replaced login.
export function updateBoundAccount(
  original: SocialAccount,
  patch: Pick<Partial<SocialAccount>, "accessToken" | "refreshToken" | "tokenExpiry" | "lastError" | "connectionState">,
) {
  return withDistributionLock(() => {
    const store = readStore();
    const current = store.accounts.find((a) => a.id === original.id);
    if (!current || !targetKey(current) || targetKey(current) !== targetKey(original) ||
        current.accessToken !== original.accessToken || current.refreshToken !== original.refreshToken) return;
    Object.assign(current, patch, { updatedAt: nowIso() });
    writeStore(store);
    return current;
  });
}

export function deleteSocialAccount(id: string): boolean {
  return withDistributionLock(() => {
    const store = readStore();
    const n = store.accounts.length;
    store.accounts = store.accounts.filter((a) => a.id !== id);
    if (store.accounts.length === n) return false;
    writeStore(store);
    return true;
  });
}

export function oauthStateFile() {
  ensureDataDirs();
  return path.join(dataRoot(), "db", "oauth-state.json");
}

export type OauthState = { platform: SocialPlatform; accountId?: string; codeVerifier?: string };

export function putOauthState(state: string, payload: OauthState) {
  const file = oauthStateFile();
  const cur = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>) : {};
  cur[state] = { ...payload, createdAt: nowIso() };
  fs.writeFileSync(file, JSON.stringify(cur, null, 2), "utf8");
}

export function takeOauthState(state: string): OauthState | undefined {
  const file = oauthStateFile();
  if (!fs.existsSync(file)) return undefined;
  const cur = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, OauthState>;
  const hit = cur[state];
  if (!hit) return undefined;
  delete cur[state];
  fs.writeFileSync(file, JSON.stringify(cur, null, 2), "utf8");
  return hit;
}
