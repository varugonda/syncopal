"use server";

import { hash } from "bcryptjs";
import { and, eq, gte, lte, or } from "drizzle-orm";
import webpush from "web-push";
import { endOfMonth, format, startOfMonth } from "date-fns";
import { AuthError } from "next-auth";
import { revalidatePath } from "next/cache";
import { signIn, signOut } from "@/lib/auth";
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
import {
  randomInviteCode,
  requireUserId,
} from "@/lib/permissions";
import { getComparePeopleForViewer, getShiftsForRange } from "@/lib/data";
import {
  disconnectGoogle,
  isValidTimeZone,
  removeGoogleEvent,
  resyncAllShifts,
  syncReplacedMonth,
  syncShiftById,
} from "@/lib/google-calendar";
import type { ShareGranularity } from "@/lib/types";

export async function signUpAction(input: {
  email: string;
  password: string;
  displayName: string;
}) {
  const email = input.email.toLowerCase().trim();
  if (!email || input.password.length < 6) {
    return { error: "Invalid email or password (min 6 chars)" };
  }

  const existing = await db.query.users.findFirst({
    where: eq(users.email, email),
  });
  if (existing) return { error: "Email already registered" };

  const passwordHash = await hash(input.password, 12);
  let inviteCode = randomInviteCode();
  for (let i = 0; i < 5; i++) {
    const clash = await db.query.users.findFirst({
      where: eq(users.inviteCode, inviteCode),
    });
    if (!clash) break;
    inviteCode = randomInviteCode();
  }

  await db.insert(users).values({
    email,
    passwordHash,
    displayName: input.displayName.trim() || email.split("@")[0],
    inviteCode,
  });

  try {
    await signIn("credentials", {
      email,
      password: input.password,
      redirect: false,
    });
  } catch (err) {
    if (err instanceof AuthError) return { error: "Account created but sign-in failed" };
    throw err;
  }

  return { ok: true as const };
}

export async function signOutAction() {
  await signOut({ redirectTo: "/login" });
}

export async function signInAction(input: { email: string; password: string }) {
  try {
    await signIn("credentials", {
      email: input.email.toLowerCase().trim(),
      password: input.password,
      redirect: false,
    });
    return { ok: true as const };
  } catch (err) {
    if (err instanceof AuthError) return { error: "Invalid email or password" };
    throw err;
  }
}

export async function upsertShiftAction(input: {
  date: string;
  shift_type_id: string;
  start_time: string | null;
  end_time: string | null;
  note: string | null;
  assignment?: string | null;
}) {
  const userId = await requireUserId();
  const assignment = input.assignment?.trim() || null;
  const [saved] = await db
    .insert(shifts)
    .values({
      userId,
      date: input.date,
      shiftTypeId: input.shift_type_id,
      startTime: input.start_time,
      endTime: input.end_time,
      note: input.note,
      assignment,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [shifts.userId, shifts.date],
      set: {
        shiftTypeId: input.shift_type_id,
        startTime: input.start_time,
        endTime: input.end_time,
        note: input.note,
        assignment,
        updatedAt: new Date(),
      },
    })
    .returning({ id: shifts.id });
  revalidatePath("/schedule");
  revalidatePath("/home");
  if (saved) await syncShiftById(userId, saved.id);
  return { ok: true as const };
}

export async function deleteShiftAction(shiftId: string) {
  const userId = await requireUserId();
  const [existing] = await db
    .select({ googleEventId: shifts.googleEventId })
    .from(shifts)
    .where(and(eq(shifts.id, shiftId), eq(shifts.userId, userId)))
    .limit(1);
  await db
    .delete(shifts)
    .where(and(eq(shifts.id, shiftId), eq(shifts.userId, userId)));
  revalidatePath("/schedule");
  revalidatePath("/home");
  await removeGoogleEvent(userId, existing?.googleEventId ?? null);
  return { ok: true as const };
}

