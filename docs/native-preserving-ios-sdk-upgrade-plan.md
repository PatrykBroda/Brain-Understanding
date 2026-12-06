# FRAME: native-preserving iOS SDK upgrade assessment and plan

**Assessment date:** 2026-12-04. Package metadata sampled at approximately 10:00 UTC.  
**Decision:** **NO-GO for implementation under the currently permitted upgrade workflow.** This assessment is complete; the SDK migration is not. No dependency, application, identity, account, data, production configuration, or release change is authorized by this document.

**Follow-up scope:** The user subsequently approved investigation and repair of the completion-check failures. Section 11 records the limited test/build-tooling changes; this did not authorize the SDK migration or any release action.

## 1. Executive decision and scope

The supplied Apple notice says **version 1.6, build 103 was delivered successfully**, with an **iOS 27 SDK requirement beginning April 2027**. That is supplied notice evidence, not a newly inspected App Store Connect record or an instruction to submit another build. Delivery is not proof of public release. The notice is **not fixed** by this assessment, a JavaScript export, or selecting Expo 58 in a manifest.

FRAME requires native speech recognition, real Apple purchases and restore, and remote push. These cannot all be preserved and validated as stock Expo Go capabilities. RevenueCat explicitly documents JavaScript mocks in Expo Go; speech recognition requires a project-specific native module. Config plugins cannot add modules to the installed Expo Go binary. [S3–S6]

The existing SDK 54 bridge explicitly stops for required custom native dependencies. The SDK 57→58 procedure requires preservation within supported stock Expo Go capabilities. Therefore:

- Do **not** resume the old upgrade, remove speech, replace purchases with preview mode, or substitute local reminders for remote push.
- A TestFlight checklist does not override these execution restrictions. Neither approval of this report nor the existence of an `eas.json` grants a custom-native exception.
- A potentially viable technical direction is **SDK 54 → SDK 57 → SDK 58, retaining speech and RevenueCat in a Launch-built native binary**. It is a **conditional candidate, not an established supported implementation path**.
- Before any changes, obtain both an explicitly supported native-preserving upgrade procedure that resolves the stock-Expo-Go restriction and exact-package Expo Launch compatibility evidence. If neither can be established, leave implementation blocked.
- No EAS CLI, prebuild (including temporary copies), native project generation, custom development builds, manual submission, Expo Launch, publishing, credential changes, or toolchain installation is part of this assessment. Upstream documentation describes some of those operations; those instructions are evidence, not permission.

## 2. Verified repository baseline

Inspected the app manifest, static config, existing build profiles, lockfile importer, installed package manifests/documentation, and active consumers. Paths below are relative to the repository root.

| Item | Observed baseline / preservation requirement |
|---|---|
| App / install roots | `artifacts/frame-mobile` / workspace root; retain pnpm workspace boundaries |
| Framework | Installed and locked Expo **54.0.36**, React Native **0.81.5**, React **19.1.0** |
| Identity | Static `artifacts/frame-mobile/app.json`: bundle/package **app.replit.frame**, scheme **frame-mobile**, version **1.6**; no version/build-number changes in this assessment |
| Architecture | `newArchEnabled: true`; no app-level `ios/` or `android/` directories found. Their absence does **not** mean Expo Go compatibility |
| Package manager | `pnpm --version`: **10.26.1**. Root manifest has no `packageManager`; authoritative `pnpm-lock.yaml` exists |
| Runtime | Local `node --version`: **v24.22.3**; not proof of Launch's remote runtime |
| Workspace policy | Shared React/React DOM **19.1.0** catalogs; `autoInstallPeers: false`; **1,440-minute** minimum release age; only existing `@replit/*` age exception; existing build-script allowlist and overrides remain unchanged |
| Build inputs | Many required native packages are in app `devDependencies`. A future Launch investigation must establish that its install/build stage includes these, rather than assuming a production-only install is sufficient |
| Preview | Existing `dev` script has proxy/domain/repl environment variables and Expo start; no `create-launch` dependency/login step. Preserve all existing variables/flags if a later approved procedure adds its exact verified helper |
| Other configuration | Preserve `eas.json` and its environment-name mappings unchanged. Its development/internal profiles do not authorize their use, and do not prove Launch consumes them |
| Baseline failures | Assignment records a fresh **2026-12-04** app typecheck with **five existing notification-permission type errors** in `lib/dailyReminder.ts`, `lib/pushRegistration.ts`, `lib/weeklyRecap.ts`. This assessment did not rerun it or claim a clean baseline |

No full Expo doctor was run: its assessment helper may fill the missing pnpm declaration, which would violate this read-only assessment. The research involved no install, export, managed-server restart, native compilation, store action, authenticated data query, or secret inspection. Package metadata was read over HTTPS without installing it. The subsequent configured completion checks did run application/database tests and attempt an isolated smoke-server startup; their failures are recorded in Section 10, not presented as assessment or upgrade passes.

## 3. Active capability map and preservation contract

### Speech input and spoken replies

