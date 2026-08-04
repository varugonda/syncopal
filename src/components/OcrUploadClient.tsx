"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { format, getDaysInMonth } from "date-fns";
import { runScheduleOcr, type OcrWeekStartsOn } from "@/lib/ocr/parse-calendar";
import { SCHEDULE_COLOR_LEGEND } from "@/lib/ocr/color-map";
import { replaceMonthShiftsAction } from "@/lib/actions";
import { weekStartsOnFromPref } from "@/lib/calendar";
import type { ParsedOcrDay, ShiftType } from "@/lib/types";

function ensureFullMonth(
  parsed: ParsedOcrDay[],
  year: number,
  month: number,
): ParsedOcrDay[] {
  const monthLen = getDaysInMonth(new Date(year, month, 1));
  const byDay = new Map(parsed.map((d) => [d.day, d]));
  const out: ParsedOcrDay[] = [];
  for (let day = 1; day <= monthLen; day++) {
    const existing = byDay.get(day);
    if (existing) {
      out.push(existing);
      continue;
    }
    out.push({
      day,
      date: format(new Date(year, month, day), "yyyy-MM-dd"),
      rawText: "empty",
      shiftKey: "off",
      startTime: null,
      endTime: null,
      confidence: 0.2,
    });
  }
  return out;
}

