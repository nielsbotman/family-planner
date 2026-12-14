import type { CalendarEvent, Profile } from "./api";

export const FAMILY_COLOR = "#64748B";

/** One person: their colour. Several: stripes of their colours. Nobody tagged: the family colour. */
export function eventBackground(event: CalendarEvent, profiles: Profile[]): string {
  const colors = event.profile_ids
    .map((id) => profiles.find((p) => p.id === id)?.color)
    .filter((c): c is string => !!c);
  if (colors.length === 0) return FAMILY_COLOR;
  if (colors.length === 1) return colors[0];
  const stop = 100 / colors.length;
  return `linear-gradient(135deg, ${colors.map((c, i) => `${c} ${i * stop}% ${(i + 1) * stop}%`).join(", ")})`;
}
