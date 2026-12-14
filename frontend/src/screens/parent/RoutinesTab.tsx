import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { PhotoInput, VoiceInput } from "../../components/MediaInput";
import { api, ApiError, type Routine, type RoutineInput, type StepInput, type TimeOfDay } from "../../lib/api";
import { useLocalized } from "../../lib/localized";
import { TIME_EMOJI } from "../../lib/time";

const NEW_STEP: StepInput = { label_nl: "", label_en: "", emoji: "⭐", image_url: null, audio_url: null, points: 1 };

export function RoutinesTab() {
  const { t } = useTranslation();
  const { pick } = useLocalized();
  const { data: routines = [] } = useQuery({ queryKey: ["routines"], queryFn: api.routines });
  const { data: profiles = [] } = useQuery({ queryKey: ["profiles"], queryFn: api.profiles });
  const [editing, setEditing] = useState<{ id: number | null; form: RoutineInput } | null>(null);
  const byId = new Map(profiles.map((p) => [p.id, p]));

  const start = (r?: Routine) => {
    if (r) {
      setEditing({ id: r.id, form: { ...r, steps: r.steps.map(({ id: _id, position: _p, ...rest }) => rest) } });
    } else {
      const firstChild = profiles.find((p) => p.role === "child") ?? profiles[0];
      setEditing({ id: null, form: { profile_id: firstChild?.id ?? 0, name_nl: "", name_en: "", time_of_day: "morning", weekdays: [1, 2, 3, 4, 5, 6, 7], steps: [{ ...NEW_STEP }] } });
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {routines.map((r) => (
        <div key={r.id} className="flex items-center gap-3 rounded-xl border p-3" style={{ borderLeft: `6px solid ${byId.get(r.profile_id)?.color}` }}>
          <span className="text-3xl">{TIME_EMOJI[r.time_of_day]}</span>
          <div className="flex-1">
            <div className="font-semibold">{byId.get(r.profile_id)?.name} · {pick(r, "name")}</div>
            <div className="text-xl">{r.steps.map((s) => s.emoji).join(" ")}</div>
          </div>
          <button className="rounded bg-slate-100 px-3 py-2 text-sm" onClick={() => start(r)}>{t("form.edit")}</button>
        </div>
      ))}
      <button className="self-start rounded bg-amber-500 px-4 py-2 font-semibold text-white" onClick={() => start()}>+ {t("form.add")}</button>
      {editing && <RoutineForm key={editing.id ?? "new"} id={editing.id} initial={editing.form} onClose={() => setEditing(null)} />}
    </div>
  );
}

function RoutineForm({ id, initial, onClose }: { id: number | null; initial: RoutineInput; onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { data: profiles = [] } = useQuery({ queryKey: ["profiles"], queryFn: api.profiles });
  const [form, setForm] = useState(initial);
  const weekdayNames = t("weekdays", { returnObjects: true }) as string[];

  const setStep = (index: number, patch: Partial<StepInput>) =>
    setForm((f) => ({ ...f, steps: f.steps.map((s, i) => (i === index ? { ...s, ...patch } : s)) }));
  const moveStep = (index: number, delta: number) =>
    setForm((f) => {
      const steps = [...f.steps];
      const target = index + delta;
      if (target < 0 || target >= steps.length) return f;
      [steps[index], steps[target]] = [steps[target], steps[index]];
      return { ...f, steps };
    });

  const save = useMutation({
    mutationFn: () => (id === null ? api.createRoutine(form) : api.updateRoutine(id, form)),
    onSuccess: () => { queryClient.invalidateQueries(); onClose(); },
  });
  const remove = useMutation({
    mutationFn: () => api.deleteRoutine(id!),
    onSuccess: () => { queryClient.invalidateQueries(); onClose(); },
  });

  const valid = form.name_nl && form.name_en && form.steps.every((s) => s.label_nl && s.label_en);

  return (
    <div className="flex flex-col gap-3 rounded-xl border-2 border-amber-300 p-4">
      <div className="grid grid-cols-2 gap-2">
        <input className="rounded border p-2" placeholder={t("form.nameNl")} value={form.name_nl} onChange={(e) => setForm({ ...form, name_nl: e.target.value })} />
        <input className="rounded border p-2" placeholder={t("form.nameEn")} value={form.name_en} onChange={(e) => setForm({ ...form, name_en: e.target.value })} />
        <label className="flex flex-col text-sm">{t("form.profile")}
          <select className="rounded border p-2" value={form.profile_id} onChange={(e) => setForm({ ...form, profile_id: Number(e.target.value) })}>
            {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col text-sm">{t("form.timeOfDay")}
          <select className="rounded border p-2" value={form.time_of_day} onChange={(e) => setForm({ ...form, time_of_day: e.target.value as TimeOfDay })}>
            {(["morning", "afternoon", "evening"] as const).map((v) => <option key={v} value={v}>{TIME_EMOJI[v]} {t(`time.${v}`)}</option>)}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-1">
        {weekdayNames.map((name, i) => {
          const day = i + 1;
          const on = form.weekdays.includes(day);
          return (
            <button key={day} type="button" className={`rounded px-3 py-1 text-sm ${on ? "bg-amber-500 text-white" : "bg-slate-100"}`}
              onClick={() => setForm({ ...form, weekdays: on ? form.weekdays.filter((d) => d !== day) : [...form.weekdays, day] })}>{name}</button>
          );
        })}
      </div>

      <h3 className="font-semibold">{t("form.steps")}</h3>
      {form.steps.map((step, i) => (
        <div key={i} className="flex flex-col gap-2 rounded-lg bg-slate-50 p-3">
          <div className="flex items-center gap-2">
            <input className="w-14 rounded border p-1 text-center text-2xl" aria-label={t("form.emoji")} value={step.emoji} onChange={(e) => setStep(i, { emoji: e.target.value })} />
            <input className="min-w-0 flex-1 rounded border p-2" placeholder={t("form.labelNl")} value={step.label_nl} onChange={(e) => setStep(i, { label_nl: e.target.value })} />
            <input className="min-w-0 flex-1 rounded border p-2" placeholder={t("form.labelEn")} value={step.label_en} onChange={(e) => setStep(i, { label_en: e.target.value })} />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1 text-sm">⭐ <input type="number" min={0} max={100} className="w-16 rounded border p-1" value={step.points} onChange={(e) => setStep(i, { points: Number(e.target.value) })} /></label>
            <PhotoInput value={step.image_url} onChange={(url) => setStep(i, { image_url: url })} />
            <VoiceInput value={step.audio_url} onChange={(url) => setStep(i, { audio_url: url })} />
            <div className="ml-auto flex gap-1">
              <button type="button" className="rounded bg-white px-2 py-1" onClick={() => moveStep(i, -1)}>↑</button>
              <button type="button" className="rounded bg-white px-2 py-1" onClick={() => moveStep(i, 1)}>↓</button>
              <button type="button" className="rounded bg-white px-2 py-1 text-red-600" onClick={() => setForm({ ...form, steps: form.steps.filter((_, j) => j !== i) })}>✕</button>
            </div>
          </div>
        </div>
      ))}
      <button type="button" className="self-start rounded bg-slate-100 px-3 py-2 text-sm" onClick={() => setForm({ ...form, steps: [...form.steps, { ...NEW_STEP }] })}>+ {t("form.addStep")}</button>

      {(save.error || remove.error) && <p className="text-red-600">{((save.error || remove.error) as ApiError).detail}</p>}
      <div className="flex gap-2">
        <button className="rounded bg-amber-500 px-4 py-2 font-semibold text-white disabled:opacity-50" disabled={!valid} onClick={() => save.mutate()}>{t("form.save")}</button>
        <button className="rounded bg-slate-100 px-4 py-2" onClick={onClose}>{t("form.cancel")}</button>
        {id !== null && <button className="ml-auto rounded px-4 py-2 text-red-600" onClick={() => confirm(t("form.confirmDelete")) && remove.mutate()}>{t("form.delete")}</button>}
      </div>
    </div>
  );
}
