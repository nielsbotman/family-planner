// Thin typed wrapper around the backend REST API.

export type Role = "parent" | "child";
export type AgeMode = "pre_reader" | "early_reader" | "reader";
export type TimeOfDay = "morning" | "afternoon" | "evening";

export interface Profile {
  id: number;
  name: string;
  role: Role;
  color: string;
  avatar_emoji: string;
  avatar_url: string | null;
  age_mode: AgeMode;
  hidden: boolean;
  sort_order: number;
  has_pin: boolean;
  points: number;
}

export interface ProfileInput {
  name: string;
  role: Role;
  color: string;
  avatar_emoji: string;
  avatar_url: string | null;
  age_mode: AgeMode;
  hidden: boolean;
  sort_order: number;
  pin?: string | null;
}

export interface Step {
  id: number;
  position: number;
  label_nl: string;
  label_en: string;
  emoji: string;
  image_url: string | null;
  audio_url: string | null;
  points: number;
}

export interface StepToday extends Step {
  done: boolean;
}

export type StepInput = Omit<Step, "id" | "position">;

export interface Routine {
  id: number;
  profile_id: number;
  name_nl: string;
  name_en: string;
  time_of_day: TimeOfDay;
  weekdays: number[];
  steps: Step[];
}

export interface RoutineInput {
  profile_id: number;
  name_nl: string;
  name_en: string;
  time_of_day: TimeOfDay;
  weekdays: number[];
  steps: StepInput[];
}

export interface RoutineToday {
  id: number;
  profile_id: number;
  name_nl: string;
  name_en: string;
  time_of_day: TimeOfDay;
  steps: StepToday[];
  done: boolean;
}

export interface StepToggle {
  step_id: number;
  done: boolean;
  points: number;
  routine_done: boolean;
}

export interface Reward {
  id: number;
  name_nl: string;
  name_en: string;
  emoji: string;
  image_url: string | null;
  cost: number;
  active: boolean;
}

export type RewardInput = Omit<Reward, "id">;

export interface RewardRequest {
  id: number;
  profile_id: number;
  reward_id: number;
  status: "pending" | "approved" | "rejected";
  requested_at: string;
  decided_at: string | null;
  reward: Reward;
}

export interface Me {
  parent: Profile | null;
  needs_setup: boolean;
}

export interface CalendarSource {
  id: number;
  account_id: number;
  name: string;
  profile_id: number | null;
  visible: boolean;
  is_family_target: boolean;
}

export interface CalendarAccount {
  id: number;
  provider: string;
  username: string;
  server_url: string;
  last_sync_at: string | null;
  last_error: string | null;
  sources: CalendarSource[];
}

/** Timed: start/end are UTC ISO datetimes. All-day: dates, end = last day (inclusive). */
export interface CalendarEvent {
  id: number;
  source_id: number;
  title: string;
  location: string | null;
  start: string;
  end: string;
  all_day: boolean;
  recurring: boolean;
  profile_ids: number[];
  editable: boolean;
}

/** Times in house time: "2026-12-15T10:00", or dates for all-day (end inclusive). */
export interface EventInput {
  title: string;
  location: string | null;
  all_day: boolean;
  start: string;
  end: string;
  profile_ids: number[];
}

export class ApiError extends Error {
  constructor(public status: number, public detail: string) {
    super(detail);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method, credentials: "same-origin" };
  if (body instanceof FormData) {
    init.body = body;
  } else if (body !== undefined) {
    init.headers = { "Content-Type": "application/json" };
    init.body = JSON.stringify(body);
  }
  const response = await fetch(path, init);
  if (!response.ok) {
    let detail = response.statusText;
    try {
      const data = await response.json();
      detail = typeof data.detail === "string" ? data.detail : JSON.stringify(data.detail);
    } catch {
      /* keep statusText */
    }
    throw new ApiError(response.status, detail);
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

export const api = {
  me: () => request<Me>("GET", "/api/auth/me"),
  setup: (data: ProfileInput) => request<Me>("POST", "/api/auth/setup", data),
  login: (profile_id: number, pin: string, remember: boolean) =>
    request<Me>("POST", "/api/auth/login", { profile_id, pin, remember }),
  logout: () => request<void>("POST", "/api/auth/logout"),

  profiles: () => request<Profile[]>("GET", "/api/profiles"),
  createProfile: (data: ProfileInput) => request<Profile>("POST", "/api/profiles", data),
  updateProfile: (id: number, data: ProfileInput) => request<Profile>("PUT", `/api/profiles/${id}`, data),
  deleteProfile: (id: number) => request<void>("DELETE", `/api/profiles/${id}`),

  routines: () => request<Routine[]>("GET", "/api/routines"),
  routinesToday: (profileId: number) => request<RoutineToday[]>("GET", `/api/routines/today?profile_id=${profileId}`),
  createRoutine: (data: RoutineInput) => request<Routine>("POST", "/api/routines", data),
  updateRoutine: (id: number, data: RoutineInput) => request<Routine>("PUT", `/api/routines/${id}`, data),
  deleteRoutine: (id: number) => request<void>("DELETE", `/api/routines/${id}`),
  completeStep: (id: number) => request<StepToggle>("POST", `/api/routines/steps/${id}/complete`),
  undoStep: (id: number) => request<StepToggle>("POST", `/api/routines/steps/${id}/undo`),

  rewards: (includeInactive = false) => request<Reward[]>("GET", `/api/rewards?include_inactive=${includeInactive}`),
  createReward: (data: RewardInput) => request<Reward>("POST", "/api/rewards", data),
  updateReward: (id: number, data: RewardInput) => request<Reward>("PUT", `/api/rewards/${id}`, data),
  rewardRequests: (params: { status?: string; profile_id?: number } = {}) => {
    const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)]));
    return request<RewardRequest[]>("GET", `/api/rewards/requests?${query}`);
  },
  requestReward: (profile_id: number, reward_id: number) =>
    request<RewardRequest>("POST", "/api/rewards/requests", { profile_id, reward_id }),
  approveRequest: (id: number) => request<RewardRequest>("POST", `/api/rewards/requests/${id}/approve`),
  rejectRequest: (id: number) => request<RewardRequest>("POST", `/api/rewards/requests/${id}/reject`),

  calendarAccounts: () => request<CalendarAccount[]>("GET", "/api/calendar/accounts"),
  connectCalendar: (username: string, password: string, server_url: string | null) =>
    request<CalendarAccount>("POST", "/api/calendar/accounts", { provider: "icloud", username, password, server_url }),
  disconnectCalendar: (id: number) => request<void>("DELETE", `/api/calendar/accounts/${id}`),
  updateCalendarSource: (id: number, data: Pick<CalendarSource, "profile_id" | "visible" | "is_family_target">) =>
    request<CalendarSource>("PUT", `/api/calendar/sources/${id}`, data),
  syncCalendars: () => request<void>("POST", "/api/calendar/sync"),
  events: (start: string, end: string) => request<CalendarEvent[]>("GET", `/api/calendar/events?start=${start}&end=${end}`),
  createEvent: (data: EventInput) => request<void>("POST", "/api/calendar/events", data),
  updateEvent: (id: number, data: EventInput) => request<void>("PUT", `/api/calendar/events/${id}`, data),
  deleteEvent: (id: number) => request<void>("DELETE", `/api/calendar/events/${id}`),

  upload: (file: Blob, filename: string) => {
    const form = new FormData();
    form.append("file", file, filename);
    return request<{ url: string }>("POST", "/api/uploads", form);
  },
};
