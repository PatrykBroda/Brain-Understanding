import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import {
  applyTick,
  missionsUnavailable,
  type GymMission,
  type GymMissionSettings,
  type MemberMissionItem,
  type MemberMissionsResponse,
  type MissionBody,
  type MissionProgressResponse,
  type OwnerMissionsResponse,
} from "@/lib/gymMissions";

// All keys start with "gym" so the hub's pull-to-refresh and join/leave invalidation (["gym"]) cover them,
// and carry the user id so one account never sees another's cached missions.
const memberKey = (userId: string | null | undefined) => ["gym", "missions", "me", userId] as const;
const ownerKey = (userId: string | null | undefined, gymId: number | null | undefined) => ["gym", "missions", "owner", userId, gymId] as const;

/** Resolve to null instead of throwing when this server / account has no gym missions (old API, no athlete profile). */
async function orNull<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch (e) {
    if (missionsUnavailable(e)) return null;
    throw e;
  }
}

/**
 * GET /gym/missions for the signed-in member. data === null means "not available here" (hide the section);
 * a member without a gym gets { gymId: null, items: [] }.
 */
export function useMemberGymMissions(enabled = true) {
  const { isSignedIn, userId } = useAuth();
  return useQuery({
    queryKey: memberKey(userId),
    queryFn: () => orNull(apiGet<MemberMissionsResponse>("/gym/missions")),
    enabled: enabled && !!isSignedIn && !!userId,
    staleTime: 30_000,
    retry: 1,
  });
}

/** Tick / untick a gym mission for this week, shown at once and rolled back if the server says no. */
export function useTickGymMission() {
  const qc = useQueryClient();
  const { userId } = useAuth();
  const key = memberKey(userId);
  return useMutation({
    mutationFn: ({ id, done }: { id: number; done: boolean }) => apiPost<{ item: MemberMissionItem }>(`/gym/missions/${id}/complete`, { done }),
    onMutate: async ({ id, done }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<MemberMissionsResponse | null>(key);
      qc.setQueryData<MemberMissionsResponse | null>(key, (old) => applyTick(old, id, done) ?? old);
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx) qc.setQueryData(key, ctx.prev);
    },
    onSuccess: (res) => {
      if (!res?.item) return;
      qc.setQueryData<MemberMissionsResponse | null>(key, (old) =>
        old ? { ...old, items: old.items.map((i) => (i.id === res.item.id ? { ...i, ...res.item } : i)) } : old,
      );
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: key });
      // Board scores and the owner's "4 of 8 done" move with a tick.
      void qc.invalidateQueries({ queryKey: ["gym", "leaderboard"] });
      void qc.invalidateQueries({ queryKey: ["gym", "missions", "owner"] });
      void qc.invalidateQueries({ queryKey: ["gym", "missions", "progress"] });
    },
  });
}

/** GET /gyms/:gymId/missions?includeArchived=1 (owner / site admin). data === null: not available (old server or no rights). */
export function useOwnerGymMissions(gymId: number | null | undefined, enabled: boolean) {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ownerKey(userId, gymId),
    queryFn: () => orNull(apiGet<OwnerMissionsResponse>(`/gyms/${gymId}/missions?includeArchived=1`)),
    enabled: enabled && gymId != null && !!userId,
    staleTime: 30_000,
    retry: 1,
  });
}

/** GET /gyms/:gymId/missions/progress?week=YYYY-MM-DD: names + counts only. */
export function useGymMissionProgress(gymId: number | null | undefined, week: string, enabled: boolean) {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ["gym", "missions", "progress", userId, gymId, week],
    queryFn: () => orNull(apiGet<MissionProgressResponse>(`/gyms/${gymId}/missions/progress?week=${encodeURIComponent(week)}`)),
    enabled: enabled && gymId != null && !!userId,
    staleTime: 30_000,
  });
}

/** Owner actions: create, edit, archive / restore, and the two gym settings. */
export function useGymMissionManage(gymId: number | null | undefined) {
  const qc = useQueryClient();
  const { userId } = useAuth();
  const key = ownerKey(userId, gymId);
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: key });
    void qc.invalidateQueries({ queryKey: ["gym", "missions", "progress"] });
    // The owner is a member too: their own list changes.
    void qc.invalidateQueries({ queryKey: memberKey(userId) });
  };
  return {
    create: useMutation({
      mutationFn: (body: MissionBody) => apiPost<{ mission: GymMission }>(`/gyms/${gymId}/missions`, body),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({ id, body }: { id: number; body: Partial<MissionBody> & { archived?: boolean } }) =>
        apiPatch<{ mission: GymMission }>(`/gyms/${gymId}/missions/${id}`, body),
      onSuccess: refresh,
    }),
    archive: useMutation({
      mutationFn: (id: number) => apiDelete<unknown>(`/gyms/${gymId}/missions/${id}`),
      onSuccess: refresh,
    }),
    restore: useMutation({
      mutationFn: (id: number) => apiPatch<{ mission: GymMission }>(`/gyms/${gymId}/missions/${id}`, { archived: false }),
      onSuccess: refresh,
    }),
    saveSettings: useMutation({
      mutationFn: (patch: Partial<GymMissionSettings>) => apiPut<{ settings?: GymMissionSettings }>(`/gyms/${gymId}/missions/settings`, patch),
      onMutate: async (patch) => {
        await qc.cancelQueries({ queryKey: key });
        const prev = qc.getQueryData<OwnerMissionsResponse | null>(key);
        qc.setQueryData<OwnerMissionsResponse | null>(key, (old) => (old ? { ...old, settings: { ...old.settings, ...patch } } : old));
        return { prev };
      },
      onError: (_e, _v, ctx) => {
        if (ctx) qc.setQueryData(key, ctx.prev);
      },
      onSettled: () => {
        refresh();
        void qc.invalidateQueries({ queryKey: ["gym", "leaderboard"] });
      },
    }),
  };
}
