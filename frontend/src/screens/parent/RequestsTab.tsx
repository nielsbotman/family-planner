import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { Avatar } from "../../components/Avatar";
import { api, ApiError } from "../../lib/api";
import { useLocalized } from "../../lib/localized";

export function RequestsTab() {
  const { t } = useTranslation();
  const { pick } = useLocalized();
  const queryClient = useQueryClient();
  const { data: profiles = [] } = useQuery({ queryKey: ["profiles"], queryFn: api.profiles });
  const { data: requests = [] } = useQuery({ queryKey: ["requests", "all"], queryFn: () => api.rewardRequests() });
  const byId = new Map(profiles.map((p) => [p.id, p]));

  const decide = useMutation({
    mutationFn: ({ id, approve }: { id: number; approve: boolean }) => (approve ? api.approveRequest(id) : api.rejectRequest(id)),
    onSettled: () => queryClient.invalidateQueries(),
  });

  const pending = requests.filter((r) => r.status === "pending");
  const decided = requests.filter((r) => r.status !== "pending").slice(0, 10);

  return (
    <div className="flex flex-col gap-3">
      {pending.length === 0 && <p className="text-slate-500">{t("parent.noRequests")}</p>}
      {decide.error && <p className="text-red-600">{(decide.error as ApiError).detail}</p>}
      {pending.map((r) => {
        const kid = byId.get(r.profile_id);
        return (
          <div key={r.id} className="flex flex-wrap items-center gap-3 rounded-xl border p-3">
            {kid && <Avatar profile={kid} size={48} />}
            <div className="min-w-0 flex-1">
              <div className="text-sm text-slate-500">{t("parent.asksFor", { name: kid?.name })}</div>
              <div className="text-lg font-semibold">{r.reward.emoji} {pick(r.reward, "name")} · {r.reward.cost} ⭐</div>
            </div>
            <div className="flex w-full gap-2 sm:w-auto">
              <button className="flex-1 rounded bg-green-600 px-3 py-2 text-white" onClick={() => decide.mutate({ id: r.id, approve: true })}>{t("parent.approve")}</button>
              <button className="flex-1 rounded bg-slate-200 px-3 py-2" onClick={() => decide.mutate({ id: r.id, approve: false })}>{t("parent.reject")}</button>
            </div>
          </div>
        );
      })}
      {decided.length > 0 && (
        <>
          <h3 className="mt-4 text-sm font-semibold text-slate-500">{t("parent.history")}</h3>
          {decided.map((r) => (
            <div key={r.id} className="flex items-center gap-2 text-sm text-slate-600">
              <span>{r.status === "approved" ? "✅" : "❌"}</span>
              <span>{byId.get(r.profile_id)?.name}</span>
              <span>{r.reward.emoji} {pick(r.reward, "name")}</span>
              <span className="ml-auto">{new Date(r.decided_at ?? r.requested_at).toLocaleDateString()}</span>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
