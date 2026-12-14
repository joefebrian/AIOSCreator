import { TARGET_MARKETS, type TargetLocale, type TargetMarket } from "../markets";
import { AFFILIATE_DISCLOSURE } from "../affiliate-skill";
import type { PeopleMode } from "./carousel/people";

export const HOOKS = [
  { id: "detail", name: "Detail tersembunyi" },
  { id: "question", name: "Sebelum beli" },
  { id: "reveal", name: "Tebak produknya" },
] as const;

export const SCENES = [
  { id: "match", label: "Ikuti latar video", prompt: "Preserve the location, lighting and spatial layout of the video reference" },
  { id: "home", label: "Ruang keluarga", prompt: "A lived-in living room, low table and window light" },
  { id: "desk", label: "Meja kerja", prompt: "A home office with a wooden desk in natural daylight" },
  { id: "cafe", label: "Kafe", prompt: "A quiet neighbourhood cafe, a table near the window" },
  { id: "kitchen", label: "Dapur", prompt: "A sunlit kitchen with a clear counter" },
  { id: "outside", label: "Taman", prompt: "An outdoor park bench in open shade" },
] as const;
export type Hook = (typeof HOOKS)[number]["id"];
export type Mode = "recreate" | "concept" | "local" | "carousel";
export type Profile = {
  language: string;
  hint: string;
  disclosure: string;
  ai: string;
  hooks: Record<Hook, string>;
  demo: string;
  cta: string;
  slides: string[];
};
const english: Profile = {
  language: "American English", hint: "en", disclosure: AFFILIATE_DISCLOSURE, ai: "AI-generated visuals.",
  hooks: { detail: "Spot the detail I almost missed?", question: "Would you buy this from one photo?", reveal: "Can you guess what this is up close?" },
  demo: "Here's {name} up close. Take a look from this angle.",
  cta: "Check the listing for the exact version.",
  slides: ["First, a little context", "Meet {name}", "A closer look", "Now from another angle", "Which detail matters to you?"],
};
export const COPY: Record<TargetLocale, Profile> = {
  "id-ID": {
    language: "Bahasa Indonesia", hint: "id",
    disclosure: "Iklan afiliasi. Aku bisa dapat komisi kalau kamu beli lewat tautan ini.", ai: "Visual dibuat dengan AI.",
    hooks: { detail: "Sadar nggak ada detail kecil di sini?", question: "Yakin mau beli dari satu foto aja?", reveal: "Kalau sedekat ini, bisa tebak ini apa?" },
    demo: "Ini {name}. Coba lihat lebih dekat dari sisi ini.",
    cta: "Cek dulu variannya di toko, ya.",
    slides: ["Mulai dari tampilan utuh", "Kenalan sama {name}", "Lihat lebih dekat", "Sekarang dari sisi lain", "Detail mana yang kamu cari?"],
  },
  "ms-MY": {
    language: "Bahasa Melayu", hint: "ms",
    disclosure: "Iklan afiliasi. Saya mungkin menerima komisen jika anda membeli melalui pautan ini.", ai: "Visual dijana dengan AI.",
    hooks: { detail: "Perasan tak bahagian kecil ni?", question: "Nak beli lepas tengok satu gambar saja?", reveal: "Cuba teka benda apa ni dari dekat." },
    demo: "Ini {name}. Jom tengok dari dekat, dari sudut ni pula.",
    cta: "Semak dulu pilihan yang ada di kedai.",
    slides: ["Mula dengan rupa keseluruhan", "Kenali {name}", "Tengok dari dekat", "Dari sudut lain pula", "Apa yang anda cari?"],
  },
  "th-TH": {
    language: "ภาษาไทย", hint: "th",
    disclosure: "โฆษณา ฉันอาจได้รับค่าคอมมิชชันหากคุณซื้อผ่านลิงก์นี้", ai: "ภาพสร้างด้วย AI",
    hooks: { detail: "สังเกตเห็นจุดเล็ก ๆ ตรงนี้ไหม", question: "เห็นแค่รูปเดียวจะตัดสินใจซื้อเลยไหม", reveal: "ดูใกล้ ๆ แบบนี้ ทายออกไหมว่าคืออะไร" },
    demo: "นี่คือ {name} ลองดูใกล้ ๆ จากมุมนี้กัน",
    cta: "อย่าลืมเช็กรุ่นที่ร้านก่อนซื้อนะ",
    slides: ["เริ่มจากภาพรวม", "รู้จักกับ {name}", "ลองดูใกล้ ๆ", "ดูจากอีกมุมกัน", "คุณมองหาจุดไหนอยู่"],
  },
  "fil-PH": {
    language: "Filipino", hint: "fil",
    disclosure: "May affiliate link dito. Puwede akong kumita ng komisyon kapag bumili ka gamit ito.", ai: "Gawa ng AI ang mga larawan.",
    hooks: { detail: "Napansin mo ba ang maliit na detalyeng ito?", question: "Bibili ka ba base sa iisang litrato?", reveal: "Mahuhulaan mo ba kung ano ito?" },
    demo: "Ito ang {name}. Tingnan natin nang malapitan mula sa anggulong ito.",
    cta: "Tingnan muna ang mga pagpipilian sa shop.",
    slides: ["Tingnan muna ang kabuuan", "Kilalanin ang {name}", "Tingnan nang malapitan", "Mula sa ibang anggulo", "Anong detalye ang hanap mo?"],
  },
  "en-US": english,
  "en-MY": { ...english, language: "Malaysian English", cta: "Have a look at the options in the shop." },
  "en-PH": { ...english, language: "Philippine English", cta: "Check which version is in the shop before you order." },
  "en-SG": { ...english, language: "Singapore English", demo: "Here's {name}. Let's take a closer look at this side.", cta: "Check the options in the shop first." },
  "en-AU": { ...english, language: "Australian English", demo: "Here's {name}. Have a look at this side up close.", cta: "Double-check the listing before you order." },
};

