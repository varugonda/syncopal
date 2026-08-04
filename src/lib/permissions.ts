import { and, eq, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  friendships,
  groupMembers,
  scheduleShares,
  users,
} from "@/lib/db/schema";
import type { Profile, ShareGranularity, ShiftType } from "@/lib/types";

export function mapUser(u: typeof users.$inferSelect): Profile {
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
    email: u.email,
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

export async function isAcceptedFriend(a: string, b: string) {
  const rows = await db
    .select({ id: friendships.id })
    .from(friendships)
    .where(
      and(
        eq(friendships.status, "accepted"),
        or(
          and(eq(friendships.requesterId, a), eq(friendships.addresseeId, b)),
          and(eq(friendships.requesterId, b), eq(friendships.addresseeId, a)),
        ),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export async function shareInSameGroup(a: string, b: string) {
  const rows = await db.execute(sql`
    select 1
    from group_members gm1
    join group_members gm2 on gm1.group_id = gm2.group_id
    where gm1.user_id = ${a} and gm2.user_id = ${b}
    limit 1
  `);
  return (rows as unknown as unknown[]).length > 0;
}

export async function getShareGranularity(
  ownerId: string,
  viewerId: string,
): Promise<ShareGranularity> {
  if (ownerId === viewerId) return "full";

  const [friendShare] = await db
    .select()
    .from(scheduleShares)
    .where(
      and(
        eq(scheduleShares.ownerId, ownerId),
        eq(scheduleShares.friendId, viewerId),
      ),
    )
    .limit(1);

  if (friendShare) return friendShare.granularity as ShareGranularity;

  const [owner] = await db.select().from(users).where(eq(users.id, ownerId)).limit(1);
  return (owner?.defaultShareGranularity as ShareGranularity) ?? "full";
}

export async function canViewSchedule(ownerId: string, viewerId: string) {
  if (ownerId === viewerId) return true;
  const friend = await isAcceptedFriend(ownerId, viewerId);
  if (friend) {
    const g = await getShareGranularity(ownerId, viewerId);
    return g !== "hidden";
  }
  const sameGroup = await shareInSameGroup(ownerId, viewerId);
  if (sameGroup) {
    const g = await getShareGranularity(ownerId, viewerId);
    return g !== "hidden";
  }
  return false;
}