- `hooks/useSpeechRecognition.ts` statically imports `ExpoSpeechRecognitionModule` and the event hook. `app/(tabs)/chat.tsx` actively uses it to populate the composer. It requests microphone/speech permission and starts `en-US`, interim results, non-continuous recognition; stop/send/unmount invalidate late results. `supported: true` is an application return value, **not a runtime capability probe**.
- `app.json` already has the speech plugin and both permission descriptions. Installed **expo-speech-recognition 2.1.5** resolves from `^2.1.1`; its README requires native integration, and its podspec depends on `ExpoModulesCore`. It is not a bundled Expo Go speech recognizer.
- Despite the hook comment saying “on-device,” its start options do **not** require on-device-only recognition. Do not claim offline-only transcription or change its privacy/network behavior as part of an SDK migration. iOS's recognizer can depend on service availability. Preserve the existing consent and permission flows.
- Chat also uses `expo-speech` for spoken replies; that is **text-to-speech**, not a replacement for input recognition. Preserve audio routing/interruption/stop behavior and voice preferences.
- Native acceptance: first-use permission grant/denial/revocation, partial/final text, send while listening, rapid start/stop, navigating away, incoming audio interruption/headphones, foreground return, spoken-reply interaction, and honest unavailable-service errors.

### Purchases, restore, pricing, and account ownership

- `app/_layout.tsx` configures purchases and synchronizes RevenueCat identity on auth changes. `lib/purchases.ts` configures **StoreKit 2**, using the existing public iOS SDK-key environment name and auth user ID. Entitlement stays **frame_plus**.
- Installed **react-native-purchases 9.15.2**, declared `^9.6.0`, is active—not merely a leftover dependency. `app/paywall.tsx` loads offerings, verifies freshly fetched product/storefront data and price changes, purchases through `purchaseStoreProduct`, validates the returned product, and restores. Restore is also available in Profile.
- After purchase/restore, the client calls `/billing/sync`; `artifacts/api-server/src/routes/billing.ts` verifies with RevenueCat, and `src/app.ts` handles its authenticated webhook for reconciliation. Preserve products, offering, entitlement, app-user-ID mapping, cancellation behavior, trial eligibility, legal disclosures, and server-enforced access. No product or dashboard changes are proposed.
- FRAME's wrapper disables purchase support on **web**, even though newer upstream SDKs offer web billing. Do not confuse upstream capability with this app's behavior, or enable a new billing system during this work.
- Expo Go's automatic Preview API Mode is **mocked, not real StoreKit**. Native acceptance requires a real StoreKit sandbox transaction on the existing product, cancellation, purchase error, eligible/ineligible trial disclosure, changed storefront/price refresh, restore with and without an active subscription, server sync/webhook reconciliation, and account switching without entitlement leakage. TestFlight sandbox results must be labeled sandbox, not production-payment passes.

### Remote push, local reminders, delivery, and taps

- `app/(tabs)/_layout.tsx` mounts `components/DailyCheckIn.tsx`. That component registers a device when already permitted and signed in, and after opt-in. `lib/pushRegistration.ts` obtains permissions, resolves `extra.eas.projectId` or `Constants.easConfig.projectId`, obtains an Expo token, and sends `/push/register`. Android also creates its channel.
- Checked-in `app.json` has the notifications plugin but no explicit EAS project ID. The effective Launch-injected ID, APNs credentials, signing entitlement, and registration are **unverified**, not declared absent. A warning/caught registration error returns `null`; a rendered Home screen is no proof of registration.
- Backend `routes/push.ts`, `lib/pushStore.ts`, `lib/pushLogic.ts`, `lib/pushService.ts`, and `src/index.ts` provide token ownership/preferences, quiet hours, deduplication, inbox creation, and scheduled Expo Push Service sends. Remote sending requires the existing `PUSH_JOB_ENABLED` gate to be true. Its production value was not read or changed.
- The sender inspects initial Expo **tickets**, including `DeviceNotRegistered`; its `delivered` flag means an accepted ticket, **not observed APNs/device delivery**. Receipt/phone evidence is still needed. Local daily and weekly schedules use `dailyReminder.ts` / `weeklyRecap.ts` and are a separate capability.
- Both notification-response listeners and last-response handling currently route taps to **Home**, not directly to check-in/recap subflows. Preserve that actual behavior; exercise warm, background, and terminated launches after authentication/AI-consent gates settle.
- `unregisterPushToken` exists but has no active consumer; current `AuthContext.signOut` does not unregister. Do not claim logout cleanup is verified or introduce an unrelated fix silently. Account-switch token ownership needs explicit safety checking before a future release.
- Native acceptance: grant/deny/change permission, token tied to correct account, scheduled local reminders and opt-outs, remote server send outside quiet hours, actual phone display foreground/background/terminated, warm/cold tap to Home, and no cross-account delivery. No silent-background execution is claimed; do not add background entitlements merely to test alert delivery.

### Image and chat attachment uploads

- Chat and Profile use `expo-image-picker`, compatible asset representation, and `lib/imageUpload.ts`. Supported base64 images can pass through; otherwise `expo-image-manipulator` converts to JPEG, caps the longest edge at **2560**, and returns base64. Preserve **12 MiB** file caps and honest conversion/upload errors.
- `lib/api.ts` uploads authenticated JSON/base64 through `/attachments` or `/fighter/hero` with a timeout. Server `routes/attachments.ts` and `routes/fighter.ts` validate/store bytes and enforce ownership; hero replacement/removal updates the fighter. This is not just a preview image or temporary local URI.
- Chat also exposes video attachment selection, but currently relies on picker-provided `asset.base64` and explicitly errors if unavailable. Do **not** claim every native video attachment works; record this baseline limitation separately from the real Analyse path.
- Acceptance: existing JPEG/PNG and iPhone HEIC conversion, limited/denied photo permission, cancel, large-file rejection, timeout/retry, authenticated image display, Profile replacement/removal, and persistence after relaunch. Camera UI is not proof of a camera-capture flow: these consumers launch the photo library.

