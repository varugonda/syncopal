"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { format, getDaysInMonth } from "date-fns";
import { SCHEDULE_COLOR_LEGEND } from "@/lib/ocr/color-map";
import { SHIFT_ASSIGNMENTS } from "@/lib/shift-assignment";
import { replaceMonthShiftsAction, setWeekStartsOnAction } from "@/lib/actions";
import { weekStartsOnFromPref } from "@/lib/calendar";
import type { ParsedOcrDay, ShiftType } from "@/lib/types";
// BETA: ocr-misread-report — remove with src/beta/
import { ReportOcrMisreadButton } from "@/beta/ocr-misread-report/ReportOcrMisreadButton";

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
      assignment: null,
    });
  }
  return out;
}

export function OcrUploadClient({
  shiftTypes,
  weekStartsOnPref = "sunday",
  showOcrDebug = false,
}: {
  shiftTypes: ShiftType[];
  weekStartsOnPref?: "sunday" | "monday";
  /** Color legend + per-day confidence (owner/debug only). */
  showOcrDebug?: boolean;
}) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [year, setYear] = useState(new Date().getFullYear());
  const [month, setMonth] = useState(new Date().getMonth());
  const [weekPref, setWeekPref] = useState<"sunday" | "monday">(weekStartsOnPref);
  const weekStartsOn = weekStartsOnFromPref(weekPref);
  const [progress, setProgress] = useState(0);
  const [running, setRunning] = useState(false);
  const [days, setDays] = useState<ParsedOcrDay[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const reviewRef = useRef<HTMLDivElement>(null);
  const scrollToReviewAfterScan = useRef(false);

  useEffect(() => {
    setWeekPref(weekStartsOnPref);
  }, [weekStartsOnPref]);

  useEffect(() => {
    if (!scrollToReviewAfterScan.current || days.length === 0) return;
    scrollToReviewAfterScan.current = false;
    reviewRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [days]);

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

  async function saveWeekPref(next: "sunday" | "monday") {
    setWeekPref(next);
    try {
      await setWeekStartsOnAction(next);
    } catch {
      setWeekPref(weekPref);
      setError("Could not save week-start preference");
    }
  }

  async function runOcr() {
    if (!file) return;
    setRunning(true);
    setError(null);
    setInfo(null);
    setProgress(0);
    setDays([]);
    try {
      const { runScheduleOcr } = await import("@/lib/ocr/parse-calendar");
      const result = await runScheduleOcr(file, year, month, setProgress, {
        preferredWeekStartsOn: weekStartsOn,
        forceWeekStartsOn: weekStartsOn,
      });
      const parsed = ensureFullMonth(result.days, year, month);
      scrollToReviewAfterScan.current = true;
      setDays(parsed);

      const kept = parsed.filter((d) => d.shiftKey && d.shiftKey !== "off").length;
      const empty = parsed.length - kept;
      const notes: string[] = [];
      notes.push(
        `Using your ${weekPref === "monday" ? "Monday" : "Sunday"}-start preference.`,
      );
      if (empty > 0) {
        notes.push(
          `${empty} day${empty === 1 ? "" : "s"} had no recognized shift — shown as Off so you can fill them in.`,
        );
      }
      const unknownKeys = [
        ...new Set(
          parsed
            .map((d) => d.shiftKey)
            .filter((k): k is string => {
              if (!k || k === "off") return false;
              return !typeByKey.has(k);
            }),
        ),
      ];
      if (unknownKeys.length > 0) {
        notes.push(
          `Missing shift type${unknownKeys.length === 1 ? "" : "s"} (${unknownKeys.join(", ")}) — refresh the page, then scan again.`,
        );
      }

      if (kept === 0) {
        setError(
          "No purple, green, or blue days found. Assign shifts to each day below, or try a clearer screenshot.",
        );
      }
      setInfo(notes.join(" "));
    } catch (err) {
      setError(err instanceof Error ? err.message : "OCR failed");
      setDays([]);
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
            assignment: d.assignment,
          };
        })
        .filter((row): row is NonNullable<typeof row> => row !== null);

      await replaceMonthShiftsAction(year, month, rows);
      const monthKey = `${year}-${String(month + 1).padStart(2, "0")}`;
      router.push(`/schedule?month=${monthKey}`);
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
          Empty days start as Off — assign a type before saving.
        </p>
      </header>

      {showOcrDebug && (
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
          {SCHEDULE_COLOR_LEGEND.map((item) => (
            <span key={item.family} className="chip">
              <span className="dot" style={{ background: item.color }} />
              {item.label}
            </span>
          ))}
        </div>
      )}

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
            value={weekPref}
            onChange={(e) => {
              void saveWeekPref(e.target.value as "sunday" | "monday");
            }}
          >
            <option value="sunday">Sunday</option>
            <option value="monday">Monday</option>
          </select>
          <span style={{ fontSize: "0.8rem", color: "var(--ink-muted)" }}>
            Saved to your profile and used for schedule view + screenshot scan. Change it if days look shifted.
          </span>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          disabled={!file || running}
          onClick={() => void runOcr()}
        >
          {running ? `Reading… ${Math.round(progress * 100)}%` : "Scan schedule"}
        </button>
      </div>

      {error && <p style={{ color: "var(--danger)", margin: 0 }}>{error}</p>}
      {info && (
        <p style={{ color: "var(--teal)", margin: 0 }}>
          {info}
        </p>
      )}

      {/* BETA: ocr-misread-report — remove with src/beta/ */}
      {days.length > 0 && (
        <ReportOcrMisreadButton
          year={year}
          month={month}
          keptCount={keptCount}
          skippedCount={skippedCount}
          screenshot={file}
        />
      )}

      {days.length > 0 && (
        <div
          ref={reviewRef}
          className="panel"
          style={{ padding: "1rem", display: "grid", gap: "0.75rem" }}
        >
          <h2 style={{ margin: 0, fontSize: "1.1rem" }}>
            Review days{" "}
            <span style={{ color: "var(--ink-muted)", fontWeight: 500, fontSize: "0.9rem" }}>
              ({keptCount} detected
              {skippedCount > 0 ? ` · ${skippedCount} empty/off` : ""})
            </span>
          </h2>
          <div style={{ display: "grid", gap: "0.55rem", maxHeight: "46vh", overflow: "auto" }}>
            {days.map((d, idx) => {
              const key = d.shiftKey ?? "off";
              const type = typeByKey.get(key);
              const isEmpty = !d.shiftKey || d.shiftKey === "off";
              const missingType = Boolean(d.shiftKey) && d.shiftKey !== "off" && !type;
              return (
                <div
                  key={d.date}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "2.2rem 1fr 1fr",
                    gap: "0.5rem",
                    alignItems: "center",
                    padding: "0.55rem",
                    borderRadius: 12,
                    background: "rgba(0,0,0,0.2)",
                    borderLeft: `3px solid ${type?.color ?? (key === "pending" ? "#d4a017" : "transparent")}`,
                    opacity: isEmpty ? 0.85 : 1,
                  }}
                >
                  <strong>{d.day}</strong>
                  <select
                    value={missingType ? "" : key}
                    onChange={(e) => {
                      const next = [...days];
                      const shiftKey = e.target.value;
                      const offish = !shiftKey || shiftKey === "off";
                      next[idx] = {
                        ...d,
                        shiftKey,
                        assignment: offish ? null : d.assignment,
                      };
                      setDays(next);
                    }}
                  >
                    {missingType && (
                      <option value="" disabled>
                        {key} (refresh page to load)
                      </option>
                    )}
                    {shiftTypes.map((t) => (
                      <option key={t.id} value={t.key}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={d.assignment ?? ""}
                    disabled={isEmpty}
                    aria-label={`Assignment for day ${d.day}`}
                    onChange={(e) => {
                      const next = [...days];
                      next[idx] = {
                        ...d,
                        assignment: e.target.value || null,
                      };
                      setDays(next);
                    }}
                  >
                    <option value="">Type</option>
                    {SHIFT_ASSIGNMENTS.map((a) => (
                      <option key={a.key} value={a.key}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                  {showOcrDebug && (
                    <span style={{ gridColumn: "2 / -1", fontSize: "0.75rem", color: "var(--ink-muted)" }}>
                      {d.rawText} · {Math.round(d.confidence * 100)}%
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void saveAll()}>
            {saving
              ? "Saving…"
              : `Replace ${new Date(year, month, 1).toLocaleString("en", { month: "long", year: "numeric" })} (${keptCount} shifts)`}
          </button>
        </div>
      )}
    </div>
  );
}
