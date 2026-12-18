import React from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import { WhatFirst } from "@/components/junior/ui";
import { childGymLines, gymStepDone, type JuniorMe } from "@/lib/junior";

/** Kept for the "add a role" flow; the card itself is now driven by real account state, not a one-time flag. */
export async function markFirstSteps(role: "parent" | "coach"): Promise<void> {
  await AsyncStorage.removeItem(`junior.firstSteps.${role}`);
}

export interface FirstStepsState {
  /** parent: number of children / junior accounts. */
  children?: number;
  /** parent: any child with an approved gym. */
  anyGym?: boolean;
  /** coach: on a gym's staff. */
  onStaff?: boolean;
  /** coach: approved children in the gym. */
  gymKids?: number;
  /** coach: the code-based gym this account joined (GET /junior/me `club`). Not staff access, but their gym. */
  club?: { name: string } | null;
  /** /junior/me when the caller has it: lets the gym step use real gym data (child places, club, staff). */
  me?: JuniorMe | null;
  /** useMyGym().status: the user's own code gym. */
  myGym?: "loading" | "error" | "none" | "member";
}

/** /join-gym with the junior selector preset to this child (and the search prefilled, e.g. with the parent's gym). */
export function joinGymHref(childId?: string | null, q?: string | null): string {
  const p: string[] = [];
  if (childId) p.push(`child=${encodeURIComponent(childId)}`);
  if (q) p.push(`q=${encodeURIComponent(q)}`);
  return `/join-gym${p.length ? `?${p.join("&")}` : ""}`;
}

/**
 * "What to do first", one per role. Shown only while the role is still empty, and it goes away on its own
 * as soon as the first real thing exists. Each step has a button that goes to the right place.
 */
export function FirstSteps({ role, state }: { role: "parent" | "coach"; state: FirstStepsState }) {
  const router = useRouter();
  if (role === "parent") {
    // The gym step is done once a child has a place (approved or waiting): never send them to a code entry again.
    const gymDone = state.anyGym || (state.me ? gymStepDone({ role: "parent", me: state.me }) : false);
    if ((state.children ?? 0) > 0 && gymDone) return null;
    const noKids = (state.children ?? 0) === 0;
    const firstWithout = childGymLines(state.me).find((c) => c.kind === "none");
    const ownClub = state.me?.club?.name ?? null;
    return (
      <WhatFirst
        steps={[
          noKids ? "Create a junior account for your child, or add them without a login." : "Your child is added.",
          ownClub
            ? `Ask ${ownClub} (or your child's gym) for a place. Nothing is shared until the gym approves.`
            : "Find your child's gym and ask for a place. Nothing is shared until the gym approves.",
          "Come back here to log sessions and read the coach's shared notes.",
        ]}
        action={
          noKids
            ? { label: "Create a junior account", onPress: () => router.push("/(parent)/junior-new" as never) }
            : {
                label: firstWithout ? `Find a gym for ${firstWithout.name}` : "Find your child's gym",
                onPress: () => router.push(joinGymHref(firstWithout?.childId, ownClub) as never),
              }
        }
      />
    );
  }
  if (state.onStaff && (state.gymKids ?? 0) > 0) return null;
  const club = state.club ?? state.me?.club ?? null;
  if (!state.onStaff && (club || state.myGym === "member")) {
    // Already in a gym by code: never send them back to a code entry.
    const name = club?.name ?? "your gym";
    return (
      <WhatFirst
        steps={[`You're a member of ${name}. Its chat and leaderboard are on the gym page.`, "To manage the gym's juniors as a coach, ask the gym admin for a staff invite code and enter it in Account."]}
        action={{ label: `Open ${name}`, onPress: () => router.push("/gym" as never) }}
      />
    );
  }
  if (!state.onStaff) {
    return (
      <WhatFirst
        steps={["Ask your gym admin for a staff invite code.", "Enter the code in Account to join the gym team.", "Choosing Coach gives no gym access by itself. Only an invite from your gym does."]}
        action={{ label: "Enter a gym invite code", onPress: () => router.push("/(coach)/account" as never) }}
      />
    );
  }
  return (
    <WhatFirst
      steps={["Open Children to approve join requests into a class group.", "Open Today to see classes and leave coach notes.", "Check the Board to see top performers once members have trained."]}
      action={{ label: "Open Children", onPress: () => router.push("/(coach)/children" as never) }}
    />
  );
}
