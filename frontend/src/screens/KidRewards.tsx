import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";

import { Avatar } from "../components/Avatar";
import { StarJar } from "../components/StarJar";
import { api, type Reward } from "../lib/api";
import { useLocalized } from "../lib/localized";
import { playStar, speak } from "../lib/sound";

/** Rewards as pictures with a progress ring. A child asks; a parent approves on their phone. */
export function KidRewards() {
  const profileId = Number(useParams().profileId);
  const { t } = useTranslation();
  const { lang, pick } = useLocalized();
  const queryClient = useQueryClient();

  const { data: profiles = [] } = useQuery({ queryKey: ["profiles"], queryFn: api.profiles });
  const { data: rewards = [] } = useQuery({ queryKey: ["rewards"], queryFn: () => api.rewards() });
  const { data: pending = [] } = useQuery({
    queryKey: ["requests", profileId, "pending"],
    queryFn: () => api.rewardRequests({ profile_id: profileId, status: "pending" }),
  });
  const profile = profiles.find((p) => p.id === profileId);

  const ask = useMutation({
    mutationFn: (reward: Reward) => api.requestReward(profileId, reward.id),
    onSuccess: () => {
      playStar();
      speak(t("rewards.asked"), lang);
      queryClient.invalidateQueries({ queryKey: ["requests"] });
    },
  });

  if (!profile) return null;
  const pendingIds = new Set(pending.map((r) => r.reward_id));

  return (
    <div className="flex h-full flex-col p-6" style={{ background: `linear-gradient(180deg, ${profile.color}22, #FFF7ED 40%)` }}>
      <header className="flex items-center justify-between">
        <Link to={`/kid/${profileId}`} className="rounded-full bg-white px-5 py-4 text-4xl shadow active:scale-95" aria-label={t("routine.back")}>⬅️</Link>
        <div className="flex items-center gap-4">
          <StarJar points={profile.points} goal={null} color={profile.color} ageMode={profile.age_mode} size={90} />
          <Avatar profile={profile} size={90} />
        </div>
      </header>

      <main className="flex flex-1 flex-wrap content-center justify-center gap-8">
        {rewards.map((reward) => {
          const progress = Math.min(1, profile.points / reward.cost);
          const affordable = progress >= 1;
          const waiting = pendingIds.has(reward.id);
          return (
            <div key={reward.id} className="flex w-56 flex-col items-center gap-3 rounded-[2rem] bg-white p-5 shadow-lg">
              <button onClick={() => speak(pick(reward, "name"), lang)} className="relative h-36 w-36" aria-label={pick(reward, "name")}>
                <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
                  <circle cx="50" cy="50" r="45" fill="none" stroke="#E2E8F0" strokeWidth="8" />
                  <circle cx="50" cy="50" r="45" fill="none" stroke={profile.color} strokeWidth="8" strokeLinecap="round"
                    strokeDasharray={`${progress * 283} 283`} style={{ transition: "stroke-dasharray 0.6s" }} />
                </svg>
                {reward.image_url ? (
                  <img src={reward.image_url} alt="" className="absolute inset-4 h-28 w-28 rounded-full object-cover" />
                ) : (
                  <span className="absolute inset-0 flex items-center justify-center text-7xl">{reward.emoji}</span>
                )}
              </button>
              {profile.age_mode !== "pre_reader" && <span className="text-center text-lg font-bold">{pick(reward, "name")}</span>}
              <div className="text-xl">{"⭐".repeat(Math.min(reward.cost, 5))}{reward.cost > 5 && ` ${reward.cost}`}</div>
              {waiting ? (
                <div className="rounded-full bg-amber-100 px-5 py-3 text-3xl" aria-label={t("rewards.waiting")}>⏳</div>
              ) : affordable ? (
                <button onClick={() => ask.mutate(reward)} className="animate-next rounded-full px-6 py-3 text-3xl text-white shadow active:scale-95"
                  style={{ background: profile.color, ["--ring" as string]: `${profile.color}88` }} aria-label={t("rewards.ask")}>🙏 {t("rewards.ask")}</button>
              ) : (
                <div className="rounded-full bg-slate-100 px-5 py-3 text-3xl opacity-60" aria-label={t("rewards.notYet")}>🔒</div>
              )}
            </div>
          );
        })}
      </main>
    </div>
  );
}