### Real video analysis

- `app/(tabs)/analyse.tsx` uses **react-native-webview 13.15.0** to load the existing deployed coach `/analyse?frameMobile=1`. It injects the current token before content loads, restricts navigation, handles readiness/errors/retry, and respects server entitlement/free allowance (latched so the last free result is not removed mid-view). Its web fallback opens a browser instead of WKWebView.
- `artifacts/coach/src/context/auth-context.tsx` consumes/deletes the injected token. `src/pages/analyse.tsx` and `src/lib/pose.ts` run the real MediaPipe/WASM pose pipeline and send measured signals for server narration/persistence. Pose sampling uses user-gesture playback and `requestVideoFrameCallback`, not a native Expo video-analysis engine. `expo-video` being installed does not prove it implements this feature.
- Preserve HTTPS backend linkage, token isolation across users/remounts, consent, WKWebView file selection and inline playback, model download/error states, GPU/CPU fallback, actual measured output/history, and return-to-app model refresh. Do not replace this with the old questionnaire or fabricated scores.
- Native acceptance: select representative supported iPhone footage inside WKWebView, progress beyond initial loading, actual frame sampling, correct athlete selection, real report save/reopen, exhausted/free/paid access, offline/model-download failure/retry, external-link behavior, app foreground return, and user switch. Browser success alone is not WKWebView proof.

### Login, persistence, navigation, and existing data

- Auth is the current custom JWT system (`context/AuthContext.tsx`, `lib/authSession.ts`, `lib/tokenBackend.ts`), **not Clerk**. Native token storage key stays **frame.token**, using SecureStore **AFTER_FIRST_UNLOCK**; web uses its existing localStorage key. Preserve refresh, transient-network handling, restore retries, and memory-only login with warning if secure persistence fails. Do not move tokens to AsyncStorage or wipe users to test.
- `FighterContext` uses user-scoped AsyncStorage caching; the API/database remain authoritative. Root `UserScopedQueryReset` clears queries when identity changes. Preserve existing user IDs, fighter/profile, chat, analysis history, consent, reminders, voice preferences, and entitlement data.
- Current navigation is Router Stack plus classic `Tabs`/iOS BlurView, with keyboard controller, gestures, safe areas, Reanimated, and Worklets. Do not redesign it to NativeTabs merely because newer documentation demonstrates NativeTabs.
- `targets/widget/README.md` explicitly identifies its Swift source as **not wired into a build**, with a no-op writer until a native module exists. Preserve those files, but do not count them as an active production feature or a validated extension, and do not enable them during this migration.
- Acceptance must include an **in-place update** from the existing installed app, not only clean installation: saved login, profile/images, preferences and history must survive. Check offline cold start, foreground refresh, explicit logout, second-user isolation, onboarding exit, legal/AI consent, paywall return, keyboard dismissal, tabs, and animations without deleting production data.

## 4. Compatibility evidence: exact releases, not permissive peers

These are research samples, **not an approved installation matrix**. Expo CLI must select the final compatible package set only after the workflow gate is resolved. Registry publication dates and release-specific `bundledNativeModules.json` were read directly. Broad `*` or lower-bound peers do not establish native compilation, Expo Go inclusion, or Launch support. [S1–S10]

| Layer | Current resolution | SDK 57 bridge evidence | SDK 58 target evidence / decision |
|---|---|---|---|
| Expo / RN / React | 54.0.36 / 0.81.5 / 19.1.0 | Sample **57.0.17** selects **RN 0.86.3 / React 19.2.3** | Sample **58.0.26** selects **RN 0.88.1 / React 19.3.0** |
| Bridge floor | Not yet migrated | SDK 58 procedure says ≥57.0.9; dedicated bridge and upstream startup fix say ≥**57.0.17**. Use stricter **57.0.17+** requirement, not 55/56 or early 57 | Reuse verified bridge as next-phase baseline; do not skip it |
| Speech recognition | **2.1.5**; peers Expo/React/RN `*`; pod minimum iOS 13.4 | Maintainer documents **57.x** for SDK 57; exact **57.1.1** is published | Exact **58.1.2** documents SDK 58 support; 58.0.0 release aligns RN 0.88 / React 19.3, with existing speech API retained. Native iOS minimum now **16.4** |
| Speech baseline mismatch | Registry `sdk-53` tag points to **2.1.5**, `sdk-54` to **3.1.3** | Installed old README/peers cannot prove SDK 54 compatibility, much less 57. No baseline fix is made here | Follow version-specific migration notes; do not carry 2.1.5 forward on the strength of `*` |
| RevenueCat | **9.15.2**; RN ≥0.73; CocoaPods `PurchasesHybridCommon` **17.55.1**, Swift 5.7, pod iOS 13.0 | Candidate **11.1.1** supports RN ≥**0.80**, retains CocoaPods; native hybrid common **20.16.0** | **11.1.1 is the conservative CocoaPods candidate**, not a verified FRAME build. Review skipped-major behavior and every used API/type against its exact release |
| RevenueCat “latest” trap | Do not resolve blindly | **12.1.0** requires RN ≥**0.88**, so not a 57 bridge candidate | Latest docs favor SPM; Expo SPM remains preview and common libraries including Router lack support. Do **not** switch to 12/SPM to chase latest. Vendor recommends SDK 11 for Expo CocoaPods [S7] |
| Reanimated / Worklets | **4.1.7 / 0.5.1**; installed Reanimated peers RN **0.78–0.82** | Sample selects **4.5.1 / 0.10.1** | Sample selects **4.7.1 / 0.13.0**. Current 4.1.7 peer range excludes both target RN lines; update together through Expo alignment, not an old Worklets pin |
| WebView / keyboard | **13.15.0 / 1.18.5** | Sample **13.16.1 / 1.21.9** | Sample **14.0.1 / 1.22.7**; preserve WKWebView and keyboard behavior; broad peers alone are insufficient |
| Screens / safe areas / gestures | **4.16.0 / 5.6.2 / 2.28.0** | Sample **~4.26.0 / ~5.7.0 / ~2.32.0** | Sample **~4.30.1 / ~5.11.1 / ~3.3.0**; exercise navigation, insets, gestures, and updated color/ref types |
| Expo modules | Existing SDK 54 versions | Sample: picker **~57.0.14**, manipulator **~57.0.14**, notifications **~57.0.15**, SecureStore **~57.0.2**, Router **~57.0.17** | Sample: picker **~58.0.10**, manipulator **~58.0.16**, notifications **~58.1.9**, SecureStore **~58.0.3**, Router **~58.0.32** |
| Speech output / video / GL | Existing SDK 54 versions | Sample **~57.0.2 / ~57.0.3 / ~57.0.2** | Sample **~58.0.4 / ~58.0.14 / ~58.0.4**; retain actual consumers and animation/GL checks |

