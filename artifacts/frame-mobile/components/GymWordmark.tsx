import React, { useEffect, useState } from "react";
import { Image, Text, View } from "react-native";
import { apiUrl, getAuthToken } from "@/lib/api";
import { gymLogoSource, safeColor, wordmarkLines, type GymBrand } from "@/lib/gym";

/** The gym's logo if uploaded, else a text wordmark in the gym's colours (placeholder: no official crest is bundled). */
export function GymWordmark({ gym, height = 36 }: { gym: GymBrand; height?: number }) {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    if (!gym.hasLogo) return;
    let live = true;
    void getAuthToken().then((t) => live && setToken(t));
    return () => {
      live = false;
    };
  }, [gym.hasLogo]);

  if (gym.hasLogo) {
    const source = gymLogoSource(apiUrl("").replace(/\/$/, ""), gym, token);
    return source ? (
      <Image source={source} style={{ height, width: height * 3.5 }} resizeMode="contain" accessibilityLabel={`${gym.name} logo`} />
    ) : (
      <View style={{ height, width: height * 3.5 }} />
    );
  }
  const [l1, l2] = wordmarkLines(gym.name);
  const color = safeColor(gym.accentColor, "#FFFFFF");
  const size = Math.max(10, Math.round(height * 0.32));
  return (
    <View style={{ height, justifyContent: "center" }} accessibilityLabel={gym.name}>
      <Text style={{ color, fontFamily: "Outfit_600SemiBold", fontSize: size, letterSpacing: 2 }}>{l1}</Text>
      {l2 ? <Text style={{ color, opacity: 0.8, fontFamily: "Outfit_600SemiBold", fontSize: size, letterSpacing: 2 }}>{l2}</Text> : null}
    </View>
  );
}
