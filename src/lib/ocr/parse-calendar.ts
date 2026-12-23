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
  bw: number;
  bh: number;
  pending: boolean;
};

function defaultHours(key: string): { start: string | null; end: string | null } {
  if (key === "night") return { start: "19:00", end: "07:00" };
  if (key === "day" || key === "education") return { start: "07:00", end: "19:00" };
  if (key === "vacation" || key === "off" || key === "pending") {
    return { start: null, end: null };
  }
  return { start: "07:00", end: "19:00" };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

/**
 * Typical week-row pitch from clustered chip rows.
 * Empty weeks make some gaps ~2x, so use the smaller one-week steps.
 */
export function calendarRowPitch(rowCenters: number[]): number {
  if (rowCenters.length < 2) return 0;
  const gaps: number[] = [];
  for (let i = 1; i < rowCenters.length; i++) {
    gaps.push(rowCenters[i]! - rowCenters[i - 1]!);
  }
  const minGap = Math.min(...gaps);
  const stepGaps = gaps.filter((gap) => gap <= minGap * 1.45);
  return median(stepGaps.length > 0 ? stepGaps : gaps);
}

/**
 * Insert synthetic centers for weeks that have no chips.
 * A blank week otherwise collapses later rows upward.
 */
export function expandCalendarRowCenters(rowCenters: number[]): number[] {
  if (rowCenters.length === 0) return [];
  const pitch = calendarRowPitch(rowCenters);
  if (pitch <= 0) return [...rowCenters];

  const expanded = [rowCenters[0]!];
  for (let i = 1; i < rowCenters.length; i++) {
    const prev = rowCenters[i - 1]!;
    const next = rowCenters[i]!;
    const steps = Math.max(1, Math.round((next - prev) / pitch));
    for (let step = 1; step < steps; step++) {
      expanded.push(prev + ((next - prev) * step) / steps);
    }
    expanded.push(next);
  }
  return expanded;
}

function calendarRowsForMonth(
  rowCenters: number[],
  nRows: number,
  leadingEmptyWeeks: number,
): { rows: number[]; pitch: number } {
  const expanded = expandCalendarRowCenters(rowCenters);
  const pitch = calendarRowPitch(expanded.length >= 2 ? expanded : rowCenters);
  const origin = (expanded[0] ?? rowCenters[0] ?? 0) - leadingEmptyWeeks * pitch;
  const rows = Array.from({ length: nRows }, (_, i) => {
    const expandedIndex = i - leadingEmptyWeeks;
    if (expandedIndex >= 0 && expandedIndex < expanded.length) {
      return expanded[expandedIndex]!;
    }
    return origin + i * pitch;
  });
  return { rows, pitch: pitch || 1 };
}

/** 1-D mean-shift style clustering for chip row/column centers. */
function cluster1d(values: number[], tol: number): number[] {
  if (values.length === 0) return [];
  const sorted = [...values].sort((a, b) => a - b);
  const groups: { vals: number[]; mean: number }[] = [];
  for (const v of sorted) {
    const g = groups[groups.length - 1];
    if (g && v - g.mean < tol) {
      g.vals.push(v);
      g.mean = g.vals.reduce((a, b) => a + b, 0) / g.vals.length;
    } else {
      groups.push({ vals: [v], mean: v });
    }
  }
  return groups.map((g) => g.mean);
}

/**
 * Find small purple/green/blue/red color chips by clustering chromatic pixels.
 * This calendar paints tiny squares — not full day-cell fills.
 * Half-color / half-white chips are marked pending.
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
  const raw: Omit<Chip, "pending">[] = [];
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
    raw.push({ x: sx / n, y: sy / n, family, n, density, bw, bh });
  }

  // Solid legend chips are compact squares. The "today" highlight is a hollow
  // blue rectangle around the cell — large bbox, low fill density.
  const nonBlue = raw.filter((c) => c.family !== "blue");
  const dayLike = raw.filter(isCompactDayChip);
  const blueDayLike = dayLike.filter((c) => c.family === "blue");
  const squareRefs = nonBlue.filter((c) => c.bw / c.bh >= 0.7 && c.bw / c.bh <= 1.4);
  const blueSquareRefs = blueDayLike.filter(
    (c) => c.bw / c.bh >= 0.7 && c.bw / c.bh <= 1.4,
  );
  const refPool =
    squareRefs.length >= 3
      ? squareRefs
      : nonBlue.length >= 3
        ? nonBlue
        : blueSquareRefs.length >= 3
          ? blueSquareRefs
          : [...nonBlue, ...blueDayLike];
  const refNs = refPool.map((c) => c.n).sort((a, b) => a - b);
  const medianN = refNs.length > 0 ? refNs[Math.floor(refNs.length / 2)]! : 40;

  // Y band: use day-like chips (incl. blue-only months). Non-blue alone can be
  // a spurious week-row tint and reject every real blue chip.
  const bandSource =
    dayLike.length >= 4 ? dayLike : nonBlue.length >= 2 ? nonBlue : raw;
  const bandYs = bandSource.map((c) => c.y).sort((a, b) => a - b);
  const yLo =
    bandYs.length > 0 ? bandYs[Math.floor(bandYs.length * 0.05)]! : yMin;
  const yHi =
    bandYs.length > 0
      ? bandYs[Math.min(bandYs.length - 1, Math.floor(bandYs.length * 0.95))]!
      : yMax;
  let gridTop = Math.max(yMin, yLo - Math.max(24, (yHi - yLo) * 0.12));
  // Toolbar icons sit above the grid in a separate y-band (large gap before row 1).
  if (dayLike.length >= 6) {
    const ys = [...new Set(dayLike.map((c) => Math.round(c.y)))].sort(
      (a, b) => a - b,
    );
    let maxGap = 0;
    let gapBelow = ys[0]!;
    for (let i = 1; i < ys.length; i++) {
      const gap = ys[i]! - ys[i - 1]!;
      if (gap > maxGap) {
        maxGap = gap;
        gapBelow = ys[i]!;
      }
    }
    if (maxGap >= 40) {
      gridTop = Math.max(gridTop, gapBelow - 24);
    }
  }

  const filtered = raw.filter((c) => {
    if (isWeekRowTint(c)) return false;
    if (c.family !== "blue") return true;
    // Drop selection rings (hollow / huge) and toolbar blues (above the grid)
    if (c.density < 0.45) return false;
    const aspect = c.bw / Math.max(1, c.bh);
    if (aspect < 0.55 || aspect > 1.85) return false;
    if (c.n < medianN * 0.3 || c.n > medianN * 2.5) return false;
    if (c.y < gridTop || c.y < yLo - 20 || c.y > yHi + 20) return false;
    return true;
  });

  // Solid chips are roughly square. Pending chips are half-color | half-white
  // (tall narrow bars). On white weekday cells the white half is invisible, so
  // red "solid" leave chips are often still half-filled pending requests.
  const squares = filtered.filter(
    (c) =>
      c.family !== "blue" &&
      c.bw / c.bh >= 0.7 &&
      c.bw / c.bh <= 1.4,
  );
  const blueSquares = filtered.filter(
    (c) =>
      c.family === "blue" &&
      c.bw / c.bh >= 0.7 &&
      c.bw / c.bh <= 1.4 &&
      c.density >= 0.45,
  );
  const squareWidths = [
    ...squares.map((c) => c.bw),
    ...blueSquares.map((c) => c.bw),
  ].sort((a, b) => a - b);
  const heightRefs = filtered
    .filter((c) => c.family !== "blue")
    .map((c) => c.bh)
    .sort((a, b) => a - b);
  const solidW =
    squareWidths.length > 0
      ? squareWidths[Math.floor(squareWidths.length / 2)]!
      : heightRefs.length > 0
        ? heightRefs[Math.floor(heightRefs.length / 2)]!
        : 14;

  return filtered.map((c) => {
    if (c.family === "blue") return { ...c, pending: false };
    const aspect = c.bw / Math.max(1, c.bh);
    // Tall half-bar (color | white), including half-red leave requests
    const halfByAspect = aspect <= 0.55 && c.bh >= solidW * 0.55;
    const halfByWidth = c.bw <= solidW * 0.55 && c.bh >= solidW * 0.55;
    return { ...c, pending: halfByAspect || halfByWidth };
  });
}

type DayHit = { family: Chip["family"]; pending: boolean };

/** Compact filled squares in day cells — not toolbar icons or selection rings. */
function isCompactDayChip(c: Omit<Chip, "pending">): boolean {
  if (c.density < 0.45) return false;
  const aspect = c.bw / Math.max(1, c.bh);
  return aspect >= 0.55 && aspect <= 1.85;
}

/** Faint week-row purple tint — not a shift chip. */
function isWeekRowTint(c: Omit<Chip, "pending">): boolean {
  if (c.family !== "purple") return false;
  const aspect = c.bw / Math.max(1, c.bh);
  return aspect < 0.45 && c.n < 24;
}

function assignChipToDay(
  dayFamily: Map<number, DayHit>,
  day: number,
  chip: Chip,
) {
  const prev = dayFamily.get(day);
  if (!prev) {
    dayFamily.set(day, { family: chip.family, pending: chip.pending });
    return;
  }
  // Pending (half chip) wins over solid of same/lower priority — it's the
  // explicit request marker. Otherwise: red > purple/green > blue.
  const rank: Record<Chip["family"], number> = {
    red: 3,
    purple: 2,
    green: 2,
    blue: 0,
  };
  if (chip.pending && !prev.pending) {
    dayFamily.set(day, { family: chip.family, pending: true });
    return;
  }
  if (!chip.pending && prev.pending) return;
  if (rank[chip.family] > rank[prev.family]) {
    dayFamily.set(day, { family: chip.family, pending: chip.pending });
  }
}

function daysFromFamilyMap(
  dayFamily: Map<number, DayHit>,
  year: number,
  monthIndex: number,
): ParsedOcrDay[] {
  const daysInMonth = getDaysInMonth(new Date(year, monthIndex, 1));
  const days: ParsedOcrDay[] = [];

  for (let day = 1; day <= daysInMonth; day++) {
    const hit = dayFamily.get(day);
    const date = format(new Date(year, monthIndex, day), "yyyy-MM-dd");

    if (!hit) {
      days.push({
        day,
        date,
        rawText: "empty",
        shiftKey: "off",
        startTime: null,
        endTime: null,
        confidence: 0.2,
        assignment: null,
      });
      continue;
    }

    if (hit.pending) {
      days.push({
        day,
        date,
        rawText: `color:${hit.family} (pending half-chip)`,
        shiftKey: "pending",
        startTime: null,
        endTime: null,
        confidence: 0.9,
        assignment: null,
      });
      continue;
    }

    // Solid red only — half-red already handled as pending above
    if (hit.family === "red") {
      days.push({
        day,
        date,
        rawText: "color:red (left out)",
        shiftKey: "off",
        startTime: null,
        endTime: null,
        confidence: 0.55,
        assignment: null,
      });
      continue;
    }

    const shiftKey = shiftKeyFromColor(hit.family);
    if (!shiftKey) {
      days.push({
        day,
        date,
        rawText: `color:${hit.family}`,
        shiftKey: "off",
        startTime: null,
        endTime: null,
        confidence: 0.4,
        assignment: null,
      });
      continue;
    }

    const hours = defaultHours(shiftKey);
    days.push({
      day,
      date,
      rawText: `color:${hit.family}`,
      shiftKey,
      startTime: hours.start,
      endTime: hours.end,
      confidence: 0.92,
      assignment: null,
    });
  }

  return days;
}

function scoreDayMap(
  dayFamily: Map<number, DayHit>,
  chips: Chip[],
  daysInMonth: number,
  nearestDay: (chip: Chip) => number | null,
): number {
  let inMonth = 0;
  let adjacent = 0;
  for (const c of chips) {
    const day = nearestDay(c);
    if (day == null) continue;
    if (day >= 1 && day <= daysInMonth) inMonth += 1;
    else adjacent += 1;
  }
  const unique = dayFamily.size;
  // Prefer almost every chip landing on a unique in-month day
  return inMonth * 5 + unique * 3 - adjacent * 8 - Math.abs(inMonth - unique) * 10;
}

/**
 * Map chips via clustered row/column centers — more reliable than a uniform
 * grid when header padding / selection chrome skews bounding boxes.
 */
function buildDaysFromClusters(
  chips: Chip[],
  year: number,
  monthIndex: number,
  weekStartsOn: 0 | 1,
): { days: ParsedOcrDay[]; score: number; weekStartsOn: 0 | 1 } | null {
  const solid = chips.filter((c) => c.family !== "blue");
  // Include compact blue day chips in geometry so columns that only have a
  // blue shift (e.g. Sep 17) still anchor correctly.
  const geometry = chips.length >= 4 ? chips : solid;
  if (geometry.length < 4) return null;

  const canvasW = Math.max(...geometry.map((c) => c.x), 1);
  const canvasH = Math.max(...geometry.map((c) => c.y), 1);
  const colCenters = cluster1d(
    geometry.map((c) => c.x),
    canvasW * 0.06,
  );
  const rowCenters = cluster1d(
    geometry.map((c) => c.y),
    canvasH * 0.045,
  );
  if (colCenters.length < 3 || rowCenters.length < 2) return null;

  const gapX =
    colCenters.length > 1
      ? (colCenters[colCenters.length - 1]! - colCenters[0]!) /
        (colCenters.length - 1)
      : canvasW / 7;

  // Align a full 7-column grid to the detected column centers
  let bestCols: number[] = [];
  let bestColScore = Number.POSITIVE_INFINITY;
  for (const origin of [
    colCenters[0]! - gapX,
    colCenters[0]!,
    colCenters[0]! - 2 * gapX,
  ]) {
    for (const g of [
      gapX,
      (colCenters[colCenters.length - 1]! - colCenters[0]!) / 6,
    ]) {
      const cols = Array.from({ length: 7 }, (_, i) => origin + i * g);
      let sc = 0;
      for (const cx of colCenters) {
        sc += Math.min(...cols.map((c) => Math.abs(c - cx)));
      }
      if (sc < bestColScore) {
        bestColScore = sc;
        bestCols = cols;
      }
    }
  }

  const daysInMonth = getDaysInMonth(new Date(year, monthIndex, 1));
  const firstDow = getDay(startOfMonth(new Date(year, monthIndex, 1)));
  const lead = (firstDow - weekStartsOn + 7) % 7;
  const nRows = Math.ceil((lead + daysInMonth) / 7);

  // Empty weeks and the next month's visible rows both shift chip clusters.
  // Rebuild a full week lattice, then try a couple of leading blank weeks.
  let bestDays: ParsedOcrDay[] | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (let leadingEmptyWeeks = 0; leadingEmptyWeeks <= 2; leadingEmptyWeeks++) {
    const { rows: fullRows, pitch } = calendarRowsForMonth(
      rowCenters,
      nRows,
      leadingEmptyWeeks,
    );
    const gapY = pitch;

    const nearestDay = (chip: Chip): number | null => {
      let bestC = 0;
      let bestCd = Number.POSITIVE_INFINITY;
      let bestR = 0;
      let bestRd = Number.POSITIVE_INFINITY;
      for (let i = 0; i < bestCols.length; i++) {
        const d = Math.abs(chip.x - bestCols[i]!);
        if (d < bestCd) {
          bestCd = d;
          bestC = i;
        }
      }
      for (let i = 0; i < fullRows.length; i++) {
        const d = Math.abs(chip.y - fullRows[i]!);
        if (d < bestRd) {
          bestRd = d;
          bestR = i;
        }
      }
      if (bestCd > gapX * 0.55 || bestRd > gapY * 0.55) return null;
      return bestR * 7 + bestC - lead + 1;
    };

    const dayFamily = new Map<number, DayHit>();
    for (const chip of chips) {
      const day = nearestDay(chip);
      if (day == null || day < 1 || day > daysInMonth) continue;
      assignChipToDay(dayFamily, day, chip);
    }

    const days = daysFromFamilyMap(dayFamily, year, monthIndex);
    const score = scoreDayMap(dayFamily, chips, daysInMonth, nearestDay);
    if (score > bestScore) {
      bestScore = score;
      bestDays = days;
    }
  }

  return { days: bestDays ?? [], score: bestScore, weekStartsOn };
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

  const dayFamily = new Map<number, DayHit>();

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
    if (day < 1 || day > daysInMonth) continue;
    assignChipToDay(dayFamily, day, chip);
  }

  const nearestDay = (c: Chip): number | null => {
    if (c.x < bounds.x0 || c.x > bounds.x1 || c.y < top || c.y > bounds.y1) {
      return null;
    }
    const col = Math.min(cols - 1, Math.max(0, Math.floor((c.x - bounds.x0) / cellW)));
    const row = Math.min(rows - 1, Math.max(0, Math.floor((c.y - top) / cellH)));
    return row * cols + col - lead + 1;
  };

  const days = daysFromFamilyMap(dayFamily, year, monthIndex);
  const score = scoreDayMap(dayFamily, chips, daysInMonth, nearestDay);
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
  // Prefer / force the user's saved week-start preference.
  const weekStartsToTry: OcrWeekStartsOn[] =
    options?.forceWeekStartsOn != null
      ? [options.forceWeekStartsOn]
      : options?.preferredWeekStartsOn != null
        ? [options.preferredWeekStartsOn, options.preferredWeekStartsOn === 1 ? 0 : 1]
        : [0, 1];

  type Scored = { days: ParsedOcrDay[]; score: number; weekStartsOn: OcrWeekStartsOn };
  const bestByWeek: { sun: Scored | null; mon: Scored | null } = {
    sun: null,
    mon: null,
  };

  const consider = (scored: Scored) => {
    const preferredBoost =
      options?.preferredWeekStartsOn === scored.weekStartsOn ? 4 : 0;
    const withBoost = { ...scored, score: scored.score + preferredBoost };
    if (scored.weekStartsOn === 0) {
      if (!bestByWeek.sun || withBoost.score > bestByWeek.sun.score) {
        bestByWeek.sun = withBoost;
      }
    } else if (!bestByWeek.mon || withBoost.score > bestByWeek.mon.score) {
      bestByWeek.mon = withBoost;
    }
  };

  // Prefer cluster mapping when chip geometry is clear — uniform grids often
  // shift an entire row (e.g. Sep 21–22 chips landing on the 14–15 cells).
  let clusterOk = false;
  for (const weekStartsOn of weekStartsToTry) {
    const clustered = buildDaysFromClusters(chips, year, monthIndex, weekStartsOn);
    if (clustered) {
      clusterOk = true;
      consider({ ...clustered, score: clustered.score + 40 });
    }
  }

  // Uniform grid only as fallback when clustering can't find clear rows/cols
  if (!clusterOk) {
    for (const bounds of candidates) {
      for (const weekStartsOn of weekStartsToTry) {
        for (const insetTop of [0, 0.04, 0.08, 0.12, 0.16, 0.2]) {
          consider(
            buildDaysFromChips(
              chips,
              bounds,
              year,
              monthIndex,
              weekStartsOn,
              insetTop,
            ),
          );
        }
      }
    }
  }

  const bestSun = bestByWeek.sun;
  const bestMon = bestByWeek.mon;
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