Neither speech recognition nor RevenueCat appears in the sampled Expo bundled-native-module maps. That absence alone is not the compatibility verdict; their installed docs and vendor native-build/preview-mode guidance establish the important limitations.

**Used API spot-check:** Exact RevenueCat **11.1.1** published declarations retain `STOREKIT_VERSION`, the configuration's StoreKit choice, `getProducts`, `getStorefront`, `purchaseStoreProduct`, `restorePurchases`, `logIn`/`logOut`, and trial eligibility APIs. Exact speech **58.1.2** declarations retain permission requests and interim/non-continuous recognition options. This supports the candidate direction but does not establish that the whole application typechecks or native code compiles. RevenueCat's v12 migration explicitly says its Apple dependencies are no longer published to CocoaPods and requires RN ≥0.88 / Expo ≥58; this is an integration change, not a safe automatic major-version bump. [S3, S7]

**Runtime and build-tool requirements:** Versioned Expo reference tables list Node **22.13.x minimum**, iOS **16.4+**, and Xcode **26.4+** as a general minimum for SDK 57/58. Expo 58.0.26's exact Node engine is `^22.13.0 || ^24.3.0 || ^26.0.0 || >=27.0.0`; the current local Node satisfies it. This is distinct from **compiling with Xcode 27 / iOS 27 SDK to address Apple's notice**. Expo 58 defaults to the scene lifecycle required by iOS 27. Expo 57's optional scene support from 57.0.23 does not authorize an alternate final target or build. Obtain the actual Launch image/runtime/SDK evidence; do not infer it from local Node or Expo's general minimum table. [S1, S2, S10]

**CocoaPods/Xcode 27 issue:** RevenueCat documents that Xcode 27 rejects low pod/resource-bundle deployment targets even when the app target is higher. Its guidance says Expo SDK 57 tooling already includes the equivalent adjustment with **expo-modules-autolinking ≥57.0.6**. Verify the exact resolved bridge/target autolinking version and generated remote target settings. Do not promise a manual Podfile hook, add a plugin, or switch package managers under this scope. If Launch cannot apply the supported adjustment, stop. [S8]

**Release-age/security policy:** At the sample time, the UTC cutoff was approximately **2026-12-03 10:00 UTC**. Exact publications: speech 57.1.1 **2026-10-08 21:28:48.093Z**, speech 58.1.2 **2026-12-03 00:39:59.234Z**, RevenueCat 11.1.1 **2026-11-30 17:14:54.284Z**, RevenueCat 12.1.0 **2026-12-01 17:28:08.474Z**, Expo 57.0.17 **2026-08-26 20:02:58.891Z**, Expo 58.0.26 **2026-11-17 12:01:34.759Z**. These samples had aged at least 24 hours; this is **not** a full transitive-resolution age/security pass. Recalculate at execution. Keep online checks, lockfile integrity, peer checks, current security policies and build allowlists. Do not use canaries, force flags, new exclusions, relaxed age limits, registry switching, SPM previews, Worklets bundle mode, or Rust transforms as escape routes.

## 5. Validation layers and current evidence status

| Layer | What it can establish | What it cannot establish | Status in this assessment |
|---|---|---|---|
| Read-only repository / vendor research | Active consumers, exact installed resolutions, stated requirements and restrictions | Native compile or actual phone behavior | Performed; findings above |
| Local automated checks | Types, pure logic, dependency alignment diagnostics, iOS/Android JS exports, web regression checks | Code signing, native linking, StoreKit/APNs or device speech | Existing five-error typecheck baseline supplied; subsequent completion test commands failed (Section 10); no target-SDK passes |
| Stock Expo Go | Compatible client can exercise a supported UI/module subset | Custom speech; real purchases/restore; FRAME's independently signed APNs identity/remote delivery | Not performed. Whole-app launch may fail on static speech import; do not remove/gate it just to obtain a pass |
| Launch remote native compilation | Exact source + locked dependencies compile/sign with recorded Xcode/SDK and native modules | Actual permission, recognition, purchase, upload, notification, WKWebView success | Not performed; exact-package support unresolved; requires separate authorization |
| Physical iPhone / TestFlight | Installed candidate's real speech, StoreKit sandbox, APNs behavior, persisted data and in-place update | Untested devices/OSes, production payment history, future App Store approval | Not performed; all native acceptance cases remain unverified |
| Public release / Apple's warning | Correct-SDK binary processed by Apple; later release requires separate decision | Cannot be inferred from any earlier row | No new upload/release; warning not resolved |

