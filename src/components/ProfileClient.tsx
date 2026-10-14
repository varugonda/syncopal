"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Accessibility, Bell, Calendar, Check, ChevronDown, Inbox, LogOut, Pencil, Smartphone } from "lucide-react";
import {
  disconnectGoogleAction,
  saveColorPrefAction,
  savePushSubscriptionAction,
  saveTimePrefAction,
  setFriendShareAction,
  setHighContrastAction,
  setTimezoneAction,
  signOutAction,
  updateProfileAction,
} from "@/lib/actions";
import { TimeInput } from "@/components/TimeInput";
import { installedPushView, type LocalPush } from "@/lib/installed-push";
import { readInstalledPush, subscribeThisInstall } from "@/lib/push-client";
import type { Profile, ScheduleShare, ShiftType } from "@/lib/types";

type FriendOpt = { id: string; display_name: string };
type TimePref = { default_start: string | null; default_end: string | null };

const COMMON_TIMEZONES = [
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Phoenix",
  "America/Los_Angeles",
  "America/Anchorage",
  "Pacific/Honolulu",
  "America/Puerto_Rico",
  "UTC",
];

function timezoneChoices(selected: string) {
  const detected =
    typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "";
  const list = [...COMMON_TIMEZONES];
  for (const extra of [detected, selected]) {
    if (extra && !list.includes(extra)) list.unshift(extra);
  }
  return list;
}

function isProfileFilled(p: Profile) {
  return Boolean(p.display_name.trim());
}

function shareLabel(granularity: Profile["default_share_granularity"]) {
  return granularity === "busy_free" ? "Busy / free only" : "Full details";
}

