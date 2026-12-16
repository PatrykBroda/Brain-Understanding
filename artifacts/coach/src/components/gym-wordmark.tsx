import { AuthedImage } from "@/components/authed-image";
import { gymLogoUrl, wordmarkLines, type GymBrand } from "@/lib/gym";

/**
 * The gym's mark: its uploaded logo when there is one, otherwise a text wordmark in the gym's
 * colours (a placeholder: we do not ship anyone's official crest).
 */
export function GymWordmark({ gym, height = 40 }: { gym: GymBrand; height?: number }) {
  if (gym.hasLogo) {
    return (
      <AuthedImage
        src={gymLogoUrl(gym)}
        alt={`${gym.name} logo`}
        style={{ height, width: "auto", maxWidth: 160, objectFit: "contain" }}
        draggable={false}
      />
    );
  }
  const [l1, l2] = wordmarkLines(gym.name);
  return (
    <div
      aria-label={gym.name}
      className="flex flex-col justify-center leading-none font-sans font-semibold tracking-[0.14em]"
      style={{ height, color: gym.accentColor, fontSize: Math.max(10, Math.round(height * 0.3)) }}
    >
      <span>{l1}</span>
      {l2 && <span style={{ opacity: 0.8 }}>{l2}</span>}
    </div>
  );
}
