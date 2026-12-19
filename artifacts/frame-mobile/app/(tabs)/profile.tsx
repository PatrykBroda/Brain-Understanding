import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import type { ImagePickerAsset } from "expo-image-picker";
import { LinearGradient } from "expo-linear-gradient";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Image,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Svg, { Circle, Line, Path, Polygon, Text as SvgText } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import { useAuth } from "@/context/AuthContext";
import { useFighter, type Fighter } from "@/context/FighterContext";
import { heroImageSource } from "@/lib/heroImage";
import { prepareImageUpload } from "@/lib/imageUpload";
import { apiDelete, apiGet, apiPatch, apiUrl, getAuthToken, heroFileUrl, uploadHero, removeHero } from "@/lib/api";
import type { AiConsentStatus } from "@/lib/aiConsent";
import { primaryFocus } from "@/lib/primaryFocus";
import { observationPrompt } from "@/lib/factHistory";
import { externalLinks } from "@/lib/links";
import { sharedOnboardingTracker } from "@/lib/onboardingTracking";
import { refreshModel } from "@/lib/modelRefresh";
import { sportLabelFor } from "@workspace/onboarding";
import { useActiveCompetition } from "@/hooks/useCompetition";
import { Belt } from "@/components/Belt";
import { VoiceSettings } from "@/components/SpeakButton";
import { DailyReminderSettings, PushSettings, WeeklyRecapSettings } from "@/components/DailyCheckIn";
import { ProfileEditModal } from "@/components/ProfileEditModal";
import { AddRoleSection } from "@/components/junior/AddRoleSection";
import { GymSummaryCard } from "@/components/gym/GymSummaryCard";
import { AnswersSection } from "@/components/AnswersSection";
import { FactConfidence } from "@/components/FactConfidence";
import { dismissProps } from "@/components/FormScroll";
import { isBjjSport } from "@/lib/fighterOptions";
import { useEntitlement, useSyncBilling } from "@/hooks/useEntitlement";
import { restorePurchases, hasFramePlus } from "@/lib/purchases";
import {
  ARCHETYPE_UNLOCK_UNDERSTANDING,
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  computeAthleteModel,
  confidenceCopy,
  deriveFrameState,
  factSeenLabel,
  formatHeartbeat,
  getArchetype,
  leadClause,
  type ModelFact,
} from "@/lib/athleteModel";
import { FONT, TEXT_PRIMARY, TEXT_SECONDARY, caption, label, meta, sectionTitle, sentence } from "@/constants/typography";
import { sentenceCase } from "@/lib/sentenceCase";
import { GLOSSARY } from "@/lib/glossary";
import { loadMetTerms, type MetTerm } from "@/lib/termsLibrary";

const ACCENT = "#8A6A2F";

// 12MB ceiling mirrors the web upload guard; base64 is ~4/3 the byte size.
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;

// ─── Segmented confidence bar (20 segments, matches web ConfidenceBar) ────────
function ConfidenceBar({ pct, segments = 20 }: { pct: number; segments?: number }) {
  const filled = Math.round((pct / 100) * segments);
  return (
    <View style={s.barRow}>
      {Array.from({ length: segments }).map((_, i) => (
        <View
          key={i}
          style={[
            s.barSeg,
            { backgroundColor: i < filled ? `hsl(32,54%,${50 - (i / segments) * 8}%)` : "rgba(255,255,255,0.08)" },
          ]}
        />
      ))}
    </View>
  );
}

// ─── Editorial section header (overline + title) ──────────────────────────────
function SectionHead({ overline, title }: { overline: string; title: string }) {
  return (
    <View style={s.headBlock}>
      <Text style={s.headOverline}>{overline}</Text>
      <Text style={s.headTitle}>{title}</Text>
    </View>
  );
}

