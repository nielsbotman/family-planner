import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { Avatar } from "../components/Avatar";
import { EventForm } from "../components/EventForm";
import { Modal } from "../components/Modal";
import { ParentGate } from "../components/ParentGate";
import { api, type CalendarEvent, type Profile } from "../lib/api";
import { addDays, dayKey, eventRange, formatTime, onDay, startOfDay, startOfWeek } from "../lib/dates";
import { eventBackground } from "../lib/eventColors";

const FIRST_HOUR = 7;
const LAST_HOUR = 22;
const HOUR_PX = 44;

/** Week view for the wall: one column per day, events in each person's colour. */
export function Calendar() {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const [now, setNow] = useState(new Date());
  const [editing, setEditing] = useState<{ event: CalendarEvent | null; day: Date } | null>(null);
  const [viewing, setViewing] = useState<CalendarEvent | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const range = { start: dayKey(weekStart), end: dayKey(addDays(weekStart, 7)) };
  const { data: events = [] } = useQuery({ queryKey: ["events", range.start], queryFn: () => api.events(range.start, range.end) });
  const { data: profiles = [] } = useQuery({ queryKey: ["profiles"], queryFn: api.profiles });
  const refresh = useMutation({ mutationFn: api.syncCalendars, onSettled: () => queryClient.invalidateQueries({ queryKey: ["events"] }) });

  const isThisWeek = dayKey(weekStart) === dayKey(startOfWeek(now));
  const todayKey = dayKey(now);
  const nowOffset = ((now.getHours() + now.getMinutes() / 60) - FIRST_HOUR) * HOUR_PX;

  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <header className="flex flex-wrap items-center gap-3">
        <Link to="/" className="rounded-full bg-white px-4 py-3 text-3xl shadow active:scale-95" aria-label={t("routine.back")}>🏠</Link>
        <h1 className="text-2xl font-extrabold">
          {weekStart.toLocaleDateString(i18n.language, { month: "long", year: "numeric" })}
        </h1>
        <div className="ml-auto flex items-center gap-2">
          <button className="rounded-full bg-white px-4 py-3 text-xl shadow" aria-label={t("calendar.prevWeek")} onClick={() => setWeekStart(addDays(weekStart, -7))}>◀</button>
          <button className={`rounded-full px-4 py-3 font-semibold shadow ${isThisWeek ? "bg-amber-500 text-white" : "bg-white"}`} onClick={() => setWeekStart(startOfWeek(new Date()))}>{t("calendar.thisWeek")}</button>
          <button className="rounded-full bg-white px-4 py-3 text-xl shadow" aria-label={t("calendar.nextWeek")} onClick={() => setWeekStart(addDays(weekStart, 7))}>▶</button>
          <button className={`rounded-full bg-white px-4 py-3 text-xl shadow ${refresh.isPending ? "animate-spin" : ""}`} aria-label={t("calendar.refresh")} onClick={() => refresh.mutate()}>🔄</button>
          <button className="rounded-full bg-amber-500 px-5 py-3 text-lg font-bold text-white shadow" onClick={() => setEditing({ event: null, day: isThisWeek ? now : weekStart })}>+ {t("calendar.add")}</button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl bg-white shadow">
        {/* Day headers + all-day events */}
        <div className="grid border-b" style={{ gridTemplateColumns: `3rem repeat(7, minmax(0, 1fr))` }}>
          <div />
          {days.map((day) => {
            const isToday = dayKey(day) === todayKey;
            const allDay = events.filter((e) => e.all_day && onDay(e, day));
            return (
              <div key={dayKey(day)} className={`flex min-h-20 flex-col gap-1 border-l p-1 ${isToday ? "bg-amber-50" : ""}`}>
                <button className="flex items-baseline gap-1 px-1 text-left" onClick={() => setEditing({ event: null, day })}>
                  <span className="text-sm font-semibold uppercase text-slate-500">{day.toLocaleDateString(i18n.language, { weekday: "short" })}</span>
                  <span className={`text-xl font-extrabold ${isToday ? "rounded-full bg-amber-500 px-2 text-white" : ""}`}>{day.getDate()}</span>
                </button>
                {allDay.map((event) => (
                  <EventChip key={event.id} event={event} profiles={profiles} onClick={() => setViewing(event)} />
                ))}
              </div>
            );
          })}
        </div>

        {/* Timed events */}
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="relative grid" style={{ gridTemplateColumns: `3rem repeat(7, minmax(0, 1fr))`, height: (LAST_HOUR - FIRST_HOUR) * HOUR_PX }}>
            <div className="relative">
              {Array.from({ length: LAST_HOUR - FIRST_HOUR }, (_, i) => (
                <div key={i} className="absolute right-1 text-xs text-slate-400" style={{ top: i * HOUR_PX - 6 }}>{FIRST_HOUR + i}:00</div>
              ))}
            </div>
            {days.map((day) => (
              <DayColumn key={dayKey(day)} day={day} events={events.filter((e) => !e.all_day && onDay(e, day))} profiles={profiles}
                isToday={dayKey(day) === todayKey} nowOffset={nowOffset} onEvent={setViewing}
                onEmpty={(hour) => { const d = new Date(day); d.setHours(hour, 0, 0, 0); setEditing({ event: null, day: d }); }} />
            ))}
          </div>
        </div>
      </div>

      {viewing && <EventDetail event={viewing} profiles={profiles} onClose={() => setViewing(null)}
        onEdit={() => { setEditing({ event: viewing, day: eventRange(viewing).start }); setViewing(null); }} />}
      {editing && (
        <ParentGate onClose={() => setEditing(null)}>
          <EventForm event={editing.event} day={editing.day} onClose={() => setEditing(null)} />
        </ParentGate>
      )}
    </div>
  );
}

