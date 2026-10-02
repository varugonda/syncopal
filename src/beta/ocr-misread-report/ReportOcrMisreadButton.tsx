"use client";

/**
 * BETA: ocr-misread-report
 * Control between scan and review for beta testers to flag bad OCR.
 * Remove with `src/beta/` (see src/beta/README.md).
 */

import { useState } from "react";
import { Flag } from "lucide-react";
import { BETA_FEATURES } from "@/beta/config";
import { reportOcrMisreadAction } from "@/beta/ocr-misread-report/report-ocr-misread-action";

export function ReportOcrMisreadButton({
  year,
  month,
  keptCount,
  skippedCount,
  screenshot,
}: {
  year: number;
  month: number;
  keptCount: number;
  skippedCount: number;
  screenshot: File | null;
}) {
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">(
    "idle",
  );
  const [error, setError] = useState<string | null>(null);

  if (!BETA_FEATURES.ocrMisreadReport) return null;

  async function send() {
    if (status === "sending" || status === "sent") return;
    if (!screenshot) {
      setStatus("error");
      setError("Re-upload the screenshot, then report again.");
      return;
    }
    setStatus("sending");
    setError(null);
    const formData = new FormData();
    formData.set("year", String(year));
    formData.set("month", String(month));
    formData.set("keptCount", String(keptCount));
    formData.set("skippedCount", String(skippedCount));
    formData.set("screenshot", screenshot, screenshot.name || "schedule.jpg");
    const result = await reportOcrMisreadAction(formData);
    if (!result.ok) {
      setStatus("error");
      setError(result.error);
      return;
    }
    setStatus("sent");
  }

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: "0.55rem",
        flexWrap: "wrap",
      }}
    >
      <button
        type="button"
        disabled={status === "sending" || status === "sent" || !screenshot}
        onClick={() => void send()}
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          gap: "0.45rem",
          padding: "0.55rem 0.95rem",
          fontSize: "0.85rem",
          fontWeight: 700,
          borderRadius: 999,
          border: "none",
          cursor:
            status === "sending" || status === "sent" || !screenshot
              ? "default"
              : "pointer",
          background:
            status === "sent"
              ? "rgba(46, 196, 182, 0.28)"
              : "linear-gradient(165deg, #ffd166 0%, #f0a202 55%, #e8890b 100%)",
          color: status === "sent" ? "var(--teal)" : "#1a1205",
          opacity:
            status === "sending" || (!screenshot && status !== "sent") ? 0.65 : 1,
          boxShadow:
            status === "sent" ? "none" : "0 8px 22px rgba(240, 162, 2, 0.4)",
        }}
      >
        <Flag size={15} strokeWidth={2.25} />
        {status === "sending"
          ? "Sending…"
          : status === "sent"
            ? "Report sent"
            : "Report Incorrect Reading"}
      </button>
      <span
        style={{
          fontSize: "0.65rem",
          fontWeight: 700,
          letterSpacing: "0.1em",
          textTransform: "uppercase",
          color: "var(--accent)",
          opacity: 0.9,
        }}
      >
        Beta
      </span>
      {error && (
        <span style={{ width: "100%", textAlign: "center", fontSize: "0.85rem", color: "var(--danger)" }}>
          {error}
        </span>
      )}
    </div>
  );
}
