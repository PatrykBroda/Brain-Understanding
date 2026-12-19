import React, { useEffect, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Button } from "@/components/entry";
import { Feather } from "@expo/vector-icons";
import { fonts, palette, radius } from "@/constants/entryTheme";
import { apiUrl, getAuthToken } from "@/lib/api";
import { gymLogoSource, safeColor, type ClubRef, type Gym } from "@/lib/gym";
import { gymInitials, gymMetaLine, gymRoleLabel } from "@/lib/junior";
import { useGymEntry } from "@/hooks/useGymEntry";

export interface GymSummaryCardProps {
  /** Small label above the name. Default "Your gym". */
  eyebrow?: string;
  /** Role-specific line under the meta line, e.g. "Chat and leaderboard for your own training". */
  subtitle?: string;
  /** Override "Owner" / "Member" (e.g. "Coach"). */
  roleLabel?: string;
  /** A club the caller already has (coach screens read /junior/me): counts as "member" even before GET /gym lands. */
  club?: ClubRef | null;
  /** "none" state copy. Defaults to "Join your gym". */
  noneTitle?: string;
  noneBody?: string;
  /** Hide the card entirely when there is no gym (for screens that show their own empty state). */
  hideWhenNone?: boolean;
  testID?: string;
}

/**
 * "Your gym": one compact tappable card used by every role. Server data only (GET /gym, /junior/me club):
 * loading shows a skeleton, an error a quiet retry, and only a real "no gym" answer offers the join screen.
 */
