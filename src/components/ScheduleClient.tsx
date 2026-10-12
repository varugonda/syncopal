"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Camera, LayoutGrid, Rows3 } from "lucide-react";
import { CalendarMonth } from "@/components/CalendarMonth";
import { DaySheet } from "@/components/DaySheet";
import { SchedulePhraseEntry } from "@/components/SchedulePhraseEntry";
import { BETA_FEATURES } from "@/beta/config";
import {
  normalizeDateKey,
  parseMonthKey,
  shiftsByDate,
  toDateKey,
  weekStartsOnFromPref,
  type WeekStartsOn,
} from "@/lib/calendar";
import type { ParsedScheduleDay } from "@/lib/parse-schedule-phrase";
import {
  cacheShiftsLocally,
  enqueueShiftMutation,
  flushShiftQueue,
  readCachedShifts,
} from "@/lib/offline";
import {
  deleteShiftAction,
  loadShiftsAction,
  setWeekStartsOnAction,
  upsertShiftAction,
} from "@/lib/actions";
import { usePullToRefresh } from "@/components/PullToRefresh";
import type { Shift, ShiftType } from "@/lib/types";
import { endOfMonth, format, startOfMonth, addMonths, subMonths } from "date-fns";

export function ScheduleClient({
  initialShifts,
  initialMonthKey,
  shiftTypes,
  userId,
  defaultShiftTypeId,
  weekStartsOnPref = "sunday",
}: {
  initialShifts: Shift[];
  /** `yyyy-MM` month the calendar should open on (uploaded / focus month). */
  initialMonthKey: string;
  shiftTypes: ShiftType[];
  userId: string;
  defaultShiftTypeId?: string | null;
  weekStartsOnPref?: "sunday" | "monday";
}) {
  const [weekPref, setWeekPref] = useState<"sunday" | "monday">(weekStartsOnPref);
  const weekStartsOn: WeekStartsOn = weekStartsOnFromPref(weekPref);
  const [month, setMonth] = useState(
    () => parseMonthKey(initialMonthKey) ?? startOfMonth(new Date()),
  );
  const [view, setView] = useState<"month" | "week">("month");
  const [shifts, setShifts] = useState(initialShifts);
  const [selected, setSelected] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  useEffect(() => {
    setWeekPref(weekStartsOnPref);
  }, [weekStartsOnPref]);

  async function saveWeekPref(next: "sunday" | "monday") {
    setWeekPref(next);
    await setWeekStartsOnAction(next);
  }

  function toggleWeekPref() {
    void saveWeekPref(weekPref === "monday" ? "sunday" : "monday");
  }

  const isFirstLoad = useRef(true);

  const load = useCallback(async () => {
    const from = format(startOfMonth(subMonths(month, 1)), "yyyy-MM-dd");
    const to = format(endOfMonth(addMonths(month, 1)), "yyyy-MM-dd");
    try {
      const list = await loadShiftsAction(from, to);
      setShifts(list);
      await cacheShiftsLocally(list);
    } catch {
      const cached = (await readCachedShifts()) as Shift[];
      // Keep SSR/in-memory shifts if offline cache is empty (common right after upload).
      if (cached.length > 0) setShifts(cached);
    }
  }, [month]);

  useEffect(() => {
    void cacheShiftsLocally(initialShifts);
  }, [initialShifts]);

  useEffect(() => {
    if (isFirstLoad.current) {
      isFirstLoad.current = false;
      return;
    }
    void load();
  }, [load]);

  usePullToRefresh(load);

  useEffect(() => {
    const sync = () => {
      void flushShiftQueue(async (item) => {
        if (item.type === "upsert") {
          await upsertShiftAction(
            item.payload as {
              date: string;
              shift_type_id: string;
              start_time: string | null;
              end_time: string | null;
              note: string | null;
              assignment?: string | null;
            },
          );
        } else if (item.payload.id) {
          await deleteShiftAction(item.payload.id as string);
        }
      }).then((didFlush) => {
        if (didFlush) void load();
      });
    };
    window.addEventListener("online", sync);
    sync();
    return () => window.removeEventListener("online", sync);
  }, [load]);

  const map = useMemo(() => shiftsByDate(shifts), [shifts]);
  const current = selected ? map.get(selected) ?? null : null;

  async function saveParsedDays(rows: ParsedScheduleDay[]) {
    const clears = rows.filter((row) => row.action === "clear");
    const sets = rows.filter((row) => row.action !== "clear");
    const setPayloads = sets.map((row) => ({
      date: row.date,
      shift_type_id: row.shift_type_id,
      start_time: row.start_time,
      end_time: row.end_time,
      note: map.get(row.date)?.note ?? null,
      assignment: row.assignment,
    }));

    if (!navigator.onLine) {
      for (const row of clears) {
        const existing = map.get(row.date);
        if (!existing) continue;
        await enqueueShiftMutation({ type: "delete", payload: { id: existing.id } });
      }
      for (const row of setPayloads) {
        await enqueueShiftMutation({ type: "upsert", payload: row });
      }
      setShifts((prev) => {
        const clearDates = new Set(clears.map((row) => row.date));
        const setDates = new Set(setPayloads.map((row) => row.date));
        const others = prev.filter((shift) => {
          const key = normalizeDateKey(shift.date);
          return !clearDates.has(key) && !setDates.has(key);
        });
        return [
          ...others,
          ...setPayloads.map(
            (row) =>
              ({
                id: `local-${row.date}`,
                user_id: userId,
                ...row,
                shift_type: shiftTypes.find((type) => type.id === row.shift_type_id),
              }) as Shift,
          ),
        ];
      });
      return;
    }

    for (const row of clears) {
      const existing = map.get(row.date);
      if (!existing || existing.id.startsWith("local-")) continue;
      await deleteShiftAction(existing.id);
    }
    for (const row of setPayloads) {
      await upsertShiftAction(row);
    }
    await load();
  }

  return (
    <div style={{ display: "grid", gap: "1rem" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: "0.75rem" }}>
        <div>
          <p style={{ margin: 0, color: "var(--ink-muted)", fontSize: "0.8rem" }}>Your roster</p>
          <h1 className="brand-mark" style={{ margin: "0.2rem 0 0", fontSize: "2rem" }}>
            Schedule
          </h1>
        </div>
        <div style={{ display: "flex", gap: "0.4rem", alignItems: "center" }}>
          <button
            type="button"
            className="btn btn-secondary"
            style={{
              padding: 0,
              width: 40,
              height: 40,
              background: view === "month" ? "rgba(240,162,2,0.15)" : undefined,
            }}
            onClick={() => setView("month")}
            aria-label="Month view"
          >
            <LayoutGrid size={18} />
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            style={{
              padding: 0,
              width: 40,
              height: 40,
              background: view === "week" ? "rgba(240,162,2,0.15)" : undefined,
            }}
            onClick={() => setView("week")}
            aria-label="Week view"
          >
            <Rows3 size={18} />
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            style={{
              padding: 0,
              width: 44,
              height: 40,
              flexShrink: 0,
            }}
            aria-label={`Week starts on ${weekPref === "monday" ? "Monday" : "Sunday"}. Tap to switch.`}
            aria-pressed={weekPref === "monday"}
            title={`Week starts ${weekPref === "monday" ? "Monday" : "Sunday"} — tap to toggle`}
            onClick={toggleWeekPref}
          >
            <span
              style={{
                display: "block",
                width: "100%",
                textAlign: "center",
                fontSize: "0.72rem",
                fontWeight: 800,
                letterSpacing: "0.02em",
                lineHeight: 1,
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {weekPref === "monday" ? "Mon" : "Sun"}
            </span>
          </button>
        </div>
      </header>

      <Link href="/schedule/upload" className="btn btn-secondary">
        <Camera size={18} /> Upload screenshot
      </Link>

      {/* BETA: schedule phrase entry — hidden until schedulePhrase is enabled. */}
      {BETA_FEATURES.schedulePhrase ? (
        <SchedulePhraseEntry
          shiftTypes={shiftTypes}
          anchor={month}
          startDate={selected}
          weekStartsOn={weekStartsOn}
          occupiedDates={shifts.map((shift) => normalizeDateKey(shift.date))}
          onSave={saveParsedDays}
        />
      ) : null}

      <CalendarMonth
        month={month}
        onMonthChange={setMonth}
        shiftsByDate={map}
        selectedDate={selected}
        view={view}
        weekStartsOn={weekStartsOn}
        onSelectDate={(key) => {
          setSelected(key);
          setSheetOpen(true);
        }}
      />

      <p style={{ margin: 0, color: "var(--ink-muted)", fontSize: "0.85rem", textAlign: "center" }}>
        Tap a day to add or edit. Today is {toDateKey(new Date())}.
      </p>

      <DaySheet
        open={sheetOpen && !!selected}
        date={selected ?? ""}
        shift={current}
        shiftTypes={shiftTypes}
        defaultShiftTypeId={defaultShiftTypeId}
        onClose={() => setSheetOpen(false)}
        onSave={async (payload) => {
          if (!selected) return;
          const row = { date: selected, ...payload };
          if (!navigator.onLine) {
            await enqueueShiftMutation({ type: "upsert", payload: row });
            setShifts((prev) => {
              const others = prev.filter((s) => s.date !== selected);
              return [
                ...others,
                {
                  id: `local-${selected}`,
                  user_id: userId,
                  ...row,
                  shift_type: shiftTypes.find((t) => t.id === payload.shift_type_id),
                } as Shift,
              ];
            });
            return;
          }
          await upsertShiftAction(row);
          await load();
        }}
        onDelete={
          current
            ? async () => {
                if (!navigator.onLine) {
                  await enqueueShiftMutation({
                    type: "delete",
                    payload: { id: current.id },
                  });
                  setShifts((prev) => prev.filter((s) => s.id !== current.id));
                  return;
                }
                await deleteShiftAction(current.id);
                await load();
              }
            : undefined
        }
      />
    </div>
  );
}
