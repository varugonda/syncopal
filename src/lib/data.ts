import { and, asc, desc, eq, gte, inArray, lte, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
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
import { applyGranularity } from "@/lib/compare";
import { mapShiftType, mapUser } from "@/lib/permissions";
import type {
  Friendship,
  Group,
  GroupMember,
  Profile,
  ScheduleShare,
  ShareGranularity,
  Shift,
  ShiftType,
} from "@/lib/types";

const requesterUsers = alias(users, "requester_users");
const addresseeUsers = alias(users, "addressee_users");

export async function getProfile(userId: string): Promise<Profile | null> {
  const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  return row ? mapUser(row) : null;
}

export async function getShiftTypes(userId: string): Promise<ShiftType[]> {
  const [rows, timePrefs, colorPrefs] = await Promise.all([
    db
      .select()
      .from(shiftTypes)
      .where(or(eq(shiftTypes.isSystem, true), eq(shiftTypes.userId, userId)))
      .orderBy(asc(shiftTypes.label)),
    getTimePrefs(userId),
    getColorPrefs(userId),
  ]);
  return rows.map((row) => {
    const mapped = mapShiftType(row);
    const timePref = timePrefs[row.id];
    const color = colorPrefs[row.id] ?? mapped.color;
    return {
      ...mapped,
      color,
      default_start: timePref?.default_start ?? mapped.default_start,
      default_end: timePref?.default_end ?? mapped.default_end,
    };
  });
}

function mapJoinedShift(shift: typeof shifts.$inferSelect, type: typeof shiftTypes.$inferSelect): Shift {
  return {
    id: shift.id,
    user_id: shift.userId,
    date: normalizeDateKey(shift.date),
    shift_type_id: shift.shiftTypeId,
    start_time: shift.startTime,
    end_time: shift.endTime,
    note: shift.note,
    shift_type: mapShiftType(type),
  };
}

export async function getShiftsForRange(
  userId: string,
  from: string,
  to: string,
): Promise<Shift[]> {
  return getShiftsForUsers([userId], from, to);
}

export async function getShiftsForUsers(
  userIds: string[],
  from: string,
  to: string,
): Promise<Shift[]> {
  if (userIds.length === 0) return [];
  const rows = await db
    .select({
      shift: shifts,
      type: shiftTypes,
    })
    .from(shifts)
    .innerJoin(shiftTypes, eq(shifts.shiftTypeId, shiftTypes.id))
    .where(
      and(
        inArray(shifts.userId, userIds),
        gte(shifts.date, from),
        lte(shifts.date, to),
      ),
    )
    .orderBy(shifts.date);

  const colorPrefByUser = new Map<string, Record<string, string>>();
  await Promise.all(
    userIds.map(async (id) => {
      colorPrefByUser.set(id, await getColorPrefs(id));
    }),
  );

  return rows.map(({ shift, type }) => {
    const mapped = mapJoinedShift(shift, type);
    const prefColor = colorPrefByUser.get(shift.userId)?.[type.id];
    if (!prefColor || !mapped.shift_type) return mapped;
    return {
      ...mapped,
      shift_type: { ...mapped.shift_type, color: prefColor },
    };
  });
}

export function getMonthWindow(anchor = new Date()) {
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

  const [[upcoming], [past]] = await Promise.all([
    db
      .select({ date: shifts.date })
      .from(shifts)
      .where(and(eq(shifts.userId, userId), gte(shifts.date, today)))
      .orderBy(asc(shifts.date))
      .limit(1),
    db
      .select({ date: shifts.date })
      .from(shifts)
      .where(and(eq(shifts.userId, userId), lte(shifts.date, today)))
      .orderBy(desc(shifts.date))
      .limit(1),
  ]);
  const nearest = upcoming ?? past;
  if (nearest) {
    const key = normalizeDateKey(nearest.date).slice(0, 7);
    return parseMonthKey(key) ?? currentMonth;
  }

  return currentMonth;
}

export async function getFriendshipsForUser(userId: string) {
  const rows = await db
    .select({
      friendship: friendships,
      requester: requesterUsers,
      addressee: addresseeUsers,
    })
    .from(friendships)
    .innerJoin(requesterUsers, eq(friendships.requesterId, requesterUsers.id))
    .innerJoin(addresseeUsers, eq(friendships.addresseeId, addresseeUsers.id))
    .where(
      or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId)),
    );

  return rows.map((row) => ({
    friendship: {
      id: row.friendship.id,
      requester_id: row.friendship.requesterId,
      addressee_id: row.friendship.addresseeId,
      status: row.friendship.status as Friendship["status"],
      created_at: row.friendship.createdAt?.toISOString(),
    } satisfies Friendship,
    requester: mapUser(row.requester),
    addressee: mapUser(row.addressee),
  }));
}

