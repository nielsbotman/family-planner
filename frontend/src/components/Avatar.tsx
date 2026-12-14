import type { Profile } from "../lib/api";

/** A profile's face: their photo if there is one, otherwise their emoji, always ringed in their colour. */
export function Avatar({ profile, size = 96 }: { profile: Pick<Profile, "avatar_url" | "avatar_emoji" | "color" | "name">; size?: number }) {
  return (
    <div
      className="flex items-center justify-center overflow-hidden rounded-full bg-white shrink-0"
      style={{ width: size, height: size, boxShadow: `0 0 0 ${Math.max(4, size / 16)}px ${profile.color}` }}
      aria-label={profile.name}
    >
      {profile.avatar_url ? (
        <img src={profile.avatar_url} alt={profile.name} className="h-full w-full object-cover" />
      ) : (
        <span style={{ fontSize: size * 0.6, lineHeight: 1 }}>{profile.avatar_emoji}</span>
      )}
    </div>
  );
}
