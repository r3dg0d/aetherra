export type StreetlightBounds = { s: number; w: number; n: number; e: number };

export function normalizeStreetlightView(b: StreetlightBounds): StreetlightBounds | null {
  if (!(b.s >= -90 && b.n <= 90 && b.n > b.s && b.w >= -180 && b.e <= 180 && b.e > b.w))
    return null;
  const s = Math.round(b.s * 100);
  const w = Math.round(b.w * 100);
  const n = Math.round(b.n * 100);
  const e = Math.round(b.e * 100);
  if (n <= s || e <= w || (n - s) * (e - w) > 500) return null;
  return { s: s / 100, w: w / 100, n: n / 100, e: e / 100 };
}

export function streetlightViewKey({ s, w, n, e }: StreetlightBounds): string {
  return `${s},${w},${n},${e}`;
}
