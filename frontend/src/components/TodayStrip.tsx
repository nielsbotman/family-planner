import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { api } from "../lib/api";
import { addDays, dayKey, eventRange, formatTime } from "../lib/dates";
import { eventBackground } from "../lib/eventColors";
import { Avatar } from "./Avatar";

/** Today's events on the home screen, each in its person's colour. Tap to open the week. */
export function TodayStrip() {
  const { t } = useTranslation();
  const today = new Date();
  const start = dayKey(today);
  const { data: events = [] } = useQuery({ queryKey: ["events", "today", start], queryFn: () => api.events(start, dayKey(addDays(today, 1))) });
  const { data: profiles = [] } = useQuery({ queryKey: ["profiles"], queryFn: api.profiles });
  const upcoming = events.filter((e) => e.all_day || eventRange(e).end > today);

  return (
    <Link to="/calendar" className="flex items-center gap-3 overflow-hidden rounded-2xl bg-white/80 p-3 shadow active:scale-[0.99]">
      <span className="text-4xl">📅</span>
      {upcoming.length === 0 ? (
        <span className="text-lg text-slate-500">{t("calendar.nothingToday")}</span>
      ) : (
        <div className="flex min-w-0 flex-1 gap-3 overflow-x-auto">
          {upcoming.map((event) => {
            const people = profiles.filter((p) => event.profile_ids.includes(p.id));
            return (
              <div key={event.id} className="flex shrink-0 items-center gap-2 rounded-xl py-2 pl-2 pr-3 text-white" style={{ background: eventBackground(event, profiles) }}>
                <div className="flex -space-x-2">{people.map((p) => <Avatar key={p.id} profile={p} size={32} />)}</div>
                <div className="leading-tight">
                  <div className="text-sm font-bold opacity-90">{event.all_day ? t("calendar.allDay") : formatTime(eventRange(event).start)}</div>
                  <div className="text-lg font-bold">{event.title}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Link>
  );
}
