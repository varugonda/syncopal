import { format, getDaysInMonth, getDay, startOfMonth } from "date-fns";
import type { ParsedOcrDay } from "@/lib/types";
import {
  classifyScheduleColor,
  loadImageToCanvas,
  shiftKeyFromColor,
  type ScheduleColorFamily,
} from "@/lib/ocr/color-map";

type Rect = { x0: number; y0: number; x1: number; y1: number };
type Chip = {
  x: number;
  y: number;
  family: Exclude<ScheduleColorFamily, "none">;
  n: number;
  density: number;
};

function defaultHours(key: string): { start: string | null; end: string | null } {
  if (key === "night") return { start: "19:00", end: "07:00" };
  if (key === "day" || key === "education") return { start: "07:00", end: "19:00" };
  if (key === "vacation" || key === "off") return { start: null, end: null };
  return { start: "07:00", end: "19:00" };
}

/**
 * Find small purple/green/blue/red color chips by clustering chromatic pixels.
 * This calendar paints tiny squares — not full day-cell fills.
 * Ignores "today" blue selection rings and weekend gray cell fills.
 */
function findChips(canvas: HTMLCanvasElement): Chip[] {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return [];
  let data: ImageData;
  try {
    data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  } catch {
    return [];
  }

  const step = Math.max(2, Math.floor(Math.min(canvas.width, canvas.height) / 280));
  const points: { x: number; y: number; family: Exclude<ScheduleColorFamily, "none"> }[] =
    [];

  // Skip top chrome / bottom tab bar (toolbar blues look like shift chips)
  const yMin = Math.floor(canvas.height * 0.24);
  const yMax = Math.floor(canvas.height * 0.86);
  const xMin = Math.floor(canvas.width * 0.01);
  const xMax = Math.floor(canvas.width * 0.99);

  for (let y = yMin; y < yMax; y += step) {
    for (let x = xMin; x < xMax; x += step) {
      const i = (y * canvas.width + x) * 4;
      if (data.data[i + 3] < 200) continue;
      const family = classifyScheduleColor(
        data.data[i],
        data.data[i + 1],
        data.data[i + 2],
      );
      if (family === "none") continue;
      points.push({ x, y, family });
    }
  }

  // Cluster points into chips
  const used = new Array(points.length).fill(false);
  const raw: Chip[] = [];
  const radius = Math.max(14, Math.min(canvas.width, canvas.height) * 0.035);

  for (let i = 0; i < points.length; i++) {
    if (used[i]) continue;
    const seed = points[i];
    const stack = [i];
    used[i] = true;
    let sx = 0;
    let sy = 0;
    let n = 0;
    let minX = seed.x;
    let maxX = seed.x;
    let minY = seed.y;
    let maxY = seed.y;
    const familyCounts: Record<string, number> = {
      purple: 0,
      green: 0,
      blue: 0,
      red: 0,
    };

    while (stack.length) {
      const idx = stack.pop()!;
      const p = points[idx];
      sx += p.x;
      sy += p.y;
      n += 1;
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
      familyCounts[p.family] += 1;
      for (let j = 0; j < points.length; j++) {
        if (used[j]) continue;
        const q = points[j];
        if (q.family !== seed.family) continue;
        const dx = q.x - p.x;
        const dy = q.y - p.y;
        if (dx * dx + dy * dy <= radius * radius) {
          used[j] = true;
          stack.push(j);
        }
      }
    }

    if (n < 4) continue; // noise
    const family = (Object.entries(familyCounts).sort((a, b) => b[1] - a[1])[0][0] ??
      seed.family) as Chip["family"];
    const bw = Math.max(step, maxX - minX);
    const bh = Math.max(step, maxY - minY);
    const expected = Math.max(1, Math.ceil(bw / step + 1) * Math.ceil(bh / step + 1));
    const density = n / expected;
    raw.push({ x: sx / n, y: sy / n, family, n, density });
  }

  // Solid legend chips are compact squares. The "today" highlight is a hollow
  // blue rectangle around the cell — large bbox, low fill density.
  const solid = raw.filter((c) => c.family !== "blue");
  const solidNs = solid.map((c) => c.n).sort((a, b) => a - b);
  const medianN =
    solidNs.length > 0 ? solidNs[Math.floor(solidNs.length / 2)]! : 40;
  const solidYs = solid.map((c) => c.y).sort((a, b) => a - b);
  const yLo =
    solidYs.length > 0
      ? solidYs[Math.floor(solidYs.length * 0.05)]!
      : 0;
  const yHi =
    solidYs.length > 0
      ? solidYs[Math.min(solidYs.length - 1, Math.floor(solidYs.length * 0.95))]!
      : canvas.height;

  return raw.filter((c) => {
    if (c.family !== "blue") return true;
    // Drop selection rings (hollow) and toolbar blues (above the chip band)
    if (c.density < 0.35) return false;
    if (c.n < medianN * 0.45 || c.n > medianN * 1.6) return false;
    if (c.y < yLo - 20 || c.y > yHi + 20) return false;
    return true;
  });
}

