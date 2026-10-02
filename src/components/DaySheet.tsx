"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { TimeInput } from "@/components/TimeInput";
import { SHIFT_ASSIGNMENTS } from "@/lib/shift-assignment";
import type { Shift, ShiftType } from "@/lib/types";

type Props = {
  open: boolean;
  date: string;
  shift: Shift | null;
  shiftTypes: ShiftType[];
  defaultShiftTypeId?: string | null;
  onClose: () => void;
  onSave: (payload: {
    shift_type_id: string;
    start_time: string | null;
    end_time: string | null;
    note: string | null;
    assignment: string | null;
  }) => Promise<void>;
  onDelete?: () => Promise<void>;
};

export function DaySheet({
  open,
  date,
  shift,
  shiftTypes,
  defaultShiftTypeId,
  onClose,
  onSave,
  onDelete,
}: Props) {
  const [typeId, setTypeId] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [note, setNote] = useState("");
  const [assignment, setAssignment] = useState("");
  const [saving, setSaving] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const t =
      shiftTypes.find((s) => s.id === shift?.shift_type_id) ??
      (defaultShiftTypeId
        ? shiftTypes.find((s) => s.id === defaultShiftTypeId)
        : undefined) ??
      shiftTypes.find((s) => s.key === "day") ??
      shiftTypes[0];
    setTypeId(t?.id ?? "");
    setStart(shift?.start_time?.slice(0, 5) ?? t?.default_start?.slice(0, 5) ?? "");
    setEnd(shift?.end_time?.slice(0, 5) ?? t?.default_end?.slice(0, 5) ?? "");
    setNote(shift?.note ?? "");
    setAssignment(shift?.assignment ?? "");
  }, [open, shift, shiftTypes, defaultShiftTypeId]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open || !mounted) return null;

  const selectedType = shiftTypes.find((t) => t.id === typeId);

  return createPortal(
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: "1rem",
          }}
        >
          <div>
            <p style={{ margin: 0, color: "var(--ink-muted)", fontSize: "0.8rem" }}>
              Edit shift
            </p>
            <h3 className="brand-mark" style={{ margin: "0.15rem 0 0", fontSize: "1.35rem" }}>
              {date}
            </h3>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: "0.5rem" }}
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div style={{ display: "grid", gap: "0.85rem" }}>
          <div className="field">
            <label htmlFor="shift-type">Shift type</label>
            <select
              id="shift-type"
              value={typeId}
              onChange={(e) => {
                const id = e.target.value;
                setTypeId(id);
                const t = shiftTypes.find((x) => x.id === id);
                if (t?.default_start) setStart(t.default_start.slice(0, 5));
                if (t?.default_end) setEnd(t.default_end.slice(0, 5));
                if (t?.is_off) {
                  setStart("");
                  setEnd("");
                  setAssignment("");
                }
              }}
            >
              {shiftTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          {!selectedType?.is_off && (
            <div className="field">
              <label htmlFor="assignment">Type</label>
              <select
                id="assignment"
                value={assignment}
                onChange={(e) => setAssignment(e.target.value)}
              >
                <option value="">None</option>
                {SHIFT_ASSIGNMENTS.map((a) => (
                  <option key={a.key} value={a.key}>
                    {a.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {!selectedType?.is_off && (
            <div className="time-pair">
              <div className="field">
                <label htmlFor="start">Start</label>
                <TimeInput
                  id="start"
                  aria-label="Start"
                  value={start}
                  onChange={setStart}
                />
              </div>
              <div className="field">
                <label htmlFor="end">End</label>
                <TimeInput
                  id="end"
                  aria-label="End"
                  value={end}
                  onChange={setEnd}
                />
              </div>
            </div>
          )}

          <div className="field">
            <label htmlFor="note">Note</label>
            <textarea
              id="note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Unit, assignment…"
            />
          </div>

          <button
            type="button"
            className="btn btn-primary"
            disabled={saving || !typeId}
            onClick={async () => {
              setSaving(true);
              try {
                await onSave({
                  shift_type_id: typeId,
                  start_time: selectedType?.is_off ? null : start || null,
                  end_time: selectedType?.is_off ? null : end || null,
                  note: note || null,
                  assignment: selectedType?.is_off ? null : assignment || null,
                });
                onClose();
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving ? "Saving…" : "Save shift"}
          </button>

          {shift && onDelete && (
            <button
              type="button"
              className="btn btn-danger"
              disabled={saving}
              onClick={async () => {
                setSaving(true);
                try {
                  await onDelete();
                  onClose();
                } finally {
                  setSaving(false);
                }
              }}
            >
              Clear day
            </button>
          )}
        </div>
      </div>
    </>,
    document.body,
  );
}
