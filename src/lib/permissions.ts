import type { Profile, ShiftType } from "@/lib/types";

export function mapUser(u: {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  hospital: string | null;
  unit: string | null;
  inviteCode: string;
  pushSubscription: unknown;
  defaultShareGranularity: string;
  defaultShiftTypeId: string | null;
  weekStartsOn: string;
  highContrast: boolean;
}): Profile {
  return {
    id: u.id,
    display_name: u.displayName,
    avatar_url: u.avatarUrl,
    hospital: u.hospital,
    unit: u.unit,
    invite_code: u.inviteCode,
    push_subscription: (u.pushSubscription as PushSubscriptionJSON | null) ?? null,
    default_share_granularity: u.defaultShareGranularity as Profile["default_share_granularity"],
    default_shift_type_id: u.defaultShiftTypeId ?? null,
    week_starts_on: (u.weekStartsOn === "monday" ? "monday" : "sunday") as Profile["week_starts_on"],
    high_contrast: u.highContrast,
    email: u.email,
    timezone: null,
    google_connected: false,
    google_account_email: null,
    google_sync_error: null,
  };
}

export function mapShiftType(t: {
  id: string;
  userId: string | null;
  key: string;
  label: string;
  isOff: boolean;
  defaultStart: string | null;
  defaultEnd: string | null;
  color: string;
  isSystem: boolean;
}): ShiftType {
  return {
    id: t.id,
    user_id: t.userId,
    key: t.key,
    label: t.label,
    is_off: t.isOff,
    default_start: t.defaultStart,
    default_end: t.defaultEnd,
    color: t.color,
    is_system: t.isSystem,
  };
}

export function randomInviteCode(len = 8) {
  return Array.from({ length: len }, () =>
    "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)],
  ).join("");
}

export async function requireUserId() {
  const { auth } = await import("@/lib/auth");
  const session = await auth();
  if (!session?.user?.id) throw new Error("Unauthorized");
  return session.user.id;
}
