"use client";

/**
 * BETA: ocr-misread-report
 * Confirm-and-delete control for a stored OCR misread report.
 * Remove with `src/beta/` (see src/beta/README.md).
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { deleteOcrReportAction } from "@/beta/ocr-misread-report/delete-ocr-report-action";

export function DeleteOcrReportButton({ id }: { id: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (pending) return;
    setPending(true);
    setError(null);
    const result = await deleteOcrReportAction(id);
    if (!result.ok) {
      setPending(false);
      setError(result.error);
      return;
    }
    setConfirming(false);
    router.refresh();
  }

  if (confirming) {
    return (
      <span style={{ display: "inline-flex", alignItems: "center", gap: "0.65rem" }}>
        <button
          type="button"
          disabled={pending}
          onClick={() => void remove()}
          style={textButtonStyle("var(--danger)")}
        >
          {pending ? "Deleting…" : "Delete"}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => setConfirming(false)}
          style={textButtonStyle("var(--ink-muted)")}
        >
          Cancel
        </button>
        {error && <span style={{ color: "var(--danger)", fontSize: "0.8rem" }}>{error}</span>}
      </span>
    );
  }

  return (
    <button type="button" onClick={() => setConfirming(true)} style={textButtonStyle("var(--danger)")}>
      Delete
    </button>
  );
}

function textButtonStyle(color: string) {
  return {
    margin: 0,
    padding: 0,
    border: "none",
    background: "transparent",
    color,
    fontSize: "0.85rem",
    fontWeight: 600,
    cursor: "pointer",
  } as const;
}