export function acceptedFriendOptions(
  rows: Awaited<ReturnType<typeof getFriendshipsForUser>>,
  userId: string,
): { id: string; display_name: string }[] {
  const seen = new Set<string>();
  const friends: { id: string; display_name: string }[] = [];
  for (const row of rows) {
    if (row.friendship.status !== "accepted") continue;
    const profile =
      row.friendship.requester_id === userId ? row.addressee : row.requester;
    if (seen.has(profile.id)) continue;
    seen.add(profile.id);
    friends.push({ id: profile.id, display_name: profile.display_name });
  }
  return friends;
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

export async function getComparePeopleForViewer(
  viewerId: string,
  targetUserIds: string[],
  from: string,
  to: string,
): Promise<
  {
    id: string;
    display_name: string;
    shifts: Shift[];
    granularity: ShareGranularity;
  }[]
> {
  const ids = [...new Set(targetUserIds.filter(Boolean))];
  if (ids.length === 0) return [];

  const [profileRows, friendRows, memberRows, shareRows, shiftRows] = await Promise.all([
    db
      .select({
        id: users.id,
        displayName: users.displayName,
        defaultShareGranularity: users.defaultShareGranularity,
      })
      .from(users)
      .where(inArray(users.id, ids)),
    db
      .select({
        requesterId: friendships.requesterId,
        addresseeId: friendships.addresseeId,
      })
      .from(friendships)
      .where(
        and(
          eq(friendships.status, "accepted"),
          or(eq(friendships.requesterId, viewerId), eq(friendships.addresseeId, viewerId)),
        ),
      ),
    db
      .select({
        groupId: groupMembers.groupId,
        userId: groupMembers.userId,
      })
      .from(groupMembers)
      .where(or(eq(groupMembers.userId, viewerId), inArray(groupMembers.userId, ids))),
    db
      .select({
        ownerId: scheduleShares.ownerId,
        granularity: scheduleShares.granularity,
      })
      .from(scheduleShares)
      .where(
        and(inArray(scheduleShares.ownerId, ids), eq(scheduleShares.friendId, viewerId)),
      ),
    getShiftsForUsers(ids, from, to),
  ]);

  const friendIds = new Set(
    friendRows.map((row) =>
      row.requesterId === viewerId ? row.addresseeId : row.requesterId,
    ),
  );
  const viewerGroupIds = new Set(
    memberRows.filter((row) => row.userId === viewerId).map((row) => row.groupId),
  );
  const sameGroupIds = new Set(
    memberRows
      .filter((row) => row.userId !== viewerId && viewerGroupIds.has(row.groupId))
      .map((row) => row.userId),
  );
  const shareByOwner = new Map(
    shareRows.map((row) => [row.ownerId, row.granularity as ShareGranularity]),
  );
  const profileById = new Map(profileRows.map((row) => [row.id, row]));
  const shiftsByUser = new Map<string, Shift[]>();
  for (const shift of shiftRows) {
    const list = shiftsByUser.get(shift.user_id) ?? [];
    list.push(shift);
    shiftsByUser.set(shift.user_id, list);
  }

  const result: {
    id: string;
    display_name: string;
    shifts: Shift[];
    granularity: ShareGranularity;
  }[] = [];

  for (const id of ids) {
    const profile = profileById.get(id);
    if (!profile) continue;
    if (id !== viewerId && !friendIds.has(id) && !sameGroupIds.has(id)) continue;

    const granularity: ShareGranularity =
      id === viewerId
        ? "full"
        : (shareByOwner.get(id) ??
          (profile.defaultShareGranularity as ShareGranularity) ??
          "full");
    if (granularity === "hidden") continue;

    result.push({
      id,
      display_name: profile.displayName,
      shifts: applyGranularity(shiftsByUser.get(id) ?? [], granularity),
      granularity,
    });
  }

  return result;
}

export async function getGroupMemberIds(groupId: string) {
  const rows = await db
    .select({ userId: groupMembers.userId })
    .from(groupMembers)
    .where(eq(groupMembers.groupId, groupId));
  return rows.map((r) => r.userId);
}
