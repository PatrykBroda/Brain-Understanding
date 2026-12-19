import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";
import { useGym } from "@/hooks/useGym";
import { gymRouteFor, myGymState, type ClubRef, type MyGymState } from "@/lib/gym";
import type { JuniorMe } from "@/lib/junior";

/**
 * useMyGym() plus a reactive read of /junior/me `club` (useMyGym reads it once from the cache). The /junior/me
 * observer never fetches on its own (the junior flag may be off): screens that need it already load it.
 * `club` lets a caller pass the club it already has (coach screens), so the card never says "no gym" for it.
 */
export function useGymEntry(clubHint?: ClubRef | null): MyGymState & { route: "/gym" | "/join-gym" | null; refetch: () => void } {
  const q = useGym();
  const me = useQuery({ queryKey: ["junior", "me"], queryFn: () => apiGet<JuniorMe>("/junior/me"), enabled: false });
  const state = myGymState(q, clubHint ?? me.data?.club ?? null);
  return { ...state, route: gymRouteFor(state), refetch: () => void q.refetch() };
}
