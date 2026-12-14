import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { api } from "../lib/api";
import { Avatar } from "./Avatar";

/**
 * Parent picks their face and types their PIN. Without "remember me" the session lasts
 * 10 minutes, so the wall tablet drops back to kid mode by itself.
 */
export function PinLogin({ onSuccess }: { onSuccess?: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { data: profiles = [] } = useQuery({ queryKey: ["profiles"], queryFn: api.profiles });
  const parents = profiles.filter((p) => p.role === "parent" && p.has_pin);
  const [selected, setSelected] = useState<number | null>(null);
  const [pin, setPin] = useState("");
  const [remember, setRemember] = useState(false);
  const chosen = selected ?? parents[0]?.id;

  const login = useMutation({
    mutationFn: () => api.login(chosen!, pin, remember),
    onSuccess: () => {
      queryClient.invalidateQueries();
      onSuccess?.();
    },
    onError: () => setPin(""),
  });

  const press = (digit: string) => setPin((p) => (p + digit).slice(0, 8));

  return (
    <div className="flex flex-col items-center gap-5">
      <h1 className="text-2xl font-bold">{t("parent.loginTitle")}</h1>
      <div className="flex gap-4">
        {parents.map((p) => (
          <button key={p.id} onClick={() => setSelected(p.id)} className={`flex flex-col items-center gap-1 rounded-xl p-2 ${chosen === p.id ? "bg-amber-100" : ""}`}>
            <Avatar profile={p} size={64} />
            <span className="font-semibold">{p.name}</span>
          </button>
        ))}
      </div>
      <div className="flex h-8 gap-2 text-3xl" aria-label={t("parent.enterPin")}>
        {"●".repeat(pin.length) || <span className="text-base text-slate-400">{t("parent.enterPin")}</span>}
      </div>
      {login.isError && <p className="text-red-600">{t("parent.wrongPin")}</p>}
      <div className="grid grid-cols-3 gap-3">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
          <button key={d} onClick={() => press(d)} className="h-16 w-16 rounded-full bg-slate-100 text-2xl font-bold active:bg-slate-200">{d}</button>
        ))}
        <button onClick={() => setPin((p) => p.slice(0, -1))} className="h-16 w-16 rounded-full text-2xl" aria-label="⌫">⌫</button>
        <button onClick={() => press("0")} className="h-16 w-16 rounded-full bg-slate-100 text-2xl font-bold active:bg-slate-200">0</button>
        <button onClick={() => login.mutate()} disabled={pin.length < 4 || !chosen} className="h-16 w-16 rounded-full bg-amber-500 text-2xl text-white disabled:opacity-40" aria-label={t("parent.login")}>✓</button>
      </div>
      <label className="flex max-w-xs items-center gap-2 text-sm text-slate-600">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
        {t("pin.remember")}
      </label>
    </div>
  );
}
