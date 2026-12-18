import React, { useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiPost } from "@/lib/api";
import { Button, Field } from "@/components/entry";
import { Card, ErrorBox, H, Notice, Page, Section, StatusPill, T, errMsg } from "@/components/junior/ui";
import { FirstSteps, joinGymHref } from "@/components/junior/FirstSteps";
import { GymSummaryCard, GymTile } from "@/components/gym/GymSummaryCard";
import { useGymEntry } from "@/hooks/useGymEntry";
import { fonts, palette } from "@/constants/entryTheme";
import { childGymLines, formatClassWhen, newClientLogId, sessionsLabel, type ChildGymLine, type JuniorMe } from "@/lib/junior";

interface HomeChild {
  id: string;
  displayName: string;
  membershipStatus: "pending" | "approved" | null;
  sessionCount: number;
  nextClass: { id: string; title: string; startsAt: string } | null;
  needsLog: { id: string; title: string; startsAt: string } | null;
}
interface Home { children: HomeChild[]; canAddRecords: boolean }

export default function ParentHome() {
  const qc = useQueryClient();
  const home = useQuery({ queryKey: ["junior", "parent-home"], queryFn: () => apiGet<Home>("/junior/parent/home") });
  const me = useQuery({ queryKey: ["junior", "me"], queryFn: () => apiGet<JuniorMe>("/junior/me") });
  const myGym = useGymEntry(me.data?.club ?? null);
  const [pendingLogIds] = useState(() => new Map<string, string>());

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["junior"] });
  };

  const logIt = useMutation({
    mutationFn: ({ childId, occurrenceId }: { childId: string; occurrenceId: string }) => {
      // The same id is re-sent if the request is retried, so a double tap or flaky network never double counts.
      const key = `${childId}:${occurrenceId}`;
      const clientLogId = pendingLogIds.get(key) ?? newClientLogId();
      pendingLogIds.set(key, clientLogId);
      return apiPost(`/junior/children/${childId}/logs`, { occurrenceId, clientLogId });
    },
    onSuccess: refresh,
    onError: (e) => Alert.alert("Could not add this session", errMsg(e)),
  });

  if (home.isError) return <Page title="Home"><ErrorBox error={home.error} retry={() => void home.refetch()} /></Page>;
  const data = home.data;
  return (
    <Page title="Home" onRefresh={() => void home.refetch()} refreshing={home.isRefetching}>
      {data ? (
        <FirstSteps
          role="parent"
          state={{ children: data.children.length, anyGym: data.children.some((c) => c.membershipStatus === "approved"), me: me.data, myGym: myGym.status }}
        />
      ) : null}
      {data && !data.canAddRecords && data.children.length > 0 ? (
        <Notice>You are in view-only mode: adding new records needs a FRAME Family plan. Everything already saved stays available.</Notice>
      ) : null}
      {data ? <ParentGyms me={me.data} ownClubName={myGym.status === "member" ? myGym.name : null} hasChildren={data.children.length > 0} /> : null}
      {data && data.children.length > 0 ? <Section>Children</Section> : null}
      {data?.children.map((c) => (
        <Card key={c.id}>
          <H>{c.displayName}</H>
          <T dim>{sessionsLabel(c.sessionCount)}</T>
          {c.membershipStatus === null ? <T dim>Not linked to a gym yet. Find their gym under Gyms above.</T> : null}
          {c.membershipStatus === "pending" ? <T>Waiting for the gym to approve.</T> : null}
          {c.nextClass ? <T dim>Next class: {c.nextClass.title}, {formatClassWhen(c.nextClass.startsAt)}</T> : null}
          {c.needsLog ? (
            <View style={{ gap: 8 }}>
              <T>Did {c.displayName} attend {c.needsLog.title} ({formatClassWhen(c.needsLog.startsAt)})?</T>
              <Button
                title="Yes, add this session"
                loading={logIt.isPending}
                onPress={() => logIt.mutate({ childId: c.id, occurrenceId: c.needsLog!.id })}
              />
            </View>
          ) : null}
        </Card>
      ))}
      <AddChild onDone={refresh} />
    </Page>
  );
}

/**
 * "Gyms": the parent's own code gym (chat, leaderboard) and, per child, the junior gym they train at. A parent
 * whose child already has a gym is never pointed at a code entry; a child without one gets "Find a gym for X".
 */
function ParentGyms({ me, ownClubName, hasChildren }: { me: JuniorMe | undefined; ownClubName: string | null; hasChildren: boolean }) {
  const router = useRouter();
  const lines = childGymLines(me);
  return (
    <>
      <Section>Gyms</Section>
      <GymSummaryCard
        eyebrow="Your own gym"
        subtitle="Chat and leaderboard for your own training."
        club={me?.club ?? null}
        // With children listed below, their rows carry the "find a gym" action: no second, competing join card.
        hideWhenNone={hasChildren}
        noneTitle="Find your child's gym"
        noneBody="Search by name, or join your own gym with its code."
      />
      {lines.length > 0 ? (
        <Card>
          <H>Where your children train</H>
          {lines.map((l) => (
            <ChildGymRow key={l.childId} line={l} onFind={() => router.push(joinGymHref(l.childId, ownClubName) as never)} />
          ))}
          {lines.some((l) => l.kind === "approved") ? (
            <T dim>You see their sessions and the coach's shared notes here on Home and in Timeline.</T>
          ) : null}
        </Card>
      ) : null}
    </>
  );
}

function ChildGymRow({ line, onFind }: { line: ChildGymLine; onFind: () => void }) {
  if (line.kind === "none") {
    return (
      <View style={g.row} testID={`child-gym-${line.childId}`}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={g.name}>{line.name}</Text>
          <Text style={g.meta}>Not linked to a gym yet</Text>
        </View>
        <Button title="Find a gym" variant="secondary" style={{ minHeight: 40, paddingHorizontal: 14 }} onPress={onFind} accessibilityLabel={`Find a gym for ${line.name}`} />
      </View>
    );
  }
  return (
    <View style={g.row} testID={`child-gym-${line.childId}`}>
      <GymTile name={line.gymName} size={40} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={g.name}>{line.name}</Text>
        <Text style={g.meta}>{line.kind === "approved" ? `Trains at ${line.gymName}` : `Waiting for ${line.gymName} to approve`}</Text>
      </View>
      {line.kind === "pending" ? <StatusPill label="Waiting" tone="wait" /> : null}
    </View>
  );
}

const g = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 4 },
  name: { fontFamily: fonts.semi, fontSize: 15, lineHeight: 20, color: palette.textHi },
  meta: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: palette.textMid },
});

function AddChild({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState("");
  const [ym, setYm] = useState("");
  const add = useMutation({
    mutationFn: () => apiPost("/junior/children", { displayName: name.trim(), birthYearMonth: ym.trim() }),
    onSuccess: () => { setName(""); setYm(""); onDone(); },
    onError: (e) => Alert.alert("Could not add child", errMsg(e)),
  });
  return (
    <Card>
      <H>Add a child without a login</H>
      <Field label="First name or nickname" value={name} onChangeText={setName} />
      <Field label="Birth month (YYYY-MM)" value={ym} onChangeText={setYm} autoCapitalize="none" />
      <Button title="Add child" variant="secondary" loading={add.isPending} disabled={!name.trim() || !/^\d{4}-\d{2}$/.test(ym.trim())} onPress={() => add.mutate()} />
    </Card>
  );
}