export async function replaceMonthShiftsAction(
  year: number,
  monthIndex: number,
  rows: {
    date: string;
    shift_type_id: string;
    start_time: string | null;
    end_time: string | null;
    note: string | null;
    assignment?: string | null;
  }[],
) {
  const userId = await requireUserId();
  const monthStart = new Date(year, monthIndex, 1);
  const from = format(startOfMonth(monthStart), "yyyy-MM-dd");
  const to = format(endOfMonth(monthStart), "yyyy-MM-dd");

  const existing = await db
    .select({ googleEventId: shifts.googleEventId })
    .from(shifts)
    .where(
      and(eq(shifts.userId, userId), gte(shifts.date, from), lte(shifts.date, to)),
    );

  // Full replace for this month so a re-upload overwrites prior entries
  await db
    .delete(shifts)
    .where(
      and(
        eq(shifts.userId, userId),
        gte(shifts.date, from),
        lte(shifts.date, to),
      ),
    );

  let inserted: { id: string }[] = [];
  if (rows.length > 0) {
    inserted = await db
      .insert(shifts)
      .values(
        rows.map((row) => ({
          userId,
          date: row.date,
          shiftTypeId: row.shift_type_id,
          startTime: row.start_time,
          endTime: row.end_time,
          note: row.note,
          assignment: row.assignment?.trim() || null,
          updatedAt: new Date(),
        })),
      )
      .returning({ id: shifts.id });
  }

  revalidatePath("/schedule");
  revalidatePath("/home");
  revalidatePath("/compare");
  await syncReplacedMonth(
    userId,
    existing.flatMap((row) => (row.googleEventId ? [row.googleEventId] : [])),
    inserted.map((row) => row.id),
  );
  return { ok: true as const, replacedFrom: from, replacedTo: to, count: rows.length };
}

export async function loadShiftsAction(from: string, to: string) {
  const userId = await requireUserId();
  return getShiftsForRange(userId, from, to);
}

