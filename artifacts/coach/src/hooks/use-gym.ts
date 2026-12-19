import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/auth-context";
import { gymApi, myGymState, type ChatMessage } from "@/lib/gym";

/**
 * GET /gym, scoped to the signed-in user (a cached gym can never leak into another account's session).
 * Every key starts with "gym", so invalidating ["gym"] still refreshes all of them.
 */
export function useGym() {
  const { userId } = useAuth();
  return useQuery({ queryKey: ["gym", "me", userId], queryFn: () => gymApi.get(), enabled: !!userId, staleTime: 60_000 });
}

/** useGym() reduced to loading / error / none / member. Render the join form only for "none". */
export function useMyGym() {
  const q = useGym();
  return { ...myGymState(q), refetch: q.refetch, isFetching: q.isFetching };
}

export function useLeaderboard(windowDays: 7 | 30, enabled: boolean) {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ["gym", "leaderboard", userId, windowDays],
    queryFn: () => gymApi.leaderboard(windowDays),
    enabled: enabled && !!userId,
  });
}

/** Managers only (owner / site admin). */
export function useGymMembers(gymId: number, enabled: boolean) {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ["gym", "members", userId, gymId],
    queryFn: () => gymApi.members(gymId),
    enabled: enabled && !!userId,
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
    create: useMutation({ mutationFn: (v: Parameters<typeof gymApi.create>[0]) => gymApi.create(v), onSuccess: refresh }),
    leave: useMutation({ mutationFn: () => gymApi.leave(), onSuccess: refresh }),
    setVisible: useMutation({ mutationFn: (v: boolean) => gymApi.setVisible(v), onSuccess: refresh }),
    removeMember: useMutation({
      mutationFn: (v: { gymId: number; fighterId: number }) => gymApi.removeMember(v.gymId, v.fighterId),
      onSuccess: refresh,
    }),
    rotateCode: useMutation({ mutationFn: (gymId: number) => gymApi.rotateCode(gymId), onSuccess: refresh }),
    update: useMutation({
      mutationFn: (v: { gymId: number; patch: Parameters<typeof gymApi.update>[1] }) => gymApi.update(v.gymId, v.patch),
      onSuccess: refresh,
    }),
  };
}

/**
 * Gym chat, polled every few seconds (no websockets). Holds the full thread in state: first load = latest page,
 * then `?after=<lastId>` polls append. Pauses while the tab is hidden.
 */
export function useGymChat(enabled: boolean) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [canModerate, setCanModerate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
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
      const page = await gymApi.chat(lastId.current || undefined);
      if (lastId.current === 0) setHasMore(page.hasMore);
      setCanModerate(page.canModerate);
      merge(page.messages);
      setError(null);
      setLoaded(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load chat.");
    }
  }, [merge]);

  useEffect(() => {
    if (!enabled) return;
    void poll();
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") void poll();
    }, 4000);
    return () => window.clearInterval(t);
  }, [enabled, poll]);

  const send = useCallback(
    async (text: string) => {
      const { message } = await gymApi.chatSend(text);
      merge([message]);
    },
    [merge],
  );
  const remove = useCallback(async (id: number) => {
    await gymApi.chatDelete(id);
    setMessages((prev) => prev.filter((m) => m.id !== id));
  }, []);
  const loadOlder = useCallback(async () => {
    const first = messages[0];
    if (!first) return;
    const page = await gymApi.chatOlder(first.id);
    setHasMore(page.hasMore);
    setMessages((prev) => [...page.messages, ...prev]);
  }, [messages]);

  return { messages, hasMore, canModerate, error, loaded, send, remove, loadOlder };
}