export function GymSummaryCard({ eyebrow = "Your gym", subtitle, roleLabel, club, noneTitle, noneBody, hideWhenNone, testID = "gym-summary-card" }: GymSummaryCardProps) {
  const router = useRouter();
  const s = useGymEntry(club);

  if (s.status === "loading") {
    return (
      <View style={st.card} testID={`${testID}-loading`} accessibilityLabel="Loading your gym">
        <View style={[st.tile, st.skel]} />
        <View style={{ flex: 1, gap: 8 }}>
          <View style={[st.bar, { width: "35%" }]} />
          <View style={[st.bar, { width: "70%", height: 14 }]} />
        </View>
      </View>
    );
  }

  if (s.status === "error") {
    return (
      <View style={st.card} testID={`${testID}-error`}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={st.eyebrow}>{eyebrow}</Text>
          <Text style={st.meta}>Couldn't load your gym right now.</Text>
        </View>
        <Pressable onPress={s.refetch} hitSlop={10} accessibilityRole="button" accessibilityLabel="Try loading your gym again">
          <Text style={st.retry}>Try again</Text>
        </Pressable>
      </View>
    );
  }

  if (s.status === "none") {
    if (hideWhenNone) return null;
    return (
      <Pressable
        onPress={() => s.route && router.push(s.route as never)}
        style={({ pressed }) => [st.card, pressed && st.pressed]}
        accessibilityRole="button"
        accessibilityLabel={noneTitle ?? "Join your gym"}
        testID={`${testID}-none`}
      >
        <View style={[st.tile, st.tileEmpty]}>
          <Feather name="plus" size={18} color={palette.gold} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={st.name}>{noneTitle ?? "Join your gym"}</Text>
          <Text style={st.meta}>{noneBody ?? "Enter your gym's code or find it by name."}</Text>
        </View>
        <Feather name="chevron-right" size={20} color={palette.textLow} />
      </Pressable>
    );
  }

  const gym = s.gym;
  const label = roleLabel ?? gymRoleLabel(s.role);
  return (
    <Pressable
      onPress={() => router.push("/gym" as never)}
      style={({ pressed }) => [st.card, pressed && st.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${eyebrow}: ${s.name}. Open`}
      testID={testID}
    >
      <GymTile name={s.name} gym={gym} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={st.eyebrow}>{eyebrow}</Text>
        <Text style={st.name} numberOfLines={2}>{s.name}</Text>
        <Text style={st.meta}>{gymMetaLine(gym?.memberCount, label)}</Text>
        {subtitle ? <Text style={st.sub}>{subtitle}</Text> : null}
      </View>
      <Feather name="chevron-right" size={20} color={palette.textLow} />
    </Pressable>
  );
}

/**
 * Coach view for an account with no junior staff row. A club membership is still their gym (never "no gym"):
 * show it, then explain that coaching kids' classes needs a staff invite from the gym. Nothing at all: the
 * same card offers "Join your gym", and the staff-invite route stays available.
 */
export function CoachNotStaff({ club, what = "kids' classes" }: { club?: ClubRef | null; what?: string }) {
  const router = useRouter();
  const s = useGymEntry(club);
  const member = s.status === "member";
  return (
    <View style={{ gap: 14 }} testID="coach-not-staff">
      <GymSummaryCard
        eyebrow={member ? "You're a member of" : "Your gym"}
        subtitle={member ? "Chat and leaderboard are on the gym page." : undefined}
        club={club}
        noneBody="Find it by name or enter its code. Chat and leaderboard live there."
      />
      <View style={st.panel}>
        <Text style={st.name}>{`Coaching ${what}`}</Text>
        <Text style={st.meta}>
          {member
            ? `Being a member doesn't give coach access. To manage ${what}, ask the gym for a staff invite code.`
            : `To manage ${what}, ask your gym admin for a staff invite code. Choosing Coach gives no gym access by itself.`}
        </Text>
        <Button title="Enter a staff invite code" variant="secondary" onPress={() => router.push("/(coach)/account" as never)} />
      </View>
    </View>
  );
}

/** Logo if uploaded, else initials. The gym's colour is only a thin bar along the bottom (one gold accent rule). */
export function GymTile({ name, gym, size = 48 }: { name: string; gym?: Gym | null; size?: number }) {
  const [token, setToken] = useState<string | null>(null);
  const hasLogo = !!gym?.hasLogo;
  useEffect(() => {
    if (!hasLogo) return;
    let live = true;
    void getAuthToken().then((t) => live && setToken(t));
    return () => {
      live = false;
    };
  }, [hasLogo]);
  const source = gym && hasLogo ? gymLogoSource(apiUrl("").replace(/\/$/, ""), gym, token) : null;
  // Only a gym with its own colour gets the bar: a gold bar on every search hit reads as "selected".
  const brand = gym?.primaryColor ? safeColor(gym.primaryColor, "") : "";
  return (
    <View style={[st.tile, { width: size, height: size }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {source ? (
        <Image source={source} style={{ width: size - 10, height: size - 10 }} resizeMode="contain" />
      ) : (
        <Text style={st.initials}>{gymInitials(name)}</Text>
      )}
      {brand ? <View style={[st.brandBar, { backgroundColor: brand }]} /> : null}
    </View>
  );
}

const st = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: palette.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: palette.border,
    padding: 16,
  },
  pressed: { backgroundColor: palette.raised },
  tile: {
    width: 48,
    height: 48,
    borderRadius: radius.sm,
    backgroundColor: palette.raised,
    borderWidth: 1,
    borderColor: palette.borderStrong,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  tileEmpty: { backgroundColor: palette.goldWash, borderColor: palette.goldHair },
  skel: { borderColor: palette.border },
  brandBar: { position: "absolute", left: 0, right: 0, bottom: 0, height: 3 },
  initials: { fontFamily: fonts.semi, fontSize: 16, letterSpacing: 0.5, color: palette.textHi },
  eyebrow: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16, color: palette.textLow },
  name: { fontFamily: fonts.semi, fontSize: 17, lineHeight: 22, letterSpacing: -0.2, color: palette.textHi },
  meta: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: palette.textMid },
  sub: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: palette.textLow, marginTop: 2 },
  retry: { fontFamily: fonts.semi, fontSize: 14, color: palette.gold },
  panel: { backgroundColor: palette.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: palette.border, padding: 16, gap: 10 },
  bar: { height: 10, borderRadius: 4, backgroundColor: palette.raised },
});