function buildDaysFromChips(
  chips: Chip[],
  bounds: Rect,
  year: number,
  monthIndex: number,
  weekStartsOn: 0 | 1,
  insetTopFrac: number,
): { days: ParsedOcrDay[]; score: number; weekStartsOn: 0 | 1 } {
  const daysInMonth = getDaysInMonth(new Date(year, monthIndex, 1));
  const firstDow = getDay(startOfMonth(new Date(year, monthIndex, 1)));
  const lead = (firstDow - weekStartsOn + 7) % 7;
  const totalCells = Math.ceil((lead + daysInMonth) / 7) * 7;
  const rows = totalCells / 7;
  const cols = 7;

  const top = bounds.y0 + (bounds.y1 - bounds.y0) * insetTopFrac;
  const gridH = Math.max(1, bounds.y1 - top);
  const gridW = Math.max(1, bounds.x1 - bounds.x0);
  const cellW = gridW / cols;
  const cellH = gridH / rows;

  const dayFamily = new Map<number, Chip["family"]>();

  for (const chip of chips) {
    if (
      chip.x < bounds.x0 ||
      chip.x > bounds.x1 ||
      chip.y < top ||
      chip.y > bounds.y1
    ) {
      continue;
    }
    const col = Math.min(cols - 1, Math.max(0, Math.floor((chip.x - bounds.x0) / cellW)));
    const row = Math.min(rows - 1, Math.max(0, Math.floor((chip.y - top) / cellH)));
    const cellIndex = row * cols + col;
    const day = cellIndex - lead + 1;
    if (day < 1 || day > daysInMonth) continue; // adjacent month
    const prev = dayFamily.get(day);
    if (!prev) {
      dayFamily.set(day, chip.family);
      continue;
    }
    // Priority: red (leave-out marker) > purple/green > blue (UI selection rings)
    const rank: Record<Chip["family"], number> = {
      red: 3,
      purple: 2,
      green: 2,
      blue: 0,
    };
    if (rank[chip.family] > rank[prev]) {
      dayFamily.set(day, chip.family);
    }
  }

  const days: ParsedOcrDay[] = [];
  let kept = 0;
  for (let day = 1; day <= daysInMonth; day++) {
    const family = dayFamily.get(day);
    const date = format(new Date(year, monthIndex, day), "yyyy-MM-dd");

    if (!family || family === "red") {
      days.push({
        day,
        date,
        rawText: family === "red" ? "color:red (left out)" : "empty",
        shiftKey: "off",
        startTime: null,
        endTime: null,
        confidence: family === "red" ? 0.55 : 0.2,
      });
      continue;
    }

    const shiftKey = shiftKeyFromColor(family);
    if (!shiftKey) {
      days.push({
        day,
        date,
        rawText: `color:${family}`,
        shiftKey: "off",
        startTime: null,
        endTime: null,
        confidence: 0.4,
      });
      continue;
    }

    kept += 1;
    const hours = defaultHours(shiftKey);
    days.push({
      day,
      date,
      rawText: `color:${family}`,
      shiftKey,
      startTime: hours.start,
      endTime: hours.end,
      confidence: 0.92,
    });
  }

  // Prefer grids where chips sit near cell centers (wrong week-start shifts them to edges)
  let alignment = 0;
  let solidInGrid = 0;
  let inMonthSolid = 0;
  for (const c of chips) {
    if (c.family === "blue") continue;
    if (c.x < bounds.x0 || c.x > bounds.x1 || c.y < top || c.y > bounds.y1) {
      continue;
    }
    solidInGrid += 1;
    const fx = (c.x - bounds.x0) / cellW;
    const fy = (c.y - top) / cellH;
    const col = Math.floor(fx);
    const row = Math.floor(fy);
    const day = row * cols + col - lead + 1;
    const dist = Math.hypot((fx % 1) - 0.5, (fy % 1) - 0.55);
    alignment -= dist;
    if (day >= 1 && day <= daysInMonth) inMonthSolid += 1;
  }

  const uniqueDays = dayFamily.size;
  const ratio = inMonthSolid / Math.max(1, uniqueDays);
  const adjacent = solidInGrid - inMonthSolid;

  // Prefer the caller's week-start preference slightly; both Sun and Mon are valid.
  const score =
    kept * 2 +
    uniqueDays * 3 +
    alignment * 20 -
    Math.abs(ratio - 1.15) * 30 -
    adjacent * 2;
  return { days, score, weekStartsOn };
}

export type OcrWeekStartsOn = 0 | 1;

export type OcrParseResult = {
  days: ParsedOcrDay[];
  weekStartsOn: OcrWeekStartsOn;
  weekStartLabel: "Sunday" | "Monday";
  /** True when Sunday vs Monday scores were close — user should confirm. */
  weekStartAmbiguous: boolean;
};

