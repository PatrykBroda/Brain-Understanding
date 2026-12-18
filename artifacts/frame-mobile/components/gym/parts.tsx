import React from "react";
import { Alert, Platform, Share, StyleSheet, Text, View, type TextStyle, type ViewStyle } from "react-native";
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
