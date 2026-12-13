const ENGLISH = new Set(["the", "this", "with", "your", "before", "after", "and", "for", "you", "my", "is", "are", "buy", "best", "results"]);
const ALLOWED_MIX = new Set(["step", "pov", "no"]);

export function claimWarning(text: string, banned: string[] = []) {
  const hit = banned.find((word) => word && text.toLowerCase().includes(word.toLowerCase()));
  if (hit) return `Kata terlarang: ${hit}.`;
  if (/lebih cerah|hilang|putihin|3 bulan|sudah sebulan|rp\s?\d|this is a\b/i.test(text)) {
    return "Klaim hasil, riwayat pakai, atau harga tidak boleh.";
  }
  const tokens = text.toLowerCase().match(/[a-z]+/g) || [];
  const foreign = tokens.filter((token) => ENGLISH.has(token) && !ALLOWED_MIX.has(token));
  if (tokens.length && foreign.length / tokens.length > 0.1) return "Lebih dari 10% kata bukan bahasa carousel.";
  return "";
}
