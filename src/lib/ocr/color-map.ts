/**
 * Screenshot schedule color legend (from real hospital calendar chips):
 * - Purple ≈ rgb(169,115,207) → nights
 * - Green  ≈ rgb(110,144,119) muted → vacation
 * - Blue   → educational class / day shift
 * - Solid red/coral ≈ rgb(244,73,117) → leave out
 * - Half-color / half-white (incl. half-red) → pending
 *
 * Colors are small squares inside each day cell, NOT full cell fills.
 * Note: on white weekday cells the white half of a pending chip can look
 * "solid"; weekends make the split obvious against gray.
 */

export type ScheduleColorFamily = "purple" | "green" | "blue" | "red" | "none";

export function rgbToHsl(r: number, g: number, b: number): {
  h: number;
  s: number;
  l: number;
} {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  switch (max) {
    case r:
      h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
      break;
    case g:
      h = ((b - r) / d + 2) / 6;
      break;
    default:
      h = ((r - g) / d + 4) / 6;
      break;
  }
  return { h: h * 360, s, l };
}

/** Weekend cell fills are light gray (~rgb 230) with nearly equal channels. */
function isNeutralBackground(r: number, g: number, b: number, s: number, l: number): boolean {
  const spread = Math.max(r, g, b) - Math.min(r, g, b);
  if (l < 0.08 || l > 0.92) return true;
  // Flat gray / off-white — Sat/Sun columns and empty weekday cells
  if (spread < 14) return true;
  if (s < 0.06) return true;
  // Slightly tinted gray (JPEG) still not a chip
  if (spread < 22 && s < 0.12 && l >= 0.78) return true;
  return false;
}

export function classifyScheduleColor(
  r: number,
  g: number,
  b: number,
): ScheduleColorFamily {
  const { h, s, l } = rgbToHsl(r, g, b);

  if (isNeutralBackground(r, g, b, s, l)) return "none";

  // Coral / hot-pink red chips (Aug calendar) — leave out
  // Measured ~h 344, s 0.89, l 0.62
  if ((h >= 320 || h <= 30) && s >= 0.25 && l >= 0.35 && l <= 0.8) {
    return "red";
  }
  // Strong red channel dominance
  if (r > g + 45 && r > b + 25 && r > 160) return "red";

  // Purple / lavender chips — measured ~h 275, s 0.49, l 0.63
  if (h >= 255 && h <= 305 && s >= 0.18 && l >= 0.35 && l <= 0.85) {
    return "purple";
  }

  // Muted forest green chips — measured ~h 135, s 0.13–0.16, l 0.50
  // Require a real green bias so weekend gray can't pass as green.
  if (
    h >= 95 &&
    h <= 160 &&
    s >= 0.1 &&
    s <= 0.45 &&
    l >= 0.28 &&
    l <= 0.7 &&
    g >= r + 2 &&
    g >= b + 2
  ) {
    return "green";
  }
  // Slightly richer greens still count
  if (
    h >= 85 &&
    h <= 165 &&
    s >= 0.2 &&
    l >= 0.25 &&
    l <= 0.75 &&
    g >= r &&
    g >= b
  ) {
    return "green";
  }

  // Solid blue shift chips — include slightly brighter fills from phone JPEGs.
  // Selection rings are filtered later by low fill density, not by this range.
  if (h >= 185 && h < 255 && s >= 0.2 && l >= 0.25 && l <= 0.78) {
    return "blue";
  }

  return "none";
}

/** Map legend color → shift type key. Red / unknown → null (leave out). */
export function shiftKeyFromColor(
  family: ScheduleColorFamily,
  rawText = "",
): string | null {
  if (family === "purple") return "night";
  if (family === "green") return "vacation";
  if (family === "blue") {
    const t = rawText.toLowerCase();
    if (/\b(edu|ce|class|orient|training|education)\b/.test(t)) {
      return "education";
    }
    return "day";
  }
  return null;
}

export const SCHEDULE_COLOR_LEGEND = [
  { family: "purple" as const, label: "Nights", color: "#a973cf", shiftKey: "night" },
  { family: "green" as const, label: "Vacation", color: "#6e9077", shiftKey: "vacation" },
  {
    family: "blue" as const,
    label: "Day / education",
    color: "#2563eb",
    shiftKey: "day",
  },
  {
    family: "pending" as const,
    label: "Pending (half chip)",
    color: "#d4a017",
    shiftKey: "pending",
  },
] as const;

export const SHIFT_TYPE_DISPLAY_COLORS: Record<string, string> = {
  night: "#a973cf",
  vacation: "#6e9077",
  day: "#2563eb",
  education: "#3b82f6",
  pending: "#d4a017",
};

export async function loadImageToCanvas(
  source: File | Blob | string,
): Promise<HTMLCanvasElement> {
  const url =
    typeof source === "string" ? source : URL.createObjectURL(source);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not load schedule image"));
      el.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Canvas unsupported");
    ctx.drawImage(img, 0, 0);
    return canvas;
  } finally {
    if (typeof source !== "string") URL.revokeObjectURL(url);
  }
}

/**
 * Detect the small color chip inside a day cell (not a full-cell fill).
 * Returns the chip family, or "none" if empty / only red.
 */
export function sampleCellColor(
  canvas: HTMLCanvasElement,
  bbox: { x0: number; y0: number; x1: number; y1: number },
): ScheduleColorFamily {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return "none";

  // Keep most of the cell — chips are small and sit in the middle/lower area
  const padX = Math.max(1, (bbox.x1 - bbox.x0) * 0.08);
  const padY = Math.max(1, (bbox.y1 - bbox.y0) * 0.08);
  const x0 = Math.max(0, Math.floor(bbox.x0 + padX));
  const y0 = Math.max(0, Math.floor(bbox.y0 + padY));
  const x1 = Math.min(canvas.width, Math.ceil(bbox.x1 - padX));
  const y1 = Math.min(canvas.height, Math.ceil(bbox.y1 - padY));
  const w = Math.max(1, x1 - x0);
  const h = Math.max(1, y1 - y0);

  let data: ImageData;
  try {
    data = ctx.getImageData(x0, y0, w, h);
  } catch {
    return "none";
  }

  const counts: Record<ScheduleColorFamily, number> = {
    purple: 0,
    green: 0,
    blue: 0,
    red: 0,
    none: 0,
  };

  // Dense sample — chips can be only ~20–40px
  const step = Math.max(1, Math.floor(Math.min(w, h) / 40));
  for (let py = 0; py < h; py += step) {
    for (let px = 0; px < w; px += step) {
      const i = (py * w + px) * 4;
      if (data.data[i + 3] < 128) continue;
      counts[
        classifyScheduleColor(data.data[i], data.data[i + 1], data.data[i + 2])
      ] += 1;
    }
  }

  // Chip size threshold (scaled loosely to cell size)
  const minChip = Math.max(8, Math.floor((w * h) / (step * step) * 0.02));

  const ranked = (["purple", "green", "blue", "red"] as const)
    .map((k) => ({ k, n: counts[k] }))
    .filter((x) => x.n >= minChip)
    .sort((a, b) => b.n - a.n);

  if (ranked.length === 0) return "none";

  const best = ranked[0];
  // If red is the strongest chip, leave the day out
  if (best.k === "red") return "none";
  // If red is close to the winner, treat as ambiguous → leave out
  const redCount = counts.red;
  if (redCount >= minChip && redCount >= best.n * 0.7) return "none";

  return best.k;
}