export type Listing = { state: "missing" | "review" | "unlinked" | "saved" | "ready"; platform?: string; listingId?: string; url?: string; destinationId?: string };
export type ProductOption = {
  id: string; skuId: string; name: string; title: string; provider: string; brand?: string; providerProductId?: string; image: string; photos: string[];
  names: Partial<Record<TargetLocale, string>>; listings: Record<TargetMarket, Listing>; facts: string[];
};
export type Cast = { id: string; name: string; thumb: string; markets: string[] };
export type Sample = { id: string; label: string; seconds: number; videoUrl: string; posterUrl?: string; templateId: string; skillId: string; note?: string; productId?: string };
export type Preset = { id: string; name: string; aspect: "9:16" | "4:5"; roles: string[] };
export type Engine = { id: string; name: string; usd: number; available: boolean; reason?: string };
export type Variant = { market: TargetMarket; locale: TargetLocale; characterId: string; lines: string[] };
export type Recipe = {
  mode: Mode; keepActor?: boolean; productId: string; clipId: string; people: PeopleMode; scene: string; hook: Hook;
  engine: string; starterId: string; start: number; seconds: number; captions: boolean;
};
export type RequestPack = Recipe & { variants: Variant[] };
export type Result = Variant & {
  id: string; status: "queued" | "running" | "error" | "done" | "review" | "cancelled";
  step: string; error?: string; spent: number; file?: string; clean?: string; post?: string; subtitles?: string;
  qc?: { wer: number; face: number | null }; providerJobId?: string;
};
export type Batch = {
  id: string; requestHash?: string; createdAt: string; recipe: Recipe; name: string; quote: number; results: Result[];
};
export type StudioData = {
  products: ProductOption[]; characters: Cast[]; samples: Sample[]; presets: Preset[]; engines: Engine[];
  videoEngines: Engine[]; budget: number | null; carouselBudget: number; batches: Batch[];
};
export const INITIAL: Recipe = {
  mode: "recreate", productId: "", clipId: "", people: "hands", scene: "home", hook: "detail", engine: "", starterId: "",
  start: 0, seconds: 4, captions: true,
};

export function marketById(id: string) {
  const market = TARGET_MARKETS.find((item) => item.id === id);
  if (!market) throw new Error("Negara tidak didukung.");
  return market;
}

export function draftLines(recipe: Recipe, product: ProductOption, locale: TargetLocale, preset?: Preset) {
  const words = COPY[locale];
  const name = product.names[locale] || product.name;
  const hook = words.hooks[recipe.hook];
  const middle = recipe.mode === "carousel"
    ? words.slides.slice(0, (preset?.roles.length || 7) - 2)
    : [words.demo];
  return [hook, ...middle.map((line) => line.replace("{name}", () => name)), words.cta];
}

export function affiliatePost(product: ProductOption, variant: Variant, ai: boolean) {
  const copy = COPY[variant.locale];
  const dest = product.listings[variant.market];
  // A draft can be exported without an offer. Never substitute a source URL or an unreviewed link.
  return [
    copy.disclosure, ai ? copy.ai : "", ...variant.lines,
    dest.state === "ready" ? dest.url : "",
  ].filter(Boolean).join("\n");
}

export function priceEach(recipe: Recipe, unit: number, count: number) {
  if (recipe.mode === "local") return 0;
  if (recipe.mode === "carousel") return unit ? count * (unit + 0.04) * 2 : 0;
  // Cost ceiling for one take, including billed reference seconds, voice, and ASR. No automatic paid retakes.
  return (16 + (recipe.mode === "recreate" ? recipe.seconds : 0)) * unit + 0.18;
}

export function isActive(batch: Batch) {
  return batch.results.some((row) => row.status === "running" || row.status === "queued");
}
