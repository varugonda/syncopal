import type { ParsedOcrDay } from "@/lib/types";
import { matchShiftKey, parseTimeRange } from "@/lib/shift-dictionary";
import {
  loadImageToCanvas,
  sampleCellColor,
  shiftKeyFromColor,
} from "@/lib/ocr/color-map";
import { format } from "date-fns";

export type OcrWord = {
  text: string;
  bbox: { x0: number; y0: number; x1: number; y1: number };
  confidence: number;
};

function clusterByRows(words: OcrWord[], yTolerance = 18): OcrWord[][] {
  const sorted = [...words].sort((a, b) => a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0);
  const rows: OcrWord[][] = [];
  for (const word of sorted) {
    const cy = (word.bbox.y0 + word.bbox.y1) / 2;
    const row = rows.find((r) => {
      const ry = (r[0].bbox.y0 + r[0].bbox.y1) / 2;
      return Math.abs(ry - cy) <= yTolerance;
    });
    if (row) row.push(word);
    else rows.push([word]);
  }
  for (const row of rows) row.sort((a, b) => a.bbox.x0 - b.bbox.x0);
  return rows;
}

function findDayNumberWords(words: OcrWord[]): OcrWord[] {
  return words.filter((w) => {
    const t = w.text.trim();
    const n = Number(t);
    return /^\d{1,2}$/.test(t) && n >= 1 && n <= 31;
  });
}

function resolveShiftKey(rawText: string, colorKey: string | null): string {
  const textKey = matchShiftKey(rawText);
  // Color legend wins for purple/green/blue schedules when detected
  if (colorKey) {
    if (colorKey === "day" && textKey === "education") return "education";
    return colorKey;
  }
  return textKey ?? (rawText ? "custom" : "off");
}

/**
 * Infer a monthly calendar grid from OCR word boxes + screenshot cell colors.
 * Color legend: purple=nights, green=vacation, blue=day/education.
 */
export function parseCalendarGrid(
  words: OcrWord[],
  year: number,
  monthIndex: number,
  canvas?: HTMLCanvasElement | null,
): ParsedOcrDay[] {
  const dayWords = findDayNumberWords(words);
  if (dayWords.length < 7) {
    return fallbackLineParse(words, year, monthIndex, canvas);
  }

  const rows = clusterByRows(dayWords, 28);
  const results: ParsedOcrDay[] = [];
  const usedDays = new Set<number>();

  for (const row of rows) {
    for (let i = 0; i < row.length; i++) {
      const dayWord = row[i];
      const day = Number(dayWord.text.trim());
      if (usedDays.has(day) || day < 1 || day > 31) continue;
      usedDays.add(day);

      const next = row[i + 1];
      const x0 = dayWord.bbox.x0 - 4;
      const x1 = next ? next.bbox.x0 - 4 : dayWord.bbox.x1 + 120;
      const y0 = dayWord.bbox.y0 - 4;
      const y1 = dayWord.bbox.y1 + 70;
      const cellBox = { x0, y0, x1, y1 };

      const cellWords = words.filter((w) => {
        const cx = (w.bbox.x0 + w.bbox.x1) / 2;
        const cy = (w.bbox.y0 + w.bbox.y1) / 2;
        return cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1 && w !== dayWord;
      });

      const rawText = cellWords.map((w) => w.text).join(" ").trim();
      const family = canvas ? sampleCellColor(canvas, cellBox) : "none";
      const colorKey = shiftKeyFromColor(family, rawText);
      const shiftKey = resolveShiftKey(rawText, colorKey);
      const { start, end } = parseTimeRange(rawText);
      const date = format(new Date(year, monthIndex, day), "yyyy-MM-dd");
      const confidence =
        colorKey
          ? 0.85
          : cellWords.length === 0
            ? 0.4
            : cellWords.reduce((s, w) => s + w.confidence, 0) / cellWords.length / 100;

      const colorNote =
        family !== "none" ? `color:${family}` : null;
      results.push({
        day,
        date,
        rawText: [rawText || "(empty)", colorNote].filter(Boolean).join(" · "),
        shiftKey,
        startTime: start,
        endTime: end,
        confidence,
      });
    }
  }

  return results.sort((a, b) => a.day - b.day);
}

function fallbackLineParse(
  words: OcrWord[],
  year: number,
  monthIndex: number,
  canvas?: HTMLCanvasElement | null,
): ParsedOcrDay[] {
  const rows = clusterByRows(words, 14);
  const results: ParsedOcrDay[] = [];

  for (const row of rows) {
    const text = row.map((w) => w.text).join(" ");
    const dayMatch = text.match(/\b([1-9]|[12]\d|3[01])\b/);
    if (!dayMatch) continue;
    const day = Number(dayMatch[1]);
    const rawText = text.replace(dayMatch[0], "").trim();
    const xs = row.map((w) => w.bbox.x0);
    const ys = row.map((w) => w.bbox.y0);
    const x1s = row.map((w) => w.bbox.x1);
    const y1s = row.map((w) => w.bbox.y1);
    const cellBox = {
      x0: Math.min(...xs),
      y0: Math.min(...ys),
      x1: Math.max(...x1s),
      y1: Math.max(...y1s) + 40,
    };
    const family = canvas ? sampleCellColor(canvas, cellBox) : "none";
    const colorKey = shiftKeyFromColor(family, rawText);
    const { start, end } = parseTimeRange(rawText);
    results.push({
      day,
      date: format(new Date(year, monthIndex, day), "yyyy-MM-dd"),
      rawText: [rawText || "(empty)", family !== "none" ? `color:${family}` : null]
        .filter(Boolean)
        .join(" · "),
      shiftKey: resolveShiftKey(rawText, colorKey),
      startTime: start,
      endTime: end,
      confidence: colorKey ? 0.8 : 0.35,
    });
  }

  return results;
}

export async function runScheduleOcr(
  imageSource: File | Blob | string,
  year: number,
  monthIndex: number,
  onProgress?: (p: number) => void,
): Promise<ParsedOcrDay[]> {
  const { createWorker } = await import("tesseract.js");
  const canvas = await loadImageToCanvas(imageSource);

  const worker = await createWorker("eng", 1, {
    logger: (m) => {
      if (m.status === "recognizing text" && typeof m.progress === "number") {
        onProgress?.(m.progress);
      }
    },
  });

  try {
    const result = await worker.recognize(imageSource, {}, { blocks: true });
    const blocks = result.data.blocks ?? [];
    const words = blocks.flatMap((b) =>
      b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)),
    );

    const mapped: OcrWord[] = words
      .filter((w) => w.text?.trim())
      .map((w) => ({
        text: w.text,
        bbox: {
          x0: w.bbox.x0,
          y0: w.bbox.y0,
          x1: w.bbox.x1,
          y1: w.bbox.y1,
        },
        confidence: w.confidence ?? 0,
      }));

    return parseCalendarGrid(mapped, year, monthIndex, canvas);
  } finally {
    await worker.terminate();
  }
}
