# Test plan

## Session overview

Additional coverage now includes non-Claude descendants and parent-context labelling, alias persistence without PID reuse, cycles/missing parents, search ancestor retention, security-preference validation, unavailable account verification, bounded/sanitized JSON previews, and nonfatal readiness failures with explicit overrides. Native acceptance must test startup errors/override reset, wizard step validation and remembered summary, alias editing, left/right tree navigation, settings picker cancellation/errors and persistence failures. None of these tests is an account-isolation test.

`npm test` also covers live snapshot projection, parent exclusion, empty versus failed observations, selection continuity across PID reuse/unknown timestamps, draft restoration, bounded field validation, no arbitrary row cap, filtering and nonmutation of other rows. `npm run test:ui` exercises the sandboxed renderer in an isolated hidden Electron window with synthetic process fixtures: active highlight, unchanged Running peers, new draft creation, search and stale-status badges. No production process is launched or controlled. Run this on each target platform; an executable that cannot start in the restricted environment is an unresolved UI validation gap, not a passing acceptance result.

Run `npm test` for TypeScript compilation and automated tests. Tests cover fixed-schema export, home/email/common-token redaction, authentication-environment risk reporting, unknown authentication status, readable report completeness, missing-file handling, and refusal to traverse a linked configuration ancestor. Temporary fixtures stay inside the project and are removed after the test. A link test explicitly skips if the OS denies link creation.

Run `npm run check` for a separate type check. Run `node dist/cli.js --json` for a local read-only collection. Verify unavailable metadata is shown as partial, no secret values are present, versions remain unknown when resources are absent, and detected process parents are not represented as managed sessions. Do not execute discovered Claude binaries as part of this test.

Desktop acceptance: `npm start`; run diagnostics; verify loading/disabled states, keyboard focus, readable risks, and both export formats. Confirm exports appear only in project `reports/`; no login window or Claude instance should appear. Verify new-window/navigation requests and remote requests are blocked. Repeat natively on Linux/macOS before claiming platform validation.

Failure cases: denied CIM/Appx, no Claude installation, multiple PATH candidates, unavailable/linked config directory, malformed metadata, no file version, permission-denied export, linked reports directory, and duplicate concurrent scan requests. Diagnostics should remain partial or fail without production writes.

## Later phase 2 gate (not executed)

Obtain explicit user approval for a separate prototype. Record baseline application health without reading/copying tokens. Use one fresh profile, a separate empty test work directory and child-only environment. Test official login, account identity via supported status mechanism, parallel existing-session health, logout confined to the test profile, inherited provider settings and restart behavior. Stop on any cross-profile effect.

Rollback: close only positively identified prototype processes after user action; remove only manager-owned test data through a verified path guard; leave production credentials/configuration untouched. A baseline copy of credentials is not an acceptable rollback. Phase 3 Desktop requires an independent test and rollback plan.
