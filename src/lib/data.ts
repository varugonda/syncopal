import { and, asc, desc, eq, gte, inArray, lte, or } from "drizzle-orm";
import { addMonths, endOfMonth, format, startOfMonth, subMonths } from "date-fns";
import { db } from "@/lib/db";
import {
  friendships,
  groupMembers,
  groups,
  scheduleShares,
  shiftColorPrefs,
  shiftTimePrefs,
  shiftTypes,
  shifts,
  users,
} from "@/lib/db/schema";
import { normalizeDateKey, parseMonthKey } from "@/lib/calendar";
import { mapShiftType, mapUser } from "@/lib/permissions";
import type {
  Friendship,
  Group,
  GroupMember,
  Profile,
  ScheduleShare,
  Shift,
  ShiftType,
} from "@/lib/types";

export async function getProfile(userId: string): Promise<Profile | null> {
  const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  return row ? mapUser(row) : null;
}

export async function getShiftTypes(userId: string): Promise<ShiftType[]> {
  const rows = await db
    .select()
    .from(shiftTypes)
    .where(or(eq(shiftTypes.isSystem, true), eq(shiftTypes.userId, userId)))
    .orderBy(asc(shiftTypes.label));
  const timePrefs = await getTimePrefs(userId);
  return rows.map((row) => {
    const mapped = mapShiftType(row);
    const pref = timePrefs[row.id];
    if (!pref) return mapped;
    return {
      ...mapped,
      default_start: pref.default_start,
      default_end: pref.default_end,
    };
  });
}

export async function getShiftsForRange(
  userId: string,
  from: string,
  to: string,
): Promise<Shift[]> {
  const rows = await db
    .select({
      shift: shifts,
      type: shiftTypes,
    })
    .from(shifts)
    .innerJoin(shiftTypes, eq(shifts.shiftTypeId, shiftTypes.id))
    .where(
      and(
        eq(shifts.userId, userId),
        gte(shifts.date, from),
        lte(shifts.date, to),
      ),
    )
    .orderBy(shifts.date);

  return rows.map(({ shift, type }) => ({
    id: shift.id,
    user_id: shift.userId,
    date: normalizeDateKey(shift.date),
    shift_type_id: shift.shiftTypeId,
    start_time: shift.startTime,
    end_time: shift.endTime,
    note: shift.note,
    shift_type: mapShiftType(type),
  }));
}

export async function getMonthWindow(anchor = new Date()) {
  const from = format(startOfMonth(subMonths(anchor, 1)), "yyyy-MM-dd");
  const to = format(endOfMonth(addMonths(anchor, 1)), "yyyy-MM-dd");
  return { from, to };
}

/**
 * Month the schedule tab should open on:
 * - explicit `yyyy-MM` query when valid
 * - else current month if it has shifts
 * - else nearest upcoming shift's month, else most recent past month
 * - else current month
 */
export async function getScheduleFocusMonth(
  userId: string,
  monthParam?: string | null,
  now = new Date(),
): Promise<Date> {
  const fromParam = monthParam ? parseMonthKey(monthParam) : null;
  if (fromParam) return fromParam;

  const today = format(now, "yyyy-MM-dd");
  const currentMonth = startOfMonth(now);
  const currentFrom = format(currentMonth, "yyyy-MM-dd");
  const currentTo = format(endOfMonth(currentMonth), "yyyy-MM-dd");

  const [inCurrent] = await db
    .select({ date: shifts.date })
    .from(shifts)
    .where(
      and(
        eq(shifts.userId, userId),
        gte(shifts.date, currentFrom),
        lte(shifts.date, currentTo),
      ),
    )
    .limit(1);
  if (inCurrent) return currentMonth;

  const [upcoming] = await db
    .select({ date: shifts.date })
    .from(shifts)
    .where(and(eq(shifts.userId, userId), gte(shifts.date, today)))
    .orderBy(asc(shifts.date))
    .limit(1);
  if (upcoming) {
    const key = normalizeDateKey(upcoming.date).slice(0, 7);
    return parseMonthKey(key) ?? currentMonth;
  }

  const [past] = await db
    .select({ date: shifts.date })
    .from(shifts)
    .where(and(eq(shifts.userId, userId), lte(shifts.date, today)))
    .orderBy(desc(shifts.date))
    .limit(1);
  if (past) {
    const key = normalizeDateKey(past.date).slice(0, 7);
    return parseMonthKey(key) ?? currentMonth;
  }

  return currentMonth;
}