Expo notifications documentation specifically excludes Android remote push from Expo Go from SDK 53; do not generalize that Android-specific statement into a claim about every iOS API. Replit's upload/TestFlight docs distinguish shared preview from the installed app needed to validate push and IAP. Even any preview notification success would not validate FRAME's bundle ID, APNs entitlement and credential linkage. [S5, S6, S9]

For any future evidence record, include source revision, resolved package versions, environment category, device model/iOS, build identifier, exact scenario and observed result; label **passed / failed / not performed** separately. Exclude JWTs, raw push tokens, credentials, user details, purchase receipts and full environment dumps.

## 6. Unresolved Launch and workflow questions — prerequisites, not assumptions

Official Replit docs establish Launch building/signing/uploading and TestFlight testing, but do **not** establish these exact third-party library/SDK combinations. Two documentation searches on the assessment date found no exact SDK 57/58 speech/plugin/SPM compatibility guarantee. [S5, S6, S11]

Obtain a documented answer from the platform's supported workflow owner before authorizing dependent work. Provide package names/versions and static plugin configuration only, without secrets:

1. **Execution eligibility:** What explicitly supported upgrade procedure permits preserving FRAME's custom speech module, real RevenueCat IAP and remote push across 54→57→58, given the current Expo Go-only stop? It must supersede or reconcile that restriction, not merely state that native builds exist. User approval alone does not establish platform support.
2. **Native integration:** Does Launch support speech **57.1.1 / 58.1.2** with their static permission plugin, RevenueCat **11.1.1** with CocoaPods, and the target WebView/keyboard/Reanimated/Worklets? Ask for a supported compatibility statement and, later with explicit build approval, exact build logs. General RevenueCat integration availability is insufficient.
3. **Remote runtime and archive:** Which Node/pnpm/Xcode image and iOS SDK does Launch actually use for each phase? Does it honor the workspace root lockfile, install the shared packages and required app devDependencies, run needed build scripts, and retain the pod deployment-target adjustment? Expo 58 alone does not prove an iOS 27 SDK archive.
4. **Identity, configuration, and push:** How are the existing app, EAS project ID, APNs signing entitlement/credentials and required public build environment names preserved? Confirm existing app selection, not creation of a new bundle ID/listing. No secrets should be copied into this report.
5. **Source provenance / profiles:** The Expo workflow guidance says Launch uses the published source checkpoint and does not use project `eas.json` as its configuration source. Establish actual input provenance without publishing now; preserve the file until its separate consumer is resolved. Existing profile strings are not proof of injected values or hooks executing remotely.
6. **Distribution boundary:** After compatibility and workflow resolution, can the user explicitly approve a Launch upload for TestFlight validation without changing the live App Store release? Record that build/upload and App Store release are separate approvals. Do not start either here.

If answers require unsupported custom development clients, EAS commands, local native generation, identity replacement or a preview-only substitution, the answer is **NO-GO**, not permission to proceed around the restriction.

## 7. Conditional implementation sequence and recovery

**Everything below is a future sequence, not authorization or a ready-to-run upgrade task.** Resolve Section 6 first, then obtain an implementation task that embeds the newly supported procedure and exact helper/package evidence. Until then do not execute installation commands, even manager-only changes.

### Phase A — preserve recovery and establish the real SDK 54 baseline

1. Record a pre-change checkpoint including manifests, root catalog/lockfile, all app source/config/scripts, and pre-existing user edits. Keep recovery outside all app/publishing payloads; do not commit a duplicate old app. Record a selective recovery method that preserves concurrent user edits.
2. Follow `.local/skills/expo/references/app-standard.md` on the actual app/install roots. Its manager-only work comes before framework changes; explicitly resolve the absent root pnpm declaration using the existing **10.26.1** manager only when authorized. Do not apply SDK 58 conversion criteria early to bypass the SDK 54 native-module stop.
3. Capture baseline checks once. Separate the five known permission-type failures from new findings. Repair them only under explicit implementation scope, without casts that hide platform permission semantics. Check applicable auth/session, purchases/price, image preparation, push/reminder and WebView/navigation tests.
4. Preserve the existing public domain/key environment *names and provisioning*, live backend/database, JWT storage keys, bundle ID, scheme, products/entitlements, version and scripts. Do not inspect/export secret values. Resolve baseline speech-version compatibility as its own known issue before treating old behavior as a proven native baseline.

### Phase B — SDK 57 bridge, only if the native-preserving procedure permits it

