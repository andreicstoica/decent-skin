export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export interface Rgba extends Rgb {
  a: number;
}

export function parseCssRgba(raw: string): Rgba | null {
  const trimmed = raw.trim();
  if (trimmed.toLowerCase() === "transparent") {
    return { r: 0, g: 0, b: 0, a: 0 };
  }
  const m = trimmed.match(
    /^rgba?\(\s*(\d+(?:\.\d+)?|\.\d+)\s*[,\s]\s*(\d+(?:\.\d+)?|\.\d+)\s*[,\s]\s*(\d+(?:\.\d+)?|\.\d+)(?:\s*[,/]\s*(\d+(?:\.\d+)?%?|\.\d+%?))?\s*\)$/i,
  );
  if (!m) return null;
  let a = 1;
  if (m[4] !== undefined) {
    a = m[4].endsWith("%") ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
  }
  return {
    r: Number(m[1]),
    g: Number(m[2]),
    b: Number(m[3]),
    a: Math.max(0, Math.min(1, a)),
  };
}

export function parseCssRgb(raw: string): Rgb | null {
  const parsed = parseCssRgba(raw);
  if (!parsed) return null;
  return { r: parsed.r, g: parsed.g, b: parsed.b };
}

export function compositeOver(fgRgba: Rgba, bgRgb: Rgb): Rgb {
  const a = Math.max(0, Math.min(1, fgRgba.a));
  return {
    r: fgRgba.r * a + bgRgb.r * (1 - a),
    g: fgRgba.g * a + bgRgb.g * (1 - a),
    b: fgRgba.b * a + bgRgb.b * (1 - a),
  };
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

function resolveOpaqueBg(bgEl: HTMLElement, backdropEl?: HTMLElement): Rgb | null {
  const bg = parseCssRgba(getComputedStyle(bgEl).backgroundColor);
  if (!bg) return null;
  if (bg.a >= 1) return { r: bg.r, g: bg.g, b: bg.b };

  const layers: Rgba[] = [bg];
  let base: Rgb | null = null;

  if (backdropEl) {
    const back = parseCssRgba(getComputedStyle(backdropEl).backgroundColor);
    if (back && back.a >= 1) {
      base = { r: back.r, g: back.g, b: back.b };
    } else if (back && back.a > 0) {
      layers.push(back);
    }
  }

  if (!base) {
    let cur: HTMLElement | null = (backdropEl ?? bgEl).parentElement;
    while (cur) {
      const parentBg = parseCssRgba(getComputedStyle(cur).backgroundColor);
      if (parentBg) {
        if (parentBg.a >= 1) {
          base = { r: parentBg.r, g: parentBg.g, b: parentBg.b };
          break;
        }
        if (parentBg.a > 0) {
          layers.push(parentBg);
        }
      }
      cur = cur.parentElement;
    }
  }

  let resolved: Rgb = base ?? { r: 255, g: 255, b: 255 };
  for (let i = layers.length - 1; i >= 0; i--) {
    resolved = compositeOver(layers[i]!, resolved);
  }
  return resolved;
}

export function measureContrast(
  fgEl: HTMLElement,
  bgEl: HTMLElement,
  backdropEl?: HTMLElement,
): {
  ratio: number | null;
  fgHex: string;
  bgHex: string;
} {
  const fgRaw = parseCssRgba(getComputedStyle(fgEl).color);
  const bg = resolveOpaqueBg(bgEl, backdropEl);
  if (!fgRaw || !bg) return { ratio: null, fgHex: "", bgHex: "" };
  const fg = fgRaw.a < 1 ? compositeOver(fgRaw, bg) : { r: fgRaw.r, g: fgRaw.g, b: fgRaw.b };
  return {
    ratio: contrastRatio(fg, bg),
    fgHex: rgbToHex(fg),
    bgHex: rgbToHex(bg),
  };
}
