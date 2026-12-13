import { UgcHome } from "@/components/create/UgcHome";
import { readFactoryV2 } from "@/lib/ugc-factory-v2";

export default async function UgcPage({ searchParams }: {
  searchParams: Promise<{ tab?: string; product?: string; production?: string; mode?: string; character?: string }>;
}) {
  const params = await searchParams;
  const legacy = params.production ? readFactoryV2() : null;
  const production = legacy?.productions.find((row) => row.id === params.production);
  const product = legacy?.skus.find((row) => row.id === production?.skuId)?.catalogProductId;
  const tab = params.tab && ["video", "carousel", "drama", "history"].includes(params.tab) ? params.tab : (production?.planningMode === "CAROUSEL" ? "carousel" : "video");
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