1. Stop only the mobile managed workflow before the dependency batch. The intended route is directly from 54 to a mature **57.0.17 or newer major-57 release**, never 55/56.
2. Use Expo's no-argument `expo install --fix` under pnpm to choose framework/Expo peers; do not copy a scaffold's React/RN matrix. Retain speech with the evidenced major-57 candidate and the supported RevenueCat CocoaPods line. Verify exact APIs and native peers rather than assuming the CLI aligns third-party packages.
3. Resolve shared React/React DOM catalogs deliberately: SDK 57 needs 19.2.3, not 19.1.0. Assess the coach/mockup/shared-library impact or an explicitly supported app-local resolution; verify no duplicate incompatible native React. Do not silently rewrite the whole workspace catalog.
4. Verify New Architecture, deployment minimum ≥16.4, compatible Reanimated/Worklets, WebView, keyboard, screens and gesture versions; remove obsolete architecture configuration only as required by the approved procedure. Keep static app config, real native features and existing permission/plugin intent.
5. Obtain the exact `create-launch` helper from the permitted SDK reference, confirm publication/age and lockfile resolution, and preserve all existing dev-script environment/flags when adding guarded managed login. Do not invent a helper version in this blocked assessment. Resolve stock-client availability before any Go subset test; do not substitute a custom client.
6. Run post-alignment diagnostics through the standard before startup. Review all output, including network failures and recommendations; reuse valid results. Pass relevant type/tests and iOS/Android JS exports, plus existing web support. If preservation or native support is unresolved, stop at the gate rather than advancing on exports alone.

### Phase C — SDK 58 target, after the bridge is eligible and verified

1. Reuse the unchanged verified bridge evidence, then apply the approved Expo 58 alignment batch. **58.0.26** is the release-specific research sample, not an authorization to pin it; revalidate supported patch, age, security and exact peer set at execution.
2. React/DOM need 19.3.0 in the sample; handle shared workspace impact explicitly. Keep the CocoaPods candidate unless a separately supported production integration is established; do not adopt RevenueCat 12/SPM merely because it meets RN 0.88.
3. Apply only relevant source migrations: Router Stack/Tabs/navigation and color/ref types; notification permission/result APIs without losing opt-ins/schedules; picker/manipulator, speech event API, SecureStore and WebView behavior; animation and GL compatibility. The app already uses `expo-video`, not an active `expo-av` analysis engine—do not invent an AV rewrite.
4. Preserve `/mobile/` routing, existing static web deployment, and API endpoints. SDK 58 changes Router's web output/async-route defaults; explicitly retain the supported static behavior and check serving/auth/deep links. Do not blindly enable API-route/server mode from a generic example.
5. Run the changed-input diagnostics and relevant checks below. Restart the mobile workflow once after the completed batch and inspect logs/manifest. This remains separate from native verification.

### Phase D — separately approved Launch compilation and installed-phone verification

Only after Section 6 is resolved and the user separately authorizes the external build/upload step, use the supported user-controlled Launch route. Record exact source provenance, runtime, Xcode/iOS SDK, locked modules, pod target settings, signing/app identity and successful compilation. A new build identifier, if required for upload, needs its own approval; this assessment preserves existing versioning.

Then exercise **all** capability acceptance cases in Section 3 on a physical iPhone, including in-place update and account isolation. Record sandbox StoreKit separately from production, and actual remote notification display/taps separately from accepted Expo tickets. Check iOS 27 plus the lowest supported available iOS/device where feasible; explicitly list unavailable combinations. Missing critical native-feature evidence blocks a preservation claim. A successful native compilation is not the acceptance result.

No automatic public submission/release follows. The user retains that decision. Only the actual correctly compiled and Apple-processed binary can establish that the SDK notice has been addressed.

### Future local check set and failure recovery

After authorization, from the workspace root: frozen-lockfile installation using the verified manager, `pnpm --filter @workspace/frame-mobile run typecheck`, existing targeted mobile tests with `pnpm exec vitest run artifacts/frame-mobile/__tests__`, and affected API tests. From the app: iOS/Android JavaScript exports with `pnpm exec expo export --platform ios` and `--platform android`, plus the existing web build and smoke checks where affected. The installed doctor is run only in its allowed upgrade assessment phases; it is not a read-only planning command. Keep command/exit-status records, not anticipated passes.

On a failure, diagnose compatibility versus network versus release-age rejection. For a confirmed age rejection record package, required range, publication UTC time, configured age and cutoff. Try only a mature compatible release within the selected SDK major and its minimum floors, verified against that exact Expo patch's requirements and peers. If age is the sole blocker, earliest retry is the latest blocked publication plus **1,440 minutes**; report an exact timezone-labeled time. No bypass/allowlist or feature removal.

If no compatible set or supported native-preserving procedure exists, stop. Restore only upgrade-owned source/config/manifests/lockfile/scripts/manager declaration and additions/deletions from the verified pre-change recovery, preserving user work. With separate execution permission, reinstall the restored lockfile using the original pnpm, restart only the changed workflow, and compare versions/diff/baseline checks. A restored baseline with its known errors is recovery, not a clean upgrade. Never reset a database, revoke credentials, uninstall the athlete's app to fake persistence, or remove a store build as rollback. Code recovery cannot undo an external upload or App Store release.

## 8. Go/no-go checklist

Implementation may begin **only** when all prerequisites are true:

- [ ] A supported native-preserving procedure explicitly resolves the stock-Expo-Go-only restriction for both bridge and target.
- [ ] Exact third-party modules/plugins and Launch's CocoaPods/autolinking/runtime behavior have adequate documented support.
- [ ] Recovery, dependency-age/security policies, app identity/data/config preservation and shared React impact are addressed in the authorized execution plan.
- [ ] Baseline failures and speech-version mismatch have explicit dispositions, not claimed passes.

Claim native preservation / readiness **only later**, after:

