import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiDelete, apiGet, apiPatch, apiPost, ApiError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { myGymState, type ChatMessage, type ChatPage, type Gym, type GymMember, type GymRole, type Leaderboard, type MyGymResponse, type MyGymState } from "@/lib/gym";
import type { JuniorMe } from "@/lib/junior";

const KEY = ["gym"];

/** GET /gym for the signed-in user. Keyed by user id so one account never sees another's cached gym. */
export function useGym() {
  const { isSignedIn, userId } = useAuth();
  return useQuery({
    queryKey: [...KEY, "me", userId],
    queryFn: () => apiGet<MyGymResponse>("/gym"),
    enabled: !!isSignedIn && !!userId,
    staleTime: 60_000,
  });
}

/**
 * "Am I in a gym, and as what?" from server data only (GET /gym, plus /junior/me `club` if already cached).
 * status is "loading" / "error" while unknown: never show the join/code screen for those.
 */
export function useMyGym(): MyGymState & { refetch: () => void } {
  const q = useGym();
  // Subscribe (no fetch of its own) so a /junior/me update re-renders the caller.
  const me = useQuery<JuniorMe>({ queryKey: ["junior", "me"], queryFn: () => apiGet<JuniorMe>("/junior/me"), enabled: false });
  const club = me.data?.club ?? null;
  return { ...myGymState(q, club), refetch: () => void q.refetch() };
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
    // /junior/me carries `club`: the Parent/Coach views must see a join/leave at once.
    void qc.invalidateQueries({ queryKey: ["junior", "me"] });
  };
  return {
    join: useMutation({
      // gymId (optional) = the gym the user tapped in search; the server refuses a code for a different gym.
      mutationFn: (v: string | { code: string; gymId?: number }) =>
        apiPost<{ gym: Gym }>("/gym/join", typeof v === "string" ? { code: v } : v),
      onSuccess: refresh,
    }),
    create: useMutation({
      mutationFn: (v: { name: string; tagline?: string; primaryColor?: string; accentColor?: string }) =>
        apiPost<{ gym: Gym; codeDisplay: string }>("/gyms", v),
      onSuccess: refresh,
    }),
    leave: useMutation({ mutationFn: () => apiPost<{ gym: null }>("/gym/leave"), onSuccess: refresh }),
    setVisible: useMutation({
      mutationFn: (leaderboardVisible: boolean) => apiPatch<{ leaderboardVisible: boolean }>("/gym/membership", { leaderboardVisible }),
      onSuccess: refresh,
    }),
  };
}

/** Gym chat: first load = latest page, then `?after=<lastId>` polls every 4s while mounted. */
export function useGymChat(enabled: boolean) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [canModerate, setCanModerate] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const lastId = useRef(0);

  const merge = useCallback((incoming: ChatMessage[]) => {
    if (incoming.length === 0) return;
    setMessages((prev) => {
      const seen = new Set(prev.map((m) => m.id));
      const next = [...prev, ...incoming.filter((m) => !seen.has(m.id))].sort((a, b) => a.id - b.id);
      lastId.current = next.length ? next[next.length - 1]!.id : 0;
      return next;
    });
  }, []);

  const poll = useCallback(async () => {
    try {
      const page = await apiGet<ChatPage>(`/gym/chat${lastId.current ? `?after=${lastId.current}` : ""}`);
      if (lastId.current === 0) setHasMore(page.hasMore);
      setCanModerate(page.canModerate);
      merge(page.messages);
      setLoaded(true);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [merge]);

  useEffect(() => {
    if (!enabled) return;
    void poll();
    const t = setInterval(() => void poll(), 4000);
    return () => clearInterval(t);
  }, [enabled, poll]);

  const send = useCallback(
    async (text: string) => {
      const { message } = await apiPost<{ message: ChatMessage }>("/gym/chat", { text });
      merge([message]);
    },
    [merge],
  );
  const remove = useCallback(async (id: number) => {
    await apiDelete<{ ok: true }>(`/gym/chat/${id}`);
    setMessages((prev) => prev.filter((m) => m.id !== id));
  }, []);
  const loadOlder = useCallback(async () => {
    const first = messages[0];
    if (!first) return;
    const page = await apiGet<ChatPage>(`/gym/chat?before=${first.id}`);
    setHasMore(page.hasMore);
    setMessages((prev) => [...page.messages, ...prev]);
  }, [messages]);

  return { messages, hasMore, canModerate, loaded, failed, send, remove, loadOlder };
}

/**
 * After a join/create, write the server's answer straight into the "my gym" cache so the screen switches to the hub
 * at once (useGymActions' invalidation still refetches the full answer, incl. membership).
 */
export function usePrimeMyGym() {
  const qc = useQueryClient();
  const { userId } = useAuth();
  return useCallback(
    (gym: Gym, role: GymRole) => {
      qc.setQueryData<MyGymResponse>([...KEY, "me", userId], (prev) => ({
        gym,
        membership: { role, joinedAt: new Date().toISOString(), leaderboardVisible: prev?.membership?.leaderboardVisible ?? true },
      }));
    },
    [qc, userId],
  );
}

/** GET /gyms/:id/members: managers only (owner / site admin); everyone else gets 404, so gate on gym.canManage. */
export function useGymMembers(gymId: number | null | undefined, enabled: boolean) {
  return useQuery({
    queryKey: [...KEY, "members", gymId],
    queryFn: () => apiGet<{ members: GymMember[] }>(`/gyms/${gymId}/members`),
    enabled: enabled && gymId != null,
  });
}

/** Manager actions: remove a member, rotate the join code (the old code stops working, members stay in). */
export function useGymManage(gymId: number | null | undefined) {
  const qc = useQueryClient();
  const refresh = () => void qc.invalidateQueries({ queryKey: KEY });
  return {
    removeMember: useMutation({
      mutationFn: (fighterId: number) => apiDelete<{ ok: true }>(`/gyms/${gymId}/members/${fighterId}`),
      onSuccess: refresh,
    }),
    rotateCode: useMutation({
      mutationFn: () => apiPost<{ gym: Gym; codeDisplay: string }>(`/gyms/${gymId}/rotate-code`),
      onSuccess: refresh,
    }),
  };
}
