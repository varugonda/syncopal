export type ShareGranularity = "full" | "busy_free" | "hidden";
export type FriendshipStatus = "pending" | "accepted" | "blocked";

export type Profile = {
  id: string;
  display_name: string;
  avatar_url: string | null;
  hospital: string | null;
  unit: string | null;
  invite_code: string;
  push_subscription: PushSubscriptionJSON | null;
  default_share_granularity: Exclude<ShareGranularity, "hidden">;
  default_shift_type_id: string | null;
  week_starts_on: "sunday" | "monday";
  high_contrast: boolean;
  email?: string;
  timezone: string | null;
  /** True only on the signed-in user's own profile. Always false for friends. */
  google_connected: boolean;
  google_account_email: string | null;
  google_sync_error: string | null;
};

export type ShiftType = {
  id: string;
  user_id: string | null;
  key: string;
  label: string;
  is_off: boolean;
  default_start: string | null;
  default_end: string | null;
  color: string;
  is_system: boolean;
};

export type Shift = {
  id: string;
  user_id: string;
  date: string;
  shift_type_id: string;
  start_time: string | null;
  end_time: string | null;
  note: string | null;
  assignment: string | null;
  shift_type?: ShiftType;
};

export type Friendship = {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: FriendshipStatus;
  created_at?: string;
  requester?: Profile;
  addressee?: Profile;
};

export type Group = {
  id: string;
  name: string;
  owner_id: string;
  invite_code: string;
  created_at?: string;
  members?: GroupMember[];
};

export type GroupMember = {
  group_id: string;
  user_id: string;
  role: "owner" | "member";
  joined_at?: string;
  profile?: Profile;
};

export type ScheduleShare = {
  id: string;
  owner_id: string;
  friend_id: string | null;
  group_id: string | null;
  granularity: ShareGranularity;
};

export type ComparePerson = {
  id: string;
  display_name: string;
  color: string;
  shifts: Shift[];
  granularity: ShareGranularity;
};

export type ParsedOcrDay = {
  day: number;
  date: string;
  rawText: string;
  shiftKey: string | null;
  startTime: string | null;
  endTime: string | null;
  confidence: number;
  /** Optional role overlay: charge, preceptor, etc. */
  assignment: string | null;
};
