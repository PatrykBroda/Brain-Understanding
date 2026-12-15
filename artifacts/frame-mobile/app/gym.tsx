import { useRouter } from "expo-router";
import React, { useState } from "react";
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { gymErrorMessage, useGym, useGymActions, useLeaderboard } from "@/hooks/useGym";
import { GymWordmark } from "@/components/GymWordmark";
import { safeColor, type Gym } from "@/lib/gym";
import { FREE_TEXT } from "@/lib/textInputProps";
import { FONT, TEXT_PRIMARY, TEXT_SECONDARY, caption } from "@/constants/typography";

const ERR = "#b5523b";

function JoinForm() {
  const { join } = useGymActions();
  const [code, setCode] = useState("");
  return (
    <View style={s.panel}>
      <Text style={s.title}>Join your gym</Text>
      <Text style={s.body}>
        Enter the code your gym gave you. You can be in one gym at a time and can leave whenever you like.
      </Text>
      <TextInput
        value={code}
        onChangeText={setCode}
        placeholder="Gym code"
        placeholderTextColor="#666"
        autoCapitalize="characters"
        autoCorrect={false}
        {...FREE_TEXT}
        accessibilityLabel="Gym code"
        style={s.input}
      />
      {join.isError ? <Text style={s.err}>{gymErrorMessage(join.error)}</Text> : null}
      <Pressable
        onPress={() => code.trim() && join.mutate(code.trim())}
        disabled={join.isPending || !code.trim()}
        style={[s.primary, (join.isPending || !code.trim()) && { opacity: 0.5 }]}
        accessibilityRole="button"
      >
        {join.isPending ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryText}>Join</Text>}
      </Pressable>
    </View>
  );
}

