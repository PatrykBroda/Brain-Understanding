import React, { useEffect, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import { Button, Screen } from "@/components/entry";
import { fonts, palette, radius, SCREEN_PAD } from "@/constants/entryTheme";
import { useGym, useGymChat, useMyGym } from "@/hooks/useGym";
import { gymTabs, type GymTab } from "@/lib/gym";
import { GCard, GText, HubTabs, g } from "@/components/gym/parts";
import { JoinByCode } from "@/components/gym/JoinByCode";
import { CreateGymCard } from "@/components/gym/CreateGymCard";
import { GymHeader } from "@/components/gym/GymHeader";
import { GymOverview } from "@/components/gym/GymOverview";
import { GymChat } from "@/components/gym/GymChat";
import { GymLeaderboard } from "@/components/gym/GymLeaderboard";
import { GymMembers } from "@/components/gym/GymMembers";
import { GymMissionsOwner } from "@/components/gym/GymMissionsOwner";
import { useOwnerGymMissions } from "@/hooks/useGymMissions";

/**
 * The gym hub. "In a gym?" comes ONLY from useMyGym() (server data): loading -> spinner, error -> retry,
 * none -> join/start, member -> hub. Never show the join form while the answer is unknown.
 */
export default function GymScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const state = useMyGym();
  const top = Platform.OS === "web" ? 12 : insets.top;
  const back = () => (router.canGoBack() ? router.back() : router.replace("/" as never));

  return (
    <Screen light={null}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={[s.topBar, { paddingTop: top + 4 }]}>
          <Pressable onPress={back} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back" style={s.backBtn}>
            <Feather name="chevron-left" size={24} color={palette.textHi} />
          </Pressable>
        </View>
        {state.status === "loading" ? (
          <View style={s.center}>
            <ActivityIndicator color={palette.gold} />
          </View>
        ) : state.status === "error" ? (
          <View style={{ padding: SCREEN_PAD }}>
            <GCard>
              <GText style={g.h}>Couldn't load your gym</GText>
              <GText style={g.dim}>Check your connection and try again.</GText>
              <Button title="Try again" variant="secondary" onPress={state.refetch} />
            </GCard>
          </View>
        ) : state.status === "none" ? (
          <NoGym bottom={insets.bottom} />
        ) : (
          <Hub key={state.id} name={state.name} role={state.role} bottom={insets.bottom} />
        )}
      </KeyboardAvoidingView>
    </Screen>
  );
}

function NoGym({ bottom }: { bottom: number }) {
  const router = useRouter();
  const params = useLocalSearchParams<{ create?: string }>();
  const [creating, setCreating] = useState(params.create === "1");
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.page, { paddingBottom: bottom + 48 }]}>
      <View style={{ gap: 6 }}>
        <Text style={g.title} accessibilityRole="header">
          Your gym
        </Text>
        <GText style={g.dim}>
          {creating
            ? "Set it up in a minute. Members join with the 6-digit code you share."
            : "Join your gym for a team chat and a weekly leaderboard, and so your coach can see your progress."}
        </GText>
      </View>
      {creating ? (
        <CreateGymCard onCancel={() => setCreating(false)} />
      ) : (
        <>
          <JoinByCode />
          <View style={{ gap: 10 }}>
            <GText style={g.label}>No code?</GText>
            <OptionRow icon="search" title="Find your gym" body="Search by name or city." onPress={() => router.push("/join-gym" as never)} />
            <OptionRow icon="plus" title="Start a gym" body="Run a gym? Set it up and share the code." onPress={() => setCreating(true)} />
          </View>
        </>
      )}
    </ScrollView>
  );
}

function OptionRow({ icon, title, body, onPress }: { icon: React.ComponentProps<typeof Feather>["name"]; title: string; body: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => [s.option, pressed && { backgroundColor: palette.raised }]}>
      <View style={s.optionIcon}>
        <Feather name={icon} size={18} color={palette.textHi} />
      </View>
      <View style={{ flex: 1 }}>
        <GText style={[g.body, { fontFamily: fonts.semi }]}>{title}</GText>
        <GText style={g.meta}>{body}</GText>
      </View>
      <Feather name="chevron-right" size={18} color={palette.textLow} />
    </Pressable>
  );
}

const GYM_TABS: GymTab[] = ["overview", "chat", "board", "missions", "members"];
const isGymTab = (v: unknown): v is GymTab => typeof v === "string" && (GYM_TABS as string[]).includes(v);

function Hub({ name, role, bottom }: { name: string; role: "owner" | "member"; bottom: number }) {
  const q = useGym();
  const qc = useQueryClient();
  const gym = q.data?.gym ?? null;
  // Probe the owner missions list: an older server without gym missions answers 404 -> no Missions tab.
  const ownerMissions = useOwnerGymMissions(gym?.id, !!gym?.canManage);
  const tabs = gymTabs(!!gym?.canManage, ownerMissions.data !== null);
  // `/gym?tab=missions` (etc.) opens a tab directly; unknown values fall back to Overview below.
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<GymTab>(() => (isGymTab(params.tab) ? params.tab : "overview"));
  // Lost manage rights (or the gym data changed): fall back to a tab that exists. Wait for the gym details first,
  // so a deep link to an owner tab isn't dropped while they load.
  useEffect(() => {
    if (gym && !tabs.some((t) => t.key === tab)) setTab("overview");
  }, [gym, tabs, tab]);
  // Poll chat only while it is on screen (Chat tab or the Overview preview).
  const chat = useGymChat(tab === "chat" || tab === "overview");
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    await qc.invalidateQueries({ queryKey: ["gym"] }).finally(() => setRefreshing(false));
  };

  const header = <GymHeader gym={gym} name={name} role={role} compact={tab === "chat"} />;
  const tabBar = <HubTabs value={tab} onChange={setTab} options={tabs} />;
  const detailsMissing = !gym ? (
    q.isError ? (
      <GCard>
        <GText style={g.err}>Couldn't load the gym details.</GText>
        <Button title="Try again" variant="secondary" onPress={() => void q.refetch()} />
      </GCard>
    ) : (
      <ActivityIndicator color={palette.gold} />
    )
  ) : null;

  if (tab === "chat") {
    return (
      <View style={[s.page, { flex: 1, paddingTop: 4, paddingBottom: Math.max(bottom, 12) }]}>
        {header}
        {tabBar}
        <GymChat chat={chat} />
      </View>
    );
  }
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[s.page, { paddingTop: 4, paddingBottom: bottom + 48 }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={palette.gold} />}
    >
      {header}
      {tabBar}
      {tab === "overview" ? (
        <>
          {detailsMissing}
          <GymOverview gym={gym} name={name} role={role} chat={chat} onOpenTab={setTab} />
        </>
      ) : tab === "board" ? (
        <GymLeaderboard />
      ) : tab === "missions" && gym ? (
        <GymMissionsOwner gym={gym} />
      ) : gym ? (
        <GymMembers gym={gym} />
      ) : (
        detailsMissing
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  topBar: { paddingHorizontal: SCREEN_PAD - 10, paddingBottom: 2 },
  backBtn: { minHeight: 44, minWidth: 44, justifyContent: "center", paddingHorizontal: 6 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  page: { paddingHorizontal: SCREEN_PAD, gap: 14 },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: palette.border,
    backgroundColor: palette.surface,
  },
  optionIcon: { width: 38, height: 38, borderRadius: radius.sm, backgroundColor: palette.raised, alignItems: "center", justifyContent: "center" },
});
