import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useState } from "react";
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { gymErrorMessage, useGym, useGymActions, useGymChat, useLeaderboard } from "@/hooks/useGym";
import { GymWordmark } from "@/components/GymWordmark";
import { GYM_COLOR_PRESETS, cleanCodeInput, formatCode, safeColor, type Gym } from "@/lib/gym";
import { FREE_TEXT } from "@/lib/textInputProps";
import { FONT, TEXT_PRIMARY, TEXT_SECONDARY, caption } from "@/constants/typography";

const ERR = "#b5523b";

function JoinForm() {
  const router = useRouter();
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
        onChangeText={(v) => setCode(cleanCodeInput(v))}
        placeholder="6-digit code"
        placeholderTextColor="#666"
        keyboardType="number-pad"
        maxLength={7}
        autoCorrect={false}
        {...FREE_TEXT}
        accessibilityLabel="Gym code"
        style={s.input}
      />
      {join.isError ? <Text style={s.err}>{gymErrorMessage(join.error)}</Text> : null}
      <Pressable
        onPress={() => code.length === 6 && join.mutate(code)}
        disabled={join.isPending || code.length !== 6}
        style={[s.primary, (join.isPending || code.length !== 6) && { opacity: 0.5 }]}
        accessibilityRole="button"
      >
        {join.isPending ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryText}>Join</Text>}
      </Pressable>
      <Pressable onPress={() => router.push("/join-gym" as never)} accessibilityRole="button" style={{ alignSelf: "center", padding: 8 }}>
        <Text style={[s.rowMeta, { textDecorationLine: "underline" }]}>Don't have a code? Find a gym</Text>
      </Pressable>
    </View>
  );
}

function CreateGymForm() {
  const { create } = useGymActions();
  const params = useLocalSearchParams<{ create?: string }>();
  const [open, setOpen] = useState(params.create === "1");
  const [name, setName] = useState("");
  const [tagline, setTagline] = useState("");
  const [color, setColor] = useState(0);
  const preset = GYM_COLOR_PRESETS[color]!;
  const ready = name.trim().length >= 3 && !create.isPending;
  if (!open) {
    return (
      <View style={s.panel}>
        <Text style={s.body}>Run a gym? Set up yours and share the code with your students.</Text>
        <Pressable onPress={() => setOpen(true)} accessibilityRole="button" style={s.secondary}>
          <Text style={s.secondaryText}>Create a gym</Text>
        </Pressable>
      </View>
    );
  }
  return (
    <View style={s.panel}>
      <Text style={s.title}>Create a gym</Text>
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder="Gym name"
        placeholderTextColor="#666"
        maxLength={50}
        {...FREE_TEXT}
        accessibilityLabel="Gym name"
        style={[s.input, { textAlign: "left", letterSpacing: 0 }]}
      />
      <TextInput
        value={tagline}
        onChangeText={setTagline}
        placeholder="Tagline (optional)"
        placeholderTextColor="#666"
        maxLength={120}
        {...FREE_TEXT}
        accessibilityLabel="Tagline"
        style={[s.input, { textAlign: "left", letterSpacing: 0 }]}
      />
      <View style={{ flexDirection: "row", gap: 12, justifyContent: "center", paddingVertical: 4 }}>
        {GYM_COLOR_PRESETS.map((p, i) => (
          <Pressable
            key={p.label}
            onPress={() => setColor(i)}
            accessibilityRole="radio"
            accessibilityLabel={p.label}
            accessibilityState={{ selected: color === i }}
            hitSlop={4}
            style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: p.primary, borderWidth: 2, borderColor: color === i ? "#fff" : "transparent" }}
          />
        ))}
      </View>
      {create.isError ? <Text style={s.err}>{gymErrorMessage(create.error)}</Text> : null}
      <Pressable
        onPress={() =>
          ready &&
          create.mutate({ name: name.trim(), tagline: tagline.trim() || undefined, primaryColor: preset.primary, accentColor: preset.accent })
        }
        disabled={!ready}
        style={[s.primary, !ready && { opacity: 0.5 }]}
        accessibilityRole="button"
      >
        {create.isPending ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryText}>Create gym</Text>}
      </Pressable>
    </View>
  );
}

