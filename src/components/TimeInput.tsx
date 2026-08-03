"use client";

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTES = ["00", "15", "30", "45"] as const;

function snapMinute(minute: number): string {
  const snapped = Math.round(minute / 15) * 15;
  return String(snapped === 60 ? 45 : snapped).padStart(2, "0");
}

export function toTimeInputValue(value: string | null | undefined): string {
  if (!value) return "";
  const match = /^(\d{1,2}):(\d{2})/.exec(value.trim());
  if (!match) return "";
  const hour = String(Math.min(23, Math.max(0, Number(match[1])))).padStart(2, "0");
  return `${hour}:${snapMinute(Number(match[2]))}`;
}

function parseTime(value: string): { hour: string; minute: string } {
  const normalized = toTimeInputValue(value);
  if (!normalized) return { hour: "", minute: "" };
  const [hour, minute] = normalized.split(":");
  return { hour: hour ?? "", minute: minute ?? "" };
}

type Props = {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  "aria-label"?: string;
  disabled?: boolean;
};

/**
 * Hour + 15-minute selects.
 * On iOS/Android, native <select> uses the device scroll wheel,
 * unlike <input type="time"> which ignores step for minutes.
 */
export function TimeInput({
  id,
  value,
  onChange,
  "aria-label": ariaLabel,
  disabled,
}: Props) {
  const { hour, minute } = parseTime(value);

  function emit(nextHour: string, nextMinute: string) {
    if (!nextHour && !nextMinute) {
      onChange("");
      return;
    }
    onChange(`${nextHour || "00"}:${nextMinute || "00"}`);
  }

  return (
    <div className="time-input-24" role="group" aria-label={ariaLabel} id={id}>
      <select
        aria-label={ariaLabel ? `${ariaLabel} hour` : "Hour"}
        disabled={disabled}
        value={hour}
        onChange={(e) => emit(e.target.value, minute || "00")}
      >
        <option value="">--</option>
        {HOURS.map((h) => (
          <option key={h} value={h}>
            {h}
          </option>
        ))}
      </select>
      <span aria-hidden="true">:</span>
      <select
        aria-label={ariaLabel ? `${ariaLabel} minute` : "Minute"}
        disabled={disabled}
        value={minute}
        onChange={(e) => emit(hour || "00", e.target.value)}
      >
        <option value="">--</option>
        {MINUTES.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </select>
    </div>
  );
}
