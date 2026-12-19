import React, { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Button } from "@/components/entry";
import { Segmented } from "@/components/junior/ui";
import { fonts, palette } from "@/constants/entryTheme";
import { gymErrorMessage } from "@/hooks/useGym";
import { useGymMissionManage, useGymMissionProgress, useOwnerGymMissions } from "@/hooks/useGymMissions";
import {
  DEFAULT_MISSION_SETTINGS,
  addDays,
  audienceLabel,
  categoryLabel,
  completionLabel,
  emptyMissionForm,
  formFromMission,
  progressLabel,
  progressRatio,
  scheduleLabel,
  sortProgress,
  splitMissions,
  weekStartOf,
  type GymMission,
  type MissionForm,
} from "@/lib/gymMissions";
import type { Gym } from "@/lib/gym";
import { Chip, GCard, GText, GoldSwitch, ProgressBar, g } from "./parts";
import { MissionFormSheet, TemplateRow } from "./MissionForm";

type Editing = { mission: GymMission | null; initial: MissionForm; n: number } | null;

function MissionCard({ m, onPress }: { m: GymMission; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Edit ${m.title}`}
      style={({ pressed }) => [g.card, { gap: 8 }, pressed && { backgroundColor: palette.raised }]}
    >
      <View style={g.row}>
        <GText style={[g.h, { flex: 1 }, m.archived ? { color: palette.textMid } : {}]} numberOfLines={2}>
          {m.title}
        </GText>
        <Feather name="edit-2" size={15} color={palette.textLow} />
      </View>
      <View style={s.chips}>
        <Chip small label={categoryLabel(m.category)} />
        <Chip small label={scheduleLabel(m)} />
        <Chip small label={audienceLabel(m)} />
      </View>
      {m.suggestedDays ? <GText style={g.meta}>{m.suggestedDays}</GText> : null}
      {!m.archived ? (
        <View style={{ gap: 6 }}>
          <View style={g.row}>
            <GText style={[g.label, { flex: 1 }]}>This week</GText>
            <GText style={[g.label, { color: palette.textHi }]}>{completionLabel(m.thisWeek)}</GText>
          </View>
          <ProgressBar ratio={progressRatio(m.thisWeek?.done ?? 0, m.thisWeek?.eligible ?? 0)} />
        </View>
      ) : (
        <GText style={g.meta}>Archived. Tap to restore.</GText>
      )}
    </Pressable>
  );
}

function SettingRow({ title, body, value, onChange, disabled }: { title: string; body: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <GText style={g.body}>{title}</GText>
        <GText style={g.meta}>{body}</GText>
      </View>
      <GoldSwitch value={value} onValueChange={onChange} disabled={disabled} accessibilityLabel={title} />
    </View>
  );
}

function ProgressCard({ gymId }: { gymId: number }) {
  const [which, setWhich] = useState<"this" | "last">("this");
  const cur = weekStartOf();
  const week = which === "this" ? cur : addDays(cur, -7);
  const q = useGymMissionProgress(gymId, week, true);
  if (q.data === null) return null; // older server: no progress view
  const rows = sortProgress(q.data?.members ?? []);
  return (
    <GCard style={{ paddingHorizontal: 0, paddingBottom: 4, gap: 0 }}>
      <View style={{ paddingHorizontal: 16, paddingBottom: 12, gap: 10 }}>
        <GText style={g.h}>Member progress</GText>
        <Segmented
          value={which}
          onChange={setWhich}
          options={[
            { key: "this", label: "This week" },
            { key: "last", label: "Last week" },
          ]}
        />
      </View>
      {q.isPending ? (
        <ActivityIndicator color={palette.gold} style={{ marginVertical: 16 }} />
      ) : q.isError ? (
        <View style={{ padding: 16, gap: 8 }}>
          <GText style={g.err}>{gymErrorMessage(q.error)}</GText>
          <Button title="Try again" variant="secondary" onPress={() => void q.refetch()} />
        </View>
      ) : rows.length === 0 ? (
        <GText style={[g.dim, { paddingHorizontal: 16, paddingBottom: 12 }]}>No members have gym missions this week.</GText>
      ) : (
        rows.map((r) => (
          <View key={r.fighterId} style={s.progRow}>
            <GText style={[g.body, { flex: 1 }]} numberOfLines={1}>
              {r.name}
            </GText>
            <GText style={[g.body, { fontFamily: fonts.semi, fontVariant: ["tabular-nums"] }, r.eligible > 0 && r.done >= r.eligible ? { color: palette.gold } : {}]}>
              {progressLabel(r)}
            </GText>
          </View>
        ))
      )}
    </GCard>
  );
}

/** Owner "Missions" tab: settings, the gym's missions (active / archived), templates, member progress. */
export function GymMissionsOwner({ gym }: { gym: Gym }) {
  const q = useOwnerGymMissions(gym.id, gym.canManage);
  const { saveSettings } = useGymMissionManage(gym.id);
  const [show, setShow] = useState<"active" | "archived">("active");
  const [editing, setEditing] = useState<Editing>(null);
  const open = (mission: GymMission | null, initial: MissionForm) => setEditing((p) => ({ mission, initial, n: (p?.n ?? 0) + 1 }));

  if (q.isPending) return <ActivityIndicator color={palette.gold} style={{ marginVertical: 24 }} />;
  if (q.isError) {
    return (
      <GCard>
        <GText style={g.err}>{gymErrorMessage(q.error)}</GText>
        <Button title="Try again" variant="secondary" onPress={() => void q.refetch()} />
      </GCard>
    );
  }
  if (q.data === null) {
    return (
      <GCard>
        <GText style={g.h}>Gym missions aren't available yet</GText>
        <GText style={g.dim}>Update FRAME to set missions for your gym.</GText>
      </GCard>
    );
  }
  const settings = q.data?.settings ?? DEFAULT_MISSION_SETTINGS;
  const { active, archived } = splitMissions(q.data?.missions ?? []);
  const list = show === "active" ? active : archived;

  return (
    <View style={{ gap: 14 }}>
      {active.length === 0 && show === "active" ? (
        <GCard>
          <GText style={g.h}>Set missions for your gym</GText>
          <GText style={g.dim}>
            Give the whole gym, or a few members, something to do this week. They tick it off in FRAME and you see who did it.
          </GText>
          <Button title="Create a mission" onPress={() => open(null, emptyMissionForm())} />
          <TemplateRow onPick={(f) => open(null, f)} />
        </GCard>
      ) : (
        <>
          <Button title="Create a mission" onPress={() => open(null, emptyMissionForm())} />
          <TemplateRow onPick={(f) => open(null, f)} />
        </>
      )}

      {active.length > 0 || archived.length > 0 ? (
        <Segmented
          value={show}
          onChange={setShow}
          options={[
            { key: "active", label: `Active (${active.length})` },
            { key: "archived", label: `Archived (${archived.length})` },
          ]}
        />
      ) : null}
      {list.map((m) => (
        <MissionCard key={m.id} m={m} onPress={() => open(m, formFromMission(m))} />
      ))}
      {show === "archived" && archived.length === 0 ? <GText style={g.dim}>No archived missions.</GText> : null}

      {active.length > 0 ? <ProgressCard gymId={gym.id} /> : null}

      <GCard>
        <GText style={g.h}>Settings</GText>
        <SettingRow
          title="Members also get their AI plan"
          body="Off: members see only your gym missions in their weekly plan, not their own AI plan."
          value={settings.includeAiPlan}
          disabled={saveSettings.isPending}
          onChange={(v) => saveSettings.mutate({ includeAiPlan: v })}
        />
        <View style={{ height: 1, backgroundColor: palette.hairline }} />
        <SettingRow
          title="Count gym missions on the leaderboard"
          body="Each gym mission ticked off is worth 1 point."
          value={settings.countInLeaderboard}
          disabled={saveSettings.isPending}
          onChange={(v) => saveSettings.mutate({ countInLeaderboard: v })}
        />
        {saveSettings.isError ? <GText style={g.err}>{gymErrorMessage(saveSettings.error)}</GText> : null}
      </GCard>

      {editing ? (
        <MissionFormSheet
          key={editing.n}
          visible
          gymId={gym.id}
          mission={editing.mission}
          initial={editing.initial}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  progRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 11, borderTopWidth: 1, borderTopColor: palette.hairline },
});
