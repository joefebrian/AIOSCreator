import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { hostPublicFile } from "./cloud-video";
import { dataRoot } from "./paths";

const HOST = "ark.ap-southeast-1.byteplusapi.com";
const REGION = "ap-southeast-1";
const SERVICE = "ark";
const VERSION = "2024-01-01";
const GROUP_NAME = "AIOSCreator Virtual Portraits";

type OpenApi<T> = {
  ResponseMetadata?: { RequestId?: string; Error?: { Code?: string; Message?: string } };
  Result?: T;
};

type Cache = { groupId?: string; byHash: Record<string, string> };

function cacheFile() {
  return path.join(dataRoot(), "db", "byteplus-portrait-assets.json");
}

function readCache(): Cache {
  try {
    const parsed = JSON.parse(fs.readFileSync(cacheFile(), "utf8")) as Cache;
    return { groupId: parsed.groupId, byHash: parsed.byHash || {} };
  } catch {
    return { byHash: {} };
  }
}

function writeCache(cache: Cache) {
  fs.mkdirSync(path.dirname(cacheFile()), { recursive: true });
  fs.writeFileSync(cacheFile(), JSON.stringify(cache), "utf8");
}

function portraitKeys() {
  const file = path.join(dataRoot(), "db", "factory-byteplus.json");
  const saved = JSON.parse(fs.readFileSync(file, "utf8")) as { accessKeyId?: string; secretAccessKey?: string };
  const accessKeyId = (saved.accessKeyId || process.env.BYTEPLUS_ACCESS_KEY_ID || "").trim();
  const secretAccessKey = (saved.secretAccessKey || process.env.BYTEPLUS_SECRET_ACCESS_KEY || "").trim();
  if (!accessKeyId || !secretAccessKey) {
    throw new Error(
      "BytePlus blocked the photo as a real person. Register it in the virtual portrait library first. That API needs an Access Key pair (accessKeyId and secretAccessKey), not the inference key. Add the pair to the Factory BytePlus config, and sign the asset authorization once in the console.",
    );
  }
  return { accessKeyId, secretAccessKey };
}

function rfc3986(value: string) {
  return encodeURIComponent(value).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
}

function sha256(value: string) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function hmac(key: Buffer | string, value: string) {
  return crypto.createHmac("sha256", key).update(value, "utf8").digest();
}

async function ark<T>(action: string, body: Record<string, unknown>): Promise<T> {
  const { accessKeyId, secretAccessKey } = portraitKeys();
  const payload = JSON.stringify(body);
  const payloadHash = sha256(payload);
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const query = `Action=${rfc3986(action)}&Version=${rfc3986(VERSION)}`;
  const canonicalHeaders = `content-type:application/json\nhost:${HOST}\nx-content-sha256:${payloadHash}\nx-date:${amzDate}\n`;
  const signedHeaders = "content-type;host;x-content-sha256;x-date";
  const canonical = ["POST", "/", query, canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const scope = `${dateStamp}/${REGION}/${SERVICE}/request`;
  const stringToSign = ["HMAC-SHA256", amzDate, scope, sha256(canonical)].join("\n");
  const signingKey = hmac(hmac(hmac(hmac(secretAccessKey, dateStamp), REGION), SERVICE), "request");
  const signature = crypto.createHmac("sha256", signingKey).update(stringToSign, "utf8").digest("hex");
  const res = await fetch(`https://${HOST}/?${query}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Host: HOST,
      "X-Date": amzDate,
      "X-Content-Sha256": payloadHash,
      Authorization: `HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
    body: payload,
    signal: AbortSignal.timeout(60_000),
  });
  const json = (await res.json().catch(() => ({}))) as OpenApi<T>;
  const message = json.ResponseMetadata?.Error?.Message;
  if (!res.ok || message) {
    throw new Error(message || `BytePlus ${action} HTTP ${res.status}`);
  }
  if (!json.Result) throw new Error(`BytePlus ${action} returned no result.`);
  return json.Result;
}

async function portraitGroupId() {
  const cache = readCache();
  if (cache.groupId) return cache.groupId;
  const listed = await ark<{ Items?: { Id?: string; Name?: string }[] }>("ListAssetGroups", {
    Filter: { GroupType: "AIGC" },
    MaxResults: 50,
    ProjectName: "default",
  });
  const found = (listed.Items || []).find((item) => item.Name === GROUP_NAME && item.Id);
  const groupId =
    found?.Id ||
    (
      await ark<{ Id?: string }>("CreateAssetGroup", {
        Name: GROUP_NAME,
        Description: "AIOSCreator virtual portraits for Seedance. AI character plates.",
        GroupType: "AIGC",
        ProjectName: "default",
      })
    ).Id;
  if (!groupId) throw new Error("BytePlus did not return a portrait group id.");
  cache.groupId = groupId;
  writeCache(cache);
  return groupId;
}

async function waitUntilActive(id: string) {
  for (let i = 0; i < 40; i++) {
    const asset = await ark<{ Status?: string; Error?: { Message?: string } }>("GetAsset", { Id: id, ProjectName: "default" });
    const status = asset.Status || "";
    if (status === "Active") return id;
    if (status === "Failed") throw new Error(asset.Error?.Message || `Portrait asset ${id} failed review.`);
    await new Promise((resolve) => setTimeout(resolve, 3_000));
  }
  throw new Error("Portrait asset is still in review. Try the clip again in a minute.");
}

/** Register one AI plate in the AIGC portrait library and return its asset id. */
export async function registerVirtualPortrait(filePath: string) {
  const hash = crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
  const cache = readCache();
  const cached = cache.byHash[hash];
  if (cached) return cached;
  const groupId = await portraitGroupId();
  const ext = path.extname(filePath).toLowerCase();
  const mime = ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : ext === ".webp" ? "image/webp" : "image/png";
  const url = await hostPublicFile(filePath, mime, "portrait.png");
  const created = await ark<{ Id?: string }>("CreateAsset", {
    GroupId: groupId,
    URL: url,
    Name: `ac-${hash.slice(0, 16)}`,
    AssetType: "Image",
    ProjectName: "default",
  });
  if (!created.Id) throw new Error("BytePlus did not return a portrait asset id.");
  const id = await waitUntilActive(created.Id);
  const next = readCache();
  next.groupId = next.groupId || groupId;
  next.byHash[hash] = id;
  writeCache(next);
  return id;
}
