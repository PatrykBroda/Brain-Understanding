import React, { useEffect, useMemo, useState } from "react";
import { Alert, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import { apiGet, apiPost } from "@/lib/api";
import { Button, Field } from "@/components/entry";
import { fonts, palette, radius } from "@/constants/entryTheme";
import { EmptyCard, ErrorBox, Page, Section, StatusPill, errMsg } from "@/components/junior/ui";
import { GymSummaryCard, GymTile } from "@/components/gym/GymSummaryCard";
import { useRoleSwitch } from "@/components/junior/useRoleSwitch";
import {
  joinStatusLabel,
  joinStatusLine,
  joinStatusTone,
  type GymHit,
  type JoinRequest,
} from "@/lib/juniorAccounts";
import { gymMetaLine, gymRoleLabel, mergeGymHits, type JuniorMe, type MergedGymHit } from "@/lib/junior";
import { gymErrorMessage, useGymActions } from "@/hooks/useGym";
import { useGymEntry } from "@/hooks/useGymEntry";
import { cleanCodeInput, needsAthleteView, type GymClubHit } from "@/lib/gym";
import { FREE_TEXT } from "@/lib/textInputProps";

type Row = MergedGymHit<GymClubHit, GymHit>;

// react-native-web draws the browser focus ring on inputs; the bordered box is the focus cue here.
const WEB_NO_OUTLINE = (Platform.OS === "web" ? { outlineStyle: "none" } : {}) as object;

/**
 * Find your gym. Two systems behind one list:
 *  - code gyms: your own account joins with the gym's 6-digit code (chat, leaderboard, branding);
 *  - junior-portal gyms: a parent asks for a place for their child; the gym approves it.
 * Already in a gym (server data, useGymEntry): "You're in X" first, the finder only under "Switch gym".
 * Params: ?child=<id> presets "Who is joining", ?q= prefills the search.
 */
export default function JoinGymScreen() {
  const router = useRouter();
  // Back to an existing /gym in the stack (no second hub polling chat); replaces this screen if there is none.
  const openGym = () => router.dismissTo("/gym" as never);
  const qc = useQueryClient();
  const params = useLocalSearchParams<{ child?: string; q?: string }>();
  const [q, setQ] = useState(typeof params.q === "string" ? params.q : "");
  const [term, setTerm] = useState(q.trim());
  const [whoPick, setWho] = useState<string | null>(typeof params.child === "string" ? params.child : null); // null = me
  const [switchOpen, setSwitchOpen] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);

  const me = useQuery({ queryKey: ["junior", "me"], queryFn: () => apiGet<JuniorMe>("/junior/me"), retry: false });
  const kids = me.data?.children ?? [];
  const who = whoPick && kids.some((k) => k.id === whoPick) ? whoPick : null;
  const kidName = (id: string | null) => kids.find((k) => k.id === id)?.displayName ?? "your child";

  const mine = useGymEntry(me.data?.club ?? null);
  const m = mine.status === "member" ? mine : null;
  const member = !!m;
  // Own code join / create: only on a real "no gym", or when a member opens "Switch gym". Never while loading.
  const ownFinder = who === null && (mine.status === "none" || (member && switchOpen));
  const showSearch = ownFinder || who !== null;

  const hits = useQuery({
    queryKey: ["junior", "gym-search", term],
    queryFn: () => apiGet<{ gyms: GymHit[]; clubs?: GymClubHit[] }>(`/junior/gym-search?q=${encodeURIComponent(term)}`),
    enabled: showSearch,
  });
  const reqs = useQuery({ queryKey: ["junior", "join-requests"], queryFn: () => apiGet<{ requests: JoinRequest[] }>("/junior/gym-join-requests"), retry: false });

  const send = useMutation({
    mutationFn: (gymId: string) => apiPost("/junior/gym-join-requests", { gymId, ...(who ? { childId: who } : {}) }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["junior"] }),
    onError: (e) => Alert.alert("Could not send request", errMsg(e)),
  });
  const cancel = useMutation({
    mutationFn: (id: string) => apiPost(`/junior/gym-join-requests/${id}/cancel`, {}),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["junior"] }),
    onError: (e) => Alert.alert("Could not cancel", errMsg(e)),
  });

  const { join } = useGymActions();
  const { switchTo, busy: switching, consentModal } = useRoleSwitch();
  const [code, setCode] = useState("");
  const [picked, setPicked] = useState<number | null>(null); // the code gym row whose inline code input is open
  const [pickedCode, setPickedCode] = useState("");
  // Straight to the gym page: no Alert (react-native-web drops Alert buttons, which stranded people here).
  const joinWith = (c: string, gymId?: number) => join.mutate(gymId ? { code: c, gymId } : c, { onSuccess: openGym });

  const rows = useMemo(() => {
    const all = mergeGymHits(hits.data?.clubs ?? [], hits.data?.gyms ?? []);
    // A child can only get a place at a junior-portal gym: code-only gyms are for your own account.
    return who === null ? all : all.filter((r) => r.junior);
  }, [hits.data, who]);
  const openReq = (gymId: string) =>
    (reqs.data?.requests ?? []).find((r) => r.gymId === gymId && (r.status === "pending" || r.status === "approved") && (who ? r.childId === who : r.kind === "member"));
  const requests = reqs.data?.requests ?? [];

  const joinError = join.isError ? (
    <JoinError err={join.error} switching={switching} onSwitch={() => void switchTo("athlete")} />
  ) : null;

  const title = m ? "Your gym" : who ? `Find ${kidName(who)}'s gym` : "Find your gym";
  const subtitle = m
    ? undefined
    : who
      ? "Ask the gym for a place. Nothing is shared until the gym approves."
      : "Search by name or city, then join with the code your gym gave you.";

  return (
    <Page title={title} subtitle={subtitle} roleBar={false}>
      {m ? (
        <View style={st.inCard} testID="join-gym-member">
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <GymTile name={m.name} gym={m.gym} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={st.eyebrow}>You're in</Text>
              <Text style={st.name}>{m.name}</Text>
              <Text style={st.meta}>{gymMetaLine(m.gym?.memberCount, gymRoleLabel(m.role))}</Text>
            </View>
          </View>
          <Button title="Open gym" onPress={openGym} />
        </View>
      ) : mine.status === "loading" || mine.status === "error" ? (
        // Unknown is never "no gym": no code entry until the server has answered.
        <GymSummaryCard />
      ) : null}

      {kids.length > 0 ? (
        <View style={{ gap: 8 }}>
          <Section>Who is joining</Section>
          <View style={st.chips}>
            <Chip label="Me" on={who === null} onPress={() => setWho(null)} />
            {kids.map((k) => (
              <Chip key={k.id} label={k.displayName} on={who === k.id} onPress={() => setWho(k.id)} />
            ))}
          </View>
        </View>
      ) : null}

      {m && who === null ? (
        <Pressable
          onPress={() => setSwitchOpen((o) => !o)}
          style={st.disclosure}
          accessibilityRole="button"
          accessibilityState={{ expanded: switchOpen }}
          testID="switch-gym"
        >
          <View style={{ flex: 1 }}>
            <Text style={st.discTitle}>Switch gym</Text>
            <Text style={st.meta}>{`Joining another gym replaces ${m.name} as your gym.`}</Text>
          </View>
          <Feather name={switchOpen ? "chevron-up" : "chevron-down"} size={20} color={palette.textLow} />
        </Pressable>
      ) : null}

      {showSearch ? (
        <>
          <Field label="Search by gym name or city" value={q} onChangeText={setQ} autoCapitalize="none" autoCorrect={false} />
          {hits.isError ? <ErrorBox error={hits.error} retry={() => void hits.refetch()} /> : null}
          {hits.data && rows.length === 0 ? (
            <EmptyCard
              title="No gyms found"
              body={
                term
                  ? `Nothing matches "${term}". Check the spelling, or try the city.`
                  : who
                    ? "No gyms take junior requests in FRAME yet."
                    : "No gyms are listed yet. Your gym can give you its 6-digit code."
              }
            />
          ) : null}
          {rows.map((r) => {
            const o = r.junior ? openReq(r.junior.id) : undefined;
            return (
              <View key={r.key} style={st.row} testID={`gym-hit-${r.key}`}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <GymTile name={r.name} size={40} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={st.name}>{r.name}</Text>
                    {r.city ? <Text style={st.meta}>{r.city}</Text> : null}
                  </View>
                  {o ? <StatusPill label={joinStatusLabel(o.status)} tone={joinStatusTone(o.status)} /> : null}
                </View>

                {who === null && r.club ? (
                  m && m.id === r.club.id ? (
                    <Text style={st.hint}>This is your gym.</Text>
                  ) : picked === r.club.id ? (
                    <View style={{ gap: 8 }}>
                      <Text style={st.hint}>Enter the 6-digit code your gym gave you</Text>
                      <TextInput
                        value={pickedCode}
                        onChangeText={(v) => setPickedCode(cleanCodeInput(v))}
                        placeholder="000 000"
                        placeholderTextColor={palette.textLow}
                        keyboardType="number-pad"
                        maxLength={7}
                        autoCorrect={false}
                        autoFocus
                        {...FREE_TEXT}
                        accessibilityLabel={`Code for ${r.name}`}
                        style={[st.codeInput, WEB_NO_OUTLINE]}
                      />
                      {joinError}
                      <Button title="Join" loading={join.isPending} disabled={pickedCode.length !== 6} onPress={() => joinWith(pickedCode, r.club!.id)} />
                    </View>
                  ) : (
                    <Button
                      title="Join with code"
                      variant="secondary"
                      onPress={() => {
                        join.reset();
                        setPickedCode("");
                        setPicked(r.club!.id);
                      }}
                    />
                  )
                ) : null}

                {r.junior && who !== null && !o ? (
                  <Button
                    title={`Request a place for ${kidName(who)}`}
                    variant="secondary"
                    loading={send.isPending && send.variables === r.junior.id}
                    onPress={() => send.mutate(r.junior!.id)}
                  />
                ) : null}
                {r.junior && who === null && kids.length > 0 ? (
                  <Text style={st.hint}>Kids' places: pick your child under "Who is joining" to ask for one.</Text>
                ) : null}
                {r.junior && !r.club && who === null && kids.length === 0 ? (
                  <Text style={st.hint}>Ask this gym for its 6-digit code to join it yourself.</Text>
                ) : null}
              </View>
            );
          })}
        </>
      ) : null}

      {ownFinder && picked === null ? (
        <View style={st.row} testID="code-card">
          <Text style={st.name}>Have your gym's code?</Text>
          <Text style={st.meta}>Ask your gym for its 6-digit code. You get the gym chat and the weekly leaderboard.</Text>
          <TextInput
            value={code}
            onChangeText={(v) => setCode(cleanCodeInput(v))}
            placeholder="000 000"
            placeholderTextColor={palette.textLow}
            keyboardType="number-pad"
            maxLength={7}
            autoCorrect={false}
            {...FREE_TEXT}
            accessibilityLabel="Gym code"
            style={[st.codeInput, WEB_NO_OUTLINE]}
          />
          {picked === null ? joinError : null}
          <Button
            title="Join gym"
            loading={join.isPending && picked === null}
            disabled={code.length !== 6}
            onPress={() => {
              setPicked(null);
              joinWith(code);
            }}
          />
          <Button title="Start a gym" variant="ghost" onPress={() => router.push("/gym?create=1" as never)} />
        </View>
      ) : null}

      {requests.length > 0 ? <Section>Your requests</Section> : null}
      {requests.map((r) => (
        <View key={r.id} style={st.row}>
          <Text style={st.name}>{r.gymName}</Text>
          <Text style={st.meta}>{r.kind === "junior" && r.childName ? `For ${r.childName}` : "For you"}{r.city ? `, ${r.city}` : ""}</Text>
          <StatusPill label={joinStatusLabel(r.status)} tone={joinStatusTone(r.status)} />
          <Text style={st.meta}>{joinStatusLine(r)}</Text>
          {r.status === "pending" ? <Button title="Cancel request" variant="ghost" loading={cancel.isPending && cancel.variables === r.id} onPress={() => cancel.mutate(r.id)} /> : null}
        </View>
      ))}
      <Button title="Done" variant="ghost" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
      {consentModal}
    </Page>
  );
}

