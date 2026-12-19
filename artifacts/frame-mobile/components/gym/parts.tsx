import React from "react";
import { Alert, Platform, Pressable, ScrollView, Share, StyleSheet, Switch, Text, View, type TextStyle, type ViewStyle } from "react-native";
import { fonts, palette, radius } from "@/constants/entryTheme";
import type { GymRoleLabel } from "@/lib/gym";

/** Shared look for the gym hub: entryTheme tokens, Inter Tight set explicitly on every text style. */
export const g = StyleSheet.create({
  card: {
    backgroundColor: palette.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: palette.border,
    padding: 16,
    gap: 12,
  },
  title: { fontFamily: fonts.semi, fontSize: 28, lineHeight: 34, letterSpacing: -0.8, color: palette.textHi },
  h: { fontFamily: fonts.semi, fontSize: 17, lineHeight: 22, letterSpacing: -0.2, color: palette.textHi },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: palette.textHi },
  dim: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: palette.textMid },
  meta: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 16, color: palette.textLow },
  label: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: palette.textMid },
  err: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: palette.redText },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  link: { fontFamily: fonts.medium, fontSize: 14, color: palette.gold },
});

export function GCard({ children, style }: { children: React.ReactNode; style?: ViewStyle | ViewStyle[] }) {
  return <View style={[g.card, style as ViewStyle]}>{children}</View>;
}

export function GText({ children, style, ...p }: { children: React.ReactNode; style?: TextStyle | TextStyle[]; numberOfLines?: number; selectable?: boolean }) {
  return (
    <Text style={[g.body, style as TextStyle]} {...p}>
      {children}
    </Text>
  );
}

/** "8 points · 1 gym mission · 4 check-ins" that wraps between the parts, never inside one ("check-/ins"). */
export function DotLine({ text, style }: { text: string; style?: TextStyle | TextStyle[] }) {
  const parts = text.split(" · ");
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
      {parts.map((p, i) => (
        <GText key={i} style={style}>
          {i < parts.length - 1 ? `${p} · ` : p}
        </GText>
      ))}
    </View>
  );
}

const pillTone: Record<GymRoleLabel, { fg: string; bg: string; border: string }> = {
  Owner: { fg: palette.gold, bg: palette.goldWash, border: palette.goldHair },
  Coach: { fg: palette.goldPale, bg: palette.goldWash, border: palette.goldHair },
  Member: { fg: palette.textMid, bg: palette.raised, border: palette.border },
};
export function RolePill({ label, a11yLabel, style }: { label: GymRoleLabel; a11yLabel?: string; style?: ViewStyle }) {
  const t = pillTone[label];
  return (
    <View style={[pill.base, { backgroundColor: t.bg, borderColor: t.border }, style]} accessibilityLabel={a11yLabel ?? `Your role: ${label}`}>
      <Text style={[pill.text, { color: t.fg }]}>{label}</Text>
    </View>
  );
}
const pill = StyleSheet.create({
  base: { alignSelf: "flex-start", borderRadius: radius.pill, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 3 },
  text: { fontFamily: fonts.semi, fontSize: 12, lineHeight: 16 },
});

/** Cross-platform confirm (Alert on native, window.confirm on web). */
export function confirmAction(title: string, body: string, actionLabel: string, onConfirm: () => void) {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined" && window.confirm(`${title}\n\n${body}`)) onConfirm();
    return;
  }
  Alert.alert(title, body, [
    { text: "Cancel", style: "cancel" },
    { text: actionLabel, style: "destructive", onPress: onConfirm },
  ]);
}