// ─── Identity/state row (label · value · sub) ─────────────────────────────────
function DataRow({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <View style={s.dataRow}>
      <Text style={s.dataLabel}>{label}</Text>
      <View style={s.dataValueWrap}>
        <Text style={s.dataValue} numberOfLines={2}>
          {value}
        </Text>
        {sub ? (
          <Text style={s.dataSub} numberOfLines={2}>
            {sub}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

// ─── Locked FRAME+ stub (section stays visible; body is upgrade tap-row) ──────
function LockedBody({ note, onTap }: { note: string; onTap: () => void }) {
  return (
    <Pressable style={s.lockRow} onPress={onTap}>
      <Feather name="lock" size={14} color="rgba(255,255,255,0.4)" style={{ marginTop: 1 }} />
      <Text style={s.lockNote}>{note}</Text>
      <Text style={s.lockBadge}>FRAME+</Text>
    </Pressable>
  );
}

// ─── DNA radar (react-native-svg port of the web RadarChart) ──────────────────
function RadarChart({ dims }: { dims: { label: string; value: number }[] }) {
  const n = dims.length;
  const cx = 95;
  const cy = 95;
  const r = 62;
  const angles = dims.map((_, i) => (2 * Math.PI * i) / n - Math.PI / 2);
  const pt = (level: number, i: number) => ({
    x: cx + r * level * Math.cos(angles[i]),
    y: cy + r * level * Math.sin(angles[i]),
  });
  const gridLevels = [0.25, 0.5, 0.75, 1.0];
  const filledPoints = dims.map((d, i) => pt(Math.max(0.04, d.value), i));
  const filledPath =
    filledPoints
      .map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(" ") + " Z";

  return (
    <Svg viewBox="0 0 190 190" width="100%" height={200} style={{ alignSelf: "center", maxWidth: 220 }}>
      {gridLevels.map((level) => (
        <Polygon
          key={level}
          points={angles.map((_, i) => {
            const p = pt(level, i);
            return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
          }).join(" ")}
          fill="none"
          stroke="rgba(255,255,255,0.07)"
          strokeWidth={1}
        />
      ))}
      {angles.map((_, i) => {
        const end = pt(1, i);
        return (
          <Line
            key={i}
            x1={cx}
            y1={cy}
            x2={end.x.toFixed(1)}
            y2={end.y.toFixed(1)}
            stroke="rgba(255,255,255,0.07)"
            strokeWidth={1}
          />
        );
      })}
      <Path d={filledPath} fill="rgba(138,106,47,0.12)" stroke="rgba(138,106,47,0.55)" strokeWidth={1.5} strokeLinejoin="round" />
      {filledPoints.map((p, i) => (
        <Circle key={i} cx={p.x.toFixed(1)} cy={p.y.toFixed(1)} r={2.5} fill={ACCENT} />
      ))}
      {dims.map((d, i) => {
        const lp = pt(1.38, i);
        return (
          <SvgText
            key={i}
            x={lp.x.toFixed(1)}
            y={lp.y.toFixed(1)}
            textAnchor="middle"
            fontSize={7}
            fontFamily="Outfit"
            fill="#a8a8a8"
          >
            {d.label}
          </SvgText>
        );
      })}
    </Svg>
  );
}

// "BJJ · BLUE", "BJJ", "BLUE" or "—": a stub fighter (nothing answered yet) has blank sport and level.
function styleLine(f: Fighter): string {
  const raw = (f.primarySport || f.art || "").trim();
  const sport = raw ? (sportLabelFor(raw) ?? raw) : "";
  const parts = [sport, (f.level ?? "").trim()].filter(Boolean);
  return parts.length ? parts.join(" · ") : "—";
}

// ─── Hero identity band — the cover photo, changeable in place ────────────
function IdentityBand({ fighter, subtitle }: { fighter: Fighter; subtitle?: string | null }) {
  const qc = useQueryClient();
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [heroToken, setHeroToken] = useState<string | null>(null);

  // Fetch the auth token so we can pass it as a header on the hero Image request.
  // React Native's Image doesn't send auth headers automatically; without this
  // the GET /fighter/hero/file returns 401 and the photo never renders.
  useEffect(() => {
    getAuthToken().then(setHeroToken);
  }, [fighter.updatedAt]);

  const upload = useMutation({
    mutationFn: async (asset: ImagePickerAsset) => {
      const prepared = await prepareImageUpload(asset);
      if (prepared.dataBase64.length * 0.75 > MAX_IMAGE_BYTES) {
        throw new Error("Image too large (max 12MB).");
      }
      return uploadHero<{ fighter: Fighter }>(prepared);
    },
    onSuccess: () => {
      setUploadError(null);
      qc.invalidateQueries({ queryKey: ["fighter"] });
    },
    onError: (e) => setUploadError(e instanceof Error ? e.message : "Upload failed"),
  });

  const remove = useMutation({
    mutationFn: () => removeHero<{ fighter: Fighter }>(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["fighter"] }),
  });

  const busy = upload.isPending || remove.isPending;
  const hasHero = (fighter.heroImageUrl ?? "").trim() !== "";
  const heroSource = heroImageSource(hasHero ? heroFileUrl(fighter.updatedAt) : null, heroToken);
  const zoom = (fighter.heroZoom ?? 100) / 100;

  async function pickHero() {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (Platform.OS !== "web") {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== "granted") {
        setUploadError("Photo library access is required to set a cover photo.");
        return;
      }
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: "images",
      quality: 0.7,
      allowsEditing: true,
      aspect: [4, 3],
      base64: true,
      preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    });
    if (result.canceled || result.assets.length === 0) return;
    const asset = result.assets[0];
    if (asset) upload.mutate(asset);
  }

  return (
    <View>
      <View style={s.band}>
        {heroSource ? (
          <Image
            source={heroSource}
            style={[StyleSheet.absoluteFill, { opacity: 0.42, transform: [{ scale: zoom }] }]}
            resizeMode="cover"
          />
        ) : (
          <LinearGradient
            colors={["rgba(138,106,47,0.14)", "rgba(0,0,0,0.4)"]}
            style={StyleSheet.absoluteFill}
          />
        )}
        <LinearGradient
          colors={["rgba(10,10,10,0.35)", "rgba(10,10,10,0.55)", "#0a0a0a"]}
          locations={[0, 0.55, 1]}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        <View style={s.bandControls}>
          {hasHero && (
            <Pressable
              onPress={() => remove.mutate()}
              disabled={busy}
              style={[s.bandBtn, busy && { opacity: 0.4 }]}
              hitSlop={8}
              accessibilityLabel="Remove cover photo"
            >
              <Feather name="trash-2" size={14} color="#bbb" />
            </Pressable>
          )}
          <Pressable
            onPress={pickHero}
            disabled={busy}
            style={[s.bandBtn, busy && { opacity: 0.4 }]}
            hitSlop={8}
            accessibilityLabel={hasHero ? "Change cover photo" : "Add cover photo"}
          >
            {busy ? (
              <ActivityIndicator size="small" color={ACCENT} />
            ) : (
              <Feather name="camera" size={14} color={ACCENT} />
            )}
          </Pressable>
        </View>

        <View style={s.bandBody}>
          <Text style={s.bandKicker}>Identity</Text>
          <Text style={s.bandName} numberOfLines={1}>
            {fighter.name.toUpperCase()}
          </Text>
          {subtitle ? <Text style={s.bandArchetype}>{subtitle}</Text> : null}
        </View>
      </View>
      {uploadError && <Text style={s.bandError}>{uploadError}</Text>}
    </View>
  );
}

export default function ProfileScreen() {
  const { signOut, isSignedIn, email, userId } = useAuth();
  const [metTerms, setMetTerms] = useState<MetTerm[]>([]);
  useFocusEffect(
    useCallback(() => {
      if (userId) void loadMetTerms(userId).then(setMetTerms);
    }, [userId]),
  );
  const { fighter, isLoading: fighterLoading, refetch } = useFighter();
  const router = useRouter();
  const qc = useQueryClient();
  const insets = useSafeAreaInsets();
  const [editVisible, setEditVisible] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [withdrawingAi, setWithdrawingAi] = useState(false);

  // ?section=questions (the Home card) scrolls to, and briefly marks, the ONBOARDING QUESTIONS section.
  const { section, n: sectionNonce } = useLocalSearchParams<{ section?: string; n?: string }>();
  const scrollRef = useRef<ScrollView>(null);
  const questionsY = useRef<number | null>(null);
  const [questionsLit, setQuestionsLit] = useState(false);
  const [layoutTick, setLayoutTick] = useState(0);
  const wantQuestions = section === "questions";
  const handledKey = useRef<string | null>(null);
  useEffect(() => {
    // Once per visit (each Home tap carries a new n), not on every later re-layout while typing.
    if (!wantQuestions || questionsY.current == null || handledKey.current === `${section}:${sectionNonce ?? ""}`) return;
    handledKey.current = `${section}:${sectionNonce ?? ""}`;
    scrollRef.current?.scrollTo({ y: Math.max(0, questionsY.current - 12), animated: true });
    setQuestionsLit(true);
    sharedOnboardingTracker().track("questions_view", "view");
  }, [wantQuestions, section, sectionNonce, layoutTick]);
  useEffect(() => {
    if (!questionsLit) return;
    const t = setTimeout(() => setQuestionsLit(false), 2600);
    return () => clearTimeout(t);
  }, [questionsLit]);

  const { data: entitlement } = useEntitlement();
  const sync = useSyncBilling();
  const isFramePlus = entitlement?.plan === "frame_plus";

  const compQuery = useActiveCompetition();
  const pressure = compQuery.data?.pressure ?? null;
  const hasActiveCompetition = !!compQuery.data?.competition;

  async function handleRestore() {
    setRestoring(true);
    try {
      const info = await restorePurchases();
      await sync.mutateAsync();
      void Haptics.notificationAsync(
        hasFramePlus(info)
          ? Haptics.NotificationFeedbackType.Success
          : Haptics.NotificationFeedbackType.Warning,
      );
    } catch {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setRestoring(false);
    }
  }

  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const bottomPad = Platform.OS === "web" ? 34 : 0;

  const {
    data: rawFacts,
    isLoading: factsLoading,
    isFetching: factsFetching,
    refetch: refetchFacts,
  } = useQuery<ModelFact[]>({
    queryKey: ["memory"],
    queryFn: () =>
      apiGet<{ facts: ModelFact[]; count: number }>("/memory").then((r) => {
        const f = r?.facts;
        return Array.isArray(f) ? f : [];
      }),
    enabled: !!isSignedIn,
    staleTime: 0,
  });

  // The model is written server-side after a chat reply / video analysis: refetch whenever this
  // tab is focused and whenever the app returns to the foreground.
  useFocusEffect(
    useCallback(() => {
      if (isSignedIn) refreshModel(qc);
    }, [isSignedIn, qc]),
  );
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active" && isSignedIn) refreshModel(qc);
    });
    return () => sub.remove();
  }, [isSignedIn, qc]);

  const facts: ModelFact[] = Array.isArray(rawFacts) ? rawFacts : [];
  const activeFacts = facts.filter((f) => f.status === "active");

  const grouped = CATEGORY_ORDER.reduce<Record<string, ModelFact[]>>((acc, cat) => {
    const items = activeFacts.filter((f) => f.category === cat);
    if (items.length > 0) acc[cat] = items;
    return acc;
  }, {});

  const model = useMemo(
    () =>
      computeAthleteModel({
        facts: activeFacts,
        fighterLevel: fighter?.level,
        fighterCreatedAt: fighter?.createdAt,
        hasActiveCompetition,
      }),
    [activeFacts, fighter?.level, fighter?.createdAt, hasActiveCompetition],
  );

  const frameState = useMemo(
    () => deriveFrameState(activeFacts, !!fighter),
    [activeFacts, fighter],
  );

  const focus = fighter ? primaryFocus(fighter, activeFacts) : null;
  const arch = getArchetype(fighter?.spiritAnimal);
  const comp = pressure
    ? { value: `${pressure.daysToEvent} ${pressure.daysToEvent === 1 ? "day" : "days"} · ${pressure.tierLabel}`, sub: pressure.competition.eventName }
    : { value: "None scheduled", sub: undefined as string | undefined };

  const isLoading = fighterLoading || factsLoading;

  function handleRefresh() {
    refetch();
    refetchFacts();
    compQuery.refetch();
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }

  async function handleSignOut() {
    await signOut();
    router.replace("/sign-in");
  }

  function requestAiWithdrawal() {
    Alert.alert(
      "Withdraw AI permission?",
      "FRAME will pause coaching, analysis, planning, and other authenticated features until you review and accept the current AI disclosure again. Your existing account data will remain until you delete it or your account.",
      [
        { text: "Keep permission", style: "cancel" },
        {
          text: "Withdraw permission",
          style: "destructive",
          onPress: async () => {
            setWithdrawingAi(true);
            try {
              const status = await apiPatch<AiConsentStatus>("/ai-consent", {
                accepted: false,
              });
              qc.setQueryData(["ai-consent"], status);
            } catch (error) {
              Alert.alert(
                "Permission not changed",
                error instanceof Error ? error.message : "Please try again.",
              );
            } finally {
              setWithdrawingAi(false);
            }
          },
        },
      ],
    );
  }

  async function deleteAccount() {
    setDeletingAccount(true);
    try {
      await apiDelete<{ deleted: true }>("/account");
      await signOut();
      router.replace("/sign-in");
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert(
        "Account deleted",
        "Your FRAME account and training data have been permanently deleted.",
      );
    } catch (error) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      Alert.alert(
        "Could not delete account",
        error instanceof Error
          ? error.message
          : "Your account was not deleted. Please try again.",
      );
    } finally {
      setDeletingAccount(false);
    }
  }

  function requestAccountDeletion() {
    Alert.alert(
      "Delete your account?",
      "This permanently deletes your FRAME profile, conversations, analysis history and training data. Your App Store subscription is managed separately.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Continue",
          style: "destructive",
          onPress: () => {
            Alert.alert(
              "Delete everything permanently?",
              "This cannot be undone. If you have an active FRAME+ subscription, cancel it separately in your App Store account settings.",
              [
                { text: "Keep account", style: "cancel" },
                {
                  text: "Delete account",
                  style: "destructive",
                  onPress: () => void deleteAccount(),
                },
              ],
            );
          },
        },
      ],
    );
  }

  if (isLoading && !fighter) {
    return (
      <View style={[s.root, { paddingTop: topPad }]}>
        <ActivityIndicator color={ACCENT} style={{ marginTop: 60 }} />
      </View>
    );
  }

  return (
    <ScrollView
      ref={scrollRef}
      style={s.root}
      {...dismissProps}
      contentContainerStyle={[s.content, { paddingTop: topPad + 12, paddingBottom: bottomPad + 32 }]}
      refreshControl={
        <RefreshControl refreshing={isLoading} onRefresh={handleRefresh} tintColor={ACCENT} />
      }
    >
      {/* PASSPORT HEADER */}
      <View style={s.passportHead}>
        <Text style={s.passportKicker}>Athlete</Text>
        <Text style={s.passportTitle}>Passport</Text>
      </View>

      {!fighter ? (
        <Text style={s.emptyState}>No athlete profile yet.</Text>
      ) : (
        <>
          {/* IDENTITY BAND + cover photo (site leads with this) */}
          <View style={s.identityWrap}>
            <IdentityBand
              fighter={fighter}
              subtitle={
                arch
                  ? `${arch.name} · ${model.coachingMode.label}`
                  : fighter.archetype ?? null
              }
            />
            <Pressable
              onPress={() => setEditVisible(true)}
              style={s.editFab}
              hitSlop={10}
              accessibilityLabel="Edit profile"
            >
              <Feather name="edit-2" size={14} color="#888" />
            </Pressable>
          </View>

          {/* BJJ rank is shown only to BJJ athletes. */}
          {fighter.level && isBjjSport(fighter.primarySport) ? (
            <View style={s.beltCard}>
              <Belt level={fighter.level} showMeaning />
            </View>
          ) : null}

          {/* YOUR GYM — near the top, from server data (GET /gym): open it when in one, join only on a real "no gym". */}
          <View style={s.gymCard}>
            <GymSummaryCard subtitle="Chat, leaderboard and your gym's code." />
          </View>

          {/* ONBOARDING QUESTIONS — the original questions, answered / edited here after sign-up */}
          <View
            onLayout={(e) => {
              questionsY.current = e.nativeEvent.layout.y;
              if (wantQuestions) setLayoutTick((t) => t + 1);
            }}
          >
            <AnswersSection fighter={fighter} highlighted={questionsLit} />
          </View>

          {/* ─── 1. ATHLETE MODEL — WHAT FRAME KNOWS ─────────────── */}
          <View style={s.sectionHeader}>
            <Text style={s.sectionOverline}>Athlete model</Text>
            <Text style={s.sectionTitle}>What FRAME knows</Text>
          </View>

          <View style={s.panel}>
            <View style={s.panelPad}>
              <View style={s.headRow}>
                <SectionHead overline="Dossier · model confidence" title="Understanding your game" />
                {factsFetching ? <Text style={s.syncing}>Syncing</Text> : null}
              </View>

              <View style={s.confRow}>
                <Text style={s.confBig}>
                  {model.frameConfidence}
                  <Text style={s.confPct}>%</Text>
                </Text>
                <Text style={s.confCaption}>MODEL{"\n"}CONFIDENCE</Text>
              </View>

              {model.lastUpdated ? (
                <Text style={s.updated}>Updated {formatHeartbeat(model.lastUpdated)}</Text>
              ) : null}

              <View style={s.stageRow}>
                <Text style={s.stageLabel}>Stage</Text>
                <Text style={s.stageValue}>{model.maturity.stage.label}</Text>
              </View>

              <ConfidenceBar pct={model.frameConfidence} segments={20} />

              <Text style={s.bodyCopy}>{confidenceCopy(model.frameConfidence)}</Text>
            </View>

            {model.lowestCategories.length > 0 && (
              <View style={s.panelDivided}>
                <Text style={s.subOverline}>Lowest confidence</Text>
                {model.lowestCategories.map((c) => (
                  <View key={c} style={s.bulletRow}>
                    <View style={s.bulletDot} />
                    <Text style={s.bulletText}>{CATEGORY_LABELS[c] ?? c}</Text>
                  </View>
                ))}
              </View>
            )}

            <Pressable style={s.ctaRow} onPress={() => router.push("/(tabs)/chat")}>
              <Text style={s.ctaText}>Continue calibration</Text>
              <Feather name="arrow-right" size={13} color={ACCENT} />
            </Pressable>
          </View>

          {/* ─── 2. ATHLETE STATE — REAL SIGNAL ONLY ─────────────── */}
          <View style={s.panel}>
            <View style={s.stateTop}>
              <Text style={s.stateTopLabel}>Athlete state</Text>
              <Text style={s.stateTopAside}>Real signal only</Text>
            </View>
            <View style={s.rowDivided}>
              <DataRow label="State" value={frameState.label} sub={frameState.source} />
              <DataRow
                label="Coaching mode"
                value={model.coachingMode.label}
                sub={model.coachingMode.focus}
              />
              <DataRow label="Competition" value={comp.value} sub={comp.sub} />
              {focus ? <DataRow label="Primary focus" value={focus.label} sub={focus.source} /> : null}
            </View>
          </View>

          {/* ─── 3. MODEL COVERAGE — ATHLETE DNA ─────────────────── */}
          <View style={s.panel}>
            <View style={s.panelPad}>
              <SectionHead overline="Model coverage" title="Athlete DNA" />
            </View>
            {isFramePlus ? (
              <View style={s.radarWrap}>
                <RadarChart dims={model.radarData} />
                <Text style={s.radarCaption}>
                  Confidence bands — how well FRAME understands each dimension. Not scored 1–100.
                </Text>
              </View>
            ) : (
              <LockedBody
                note="The DNA radar — how well FRAME reads each dimension of your game — is part of the full athlete model."
                onTap={() => router.push("/paywall")}
              />
            )}
          </View>

          {/* ─── 4. DERIVED READ — ATHLETE IDENTITY ──────────────── */}
          <View style={s.panel}>
            <View style={s.panelPad}>
              <SectionHead overline="Derived read" title="Athlete identity" />
            </View>
            <View style={s.rowDivided}>
              <DataRow
                label="Current style"
                value={styleLine(fighter)}
              />
              {arch ? (
                <>
                  <DataRow label="Primary archetype" value={arch.name} />
                  <DataRow label="Pressure response" value={leadClause(arch.pressureSignature)} />
                </>
              ) : (
                <DataRow
                  label="Primary archetype"
                  value="Not assigned yet"
                  sub={`FRAME assigns one once it understands ${ARCHETYPE_UNLOCK_UNDERSTANDING}% of your game. Now ${model.frameConfidence}%.`}
                />
              )}
              <DataRow
                label="Coaching mode"
                value={model.coachingMode.label}
                sub={model.coachingMode.focus}
              />
              {model.topWeakness && (
                <DataRow
                  label="Observed blind spot"
                  value={sentenceCase(model.topWeakness.topic || model.topWeakness.content)}
                  sub={`conf ${model.topWeakness.confidence}/5`}
                />
              )}
            </View>

            {/* INTEGRITY / CADENCE / DAYS IN FRAME strip */}
            <View style={s.tripleStrip}>
              <View style={s.tripleCell}>
                <Text style={s.tripleLabel}>Integrity</Text>
                <Text style={s.tripleValue}>{model.integrityLabel}</Text>
              </View>
              <View style={[s.tripleCell, s.tripleBorder]}>
                <Text style={s.tripleLabel}>Cadence</Text>
                <Text style={s.tripleValue}>{fighter.trainingFrequency?.trim() || "—"}</Text>
              </View>
              <View style={[s.tripleCell, s.tripleBorder]}>
                <Text style={s.tripleLabel}>Days in FRAME</Text>
                <Text style={s.tripleValue}>{model.sinceDays}</Text>
              </View>
            </View>
            <View style={s.integrityBarWrap}>
              <View style={s.integrityBar}>
                {[0, 1, 2, 3, 4].map((i) => (
                  <View
                    key={i}
                    style={[s.integritySeg, i < model.integritySegments ? s.integrityOn : s.integrityOff]}
                  />
                ))}
              </View>
              <Text style={s.integrityCaption}>
                Frame integrity — how much of your structure survives when pressure spikes. Composure
                under fragmentation, not a fitness score.
              </Text>
            </View>
          </View>

          {/* ─── Terms library — concepts the athlete has opened in chat ─── */}
          <View style={s.sectionHeaderRow}>
            <View>
              <Text style={s.sectionOverline}>Terms library</Text>
              <Text style={s.sectionTitle}>
                {metTerms.length} term{metTerms.length === 1 ? "" : "s"} discovered
              </Text>
            </View>
          </View>
          <View style={[s.panel, s.panelPad]}>
            {metTerms.length === 0 ? (
              <Text style={s.bodyCopy}>
                Tap a highlighted term in a coach reply to see what it means. Terms you've opened are kept here.
              </Text>
            ) : (
              <View style={{ gap: 12 }}>
                {[...metTerms]
                  .sort((a, b) => a.term.localeCompare(b.term))
                  .map((t) => (
                    <View key={t.key}>
                      <Text style={s.factText}>{sentenceCase(t.term)}</Text>
                      <Text style={s.factSeen}>{GLOSSARY[t.key]?.quick ?? ""}</Text>
                    </View>
                  ))}
              </View>
            )}
          </View>

          {/* ─── 5. FULL MODEL — N OBSERVATIONS ──────────────────── */}
          <View style={s.sectionHeaderRow}>
            <View>
              <Text style={s.sectionOverline}>Full model</Text>
              <Text style={s.sectionTitle}>
                {activeFacts.length} observation{activeFacts.length === 1 ? "" : "s"}
              </Text>
            </View>
            <Pressable onPress={() => router.push("/history")} hitSlop={8}>
              <Text style={s.viewHistory}>View history →</Text>
            </Pressable>
          </View>
          <Pressable onPress={() => router.push("/compare")} hitSlop={8} accessibilityRole="button">
            <Text style={s.viewHistory}>Compare two analyses →</Text>
          </Pressable>
          <Pressable onPress={() => router.push("/injuries")} hitSlop={8} accessibilityRole="button">
            <Text style={s.viewHistory}>Injury log →</Text>
          </Pressable>

          {!isFramePlus ? (
            <View style={s.panel}>
              <LockedBody
                note={
                  activeFacts.length === 0
                    ? "FRAME records durable observations as you train and talk. The full model is a FRAME+ feature."
                    : `FRAME holds ${activeFacts.length} recorded observation${activeFacts.length === 1 ? "" : "s"} on you. The full breakdown is a FRAME+ feature.`
                }
                onTap={() => router.push("/paywall")}
              />
            </View>
          ) : activeFacts.length === 0 ? (
            <View style={[s.panel, s.panelPad]}>
              <Text style={s.bodyCopy}>
                The model sharpens with use. As you talk to the coach, FRAME records durable
                observations and feeds them back into how you're coached.
              </Text>
            </View>
          ) : (
            <View style={{ gap: 20 }}>
              {CATEGORY_ORDER.filter((c) => (grouped[c]?.length ?? 0) > 0).map((c) => (
                <View key={c}>
                  <View style={s.catHeadRow}>
                    <Text style={s.catHeadLabel}>{CATEGORY_LABELS[c] ?? c}</Text>
                    <View style={s.catHeadLine} />
                    <Text style={s.catHeadCount}>{grouped[c]!.length}</Text>
                  </View>
                  <View style={{ gap: 6 }}>
                    {grouped[c]!.map((f) => (
                      <Pressable
                        key={f.id}
                        onPress={() =>
                          router.push({
                            pathname: "/(tabs)/chat",
                            params: { prefill: observationPrompt(f, CATEGORY_LABELS[c] ?? c), n: String(Date.now()) },
                          })
                        }
                        accessibilityRole="button"
                        accessibilityLabel={`${sentenceCase(f.topic || f.content)}, ${factSeenLabel(f)}. Discuss this with your coach`}
                        style={({ pressed }) => [s.factItem, pressed && s.pressed]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={s.factText} numberOfLines={2}>
                            {sentenceCase(f.topic || f.content)}
                          </Text>
                          <Text style={s.factSeen}>{sentence(factSeenLabel(f))}</Text>
                        </View>
                        <View style={s.factMeta}>
                          {(f.evidenceCount ?? 1) > 1 && (
                            <Text style={s.factEvidence}>×{f.evidenceCount}</Text>
                          )}
                          <FactConfidence value={f.confidence} />
                        </View>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ))}
            </View>
          )}

          {/* MEMBERSHIP */}
          <View style={[s.section, { marginTop: 32 }]}>
            {isFramePlus ? (
              <View style={s.memberRow}>
                <Feather name="award" size={14} color={ACCENT} style={{ marginRight: 8 }} />
                <Text style={s.memberText}>FRAME+ ACTIVE</Text>
              </View>
            ) : (
              <Pressable
                style={({ pressed }) => [s.upgradeCard, pressed && s.pressed]}
                onPress={() => router.push("/paywall")}
              >
                <View style={{ flex: 1 }}>
                  <Text style={s.upgradeTitle}>FRAME+</Text>
                  <Text style={s.upgradeSub}>
                    Unlimited coaching · full history · full mission · subscribe in the iOS app
                  </Text>
                </View>
                <Feather name="arrow-right" size={14} color={ACCENT} />
              </Pressable>
            )}
            <Pressable style={s.restoreLink} onPress={handleRestore} disabled={restoring}>
              {restoring ? (
                <ActivityIndicator color="#666" size="small" />
              ) : (
                <Text style={s.restoreLinkText}>Restore purchases</Text>
              )}
            </Pressable>
          </View>

          {/* ACCOUNT */}
          <View style={s.section}>
            <DailyReminderSettings />
            <WeeklyRecapSettings />
            <VoiceSettings />
            <PushSettings />
            <Text style={s.privacyHeading}>AI coaching & privacy</Text>
            <Text style={s.privacyCopy}>
              FRAME uses AI coaching services. Depending on the feature, FRAME may share the exact categories shown in the permission disclosure with Anthropic (Claude) or OpenAI. FRAME provides performance coaching, not medical advice or diagnosis.
            </Text>
            {externalLinks().map((l) => (
              <Pressable
                key={l.key}
                style={s.privacyLink}
                onPress={() => void Linking.openURL(l.url)}
                accessibilityRole="link"
                accessibilityLabel={l.label}
              >
                <Text style={s.privacyLinkText}>{l.label}</Text>
                <Feather name="external-link" size={13} color={ACCENT} />
              </Pressable>
            ))}
            <Pressable
              style={s.privacyLink}
              onPress={() => void Linking.openURL(apiUrl("/privacy"))}
              accessibilityRole="link"
            >
              <Text style={s.privacyLinkText}>Privacy Policy</Text>
              <Feather name="external-link" size={13} color={ACCENT} />
            </Pressable>
            <Pressable
              style={s.privacyLink}
              onPress={() => void Linking.openURL(apiUrl("/support"))}
              accessibilityRole="link"
            >
              <Text style={s.privacyLinkText}>Support</Text>
              <Feather name="external-link" size={13} color={ACCENT} />
            </Pressable>
            <Pressable
              style={s.privacyLink}
              onPress={() =>
                void Linking.openURL("https://apps.apple.com/account/subscriptions")
              }
              accessibilityRole="link"
              accessibilityLabel="Manage App Store subscriptions"
            >
              <Text style={s.privacyLinkText}>Manage App Store subscription</Text>
              <Feather name="external-link" size={13} color={ACCENT} />
            </Pressable>
            <Pressable
              style={({ pressed }) => [
                s.withdrawAiBtn,
                (withdrawingAi || deletingAccount) && s.disabled,
                pressed && s.pressed,
              ]}
              onPress={requestAiWithdrawal}
              disabled={withdrawingAi || deletingAccount}
              accessibilityRole="button"
              accessibilityLabel="Withdraw AI permission"
            >
              {withdrawingAi ? (
                <ActivityIndicator size="small" color="#888" />
              ) : (
                <Text style={s.withdrawAiText}>Withdraw AI permission</Text>
              )}
            </Pressable>
            <Pressable
              style={s.privacyLink}
              onPress={() => void Linking.openURL(apiUrl("/terms"))}
              accessibilityRole="link"
            >
              <Text style={s.privacyLinkText}>Terms of Use (EULA)</Text>
              <Feather name="external-link" size={13} color={ACCENT} />
            </Pressable>
            {email ? <Text style={s.emailText}>{email}</Text> : null}
            <View style={s.roleSectionWrap}>
              <AddRoleSection />
            </View>
            <Pressable
              style={({ pressed }) => [
                s.signOutBtn,
                deletingAccount && s.disabled,
                pressed && s.pressed,
              ]}
              onPress={handleSignOut}
              disabled={deletingAccount}
            >
              <Feather name="log-out" size={14} color="#666" style={{ marginRight: 6 }} />
              <Text style={s.signOutText}>Sign out</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [
                s.deleteAccountBtn,
                deletingAccount && s.disabled,
                pressed && s.pressed,
              ]}
              onPress={requestAccountDeletion}
              disabled={deletingAccount}
              accessibilityRole="button"
              accessibilityLabel="Delete account permanently"
            >
              {deletingAccount ? (
                <ActivityIndicator size="small" color="#b05245" />
              ) : (
                <>
                  <Feather name="trash-2" size={14} color="#b05245" style={{ marginRight: 6 }} />
                  <Text style={s.deleteAccountText}>Delete account</Text>
                </>
              )}
            </Pressable>
            <Text style={s.deleteAccountNote}>
              Permanently removes your active FRAME account data. App Store purchase records and subscription cancellation remain managed by Apple.
            </Text>
          </View>

          <ProfileEditModal
            visible={editVisible}
            fighter={fighter}
            onClose={() => setEditVisible(false)}
          />
        </>
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#050505" },
  content: { paddingHorizontal: 20 },
  section: { marginBottom: 32 },
  privacyHeading: { ...label, color: TEXT_SECONDARY, marginBottom: 10 },
  privacyCopy: { fontFamily: "Outfit", fontSize: 13, lineHeight: 20, color: "#a8a8a8", marginBottom: 12 },
  privacyLink: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 10 },
  privacyLinkText: { ...label, color: ACCENT },
  emptyState: {
    fontFamily: "Outfit",
    fontSize: 14,
    color: "#a8a8a8",
    textAlign: "center",
    paddingVertical: 48,
  },

  // Passport header
  passportHead: { alignItems: "center", marginBottom: 16 },
  passportKicker: { ...caption },
  passportTitle: { fontFamily: FONT.medium, fontSize: 16, color: "#e0e0e0", marginTop: 2, letterSpacing: 0 },

  // Identity band
  identityWrap: { position: "relative", marginBottom: 16 },
  gymCard: { marginBottom: 24 },
  band: {
    minHeight: 190,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    overflow: "hidden",
    justifyContent: "flex-end",
  },
  bandControls: { position: "absolute", top: 10, right: 10, flexDirection: "row", gap: 6, zIndex: 10 },
  bandBtn: {
    width: 30,
    height: 30,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    backgroundColor: "rgba(0,0,0,0.4)",
  },
  bandBody: { paddingHorizontal: 16, paddingTop: 32, paddingBottom: 16 },
  bandKicker: { ...sectionTitle, marginBottom: 6 },
  bandName: { fontFamily: "Outfit_600SemiBold", fontSize: 30, letterSpacing: 2, color: "#f2f2f2" },
  bandArchetype: { ...sectionTitle, color: ACCENT, marginTop: 8 },
  bandError: {
    ...label,
    color: "#d2553f",
    borderWidth: 1,
    borderTopWidth: 0,
    borderColor: "rgba(255,255,255,0.08)",
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  editFab: {
    position: "absolute",
    bottom: 12,
    right: 12,
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#222",
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center",
    justifyContent: "center",
  },

  // Belt
  beltCard: {
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    borderTopWidth: 0,
    paddingHorizontal: 16,
    paddingVertical: 16,
    marginBottom: 32,
  },

  // Big editorial section header (numbered sections 1 & 5)
  sectionHeader: { marginBottom: 16 },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    marginTop: 8,
    marginBottom: 16,
  },
  sectionOverline: { ...sectionTitle, marginBottom: 6 },
  sectionTitle: { fontFamily: "Outfit", fontSize: 18, letterSpacing: 0, color: "rgba(255,255,255,0.9)" },
  viewHistory: { ...sectionTitle },

  // Panel shell
  panel: {
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.06)",
    backgroundColor: "rgba(255,255,255,0.018)",
    marginBottom: 20,
    overflow: "hidden",
  },
  panelPad: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 16 },
  panelDivided: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 20,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.05)",
  },

  // Section head (overline + title, inside panels)
  headBlock: {},
  headOverline: { ...sectionTitle, marginBottom: 8 },
  headTitle: { fontFamily: "Outfit", fontSize: 15, letterSpacing: 0, color: "rgba(255,255,255,0.9)" },
  headRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" },
  syncing: { ...label },

  // Model confidence
  confRow: { flexDirection: "row", alignItems: "baseline", gap: 14, marginTop: 24, marginBottom: 8 },
  confBig: { fontFamily: "Outfit", fontSize: 52, color: "rgba(255,255,255,0.95)", lineHeight: 52 },
  confPct: { fontSize: 24, color: "rgba(138,106,47,0.7)" },
  confCaption: { ...sectionTitle },
  updated: { ...label, color: TEXT_SECONDARY, marginBottom: 16 },
  stageRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", marginBottom: 14 },
  stageLabel: { ...label },
  stageValue: { ...sectionTitle, color: "#8A6A2F" },
  barRow: { flexDirection: "row", gap: 2 },
  barSeg: { height: 3, flex: 1 },
  bodyCopy: { fontFamily: "Outfit", fontSize: 13, lineHeight: 20, color: "#a8a8a8", marginTop: 16 },

  // Lowest confidence bullets
  subOverline: { ...sectionTitle, marginBottom: 12 },
  bulletRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8 },
  bulletDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: "rgba(138,106,47,0.4)" },
  bulletText: { ...label, color: TEXT_SECONDARY },

  // CTA row
  ctaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.06)",
  },
  ctaText: { ...sectionTitle, color: "#8A6A2F" },

  // Athlete state top
  stateTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 4,
  },
  stateTopLabel: { ...sectionTitle, color: "#8A6A2F" },
  stateTopAside: { ...sectionTitle },

  // Data rows
  rowDivided: {},
  dataRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.05)",
  },
  dataLabel: { ...label, width: 108, paddingTop: 1 },
  dataValueWrap: { flex: 1, alignItems: "flex-end" },
  dataValue: { ...label, fontSize: 13, lineHeight: 17, color: TEXT_PRIMARY, textAlign: "right" },
  dataSub: { ...caption, color: TEXT_SECONDARY, marginTop: 3, textAlign: "right" },

  // Locked FRAME+ body
  lockRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.05)",
  },
  lockNote: { flex: 1, fontFamily: "Outfit", fontSize: 13, lineHeight: 19, color: "#a8a8a8" },
  lockBadge: { ...label, color: "#8A6A2F" },

  // Radar
  radarWrap: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 20 },
  radarCaption: { fontFamily: "Outfit", fontSize: 12, lineHeight: 17, color: "#a8a8a8", textAlign: "center", marginTop: 8 },

  // Integrity triple strip
  tripleStrip: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.06)",
  },
  tripleCell: { flex: 1, paddingHorizontal: 12, paddingVertical: 12, alignItems: "center" },
  tripleBorder: { borderLeftWidth: 1, borderLeftColor: "rgba(255,255,255,0.06)" },
  tripleLabel: { ...meta, color: TEXT_SECONDARY, marginBottom: 5 },
  tripleValue: { ...label, color: TEXT_PRIMARY, textAlign: "center" },
  integrityBarWrap: {
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.06)",
  },
  integrityBar: { flexDirection: "row", gap: 4 },
  integritySeg: { height: 4, flex: 1 },
  integrityOn: { backgroundColor: ACCENT },
  integrityOff: { backgroundColor: "rgba(255,255,255,0.12)" },
  integrityCaption: { fontFamily: "Outfit", fontSize: 11, lineHeight: 16, color: "#a8a8a8", marginTop: 10 },

  // Full model fact list
  catHeadRow: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 12 },
  catHeadLabel: { fontFamily: "Outfit_500Medium", fontSize: 13, letterSpacing: 0, color: "rgba(138,106,47,0.9)" },
  catHeadLine: { flex: 1, height: 1, backgroundColor: "rgba(138,106,47,0.22)" },
  catHeadCount: { ...caption, color: TEXT_SECONDARY },
  factItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingLeft: 14,
    paddingVertical: 4,
    borderLeftWidth: 1,
    borderLeftColor: "rgba(138,106,47,0.25)",
  },
  factText: { ...label, color: TEXT_SECONDARY },
  factSeen: { ...meta, color: "#8A6A2F", marginTop: 4 },
  factMeta: { flexDirection: "row", alignItems: "center", gap: 8 },
  factEvidence: { ...caption, color: "#8A6A2F" },

  // Membership
  memberRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: ACCENT,
    paddingVertical: 13,
    paddingHorizontal: 16,
  },
  memberText: { ...sectionTitle, color: ACCENT },
  upgradeCard: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  upgradeTitle: { ...sectionTitle, color: TEXT_PRIMARY },
  upgradeSub: { ...caption, color: TEXT_SECONDARY, marginTop: 6 },
  restoreLink: { alignItems: "center", paddingVertical: 14 },
  restoreLinkText: { ...sectionTitle },

  // Account
  emailText: { fontFamily: "Outfit", fontSize: 13, color: "#a8a8a8", marginBottom: 12, textAlign: "center" },
  withdrawAiBtn: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#242424",
    paddingVertical: 12,
    paddingHorizontal: 20,
    marginTop: 8,
    marginBottom: 16,
  },
  withdrawAiText: {
    ...label,
    color: TEXT_SECONDARY,
  },
  roleSectionWrap: {
    marginTop: 20,
    paddingTop: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#2a2a2a",
  },
  signOutBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#1a1a1a",
    paddingVertical: 12,
    paddingHorizontal: 20,
  },
  signOutText: { ...sectionTitle },
  deleteAccountBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(176,82,69,0.35)",
    paddingVertical: 12,
    paddingHorizontal: 20,
    marginTop: 12,
  },
  deleteAccountText: {
    ...label,
    color: "#b05245",
  },
  deleteAccountNote: {
    fontFamily: "Outfit",
    fontSize: 11,
    color: "#a8a8a8",
    textAlign: "center",
    marginTop: 8,
  },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.7 },
});
