import React, { useState } from "react";
import { Platform, StyleSheet, TextInput } from "react-native";
import { Button } from "@/components/entry";
import { fonts, palette, radius } from "@/constants/entryTheme";
import { gymErrorMessage, useGymActions, usePrimeMyGym } from "@/hooks/useGym";
import { cleanCodeInput, formatCodeTyping, needsAthleteView } from "@/lib/gym";
import { RAW_TEXT } from "@/lib/textInputProps";
import { GCard, GText, g } from "./parts";
import { AthleteViewNotice } from "./AthleteViewNotice";

/** The primary no-gym card: one big 6-digit field and one gold Join button. A successful join lands in the hub. */
export function JoinByCode() {
  const { join } = useGymActions();
  const prime = usePrimeMyGym();
  const [code, setCode] = useState("");
  const [focus, setFocus] = useState(false);
  const ready = code.length === 6;
  const submit = () => {
    if (!ready || join.isPending) return;
    join.mutate(code, { onSuccess: (r) => prime(r.gym, "member") });
  };
  return (
    <GCard style={{ borderColor: palette.goldHair }}>
      <GText style={g.h}>Join with a code</GText>
      <GText style={g.dim}>Your gym gives you a 6-digit code. You can be in one gym at a time.</GText>
      <TextInput
        value={formatCodeTyping(code)}
        onChangeText={(v) => setCode(cleanCodeInput(v))}
        onSubmitEditing={submit}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        placeholder="000 000"
        placeholderTextColor={palette.textLow}
        selectionColor={palette.gold}
        keyboardType="number-pad"
        inputMode="numeric"
        maxLength={7}
        {...RAW_TEXT}
        accessibilityLabel="6-digit gym code"
        style={[s.input, focus && { borderColor: palette.goldHair, backgroundColor: palette.raised }]}
      />
      {join.isError ? (
        needsAthleteView(join.error) ? <AthleteViewNotice message={gymErrorMessage(join.error)} /> : <GText style={g.err}>{gymErrorMessage(join.error)}</GText>
      ) : null}
      <Button title="Join gym" onPress={submit} loading={join.isPending} disabled={!ready} />
    </GCard>
  );
}

const s = StyleSheet.create({
  input: {
    minHeight: 64,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: palette.borderStrong,
    backgroundColor: palette.bg,
    color: palette.textHi,
    fontFamily: fonts.semi,
    fontSize: 30,
    letterSpacing: 6,
    textAlign: "center",
    fontVariant: ["tabular-nums"],
    ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null),
  },
});

