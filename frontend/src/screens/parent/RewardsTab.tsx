import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { PhotoInput } from "../../components/MediaInput";
import { api, ApiError, type Reward, type RewardInput } from "../../lib/api";
import { useLocalized } from "../../lib/localized";

const EMPTY: RewardInput = { name_nl: "", name_en: "", emoji: "🎁", image_url: null, cost: 10, active: true };

/** The reward catalogue the family agrees on. Rewards are deactivated, not deleted, to keep history intact. */
export function RewardsTab() {
  const { t } = useTranslation();
  const { pick } = useLocalized();
  const { data: rewards = [] } = useQuery({ queryKey: ["rewards", "all"], queryFn: () => api.rewards(true) });
  const [editing, setEditing] = useState<{ id: number | null; form: RewardInput } | null>(null);

  const start = (r?: Reward) => setEditing(r ? { id: r.id, form: { ...r } } : { id: null, form: EMPTY });

  return (
    <div className="flex flex-col gap-3">
      {rewards.map((r) => (
        <div key={r.id} className={`flex items-center gap-3 rounded-xl border p-3 ${r.active ? "" : "opacity-50"}`}>
          {r.image_url ? <img src={r.image_url} alt="" className="h-10 w-10 rounded object-cover" /> : <span className="text-3xl">{r.emoji}</span>}
          <div className="flex-1 font-semibold">{pick(r, "name")}</div>
          <div>{r.cost} ⭐</div>
          <button className="rounded bg-slate-100 px-3 py-2 text-sm" onClick={() => start(r)}>{t("form.edit")}</button>
        </div>
      ))}
      <button className="self-start rounded bg-amber-500 px-4 py-2 font-semibold text-white" onClick={() => start()}>+ {t("form.add")}</button>
      {editing && <RewardForm key={editing.id ?? "new"} id={editing.id} initial={editing.form} onClose={() => setEditing(null)} />}
    </div>
  );
}

function RewardForm({ id, initial, onClose }: { id: number | null; initial: RewardInput; onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [form, setForm] = useState(initial);
  const save = useMutation({
    mutationFn: () => (id === null ? api.createReward(form) : api.updateReward(id, form)),
    onSuccess: () => { queryClient.invalidateQueries(); onClose(); },
  });

  return (
    <div className="flex flex-col gap-3 rounded-xl border-2 border-amber-300 p-4">
      <div className="flex items-center gap-2">
        <input className="w-14 rounded border p-1 text-center text-2xl" aria-label={t("form.emoji")} value={form.emoji} onChange={(e) => setForm({ ...form, emoji: e.target.value })} />
        <input className="min-w-0 flex-1 rounded border p-2" placeholder={t("form.nameNl")} value={form.name_nl} onChange={(e) => setForm({ ...form, name_nl: e.target.value })} />
        <input className="min-w-0 flex-1 rounded border p-2" placeholder={t("form.nameEn")} value={form.name_en} onChange={(e) => setForm({ ...form, name_en: e.target.value })} />
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-1">{t("form.cost")} <input type="number" min={1} className="w-20 rounded border p-1" value={form.cost} onChange={(e) => setForm({ ...form, cost: Number(e.target.value) })} /></label>
        <label className="flex items-center gap-1"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> {t("form.active")}</label>
        <PhotoInput value={form.image_url} onChange={(url) => setForm({ ...form, image_url: url })} />
      </div>
      {save.error && <p className="text-red-600">{(save.error as ApiError).detail}</p>}
      <div className="flex gap-2">
        <button className="rounded bg-amber-500 px-4 py-2 font-semibold text-white disabled:opacity-50" disabled={!form.name_nl || !form.name_en || form.cost < 1} onClick={() => save.mutate()}>{t("form.save")}</button>
        <button className="rounded bg-slate-100 px-4 py-2" onClick={onClose}>{t("form.cancel")}</button>
      </div>
    </div>
  );
}
