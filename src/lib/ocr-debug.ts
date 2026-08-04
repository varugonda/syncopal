/** Debug-only OCR UI (color legend, confidence, raw chip text). */
const OCR_DEBUG_EMAILS = new Set(["vamshimithra@gmail.com"]);

export function canViewOcrDebug(
  email?: string | null,
  displayName?: string | null,
): boolean {
  const normalizedEmail = (email ?? "").toLowerCase().trim();
  if (OCR_DEBUG_EMAILS.has(normalizedEmail)) return true;
  return (displayName ?? "").trim().toLowerCase() === "vamshi";
}
