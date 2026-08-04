"use client";

const TIME_OPTIONS = Array.from({ length: 24 * 2 }, (_, i) => {
  const hour = String(Math.floor(i / 2)).padStart(2, "0");
  const minute = String((i % 2) * 30).padStart(2, "0");
  return `${hour}:${minute}`;
});

function snapMinute(minute: number): string {
  const snapped = Math.round(minute / 30) * 30;
  return String(snapped === 60 ? 30 : snapped).padStart(2, "0");
}

export function toTimeInputValue(value: string | null | undefined): string {
  if (!value) return "";
  const match = /^(\d{1,2}):(\d{2})/.exec(value.trim());
  if (!match) return "";
  const hour = String(Math.min(23, Math.max(0, Number(match[1])))).padStart(2, "0");
  return `${hour}:${snapMinute(Number(match[2]))}`;
}

type Props = {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  "aria-label"?: string;
  disabled?: boolean;
};

/**
 * Single select of 30-minute times (00:00–23:30).
 * One control instead of separate hour/minute boxes; native select
 * still uses the device picker wheel on iOS/Android.
 */
export function TimeInput({
  id,
  value,
  onChange,
  "aria-label": ariaLabel,
  disabled,
}: Props) {
  const normalized = toTimeInputValue(value);

  return (
    <select
      id={id}
      className="time-input"
      aria-label={ariaLabel}
      disabled={disabled}
      value={normalized}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">--:--</option>
      {TIME_OPTIONS.map((t) => (
        <option key={t} value={t}>
          {t}
        </option>
      ))}
    </select>
  );
}
