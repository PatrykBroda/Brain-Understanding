import React, { useMemo, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { Button, Field } from "@/components/entry";
import { palette, SCREEN_PAD } from "@/constants/entryTheme";
import { gymErrorMessage, useGymMembers } from "@/hooks/useGym";
import { useGymMissionManage } from "@/hooks/useGymMissions";
import {
  LIMITS,
  MISSION_CATEGORIES,
  MISSION_TEMPLATES,
  SCHEDULE_OPTIONS,
  formFromTemplate,
  toggleTarget,
  validateMissionForm,
  weekChipLabel,
  weekChoices,
  type GymMission,
  type MissionForm as Form,
  type MissionFormErrors,
} from "@/lib/gymMissions";
import { Chip, GCard, GText, confirmAction, g } from "./parts";

/** Preset missions that prefill the form. */
export function TemplateRow({ onPick }: { onPick: (f: Form) => void }) {
  return (
    <View style={{ gap: 8 }}>
      <GText style={g.label}>Start from a template</GText>
      <View style={s.wrap}>
        {MISSION_TEMPLATES.map((t) => (
          <Chip key={t.key} label={t.title} accessibilityLabel={`Template: ${t.title}`} onPress={() => onPick(formFromTemplate(t))} />
        ))}
      </View>
    </View>
  );
}

function Group({ label, children, error }: { label: string; children: React.ReactNode; error?: string }) {
  return (
    <View style={{ gap: 8 }}>
      <GText style={g.label}>{label}</GText>
      <View style={s.wrap}>{children}</View>
      {error ? <GText style={g.err}>{error}</GText> : null}
    </View>
  );
}

/**
 * Create / edit a gym mission. Full-screen sheet in the gym hub's style. `mission` = editing (shows Archive or
 * Restore); `initial` = the starting values (empty, a template, or the mission's own).
 */
export function MissionFormSheet({
  visible,
  gymId,
  mission,
  initial,
  onClose,
}: {
  visible: boolean;
  gymId: number;
  mission: GymMission | null;
  initial: Form;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [f, setF] = useState<Form>(initial);
  const [errors, setErrors] = useState<MissionFormErrors>({});
  const members = useGymMembers(gymId, visible && f.audience === "selected");
  const { create, update, archive, restore } = useGymMissionManage(gymId);
  const weeks = useMemo(() => weekChoices(new Date(), 8, [f.fromWeek, f.untilWeek]), [f.fromWeek, f.untilWeek]);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));
  const saving = create.isPending || update.isPending;
  const failed = create.error ?? update.error ?? archive.error ?? restore.error;

  const save = () => {
    const r = validateMissionForm(f);
    if (!r.ok) {
      setErrors(r.errors);
      return;
    }
    setErrors({});
    if (mission) update.mutate({ id: mission.id, body: r.body }, { onSuccess: onClose });
    else create.mutate(r.body, { onSuccess: onClose });
  };
  const doArchive = () =>
    mission &&
    confirmAction("Archive this mission?", "Members stop seeing it. Ticks already made still count on the leaderboard.", "Archive", () =>
      archive.mutate(mission.id, { onSuccess: onClose }),
    );

  const top = Platform.OS === "web" ? 12 : insets.top;
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} presentationStyle={Platform.OS === "ios" ? "fullScreen" : undefined}>
      <View style={{ flex: 1, backgroundColor: palette.bg }}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View style={[s.top, { paddingTop: top + 4 }]}>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close" style={s.close}>
              <Feather name="x" size={22} color={palette.textHi} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.page, { paddingBottom: insets.bottom + 48 }]}>
            <Text style={g.title} accessibilityRole="header">
              {mission ? "Edit mission" : "New mission"}
            </Text>
            {!mission ? <TemplateRow onPick={(t) => setF((p) => ({ ...t, audience: p.audience, targetFighterIds: p.targetFighterIds }))} /> : null}

            <GCard>
              <Field
                label="Title"
                value={f.title}
                onChangeText={(v) => set("title", v)}
                placeholder="e.g. 3 sparring rounds"
                maxLength={LIMITS.title + 20}
                error={errors.title}
              />
              <Field
                label="Details (optional)"
                value={f.detail}
                onChangeText={(v) => set("detail", v)}
                placeholder="What to do and why"
                multiline
                style={{ minHeight: 96, paddingTop: 14, textAlignVertical: "top" }}
                maxLength={LIMITS.detail + 50}
                error={errors.detail}
              />
              <Field
                label="Suggested days (optional)"
                value={f.suggestedDays}
                onChangeText={(v) => set("suggestedDays", v)}
                placeholder="e.g. Mon, Wed, Fri"
                maxLength={LIMITS.suggestedDays + 10}
                error={errors.suggestedDays}
              />
            </GCard>

            <GCard>
              <Group label="Type">
                {MISSION_CATEGORIES.map((c) => (
                  <Chip key={c.key} label={c.label} on={f.category === c.key} onPress={() => set("category", c.key)} />
                ))}
              </Group>
            </GCard>

            <GCard>
              <Group label="When" error={errors.dates}>
                {SCHEDULE_OPTIONS.map((o) => (
                  <Chip key={o.key} label={o.label} on={f.schedule === o.key} onPress={() => set("schedule", o.key)} />
                ))}
              </Group>
              {f.schedule === "weekly" ? (
                <Group label="Starting">
                  {weeks.map((w) => (
                    <Chip key={w} label={weekChipLabel(w)} on={f.fromWeek === w} onPress={() => set("fromWeek", w)} />
                  ))}
                </Group>
              ) : null}
              {f.schedule === "dates" ? (
                <>
                  <Group label="First week">
                    {weeks.map((w) => (
                      <Chip
                        key={w}
                        label={weekChipLabel(w)}
                        on={f.fromWeek === w}
                        onPress={() => setF((p) => ({ ...p, fromWeek: w, untilWeek: p.untilWeek < w ? w : p.untilWeek }))}
                      />
                    ))}
                  </Group>
                  <Group label="Last week">
                    {weeks
                      .filter((w) => w >= f.fromWeek)
                      .map((w) => (
                        <Chip key={w} label={weekChipLabel(w)} on={f.untilWeek === w} onPress={() => set("untilWeek", w)} />
                      ))}
                  </Group>
                </>
              ) : null}
              <GText style={g.meta}>
                {f.schedule === "weekly"
                  ? "Members tick it off once each week."
                  : f.schedule === "dates"
                    ? "Members tick it off once, any time in these weeks."
                    : "Members tick it off once this week."}
              </GText>
            </GCard>

            <GCard>
              <Group label="Who" error={errors.audience}>
                <Chip label="Whole gym" on={f.audience === "all"} onPress={() => set("audience", "all")} />
                <Chip label="Choose members" on={f.audience === "selected"} onPress={() => set("audience", "selected")} />
              </Group>
              {f.audience === "selected" ? (
                members.isPending ? (
                  <ActivityIndicator color={palette.gold} />
                ) : members.isError ? (
                  <GText style={g.err}>{gymErrorMessage(members.error)}</GText>
                ) : (
                  <View style={{ gap: 8 }}>
                    <GText style={g.meta}>
                      {f.targetFighterIds.length === 0 ? "Tap names to pick them." : `${f.targetFighterIds.length} picked`}
                    </GText>
                    <View style={s.wrap}>
                      {(members.data?.members ?? []).map((m) => (
                        <Chip
                          key={m.fighterId}
                          label={m.name}
                          on={f.targetFighterIds.includes(m.fighterId)}
                          onPress={() => set("targetFighterIds", toggleTarget(f.targetFighterIds, m.fighterId))}
                        />
                      ))}
                    </View>
                  </View>
                )
              ) : null}
            </GCard>

            {failed ? <GText style={g.err}>{gymErrorMessage(failed)}</GText> : null}
            <Button title={mission ? "Save changes" : "Save mission"} loading={saving} onPress={save} />
            {mission ? (
              mission.archived ? (
                <Button title="Restore mission" variant="secondary" loading={restore.isPending} onPress={() => restore.mutate(mission.id, { onSuccess: onClose })} />
              ) : (
                <Button title="Archive mission" variant="danger" loading={archive.isPending} onPress={doArchive} />
              )
            ) : (
              <Button title="Cancel" variant="ghost" onPress={onClose} />
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  top: { paddingHorizontal: SCREEN_PAD - 10, paddingBottom: 2 },
  close: { minHeight: 44, minWidth: 44, justifyContent: "center", paddingHorizontal: 6 },
  page: { paddingHorizontal: SCREEN_PAD, gap: 14 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
