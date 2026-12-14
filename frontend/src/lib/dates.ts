// Date helpers for the calendar. The tablet's clock is house time.
import type { CalendarEvent } from "./api";

const pad = (n: number) => String(n).padStart(2, "0");

/** "2026-12-15" in local time. */
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** "2026-12-15T10:00" in local time, for <input type="datetime-local"> and the API. */
export const localDateTime = (d: Date) => `${dayKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

export const addDays = (d: Date, n: number) => {
  const copy = new Date(d);
  copy.setDate(copy.getDate() + n);
  return copy;
};

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Monday of the week that contains d. */
export const startOfWeek = (d: Date) => addDays(startOfDay(d), -((d.getDay() + 6) % 7));

/** Parse "2026-12-15" as local midnight (new Date("2026-12-15") would be UTC). */
export const parseDay = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
};

/** Local start and (exclusive) end of an event, whatever its kind. */
export function eventRange(event: CalendarEvent): { start: Date; end: Date } {
  if (event.all_day) return { start: parseDay(event.start), end: addDays(parseDay(event.end), 1) };
  return { start: new Date(event.start), end: new Date(event.end) };
}

/** Does the event touch this local day? */
export function onDay(event: CalendarEvent, day: Date): boolean {
  const { start, end } = eventRange(event);
  const dayStart = startOfDay(day);
  return start < addDays(dayStart, 1) && end > dayStart;
}

export const formatTime = (d: Date) => d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