function Board({ gym }: { gym: Gym }) {
  const [windowDays, setWindowDays] = useState<7 | 30>(7);
  const board = useLeaderboard(windowDays, true);
  const { setVisible } = useGymActions();
  const primary = safeColor(gym.primaryColor, "#D93A2B");
  const me = board.data?.me ?? null;
  return (
    <View style={{ gap: 12 }}>
      <View style={s.row}>
        <Text style={[s.title, { flex: 1 }]}>Leaderboard</Text>
        {([7, 30] as const).map((d) => (
          <Pressable
            key={d}
            onPress={() => setWindowDays(d)}
            accessibilityRole="button"
            accessibilityState={{ selected: windowDays === d }}
            style={[s.chip, windowDays === d && { backgroundColor: primary, borderColor: primary }]}
          >
            <Text style={[s.chipText, windowDays === d && { color: safeColor(gym.onPrimary, "#fff") }]}>{d} days</Text>
          </Pressable>
        ))}
      </View>
      <Text style={s.caption}>
        Missions you tick off plus days you check in, over the last {windowDays} days. Names and counts only.
      </Text>
      {board.isLoading ? (
        <ActivityIndicator color={primary} />
      ) : board.isError ? (
        <Text style={s.err}>Couldn't load the leaderboard.</Text>
      ) : board.data!.rows.length === 0 ? (
        <Text style={s.caption}>No one on the board yet.</Text>
      ) : (
        <View style={{ borderColor: "#222", borderWidth: 1 }}>
          {board.data!.rows.map((r, i) => (
            <View
              key={`${r.rank}-${r.name}-${i}`}
              style={[s.row, { paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: "#1a1a1a" }, r.isMe && { backgroundColor: `${primary}33` }]}
            >
              <Text style={[s.rowMeta, { width: 24 }]}>{r.rank}</Text>
              <View style={{ flex: 1 }}>
                <Text style={s.rowText} numberOfLines={1}>
                  {r.name}
                  {r.isMe ? "  (you)" : ""}
                </Text>
                <Text style={s.rowMeta}>
                  {r.missionsDone} missions · {r.checkinDays} check-ins
                </Text>
              </View>
              <Text style={s.score}>{r.score}</Text>
            </View>
          ))}
        </View>
      )}
      {me?.hidden ? <Text style={s.caption}>You're hidden from the board (your score: {me.score}).</Text> : null}
      <View style={s.row}>
        <Text style={[s.body, { flex: 1 }]}>Show me on the gym leaderboard</Text>
        <Switch
          value={me ? !me.hidden : true}
          disabled={setVisible.isPending}
          onValueChange={(v) => setVisible.mutate(v, { onSuccess: () => void board.refetch() })}
          accessibilityLabel="Show me on the gym leaderboard"
        />
      </View>
    </View>
  );
}

export default function GymScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const q = useGym();
  const { leave } = useGymActions();
  const gym = q.data?.gym ?? null;
  const top = Platform.OS === "web" ? 20 : insets.top;

  const confirmLeave = () => {
    if (!gym) return;
    if (Platform.OS === "web") {
      if (window.confirm(`Leave ${gym.name}?`)) leave.mutate();
      return;
    }
    Alert.alert(`Leave ${gym.name}?`, "You can rejoin with the code.", [
      { text: "Cancel", style: "cancel" },
      { text: "Leave", style: "destructive", onPress: () => leave.mutate() },
    ]);
  };

  return (
    <View style={s.root}>
      <ScrollView contentContainerStyle={{ paddingTop: top + 12, paddingHorizontal: 20, paddingBottom: 60, gap: 20 }}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back" style={s.row}>
          <Feather name="chevron-left" size={20} color={TEXT_SECONDARY} />
          <Text style={s.rowMeta}>Back</Text>
        </Pressable>

        {q.isLoading ? (
          <ActivityIndicator color="#8A6A2F" />
        ) : q.isError ? (
          <Text style={s.err}>Couldn't load your gym.</Text>
        ) : !gym ? (
          <JoinForm />
        ) : (
          <>
            <View style={[s.hero, { backgroundColor: safeColor(gym.primaryColor, "#D93A2B"), borderColor: `${safeColor(gym.accentColor, "#FFFFFF")}33` }]}>
              <GymWordmark gym={gym} height={48} />
              {gym.tagline ? <Text style={[s.body, { color: safeColor(gym.onPrimary, "#fff"), marginTop: 14 }]}>{gym.tagline}</Text> : null}
              <Text style={[s.caption, { color: safeColor(gym.onPrimary, "#fff"), opacity: 0.85, marginTop: 6 }]}>
                {gym.location ? `${gym.location} · ` : ""}
                {gym.memberCount} {gym.memberCount === 1 ? "member" : "members"}
              </Text>
            </View>
            {gym.canManage && gym.code ? (
              <View style={{ gap: 6 }}>
                <Text style={s.caption}>Join code (share it with your members)</Text>
                <Text selectable style={s.code}>
                  {gym.code.replace(/(.{4})(?=.)/g, "$1-")}
                </Text>
              </View>
            ) : null}
            <Board gym={gym} />
            <Pressable onPress={confirmLeave} disabled={leave.isPending} accessibilityRole="button" style={{ alignSelf: "center", padding: 12 }}>
              <Text style={[s.rowMeta, { textDecorationLine: "underline" }]}>Leave this gym</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#050505" },
  title: { fontFamily: FONT.medium, fontSize: 18, color: TEXT_PRIMARY },
  caption: { ...caption },
  body: { fontFamily: FONT.regular, fontSize: 15, lineHeight: 23, color: TEXT_SECONDARY },
  panel: { borderColor: "#222", borderWidth: 1, padding: 16, gap: 12 },
  hero: { padding: 20, borderWidth: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 36 },
  rowText: { fontFamily: FONT.regular, fontSize: 15, color: TEXT_PRIMARY },
  rowMeta: { fontFamily: FONT.regular, fontSize: 13, color: TEXT_SECONDARY },
  score: { fontFamily: FONT.medium, fontSize: 17, color: TEXT_PRIMARY, minWidth: 32, textAlign: "right" },
  chip: { borderColor: "#333", borderWidth: 1, paddingVertical: 6, paddingHorizontal: 12, minHeight: 36, justifyContent: "center" },
  chipText: { fontFamily: FONT.regular, fontSize: 13, color: TEXT_SECONDARY },
  input: { borderColor: "#333", borderWidth: 1, padding: 12, fontFamily: FONT.regular, fontSize: 17, color: TEXT_PRIMARY, textAlign: "center", letterSpacing: 3 },
  err: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 19, color: ERR },
  code: { fontFamily: FONT.medium, fontSize: 18, letterSpacing: 3, color: TEXT_PRIMARY },
  primary: { backgroundColor: "#8A6A2F", paddingVertical: 12, minHeight: 44, justifyContent: "center", alignItems: "center" },
  primaryText: { fontFamily: FONT.medium, fontSize: 14, color: "#fff" },
});
