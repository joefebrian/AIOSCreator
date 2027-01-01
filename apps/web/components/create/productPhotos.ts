export const MAX_PRODUCT_PHOTOS = 6;

// The character owns the URL array across tool changes. Keep only selected
// hashes for its lifetime, outside the request payload and browser storage.
const hashesBySelection = new WeakMap<string[], ReadonlyMap<string, string>>();

export function selectProductUrls(current: string[], next: string[]): string[] {
  const hashes = hashesBySelection.get(current);
  if (hashes) {
    const retained = new Map<string, string>();
    for (const url of next) {
      const hash = hashes.get(url);
      if (hash) retained.set(url, hash);
    }
    if (retained.size) hashesBySelection.set(next, retained);
  }
  return next;
}

async function productHash(file: File) {
  const bytes = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, "0")).join("");
}

export async function uploadProductFiles(
  products: string[],
  files: readonly File[],
  owns: () => boolean,
  uploadFile: (file: File) => Promise<{ mediaUrl?: string; error?: string }>,
) {
  const selected = new Set(products);
  const hashes = new Map(hashesBySelection.get(products));
  let duplicate = false;
  let message = "";
  for (const file of files) {
    if (!owns()) return;
    if (selected.size >= MAX_PRODUCT_PHOTOS) {
      message = "Full. Remaining photos skipped.";
      break;
    }

    let hash: string;
    try {
      hash = await productHash(file);
    } catch {
      message = "Could not verify the photo. Please try again.";
      break;
    }
    if (!owns()) return;

    // Keep upload ordering and server validation, even for a repeated file.
    // Only an accepted upload can account for a slot or a known fingerprint.
    let response;
    try {
      response = await uploadFile(file);
    } catch {
      message = "Upload failed.";
      break;
    }
    if (!owns()) return;
    const url = response.mediaUrl;
    if (!url) {
      message = response.error || "Upload failed.";
      break;
    }
    if (selected.has(url)) {
      duplicate = true;
      // A catalog selection may not have had local file bytes until now.
      if (!hashes.has(url)) hashes.set(url, hash);
    } else if (Array.from(hashes.values()).includes(hash)) {
      duplicate = true;
    } else {
      selected.add(url);
      hashes.set(url, hash);
    }
  }

  if (!owns()) return;
  const next = selected.size > products.length ? Array.from(selected) : products;
  if (hashes.size) hashesBySelection.set(next, hashes);
  return {
    products: next,
    hint: [duplicate && "Duplicate photos skipped.", message].filter(Boolean).join(" "),
  };
}
