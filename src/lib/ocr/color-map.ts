/**
 * Screenshot schedule color legend:
 * - Purple → working nights
 * - Green → vacation
 * - Blue → educational class / day shift
 */

export type ScheduleColorFamily = "purple" | "green" | "blue" | "none";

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

export function classifyScheduleColor(
  r: number,
  g: number,
  b: number,
): ScheduleColorFamily {
  const { h, s, l } = rgbToHsl(r, g, b);
  // Ignore near-white / near-black / gray cells
  if (s < 0.18 || l < 0.12 || l > 0.92) return "none";

  // Purple / violet (nights)
  if (h >= 250 && h <= 330) return "purple";

  // Green (vacation)
  if (h >= 85 && h <= 165) return "green";

  // Blue (day / education)
  if (h >= 185 && h < 250) return "blue";

  return "none";
}

/** Map legend color → shift type key. Blue defaults to day; education if text hints. */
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
  { family: "purple" as const, label: "Nights", color: "#7c3aed", shiftKey: "night" },
  { family: "green" as const, label: "Vacation", color: "#16a34a", shiftKey: "vacation" },
  {
    family: "blue" as const,
    label: "Day / education",
    color: "#2563eb",
    shiftKey: "day",
  },
] as const;

/** App display colors aligned with the screenshot legend */
export const SHIFT_TYPE_DISPLAY_COLORS: Record<string, string> = {
  night: "#7c3aed",
  vacation: "#16a34a",
  day: "#2563eb",
  education: "#3b82f6",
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
 * Sample the dominant chromatic color in a bbox (Tesseract coords ≈ image pixels).
 */
export function sampleCellColor(
  canvas: HTMLCanvasElement,
  bbox: { x0: number; y0: number; x1: number; y1: number },
): ScheduleColorFamily {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return "none";

  const scaleX = 1;
  const scaleY = 1;
  const x0 = Math.max(0, Math.floor(bbox.x0 * scaleX));
  const y0 = Math.max(0, Math.floor(bbox.y0 * scaleY));
  const x1 = Math.min(canvas.width, Math.ceil(bbox.x1 * scaleX));
  const y1 = Math.min(canvas.height, Math.ceil(bbox.y1 * scaleY));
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
    none: 0,
  };

  const step = Math.max(1, Math.floor(Math.sqrt(data.data.length / 4) / 40));
  for (let i = 0; i < data.data.length; i += 4 * step) {
    const r = data.data[i];
    const g = data.data[i + 1];
    const b = data.data[i + 2];
    const a = data.data[i + 3];
    if (a < 128) continue;
    counts[classifyScheduleColor(r, g, b)] += 1;
  }

  const chromatic = (["purple", "green", "blue"] as const)
    .map((k) => ({ k, n: counts[k] }))
    .sort((a, b) => b.n - a.n);

  const best = chromatic[0];
  const total = counts.purple + counts.green + counts.blue + counts.none;
  if (!best || best.n < total * 0.08 || best.n < 12) return "none";
  return best.k;
}
