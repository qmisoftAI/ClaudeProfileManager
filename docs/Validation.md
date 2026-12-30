# Validation record — 2026-12-30

## Process tree, preparation wizard, settings preview and readiness follow-up

The latest build passed 24 compiled tests: 23 passed, 1 skipped for restricted link creation, 0 failures. Renderer/UI-harness JavaScript syntax checks and the Windows collector's PowerShell parse check passed. `git diff --check` passed with normal LF/CRLF notices. Coverage now includes descendants and labelled parent context, identity-bound aliases, cyclic/missing parents, ancestor-preserving filters, validated security summaries, nonfatal readiness gates/overrides and restricted JSON preview/redaction. The settings integration fixture verifies unchanged bytes and missing, invalid and oversized inputs.

The first-start checks remain independent of successful Claude discovery. Readiness failures are shown, not intentionally fatal to startup. The recorded Electron baseline flags the still-installed 40.10.6 dependency; a user override is scoped to the app run and does not resolve that security finding. Account verification, real sandbox enforcement, isolated launches, Playwright integration and rule synchronization are not implemented. The wizard records preferences only.

The hidden Electron harness has been updated for the tree, alias editing, preparation wizard, remembered security summary and stale observations. Its last execution attempt exited before the harness ran; no acceptance pass for these new flows is claimed. Native interaction testing remains necessary. The user's supplied screenshot demonstrates the preceding overview rendered in their Windows environment; it does not validate the subsequent tree, wizard or startup flows.

The requested screenshot could not be copied through the attachment service because it reported an unavailable Work workspace. No broken image reference was inserted. The proposed local asset path is docs/images/sessions-overview.webp, pending the actual file. Git staging/commit is subject to the session's .git write restriction; report the actual command outcome rather than assuming a commit was created.

RulesSharing.md records official-source research and the recommendation for opt-in pinned rule copies, not a synchronization implementation. SecurityWizard.md separates preference, enforcement and environment-verification states and records Playwright/browser-state isolation limitations.

## Live session overview follow-up

The home UI now provides read-only process observations, explicit local drafts, active highlighting, keyboard selection, search/filters and unavailable account-limit fields. The user selected this read-only scope; no isolation launcher was enabled.

`npm test` successfully compiled the application and ran 16 tests: 15 passed, 1 skipped because link creation is not permitted, 0 failures. `npm run check` also passed. JavaScript syntax checks passed for the renderer and UI harness. New tests cover parent exclusion, failed versus empty observation, PID/start-time continuity, unknown timestamps, draft restoration/validation, no artificial row cap and filtering without mutating peers.

`npm run test:ui` compiled successfully but the installed Electron executable exited with code 1 before the acceptance harness ran, with no useful runtime diagnostic output. No UI acceptance pass or screenshot is claimed. Native visual review, keyboard/focus review and dialog/persistence acceptance remain pending on a host that can start Electron. The isolated test harness is available at tools/ui-smoke.cjs and does not launch Claude.

The installed dependency is still Electron 40.10.6. The user's audit report identified high-severity advisories and proposed 45.8.3. That upgrade has not been installed or validated; the renderer changes do not resolve the dependency finding. This is a known release blocker.

Repository documentation and future commit/PR text default to English. The CRA document was translated while preserving its source-review record. The original concept is retained as a historical specification.

## Follow-up after user dependency installation

The user successfully ran npm install and supplied the resulting audit/script warnings. A package-lock.json and local dependencies are now present, including Electron 40.10.6 and TypeScript 5.9.3. TypeScript `--noEmit` passed. `npm test` successfully compiled the application, copied bundled assets and ran the compiled tests: 6 passed, 1 skipped for unavailable link creation, 0 failed. These results supersede the earlier dependency/build blocker below.

The Electron binary, path.txt and matching dist/version are present despite the user's warning about the unapproved postinstall. This observation alone does not establish graphical startup or script approval policy.

The user reported one high-severity audit finding. The agent's audit retry still failed with ENOTFOUND for registry.npmjs.org, so the exact advisory and appropriate upgrade remain unresolved. No forced audit fix or speculative dependency upgrade was applied. Obtain the user's `npm audit` output before choosing a remediation. Graphical UI validation remains pending.

## Executed

- Read the existing concept and user decisions; original concept preserved.
- Source tests ran with the installed Node 24.22.2 using the source loader: 7 tests, 6 passed, 1 explicitly skipped because junction creation was not permitted, 0 failures.
- The Windows metadata script was parsed and executed in the host PowerShell session without a parse error.
- Shared CLI collection executed successfully and returned a schema-versioned sanitized report, warnings and partial-collection limitations.
- `git diff --check` passed (Git emitted its normal LF/CRLF conversion notice).

## Local findings

Passive collection in the host shell found a Code executable at `<HOME>\.local\bin\claude.exe` with file product version `2.1.319.0`. Installer origin is unknown. This was a file metadata read, not `claude --version`.

Known runtime directories reported Microsoft.NETCore.App, Microsoft.AspNetCore.App and Microsoft.WindowsDesktop.App versions 10.0.16 and 11.0.1. Multiple architecture roots can expose the same versions; output now deduplicates them.

CIM process enumeration and Appx discovery were inaccessible in this restricted session. Therefore no conclusion about running Claude processes or packaged Desktop installation is justified.

The CLI observed default Code configuration, settings, global metadata and `.credentials.json` existence, without reading contents. The checked roaming Desktop configuration path and current project's `.mcp.json` were absent. This does not establish authentication state, active MCP configuration or Desktop absence. The allowlisted environment variables were absent from the collector process; persistent user/machine environment and other process environments were not inspected.

The fixed Windows PowerShell child process rejected the script with an AuthorizationManager error in this environment. No execution policy was changed or bypassed. The collector reports this as partial Windows metadata. Standard PowerShell 7 is used when installed at its standard Program Files path; this host only exposes an application-bundled PowerShell, which the app intentionally does not depend on. The host-shell script observation above and child-process failure are distinct observations.

## Blocked / not executed

`npm install` failed to resolve registry.npmjs.org (ENOTFOUND). The operation was stopped after repeated DNS failures. No dependency lockfile was produced. Consequently TypeScript compiler checks, compiled tests, Electron startup/UI acceptance, and distributable builds could not be verified. Source stripping tests do not replace TypeScript type checking. Repeat `npm install`, `npm test`, `npm run check` and `npm start` with working npm access.

No native Linux/macOS test, authentication-isolation experiment, login/logout, session start or third-party mutation was performed. The linked-path test remains an explicit validation gap until run on a host permitting link fixtures.
