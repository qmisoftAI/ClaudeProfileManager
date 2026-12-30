# ClaudeProfileManager

A local Electron/TypeScript workspace for observing Claude processes, preparing session/profile drafts and understanding the existing environment. Designed for Windows, Linux and macOS, with platform-specific validation required.

Public, MIT-licensed and developed in the author's spare time without monetisation, with the aim of helping others. [Repository](https://github.com/qmisoftAI/ClaudeProfileManager) · [MIT License](LICENSE) · [Non-binding CRA information](docs/CRA.md).

## Implemented features

| Feature | Current behavior |
|---|---|
| Live process tree | Claude processes, their child processes and deeper descendants, with immediate parent context where available. Unrelated sibling applications are excluded. |
| Process aliases | Save a local human-readable name while retaining executable, PID and reported parent information. Persistent aliases use PID plus start time; unknown-start aliases expire at the next successful observation. |
| Tree navigation | Expand/collapse branches, expand/collapse all, search by alias/executable/PID, and filter Claude processes or subprocesses. Matching descendants retain ancestor context. Arrow keys support navigation. |
| Active selection | Contrasting row, coloured left border and Active badge. Selection does not stop or change other processes, verify an account or focus an external application. |
| Preparation wizard | Name/colour, optional default-folder note, preferred tool access, network preference and final review. Saves local drafts only. |
| Reusable security summary | After completing the wizard, the next creation starts with a summary of saved choices and a Review / change action. Saved choices are not proof of enforcement. |
| Startup checks | Automatic platform, bundled-runtime, recorded Electron baseline, Claude discovery, process-visibility and local-storage checks. Problems are listed without intentionally aborting the app. |
| Explicit readiness overrides | Affected actions are blocked until checks pass or the user acknowledges an override for the current app run. Errors stay visible; rerunning checks clears the override. |
| Account limits and verification | Allowance, reset time and plan/model access remain unavailable/unverified. Verification controls explain why they are disabled when no account/status provider is connected. |
| Selected-folder settings view | Explicit read-only preview of `.claude/settings.json` and `.claude/settings.local.json`, showing only allowlisted values and summary counts. |
| Diagnostics and CLI | Installation candidates, version metadata, process observations, selected path existence, environment-variable presence, risks, and sanitized JSON/text reports. |

This is a **Phase 0/1 foundation**, not a working isolated multi-account launcher. It does not create authenticated profiles, start Claude, perform login/logout, control existing processes or apply sandbox preferences. No artificial row limit is imposed; operating-system and storage resources remain practical limits.

## Quick start

Requires Node.js 22+ and npm for development. All project tools are local dependencies.

```powershell
npm ci
npm test
npm start
```

Use `npm install` when intentionally changing dependencies and updating the root lockfile. If an nvm shim reports no active Node version, select an installed version in your terminal; the app does not change nvm configuration. Review Electron's installation script before approving it if your npm policy blocks lifecycle scripts.

| Command | Purpose |
|---|---|
| `npm run build` | Check repository layout, compile TypeScript and copy UI/collector assets to `dist/` |
| `npm run check` | TypeScript check without output |
| `npm test` | Build and run automated tests |
| `npm run test:ui` | Isolated hidden Electron renderer acceptance test with synthetic fixtures |
| `npm run diagnose` | Build and print a readable diagnostic report |
| `node dist/cli.js --json` | Print sanitized JSON without npm/build banners after a build |
| `npm run check:project` | Check for nested npm projects, workspaces and Git submodules |

## Using the workspace

At first startup, review the environment-check summary. Failure keeps the interface open and diagnostics accessible. An override allows retrying supported actions despite readiness issues; it cannot fix unavailable OS permissions, make storage writable, enable an absent launcher, establish account identity or disable protection of the production environment. The recorded Electron version floor is not a fresh online vulnerability audit.

The home view shows observed process relationships, not verified account or conversation mappings. Several processes may belong to one Claude session. Counters distinguish Claude processes from subprocesses. Refreshes are sequential with an eight-second delay after completion, pausing when the document is hidden or Diagnostics is selected. Failed observations retain previous rows as **Status unknown**. Successful empty observations are shown separately.

Use **New session** or **Ctrl/Cmd+N** to open the preparation wizard. A profile describes an environment/account; a session is a running instance. The current wizard prepares metadata for that later model. A default folder is a note, not a verified process working directory, and choosing a security preference does not apply it to a process.

The wizard offers read-only, scoped development and isolated-debug/Playwright preferences. The last is a planned task mode, not a shipped Playwright integration or a verified isolated environment. The review page shows that no account is connected and no process is launched. Subsequent runs show the saved security summary first.

To inspect settings, choose **Inspect project settings** in a row's details or **Choose project folder** under Diagnostics. The native picker authorizes that folder explicitly. The viewer reads only the two known Claude JSON files, limits their size, refuses linked paths, handles malformed/inaccessible files and never modifies them. Environment values, commands, permission-rule contents and unknown/custom strings are hidden. Displayed values are declarations from those files, not a calculation of effective settings across all configuration layers. Codex TOML files are outside this viewer.

