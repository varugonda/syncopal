"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import { submitFeedbackAction } from "@/lib/feedback-actions";

const KINDS = [
  { id: "feature", label: "Feature request" },
  { id: "bug", label: "Bug" },
] as const;

export function FeedbackPrompt() {
  const pathname = usePathname();
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<(typeof KINDS)[number]["id"]>("feature");
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const dismissRef = useRef<() => void>(() => {});

  function close() {
    setOpen(false);
    if (status === "sent") {
      setStatus("idle");
      setMessage("");
      setKind("feature");
      setError(null);
    }
  }

  dismissRef.current = close;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismissRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function send() {
    if (status === "sending") return;
    setStatus("sending");
    setError(null);
    const result = await submitFeedbackAction({ kind, message, path: pathname });
    if (!result.ok) {
      setStatus("error");
      setError(result.error);
      return;
    }
    setStatus("sent");
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Request a feature or report a bug"
        style={{
          margin: 0,
          padding: 0,
          border: "none",
          background: "transparent",
          color: "var(--accent-soft)",
          fontSize: "0.85rem",
          cursor: "pointer",
          flexShrink: 0,
          whiteSpace: "nowrap",
        }}
      >
        Feedback
      </button>

      {open &&
        mounted &&
        createPortal(
          <>
            <div className="sheet-backdrop" onClick={close} />
            <div
              className="sheet"
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "1rem",
                }}
              >
                <h2
                  id={titleId}
                  className="brand-mark"
                  style={{ margin: 0, fontSize: "1.35rem" }}
                >
                  Send feedback
                </h2>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: "0.5rem" }}
                  onClick={close}
                  aria-label="Close"
                >
                  <X size={18} />
                </button>
              </div>

              {status === "sent" ? (
                <div style={{ display: "grid", gap: "0.85rem" }}>
                  <p style={{ margin: 0 }}>
                    Sent. Thanks — this goes straight to the developer.
                  </p>
                  <button type="button" className="btn btn-primary" onClick={close}>
                    Done
                  </button>
                </div>
              ) : (
                <div style={{ display: "grid", gap: "0.85rem" }}>
                  <div
                    role="radiogroup"
                    aria-label="Feedback type"
                    style={{ display: "flex", gap: "0.5rem" }}
                  >
                    {KINDS.map((option) => {
                      const selected = kind === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => setKind(option.id)}
                          style={{
                            flex: 1,
                            padding: "0.7rem 0.55rem",
                            borderRadius: 12,
                            border: selected
                              ? "1px solid var(--teal)"
                              : "1px solid var(--line)",
                            background: selected
                              ? "rgba(46, 196, 182, 0.16)"
                              : "transparent",
                            color: "inherit",
                            fontWeight: 700,
                            fontSize: "0.85rem",
                            cursor: "pointer",
                          }}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="field">
                    <label htmlFor="feedback-message">What should change?</label>
                    <textarea
                      id="feedback-message"
                      rows={5}
                      value={message}
                      maxLength={2000}
                      placeholder="A feature you want, or what went wrong."
                      onChange={(event) => setMessage(event.target.value)}
                    />
                  </div>

                  {error && (
                    <p style={{ margin: 0, color: "#ffb4a2", fontSize: "0.9rem" }}>
                      {error}
                    </p>
                  )}

                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={status === "sending"}
                    onClick={() => void send()}
                  >
                    {status === "sending" ? "Sending…" : "Send"}
                  </button>
                </div>
              )}
            </div>
          </>,
          document.body,
        )}
    </>
  );
}
