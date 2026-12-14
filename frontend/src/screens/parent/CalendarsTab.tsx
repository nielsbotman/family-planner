import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { api, ApiError, type CalendarSource } from "../../lib/api";

/** Connect iCloud, then choose per calendar: show it, whose it is, and which one is the family calendar. */
export function CalendarsTab() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { data: accounts = [] } = useQuery({ queryKey: ["calendar-accounts"], queryFn: api.calendarAccounts });
  const { data: profiles = [] } = useQuery({ queryKey: ["profiles"], queryFn: api.profiles });

  const update = useMutation({
    mutationFn: ({ source, patch }: { source: CalendarSource; patch: Partial<CalendarSource> }) =>
      api.updateCalendarSource(source.id, {
        profile_id: patch.profile_id !== undefined ? patch.profile_id : source.profile_id,
        visible: patch.visible ?? source.visible,
        is_family_target: patch.is_family_target ?? source.is_family_target,
      }),
    onSettled: () => queryClient.invalidateQueries(),
  });
  const disconnect = useMutation({
    mutationFn: (id: number) => api.disconnectCalendar(id),
    onSettled: () => queryClient.invalidateQueries(),
  });

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-slate-600">
        {t("calendars.intro")}{" "}
        <a className="text-amber-700 underline" href="https://support.apple.com/102654" target="_blank" rel="noreferrer">{t("calendars.howTo")}</a>
      </p>

      {accounts.map((account) => (
        <div key={account.id} className="flex flex-col gap-3 rounded-xl border p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-2xl">📅</span>
            <span className="flex-1 font-semibold">{account.username}</span>
            <button className="text-sm text-red-600" onClick={() => confirm(t("form.confirmDelete")) && disconnect.mutate(account.id)}>{t("calendars.disconnect")}</button>
          </div>
          <div className="text-xs text-slate-500">
            {t("calendars.lastSync", { time: account.last_sync_at ? new Date(account.last_sync_at + "Z").toLocaleString() : t("calendars.never") })}
          </div>
          {account.last_error && <div className="rounded bg-red-50 p-2 text-sm text-red-700">{t("calendars.syncError", { error: account.last_error })}</div>}

          {account.sources.map((source) => (
            <div key={source.id} className={`flex flex-col gap-2 rounded-lg p-3 ${source.is_family_target ? "bg-amber-50 ring-2 ring-amber-300" : "bg-slate-50"}`}>
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex flex-1 items-center gap-2 font-medium">
                  <input type="checkbox" checked={source.visible} disabled={source.is_family_target}
                    onChange={(e) => update.mutate({ source, patch: { visible: e.target.checked } })} />
                  {source.name}
                </label>
                <label className="flex items-center gap-1 text-sm">
                  <input type="radio" name="family-target" checked={source.is_family_target}
                    onChange={() => update.mutate({ source, patch: { is_family_target: true } })} />
                  {t("calendars.family")}
                </label>
              </div>
              {source.is_family_target ? (
                <p className="text-xs text-slate-600">{t("calendars.familyHint")}</p>
              ) : (
                <label className="flex items-center gap-2 text-sm">{t("calendars.whose")}
                  <select className="rounded border p-1" value={source.profile_id ?? ""}
                    onChange={(e) => update.mutate({ source, patch: { profile_id: e.target.value ? Number(e.target.value) : null } })}>
                    <option value="">{t("calendars.everyone")}</option>
                    {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </label>
              )}
            </div>
          ))}
        </div>
      ))}

      <ConnectForm />
    </div>
  );
}

function ConnectForm() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [server, setServer] = useState("");
  const [advanced, setAdvanced] = useState(false);

  const connect = useMutation({
    mutationFn: () => api.connectCalendar(username.trim(), password.trim(), server.trim() || null),
    onSuccess: () => {
      setUsername("");
      setPassword("");
      queryClient.invalidateQueries();
    },
  });

  return (
    <div className="flex flex-col gap-2 rounded-xl border-2 border-dashed p-3">
      <input className="rounded border p-2" type="email" autoComplete="off" placeholder={t("calendars.appleId")} value={username} onChange={(e) => setUsername(e.target.value)} />
      <input className="rounded border p-2" type="password" autoComplete="off" placeholder={t("calendars.appPassword")} value={password} onChange={(e) => setPassword(e.target.value)} />
      {advanced ? (
        <input className="rounded border p-2" placeholder={t("calendars.server")} value={server} onChange={(e) => setServer(e.target.value)} />
      ) : (
        <button type="button" className="self-start text-xs text-slate-500 underline" onClick={() => setAdvanced(true)}>{t("calendars.advanced")}</button>
      )}
      {connect.isError && (
        <p className="text-sm text-red-600">{(connect.error as ApiError).status === 400 ? t("calendars.connectFailed") : (connect.error as ApiError).detail}</p>
      )}
      <button className="self-start rounded bg-amber-500 px-4 py-2 font-semibold text-white disabled:opacity-50"
        disabled={!username || !password || connect.isPending} onClick={() => connect.mutate()}>
        {connect.isPending ? "…" : t("calendars.connect")}
      </button>
    </div>
  );
}
