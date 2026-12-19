import React, { useMemo, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { fonts, palette, radius } from "@/constants/entryTheme";
import { gymErrorMessage, useGymChat } from "@/hooks/useGym";
import { canDeleteMessage, chatTime, withDaySeparators, type ChatMessage } from "@/lib/gym";
import { FREE_TEXT } from "@/lib/textInputProps";
import { GText, confirmAction, g } from "./parts";

export type GymChatState = ReturnType<typeof useGymChat>;

/** One message. Own = right, raised surface + gold hairline. Others = left with the author's name. */
export function ChatBubble({
  m,
  deletable,
  selected,
  onSelect,
  onDelete,
}: {
  m: ChatMessage;
  deletable?: boolean;
  selected?: boolean;
  onSelect?: () => void;
  onDelete?: () => void;
}) {
  const mine = m.author.isMe;
  return (
    <View style={{ alignItems: mine ? "flex-end" : "flex-start", gap: 4 }}>
      <Pressable
        onLongPress={deletable ? onSelect : undefined}
        onPress={deletable ? onSelect : undefined}
        disabled={!deletable}
        accessibilityHint={deletable ? "Press to show delete" : undefined}
        style={[s.bubble, mine ? s.mine : s.theirs, selected && { borderColor: palette.redHair }]}
      >
        {!mine ? (
          <Text style={s.author} numberOfLines={1}>
            {m.author.name}
          </Text>
        ) : null}
        {/* RN <Text> renders plain text: no HTML interpretation. */}
        <Text selectable style={s.text}>
          {m.text}
        </Text>
        <Text style={[s.time, mine && { textAlign: "right" }]}>{chatTime(m.createdAt)}</Text>
      </Pressable>
      {selected && onDelete ? (
        <Pressable onPress={onDelete} accessibilityRole="button" accessibilityLabel="Delete message" hitSlop={8} style={s.deleteBtn}>
          <Feather name="trash-2" size={13} color={palette.redText} />
          <Text style={s.deleteText}>Delete</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function DaySeparator({ label }: { label: string }) {
  return (
    <View style={s.dayRow} accessibilityRole="header">
      <View style={s.dayLine} />
      <Text style={s.dayText}>{label}</Text>
      <View style={s.dayLine} />
    </View>
  );
}

/** Full chat tab: scrolling history (fills the space) and a composer pinned underneath. */
export function GymChat({ chat }: { chat: GymChatState }) {
  const scroll = useRef<ScrollView>(null);
  const atBottom = useRef(true);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const rows = useMemo(() => withDaySeparators(chat.messages), [chat.messages]);
  const canSend = !!text.trim() && !sending;

  const send = async () => {
    const t = text.trim();
    if (!t || sending) return;
    setSending(true);
    setErr(null);
    try {
      await chat.send(t);
      setText("");
      atBottom.current = true;
    } catch (e) {
      setErr(gymErrorMessage(e));
    } finally {
      setSending(false);
    }
  };
  const remove = (m: ChatMessage) =>
    confirmAction("Delete message?", "It will be removed for everyone in the gym.", "Delete", () => {
      setSelected(null);
      void chat.remove(m.id).catch((e) => setErr(gymErrorMessage(e)));
    });
  const older = async () => {
    setLoadingOlder(true);
    atBottom.current = false;
    try {
      await chat.loadOlder();
    } catch (e) {
      setErr(gymErrorMessage(e));
    } finally {
      setLoadingOlder(false);
    }
  };

  return (
    <View style={{ flex: 1, gap: 10 }}>
      <View style={s.panel}>
        <ScrollView
          ref={scroll}
          contentContainerStyle={{ padding: 12, gap: 10, flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          onScroll={(e) => {
            const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
            atBottom.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - 40;
          }}
          scrollEventThrottle={100}
          onContentSizeChange={() => {
            if (atBottom.current) scroll.current?.scrollToEnd({ animated: false });
          }}
        >
          {chat.hasMore ? (
            <Pressable onPress={() => void older()} disabled={loadingOlder} accessibilityRole="button" style={s.older}>
              {loadingOlder ? <ActivityIndicator color={palette.gold} size="small" /> : <Text style={g.link}>Load earlier</Text>}
            </Pressable>
          ) : null}
          {!chat.loaded ? (
            chat.failed ? (
              <GText style={[g.err, { textAlign: "center", marginTop: 24 }]}>Couldn't load chat. Retrying…</GText>
            ) : (
              <ActivityIndicator color={palette.gold} style={{ marginTop: 24 }} />
            )
          ) : rows.length === 0 ? (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 32 }}>
              <Feather name="message-circle" size={22} color={palette.textLow} />
              <GText style={g.h}>No messages yet</GText>
              <GText style={[g.dim, { textAlign: "center" }]}>Say hi to your gym. Everyone in the gym sees this chat.</GText>
            </View>
          ) : (
            rows.map((r) =>
              r.kind === "day" ? (
                <DaySeparator key={r.key} label={r.label} />
              ) : (
                <ChatBubble
                  key={r.key}
                  m={r.message}
                  deletable={canDeleteMessage(r.message, chat.canModerate)}
                  selected={selected === r.message.id}
                  onSelect={() => setSelected((cur) => (cur === r.message.id ? null : r.message.id))}
                  onDelete={() => remove(r.message)}
                />
              ),
            )
          )}
        </ScrollView>
      </View>
      {err ? <GText style={g.err}>{err}</GText> : null}
      <View style={s.composer}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Message your gym"
          placeholderTextColor={palette.textLow}
          selectionColor={palette.gold}
          maxLength={1000}
          multiline
          // web renders a <textarea rows=2> by default, taller than the send button; start at one line.
          {...(Platform.OS === "web" ? ({ rows: 1 } as object) : null)}
          blurOnSubmit={false}
          onSubmitEditing={() => void send()}
          onKeyPress={(e) => {
            // web: Enter sends, Shift+Enter adds a line
            const ne = e.nativeEvent as { key?: string; shiftKey?: boolean };
            if (Platform.OS === "web" && ne.key === "Enter" && !ne.shiftKey) {
              (e as unknown as { preventDefault?: () => void }).preventDefault?.();
              void send();
            }
          }}
          {...FREE_TEXT}
          accessibilityLabel="Message"
          style={s.input}
        />
        <Pressable
          onPress={() => void send()}
          disabled={!canSend}
          accessibilityRole="button"
          accessibilityLabel="Send"
          accessibilityState={{ disabled: !canSend, busy: sending }}
          style={({ pressed }) => [s.send, canSend ? { backgroundColor: pressed ? palette.goldPressed : palette.gold } : s.sendOff]}
        >
          {sending ? (
            <ActivityIndicator color={palette.onGold} size="small" />
          ) : (
            <Feather name="arrow-up" size={20} color={canSend ? palette.onGold : palette.textLow} />
          )}
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  panel: { flex: 1, backgroundColor: palette.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: palette.border, overflow: "hidden" },
  bubble: { maxWidth: "84%", paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.md, borderWidth: 1, gap: 2 },
  mine: { backgroundColor: palette.raised, borderColor: palette.goldHair, borderBottomRightRadius: 4 },
  theirs: { backgroundColor: palette.bg, borderColor: palette.border, borderBottomLeftRadius: 4 },
  author: { fontFamily: fonts.semi, fontSize: 12, lineHeight: 16, color: palette.goldPale },
  text: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: palette.textHi },
  time: { fontFamily: fonts.regular, fontSize: 11, lineHeight: 14, color: palette.textLow },
  deleteBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: palette.redWash, borderWidth: 1, borderColor: palette.redHair },
  deleteText: { fontFamily: fonts.medium, fontSize: 12, color: palette.redText },
  dayRow: { flexDirection: "row", alignItems: "center", gap: 10, marginVertical: 4 },
  dayLine: { flex: 1, height: 1, backgroundColor: palette.hairline },
  dayText: { fontFamily: fonts.medium, fontSize: 12, color: palette.textLow },
  older: { alignSelf: "center", paddingVertical: 6, paddingHorizontal: 12, minHeight: 32, justifyContent: "center" },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  input: {
    flex: 1,
    minHeight: 48,
    maxHeight: 120,
    paddingHorizontal: 14,
    paddingTop: 13,
    paddingBottom: 13,
    borderRadius: radius.md,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.borderStrong,
    color: palette.textHi,
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 20,
    ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null),
  },
  send: { width: 48, height: 48, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  sendOff: { backgroundColor: palette.raised, borderWidth: 1, borderColor: palette.hairline },
});
