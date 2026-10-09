import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { shiftTypes, shifts, users } from "@/lib/db/schema";
import { decryptSecret, encryptSecret } from "@/lib/secret-box";
import { normalizeDateKey } from "@/lib/calendar";
import { assignmentLabel } from "@/lib/shift-assignment";

class GoogleRequestError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.app.created";
export const GOOGLE_OAUTH_SCOPES = `openid email ${CALENDAR_SCOPE}`;

const REVOKED_MESSAGE =
  "Google Calendar access was removed. Connect again to resume syncing.";
const UNAVAILABLE_MESSAGE =
  "Couldn't update Google Calendar. Your shifts are still saved in Syncopals.";

const STATE_COOKIE = "google_oauth_state";

export { STATE_COOKIE };

type GoogleEventBody = {
  summary: string;
  description?: string;
  start: { date: string } | { dateTime: string; timeZone: string };
  end: { date: string } | { dateTime: string; timeZone: string };
};

type ShiftRow = {
  id: string;
  date: string;
  startTime: string | null;
  endTime: string | null;
  note: string | null;
  assignment: string | null;
  googleEventId: string | null;
  label: string;
  isOff: boolean;
};

type Connection = {
  refreshToken: string;
  calendarId: string;
  timezone: string;
  hospital: string | null;
  unit: string | null;
};

export function googleConfigured() {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID &&
      process.env.GOOGLE_CLIENT_SECRET &&
      process.env.AUTH_URL,
  );
}

export function isValidTimeZone(timeZone: string) {
  try {
    Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function googleRedirectUri() {
  const base = process.env.AUTH_URL?.replace(/\/$/, "");
  if (!base) throw new Error("AUTH_URL is not set");
  return `${base}/api/google/callback`;
}

export function googleAuthUrl(state: string) {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID ?? "",
    redirect_uri: googleRedirectUri(),
    response_type: "code",
    scope: GOOGLE_OAUTH_SCOPES,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

export async function exchangeGoogleCode(code: string) {
  const body = new URLSearchParams({
    code,
    client_id: process.env.GOOGLE_CLIENT_ID ?? "",
    client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    redirect_uri: googleRedirectUri(),
    grant_type: "authorization_code",
  });
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const json = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    id_token?: string;
    error?: string;
  };
  if (!res.ok || !json.access_token) {
    return { error: json.error ?? "token_exchange_failed" } as const;
  }
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token ?? null,
    email: json.id_token ? emailFromIdToken(json.id_token) : null,
  } as const;
}

function emailFromIdToken(idToken: string) {
  const payload = idToken.split(".")[1];
  if (!payload) return null;
  try {
    const json = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      email?: unknown;
    };
    return typeof json.email === "string" ? json.email : null;
  } catch {
    return null;
  }
}

export function buildGoogleEvent(input: {
  date: string;
  startTime: string | null;
  endTime: string | null;
  note: string | null;
  assignment: string | null;
  label: string;
  timezone: string;
  hospital: string | null;
  unit: string | null;
}): GoogleEventBody {
  const role = assignmentLabel(input.assignment);
  const summary = role ? `${input.label} · ${role}` : input.label;
  const description = eventDescription(input.note, input.hospital, input.unit);
  const startClock = clock(input.startTime);
  const endClock = clock(input.endTime);
  const base = description ? { summary, description } : { summary };

  if (!startClock || !endClock) {
    return {
      ...base,
      start: { date: input.date },
      end: { date: addDays(input.date, 1) },
    };
  }

  const endDate = endClock <= startClock ? addDays(input.date, 1) : input.date;
  return {
    ...base,
    start: { dateTime: `${input.date}T${startClock}`, timeZone: input.timezone },
    end: { dateTime: `${endDate}T${endClock}`, timeZone: input.timezone },
  };
}