/** Find any friendship row between two users, regardless of who requested whom. */
export async function findFriendshipBetween(userA: string, userB: string) {
  const [row] = await db
    .select()
    .from(friendships)
    .where(
      or(
        and(eq(friendships.requesterId, userA), eq(friendships.addresseeId, userB)),
        and(eq(friendships.requesterId, userB), eq(friendships.addresseeId, userA)),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function sendFriendRequestAction(inviteCode: string) {
  const userId = await requireUserId();
  const code = inviteCode.trim().toUpperCase();
  const target = await db.query.users.findFirst({
    where: eq(users.inviteCode, code),
  });
  if (!target) return { error: "No nurse found with that invite code." };
  if (target.id === userId) return { error: "That's your own code." };

  const existing = await findFriendshipBetween(userId, target.id);
  if (existing) {
    if (existing.status === "accepted") {
      return { error: "You're already friends with this person." };
    }
    if (existing.status === "blocked") {
      return { error: "Unable to send friend request." };
    }
    // Pending: same direction = duplicate; reverse = accept their request instead
    if (existing.requesterId === userId) {
      return { error: "Friend request already sent." };
    }
    await db
      .update(friendships)
      .set({ status: "accepted", updatedAt: new Date() })
      .where(eq(friendships.id, existing.id));
    revalidatePath("/friends");
    return {
      ok: true as const,
      targetId: target.id,
      accepted: true as const,
    };
  }

  try {
    await db.insert(friendships).values({
      requesterId: userId,
      addresseeId: target.id,
      status: "pending",
    });
  } catch {
    return { error: "Friend request already exists." };
  }

  revalidatePath("/friends");
  return { ok: true as const, targetId: target.id };
}

export async function respondFriendRequestAction(
  friendshipId: string,
  status: "accepted" | "blocked",
) {
  const userId = await requireUserId();
  const [row] = await db
    .select()
    .from(friendships)
    .where(and(eq(friendships.id, friendshipId), eq(friendships.addresseeId, userId)))
    .limit(1);
  if (!row) return { error: "Request not found" };

  await db
    .update(friendships)
    .set({ status, updatedAt: new Date() })
    .where(eq(friendships.id, friendshipId));

  revalidatePath("/friends");
  return { ok: true as const, requesterId: row.requesterId };
}

export async function removeFriendAction(friendshipId: string) {
  const userId = await requireUserId();
  const [row] = await db
    .select()
    .from(friendships)
    .where(eq(friendships.id, friendshipId))
    .limit(1);
  if (!row) return { error: "Not found" };
  if (row.requesterId !== userId && row.addresseeId !== userId) {
    return { error: "Forbidden" };
  }
  await db.delete(friendships).where(eq(friendships.id, friendshipId));
  revalidatePath("/friends");
  return { ok: true as const };
}

export async function createGroupAction(name: string) {
  const userId = await requireUserId();
  const trimmed = name.trim();
  if (!trimmed) return { error: "Name required" };

  const [g] = await db
    .insert(groups)
    .values({
      name: trimmed,
      ownerId: userId,
      inviteCode: randomInviteCode(),
    })
    .returning();

  await db.insert(groupMembers).values({
    groupId: g.id,
    userId,
    role: "owner",
  });

  revalidatePath("/friends");
  return { ok: true as const, group: g };
}

export async function joinGroupAction(inviteCode: string) {
  const userId = await requireUserId();
  const [g] = await db
    .select()
    .from(groups)
    .where(eq(groups.inviteCode, inviteCode.trim().toUpperCase()))
    .limit(1);
  if (!g) return { error: "Group not found" };

  try {
    await db.insert(groupMembers).values({
      groupId: g.id,
      userId,
      role: "member",
    });
  } catch {
    return { error: "Already a member" };
  }

  revalidatePath("/friends");
  return { ok: true as const, name: g.name };
}

export async function updateProfileAction(input: {
  display_name: string;
  hospital: string | null;
  unit: string | null;
  default_share_granularity: "full" | "busy_free";
  default_shift_type_id: string | null;
}) {
  const userId = await requireUserId();
  await db
    .update(users)
    .set({
      displayName: input.display_name,
      hospital: input.hospital,
      unit: input.unit,
      defaultShareGranularity: input.default_share_granularity,
      defaultShiftTypeId: input.default_shift_type_id,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId));
  await resyncAllShifts(userId);
  revalidatePath("/profile");
  revalidatePath("/home");
  revalidatePath("/schedule");
  return { ok: true as const };
}

export async function setTimezoneAction(timezone: string) {
  const userId = await requireUserId();
  if (!isValidTimeZone(timezone)) return { error: "Unknown timezone" };
  await db
    .update(users)
    .set({ timezone, updatedAt: new Date() })
    .where(eq(users.id, userId));
  await resyncAllShifts(userId);
  revalidatePath("/profile");
  return { ok: true as const };
}

export async function disconnectGoogleAction() {
  const userId = await requireUserId();
  await disconnectGoogle(userId);
  revalidatePath("/profile");
  return { ok: true as const };
}

export async function setHighContrastAction(enabled: boolean) {
  const userId = await requireUserId();
  await db
    .update(users)
    .set({ highContrast: enabled, updatedAt: new Date() })
    .where(eq(users.id, userId));
  revalidatePath("/", "layout");
  return { ok: true as const };
}

export async function setWeekStartsOnAction(weekStartsOn: "sunday" | "monday") {
  const userId = await requireUserId();
  await db
    .update(users)
    .set({ weekStartsOn, updatedAt: new Date() })
    .where(eq(users.id, userId));
  revalidatePath("/schedule");
  revalidatePath("/compare");
  revalidatePath("/schedule/upload");
  revalidatePath("/profile");
  return { ok: true as const };
}

export async function setFriendShareAction(
  friendId: string,
  granularity: ShareGranularity,
) {
  const userId = await requireUserId();
  const existing = await db.query.scheduleShares.findFirst({
    where: and(
      eq(scheduleShares.ownerId, userId),
      eq(scheduleShares.friendId, friendId),
    ),
  });

  if (existing) {
    await db
      .update(scheduleShares)
      .set({ granularity })
      .where(eq(scheduleShares.id, existing.id));
  } else {
    await db.insert(scheduleShares).values({
      ownerId: userId,
      friendId,
      granularity,
    });
  }
  revalidatePath("/profile");
  return { ok: true as const };
}

export async function saveColorPrefAction(shiftTypeId: string, color: string) {
  const userId = await requireUserId();
  const hex = color.trim();
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) {
    return { ok: false as const, error: "Invalid color" };
  }

  // Only system types or this user's own types — never another account's.
  const [type] = await db
    .select({ id: shiftTypes.id, userId: shiftTypes.userId, isSystem: shiftTypes.isSystem })
    .from(shiftTypes)
    .where(
      and(
        eq(shiftTypes.id, shiftTypeId),
        or(eq(shiftTypes.isSystem, true), eq(shiftTypes.userId, userId)),
      ),
    )
    .limit(1);
  if (!type) {
    return { ok: false as const, error: "Shift type not found" };
  }

  // Prefs are always scoped to (userId, shiftTypeId) — never write shared
  // shift_types.color so one account cannot change another user's palette.
  await db
    .insert(shiftColorPrefs)
    .values({ userId, shiftTypeId, color: hex })
    .onConflictDoUpdate({
      target: [shiftColorPrefs.userId, shiftColorPrefs.shiftTypeId],
      set: { color: hex },
    });

  revalidatePath("/profile");
  revalidatePath("/schedule");
  revalidatePath("/home");
  revalidatePath("/compare");
  return { ok: true as const };
}

export async function saveTimePrefAction(
  shiftTypeId: string,
  defaultStart: string | null,
  defaultEnd: string | null,
) {
  const userId = await requireUserId();
  const start = defaultStart?.trim() || null;
  const end = defaultEnd?.trim() || null;

  await db
    .insert(shiftTimePrefs)
    .values({
      userId,
      shiftTypeId,
      defaultStart: start,
      defaultEnd: end,
    })
    .onConflictDoUpdate({
      target: [shiftTimePrefs.userId, shiftTimePrefs.shiftTypeId],
      set: { defaultStart: start, defaultEnd: end },
    });

  await db
    .update(shiftTypes)
    .set({ defaultStart: start, defaultEnd: end })
    .where(and(eq(shiftTypes.id, shiftTypeId), eq(shiftTypes.userId, userId)));

  revalidatePath("/profile");
  revalidatePath("/schedule");
  return { ok: true as const };
}

export async function savePushSubscriptionAction(subscription: unknown) {
  const userId = await requireUserId();
  const next = subscription as { endpoint?: string } | null;
  if (!next?.endpoint) return { ok: false as const, error: "Invalid subscription" };

  const [current] = await db
    .select({ pushSubscription: users.pushSubscription })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const previous = current?.pushSubscription as { endpoint?: string } | null;
  const changed = previous?.endpoint !== next.endpoint;

  await db
    .update(users)
    .set({ pushSubscription: subscription as object, updatedAt: new Date() })
    .where(eq(users.id, userId));

  if (changed) {
    await sendSubscriptionConfirmation(next as webpush.PushSubscription);
  }
  return { ok: true as const };
}

async function sendSubscriptionConfirmation(subscription: webpush.PushSubscription) {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey || !subscription.endpoint) return;
  try {
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT ?? "mailto:hello@syncopals.app",
      publicKey,
      privateKey,
    );
    await webpush.sendNotification(
      subscription,
      JSON.stringify({
        title: "Notifications are on",
        body: "This home screen app will get Syncopals alerts.",
        url: "/home",
      }),
    );
  } catch {
    // The new subscription is already saved.
  }
}

export async function loadComparePeopleAction(
  targetUserIds: string[],
  from: string,
  to: string,
) {
  const viewerId = await requireUserId();
  return getComparePeopleForViewer(viewerId, targetUserIds, from, to);
}