export async function getFriendshipsForUser(userId: string) {
  const rows = await db
    .select({
      friendship: friendships,
      requester: users,
    })
    .from(friendships)
    .innerJoin(users, eq(friendships.requesterId, users.id))
    .where(
      or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId)),
    );

  // Need addressee too — fetch both sides
  const result: {
    friendship: Friendship;
    requester: Profile;
    addressee: Profile;
  }[] = [];

  for (const row of rows) {
    const [addressee] = await db
      .select()
      .from(users)
      .where(eq(users.id, row.friendship.addresseeId))
      .limit(1);
    if (!addressee) continue;
    result.push({
      friendship: {
        id: row.friendship.id,
        requester_id: row.friendship.requesterId,
        addressee_id: row.friendship.addresseeId,
        status: row.friendship.status as Friendship["status"],
        created_at: row.friendship.createdAt?.toISOString(),
      },
      requester: mapUser(row.requester),
      addressee: mapUser(addressee),
    });
  }

  return result;
}

export async function getGroupsForUser(userId: string) {
  const memberships = await db
    .select({ groupId: groupMembers.groupId })
    .from(groupMembers)
    .where(eq(groupMembers.userId, userId));

  const ids = memberships.map((m) => m.groupId);
  if (ids.length === 0) return [] as (Group & { members: (GroupMember & { profile: Profile })[] })[];

  const groupRows = await db.select().from(groups).where(inArray(groups.id, ids));
  const memberRows = await db
    .select({
      member: groupMembers,
      profile: users,
    })
    .from(groupMembers)
    .innerJoin(users, eq(groupMembers.userId, users.id))
    .where(inArray(groupMembers.groupId, ids));

  return groupRows.map((g) => ({
    id: g.id,
    name: g.name,
    owner_id: g.ownerId,
    invite_code: g.inviteCode,
    created_at: g.createdAt?.toISOString(),
    members: memberRows
      .filter((m) => m.member.groupId === g.id)
      .map((m) => ({
        group_id: m.member.groupId,
        user_id: m.member.userId,
        role: m.member.role as "owner" | "member",
        joined_at: m.member.joinedAt?.toISOString(),
        profile: mapUser(m.profile),
      })),
  }));
}

export async function getScheduleShares(ownerId: string): Promise<ScheduleShare[]> {
  const rows = await db
    .select()
    .from(scheduleShares)
    .where(eq(scheduleShares.ownerId, ownerId));
  return rows.map((r) => ({
    id: r.id,
    owner_id: r.ownerId,
    friend_id: r.friendId,
    group_id: r.groupId,
    granularity: r.granularity as ScheduleShare["granularity"],
  }));
}

export async function getColorPrefs(userId: string): Promise<Record<string, string>> {
  const rows = await db
    .select()
    .from(shiftColorPrefs)
    .where(eq(shiftColorPrefs.userId, userId));
  const map: Record<string, string> = {};
  for (const r of rows) map[r.shiftTypeId] = r.color;
  return map;
}

export async function getTimePrefs(
  userId: string,
): Promise<Record<string, { default_start: string | null; default_end: string | null }>> {
  const rows = await db
    .select()
    .from(shiftTimePrefs)
    .where(eq(shiftTimePrefs.userId, userId));
  const map: Record<string, { default_start: string | null; default_end: string | null }> = {};
  for (const r of rows) {
    map[r.shiftTypeId] = {
      default_start: r.defaultStart,
      default_end: r.defaultEnd,
    };
  }
  return map;
}

export async function findUserByInviteCode(code: string) {
  const [row] = await db
    .select()
    .from(users)
    .where(eq(users.inviteCode, code.toUpperCase()))
    .limit(1);
  return row ? mapUser(row) : null;
}

export async function findGroupByInviteCode(code: string) {
  const [row] = await db
    .select()
    .from(groups)
    .where(eq(groups.inviteCode, code.toUpperCase()))
    .limit(1);
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    owner_id: row.ownerId,
    invite_code: row.inviteCode,
  } satisfies Group;
}

export async function getGroupMemberIds(groupId: string) {
  const rows = await db
    .select({ userId: groupMembers.userId })
    .from(groupMembers)
    .where(eq(groupMembers.groupId, groupId));
  return rows.map((r) => r.userId);
}
