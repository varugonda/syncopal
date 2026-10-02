"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, ChevronDown, UserPlus, Users } from "lucide-react";
import type { Friendship, Group, GroupMember, Profile } from "@/lib/types";
import Link from "next/link";
import {
  createGroupAction,
  joinGroupAction,
  removeFriendAction,
  respondFriendRequestAction,
  sendFriendRequestAction,
} from "@/lib/actions";
import { useRouter } from "next/navigation";

type FriendRow = {
  friendship: Friendship;
  profile: Profile;
};

export function FriendsClient({
  myInviteCode,
  initialFriends,
  initialPending,
  initialGroups,
}: {
  myInviteCode: string;
  initialFriends: FriendRow[];
  initialPending: FriendRow[];
  initialGroups: (Group & { members: (GroupMember & { profile: Profile })[] })[];
}) {
  const router = useRouter();
  const [friends, setFriends] = useState(initialFriends);
  const [pending, setPending] = useState(initialPending);
  const [groups, setGroups] = useState(initialGroups);
  const [code, setCode] = useState("");
  const [groupName, setGroupName] = useState("");
  const [groupCode, setGroupCode] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  function showToast(text: string) {
    setToast(text);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 2500);
  }

  useEffect(() => {
    setFriends(initialFriends);
  }, [initialFriends]);

  useEffect(() => {
    setPending(initialPending);
  }, [initialPending]);

  useEffect(() => {
    setGroups(initialGroups);
  }, [initialGroups]);

  function refresh() {
    router.refresh();
  }

  async function addByCode() {
    setError(null);
    setMessage(null);
    const result = await sendFriendRequestAction(code);
    if ("error" in result && result.error) {
      setError(result.error);
      return;
    }
    const acceptedExisting =
      "accepted" in result && result.accepted === true;
    if ("targetId" in result && result.targetId && !acceptedExisting) {
      void fetch("/api/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: result.targetId,
          title: "New friend request",
          body: "Someone wants to compare schedules with you",
          url: "/friends",
        }),
      });
    }
    setCode("");
    showToast(acceptedExisting ? "You're now friends" : "Friend request sent");
    refresh();
  }

  async function respond(id: string, status: "accepted" | "blocked") {
    const row = pending.find((p) => p.friendship.id === id);
    setPending((prev) => prev.filter((p) => p.friendship.id !== id));
    if (status === "accepted" && row) {
      setFriends((prev) => [
        ...prev,
        {
          ...row,
          friendship: { ...row.friendship, status: "accepted" },
        },
      ]);
    }

    const result = await respondFriendRequestAction(id, status);
    if ("error" in result && result.error) {
      // Roll back optimistic update
      if (row) setPending((prev) => [...prev, row]);
      if (status === "accepted") {
        setFriends((prev) => prev.filter((f) => f.friendship.id !== id));
      }
      setError(result.error);
      return;
    }
    if ("ok" in result && result.ok && status === "accepted" && result.requesterId) {
      void fetch("/api/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: result.requesterId,
          title: "Friend request accepted",
          body: "Your friend request was accepted",
          url: "/friends",
        }),
      });
    }
    refresh();
  }

  return (
    <div style={{ display: "grid", gap: "1.1rem" }}>
      <header>
        <h1 className="brand-mark" style={{ margin: 0, fontSize: "2rem" }}>
          Friends
        </h1>
        <p style={{ margin: "0.35rem 0 0", color: "var(--ink-muted)" }}>
          Share your code or join a unit group to compare schedules.
        </p>
      </header>

      <div className="panel" style={{ padding: "1rem" }}>
        <p style={{ margin: 0, color: "var(--ink-muted)", fontSize: "0.8rem" }}>Your invite code</p>
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginTop: "0.4rem" }}>
          <strong style={{ fontSize: "1.4rem", letterSpacing: "0.12em" }}>{myInviteCode}</strong>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: "0.45rem 0.7rem", minWidth: "6.5rem" }}
            aria-live="polite"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(myInviteCode);
                setError(null);
                setMessage("Invite code copied to clipboard");
                setCopied(true);
                if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
                copiedTimerRef.current = setTimeout(() => setCopied(false), 2000);
              } catch {
                setMessage(null);
                setError("Could not copy invite code");
              }
            }}
          >
            {copied ? (
              <>
                <Check size={16} /> Copied!
              </>
            ) : (
              <>
                <Copy size={16} /> Copy
              </>
            )}
          </button>
        </div>
      </div>

      <div className="panel" style={{ padding: "1rem", display: "grid", gap: "0.75rem" }}>
        <h2 style={{ margin: 0, fontSize: "1rem", display: "flex", gap: 8, alignItems: "center" }}>
          <UserPlus size={18} /> Add friend
        </h2>
        <div className="field">
          <label htmlFor="friend-code">Their invite code</label>
          <input
            id="friend-code"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="ABCD1234"
          />
        </div>
        <button type="button" className="btn btn-primary" onClick={addByCode}>
          Send request
        </button>
      </div>

      {pending.length > 0 && (
        <section style={{ display: "grid", gap: "0.55rem" }}>
          <h2 style={{ margin: 0, fontSize: "1rem" }}>Requests</h2>
          {pending.map(({ friendship, profile }) => (
            <div key={friendship.id} className="panel" style={{ padding: "0.85rem", display: "flex", justifyContent: "space-between", gap: "0.5rem", alignItems: "center" }}>
              <div>
                <strong>{profile.display_name}</strong>
                <p style={{ margin: 0, color: "var(--ink-muted)", fontSize: "0.8rem" }}>
                  {[profile.unit, profile.hospital].filter(Boolean).join(" · ") || "Wants to connect"}
                </p>
              </div>
              <div style={{ display: "flex", gap: "0.35rem" }}>
                <button type="button" className="btn btn-primary" style={{ padding: "0.5rem 0.75rem" }} onClick={() => respond(friendship.id, "accepted")}>
                  Accept
                </button>
                <button type="button" className="btn btn-danger" style={{ padding: "0.5rem 0.75rem" }} onClick={() => respond(friendship.id, "blocked")}>
                  Decline
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      <div className="panel" style={{ padding: "1rem", display: "grid", gap: "0.75rem" }}>
        <button
          type="button"
          onClick={() => setFriendsOpen((open) => !open)}
          aria-expanded={friendsOpen}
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
          <h2 style={{ margin: 0, fontSize: "1rem" }}>Your friends ({friends.length})</h2>
          <ChevronDown
            size={20}
            style={{
              flexShrink: 0,
              color: "var(--ink-muted)",
              transform: friendsOpen ? "rotate(180deg)" : "none",
              transition: "transform 0.15s ease",
            }}
          />
        </button>
        {friendsOpen && (
          <div style={{ display: "grid", gap: "0.55rem" }}>
            {friends.length === 0 && (
              <p style={{ color: "var(--ink-muted)", margin: 0 }}>No friends yet — share your code.</p>
            )}
            {friends.map(({ friendship, profile }) => {
              const confirming = confirmRemoveId === friendship.id;
              return (
                <div
                  key={friendship.id}
                  style={{
                    padding: "0.85rem",
                    display: "grid",
                    gap: "0.7rem",
                    borderRadius: 12,
                    background: "rgba(0,0,0,0.2)",
                    border: "1px solid var(--line)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", gap: "0.75rem", alignItems: "flex-start" }}>
                    <div style={{ minWidth: 0 }}>
                      <strong>{profile.display_name}</strong>
                      <p style={{ margin: "0.15rem 0 0", color: "var(--ink-muted)", fontSize: "0.8rem" }}>
                        {[profile.unit, profile.hospital].filter(Boolean).join(" · ") || "Friend"}
                      </p>
                    </div>
                    {!confirming && (
                      <button
                        type="button"
                        onClick={() => setConfirmRemoveId(friendship.id)}
                        style={{
                          margin: 0,
                          padding: 0,
                          border: "none",
                          background: "transparent",
                          color: "var(--ink-muted)",
                          fontSize: "0.8rem",
                          fontWeight: 600,
                          cursor: "pointer",
                          flexShrink: 0,
                          textDecoration: "underline",
                          textUnderlineOffset: 2,
                        }}
                      >
                        Remove
                      </button>
                    )}
                  </div>

                  {confirming ? (
                    <div
                      style={{
                        display: "grid",
                        gap: "0.55rem",
                        padding: "0.7rem 0.75rem",
                        borderRadius: 12,
                        background: "rgba(231,111,81,0.12)",
                        border: "1px solid rgba(231,111,81,0.35)",
                      }}
                    >
                      <p style={{ margin: 0, fontSize: "0.88rem" }}>
                        Remove <strong>{profile.display_name}</strong>? You can always re-add them later.
                      </p>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.45rem" }}>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ padding: "0.55rem 0.7rem" }}
                          disabled={removingId === friendship.id}
                          onClick={() => setConfirmRemoveId(null)}
                        >
                          Keep
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger"
                          style={{ padding: "0.55rem 0.7rem" }}
                          disabled={removingId === friendship.id}
                          onClick={async () => {
                            setRemovingId(friendship.id);
                            setFriends((prev) => prev.filter((f) => f.friendship.id !== friendship.id));
                            setConfirmRemoveId(null);
                            try {
                              await removeFriendAction(friendship.id);
                              refresh();
                            } catch {
                              setFriends(initialFriends);
                              setError("Could not remove friend");
                            } finally {
                              setRemovingId(null);
                            }
                          }}
                        >
                          {removingId === friendship.id ? "Removing…" : "Remove"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <Link
                      href={`/compare?u=${profile.id}`}
                      className="btn btn-secondary"
                      style={{ width: "100%", padding: "0.65rem 0.85rem" }}
                    >
                      Compare schedules
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <section style={{ display: "grid", gap: "0.75rem" }}>
        <h2 style={{ margin: 0, fontSize: "1rem", display: "flex", gap: 8, alignItems: "center" }}>
          <Users size={18} /> Groups
        </h2>
        <div className="panel" style={{ padding: "1rem", display: "grid", gap: "0.75rem" }}>
          <div className="field">
            <label htmlFor="gname">Create group</label>
            <input id="gname" value={groupName} onChange={(e) => setGroupName(e.target.value)} placeholder="Unit 4 nights" />
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={async () => {
              const result = await createGroupAction(groupName);
              if ("error" in result && result.error) setError(result.error);
              else {
                setGroupName("");
                setMessage("Group created");
                refresh();
              }
            }}
          >
            Create
          </button>
          <div className="field">
            <label htmlFor="gcode">Join with group code</label>
            <input id="gcode" value={groupCode} onChange={(e) => setGroupCode(e.target.value.toUpperCase())} placeholder="GROUPCODE" />
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={async () => {
              const result = await joinGroupAction(groupCode);
              if ("error" in result && result.error) setError(result.error);
              else {
                setGroupCode("");
                setMessage(`Joined ${"name" in result ? result.name : "group"}`);
                refresh();
              }
            }}
          >
            Join group
          </button>
        </div>

        {groups.map((g) => (
          <div key={g.id} className="panel" style={{ padding: "0.9rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem" }}>
              <strong>{g.name}</strong>
              <Link href={`/compare?g=${g.id}`} className="btn btn-secondary" style={{ padding: "0.4rem 0.65rem" }}>
                Compare all
              </Link>
            </div>
            <p style={{ margin: "0.35rem 0", color: "var(--ink-muted)", fontSize: "0.8rem" }}>
              Code {g.invite_code} · {(g.members ?? []).length} members
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.35rem" }}>
              {(g.members ?? []).map((m) => (
                <span key={m.user_id} className="chip">
                  {m.profile?.display_name ?? "Member"}
                </span>
              ))}
            </div>
          </div>
        ))}
      </section>

      {(message || error) && (
        <p style={{ margin: 0, color: error ? "var(--danger)" : "var(--teal)" }}>
          {error ?? message}
        </p>
      )}
      {toast && (
        <div className="toast" role="status" aria-live="polite">
          <Check size={16} />
          {toast}
        </div>
      )}
    </div>
  );
}