- [ ] Required local checks pass with any remaining findings disclosed, not hidden.
- [ ] A separately authorized Launch binary is compiled with the actual required SDK and correct identity/provisioning.
- [ ] Speech, real purchase/restore, remote registration/display/taps, uploads, real video analysis, in-place login/data retention and user isolation pass on the installed iPhone candidate.
- [ ] Unavailable checks are listed as unverified; no critical preservation check is replaced by an Expo Go/mock/export result.

**Current outcome:** The report is delivered; all implementation-start checkboxes remain open. Dependencies, app, identity, login/data, production settings and live App Store release remain unchanged. The earlier SDK upgrade remains blocked and Apple's warning remains unresolved.

The initial planning-task completion attempt was blocked by configured checks (Section 10). The subsequently authorized test/build repairs and verification are recorded in Section 11. That completion gate is separate from the native-workflow implementation block, which remains unresolved.

## 9. Source register

External pages/metadata were consulted on **2026-12-04**. Mutable vendor pages and tags must be rechecked before execution; release-specific URLs below preserve the sampled version context.

- **S1 — Expo SDK 57 release:** <https://expo.dev/changelog/sdk-57>; RN/React, Hermes/Worklets fix floors, scene lifecycle and Expo Go availability notes.
- **S2 — Expo SDK 58 release:** <https://expo.dev/changelog/sdk-58>; iOS 27 scenes, RN 0.88, CocoaPods default versus experimental SPM, Go availability and Router changes. Router migration: <https://docs.expo.dev/router/migrate/sdk-57-to-58/>.
- **S3 — Installed speech documentation:** `artifacts/frame-mobile/node_modules/expo-speech-recognition/{package.json,README.md,ios/ExpoSpeechRecognition.podspec}` (2.1.5). Maintainer guidance: <https://github.com/jamsch/expo-speech-recognition>; changelog <https://raw.githubusercontent.com/jamsch/expo-speech-recognition/main/CHANGELOG.md>. Exact candidates: <https://unpkg.com/expo-speech-recognition@57.1.1/package.json>, <https://unpkg.com/expo-speech-recognition@58.1.2/ios/ExpoSpeechRecognition.podspec>, <https://unpkg.com/expo-speech-recognition@58.1.2/build/ExpoSpeechRecognitionModule.types.d.ts>.
- **S4 — Installed RevenueCat documentation:** `artifacts/frame-mobile/node_modules/react-native-purchases/{package.json,README.md,RNPurchases.podspec}` (9.15.2). Expo guide: <https://www.revenuecat.com/docs/getting-started/installation/expo>; Preview API Mode and native testing distinction.
- **S5 — Replit Launch upload:** <https://docs.replit.com/build/mobile-upload-ios> (also fetched as `.md`); compilation/signing/upload, existing app identity, and upload versus public release.
- **S6 — Replit TestFlight:** <https://docs.replit.com/build/mobile-testflight> (also fetched as `.md`); real installed-app testing for push/IAP.
- **S7 — RevenueCat native integration:** <https://www.revenuecat.com/docs/getting-started/installation/reactnative>; <https://www.revenuecat.com/docs/sdk-guides/react-native-cocoapods-to-spm-migration>; SDK 11 recommendation for Expo CocoaPods, SPM preview restrictions. Exact SDK 11 files: <https://unpkg.com/react-native-purchases@11.1.1/package.json>, <https://unpkg.com/react-native-purchases@11.1.1/RNPurchases.podspec>, <https://unpkg.com/react-native-purchases@11.1.1/dist/purchases.d.ts>. Migrations: <https://github.com/RevenueCat/react-native-purchases/blob/main/migrations/v11-MIGRATION.md>, <https://github.com/RevenueCat/react-native-purchases/blob/main/migrations/v12-MIGRATION.md>.
- **S8 — RevenueCat Xcode 27 deployment targets:** <https://www.revenuecat.com/docs/known-store-issues/xcode-27/cocoapods-deployment-target-error>; pod/resource-bundle issue and Expo 57 autolinking floor.
- **S9 — Expo notification reference:** <https://docs.expo.dev/versions/v58.0.0/sdk/notifications/>; permissions, project ID, APNs configuration, listener behavior, Android Go limitation.
- **S10 — Exact framework matrices:** <https://unpkg.com/expo@57.0.17/bundledNativeModules.json>, <https://unpkg.com/expo@58.0.26/bundledNativeModules.json>; platform/runtime tables <https://docs.expo.dev/versions/v57.0.0/> and <https://docs.expo.dev/versions/v58.0.0/>.
- **S11 — Replit platform search:** official documentation search for Launch third-party native modules, SDK 57/58, speech, RevenueCat 11/12 and CocoaPods/SPM returned general mobile/upload/monetization guidance, not exact-library guarantees. General reference: <https://docs.replit.com/features/artifact-types/building-mobile-apps>. Absence of a guarantee is an unresolved support question, not proof that Launch cannot build them.
- **S12 — Registry metadata:** <https://registry.npmjs.org/expo>, <https://registry.npmjs.org/expo-speech-recognition>, <https://registry.npmjs.org/react-native-purchases>; exact release versions, publication timestamps, tags and peer/engine declarations, read without installing packages.
- **S13 — Governing local procedure inspected:** `.local/skills/expo/references/upgrading-expo.md`, `upgrading-expo/sdk58.md`, `app-standard.md`, `upgrading-expo/sdk-57-modules.md`, `upgrading-expo/sdk-57-runtime.md`. Their native/Expo-Go stops remain in force. This report explains the resulting block rather than silently rewriting those restrictions.

## 10. Initial completion-check failures

After the document was written, the configured completion checks ran on **2026-12-04 around 10:04 UTC**:

