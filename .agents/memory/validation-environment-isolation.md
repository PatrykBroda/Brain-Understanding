---
name: Validation environment isolation
description: Parallel validation shares the development database and inherits configured workspace mail settings.
---

Treat full-suite and API-only validation as potentially concurrent processes sharing the development database. Synthetic identifiers, especially globally unique push tokens, must belong to each invocation; never clean another run's or a user's records to resolve collisions.

**Why:** Both validation commands can start together. Fixed push-token fixtures let one run reassign the other's token, producing ownership failures as well as uniqueness errors.

**How to apply:** Use per-invocation synthetic identifiers and ownership-scoped cleanup. A single passing isolated run does not prove concurrency safety.

Background-job integration tests must also scope the job's input to their own fixtures, even with a fake network sender.

**Why:** A fake sender does not stop the real job from scanning every athlete, creating inbox entries and claiming events for unrelated accounts. This both changes shared test-database state and makes test duration grow with unrelated data.

**How to apply:** Keep real persistence assertions, but provide fixture-scoped job inputs; test global context composition separately without running the job across everyone.

Tests must not inherit live workspace SMTP behavior. Keep default test mail offline, and exercise transport/sender behavior with explicit fixtures and injected transports.

**Why:** Workspace mail configuration is present during validation. Invitation tests attempted external email and timed out after changing state, causing misleading downstream permission failures; an inherited sender also invalidated a default-sender assertion.

**How to apply:** Keep test environment isolation independent from production mail settings. Do not change real SMTP credentials or production sender behavior to make tests pass.
