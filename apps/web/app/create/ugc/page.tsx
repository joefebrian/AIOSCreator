import { Suspense } from "react";
import { UgcHome } from "@/components/create/UgcHome";

export default async function UgcPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  return (
    <Suspense fallback={<p className="p-6 text-[13px] text-[#6B7280]">Loading UGC Factory…</p>}>
      <UgcHome tab={tab || "video"} />
    </Suspense>
  );
}
