import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { Button, Field } from "@/components/entry";
import { palette } from "@/constants/entryTheme";
import { gymErrorMessage, useGymActions, usePrimeMyGym } from "@/hooks/useGym";
import { GYM_COLOR_PRESETS, needsAthleteView } from "@/lib/gym";
import { LABEL_TEXT, FREE_TEXT } from "@/lib/textInputProps";
import { GCard, GText, g } from "./parts";
import { AthleteViewNotice } from "./AthleteViewNotice";

/** "Start a gym": the creator becomes owner and is joined straight in (the screen then shows the hub). */
export function CreateGymCard({ onCancel }: { onCancel: () => void }) {
  const { create } = useGymActions();
  const prime = usePrimeMyGym();
  const [name, setName] = useState("");
  const [tagline, setTagline] = useState("");
  const [color, setColor] = useState(0);
  const preset = GYM_COLOR_PRESETS[color]!;
  const ready = name.trim().length >= 3;
  const submit = () => {
    if (!ready || create.isPending) return;
    create.mutate(
      { name: name.trim(), tagline: tagline.trim() || undefined, primaryColor: preset.primary, accentColor: preset.accent },
      { onSuccess: (r) => prime(r.gym, "owner") },
    );
  };
  return (
    <GCard>
      <GText style={g.h}>Start a gym</GText>
      <GText style={g.dim}>You'll be the owner. Share the code it gives you with your students.</GText>
      <Field label="Gym name" value={name} onChangeText={setName} maxLength={50} placeholder="e.g. Tiger Muay Thai" {...LABEL_TEXT} />
      <Field label="Tagline (optional)" value={tagline} onChangeText={setTagline} maxLength={120} {...FREE_TEXT} />
      <View style={{ gap: 8 }}>
        <GText style={g.label}>{`Colour: ${preset.label}`}</GText>
        <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
          {GYM_COLOR_PRESETS.map((p, i) => (
            <Pressable
              key={p.label}
              onPress={() => setColor(i)}
              accessibilityRole="radio"
              accessibilityLabel={p.label}
              accessibilityState={{ selected: color === i }}
              hitSlop={4}
              // A white ring with a gap marks the pick; a gold border vanished against the gold swatch.
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                borderWidth: 2,
                borderColor: color === i ? palette.textHi : "transparent",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: p.primary, borderWidth: 1, borderColor: palette.borderStrong }} />
            </Pressable>
          ))}
        </View>
      </View>
      {create.isError ? (
        needsAthleteView(create.error) ? <AthleteViewNotice message={gymErrorMessage(create.error)} /> : <GText style={g.err}>{gymErrorMessage(create.error)}</GText>
      ) : null}
      <Button title="Create gym" onPress={submit} loading={create.isPending} disabled={!ready} />
      <Button title="Cancel" variant="ghost" onPress={onCancel} />
    </GCard>
  );
}