function Chat({ gym }: { gym: Gym }) {
  const chat = useGymChat(true);
  const primary = safeColor(gym.primaryColor, "#D93A2B");
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const send = async () => {
    const t = text.trim();
    if (!t || sending) return;
    setSending(true);
    setErr(null);
    try {
      await chat.send(t);
      setText("");
    } catch (e) {
      setErr(gymErrorMessage(e));
    } finally {
      setSending(false);
    }
  };
  // Newest at the bottom; show the latest ~40 inline (older ones via "Earlier messages").
  return (
    <View style={{ gap: 10 }}>
      <Text style={s.title}>Gym chat</Text>
      <View style={{ borderColor: "#222", borderWidth: 1, padding: 12, gap: 10, minHeight: 120 }}>
        {chat.hasMore ? (
          <Pressable onPress={() => void chat.loadOlder().catch(() => undefined)} accessibilityRole="button">
            <Text style={[s.rowMeta, { textDecorationLine: "underline" }]}>Earlier messages</Text>
          </Pressable>
        ) : null}
        {!chat.loaded ? (
          chat.failed ? <Text style={s.err}>Couldn't load chat.</Text> : <ActivityIndicator color={primary} />
        ) : chat.messages.length === 0 ? (
          <Text style={s.caption}>No messages yet. Say oss.</Text>
        ) : (
          chat.messages.slice(-40).map((m) => (
            <View key={m.id} style={{ alignItems: m.author.isMe ? "flex-end" : "flex-start" }}>
              <Text style={s.rowMeta}>
                {m.author.isMe ? "You" : m.author.name} ·{" "}
                {new Date(m.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                {chat.canModerate || m.author.isMe ? (
                  <Text onPress={() => void chat.remove(m.id).catch(() => undefined)} accessibilityRole="button" accessibilityLabel="Delete message" style={{ textDecorationLine: "underline" }}>
                    {"  delete"}
                  </Text>
                ) : null}
              </Text>
              {/* React Native <Text> renders plain text: no HTML interpretation. */}
              <View style={{ backgroundColor: m.author.isMe ? primary : "#161616", paddingHorizontal: 12, paddingVertical: 8, maxWidth: "88%" }}>
                <Text selectable style={[s.rowText, m.author.isMe && { color: safeColor(gym.onPrimary, "#fff") }]}>{m.text}</Text>
              </View>
            </View>
          ))
        )}
      </View>
      <View style={s.row}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Message your gym"
          placeholderTextColor="#666"
          maxLength={1000}
          onSubmitEditing={() => void send()}
          returnKeyType="send"
          {...FREE_TEXT}
          accessibilityLabel="Message"
          style={[s.input, { flex: 1, textAlign: "left", letterSpacing: 0, fontSize: 15 }]}
        />
        <Pressable onPress={() => void send()} disabled={sending || !text.trim()} accessibilityRole="button" style={[s.primary, { paddingHorizontal: 16 }, (sending || !text.trim()) && { opacity: 0.5 }]}>
          <Text style={s.primaryText}>Send</Text>
        </Pressable>
      </View>
      {err ? <Text style={s.err}>{err}</Text> : null}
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
          <>
            <JoinForm />
            <CreateGymForm />
          </>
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
            {gym.code ? (
              <View style={{ gap: 6 }}>
                <Text style={s.caption}>Gym code (share it with training partners)</Text>
                <Text selectable style={s.code}>
                  {formatCode(gym.code)}
                </Text>
              </View>
            ) : null}
            <Chat gym={gym} />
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
  secondary: { borderColor: "#555", borderWidth: 1, paddingVertical: 12, minHeight: 44, justifyContent: "center", alignItems: "center" },
  secondaryText: { fontFamily: FONT.medium, fontSize: 14, color: TEXT_PRIMARY },
  primaryText: { fontFamily: FONT.medium, fontSize: 14, color: "#fff" },
});
