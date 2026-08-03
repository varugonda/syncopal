"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { runScheduleOcr } from "@/lib/ocr/parse-calendar";
import { SCHEDULE_COLOR_LEGEND } from "@/lib/ocr/color-map";
import { bulkUpsertShiftsAction } from "@/lib/actions";
import type { ParsedOcrDay, ShiftType } from "@/lib/types";

export function OcrUploadClient({
  shiftTypes,
  userId,
}: {
  shiftTypes: ShiftType[];
  userId: string;
}) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [year, setYear] = useState(new Date().getFullYear());
  const [month, setMonth] = useState(new Date().getMonth());
  const [progress, setProgress] = useState(0);
  const [running, setRunning] = useState(false);
  const [days, setDays] = useState<ParsedOcrDay[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const typeByKey = useMemo(() => {
    const map = new Map<string, ShiftType>();
    for (const t of shiftTypes) map.set(t.key, t);
    return map;
  }, [shiftTypes]);

  async function runOcr() {
    if (!file) return;
    setRunning(true);
    setError(null);
    setProgress(0);
    try {
      const parsed = await runScheduleOcr(file, year, month, setProgress);
      if (parsed.length === 0) {
        setError(
          "Couldn't find a calendar grid. Try a clearer monthly screenshot, or enter days manually.",
        );
      }
      setDays(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "OCR failed");
    } finally {
      setRunning(false);
    }
  }

  async function saveAll() {
    setSaving(true);
    setError(null);
    try {
      const rows = days
        .filter((d) => d.shiftKey)
        .map((d) => {
          const type = typeByKey.get(d.shiftKey!) ?? typeByKey.get("custom");
          if (!type) return null;
          return {
            date: d.date,
            shift_type_id: type.id,
            start_time: type.is_off ? null : d.startTime ?? type.default_start,
            end_time: type.is_off ? null : d.endTime ?? type.default_end,
            note: d.rawText !== "(empty)" ? `OCR: ${d.rawText}` : null,
          };
        })
        .filter(
          (row): row is NonNullable<typeof row> => row !== null,
        );

      if (rows.length === 0) throw new Error("Nothing to save");
      await bulkUpsertShiftsAction(rows);
      router.push("/schedule");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: "1rem" }}>
      <Link href="/schedule" style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--ink-muted)" }}>
        <ArrowLeft size={16} /> Back to schedule
      </Link>

      <header>
        <h1 className="brand-mark" style={{ margin: 0, fontSize: "2rem" }}>
          Screenshot upload
        </h1>
        <p style={{ margin: "0.4rem 0 0", color: "var(--ink-muted)" }}>
          Reads cell colors + text (no AI). Review before saving.
        </p>
      </header>

      <div
        className="panel"
        style={{
          padding: "0.85rem 1rem",
          display: "flex",
          flexWrap: "wrap",
          gap: "0.55rem",
          alignItems: "center",
        }}
      >
        <span style={{ fontSize: "0.8rem", color: "var(--ink-muted)", width: "100%" }}>
          Color legend
        </span>
        {SCHEDULE_COLOR_LEGEND.map((item) => (
          <span key={item.family} className="chip">
            <span className="dot" style={{ background: item.color }} />
            {item.label}
          </span>
        ))}
      </div>

      <div className="panel" style={{ padding: "1rem", display: "grid", gap: "0.85rem" }}>
        <div className="field">
          <label htmlFor="shot">Monthly schedule image</label>
          <input
            id="shot"
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setFile(f);
              setDays([]);
              if (preview) URL.revokeObjectURL(preview);
              setPreview(f ? URL.createObjectURL(f) : null);
            }}
          />
        </div>

        {preview && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={preview}
            alt="Schedule preview"
            style={{ width: "100%", borderRadius: 12, border: "1px solid var(--line)" }}
          />
        )}

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
          <div className="field">
            <label htmlFor="month">Month</label>
            <select id="month" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i} value={i}>
                  {new Date(2000, i, 1).toLocaleString("en", { month: "long" })}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="year">Year</label>
            <input
              id="year"
              type="number"
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
            />
          </div>
        </div>

        <button type="button" className="btn btn-primary" disabled={!file || running} onClick={runOcr}>
          {running ? `Reading… ${Math.round(progress * 100)}%` : "Scan schedule"}
        </button>
      </div>

      {error && <p style={{ color: "var(--danger)", margin: 0 }}>{error}</p>}

      {days.length > 0 && (
        <div className="panel" style={{ padding: "1rem", display: "grid", gap: "0.75rem" }}>
          <h2 style={{ margin: 0, fontSize: "1.1rem" }}>Review detected days</h2>
          <div style={{ display: "grid", gap: "0.55rem", maxHeight: "46vh", overflow: "auto" }}>
            {days.map((d, idx) => {
              const type = typeByKey.get(d.shiftKey ?? "off");
              return (
              <div
                key={d.date}
                style={{
                  display: "grid",
                  gridTemplateColumns: "2.2rem 1fr",
                  gap: "0.5rem",
                  alignItems: "center",
                  padding: "0.55rem",
                  borderRadius: 12,
                  background: "rgba(0,0,0,0.2)",
                  borderLeft: `3px solid ${type?.color ?? "transparent"}`,
                }}
              >
                <strong>{d.day}</strong>
                <select
                  value={d.shiftKey ?? "off"}
                  onChange={(e) => {
                    const next = [...days];
                    next[idx] = { ...d, shiftKey: e.target.value };
                    setDays(next);
                  }}
                >
                  {shiftTypes.map((t) => (
                    <option key={t.id} value={t.key}>
                      {t.label}
                    </option>
                  ))}
                </select>
                <span style={{ gridColumn: "2", fontSize: "0.75rem", color: "var(--ink-muted)" }}>
                  {d.rawText} · {Math.round(d.confidence * 100)}%
                </span>
              </div>
              );
            })}
          </div>
          <button type="button" className="btn btn-primary" disabled={saving} onClick={saveAll}>
            {saving ? "Saving…" : `Save ${days.length} days`}
          </button>
        </div>
      )}
      <span style={{ display: "none" }}>{userId}</span>
    </div>
  );
}
