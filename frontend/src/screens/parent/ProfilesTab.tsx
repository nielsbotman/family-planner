import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { Avatar } from "../../components/Avatar";
import { PhotoInput } from "../../components/MediaInput";
import { api, ApiError, type AgeMode, type Profile, type ProfileInput } from "../../lib/api";

const EMPTY: ProfileInput = {
  name: "", role: "child", color: "#22C55E", avatar_emoji: "🐻", avatar_url: null, age_mode: "pre_reader", hidden: false, sort_order: 10, pin: "",
};

export function ProfilesTab({ currentParentId }: { currentParentId: number }) {
  const { t } = useTranslation();
  const { data: profiles = [] } = useQuery({ queryKey: ["profiles"], queryFn: api.profiles });
  const [editing, setEditing] = useState<{ id: number | null; form: ProfileInput } | null>(null);

  const start = (p?: Profile) =>
    setEditing(p ? { id: p.id, form: { ...p, pin: "" } } : { id: null, form: EMPTY });

  return (
    <div className="flex flex-col gap-3">
      {profiles.map((p) => (
        <div key={p.id} className="flex items-center gap-3 rounded-xl border p-3">
          <Avatar profile={p} size={44} />
          <div className="flex-1">
            <div className="font-semibold">{p.name} {p.hidden && "🙈"}</div>
            <div className="text-sm text-slate-500">{t(`form.${p.role}`)} · {t(`form.${p.age_mode}`)} · {p.points} ⭐</div>
          </div>
          <button className="rounded bg-slate-100 px-3 py-2 text-sm" onClick={() => start(p)}>{t("form.edit")}</button>
        </div>
      ))}
      <button className="self-start rounded bg-amber-500 px-4 py-2 font-semibold text-white" onClick={() => start()}>+ {t("form.add")}</button>
      {editing && <ProfileForm key={editing.id ?? "new"} id={editing.id} initial={editing.form} canDelete={editing.id !== null && editing.id !== currentParentId} onClose={() => setEditing(null)} />}
    </div>
  );
}

function ProfileForm({ id, initial, canDelete, onClose }: { id: number | null; initial: ProfileInput; canDelete: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [form, setForm] = useState(initial);
  const set = <K extends keyof ProfileInput>(key: K, value: ProfileInput[K]) => setForm((f) => ({ ...f, [key]: value }));

  const save = useMutation({
    mutationFn: () => {
      const payload = { ...form, pin: form.role === "parent" && form.pin ? form.pin : null };
      return id === null ? api.createProfile(payload) : api.updateProfile(id, payload);
    },
    onSuccess: () => { queryClient.invalidateQueries(); onClose(); },
  });
  const remove = useMutation({
    mutationFn: () => api.deleteProfile(id!),
    onSuccess: () => { queryClient.invalidateQueries(); onClose(); },
  });

  return (
    <div className="flex flex-col gap-3 rounded-xl border-2 border-amber-300 p-4">
      <input className="rounded border p-2" placeholder={t("form.name")} value={form.name} onChange={(e) => set("name", e.target.value)} />
      <div className="flex flex-wrap items-center gap-3">
        <select className="rounded border p-2" value={form.role} onChange={(e) => set("role", e.target.value as ProfileInput["role"])}>
          <option value="parent">{t("form.parent")}</option>
          <option value="child">{t("form.child")}</option>
        </select>
        <label className="flex items-center gap-1">{t("form.color")} <input type="color" value={form.color} onChange={(e) => set("color", e.target.value)} /></label>
        <label className="flex items-center gap-1">{t("form.avatar")} <input className="w-14 rounded border p-1 text-2xl" value={form.avatar_emoji} onChange={(e) => set("avatar_emoji", e.target.value)} /></label>
      </div>
      <PhotoInput value={form.avatar_url} onChange={(url) => set("avatar_url", url)} />
      <label className="flex flex-col gap-1 text-sm">{t("form.ageMode")}
        <select className="rounded border p-2" value={form.age_mode} onChange={(e) => set("age_mode", e.target.value as AgeMode)}>
          {(["pre_reader", "early_reader", "reader"] as const).map((m) => <option key={m} value={m}>{t(`form.${m}`)}</option>)}
        </select>
      </label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={form.hidden} onChange={(e) => set("hidden", e.target.checked)} /> {t("form.hidden")}</label>
      {form.role === "parent" && (
        <input className="rounded border p-2" inputMode="numeric" type="password" value={form.pin ?? ""}
          placeholder={id === null ? t("form.pin") : `${t("form.pin")} — ${t("form.pinKeep")}`}
          onChange={(e) => set("pin", e.target.value.replace(/\D/g, ""))} />
      )}
      {(save.error || remove.error) && <p className="text-red-600">{((save.error || remove.error) as ApiError).detail}</p>}
      <div className="flex gap-2">
        <button className="rounded bg-amber-500 px-4 py-2 font-semibold text-white disabled:opacity-50" disabled={!form.name} onClick={() => save.mutate()}>{t("form.save")}</button>
        <button className="rounded bg-slate-100 px-4 py-2" onClick={onClose}>{t("form.cancel")}</button>
        {canDelete && <button className="ml-auto rounded px-4 py-2 text-red-600" onClick={() => confirm(t("form.confirmDelete")) && remove.mutate()}>{t("form.delete")}</button>}
      </div>
    </div>
  );
}