| Check | Observed result |
|---|---|
| Documentation diff/scope checks | Passed: no whitespace errors; required report sections present; tracked changes limited to this report and durable preservation guidance |
| Completion code review | Passed |
| `pnpm test` | Failed, exit 1: **5 test files failed / 123 passed; 23 tests failed / 1421 passed** |
| `pnpm run test:api-server` | Failed, exit 1: **5 test files failed / 53 passed; 22 tests failed / 796 passed** |
| `pnpm run test:coach-smoke` | Failed, exit 1: timed out waiting for its isolated API health endpoint; last HTTP result `000`; no browser acceptance pass |

The database suites report failures in coach-chat disconnect/idempotency, push token uniqueness, junior permissions/logging/invites and related assertions; the full suite also reports a mail transport failure. These are observed validation failures on unchanged application/dependency inputs, **not established SDK-upgrade regressions**. Their root causes have not been diagnosed by this documentation-only task. The two overlapping test commands began at the same time; database-fixture interference is a possibility, not a confirmed diagnosis.

These failures were not skipped or relabeled as passes. The initial assessment did not authorize unrelated repairs; the user subsequently approved the focused investigation described below. No database reset, production-setting change, SDK change, Expo Go, native compilation, TestFlight or Apple-warning resolution pass resulted from these checks.

## 11. User-approved completion-check repairs

The investigation established four test/build issues without changing application feature behavior:

- **Mail isolation:** Vitest inherited the workspace's configured SMTP host and sender. Invitation tests attempted network email and timed out after partial state changes, causing dependent junior-suite failures; the default-sender test also inherited a non-default sender. Test-only configuration now starts with no SMTP host or sender override. Injected-transport tests still verify sending, and an additional test verifies an explicitly configured sender. Production SMTP configuration is untouched.
- **Concurrent push fixtures:** Full-suite and API-only validation can overlap against the same development test database. Fixed fake push tokens collided or moved between runs. Each invocation now generates its own unique fake tokens, preserving the ownership/registration/deletion assertions and existing fixture cleanup.
- **Chat persistence timing:** The chat endpoint intentionally emits its final SSE event before saving the completed reply and deleting the partial. The test's “one assistant row” wait was already true for the old partial. It now waits for exactly one assistant bearing the completed turn's client message ID before asserting the final rows. No application persistence semantics were changed.
- **Smoke dependency resolution:** The isolated API output under `/tmp` could not resolve external `nodemailer` by walking parent directories. Custom-output builds now link to the artifact's installed dependencies. Normal build output, package versions, application routes and mail behavior remain unchanged.

The focused rerun of all five originally failing files passed: **5 files, 97 tests**, including the added sender-override regression. The managed API workflow was restarted after the build-tooling change and reached its listening state without startup errors. The unchanged SDK 54 mobile application was not rebuilt or upgraded.

The subsequent full retry confirmed the original mail/chat/junior failures were resolved and the smoke server could start; completion review passed again. It exposed three additional test issues:

- The push job test scanned every athlete and repeatedly created inbox entries/claims outside its own fixtures. Under concurrent validation it exceeded the five-second test timeout. Its job input now uses fixture-scoped database reads while retaining real inbox/claim/token persistence; the existing real `listUsers` context test remains. The revised push file passed **all 5 tests** in a focused run.
- The browser free-tier smoke assertion assumed one free analysis, while the application now allows **two**. The test now seeds the exported `FREE_ANALYSIS_LIMIT` before expecting HTTP 402, with no entitlement-rule change.
- The video smoke test rejected the current “couldn't get a reliable body lock” message even though it is the expected sampled-video rejection for its synthetic no-person fixture. It now recognizes that specific message alongside the prior wording; it still requires a bounded terminal result and evidence of sampling rather than treating any error as success.

Full configured validation is retried through the task's completion checks, which remain the authoritative record of that attempt. These local checks cannot change the native-upgrade **NO-GO** decision or establish iPhone/StoreKit/APNs/Apple SDK acceptance.

## 12. Re-check after Apple build 104 notice

On **2026-12-06**, the user supplied Apple's delivery notice for **version 1.6, build 104**. It says delivery succeeded and repeats ITMS-90725: the binary used the **iOS 26 SDK**; the stated iOS 27 SDK requirement begins in April 2027. This is not a rejected upload or a new application runtime error. The warning remains unresolved for a future delivery.

The current official Replit documentation search covered Expo Launch, custom native modules, App Store upload and TestFlight:

- Replit's docs say development previews use Expo Go and that a module outside Expo Go may require a development build; they also say EAS CLI and EAS Build are unsupported on Replit.
- Replit's Launch documentation confirms it builds, signs and uploads iOS apps, but the docs do not identify the Xcode/iOS SDK image used or establish compatibility for FRAME's exact speech-recognition, RevenueCat CocoaPods and push configuration.
- The docs therefore do **not** answer the Section 6 execution-eligibility or exact-package-support questions. The documentation-only check cannot supply the external supported-workflow decision required by the implementation gate.
- Replit's status page reported no active incidents during this check; that does not establish the Launch toolchain version or resolve the compatibility questions.

**Decision remains NO-GO.** No app, dependency, version, credential, build, or store submission was changed or started. Do not claim the Apple warning is fixed until a future binary is verified to have been compiled with the required SDK and processed by Apple. The next required evidence is an explicit supported native-preserving procedure and exact Launch toolchain/package compatibility confirmation; until then the SDK upgrade remains blocked.
