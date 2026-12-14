import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";

import { Avatar } from "../components/Avatar";
import { celebrate } from "../components/celebrate";
import { StarJar } from "../components/StarJar";
import { api, type RoutineToday, type StepToday, type TimeOfDay } from "../lib/api";
import { useLocalized } from "../lib/localized";
import { playFanfare, playStar, speak } from "../lib/sound";
import { currentTimeOfDay, TIME_EMOJI } from "../lib/time";

const UNDO_MS = 5000;

/**
 * A child's routine on the wall. Built for a child who can't read:
 * big pictures, tap = done, the next step pulses and is read aloud.
 */
export function KidRoutine() {
  const profileId = Number(useParams().profileId);
  const { t } = useTranslation();
  const { lang, pick } = useLocalized();
  const queryClient = useQueryClient();

  const { data: profiles = [] } = useQuery({ queryKey: ["profiles"], queryFn: api.profiles });
  const { data: routines = [] } = useQuery({ queryKey: ["today", profileId], queryFn: () => api.routinesToday(profileId) });
  const { data: rewards = [] } = useQuery({ queryKey: ["rewards"], queryFn: () => api.rewards() });
  const profile = profiles.find((p) => p.id === profileId);

  const [chosen, setChosen] = useState<TimeOfDay | null>(null);
  const [undo, setUndo] = useState<StepToday | null>(null);
  const [flyingFrom, setFlyingFrom] = useState<{ id: number; dx: number; dy: number } | null>(null);
  const jarRef = useRef<HTMLDivElement>(null);
  const undoTimer = useRef<number | undefined>(undefined);

  // Default to the routine for "now"; fall back to the first unfinished one.
  const active: RoutineToday | undefined =
    routines.find((r) => r.time_of_day === chosen) ??
    routines.find((r) => r.time_of_day === currentTimeOfDay()) ??
    routines.find((r) => !r.done) ??
    routines[0];
  const nextStep = active?.steps.find((s) => !s.done);

  const nextGoal = rewards.map((r) => r.cost).filter((c) => c > (profile?.points ?? 0)).sort((a, b) => a - b)[0] ?? null;

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["today", profileId] });
    queryClient.invalidateQueries({ queryKey: ["profiles"] });
  };

  const complete = useMutation({
    mutationFn: (step: StepToday) => api.completeStep(step.id),
    onSuccess: (result, step) => {
      playStar();
      window.clearTimeout(undoTimer.current);
      setUndo(step);
      undoTimer.current = window.setTimeout(() => setUndo(null), UNDO_MS);
      if (result.routine_done && profile) {
        setTimeout(() => {
          playFanfare();
          celebrate(profile.color);
          speak(t("routine.allDone"), lang);
        }, 500);
      } else if (active) {
        const following = active.steps.find((s) => !s.done && s.id !== step.id);
        if (following) setTimeout(() => speak(pick(following, "label"), lang, following.audio_url), 900);
      }
      refresh();
    },
  });

  const revert = useMutation({
    mutationFn: (step: StepToday) => api.undoStep(step.id),
    onSuccess: () => {
      setUndo(null);
      refresh();
    },
  });

  // Read the next step aloud when a routine is opened.
  const announced = useRef<number | null>(null);
  useEffect(() => {
    if (active && nextStep && announced.current !== active.id) {
      announced.current = active.id;
      speak(pick(nextStep, "label"), lang, nextStep.audio_url);
    }
  }, [active, nextStep, lang, pick]);

  const tap = (step: StepToday, element: HTMLElement) => {
    if (step.done || complete.isPending) return;
    const from = element.getBoundingClientRect();
    const to = jarRef.current?.getBoundingClientRect();
    if (to) {
      setFlyingFrom({ id: step.id, dx: to.left + to.width / 2 - (from.left + from.width / 2), dy: to.top + to.height / 2 - (from.top + from.height / 2) });
      setTimeout(() => setFlyingFrom(null), 800);
    }
    complete.mutate(step);
  };

  if (!profile) return null;

  return (
    <div className="flex h-full flex-col p-6" style={{ background: `linear-gradient(180deg, ${profile.color}22, #FFF7ED 40%)` }}>
      <header className="flex items-center justify-between gap-4">
        <Link to="/" className="rounded-full bg-white px-5 py-4 text-4xl shadow active:scale-95" aria-label={t("routine.back")}>🏠</Link>
        <div className="flex gap-3">
          {routines.map((r) => (
            <button
              key={r.id}
              onClick={() => { setChosen(r.time_of_day); announced.current = null; }}
              className={`rounded-3xl px-5 py-3 text-5xl shadow transition ${r.id === active?.id ? "bg-white scale-110" : "bg-white/50"}`}
              aria-label={pick(r, "name")}
            >
              {TIME_EMOJI[r.time_of_day]}
              {r.done && <span className="ml-1 text-3xl">✅</span>}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-4">
          <Link to={`/kid/${profileId}/rewards`} className="rounded-full bg-white px-5 py-4 text-4xl shadow active:scale-95" aria-label={t("routine.rewards")}>🎁</Link>
          <div ref={jarRef}><StarJar points={profile.points} goal={nextGoal} color={profile.color} ageMode={profile.age_mode} size={90} /></div>
          <Avatar profile={profile} size={90} />
        </div>
      </header>

      <main className="flex flex-1 flex-col items-center justify-center gap-8">
        {!active || active.steps.length === 0 ? (
          <div className="text-center"><div className="text-9xl">🧸</div><p className="mt-4 text-3xl font-bold">{t("routine.nothingToday")}</p></div>
        ) : active.done ? (
          <div className="text-center"><div className="animate-wiggle text-[10rem]">🏆</div><p className="mt-4 text-5xl font-extrabold" style={{ color: profile.color }}>{t("routine.allDone")}</p></div>
        ) : null}

        {active && active.steps.length > 0 && (
          <div className="flex flex-wrap justify-center gap-6">
            {active.steps.map((step) => {
              const isNext = step.id === nextStep?.id;
              return (
                <div key={step.id} className="relative">
                  <button
                    onClick={(e) => tap(step, e.currentTarget)}
                    className={`relative flex h-52 w-44 flex-col items-center justify-center rounded-[2rem] border-8 bg-white shadow-lg transition active:scale-95 ${step.done ? "opacity-60 grayscale-[60%]" : ""} ${isNext ? "animate-next" : ""}`}
                    style={{ borderColor: step.done ? "#CBD5E1" : profile.color, ["--ring" as string]: `${profile.color}88` }}
                    aria-label={pick(step, "label")}
                  >
                    {step.image_url ? (
                      <img src={step.image_url} alt="" className="h-28 w-28 rounded-2xl object-cover" />
                    ) : (
                      <span className="text-8xl leading-none">{step.emoji}</span>
                    )}
                    {profile.age_mode !== "pre_reader" && <span className="mt-2 px-2 text-center text-lg font-bold leading-tight">{pick(step, "label")}</span>}
                    {step.done && <span className="animate-pop absolute -bottom-4 -left-4 rounded-full bg-white text-6xl shadow">✅</span>}
                    {flyingFrom?.id === step.id && (
                      <span className="animate-fly pointer-events-none absolute text-6xl" style={{ ["--dx" as string]: `${flyingFrom.dx}px`, ["--dy" as string]: `${flyingFrom.dy}px` }}>⭐</span>
                    )}
                  </button>
                  <button
                    onClick={() => speak(pick(step, "label"), lang, step.audio_url)}
                    className="absolute -right-3 -top-3 rounded-full bg-white p-2 text-3xl shadow active:scale-90"
                    aria-label="🔊"
                  >🔊</button>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {undo && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2">
          <button onClick={() => revert.mutate(undo)} className="rounded-full bg-slate-800 px-8 py-4 text-3xl text-white shadow-xl">↩️ {t("routine.oops")}</button>
        </div>
      )}
    </div>
  );
}
