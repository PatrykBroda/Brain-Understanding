import React, { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { Button } from "@/components/entry";
import { fonts, palette, radius } from "@/constants/entryTheme";
import { gymErrorMessage, useGymActions, useLeaderboard } from "@/hooks/useGym";
import { useJuniorEntry } from "@/hooks/useJuniorEntry";
import { brandAccent, formatCode, gymShareText, weekSummary, type Gym, type GymRole, type GymTab } from "@/lib/gym";
import { DotLine, GCard, GText, canCopy, confirmAction, copyText, g, shareText } from "./parts";
import { ChatBubble, type GymChatState } from "./GymChat";
import { GymMissionsCard } from "./GymMissionsCard";

function InviteCard({ gym }: { gym: Gym }) {
  const [note, setNote] = useState<string | null>(null);
  if (!gym.code) return null;
  const code = formatCode(gym.code);
  const flash = (t: string) => {
    setNote(t);
    setTimeout(() => setNote(null), 2200);
  };
  return (
    <GCard>
      <View style={g.row}>
        <GText style={[g.h, { flex: 1 }]}>Invite training partners</GText>
        <Feather name="user-plus" size={18} color={palette.textMid} />
      </View>
      <Text selectable style={s.code} accessibilityLabel={`Gym code ${code}`}>
        {code}
      </Text>
      <GText style={g.dim}>They enter this code in FRAME to join {gym.name}.</GText>
      <View style={{ flexDirection: "row", gap: 10 }}>
        {canCopy() ? (
          <Button
            title="Copy code"
            variant="secondary"
            style={{ flex: 1, paddingHorizontal: 12 }}
            onPress={() => void copyText(gym.code!).then((ok) => flash(ok ? "Code copied" : "Couldn't copy. Select the code above."))}
          />
        ) : null}
        <Button
          title="Share"
          style={{ flex: 1, paddingHorizontal: 12 }}
          onPress={() =>
            void shareText(gymShareText(gym.name, gym.code!)).then((r) => {
              if (r === "copied") flash("Invite copied");
              else if (r === "failed") flash("Couldn't share. Select the code above.");
            })
          }
        />
      </View>
      {note ? <GText style={g.meta}>{note}</GText> : null}
    </GCard>
  );
}

function ThisWeekCard({ onOpen }: { onOpen: () => void }) {
  const board = useLeaderboard(7, true);
  const me = board.data?.me ?? null;
  const sum = weekSummary(me);
  return (
    <GCard>
      <GText style={g.label}>This week</GText>
      {board.isPending ? (
        <ActivityIndicator color={palette.gold} />
      ) : board.isError ? (
        <GText style={g.err}>{gymErrorMessage(board.error)}</GText>
      ) : (
        <View style={{ gap: 2 }}>
          <GText style={g.h}>{sum.headline}</GText>
          <DotLine style={g.dim} text={sum.detail} />
        </View>
      )}
      <LinkRow label="See the leaderboard" onPress={onOpen} />
    </GCard>
  );
}

function LatestChatCard({ chat, onOpen }: { chat: GymChatState; onOpen: () => void }) {
  const last = chat.messages.slice(-2);
  return (
    <GCard>
      <GText style={g.label}>Latest in chat</GText>
      {!chat.loaded ? (
        chat.failed ? <GText style={g.err}>Couldn't load chat.</GText> : <ActivityIndicator color={palette.gold} />
      ) : last.length === 0 ? (
        <GText style={g.dim}>No messages yet. Be the first to say hi.</GText>
      ) : (
        <View style={{ gap: 8 }}>
          {last.map((m) => (
            <ChatBubble key={m.id} m={m} />
          ))}
        </View>
      )}
      <Button title="Open chat" variant="secondary" onPress={onOpen} />
    </GCard>
  );
}

function LinkRow({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={s.linkRow} hitSlop={6}>
      <Text style={g.link}>{label}</Text>
      <Feather name="chevron-right" size={16} color={palette.gold} />
    </Pressable>
  );
}

const childStatus = (m: { status: string; gymName: string } | null) =>
  !m ? "Not in a gym yet" : m.status === "approved" ? m.gymName : m.status === "pending" ? `Waiting for ${m.gymName}` : `Not accepted by ${m.gymName}`;

export function GymOverview({
  gym,
  name,
  role,
  chat,
  onOpenTab,
}: {
  gym: Gym | null;
  name: string;
  role: GymRole;
  chat: GymChatState;
  onOpenTab: (t: GymTab) => void;
}) {
  const router = useRouter();
  const { me } = useJuniorEntry();
  const { leave } = useGymActions();
  const isParent = me?.activeRole === "parent" && (me.children?.length ?? 0) > 0;
  const staff = me?.staff?.[0];
  const owner = role === "owner";
  const manage = !!gym?.canManage;
  // Parents see their usual view (no tick boxes); everyone else gets this week's gym missions.
  const missions =
    me?.activeRole === "parent" ? null : (
      <GymMissionsCard variant="overview" accent={brandAccent(gym?.primaryColor, palette.gold)} canManage={manage} onManage={() => onOpenTab("missions")} />
    );
  const week = (
    <>
      <ThisWeekCard onOpen={() => onOpenTab("board")} />
      {missions}
    </>
  );
  const latest = <LatestChatCard chat={chat} onOpen={() => onOpenTab("chat")} />;

  const confirmLeave = () =>
    confirmAction(
      `Leave ${name}?`,
      owner
        ? "You'll stay the owner, but you won't see the chat, leaderboard or members until you rejoin with the code."
        : "You'll lose the chat and leaderboard. You can rejoin with the code.",
      "Leave",
      () => leave.mutate(),
    );

  return (
    <View style={{ gap: 14 }}>
      {manage ? (
        <>
          {gym ? <InviteCard gym={gym} /> : null}
          <GCard>
            <View style={g.row}>
              <GText style={[g.h, { flex: 1 }]}>Manage your gym</GText>
              <Feather name="settings" size={18} color={palette.textMid} />
            </View>
            <GText style={g.dim}>See who's in, remove members and get a new join code.</GText>
            <Button title="Manage members" variant="secondary" onPress={() => onOpenTab("members")} />
            {staff ? <Button title="Open coach board" variant="ghost" onPress={() => router.push("/(coach)/board" as never)} /> : null}
          </GCard>
          {week}
          {latest}
        </>
      ) : (
        // Members come for their week and the chat; the invite code is a nice-to-have at the bottom.
        <>
          {week}
          {latest}
          {gym ? <InviteCard gym={gym} /> : null}
        </>
      )}

      {isParent ? (
        <GCard>
          <GText style={g.h}>Your children</GText>
          {me!.children.map((c) => (
            <View key={c.id} style={s.childRow}>
              <View style={s.avatar}>
                <Text style={s.avatarText}>{(c.displayName.trim()[0] ?? "?").toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <GText numberOfLines={1}>{c.displayName}</GText>
                <GText style={g.meta}>{childStatus(c.membership)}</GText>
              </View>
            </View>
          ))}
          <GText style={g.meta}>Your children's gyms are managed in the Parent area, separate from your own gym.</GText>
          <Button title="Open Parent area" variant="secondary" onPress={() => router.push("/(parent)/home" as never)} />
        </GCard>
      ) : null}

      {leave.isError ? <GText style={g.err}>{gymErrorMessage(leave.error)}</GText> : null}
      <Button title="Leave gym" variant="danger" loading={leave.isPending} onPress={confirmLeave} style={{ marginTop: 10 }} />
    </View>
  );
}

const s = StyleSheet.create({
  code: { fontFamily: fonts.semi, fontSize: 34, lineHeight: 40, letterSpacing: 5, color: palette.textHi, fontVariant: ["tabular-nums"] },
  linkRow: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", minHeight: 32 },
  childRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 4 },
  avatar: { width: 34, height: 34, borderRadius: radius.pill, backgroundColor: palette.raised, alignItems: "center", justifyContent: "center" },
  avatarText: { fontFamily: fonts.semi, fontSize: 14, color: palette.textMid },
});
