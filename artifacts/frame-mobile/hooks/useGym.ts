import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiPatch, apiPost, ApiError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import type { Gym, Leaderboard } from "@/lib/gym";

const KEY = ["gym"];

export function useGym() {
  const { isSignedIn } = useAuth();
  return useQuery({
    queryKey: KEY,
    queryFn: () => apiGet<{ gym: Gym | null }>("/gym"),
    enabled: !!isSignedIn,
    staleTime: 60_000,
  });
}

export function useLeaderboard(windowDays: 7 | 30, enabled: boolean) {
  return useQuery({
    queryKey: [...KEY, "leaderboard", windowDays],
    queryFn: () => apiGet<Leaderboard>(`/gym/leaderboard?window=${windowDays}`),
    enabled,
  });
}

export function gymErrorMessage(err: unknown): string {
  if (err instanceof ApiError && err.message) return err.message;
  return "Couldn't reach FRAME. Check your connection and try again.";
}

export function useGymActions() {
  const qc = useQueryClient();
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: KEY });
    void qc.invalidateQueries({ queryKey: ["fighter"] });
  };
  return {
    join: useMutation({ mutationFn: (code: string) => apiPost<{ gym: Gym }>("/gym/join", { code }), onSuccess: refresh }),
    leave: useMutation({ mutationFn: () => apiPost<{ gym: null }>("/gym/leave"), onSuccess: refresh }),
    setVisible: useMutation({
      mutationFn: (leaderboardVisible: boolean) => apiPatch<{ leaderboardVisible: boolean }>("/gym/membership", { leaderboardVisible }),
      onSuccess: refresh,
    }),
  };
}
