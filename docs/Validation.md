# Validation record — 2026-12-30

## Sign-in and start of Claude Code on Linux, 2026-12-31

Run in a Linux container with Node 22, Electron 45.8.3, `xterm` on a virtual display and Claude Code 2.1.358:

- `npm run check` passed. `npm test`: 122 tests, 122 passed. `npm run test:ui` steps passed with synthetic handlers.
- The real Claude Code was opened twice, once with `auth login` and once as a session. Both ran in their own terminal window with their own login folder and without inherited Claude or Anthropic variables. The process id and start time matched the process list. The status command confirmed each folder and reported "not signed in". A session was refused for both.
- The temporary folder was deleted each time.

Not tested: a completed sign-in, two signed-in accounts at once, other Linux terminals, a normal Linux desktop, and anything on macOS.

## Rule sync between accounts, on Windows

Run on Windows with Electron 45.8.3 installed:

- `npm test`: 64 tests, 62 passed, 2 skipped, 0 failed. Both skipped tests use a POSIX script fixture for the sign-in status command.
- The rule sync tests ran on the Windows file system without a skip. They cover refused junctions, nested rule folders, file names that differ only in case, replacing files by rename, rollback of a partly failed sync, undo, and edits made after the preview.
- Two tests are new in this version. Text with hidden characters is marked, noted and starts unticked. Files near the 1 MB limit were planned in under 2 seconds; the test allows 10. Allow rules now always start unticked.
- The tests use generated account ids and invented rules in temporary project folders. None were left behind.
- `npm run test:ui` passed on the version before this one, with synthetic rule handlers. It was not repeated for the later changes to the sync code.

Not tested: rule sync in the running app, real account folders, and files that another program holds open.

## Sign-in before start, on Windows

Run on Windows with Electron 45.8.3. After one shared build, the commands behind `npm test` and `npm run test:ui` were run directly:

- Automated tests: 47 tests, 45 passed, 2 skipped, 0 failed. Both skipped tests use a POSIX script fixture.
- Hidden UI test: passed with synthetic sign-in and start handlers. The `console-message` deprecation warning remains.
- `start-claude.ps1` was run once in `session` mode with `cmd.exe` in place of Claude, a dummy configuration path and the launcher's own arguments and environment filter. Execution policy did not block it. It exited with code 0 in about 0.3 seconds and returned one line that the launcher's pattern accepts. The PID and start time matched the running `cmd.exe`, which was then closed. Whether its console window was visible could not be confirmed, because a terminal host owned the console.

Not tested: `login` mode, `claude auth login`, `claude auth status`, starting Claude Code, and the separation of logins.

## Electron 45.8.3 on Windows

Electron 45.8.3 replaced 40.10.6 through a local `npm install`; only the root manifest and lockfile changed. The package has no install lifecycle script. Its installer was reviewed and run explicitly. The downloaded Windows x64 archive matched the packaged checksum, and the executable reports version 45.8.3.

- `npm run check` passed.
- `npm test`: 44 tests, 43 passed, 1 skipped, 0 failed. The skipped test uses a POSIX script fixture. The settings preview tests with 64-bit file identifiers passed on Windows.
- `npm run test:ui` passed. Electron printed a deprecation warning: the harness still uses the old `console-message` arguments, which a later version will remove.
- `npm audit` reported 0 vulnerabilities.

Starting Claude Code, checking sign-in and the separation of logins were not exercised. This entry supersedes the statements below about Electron 40.10.6 and the release blocker.

## Packaged Desktop configuration and Electron upgrade attempt

The Windows collector now also returns the family names of detected Claude Appx packages. For each valid family name, diagnostics inspect the packaged roaming location separately from `%APPDATA%\Claude`. Only presence is checked; linked paths are still refused. On the author's host, `node dist/cli.js --json` reported the packaged Desktop folder as present, its `claude_desktop_config.json` as missing, and the unpackaged location as missing.

`npm run check` passed. `npm test` ran 28 tests: 28 passed, 0 skipped, 0 failed. The link test ran on this host. New tests cover packaged present, packaged absent, unpackaged, and malformed package family names.

The Electron upgrade to 45.8.3 is **not installed**. `npm install` failed with EBUSY because the running app held files in `node_modules/electron/dist`. npm rolled back; the manifest and lockfile are unchanged, and Electron 40.10.6 remains installed. The release blocker stands.

`npm run test:ui` now starts on this host. It first failed at its running-badge assertion (3 found, 2 expected) because the unscoped `.badge.running` selector also matched the startup dialog's "pass" badge. The badge counts are now scoped to session rows with unchanged expected values, and the test passes on Electron 40.10.6. This covers the synthetic-fixture renderer flows only; it has not been run on 45.8.3 and is not a manual visual, focus or keyboard review.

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