/** Side-by-side lanes for overlapping events in one day. */
function layoutLanes(events: CalendarEvent[]) {
  const sorted = [...events].sort((a, b) => eventRange(a).start.getTime() - eventRange(b).start.getTime());
  const laneEnds: number[] = [];
  const placed = sorted.map((event) => {
    const { start, end } = eventRange(event);
    let lane = laneEnds.findIndex((laneEnd) => laneEnd <= start.getTime());
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = end.getTime();
    return { event, start, end, lane };
  });
  return { placed, lanes: Math.max(1, laneEnds.length) };
}

function DayColumn({ day, events, profiles, isToday, nowOffset, onEvent, onEmpty }: {
  day: Date; events: CalendarEvent[]; profiles: Profile[]; isToday: boolean; nowOffset: number;
  onEvent: (e: CalendarEvent) => void; onEmpty: (hour: number) => void;
}) {
  const { placed, lanes } = layoutLanes(events);
  const dayStart = startOfDay(day).getTime();
  const toOffset = (d: Date) => {
    const hours = (Math.max(d.getTime(), dayStart) - dayStart) / 3_600_000;
    return Math.min(Math.max(hours - FIRST_HOUR, 0), LAST_HOUR - FIRST_HOUR) * HOUR_PX;
  };

  return (
    <div className={`relative border-l ${isToday ? "bg-amber-50/60" : ""}`}
      onClick={(e) => {
        const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
        onEmpty(FIRST_HOUR + Math.floor(y / HOUR_PX));
      }}>
      {Array.from({ length: LAST_HOUR - FIRST_HOUR }, (_, i) => (
        <div key={i} className="absolute inset-x-0 border-t border-slate-100" style={{ top: i * HOUR_PX }} />
      ))}
      {placed.map(({ event, start, end, lane }) => {
        const top = toOffset(start);
        const height = Math.max(toOffset(end) - top, 22);
        return (
          <button key={event.id} onClick={(e) => { e.stopPropagation(); onEvent(event); }}
            className="absolute overflow-hidden rounded-lg px-1.5 py-0.5 text-left text-xs leading-tight text-white shadow-sm"
            style={{ top, height, left: `${(lane / lanes) * 100}%`, width: `${100 / lanes}%`, background: eventBackground(event, profiles) }}>
            <div className="font-bold">{formatTime(start)}</div>
            <div className="font-semibold">{event.title}</div>
          </button>
        );
      })}
      {isToday && nowOffset >= 0 && nowOffset <= (LAST_HOUR - FIRST_HOUR) * HOUR_PX && (
        <div className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-red-500" style={{ top: nowOffset }}>
          <div className="-mt-1.5 -ml-1.5 h-3 w-3 rounded-full bg-red-500" />
        </div>
      )}
    </div>
  );
}

export function EventChip({ event, profiles, onClick }: { event: CalendarEvent; profiles: Profile[]; onClick: () => void }) {
  return (
    <button onClick={onClick} className="truncate rounded-md px-1.5 py-0.5 text-left text-xs font-semibold text-white"
      style={{ background: eventBackground(event, profiles) }}>{event.title}</button>
  );
}

function EventDetail({ event, profiles, onClose, onEdit }: { event: CalendarEvent; profiles: Profile[]; onClose: () => void; onEdit: () => void }) {
  const { t, i18n } = useTranslation();
  const { start, end } = eventRange(event);
  const people = profiles.filter((p) => event.profile_ids.includes(p.id));
  const dateText = start.toLocaleDateString(i18n.language, { weekday: "long", day: "numeric", month: "long" });
  const lastDay = addDays(end, -1);
  const timeText = event.all_day
    ? (dayKey(lastDay) !== dayKey(start) ? `${t("calendar.allDay")} → ${lastDay.toLocaleDateString(i18n.language, { day: "numeric", month: "long" })}` : t("calendar.allDay"))
    : `${formatTime(start)} – ${formatTime(end)}`;

  return (
    <Modal onClose={onClose}>
      <div className="flex flex-col gap-3">
        <div className="h-2 rounded-full" style={{ background: eventBackground(event, profiles) }} />
        <h2 className="text-2xl font-bold">{event.title}</h2>
        <div className="text-lg">{dateText} · {timeText}</div>
        {event.location && <div className="text-slate-600">📍 {event.location}</div>}
        <div className="flex gap-3">
          {people.length ? people.map((p) => (
            <div key={p.id} className="flex items-center gap-2"><Avatar profile={p} size={36} /><span>{p.name}</span></div>
          )) : <span className="text-slate-600">🏠 {t("calendar.form.everyone")}</span>}
        </div>
        {!event.editable && <p className="text-sm text-slate-500">{event.recurring ? t("calendar.readOnlyRecurring") : t("calendar.readOnly")}</p>}
        <div className="flex gap-2">
          {event.editable && <button className="rounded-lg bg-amber-500 px-5 py-3 font-semibold text-white" onClick={onEdit}>{t("form.edit")}</button>}
          <button className="rounded-lg bg-slate-100 px-5 py-3" onClick={onClose}>{t("form.cancel")}</button>
        </div>
      </div>
    </Modal>
  );
}