Sessions on the same account share that account's usage allowance. Creating a draft or new conversation does not grant a new quota. Account verification remains unavailable until there is an explicitly linked account and a supported, validated status mechanism. Running processes and credential-file presence are not evidence of a valid login.

## Claude version compatibility evidence

| Product / version | Evidence | What remains unverified |
|---|---|---|
| Claude Code, Windows file version `2.1.319.0` | Detected at `<HOME>/.local/bin/claude.exe` using executable metadata. The CLI was not executed. | Launch behavior, account isolation, status verification and rule loading |
| Other Claude Code versions on Windows | Heuristic process/path discovery is implemented; no tested version range is established. | Native/runtime compatibility and version-dependent features |
| Claude Code on Linux/macOS | Basic adapters implemented; native validation pending. | Runtime behavior, complete discovery and isolation |
| Claude Desktop, any version | Known Windows paths/Appx and limited macOS bundle hints are inspected when accessible. | Independent multi-account isolation; support is not claimed |

Detected does not mean tested or certified. Vendor-documented features and minimum versions are research evidence, not local acceptance results. The [compatibility document](docs/Compatibility.md) and [validation record](docs/Validation.md) describe the limits. No blanket “all Claude versions supported” claim is made.

## Protected environment and security

Existing Claude installations, authentication, settings, MCP configuration and third-party integrations have priority. There is no token copying, global account swapping, automatic logout, production process termination, global environment change or automatic migration. Official clients remain responsible for authentication. The protected default is not an editable draft.

Routine diagnostics inspect metadata only. The optional settings viewer is a separate, explicit, bounded content read with a narrow output allowlist. It does not open credential files or run hooks, helpers or MCP commands. Process aliases and draft preferences are local metadata, not authentication facts.

The renderer is sandboxed with context isolation, no Node integration, restricted IPC, local content policy, blocked navigation and no remote UI. Native operations are confined to main-process services. Readiness overrides acknowledge checks; they do not override filesystem guards or grant process-control capabilities.

Electron data stays in `.runtime/`, compiled output in `dist/`, and requested diagnostic exports in `reports/`. These are ignored by Git. Review exports before sharing: custom paths and process names can still be sensitive even after redaction.

## Dependency and contribution rules

Maintain **one root npm project and lockfile**. No independent nested npm projects, npm workspaces or Git submodules. Install developer tools locally; no global npm installation, update, removal or linking is used for this project. Existing global packages remain untouched. Normal transitive dependencies remain locked and included in project audits.

Use declared npm scripts, not global tools or implicit npx/npm-exec downloads. Review dependency and lifecycle-script changes. Do not apply forced audit updates without assessing the change and validating it. Follow [AGENTS.md](AGENTS.md). Repository documentation, commit messages and PR descriptions default to English.

**Known release blocker:** installed Electron `40.10.6` has the previously reported high-severity audit findings. The proposed `45.8.3` upgrade is not yet installed/validated. Startup checks flag this and block affected actions unless explicitly overridden for the app run. A clean audit or manual override would not prove complete security or CRA conformity.

## Validation and next steps

TypeScript compilation and automated tests cover snapshots, process identity, descendants/ancestor context, aliases, filtering, draft preferences, settings redaction and startup readiness. A link-creation test is explicitly skipped in the restricted environment. The hidden Electron test previously exited before its harness could run; new UI flows still need native acceptance testing. The user's screenshot confirms rendering of the earlier overview in their Windows environment, not acceptance of every new flow.

Next research recommendation: opt-in, version-pinned Markdown rule bundles copied to individual managed profiles, with preview, drift detection and rollback. No rule synchronization is implemented or enabled. See [Rules sharing](docs/RulesSharing.md) and [Security wizard](docs/SecurityWizard.md).

Claude Code isolation requires a separately approved prototype and test/rollback plan. Desktop isolation follows independently. A later MVP can add managed profile storage, official login, session launching, reliable process ownership, tray controls and supported account status after their prerequisites pass.

## Documentation and layout

| Path | Responsibility |
|---|---|
| `src/main.ts`, `src/preload.ts` | Electron lifecycle and narrow native-operation bridge |
| `src/diagnostics.ts`, `src/model.ts`, `src/sanitize.ts` | Metadata collection, typed reports and export projection |
| `src/process-tree.ts`, `src/live-sessions.ts` | Relevant-process selection and observation projection |
| `src/settings-preview.ts`, `src/readiness.ts` | Restricted settings viewer and startup action gating |
| `src/ui/`, `src/tests/`, `tools/` | UI, automated checks and fixed local helper tools |
| `concept.txt` | Original specification, preserved with documented technology overrides |

[Architecture](docs/Architecture.md) · [Security](docs/Security.md) · [Feasibility](docs/Feasibility.md) · [Session UI](docs/SessionUI.md) · [Test plan](docs/TestPlan.md) · [Decision log](docs/DecisionLog.md).

## Licence

[MIT](LICENSE), including its notice requirements and warranty disclaimer. Commercial use by third parties is permitted. The author's own project is provided without monetisation; see the separately documented, legally unreviewed [CRA orientation](docs/CRA.md).
