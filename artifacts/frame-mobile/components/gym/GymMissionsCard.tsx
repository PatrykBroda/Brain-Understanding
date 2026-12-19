import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { Feather } from "@expo/vector-icons";
import { fonts, palette, radius } from "@/constants/entryTheme";
import { gymErrorMessage } from "@/hooks/useGym";
import { useMemberGymMissions, useTickGymMission } from "@/hooks/useGymMissions";
import { haptic } from "@/components/entry";
import { categoryLabel, weekProgress, type MemberMissionItem } from "@/lib/gymMissions";
import { Chip, GCard, GText, ProgressBar, g } from "./parts";

/** One gym mission with a tick box. Ticks show at once; the server answer follows. */
export function GymMissionRow({ item, onTick, accent, first }: { item: MemberMissionItem; onTick: (done: boolean) => void; accent: string; first?: boolean }) {
  const done = item.done;
  return (
    <Pressable
      onPress={() => {
        haptic.select();
        onTick(!done);
      }}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: done }}
      accessibilityLabel={`${item.title}${item.detail ? `. ${item.detail}` : ""}`}
      style={({ pressed }) => [s.row, !first && s.rowBorder, pressed && { backgroundColor: palette.raised }]}
    >
      <View style={[s.check, done && { backgroundColor: accent, borderColor: accent }]}>
        {done ? <Feather name="check" size={13} color={palette.onGold} /> : null}
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <GText style={[g.body, { fontFamily: fonts.semi }, done ? s.doneText : {}]}>{item.title}</GText>
        {item.detail ? <GText style={[g.dim, done ? { color: palette.textLow } : {}]}>{item.detail}</GText> : null}
        <View style={s.metaRow}>
          <Chip small label={categoryLabel(item.category)} />
          {item.suggestedDays ? <GText style={g.meta}>{item.suggestedDays}</GText> : null}
          {item.recurringWeekly ? <GText style={g.meta}>Every week</GText> : null}
        </View>
      </View>
    </Pressable>
  );
}

/**
 * "This week's gym missions" (gym Overview) or "From your gym" (Missions screen). Hidden when the server has no
 * gym missions (old API, no athlete profile) or the user isn't in a gym. `hideWhenEmpty` for the Missions screen.
 */
export function GymMissionsCard({
  variant,
  gymName,
  accent = palette.gold,
  canManage,
  onManage,
}: {
  variant: "overview" | "planner";
  gymName?: string | null;
  accent?: string;
  canManage?: boolean;
  onManage?: () => void;
}) {
  const q = useMemberGymMissions();
  const tick = useTickGymMission();
  const data = q.data;
  if (q.isPending) {
    return variant === "overview" ? (
      <GCard>
        <GText style={g.label}>This week's gym missions</GText>
        <ActivityIndicator color={palette.gold} />
      </GCard>
    ) : null;
  }
  // Errors other than "not available" stay quiet on the Missions screen and offer a retry on the gym page.
  if (q.isError && !data) {
    return variant === "overview" ? (
      <GCard>
        <GText style={g.label}>This week's gym missions</GText>
        <GText style={g.err}>{gymErrorMessage(q.error)}</GText>
        <Pressable onPress={() => void q.refetch()} accessibilityRole="button" hitSlop={6}>
          <Text style={g.link}>Try again</Text>
        </Pressable>
      </GCard>
    ) : null;
  }
  if (!data || data.gymId == null) return null;
  const items = data.items ?? [];
  if (variant === "planner" && items.length === 0) return null;
  const prog = weekProgress(items);
  const title = variant === "overview" ? "This week's gym missions" : "From your gym";

  return (
    <GCard style={[{ paddingHorizontal: 0, paddingBottom: items.length ? 4 : 16, gap: 0 }, variant === "planner" ? PLANNER_CARD : {}]}>
      <View style={{ paddingHorizontal: 16, gap: 8, paddingBottom: items.length ? 10 : 0 }}>
        <View style={g.row}>
          <View style={[s.dot, { backgroundColor: accent }]} />
          <GText style={[g.label, { flex: 1 }]} numberOfLines={1}>
            {title}
          </GText>
          {items.length ? <GText style={g.meta}>{prog.label}</GText> : null}
        </View>
        {variant === "planner" && gymName ? (
          <GText style={[g.meta, { marginTop: -6, paddingLeft: 18 }]} numberOfLines={1}>
            {gymName}
          </GText>
        ) : null}
        {items.length ? (
          <ProgressBar ratio={prog.total ? prog.done / prog.total : 0} color={accent} />
        ) : (
          <View style={{ gap: 4 }}>
            <GText style={g.h}>No gym missions this week</GText>
            <GText style={g.dim}>
              {canManage ? "Set one for the whole gym or a few members in Missions." : "When your gym sets missions, they show up here to tick off."}
            </GText>
            {canManage && onManage ? (
              <Pressable onPress={onManage} accessibilityRole="button" hitSlop={6} style={s.link}>
                <Text style={g.link}>Create a mission</Text>
                <Feather name="chevron-right" size={16} color={palette.gold} />
              </Pressable>
            ) : null}
          </View>
        )}
      </View>
      {items.map((it) => (
        <GymMissionRow key={it.id} item={it} accent={accent} onTick={(done) => tick.mutate({ id: it.id, done })} />
      ))}
      {tick.isError ? <GText style={[g.err, { paddingHorizontal: 16, paddingVertical: 8 }]}>{gymErrorMessage(tick.error)}</GText> : null}
    </GCard>
  );
}

/** On the Camp screen the card follows the camp's flat, square-cornered boxes. */
export const PLANNER_CARD: ViewStyle = { borderRadius: 0, backgroundColor: "#0a0a0a", borderColor: "#1a1a1a" };

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  rowBorder: { borderTopWidth: 1, borderTopColor: palette.hairline },
  check: {
    width: 22,
    height: 22,
    borderRadius: radius.xs,
    borderWidth: 1.5,
    borderColor: palette.borderStrong,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  doneText: { color: palette.textLow, textDecorationLine: "line-through" },
  metaRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8, marginTop: 2 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  link: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", minHeight: 32 },
});
