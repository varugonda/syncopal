"use client";

import { useState } from "react";
import { Copy, UserPlus, Users } from "lucide-react";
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
  userId,
  myInviteCode,
  initialFriends,
  initialPending,
  initialGroups,
}: {
  userId: string;
  myInviteCode: string;
  initialFriends: FriendRow[];
  initialPending: FriendRow[];
  initialGroups: (Group & { members: (GroupMember & { profile: Profile })[] })[];
}) {
  const router = useRouter();
  const [friends] = useState(initialFriends);
  const [pending] = useState(initialPending);
  const [groups] = useState(initialGroups);
  const [code, setCode] = useState("");
  const [groupName, setGroupName] = useState("");
  const [groupCode, setGroupCode] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
    if ("targetId" in result && result.targetId) {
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
    setMessage(`Request sent to ${"name" in result ? result.name : "friend"}`);
    refresh();
  }

  async function respond(id: string, status: "accepted" | "blocked") {
    const result = await respondFriendRequestAction(id, status);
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
            style={{ padding: "0.45rem 0.7rem" }}
            onClick={async () => {
              await navigator.clipboard.writeText(myInviteCode);
              setMessage("Code copied");
            }}
          >
            <Copy size={16} /> Copy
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

      <section style={{ display: "grid", gap: "0.55rem" }}>
        <h2 style={{ margin: 0, fontSize: "1rem" }}>Your friends ({friends.length})</h2>
        {friends.length === 0 && (
          <p style={{ color: "var(--ink-muted)", margin: 0 }}>No friends yet — share your code.</p>
        )}
        {friends.map(({ friendship, profile }) => (
          <div key={friendship.id} className="panel" style={{ padding: "0.85rem", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <strong>{profile.display_name}</strong>
              <p style={{ margin: 0, color: "var(--ink-muted)", fontSize: "0.8rem" }}>
                {[profile.unit, profile.hospital].filter(Boolean).join(" · ") || "Friend"}
              </p>
            </div>
            <div style={{ display: "flex", gap: "0.35rem" }}>
              <Link href={`/compare?u=${profile.id}`} className="btn btn-secondary" style={{ padding: "0.45rem 0.7rem" }}>
                Compare
              </Link>
              <button
                type="button"
                className="btn btn-danger"
                style={{ padding: "0.45rem 0.7rem" }}
                onClick={async () => {
                  await removeFriendAction(friendship.id);
                  refresh();
                }}
              >
                Remove
              </button>
            </div>
          </div>
        ))}
      </section>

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
      <span style={{ display: "none" }}>{userId}</span>
    </div>
  );
}
