import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { Avatar } from "../components/Avatar";
import { LangToggle } from "../components/LangToggle";
import { TodayStrip } from "../components/TodayStrip";
import { api } from "../lib/api";
import { currentTimeOfDay, TIME_EMOJI } from "../lib/time";

/** The wall screen's start: the time of day as a picture, and everyone's face to tap. */
export function Home() {
  const { t } = useTranslation();
  const { data: profiles = [] } = useQuery({ queryKey: ["profiles"], queryFn: api.profiles });
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const timeOfDay = currentTimeOfDay(now);
  const visible = profiles.filter((p) => !p.hidden);
  const children = visible.filter((p) => p.role === "child");
  const parents = visible.filter((p) => p.role === "parent");

  return (
    <div className="flex h-full flex-col p-6">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <span className="text-7xl">{TIME_EMOJI[timeOfDay]}</span>
          <div>
            <div className="text-3xl font-extrabold">{t(`time.${timeOfDay}`)}</div>
            <div className="text-xl text-slate-500">
              {now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })} · {now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <LangToggle />
          <Link to="/parent" className="rounded-full bg-white/80 px-3 py-2 text-2xl shadow" aria-label={t("home.parents")}>⚙️</Link>
        </div>
      </header>

      <div className="mt-4"><TodayStrip /></div>

      <main className="flex flex-1 flex-wrap items-center justify-center gap-12">
        {children.map((child) => (
          <Link key={child.id} to={`/kid/${child.id}`} className="flex flex-col items-center gap-4 active:scale-95 transition">
            <Avatar profile={child} size={220} />
            <span className="text-4xl font-extrabold" style={{ color: child.color }}>{child.name}</span>
          </Link>
        ))}
      </main>

      {parents.length > 0 && (
        <footer className="flex justify-center gap-6 opacity-80">
          {parents.map((parent) => (
            <div key={parent.id} className="flex items-center gap-2">
              <Avatar profile={parent} size={48} />
              <span className="text-lg font-semibold">{parent.name}</span>
            </div>
          ))}
        </footer>
      )}
    </div>
  );
}
