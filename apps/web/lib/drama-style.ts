export const DRAMA_STYLES = ["photoreal", "cinematic", "anime", "fantasy", "documentary"] as const;
export type DramaStyle = (typeof DRAMA_STYLES)[number];

export function dramaStylePrefix(style: string) {
  switch (style) {
    case "anime":
      return "Anime cel-shaded, consistent character colors, clean line, 9:16";
    case "fantasy":
      return "Fantasy cinematic, practical costume, motivated light, 9:16";
    case "documentary":
      return "Documentary photograph, available light, unposed, 9:16";
    case "cinematic":
      return "Cinematic film still, motivated light, 9:16";
    default:
      return "Photoreal cinematic, unretouched skin, pores, no glass skin, 9:16";
  }
}

export function dramaEpisodeCount(n: unknown) {
  const v = Math.round(Number(n) || 1);
  if (!Number.isFinite(v)) return 1;
  return Math.min(5, Math.max(1, v));
}

export function isDramaStyle(v: string): v is DramaStyle {
  return (DRAMA_STYLES as readonly string[]).includes(v);
}