export function OcrUploadClient({
  shiftTypes,
  userId,
  weekStartsOnPref = "sunday",
}: {
  shiftTypes: ShiftType[];
  userId: string;
  weekStartsOnPref?: "sunday" | "monday";
}) {
  const router = useRouter();
  const preferred = weekStartsOnFromPref(weekStartsOnPref);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [year, setYear] = useState(new Date().getFullYear());
  const [month, setMonth] = useState(new Date().getMonth());
  const [weekStartsOn, setWeekStartsOn] = useState<OcrWeekStartsOn>(preferred);
  const [detectedWeekStart, setDetectedWeekStart] = useState<"Sunday" | "Monday" | null>(null);
  const [weekStartAmbiguous, setWeekStartAmbiguous] = useState(false);
  const [progress, setProgress] = useState(0);
  const [running, setRunning] = useState(false);
  const [days, setDays] = useState<ParsedOcrDay[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [info, setInfo] = useState<string | null>(null);

  const typeByKey = useMemo(() => {
    const map = new Map<string, ShiftType>();
    for (const t of shiftTypes) map.set(t.key, t);
    return map;
  }, [shiftTypes]);

  const skippedCount = useMemo(() => {
    return days.filter((d) => !d.shiftKey || d.shiftKey === "off").length;
  }, [days]);

  const keptCount = useMemo(() => {
    return days.filter((d) => d.shiftKey && d.shiftKey !== "off").length;
  }, [days]);

  async function runOcr(forceWeekStartsOn?: OcrWeekStartsOn) {
    if (!file) return;
    setRunning(true);
    setError(null);
    setInfo(null);
    setProgress(0);
    setDays([]);
    try {
      const force = forceWeekStartsOn ?? weekStartsOn;
      const result = await runScheduleOcr(file, year, month, setProgress, {
        preferredWeekStartsOn: preferred,
        forceWeekStartsOn: force,
      });
      const parsed = ensureFullMonth(result.days, year, month);
      setDays(parsed);
      setWeekStartsOn(result.weekStartsOn);
      setDetectedWeekStart(result.weekStartLabel);
      setWeekStartAmbiguous(result.weekStartAmbiguous);

      const kept = parsed.filter((d) => d.shiftKey && d.shiftKey !== "off").length;
      const empty = parsed.length - kept;
      const notes: string[] = [];
      notes.push(`Aligned as ${result.weekStartLabel}-start calendar.`);
      if (result.weekStartAmbiguous) {
        notes.push(
          "Sunday vs Monday layout looked similar — confirm week start below and rescan if days look shifted.",
        );
      }
      if (empty > 0) {
        notes.push(
          `${empty} day${empty === 1 ? "" : "s"} had no recognized shift — shown as Off so you can fill them in.`,
        );
      }

      if (kept === 0) {
        setError(
          "No purple, green, or blue days found. Assign shifts to each day below, or try a clearer screenshot. Calendars must start on Sunday or Monday.",
        );
      }
      setInfo(notes.join(" "));
    } catch (err) {
      setError(err instanceof Error ? err.message : "OCR failed");
      setDays([]);
      setDetectedWeekStart(null);
    } finally {
      setRunning(false);
      setProgress(1);
    }
  }

  async function saveAll() {
    setSaving(true);
    setError(null);
    try {
      const rows = days
        .filter((d) => d.shiftKey && d.shiftKey !== "off")
        .map((d) => {
          const type = typeByKey.get(d.shiftKey!) ?? typeByKey.get("custom");
          if (!type) return null;
          return {
            date: d.date,
            shift_type_id: type.id,
            start_time: type.is_off ? null : d.startTime ?? type.default_start,
            end_time: type.is_off ? null : d.endTime ?? type.default_end,
            note: d.rawText.startsWith("color:") ? `OCR: ${d.rawText}` : null,
          };
        })
        .filter((row): row is NonNullable<typeof row> => row !== null);

      await replaceMonthShiftsAction(year, month, rows);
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
          Screenshots must use a Sunday- or Monday-start week. Empty days start as Off — assign a type before saving.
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
          Color chips: purple = nights, green = vacation, blue = day. Red is left out.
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
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setFile(f);
              setDays([]);
              setDetectedWeekStart(null);
              setWeekStartAmbiguous(false);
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

        <div className="field">
          <label htmlFor="week-start">Week starts on</label>
          <select
            id="week-start"
            value={weekStartsOn}
            onChange={(e) => setWeekStartsOn(Number(e.target.value) as OcrWeekStartsOn)}
          >
            <option value={0}>Sunday</option>
            <option value={1}>Monday</option>
          </select>
          <span style={{ fontSize: "0.8rem", color: "var(--ink-muted)" }}>
            Only Sunday- or Monday-start calendars are supported
            {detectedWeekStart ? ` · last scan used ${detectedWeekStart}` : ""}.
          </span>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.55rem" }}>
          <button type="button" className="btn btn-primary" disabled={!file || running} onClick={() => runOcr()}>
            {running ? `Reading… ${Math.round(progress * 100)}%` : "Scan schedule"}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!file || running || days.length === 0}
            onClick={() => runOcr(weekStartsOn)}
          >
            Rescan with week start
          </button>
        </div>
      </div>

      {error && <p style={{ color: "var(--danger)", margin: 0 }}>{error}</p>}
      {info && (
        <p
          style={{
            color: weekStartAmbiguous ? "var(--accent-soft)" : "var(--teal)",
            margin: 0,
          }}
        >
          {info}
        </p>
      )}

      {days.length > 0 && (
        <div className="panel" style={{ padding: "1rem", display: "grid", gap: "0.75rem" }}>
          <h2 style={{ margin: 0, fontSize: "1.1rem" }}>
            Review days{" "}
            <span style={{ color: "var(--ink-muted)", fontWeight: 500, fontSize: "0.9rem" }}>
              ({keptCount} detected
              {skippedCount > 0 ? ` · ${skippedCount} empty/off` : ""})
            </span>
          </h2>
          <div style={{ display: "grid", gap: "0.55rem", maxHeight: "46vh", overflow: "auto" }}>
            {days.map((d, idx) => {
              const type = typeByKey.get(d.shiftKey ?? "off");
              const isEmpty = !d.shiftKey || d.shiftKey === "off";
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
                    opacity: isEmpty ? 0.85 : 1,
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
            {saving
              ? "Saving…"
              : `Replace ${new Date(year, month, 1).toLocaleString("en", { month: "long", year: "numeric" })} (${keptCount} shifts)`}
          </button>
        </div>
      )}
      <span style={{ display: "none" }}>{userId}</span>
    </div>
  );
}