/** A join error. Parent/coach-only accounts get the server's "use the Athlete view" message and a way there. */
function JoinError({ err, onSwitch, switching }: { err: unknown; onSwitch: () => void; switching: boolean }) {
  if (needsAthleteView(err)) {
    return (
      <View style={st.notice} testID="athlete-view-required">
        <Text style={st.meta}>{err instanceof Error && err.message ? err.message : "Gym codes join your own training profile. Switch to the Athlete view first, then enter the code."}</Text>
        <Button title="Switch to Athlete view" variant="secondary" loading={switching} onPress={onSwitch} />
      </View>
    );
  }
  return <Text style={st.error}>{gymErrorMessage(err)}</Text>;
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[st.chip, on && st.chipOn]} accessibilityRole="button" accessibilityState={{ selected: on }}>
      <Text style={[st.chipText, on && { color: palette.onGold }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  inCard: { backgroundColor: palette.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: palette.goldHair, padding: 16, gap: 14 },
  row: { backgroundColor: palette.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: palette.border, padding: 16, gap: 12 },
  disclosure: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 16, borderRadius: radius.lg, borderWidth: 1, borderColor: palette.border },
  discTitle: { fontFamily: fonts.semi, fontSize: 16, lineHeight: 22, color: palette.textHi },
  eyebrow: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16, color: palette.textLow },
  name: { fontFamily: fonts.semi, fontSize: 17, lineHeight: 22, letterSpacing: -0.2, color: palette.textHi },
  meta: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: palette.textMid },
  hint: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: palette.textLow },
  error: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: palette.redText },
  notice: { backgroundColor: palette.goldWash, borderColor: palette.goldHair, borderWidth: 1, borderRadius: radius.sm, padding: 12, gap: 10 },
  codeInput: {
    backgroundColor: palette.bg,
    borderColor: palette.borderStrong,
    borderWidth: 1,
    borderRadius: radius.md,
    minHeight: 64,
    paddingVertical: 12,
    paddingHorizontal: 12,
    fontFamily: fonts.semi,
    fontSize: 26,
    color: palette.textHi,
    textAlign: "center",
    letterSpacing: 6,
    fontVariant: ["tabular-nums"],
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderRadius: radius.pill, borderWidth: 1, borderColor: palette.borderStrong, paddingHorizontal: 14, paddingVertical: 8, maxWidth: 200 },
  chipOn: { backgroundColor: palette.gold, borderColor: palette.gold },
  chipText: { fontFamily: fonts.semi, color: palette.textHi, fontSize: 13 },
});
