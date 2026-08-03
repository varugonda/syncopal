"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Camera, LayoutGrid, Rows3 } from "lucide-react";
import { CalendarMonth } from "@/components/CalendarMonth";
import { DaySheet } from "@/components/DaySheet";
import { shiftsByDate, toDateKey } from "@/lib/calendar";
import {
  cacheShiftsLocally,
  enqueueShiftMutation,
  flushShiftQueue,
  readCachedShifts,
} from "@/lib/offline";
import {
  deleteShiftAction,
  loadShiftsAction,
  upsertShiftAction,
} from "@/lib/actions";
import { usePullToRefresh } from "@/components/PullToRefresh";
import type { Shift, ShiftType } from "@/lib/types";
import { endOfMonth, format, startOfMonth, addMonths, subMonths } from "date-fns";

export function ScheduleClient({
  initialShifts,
  shiftTypes,
  userId,
  defaultShiftTypeId,
}: {
  initialShifts: Shift[];
  shiftTypes: ShiftType[];
  userId: string;
  defaultShiftTypeId?: string | null;
}) {
  const [month, setMonth] = useState(new Date());
  const [view, setView] = useState<"month" | "week">("month");
  const [shifts, setShifts] = useState(initialShifts);
  const [selected, setSelected] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const load = useCallback(async () => {
    const from = format(startOfMonth(subMonths(month, 1)), "yyyy-MM-dd");
    const to = format(endOfMonth(addMonths(month, 1)), "yyyy-MM-dd");
    try {
      const list = await loadShiftsAction(from, to);
      setShifts(list);
      await cacheShiftsLocally(list);
    } catch {
      const cached = (await readCachedShifts()) as Shift[];
      setShifts(cached);
    }
  }, [month]);

  useEffect(() => {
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
            },
          );
        } else if (item.payload.id) {
          await deleteShiftAction(item.payload.id as string);
        }
      }).then(load);
    };
    window.addEventListener("online", sync);
    sync();
    return () => window.removeEventListener("online", sync);
  }, [load]);

  const map = useMemo(() => shiftsByDate(shifts), [shifts]);
  const current = selected ? map.get(selected) ?? null : null;

  return (
    <div style={{ display: "grid", gap: "1rem" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: "0.75rem" }}>
        <div>
          <p style={{ margin: 0, color: "var(--ink-muted)", fontSize: "0.8rem" }}>Your roster</p>
          <h1 className="brand-mark" style={{ margin: "0.2rem 0 0", fontSize: "2rem" }}>
            Schedule
          </h1>
        </div>
        <div style={{ display: "flex", gap: "0.4rem" }}>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: "0.55rem", background: view === "month" ? "rgba(240,162,2,0.15)" : undefined }}
            onClick={() => setView("month")}
            aria-label="Month view"
          >
            <LayoutGrid size={18} />
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: "0.55rem", background: view === "week" ? "rgba(240,162,2,0.15)" : undefined }}
            onClick={() => setView("week")}
            aria-label="Week view"
          >
            <Rows3 size={18} />
          </button>
        </div>
      </header>

      <Link href="/schedule/upload" className="btn btn-secondary">
        <Camera size={18} /> Upload screenshot
      </Link>

      <CalendarMonth
        month={month}
        onMonthChange={setMonth}
        shiftsByDate={map}
        selectedDate={selected}
        view={view}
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
