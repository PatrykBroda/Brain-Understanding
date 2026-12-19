import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Button } from "@/components/entry";
import { fonts, palette, radius } from "@/constants/entryTheme";
import { gymErrorMessage, useGymManage, useGymMembers } from "@/hooks/useGym";
import { formatCode, joinedLabel, plural, type Gym } from "@/lib/gym";
import { GCard, GText, RolePill, confirmAction, g } from "./parts";

/** Managers only (gym.canManage): the join code, rotating it, and the member list with remove. */
export function GymMembers({ gym }: { gym: Gym }) {
  const members = useGymMembers(gym.id, gym.canManage);
  const { removeMember, rotateCode } = useGymManage(gym.id);
  const list = members.data?.members ?? [];

  const rotate = () =>
    confirmAction(
      "Get a new code?",
      "The current code stops working straight away. Everyone already in the gym stays in.",
      "New code",
      () => rotateCode.mutate(),
    );
  const remove = (fighterId: number, name: string) =>
    confirmAction(`Remove ${name}?`, "They leave the gym and its chat. They can rejoin with the code unless you get a new one.", "Remove", () =>
      removeMember.mutate(fighterId),
    );

  return (
    <View style={{ gap: 14 }}>
      <GCard>
        <GText style={g.h}>Join code</GText>
        <Text selectable style={s.code}>
          {gym.code ? formatCode(gym.code) : "------"}
        </Text>
        <GText style={g.dim}>Anyone with this code can join. If it gets shared too widely, get a new one.</GText>
        {rotateCode.isError ? <GText style={g.err}>{gymErrorMessage(rotateCode.error)}</GText> : null}
        <Button title="Get a new code" variant="secondary" loading={rotateCode.isPending} onPress={rotate} />
      </GCard>

      <GCard style={{ paddingHorizontal: 0, paddingBottom: 4, gap: 0 }}>
        <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
          <GText style={g.h}>{plural(list.length || gym.memberCount, "member")}</GText>
        </View>
        {members.isPending ? (
          <ActivityIndicator color={palette.gold} style={{ marginVertical: 20 }} />
        ) : members.isError ? (
          <View style={{ padding: 16, gap: 10 }}>
            <GText style={g.err}>{gymErrorMessage(members.error)}</GText>
            <Button title="Try again" variant="secondary" onPress={() => void members.refetch()} />
          </View>
        ) : (
          list.map((m) => (
            <View key={m.fighterId} style={s.row}>
              <View style={s.avatar}>
                <Text style={s.avatarText}>{(m.name.trim()[0] ?? "?").toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <GText numberOfLines={1}>{m.name}</GText>
                <GText style={g.meta}>{joinedLabel(m.joinedAt) || (m.isOwner ? "Started the gym" : "Member")}</GText>
              </View>
              {m.isOwner ? (
                <RolePill label="Owner" a11yLabel="Gym owner" style={{ alignSelf: "center" }} />
              ) : (
                <Pressable
                  onPress={() => remove(m.fighterId, m.name)}
                  disabled={removeMember.isPending}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${m.name}`}
                  hitSlop={8}
                  style={s.remove}
                >
                  <Feather name="user-x" size={16} color={palette.textMid} />
                </Pressable>
              )}
            </View>
          ))
        )}
        {removeMember.isError ? <GText style={[g.err, { padding: 16 }]}>{gymErrorMessage(removeMember.error)}</GText> : null}
      </GCard>

      <GText style={g.meta}>
        Owners stay the owner even if they leave. Only FRAME support can delete a gym or hand it to a new owner.
      </GText>
    </View>
  );
}

const s = StyleSheet.create({
  code: { fontFamily: fonts.semi, fontSize: 32, letterSpacing: 4, color: palette.textHi, fontVariant: ["tabular-nums"] },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderTopColor: palette.hairline },
  avatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: palette.raised, alignItems: "center", justifyContent: "center" },
  avatarText: { fontFamily: fonts.semi, fontSize: 14, color: palette.textMid },
  remove: { width: 40, height: 40, borderRadius: radius.sm, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: palette.border },
});
