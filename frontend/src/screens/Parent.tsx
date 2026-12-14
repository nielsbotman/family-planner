import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { Avatar } from "../components/Avatar";
import { LangToggle } from "../components/LangToggle";
import { api, ApiError, type ProfileInput } from "../lib/api";
import { ProfilesTab } from "./parent/ProfilesTab";
import { RequestsTab } from "./parent/RequestsTab";
import { RewardsTab } from "./parent/RewardsTab";
import { RoutinesTab } from "./parent/RoutinesTab";

const TABS = ["requests", "profiles", "routines", "rewards"] as const;
type Tab = (typeof TABS)[number];

/** Parent area: works on the wall tablet and on a phone. Protected by a PIN. */
export function Parent() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: api.me });
  const { data: pending = [] } = useQuery({
    queryKey: ["requests", "pending"],
    queryFn: () => api.rewardRequests({ status: "pending" }),
    enabled: !!me?.parent,
  });
  const [tab, setTab] = useState<Tab>("requests");

  const logout = useMutation({ mutationFn: api.logout, onSuccess: () => queryClient.invalidateQueries({ queryKey: ["me"] }) });

  if (!me) return null;
  if (me.needs_setup) return <Setup />;
  if (!me.parent) return <Login />;

  return (
    <div className="mx-auto flex min-h-full max-w-3xl flex-col gap-4 bg-white p-4 text-base select-text">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <Avatar profile={me.parent} size={44} />
          <span className="text-lg font-bold">{me.parent.name}</span>
        </div>
        <div className="flex items-center gap-2">
          <LangToggle />
          <Link to="/" className="rounded bg-slate-100 px-3 py-2 text-sm">🏠 {t("parent.toWall")}</Link>
          <button className="rounded bg-slate-100 px-3 py-2 text-sm" onClick={() => logout.mutate()}>{t("parent.logout")}</button>
        </div>
      </header>
      <nav className="flex gap-1 overflow-x-auto border-b">
        {TABS.map((key) => (
          <button key={key} onClick={() => setTab(key)}
            className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-semibold ${tab === key ? "border-amber-500 text-amber-700" : "border-transparent text-slate-500"}`}>
            {t(`parent.tabs.${key}`)}
            {key === "requests" && pending.length > 0 && <span className="ml-1 rounded-full bg-red-500 px-2 text-xs text-white">{pending.length}</span>}
          </button>
        ))}
      </nav>
      {tab === "requests" && <RequestsTab />}
      {tab === "profiles" && <ProfilesTab currentParentId={me.parent.id} />}
      {tab === "routines" && <RoutinesTab />}
      {tab === "rewards" && <RewardsTab />}
    </div>
  );
}

function Setup() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<ProfileInput>({
    name: "", role: "parent", color: "#3B82F6", avatar_emoji: "🧔", avatar_url: null, age_mode: "reader", hidden: false, sort_order: 0, pin: "",
  });
  const setup = useMutation({ mutationFn: () => api.setup(form), onSuccess: () => queryClient.invalidateQueries() });

  return (
    <div className="mx-auto flex max-w-md flex-col gap-4 p-6 select-text">
      <h1 className="text-2xl font-bold">{t("parent.setupTitle")}</h1>
      <p className="text-slate-600">{t("parent.setupHint")}</p>
      <input className="rounded border p-3" placeholder={t("form.name")} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      <div className="flex items-center gap-3">
        <label>{t("form.color")}</label>
        <input type="color" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} />
        <label>{t("form.avatar")}</label>
        <input className="w-16 rounded border p-2 text-2xl" value={form.avatar_emoji} onChange={(e) => setForm({ ...form, avatar_emoji: e.target.value })} />
      </div>
      <input className="rounded border p-3" inputMode="numeric" type="password" placeholder={t("form.pin")} value={form.pin ?? ""}
        onChange={(e) => setForm({ ...form, pin: e.target.value.replace(/\D/g, "") })} />
      {setup.error && <p className="text-red-600">{(setup.error as ApiError).detail}</p>}
      <button className="rounded bg-amber-500 p-3 font-bold text-white disabled:opacity-50" disabled={!form.name || (form.pin ?? "").length < 4}
        onClick={() => setup.mutate()}>{t("form.save")}</button>
    </div>
  );
}

function Login() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { data: profiles = [] } = useQuery({ queryKey: ["profiles"], queryFn: api.profiles });
  const parents = profiles.filter((p) => p.role === "parent" && p.has_pin);
  const [selected, setSelected] = useState<number | null>(null);
  const [pin, setPin] = useState("");
  const login = useMutation({
    mutationFn: () => api.login(selected ?? parents[0].id, pin),
    onSuccess: () => queryClient.invalidateQueries(),
    onError: () => setPin(""),
  });
  const chosen = selected ?? parents[0]?.id;

  const press = (digit: string) => setPin((p) => (p + digit).slice(0, 8));

  return (
    <div className="mx-auto flex max-w-sm flex-col items-center gap-6 p-6">
      <div className="flex w-full justify-between">
        <Link to="/" className="rounded bg-slate-100 px-3 py-2">🏠</Link>
        <LangToggle />
      </div>
      <h1 className="text-2xl font-bold">{t("parent.loginTitle")}</h1>
      <div className="flex gap-4">
        {parents.map((p) => (
          <button key={p.id} onClick={() => setSelected(p.id)} className={`flex flex-col items-center gap-1 rounded-xl p-2 ${chosen === p.id ? "bg-amber-100" : ""}`}>
            <Avatar profile={p} size={64} />
            <span className="font-semibold">{p.name}</span>
          </button>
        ))}
      </div>
      <div className="flex h-8 gap-2 text-3xl" aria-label={t("parent.enterPin")}>{"●".repeat(pin.length) || <span className="text-base text-slate-400">{t("parent.enterPin")}</span>}</div>
      {login.isError && <p className="text-red-600">{t("parent.wrongPin")}</p>}
      <div className="grid grid-cols-3 gap-3">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
          <button key={d} onClick={() => press(d)} className="h-16 w-16 rounded-full bg-slate-100 text-2xl font-bold active:bg-slate-200">{d}</button>
        ))}
        <button onClick={() => setPin((p) => p.slice(0, -1))} className="h-16 w-16 rounded-full text-2xl">⌫</button>
        <button onClick={() => press("0")} className="h-16 w-16 rounded-full bg-slate-100 text-2xl font-bold active:bg-slate-200">0</button>
        <button onClick={() => login.mutate()} disabled={pin.length < 4} className="h-16 w-16 rounded-full bg-amber-500 text-2xl text-white disabled:opacity-40">✓</button>
      </div>
    </div>
  );
}
