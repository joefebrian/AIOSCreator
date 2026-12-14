import type { SkuImageRole } from "./product-import";

export function skuIdentityUrl(product: { images?: string[]; imageRoles?: SkuImageRole[]; defaultImageUrl?: string }) {
  if (product.defaultImageUrl && product.images?.includes(product.defaultImageUrl)) return product.defaultImageUrl;
  const roles = product.imageRoles || [];
  const index = roles.indexOf("identity");
  return index >= 0 ? product.images?.[index] || "" : "";
}

export function catalogPhotos(product: Parameters<typeof skuIdentityUrl>[0]) {
  return [...new Set([skuIdentityUrl(product), ...(product.images || [])])]
    .filter((url) => url.startsWith("/api/media/") && !url.includes("..") && !url.includes("\\"));
}
