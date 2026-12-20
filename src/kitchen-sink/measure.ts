export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export function parseCssRgb(raw: string): Rgb | null {
  const m = raw.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
  if (!m) return null;
  return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]) };
}

export function rgbToHex({ r, g, b }: Rgb): string {
  const hex = (n: number) => Math.round(n).toString(16).padStart(2, "0");
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

function channelLuminance(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(rgb: Rgb): number {
  return (
    0.2126 * channelLuminance(rgb.r) +
    0.7152 * channelLuminance(rgb.g) +
    0.0722 * channelLuminance(rgb.b)
  );
}

export function contrastRatio(fg: Rgb, bg: Rgb): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function measureContrast(fgEl: HTMLElement, bgEl: HTMLElement): {
  ratio: number | null;
  fgHex: string;
  bgHex: string;
} {
  const fg = parseCssRgb(getComputedStyle(fgEl).color);
  const bg = parseCssRgb(getComputedStyle(bgEl).backgroundColor);
  if (!fg || !bg) return { ratio: null, fgHex: "", bgHex: "" };
  return {
    ratio: contrastRatio(fg, bg),
    fgHex: rgbToHex(fg),
    bgHex: rgbToHex(bg),
  };
}
