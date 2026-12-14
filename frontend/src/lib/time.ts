import type { TimeOfDay } from "./api";

export function currentTimeOfDay(now = new Date()): TimeOfDay {
  const hour = now.getHours();
  if (hour < 12) return "morning";
  if (hour < 17) return "afternoon";
  return "evening";
}

// Kids can't read a clock: time of day is shown as a picture.
export const TIME_EMOJI: Record<TimeOfDay, string> = {
  morning: "🌅",
  afternoon: "☀️",
  evening: "🌙",
};
