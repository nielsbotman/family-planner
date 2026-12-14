import { useTranslation } from "react-i18next";

import type { AgeMode } from "../lib/api";

/**
 * Points shown as a jar filling with stars, so a child who can't count yet can still
 * see "almost there". The jar is full when the next reward is affordable.
 */
export function StarJar({ points, goal, color, ageMode, size = 120 }: {
  points: number;
  goal: number | null;
  color: string;
  ageMode: AgeMode;
  size?: number;
}) {
  const { t } = useTranslation();
  const fill = goal ? Math.min(1, points / goal) : Math.min(1, points / 20);
  const jarHeight = 100;
  const liquidTop = 30 + (1 - fill) * 62;
  const visibleStars = Math.min(points, 12);

  return (
    <div className="flex flex-col items-center" aria-label={t("routine.points", { count: points })}>
      <svg viewBox="0 0 100 110" width={size} height={size * 1.1}>
        <defs>
          <clipPath id={`jar-${color}`}>
            <path d="M22 30 Q16 34 16 44 L16 92 Q16 102 28 102 L72 102 Q84 102 84 92 L84 44 Q84 34 78 30 Z" />
          </clipPath>
        </defs>
        <rect x="26" y="14" width="48" height="14" rx="4" fill="#A16207" />
        <g clipPath={`url(#jar-${color})`}>
          <rect x="0" y={liquidTop} width="100" height={jarHeight} fill={color} opacity="0.35" style={{ transition: "y 0.6s ease-out" }} />
          {Array.from({ length: visibleStars }).map((_, i) => (
            <text key={i} x={24 + (i % 4) * 16} y={98 - Math.floor(i / 4) * 16} fontSize="14">⭐</text>
          ))}
        </g>
        <path d="M22 30 Q16 34 16 44 L16 92 Q16 102 28 102 L72 102 Q84 102 84 92 L84 44 Q84 34 78 30 Z" fill="none" stroke="#94A3B8" strokeWidth="3" />
      </svg>
      {ageMode !== "pre_reader" && <span className="text-xl font-bold">{t("routine.points", { count: points })}</span>}
    </div>
  );
}
