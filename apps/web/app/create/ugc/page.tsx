import { redirect } from "next/navigation";
import { UgcHome } from "@/components/create/UgcHome";
import { readFactoryV2 } from "@/lib/ugc-factory-v2";

export default async function UgcPage({ searchParams }: {
  searchParams: Promise<{ tab?: string; product?: string; production?: string; mode?: string; character?: string; market?: string; locale?: string; scene?: string }>;
}) {
  const params = await searchParams;
  const legacy = params.production ? readFactoryV2() : null;
  const production = legacy?.productions.find((row) => row.id === params.production);
  const product = legacy?.skus.find((row) => row.id === production?.skuId)?.catalogProductId;
  if (params.tab === "drama") {
    const target = new URLSearchParams({ from: "factory" });
    const values = { product: params.product || product, market: params.market || production?.market,
      locale: params.locale || production?.locale, character: params.character, scene: params.scene };
    for (const [key, value] of Object.entries(values)) if (value) target.set(key, value);
    redirect("/create/short-drama?" + target);
  }
  const tab = params.tab && ["video", "carousel", "history"].includes(params.tab) ? params.tab : (production?.planningMode === "CAROUSEL" ? "carousel" : "video");
  return (
    <UgcHome
      key={JSON.stringify(params)}
      tab={tab} productId={params.product || product || ""} characterId={params.character || ""}
      market={production?.market} locale={production?.locale}
      sampleId={production?.pinnedReferences?.[0]?.referenceId}
      faceless={params.mode === "faceless"}
    />
  );
}
