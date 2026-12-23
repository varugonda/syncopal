/**
 * BETA: ocr-misread-report
 * Screenshot cards for OCR misread reports in the developer inbox.
 * Remove with `src/beta/` (see src/beta/README.md).
 */

import { DeleteOcrReportButton } from "@/beta/ocr-misread-report/DeleteOcrReportButton";
import {
  formatOcrReportTime,
  parseOcrReportPayload,
  type OcrReportRow,
} from "@/beta/ocr-misread-report/ocr-reports";

export function OcrReportCards({
  rows,
  focusId,
}: {
  rows: OcrReportRow[];
  focusId?: string;
}) {
  return (
    <div style={{ display: "grid", gap: "0.75rem" }}>
      {rows.map((row) => {
        const payload = parseOcrReportPayload(row.payload);
        const active = row.id === focusId;
        return (
          <article
            key={row.id}
            id={row.id}
            className="panel"
            style={{
              padding: "1rem",
              display: "grid",
              gap: "0.75rem",
              outline: active ? "1px solid var(--teal)" : undefined,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: "0.75rem",
                alignItems: "baseline",
              }}
            >
              <strong>OCR misread report</strong>
              <span style={{ color: "var(--ink-muted)", fontSize: "0.8rem" }}>
                {formatOcrReportTime(row.created_at)}
              </span>
            </div>
            <div>
              <strong style={{ fontSize: "1.05rem" }}>
                {payload.reporterName || "Unknown user"}
              </strong>
              <p style={{ margin: "0.2rem 0 0", color: "var(--ink-muted)", fontSize: "0.85rem" }}>
                {payload.reporterEmail} · {payload.monthLabel}
              </p>
              <p style={{ margin: "0.35rem 0 0", color: "var(--ink-muted)", fontSize: "0.85rem" }}>
                Detected {payload.keptCount ?? 0} · empty/off {payload.skippedCount ?? 0}
                {payload.fileName ? ` · ${payload.fileName}` : ""}
              </p>
            </div>
            {row.has_image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`/beta/ocr-reports/image/${row.id}`}
                alt={`Screenshot from ${payload.reporterName ?? "user"}`}
                style={{
                  width: "100%",
                  borderRadius: 12,
                  border: "1px solid var(--line)",
                }}
              />
            ) : (
              <p style={{ margin: 0, color: "var(--ink-muted)" }}>
                No screenshot attached.
              </p>
            )}
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <DeleteOcrReportButton id={row.id} />
            </div>
          </article>
        );
      })}
    </div>
  );
}
