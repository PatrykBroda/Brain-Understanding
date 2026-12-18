import { MapPin } from "lucide-react";
import { AuthedImage } from "@/components/authed-image";
import { gymLogoUrl, plural, type Gym, type GymBrand, type GymRole } from "@/lib/gym";
import { RoleBadge } from "./primitives";

/** The gym's logo, or a square monogram in its primary colour (the brand colour's one big use). */
export function GymMark({ gym, size = 56 }: { gym: GymBrand; size?: number }) {
  if (gym.hasLogo) {
    return (
      <span className="inline-flex items-center justify-center flex-none bg-white/[0.04] border border-white/[0.08]" style={{ width: size, height: size }}>
        <AuthedImage src={gymLogoUrl(gym)} alt={`${gym.name} logo`} style={{ maxWidth: size - 8, maxHeight: size - 8, objectFit: "contain" }} draggable={false} />
      </span>
    );
  }
  const words = gym.name.trim().split(/\s+/).filter(Boolean);
  const initials = ((words[0]?.[0] ?? "") + (words[1]?.[0] ?? "")).toUpperCase() || "G";
  return (
    <span
      aria-hidden
      className="inline-flex items-center justify-center flex-none font-sans font-semibold tracking-[0.06em]"
      style={{ width: size, height: size, background: gym.primaryColor, color: gym.onPrimary, fontSize: Math.round(size * 0.36) }}
    >
      {initials}
    </span>
  );
}

export function GymHeader({ gym, role }: { gym: Gym; role: GymRole }) {
  return (
    <header className="relative border border-white/[0.08] bg-white/[0.015] overflow-hidden">
      {/* Brand colour as a thin accent rule only. */}
      <div aria-hidden className="h-[3px]" style={{ background: gym.primaryColor }} />
      <div className="flex items-center gap-4 sm:gap-5 p-5 sm:p-6">
        <GymMark gym={gym} size={60} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="font-sans font-light text-[22px] sm:text-[26px] leading-tight text-foreground break-words">{gym.name}</h1>
            <RoleBadge role={role} />
          </div>
          {gym.tagline && <p className="mt-1 type-caption text-foreground/70 truncate">{gym.tagline}</p>}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 type-meta text-foreground/55">
            {gym.location && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3 h-3" strokeWidth={1.5} />
                {gym.location}
              </span>
            )}
            <span>{plural(gym.memberCount, "member")}</span>
          </div>
        </div>
      </div>
    </header>
  );
}
