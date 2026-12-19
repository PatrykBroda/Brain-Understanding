import React, { useState } from "react";
import { ActivityIndicator, StyleSheet, Switch, Text, View } from "react-native";
import { Button } from "@/components/entry";
import { Segmented } from "@/components/junior/ui";
import { fonts, palette, radius } from "@/constants/entryTheme";
import { gymErrorMessage, useGymActions, useLeaderboard } from "@/hooks/useGym";
import { podiumTone, scoreBreakdown, type LeaderboardRow } from "@/lib/gym";
import { GCard, GText, g } from "./parts";

const BADGE = {
  gold: { bg: "rgba(185,164,119,0.20)", fg: palette.gold, border: palette.goldHair },
  silver: { bg: "rgba(201,205,210,0.14)", fg: palette.silver, border: "rgba(201,205,210,0.35)" },
  bronze: { bg: "rgba(176,125,82,0.18)", fg: "#C89A6E", border: "rgba(176,125,82,0.45)" },
} as const;

export function RankBadge({ rank }: { rank: number }) {
  const tone = podiumTone(rank);
  const t = tone ? BADGE[tone] : null;
  return (
    <View style={[s.badge, t ? { backgroundColor: t.bg, borderColor: t.border } : null]} accessibilityLabel={`Rank ${rank}`}>
      <Text style={[s.badgeText, t ? { color: t.fg } : null]}>{rank}</Text>
    </View>
  );
}

function Row({ r, first }: { r: LeaderboardRow; first: boolean }) {
  return (
    <View style={[s.row, !first && s.rowBorder, r.isMe && s.me]}>
      <RankBadge rank={r.rank} />
      <View style={{ flex: 1 }}>
        <GText style={[g.body, r.isMe ? { fontFamily: fonts.semi } : {}]} numberOfLines={1}>
          {r.isMe ? `${r.name} (you)` : r.name}
        </GText>
        <GText style={g.meta}>{scoreBreakdown(r)}</GText>
      </View>
      <Text style={[s.score, podiumTone(r.rank) === "gold" && { color: palette.gold }]}>{r.score}</Text>
    </View>
  );
}

export function GymLeaderboard() {
  const [win, setWin] = useState<"7" | "30">("7");
  const windowDays = win === "7" ? 7 : 30;
  const board = useLeaderboard(windowDays, true);
  const { setVisible } = useGymActions();
  const me = board.data?.me ?? null;
  const visible = me ? !me.hidden : true;
  const rows = board.data?.rows ?? [];
  return (
    <View style={{ gap: 14 }}>
      <Segmented
        value={win}
        onChange={setWin}
        options={[
          { key: "7", label: "7 days" },
          { key: "30", label: "30 days" },
        ]}
      />
      <GText style={g.dim}>1 point per mission you tick off and per day you check in, over the last {windowDays} days.</GText>
      {board.isPending ? (
        <ActivityIndicator color={palette.gold} style={{ marginVertical: 24 }} />
      ) : board.isError ? (
        <GCard>
          <GText style={g.err}>{gymErrorMessage(board.error)}</GText>
          <Button title="Try again" variant="secondary" onPress={() => void board.refetch()} />
        </GCard>
      ) : rows.length === 0 ? (
        <GCard>
          <GText style={g.h}>No one on the board yet</GText>
          <GText style={g.dim}>Tick off a mission or check in to be first.</GText>
        </GCard>
      ) : (
        <View style={s.list}>
          {rows.map((r, i) => (
            <Row key={`${r.rank}-${r.name}-${i}`} r={r} first={i === 0} />
          ))}
        </View>
      )}
      {me?.hidden ? <GText style={g.dim}>You're hidden from the board. Your score: {me.score}.</GText> : null}
      {board.data && board.data.hiddenCount > 0 ? (
        <GText style={g.meta}>
          {board.data.hiddenCount} {board.data.hiddenCount === 1 ? "member has" : "members have"} chosen not to be shown.
        </GText>
      ) : null}
      <GCard style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <GText style={g.body}>Show me on the leaderboard</GText>
          <GText style={g.meta}>Only your name and counts are shown.</GText>
        </View>
        <Switch
          value={visible}
          disabled={setVisible.isPending}
          onValueChange={(v) => setVisible.mutate(v, { onSuccess: () => void board.refetch() })}
          trackColor={{ false: palette.overlay, true: palette.goldHair }}
          thumbColor={visible ? palette.gold : palette.textLow}
          ios_backgroundColor={palette.overlay}
          {...({ activeThumbColor: palette.gold } as object)}
          accessibilityLabel="Show me on the leaderboard"
        />
      </GCard>
    </View>
  );
}

const s = StyleSheet.create({
  list: { backgroundColor: palette.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: palette.border, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  rowBorder: { borderTopWidth: 1, borderTopColor: palette.hairline },
  me: { backgroundColor: palette.goldWash },
  badge: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "transparent" },
  badgeText: { fontFamily: fonts.semi, fontSize: 13, color: palette.textMid, fontVariant: ["tabular-nums"] },
  score: { fontFamily: fonts.semi, fontSize: 18, color: palette.textHi, minWidth: 32, textAlign: "right", fontVariant: ["tabular-nums"] },
});
