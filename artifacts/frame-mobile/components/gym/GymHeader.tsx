import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { GymWordmark } from "@/components/GymWordmark";
import { fonts, palette, radius } from "@/constants/entryTheme";
import { brandAccent, gymInitials, gymRoleLabel, plural, type Gym, type GymRole } from "@/lib/gym";
import { GText, RolePill, g } from "./parts";

/**
 * Gym identity card. The brand colour is only an accent: a thin top stripe and the monogram tint. Never a slab.
 * `compact` = one row (used above the chat so messages get the room).
 */
export function GymHeader({ gym, name, role, compact }: { gym: Gym | null; name: string; role: GymRole; compact?: boolean }) {
  const accent = brandAccent(gym?.primaryColor);
  const label = gymRoleLabel(role, gym?.canManage);
  const sub = [gym?.location, gym ? plural(gym.memberCount, "member") : null].filter(Boolean).join(" · ");
  const mark = gym?.hasLogo ? (
    <GymWordmark gym={gym} height={compact ? 28 : 40} />
  ) : (
    <View style={[s.mono, compact && s.monoSm, { backgroundColor: `${accent}1F`, borderColor: `${accent}66` }]}>
      <Text style={[s.monoText, compact && { fontSize: 13 }, { color: accent }]}>{gymInitials(name)}</Text>
    </View>
  );
  if (compact) {
    return (
      <View style={[s.card, s.compact]} accessibilityRole="header">
        <View style={[s.stripe, { backgroundColor: accent }]} />
        {mark}
        <View style={{ flex: 1 }}>
          <GText style={[g.h, { fontSize: 15 }]} numberOfLines={1}>
            {name}
          </GText>
          {sub ? (
            <GText style={g.meta} numberOfLines={1}>
              {sub}
            </GText>
          ) : null}
        </View>
        <RolePill label={label} />
      </View>
    );
  }
  return (
    <View style={[s.card, { padding: 18, paddingTop: 21, gap: 14 }]}>
      <View style={[s.stripe, { backgroundColor: accent }]} />
      <View style={[g.row, { alignItems: "flex-start" }]}>
        {mark}
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={s.name} accessibilityRole="header">
            {name}
          </Text>
          {sub ? <GText style={g.dim}>{sub}</GText> : null}
        </View>
      </View>
      {gym?.tagline ? <GText style={g.dim}>{gym.tagline}</GText> : null}
      <RolePill label={label} />
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    backgroundColor: palette.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: palette.border,
    overflow: "hidden",
  },
  compact: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, paddingTop: 14 },
  stripe: { position: "absolute", top: 0, left: 0, right: 0, height: 3, opacity: 0.9 },
  mono: { width: 48, height: 48, borderRadius: radius.sm, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  monoSm: { width: 34, height: 34, borderRadius: radius.xs },
  monoText: { fontFamily: fonts.semi, fontSize: 17, letterSpacing: 0.5 },
  name: { fontFamily: fonts.semi, fontSize: 22, lineHeight: 28, letterSpacing: -0.5, color: palette.textHi },
});