function eventDescription(
  note: string | null,
  hospital: string | null,
  unit: string | null,
) {
  const lines: string[] = [];
  if (note?.trim()) lines.push(note.trim());
  const place = [hospital, unit].filter((part) => part?.trim()).join(" · ");
  if (place) lines.push(place);
  return lines.length > 0 ? lines.join("\n\n") : undefined;
}

function clock(value: string | null) {
  if (!value) return null;
  const match = value.match(/^(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!match) return null;
  return `${match[1]}:${match[2]}:${match[3] ?? "00"}`;
}

function addDays(date: string, days: number) {
  const [year, month, day] = date.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + days));
  const y = next.getUTCFullYear();
  const m = String(next.getUTCMonth() + 1).padStart(2, "0");
  const d = String(next.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

async function refreshAccessToken(refreshToken: string) {
  const body = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID ?? "",
    client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const json = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    error?: string;
  };
  if (!res.ok || !json.access_token) {
    return {
      ok: false as const,
      revoked: json.error === "invalid_grant",
    };
  }
  return { ok: true as const, accessToken: json.access_token };
}

async function loadConnection(userId: string): Promise<Connection | null> {
  const [user] = await db
    .select({
      refresh: users.googleRefreshToken,
      calendarId: users.googleCalendarId,
      timezone: users.timezone,
      hospital: users.hospital,
      unit: users.unit,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user?.refresh || !user.calendarId || !user.timezone) return null;
  try {
    return {
      refreshToken: decryptSecret(user.refresh),
      calendarId: user.calendarId,
      timezone: user.timezone,
      hospital: user.hospital,
      unit: user.unit,
    };
  } catch {
    await setSyncError(userId, UNAVAILABLE_MESSAGE);
    return null;
  }
}

async function setSyncError(userId: string, message: string) {
  await db
    .update(users)
    .set({ googleSyncError: message, updatedAt: new Date() })
    .where(eq(users.id, userId));
}

async function clearSyncError(userId: string) {
  await db
    .update(users)
    .set({ googleSyncError: null, updatedAt: new Date() })
    .where(eq(users.id, userId));
}

async function googleJson(
  accessToken: string,
  url: string,
  init?: RequestInit,
) {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const text = await res.text();
  let json: { id?: string; error?: { status?: string } } = {};
  if (text) {
    try {
      json = JSON.parse(text) as { id?: string; error?: { status?: string } };
    } catch {
      json = {};
    }
  }
  return { res, json };
}

function calendarUrl(calendarId: string, eventId?: string) {
  const base = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}`;
  if (!eventId) return base;
  return `${base}/events/${encodeURIComponent(eventId)}`;
}

async function insertEvent(accessToken: string, calendarId: string, body: GoogleEventBody) {
  const { res, json } = await googleJson(accessToken, `${calendarUrl(calendarId)}/events`, {
    method: "POST",
    body: JSON.stringify(body),
  });
  if (!res.ok || !json.id) {
    throw new GoogleRequestError(res.status, json.error?.status ?? `insert_${res.status}`);
  }
  return json.id;
}

async function patchEvent(
  accessToken: string,
  calendarId: string,
  eventId: string,
  body: GoogleEventBody,
) {
  const { res, json } = await googleJson(accessToken, calendarUrl(calendarId, eventId), {
    method: "PATCH",
    body: JSON.stringify(body),
  });
  if (res.status === 404 || res.status === 410) return false;
  if (!res.ok) throw new GoogleRequestError(res.status, json.error?.status ?? `patch_${res.status}`);
  return true;
}

async function deleteEvent(accessToken: string, calendarId: string, eventId: string) {
  const res = await fetch(calendarUrl(calendarId, eventId), {
    method: "DELETE",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 404 || res.status === 410 || res.ok) return;
  throw new GoogleRequestError(res.status, `delete_${res.status}`);
}

async function loadShift(userId: string, shiftId: string): Promise<ShiftRow | null> {
  const [row] = await db
    .select({
      id: shifts.id,
      date: shifts.date,
      startTime: shifts.startTime,
      endTime: shifts.endTime,
      note: shifts.note,
      assignment: shifts.assignment,
      googleEventId: shifts.googleEventId,
      label: shiftTypes.label,
      isOff: shiftTypes.isOff,
    })
    .from(shifts)
    .innerJoin(shiftTypes, eq(shifts.shiftTypeId, shiftTypes.id))
    .where(and(eq(shifts.id, shiftId), eq(shifts.userId, userId)))
    .limit(1);
  return row ?? null;
}

async function pushShift(accessToken: string, connection: Connection, shift: ShiftRow) {
  if (shift.isOff) {
    if (!shift.googleEventId) return;
    await deleteEvent(accessToken, connection.calendarId, shift.googleEventId);
    await db.update(shifts).set({ googleEventId: null }).where(eq(shifts.id, shift.id));
    return;
  }

  const body = buildGoogleEvent({
    date: normalizeDateKey(shift.date),
    startTime: shift.startTime,
    endTime: shift.endTime,
    note: shift.note,
    assignment: shift.assignment,
    label: shift.label,
    timezone: connection.timezone,
    hospital: connection.hospital,
    unit: connection.unit,
  });

  if (shift.googleEventId) {
    const updated = await patchEvent(
      accessToken,
      connection.calendarId,
      shift.googleEventId,
      body,
    );
    if (updated) return;
  }

  const eventId = await insertEvent(accessToken, connection.calendarId, body);
  await db.update(shifts).set({ googleEventId: eventId }).where(eq(shifts.id, shift.id));
}

const renamedCalendars = new Set<string>();

async function ensureCalendarName(accessToken: string, calendarId: string) {
  if (renamedCalendars.has(calendarId)) return;
  renamedCalendars.add(calendarId);
  try {
    const current = await googleJson(accessToken, calendarUrl(calendarId));
    const summary = (current.json as { summary?: string }).summary;
    if (!current.res.ok || summary === "Syncopals") return;
    await googleJson(accessToken, calendarUrl(calendarId), {
      method: "PATCH",
      body: JSON.stringify({ summary: "Syncopals" }),
    });
  } catch {
    renamedCalendars.delete(calendarId);
  }
}

async function withAccess(
  userId: string,
  run: (accessToken: string, connection: Connection) => Promise<void>,
) {
  const connection = await loadConnection(userId);
  if (!connection) return;
  const access = await refreshAccessToken(connection.refreshToken);
  if (!access.ok) {
    await setSyncError(userId, access.revoked ? REVOKED_MESSAGE : UNAVAILABLE_MESSAGE);
    return;
  }
  try {
    await ensureCalendarName(access.accessToken, connection.calendarId);
    await run(access.accessToken, connection);
    await clearSyncError(userId);
  } catch (err) {
    const revoked = err instanceof GoogleRequestError && err.status === 401;
    await setSyncError(userId, revoked ? REVOKED_MESSAGE : UNAVAILABLE_MESSAGE);
  }
}

export async function syncShiftById(userId: string, shiftId: string) {
  await withAccess(userId, async (accessToken, connection) => {
    const shift = await loadShift(userId, shiftId);
    if (!shift) return;
    await pushShift(accessToken, connection, shift);
  });
}

export async function removeGoogleEvent(userId: string, eventId: string | null) {
  if (!eventId) return;
  await withAccess(userId, async (accessToken, connection) => {
    await deleteEvent(accessToken, connection.calendarId, eventId);
  });
}

async function runEach(tasks: Array<() => Promise<void>>) {
  let failed = false;
  for (const task of tasks) {
    try {
      await task();
    } catch (err) {
      if (err instanceof GoogleRequestError && err.status === 401) throw err;
      failed = true;
    }
  }
  if (failed) throw new Error("google_sync_partial");
}

export async function syncReplacedMonth(
  userId: string,
  oldEventIds: string[],
  newShiftIds: string[],
) {
  await withAccess(userId, async (accessToken, connection) => {
    await runEach([
      ...oldEventIds.map(
        (eventId) => () => deleteEvent(accessToken, connection.calendarId, eventId),
      ),
      ...newShiftIds.map((shiftId) => async () => {
        const shift = await loadShift(userId, shiftId);
        if (shift) await pushShift(accessToken, connection, shift);
      }),
    ]);
  });
}

async function listWorkingShifts(userId: string) {
  return db
    .select({
      id: shifts.id,
      date: shifts.date,
      startTime: shifts.startTime,
      endTime: shifts.endTime,
      note: shifts.note,
      assignment: shifts.assignment,
      googleEventId: shifts.googleEventId,
      label: shiftTypes.label,
      isOff: shiftTypes.isOff,
    })
    .from(shifts)
    .innerJoin(shiftTypes, eq(shifts.shiftTypeId, shiftTypes.id))
    .where(eq(shifts.userId, userId));
}

export async function resyncAllShifts(userId: string) {
  await withAccess(userId, async (accessToken, connection) => {
    const rows = await listWorkingShifts(userId);
    await runEach(rows.map((shift) => () => pushShift(accessToken, connection, shift)));
  });
}

export async function createSyncopalsCalendar(accessToken: string, timeZone: string) {
  const { res, json } = await googleJson(
    accessToken,
    "https://www.googleapis.com/calendar/v3/calendars",
    {
      method: "POST",
      body: JSON.stringify({ summary: "Syncopals", timeZone }),
    },
  );
  if (!res.ok || !json.id) {
    throw new Error(json.error?.status ?? `calendar_${res.status}`);
  }
  return json.id;
}

async function calendarExists(accessToken: string, calendarId: string) {
  const res = await fetch(calendarUrl(calendarId), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return res.ok;
}

export async function finishGoogleConnect(input: {
  userId: string;
  accessToken: string;
  refreshToken: string;
  email: string | null;
}) {
  const [user] = await db
    .select({
      timezone: users.timezone,
      calendarId: users.googleCalendarId,
    })
    .from(users)
    .where(eq(users.id, input.userId))
    .limit(1);
  if (!user?.timezone || !isValidTimeZone(user.timezone)) {
    return { error: "timezone" as const };
  }

  let calendarId = user.calendarId;
  const reusable = Boolean(
    calendarId && (await calendarExists(input.accessToken, calendarId)),
  );
  if (!reusable) {
    calendarId = await createSyncopalsCalendar(input.accessToken, user.timezone);
  }

  await db.transaction(async (tx) => {
    if (!reusable) {
      await tx
        .update(shifts)
        .set({ googleEventId: null })
        .where(eq(shifts.userId, input.userId));
    }
    await tx
      .update(users)
      .set({
        googleRefreshToken: encryptSecret(input.refreshToken),
        googleCalendarId: calendarId,
        googleAccountEmail: input.email,
        googleSyncError: null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, input.userId));
  });

  await resyncAllShifts(input.userId);
  return { ok: true as const };
}

export async function disconnectGoogle(userId: string) {
  const [user] = await db
    .select({
      refresh: users.googleRefreshToken,
      calendarId: users.googleCalendarId,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (user?.refresh && user.calendarId) {
    try {
      const refreshToken = decryptSecret(user.refresh);
      const access = await refreshAccessToken(refreshToken);
      if (access.ok) {
        await fetch(calendarUrl(user.calendarId), {
          method: "DELETE",
          headers: { Authorization: `Bearer ${access.accessToken}` },
        });
      }
    } catch {
      // Local disconnect still proceeds if Google is unreachable.
    }
  }

  await db
    .update(users)
    .set({
      googleRefreshToken: null,
      googleCalendarId: null,
      googleAccountEmail: null,
      googleSyncError: null,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId));
  await db.update(shifts).set({ googleEventId: null }).where(eq(shifts.userId, userId));
}
