/**
 * BETA: ocr-misread-report
 * Load stored OCR misread reports for the developer inbox.
 * Remove with `src/beta/` (see src/beta/README.md).
 */

import { sql } from "drizzle-orm";
import { db } from "@/lib/db";

export type OcrReportPayload = {
  monthLabel?: string;
  reporterName?: string;
  reporterEmail?: string;
  keptCount?: number;
  skippedCount?: number;
  fileName?: string;
};

export type OcrReportRow = {
  id: string;
  created_at: string | Date;
  payload: OcrReportPayload | string;
  has_image: boolean;
};

export function parseOcrReportPayload(
  payload: OcrReportRow["payload"],
): OcrReportPayload {
  if (typeof payload === "string") {
    try {
      return JSON.parse(payload) as OcrReportPayload;
    } catch {
      return {};
    }
  }
  return payload ?? {};
}

export function formatOcrReportTime(value: string | Date) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
}

export async function loadOcrMisreadReports(): Promise<OcrReportRow[]> {
  const result = await db.execute(sql`
    select
      id,
      created_at,
      payload,
      (image_bytes is not null) as has_image
    from beta_feedback
    where kind = ${"ocr_misread"}
    order by created_at desc
    limit 40
  `);

  return (
    Array.isArray(result)
      ? result
      : ((result as { rows?: unknown[] }).rows ?? [])
  ) as OcrReportRow[];
}
