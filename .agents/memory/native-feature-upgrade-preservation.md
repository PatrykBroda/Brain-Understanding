---
name: Native feature preservation during upgrades
description: User-approved preservation requirement for FRAME mobile framework upgrades.
---

FRAME upgrades must preserve native features, including voice input, real in-app purchases, and push notifications.

**Why:** On 2026-12-04 the user explicitly chose to revise the SDK upgrade plan while preserving native features, rather than remove functionality to meet an Expo Go-only workflow.

**How to apply:** Check required native capabilities before proposing an SDK migration. Do not remove features or substitute mocks to pass preview checks. Report Expo Go, JavaScript exports, native compilation, and installed-iPhone validation separately. If the permitted upgrade workflow cannot preserve a capability, resolve the supported path before changing dependencies.