/** Web only: navigator.clipboard (no expo-clipboard in this app; native uses the share sheet + selectable text). */
export function canCopy(): boolean {
  return Platform.OS === "web" && typeof navigator !== "undefined" && !!navigator.clipboard?.writeText;
}
export async function copyText(text: string): Promise<boolean> {
  if (!canCopy()) return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Share sheet; on web without navigator.share, fall back to copying. Returns what happened. */
export async function shareText(message: string): Promise<"shared" | "copied" | "failed"> {
  if (Platform.OS === "web" && (typeof navigator === "undefined" || !(navigator as { share?: unknown }).share)) {
    return (await copyText(message)) ? "copied" : "failed";
  }
  try {
    await Share.share({ message });
    return "shared";
  } catch {
    return (await copyText(message)) ? "copied" : "failed";
  }
}

/** Selectable pill chip (categories, schedule, weeks, members). Pills are for chips only, per the design system. */
export function Chip({ label, on, onPress, accessibilityLabel, small }: { label: string; on?: boolean; onPress?: () => void; accessibilityLabel?: string; small?: boolean }) {
  const body = <Text style={[chip.text, small && chip.textSmall, on && { color: palette.onGold }]}>{label}</Text>;
  if (!onPress) return <View style={[chip.base, small && chip.small, on && chip.on]}>{body}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!on }}
      accessibilityLabel={accessibilityLabel ?? label}
      hitSlop={4}
      style={({ pressed }) => [chip.base, small && chip.small, on && chip.on, pressed && !on && { backgroundColor: palette.overlay }]}
    >
      {body}
    </Pressable>
  );
}
const chip = StyleSheet.create({
  base: { borderRadius: radius.pill, borderWidth: 1, borderColor: palette.borderStrong, backgroundColor: palette.raised, paddingHorizontal: 12, paddingVertical: 7 },
  small: { paddingHorizontal: 9, paddingVertical: 3, backgroundColor: "transparent", borderColor: palette.border },
  on: { backgroundColor: palette.gold, borderColor: palette.gold },
  text: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: palette.textHi },
  textSmall: { fontSize: 12, lineHeight: 16, color: palette.textMid },
});

/** Palette-styled switch (gold on, graphite off) instead of the platform default colours. */
export function GoldSwitch({ value, onValueChange, disabled, accessibilityLabel }: { value: boolean; onValueChange: (v: boolean) => void; disabled?: boolean; accessibilityLabel: string }) {
  return (
    <Switch
      value={value}
      disabled={disabled}
      onValueChange={onValueChange}
      trackColor={{ false: palette.overlay, true: palette.goldHair }}
      thumbColor={value ? palette.gold : palette.textLow}
      ios_backgroundColor={palette.overlay}
      {...({ activeThumbColor: palette.gold } as object)}
      accessibilityLabel={accessibilityLabel}
    />
  );
}

/** Thin progress bar, 0..1. `color` lets the gym's brand accent show through. */
export function ProgressBar({ ratio, color = palette.gold }: { ratio: number; color?: string }) {
  const pct = `${Math.round(Math.max(0, Math.min(1, ratio)) * 100)}%` as const;
  return (
    <View style={bar.track}>
      <View style={[bar.fill, { width: pct, backgroundColor: color }]} />
    </View>
  );
}
const bar = StyleSheet.create({
  track: { height: 4, borderRadius: 2, backgroundColor: palette.raised, overflow: "hidden" },
  fill: { height: 4, borderRadius: 2 },
});

/** Hub tab bar: same look as Segmented; scrolls sideways when there are more tabs than fit (owners get 5). */
export function HubTabs<K extends string>({ value, options, onChange }: { value: K; options: { key: K; label: string }[]; onChange: (k: K) => void }) {
  const items = options.map((o) => (
    <Pressable
      key={o.key}
      onPress={() => onChange(o.key)}
      style={[tabs.item, options.length === 5 && tabs.itemTight, options.length > 5 && tabs.itemAuto, value === o.key && tabs.on]}
      accessibilityRole="tab"
      accessibilityState={{ selected: value === o.key }}
    >
      <Text style={[tabs.text, value === o.key && { color: palette.onGold }]} numberOfLines={1}>
        {o.label}
      </Text>
    </Pressable>
  ));
  if (options.length <= 5) {
    return (
      <View style={tabs.wrap} accessibilityRole="tablist">
        {items}
      </View>
    );
  }
  return (
    <View style={[tabs.wrap, { paddingHorizontal: 0 }]} accessibilityRole="tablist">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 3, gap: 2 }}>
        {items}
      </ScrollView>
    </View>
  );
}
const tabs = StyleSheet.create({
  wrap: { flexDirection: "row", backgroundColor: palette.surface, borderRadius: radius.pill, padding: 3, borderWidth: 1, borderColor: palette.border },
  item: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: radius.pill },
  itemTight: { paddingHorizontal: 2 },
  itemAuto: { flexGrow: 0, flexShrink: 0, flexBasis: "auto", paddingHorizontal: 14 },
  on: { backgroundColor: palette.gold },
  text: { fontFamily: fonts.semi, fontSize: 13, lineHeight: 18, color: palette.textMid },
});