export function ProfileClient({
  profile: initial,
  shiftTypes,
  friends,
  shares: initialShares,
  colorPrefs: initialColors,
  googleNotice = null,
  googleNoticeOk = false,
  showFeedbackInbox = false,
}: {
  profile: Profile;
  shiftTypes: ShiftType[];
  friends: FriendOpt[];
  shares: ScheduleShare[];
  colorPrefs: Record<string, string>;
  googleNotice?: string | null;
  googleNoticeOk?: boolean;
  showFeedbackInbox?: boolean;
}) {
  const router = useRouter();
  const [profile, setProfile] = useState(initial);
  const [shares, setShares] = useState(initialShares);
  const [colors, setColors] = useState(initialColors);
  const [times, setTimes] = useState<Record<string, TimePref>>(() => {
    const initialTimes: Record<string, TimePref> = {};
    for (const t of shiftTypes) {
      initialTimes[t.id] = {
        default_start: t.default_start,
        default_end: t.default_end,
      };
    }
    return initialTimes;
  });
  const [saving, setSaving] = useState(false);
  const [savingTimes, setSavingTimes] = useState(false);
  const [colorsOpen, setColorsOpen] = useState(false);
  const [timesOpen, setTimesOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [a11yOpen, setA11yOpen] = useState(false);
  const [highContrast, setHighContrast] = useState(initial.high_contrast);
  const [savingContrast, setSavingContrast] = useState(false);
  const [editingProfile, setEditingProfile] = useState(() => !isProfileFilled(initial));
  const [message, setMessage] = useState<string | null>(null);
  const [deferredPrompt, setDeferredPrompt] = useState<{
    prompt: () => Promise<void>;
  } | null>(null);
  const [localPush, setLocalPush] = useState<LocalPush>("pending");
  const [pushStatus, setPushStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [pushSaving, setPushSaving] = useState(false);
  const [timezone, setTimezone] = useState(initial.timezone ?? "");
  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [savingTimezone, setSavingTimezone] = useState(false);
  const [calendarStatus, setCalendarStatus] = useState<string | null>(null);

  useEffect(() => {
    setProfile(initial);
    setHighContrast(initial.high_contrast);
    document.documentElement.dataset.contrast = initial.high_contrast ? "high" : "";
    if (!isProfileFilled(initial)) setEditingProfile(true);
    if (initial.timezone) setTimezone(initial.timezone);
  }, [initial]);

  useEffect(() => {
    if (timezone) return;
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (detected) setTimezone(detected);
  }, [timezone]);

  useEffect(() => {
    setShares(initialShares);
  }, [initialShares]);

  useEffect(() => {
    setColors(initialColors);
  }, [initialColors]);

  useEffect(() => {
    const next: Record<string, TimePref> = {};
    for (const t of shiftTypes) {
      next[t.id] = {
        default_start: t.default_start,
        default_end: t.default_end,
      };
    }
    setTimes(next);
  }, [shiftTypes]);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as unknown as { prompt: () => Promise<void> });
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  async function saveProfile() {
    setSaving(true);
    setMessage(null);
    await updateProfileAction({
      display_name: profile.display_name,
      hospital: profile.hospital,
      unit: profile.unit,
      default_share_granularity: profile.default_share_granularity,
      default_shift_type_id: profile.default_shift_type_id,
    });
    setSaving(false);
    setMessage("Profile saved");
    if (isProfileFilled(profile)) setEditingProfile(false);
    router.refresh();
  }

  function cancelProfileEdit() {
    setProfile(initial);
    setEditingProfile(false);
    setMessage(null);
  }

  async function setFriendShare(friendId: string, granularity: ScheduleShare["granularity"]) {
    await setFriendShareAction(friendId, granularity);
    setShares((prev) => {
      const rest = prev.filter((s) => s.friend_id !== friendId);
      return [
        ...rest,
        {
          id: `local-${friendId}`,
          owner_id: profile.id,
          friend_id: friendId,
          group_id: null,
          granularity,
        },
      ];
    });
    setMessage("Privacy updated");
  }

  async function saveColor(shiftTypeId: string, color: string) {
    setColors((c) => ({ ...c, [shiftTypeId]: color }));
    await saveColorPrefAction(shiftTypeId, color);
  }

  async function saveTimes() {
    setSavingTimes(true);
    setMessage(null);
    const editable = shiftTypes.filter(
      (t) => !t.is_off && (t.is_system || t.user_id === profile.id),
    );
    await Promise.all(
      editable.map((t) => {
        const pref = times[t.id];
        return saveTimePrefAction(
          t.id,
          pref?.default_start ?? null,
          pref?.default_end ?? null,
        );
      }),
    );
    setSavingTimes(false);
    setMessage("Default shift times saved");
    router.refresh();
  }

  function setTimeField(
    shiftTypeId: string,
    field: "default_start" | "default_end",
    value: string,
  ) {
    setTimes((prev) => ({
      ...prev,
      [shiftTypeId]: {
        default_start: prev[shiftTypeId]?.default_start ?? null,
        default_end: prev[shiftTypeId]?.default_end ?? null,
        [field]: value || null,
      },
    }));
  }

  async function toggleHighContrast() {
    const next = !highContrast;
    setHighContrast(next);
    document.documentElement.dataset.contrast = next ? "high" : "";
    setSavingContrast(true);
    setMessage(null);
    try {
      await setHighContrastAction(next);
      router.refresh();
    } catch (err) {
      setHighContrast(!next);
      document.documentElement.dataset.contrast = !next ? "high" : "";
      setMessage(err instanceof Error ? err.message : "Could not save high contrast");
    } finally {
      setSavingContrast(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const found = await readInstalledPush();
      if (cancelled) return;
      setLocalPush(found.state);
      if (found.subscription) {
        await savePushSubscriptionAction(found.subscription.toJSON());
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function enablePush(fresh: boolean) {
    try {
      setPushSaving(true);
      setPushStatus(null);
      const saved = await subscribeThisInstall({ fresh });
      const result = await savePushSubscriptionAction(saved);
      if (!result.ok) {
        setPushStatus({ ok: false, text: result.error });
        return;
      }
      setProfile((current) => ({ ...current, push_subscription: saved }));
      setLocalPush("subscribed");
      setPushStatus({ ok: true, text: "This phone is registered." });
      router.refresh();
    } catch (err) {
      setPushStatus({
        ok: false,
        text: err instanceof Error ? err.message : "Push failed",
      });
    } finally {
      setPushSaving(false);
    }
  }

  const pushView = installedPushView(localPush, Boolean(initial.push_subscription));

  return (
    <div style={{ display: "grid", gap: "1.1rem" }}>
      <header>
        <h1 className="brand-mark" style={{ margin: 0, fontSize: "2rem" }}>
          Profile
        </h1>
        <p style={{ margin: "0.35rem 0 0", color: "var(--ink-muted)" }}>
          Privacy, accessibility, defaults, calendar, and notifications.
        </p>
      </header>

      <div className="panel" style={{ padding: "1rem", display: "grid", gap: "0.75rem" }}>
        {!editingProfile && isProfileFilled(profile) ? (
          <>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                gap: "0.75rem",
              }}
            >
              <div style={{ display: "grid", gap: "0.35rem", minWidth: 0 }}>
                <strong style={{ fontSize: "1.15rem" }}>{profile.display_name}</strong>
                {(profile.hospital?.trim() || profile.unit?.trim()) && (
                  <p style={{ margin: 0, color: "var(--ink-muted)" }}>
                    {[profile.hospital, profile.unit].filter((v) => v?.trim()).join(" · ")}
                  </p>
                )}
                <p style={{ margin: 0, color: "var(--ink-muted)", fontSize: "0.85rem" }}>
                  Share: {shareLabel(profile.default_share_granularity)}
                  {(() => {
                    const t =
                      shiftTypes.find((s) => s.id === profile.default_shift_type_id) ??
                      shiftTypes.find((s) => s.key === "day");
                    return t ? ` · Default: ${t.label}` : "";
                  })()}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: "0.45rem 0.7rem", flexShrink: 0 }}
                onClick={() => setEditingProfile(true)}
              >
                <Pencil size={16} style={{ marginRight: 6, verticalAlign: "middle" }} />
                Edit
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="field">
              <label htmlFor="dn">Display name</label>
              <input
                id="dn"
                value={profile.display_name}
                onChange={(e) => setProfile({ ...profile, display_name: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="hospital">Hospital</label>
              <input
                id="hospital"
                value={profile.hospital ?? ""}
                onChange={(e) => setProfile({ ...profile, hospital: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="unit">Unit</label>
              <input
                id="unit"
                value={profile.unit ?? ""}
                onChange={(e) => setProfile({ ...profile, unit: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="gran">Default share with friends</label>
              <select
                id="gran"
                value={profile.default_share_granularity}
                onChange={(e) =>
                  setProfile({
                    ...profile,
                    default_share_granularity: e.target.value as Profile["default_share_granularity"],
                  })
                }
              >
                <option value="full">Full details (times + type)</option>
                <option value="busy_free">Busy / free only</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="default-shift-type">Default shift type</label>
              <select
                id="default-shift-type"
                value={
                  profile.default_shift_type_id ??
                  shiftTypes.find((t) => t.key === "day")?.id ??
                  ""
                }
                onChange={(e) =>
                  setProfile({
                    ...profile,
                    default_shift_type_id: e.target.value || null,
                  })
                }
              >
                {shiftTypes
                  .filter((t) => t.is_system || t.user_id === profile.id)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
              </select>
              <span style={{ fontSize: "0.8rem", color: "var(--ink-muted)" }}>
                Used when you tap an empty day on your schedule.
              </span>
            </div>
            <div style={{ display: "flex", gap: "0.55rem", flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-primary"
                disabled={saving}
                onClick={() => void saveProfile()}
              >
                {saving ? "Saving…" : "Save profile"}
              </button>
              {isProfileFilled(initial) && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={saving}
                  onClick={cancelProfileEdit}
                >
                  Cancel
                </button>
              )}
            </div>
          </>
        )}
      </div>

      <div className="panel" style={{ padding: "1rem", display: "grid", gap: "0.75rem" }}>
        <button
          type="button"
          onClick={() => setPrivacyOpen((open) => !open)}
          aria-expanded={privacyOpen}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.75rem",
            width: "100%",
            margin: 0,
            padding: 0,
            border: "none",
            background: "transparent",
            color: "inherit",
            cursor: "pointer",
            textAlign: "left",
          }}
        >
          <h2 style={{ margin: 0, fontSize: "1rem" }}>Per-friend privacy</h2>
          <ChevronDown
            size={20}
            style={{
              flexShrink: 0,
              color: "var(--ink-muted)",
              transform: privacyOpen ? "rotate(180deg)" : "none",
              transition: "transform 0.15s ease",
            }}
          />
        </button>
        {privacyOpen && (
          <>
            {friends.length === 0 && (
              <p style={{ margin: 0, color: "var(--ink-muted)" }}>No friends yet.</p>
            )}
            {friends.map((f) => {
              const current =
                shares.find((s) => s.friend_id === f.id)?.granularity ??
                profile.default_share_granularity;
              return (
                <div key={f.id} style={{ display: "grid", gap: "0.35rem" }}>
                  <strong>{f.display_name}</strong>
                  <select
                    value={current}
                    onChange={(e) =>
                      setFriendShare(f.id, e.target.value as ScheduleShare["granularity"])
                    }
                  >
                    <option value="full">Full details</option>
                    <option value="busy_free">Busy / free</option>
                    <option value="hidden">Hidden</option>
                  </select>
                </div>
              );
            })}
          </>
        )}
      </div>

      <div className="panel" style={{ padding: "1rem", display: "grid", gap: "0.75rem" }}>
        <button
          type="button"
          onClick={() => setColorsOpen((open) => !open)}
          aria-expanded={colorsOpen}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.75rem",
            width: "100%",
            margin: 0,
            padding: 0,
            border: "none",
            background: "transparent",
            color: "inherit",
            cursor: "pointer",
            textAlign: "left",
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: "1rem" }}>Screenshot color recognition</h2>
            <p style={{ margin: "0.35rem 0 0", color: "var(--ink-muted)", fontSize: "0.9rem" }}>
              Match each shift type to the chip color on your schedule screenshots so uploads classify days correctly.
            </p>
          </div>
          <ChevronDown
            size={20}
            style={{
              flexShrink: 0,
              color: "var(--ink-muted)",
              transform: colorsOpen ? "rotate(180deg)" : "none",
              transition: "transform 0.15s ease",
            }}
          />
        </button>
        {colorsOpen &&
          shiftTypes
            .filter((t) => !t.is_off && (t.is_system || t.user_id === profile.id))
            .map((t) => (
              <label
                key={t.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span>{t.label}</span>
                <input
                  type="color"
                  value={colors[t.id] ?? t.color}
                  onChange={(e) => saveColor(t.id, e.target.value)}
                />
              </label>
            ))}
      </div>

      <div className="panel" style={{ padding: "1rem", display: "grid", gap: "0.75rem" }}>
        <button
          type="button"
          onClick={() => setTimesOpen((open) => !open)}
          aria-expanded={timesOpen}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.75rem",
            width: "100%",
            margin: 0,
            padding: 0,
            border: "none",
            background: "transparent",
            color: "inherit",
            cursor: "pointer",
            textAlign: "left",
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: "1rem" }}>Default shift times</h2>
            <p style={{ margin: "0.35rem 0 0", color: "var(--ink-muted)", fontSize: "0.9rem" }}>
              Used when you pick a shift type or upload a schedule.
            </p>
          </div>
          <ChevronDown
            size={20}
            style={{
              flexShrink: 0,
              color: "var(--ink-muted)",
              transform: timesOpen ? "rotate(180deg)" : "none",
              transition: "transform 0.15s ease",
            }}
          />
        </button>
        {timesOpen && (
          <>
            {shiftTypes
              .filter((t) => !t.is_off && (t.is_system || t.user_id === profile.id))
              .map((t) => (
                <div key={t.id} className="time-pref-row">
                  <strong style={{ fontSize: "0.95rem" }}>{t.label}</strong>
                  <div className="time-pref-row__times">
                    <div className="field" style={{ gap: "0.2rem" }}>
                      <span className="time-pref-label">Start</span>
                      <TimeInput
                        aria-label={`${t.label} start`}
                        value={times[t.id]?.default_start ?? ""}
                        onChange={(value) => setTimeField(t.id, "default_start", value)}
                      />
                    </div>
                    <div className="field" style={{ gap: "0.2rem" }}>
                      <span className="time-pref-label">End</span>
                      <TimeInput
                        aria-label={`${t.label} end`}
                        value={times[t.id]?.default_end ?? ""}
                        onChange={(value) => setTimeField(t.id, "default_end", value)}
                      />
                    </div>
                  </div>
                </div>
              ))}
            <button
              type="button"
              className="btn btn-primary"
              disabled={savingTimes}
              onClick={saveTimes}
            >
              {savingTimes ? "Saving…" : "Save default times"}
            </button>
          </>
        )}
      </div>

      <div className="panel" style={{ padding: "1rem", display: "grid", gap: "0.65rem" }}>
        <h2 style={{ margin: 0, fontSize: "1rem", display: "flex", gap: 8, alignItems: "center" }}>
          <Smartphone size={18} /> Install app
        </h2>
        <p style={{ margin: 0, color: "var(--ink-muted)", fontSize: "0.9rem" }}>
          Add Syncopals to your home screen for a full-screen mobile experience.
        </p>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={!deferredPrompt}
          onClick={async () => {
            if (!deferredPrompt) return;
            await deferredPrompt.prompt();
            setDeferredPrompt(null);
          }}
        >
          {deferredPrompt ? "Install Syncopals" : "Use browser Share → Add to Home Screen"}
        </button>
      </div>

      <div className="panel" style={{ padding: "1rem", display: "grid", gap: "0.65rem" }}>
        <h2 style={{ margin: 0, fontSize: "1rem", display: "flex", gap: 8, alignItems: "center" }}>
          <Calendar size={18} /> Google Calendar
        </h2>
        <p style={{ margin: 0, color: "var(--ink-muted)", fontSize: "0.9rem" }}>
          Working shifts show up on a Syncopals calendar in your Google account. Days off stay off it.
        </p>
        <div className="field">
          <label htmlFor="timezone">Timezone</label>
          <select
            id="timezone"
            value={timezone}
            disabled={savingTimezone || connecting}
            onChange={(e) => {
              const next = e.target.value;
              setTimezone(next);
              if (!profile.google_connected) return;
              setSavingTimezone(true);
              setCalendarStatus(null);
              void setTimezoneAction(next).then((result) => {
                setSavingTimezone(false);
                if (result && "error" in result && result.error) {
                  setCalendarStatus(result.error);
                  return;
                }
                setCalendarStatus("Timezone saved. Google Calendar is updating.");
                router.refresh();
              });
            }}
          >
            {timezoneChoices(timezone).map((zone) => (
              <option key={zone} value={zone}>
                {zone.replace(/_/g, " ")}
              </option>
            ))}
          </select>
        </div>
        {profile.google_connected ? (
          <>
            <p style={{ margin: 0 }}>
              Connected{profile.google_account_email ? ` as ${profile.google_account_email}` : ""}.
            </p>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={disconnecting}
              onClick={() => {
                setDisconnecting(true);
                void disconnectGoogleAction().then(() => {
                  setDisconnecting(false);
                  router.refresh();
                });
              }}
            >
              {disconnecting ? "Disconnecting…" : "Disconnect"}
            </button>
          </>
        ) : (
          <button
            type="button"
            className="btn btn-primary"
            disabled={connecting || !timezone}
            onClick={() => {
              setConnecting(true);
              setCalendarStatus(null);
              void setTimezoneAction(timezone).then((result) => {
                if (result && "error" in result && result.error) {
                  setConnecting(false);
                  setCalendarStatus(result.error);
                  return;
                }
                window.location.href = "/api/google/connect";
              });
            }}
          >
            {connecting ? "Connecting…" : "Connect Google Calendar"}
          </button>
        )}
        {savingTimezone && (
          <p style={{ margin: 0, color: "var(--ink-muted)", fontSize: "0.9rem" }}>
            Updating Google Calendar…
          </p>
        )}
        {profile.google_sync_error && (
          <p style={{ margin: 0, color: "var(--danger)", fontSize: "0.9rem" }}>
            {profile.google_sync_error}
          </p>
        )}
        {calendarStatus && (
          <p style={{ margin: 0, color: "var(--teal)", fontSize: "0.9rem" }}>{calendarStatus}</p>
        )}
        {googleNotice && (
          <p
            style={{
              margin: 0,
              color: googleNoticeOk ? "var(--teal)" : "var(--danger)",
              fontSize: "0.9rem",
            }}
          >
            {googleNotice}
          </p>
        )}
      </div>

      <div className="panel" style={{ padding: "1rem", display: "grid", gap: "0.65rem" }}>
        <h2 style={{ margin: 0, fontSize: "1rem", display: "flex", gap: 8, alignItems: "center" }}>
          <Bell size={18} /> Notifications
        </h2>
        {pushView.checking ? (
          <p style={{ margin: 0, color: "var(--ink-muted)" }}>Checking this install…</p>
        ) : pushView.enabled ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.75rem",
              padding: "0.85rem 0.9rem",
              borderRadius: 12,
              border: "1px solid var(--teal)",
              background: "rgba(46,196,182,0.14)",
            }}
          >
            <Check size={18} color="var(--teal)" aria-hidden />
            <span style={{ display: "grid", gap: "0.15rem" }}>
              <strong style={{ fontSize: "0.95rem" }}>Notifications are on</strong>
              <span style={{ fontSize: "0.8rem", color: "var(--ink-muted)" }}>
                This home screen app will get friend requests and feedback.
              </span>
            </span>
          </div>
        ) : (
          <>
            {pushView.needsReenable && (
              <p style={{ margin: 0, color: "var(--ink-muted)" }}>
                This home screen app isn&apos;t registered. An older install still has the
                previous notification.
              </p>
            )}
            <button
              type="button"
              className="btn btn-secondary"
              disabled={pushSaving}
              onClick={() => void enablePush(pushView.needsReenable)}
            >
              {pushSaving
                ? "Registering…"
                : pushView.needsReenable
                  ? "Re-enable notifications"
                  : "Enable push notifications"}
            </button>
          </>
        )}
        {pushView.enabled && (
          <button
            type="button"
            disabled={pushSaving}
            onClick={() => void enablePush(true)}
            style={{
              margin: 0,
              padding: 0,
              border: "none",
              background: "transparent",
              color: "var(--accent-soft)",
              fontSize: "0.85rem",
              fontWeight: 600,
              cursor: "pointer",
              width: "fit-content",
            }}
          >
            {pushSaving ? "Registering…" : "Re-enable on this phone"}
          </button>
        )}
        {pushStatus && (
          <p
            style={{
              margin: 0,
              color: pushStatus.ok ? "var(--teal)" : "var(--danger)",
              fontSize: "0.9rem",
            }}
          >
            {pushStatus.text}
          </p>
        )}
      </div>

      <div className="panel" style={{ padding: "1rem", display: "grid", gap: "0.75rem" }}>
        <button
          type="button"
          onClick={() => setA11yOpen((open) => !open)}
          aria-expanded={a11yOpen}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.75rem",
            width: "100%",
            margin: 0,
            padding: 0,
            border: "none",
            background: "transparent",
            color: "inherit",
            cursor: "pointer",
            textAlign: "left",
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: "1rem", display: "flex", gap: 8, alignItems: "center" }}>
              <Accessibility size={18} aria-hidden /> Accessibility
            </h2>
            <p style={{ margin: "0.35rem 0 0", color: "var(--ink-muted)", fontSize: "0.9rem" }}>
              Display options for easier reading.
            </p>
          </div>
          <ChevronDown
            size={20}
            style={{
              flexShrink: 0,
              color: "var(--ink-muted)",
              transform: a11yOpen ? "rotate(180deg)" : "none",
              transition: "transform 0.15s ease",
            }}
          />
        </button>
        {a11yOpen && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "0.75rem",
            }}
          >
            <span style={{ display: "grid", gap: "0.15rem" }}>
              <strong id="high-contrast-label" style={{ fontSize: "0.95rem" }}>
                High contrast
              </strong>
              <span id="high-contrast-help" style={{ fontSize: "0.8rem", color: "var(--ink-muted)" }}>
                Black background, white text, and stronger borders.
              </span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={highContrast}
              aria-labelledby="high-contrast-label"
              aria-describedby="high-contrast-help"
              disabled={savingContrast}
              onClick={() => void toggleHighContrast()}
              style={{
                width: 42,
                height: 26,
                borderRadius: 999,
                padding: 3,
                border: "2px solid var(--line)",
                background: highContrast ? "var(--accent)" : "rgba(243,247,246,0.18)",
                flexShrink: 0,
                cursor: savingContrast ? "wait" : "pointer",
              }}
            >
              <span
                aria-hidden
                style={{
                  display: "block",
                  width: 16,
                  height: 16,
                  borderRadius: 999,
                  background: highContrast ? "#000" : "#fff",
                  transform: highContrast ? "translateX(16px)" : "translateX(0)",
                  transition: "transform 0.15s ease",
                }}
              />
            </button>
          </div>
        )}
      </div>

      {showFeedbackInbox && (
        <Link href="/dev/feedback" className="btn btn-secondary">
          <Inbox size={16} /> Feedback inbox
        </Link>
      )}

      <button
        type="button"
        className="btn btn-danger"
        onClick={() => signOutAction()}
      >
        <LogOut size={16} /> Sign out
      </button>

      {message && <p style={{ margin: 0, color: "var(--teal)" }}>{message}</p>}
    </div>
  );
}
