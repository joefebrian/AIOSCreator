import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { dataRoot, ensureDataDirs } from "./paths";

// Account relinks and publication commits share this short, synchronous critical
// section, including across Next workers. Never hold the lock while awaiting I/O.
// Another worker may be finishing a short commit. Allow brief contention,
// but never take over an existing lock, even if its owner may have crashed.
const waitFlag = new Int32Array(new SharedArrayBuffer(4));
function acquire(lock: string) {
  // Windows may round short sleeps to a full timer tick under contention.
  const deadline = Date.now() + 2_000;
  for (;;) {
    try {
      return fs.openSync(lock, "wx", 0o600);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST" || Date.now() >= deadline) throw error;
      Atomics.wait(waitFlag, 0, 0, 5);
    }
  }
}

let held = false;
export function withDistributionLock<T>(commit: () => T): T {
  if (held) return commit();
  ensureDataDirs();
  const lock = path.join(dataRoot(), "db", "distribution.lock");
  const fd = acquire(lock);
  held = true;
  try {
    return commit();
  } finally {
    held = false;
    fs.closeSync(fd);
    fs.unlinkSync(lock);
  }
}

// Readers outside a commit see either the old or new complete JSON file.
export function writeDistributionFile(file: string, store: unknown) {
  const tmp = file + "." + randomUUID() + ".tmp";
  try {
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), { flag: "wx", mode: 0o600 });
    fs.renameSync(tmp, file);
  } finally {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  }
}
