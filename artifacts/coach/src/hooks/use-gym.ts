import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { gymApi } from "@/lib/gym";

export function useGym() {
  return useQuery({ queryKey: ["gym"], queryFn: () => gymApi.get(), staleTime: 60_000 });
}

export function useLeaderboard(windowDays: 7 | 30, enabled: boolean) {
  return useQuery({
    queryKey: ["gym", "leaderboard", windowDays],
    queryFn: () => gymApi.leaderboard(windowDays),
    enabled,
  });
}

/** Join/leave/visibility all change what /fighter (card branding) and /gym return. */
export function useGymActions() {
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["gym"] });
    qc.invalidateQueries({ queryKey: ["fighter"] });
  };
  return {
    join: useMutation({ mutationFn: (code: string) => gymApi.join(code), onSuccess: refresh }),
    leave: useMutation({ mutationFn: () => gymApi.leave(), onSuccess: refresh }),
    setVisible: useMutation({ mutationFn: (v: boolean) => gymApi.setVisible(v), onSuccess: refresh }),
  };
}