export function parseColorCalendarGrid(
  canvas: HTMLCanvasElement,
  year: number,
  monthIndex: number,
  options?: {
    preferredWeekStartsOn?: OcrWeekStartsOn;
    forceWeekStartsOn?: OcrWeekStartsOn;
  },
): OcrParseResult {
  const chips = findChips(canvas);
  if (chips.length === 0) {
    const fallback = options?.forceWeekStartsOn ?? options?.preferredWeekStartsOn ?? 1;
    return {
      days: [],
      weekStartsOn: fallback,
      weekStartLabel: fallback === 1 ? "Monday" : "Sunday",
      weekStartAmbiguous: false,
    };
  }

  // Bounds from solid legend chips only — ignore blue selection chrome
  const boundChips = chips.filter((c) => c.family !== "blue");
  const basis = boundChips.length >= 4 ? boundChips : chips;
  const xs = basis.map((c) => c.x).sort((a, b) => a - b);
  const ys = basis.map((c) => c.y).sort((a, b) => a - b);
  const x0 = xs[Math.floor(xs.length * 0.02)] ?? 0;
  const x1 = xs[Math.min(xs.length - 1, Math.floor(xs.length * 0.98))] ?? canvas.width;
  const y0 = ys[Math.floor(ys.length * 0.02)] ?? 0;
  const y1 = ys[Math.min(ys.length - 1, Math.floor(ys.length * 0.98))] ?? canvas.height;

  const padX = (x1 - x0) * 0.04;
  const padY = (y1 - y0) * 0.08;
  const chipBounds: Rect = {
    x0: Math.max(0, x0 - padX),
    y0: Math.max(0, y0 - padY),
    x1: Math.min(canvas.width, x1 + padX),
    y1: Math.min(canvas.height, y1 + padY),
  };

  const candidates: Rect[] = [
    chipBounds,
    // Tuned for this phone calendar screenshot family (header + grid + tab bar)
    {
      x0: 0,
      y0: canvas.height * 0.22,
      x1: canvas.width * 0.98,
      y1: canvas.height * 0.84,
    },
    {
      x0: canvas.width * 0.01,
      y0: canvas.height * 0.2,
      x1: canvas.width * 0.99,
      y1: canvas.height * 0.82,
    },
    {
      x0: 0,
      y0: canvas.height * 0.24,
      x1: canvas.width,
      y1: canvas.height * 0.8,
    },
  ];

  // Screenshots must be Sunday- or Monday-start calendars only.
  const weekStartsToTry: OcrWeekStartsOn[] =
    options?.forceWeekStartsOn != null
      ? [options.forceWeekStartsOn]
      : [0, 1];

  let bestSun: { days: ParsedOcrDay[]; score: number; weekStartsOn: OcrWeekStartsOn } | null = null;
  let bestMon: { days: ParsedOcrDay[]; score: number; weekStartsOn: OcrWeekStartsOn } | null = null;

  for (const bounds of candidates) {
    for (const weekStartsOn of weekStartsToTry) {
      for (const insetTop of [0, 0.04, 0.08, 0.12, 0.16, 0.2]) {
        const result = buildDaysFromChips(
          chips,
          bounds,
          year,
          monthIndex,
          weekStartsOn,
          insetTop,
        );
        const preferredBoost =
          options?.preferredWeekStartsOn === weekStartsOn ? 4 : 0;
        const scored = {
          ...result,
          score: result.score + preferredBoost,
        };
        if (weekStartsOn === 0) {
          if (!bestSun || scored.score > bestSun.score) bestSun = scored;
        } else if (!bestMon || scored.score > bestMon.score) {
          bestMon = scored;
        }
      }
    }
  }

  const best =
    !bestSun ? bestMon :
    !bestMon ? bestSun :
    bestMon.score >= bestSun.score ? bestMon : bestSun;

  const weekStartsOn = (best?.weekStartsOn ?? options?.preferredWeekStartsOn ?? 1) as OcrWeekStartsOn;
  const sunScore = bestSun?.score ?? Number.NEGATIVE_INFINITY;
  const monScore = bestMon?.score ?? Number.NEGATIVE_INFINITY;
  const gap = Math.abs(sunScore - monScore);
  const weekStartAmbiguous =
    options?.forceWeekStartsOn == null &&
    Number.isFinite(sunScore) &&
    Number.isFinite(monScore) &&
    gap < 8;

  return {
    days: best?.days ?? [],
    weekStartsOn,
    weekStartLabel: weekStartsOn === 1 ? "Monday" : "Sunday",
    weekStartAmbiguous,
  };
}

export async function runScheduleOcr(
  imageSource: File | Blob | string,
  year: number,
  monthIndex: number,
  onProgress?: (p: number) => void,
  options?: {
    preferredWeekStartsOn?: OcrWeekStartsOn;
    forceWeekStartsOn?: OcrWeekStartsOn;
  },
): Promise<OcrParseResult> {
  onProgress?.(0.2);
  const canvas = await loadImageToCanvas(imageSource);
  onProgress?.(0.55);
  const result = parseColorCalendarGrid(canvas, year, monthIndex, options);
  onProgress?.(1);
  return result;
}
