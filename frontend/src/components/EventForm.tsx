import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { api, ApiError, type CalendarEvent, type EventInput } from "../lib/api";
import { dayKey, eventRange, localDateTime } from "../lib/dates";
import { Avatar } from "./Avatar";
import { Modal } from "./Modal";

function initialInput(event: CalendarEvent | null, day: Date): EventInput {
  if (event) {
    const { start, end } = eventRange(event);
    return {
      title: event.title, location: event.location, all_day: event.all_day, profile_ids: event.profile_ids,
      start: event.all_day ? event.start : localDateTime(start),
      end: event.all_day ? event.end : localDateTime(end),
    };
  }
  const start = new Date(day);
  const now = new Date();
  start.setHours(dayKey(day) === dayKey(now) ? Math.min(now.getHours() + 1, 22) : 9, 0, 0, 0);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  return { title: "", location: null, all_day: false, profile_ids: [], start: localDateTime(start), end: localDateTime(end) };
}

/** Create or edit an event on the shared family calendar. */
export function EventForm({ event, day, onClose }: { event: CalendarEvent | null; day: Date; onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { data: profiles = [] } = useQuery({ queryKey: ["profiles"], queryFn: api.profiles });
  const [form, setForm] = useState<EventInput>(() => initialInput(event, day));

  const toggleAllDay = (allDay: boolean) =>
    setForm((f) => allDay
      ? { ...f, all_day: true, start: f.start.slice(0, 10), end: f.end.slice(0, 10) }
      : { ...f, all_day: false, start: `${f.start.slice(0, 10)}T09:00`, end: `${f.end.slice(0, 10)}T10:00` });

  const setStart = (value: string) =>
    setForm((f) => {
      if (f.all_day) return { ...f, start: value, end: f.end < value ? value : f.end };
      // Keep the duration when the start moves.
      const duration = new Date(f.end).getTime() - new Date(f.start).getTime();
      return { ...f, start: value, end: localDateTime(new Date(new Date(value).getTime() + Math.max(duration, 15 * 60 * 1000))) };
    });

  const toggleProfile = (id: number) =>
    setForm((f) => ({ ...f, profile_ids: f.profile_ids.includes(id) ? f.profile_ids.filter((p) => p !== id) : [...f.profile_ids, id] }));

  const save = useMutation({
    mutationFn: () => {
      const data = { ...form, title: form.title.trim(), location: form.location?.trim() || null };
      return event ? api.updateEvent(event.id, data) : api.createEvent(data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["events"] });
      onClose();
    },
  });
  const remove = useMutation({
    mutationFn: () => api.deleteEvent(event!.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["events"] });
      onClose();
    },
  });
  const error = (save.error || remove.error) as ApiError | null;

  return (
    <Modal onClose={onClose}>
      <div className="flex flex-col gap-4">
        <h2 className="text-2xl font-bold">{event ? t("calendar.form.editTitle") : t("calendar.form.newTitle")}</h2>
        <input autoFocus className="rounded-lg border p-3 text-lg" placeholder={t("calendar.form.what")} value={form.title}
          onChange={(e) => setForm({ ...form, title: e.target.value })} />

        <div>
          <div className="mb-2 text-sm font-semibold text-slate-600">{t("calendar.form.forWhom")}</div>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => setForm({ ...form, profile_ids: [] })}
              className={`flex flex-col items-center gap-1 rounded-xl p-2 ${form.profile_ids.length === 0 ? "bg-slate-200" : "opacity-60"}`}>
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-slate-500 text-3xl">🏠</span>
              <span className="text-sm">{t("calendar.form.everyone")}</span>
            </button>
            {profiles.filter((p) => !p.hidden).map((p) => {
              const on = form.profile_ids.includes(p.id);
              return (
                <button key={p.id} type="button" onClick={() => toggleProfile(p.id)}
                  className={`flex flex-col items-center gap-1 rounded-xl p-2 ${on ? "bg-amber-100" : "opacity-60"}`}>
                  <Avatar profile={p} size={56} />
                  <span className="text-sm">{p.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        <label className="flex items-center gap-2">
          <input type="checkbox" checked={form.all_day} onChange={(e) => toggleAllDay(e.target.checked)} /> {t("calendar.allDay")}
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 text-sm">{form.all_day ? t("calendar.form.from") : t("calendar.form.start")}
            <input className="rounded border p-2" type={form.all_day ? "date" : "datetime-local"} value={form.start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-sm">{form.all_day ? t("calendar.form.to") : t("calendar.form.end")}
            <input className="rounded border p-2" type={form.all_day ? "date" : "datetime-local"} value={form.end}
              min={form.start} onChange={(e) => setForm({ ...form, end: e.target.value })} />
          </label>
        </div>
        <input className="rounded border p-2" placeholder={t("calendar.form.where")} value={form.location ?? ""}
          onChange={(e) => setForm({ ...form, location: e.target.value })} />

        {error && <p className="text-red-600">{t(`calendar.errors.${error.detail}`, { defaultValue: error.detail })}</p>}
        <div className="flex gap-2">
          <button className="rounded-lg bg-amber-500 px-5 py-3 font-semibold text-white disabled:opacity-50"
            disabled={!form.title.trim() || save.isPending} onClick={() => save.mutate()}>{save.isPending ? "…" : t("form.save")}</button>
          <button className="rounded-lg bg-slate-100 px-5 py-3" onClick={onClose}>{t("form.cancel")}</button>
          {event && (
            <button className="ml-auto rounded-lg px-4 py-3 text-red-600" onClick={() => confirm(t("form.confirmDelete")) && remove.mutate()}>{t("form.delete")}</button>
          )}
        </div>
      </div>
    </Modal>
  );
}

