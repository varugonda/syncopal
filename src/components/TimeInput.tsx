"use client";

/** Snap HH:MM to the nearest 15-minute mark for native time inputs. */
export function toTimeInputValue(value: string | null | undefined): string {
  if (!value) return "";
  const match = /^(\d{1,2}):(\d{2})/.exec(value.trim());
  if (!match) return value.slice(0, 5);
  const hour = String(Math.min(23, Math.max(0, Number(match[1])))).padStart(2, "0");
  const snapped = Math.round(Number(match[2]) / 15) * 15;
  const minute = String(snapped === 60 ? 45 : snapped).padStart(2, "0");
  return `${hour}:${minute}`;
}

type Props = {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  "aria-label"?: string;
  disabled?: boolean;
  className?: string;
};

/** Native time picker (device scroll wheel) with 15-minute steps. */
export function TimeInput({
  id,
  value,
  onChange,
  "aria-label": ariaLabel,
  disabled,
  className = "time-input",
}: Props) {
  return (
    <input
      id={id}
      className={className}
      type="time"
      step={900}
      disabled={disabled}
      aria-label={ariaLabel}
      value={toTimeInputValue(value)}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
