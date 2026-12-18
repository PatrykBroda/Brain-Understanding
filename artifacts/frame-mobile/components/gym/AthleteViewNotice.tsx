import React from "react";
import { View } from "react-native";
import { Button } from "@/components/entry";
import { palette, radius } from "@/constants/entryTheme";
import { useRoleSwitch } from "@/components/junior/useRoleSwitch";
import { GText, g } from "./parts";

/**
 * Parent/coach-only accounts can't join or create a code gym (it attaches to your own training profile). Show the
 * server's message plus the one fix: switch to the Athlete view (useRoleSwitch handles the AI-consent step).
 */
export function AthleteViewNotice({ message }: { message: string }) {
  const { switchTo, busy, consentModal } = useRoleSwitch();
  return (
    <View style={{ gap: 10, padding: 12, borderRadius: radius.sm, backgroundColor: palette.goldWash, borderWidth: 1, borderColor: palette.goldHair }}>
      <GText style={g.dim}>{message}</GText>
      <Button title="Switch to Athlete view" variant="secondary" loading={busy} onPress={() => void switchTo("athlete")} />
      {consentModal}
    </View>
  );
}
