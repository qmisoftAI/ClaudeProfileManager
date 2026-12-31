# SmallTeamDesk: multiple Claude Code and Claude Desktop accounts

A free Electron app for small teams and small businesses that use more than one Claude account, for example one for the office and one for development. Today it manages the accounts on one computer. It has no shared team functions yet, and each person needs their own Claude account. It is built for Windows, Linux and macOS. Separate Claude Desktop windows are available on Windows only so far.

| Feature | Windows | Linux | macOS |
|---|---|---|---|
| Account list, activating an account | Yes | Yes | Expected, untested |
| Compare and merge rules, project settings | Yes | Yes | Expected, untested |
| Projects: open in VS Code with account, rules and model | Prototype, untested with real VS Code | Prototype, untested with real VS Code | Prototype, untested |
| Local models with Ollama per project | Prototype, untested with real Ollama | Prototype, untested with real Ollama | Prototype, untested |
| See running Claude processes | Yes | Yes | Expected, untested |
| Open each account in its own Claude Desktop window | Experimental, two windows worked | Not yet | Not yet |
| Sign in and start Claude Code per account | Prototype, untested with a real account | Prototype, untested with a real account | Prototype, untested |
| Check sign-in | Prototype, untested with a real account | Prototype, untested with a real account | Prototype, untested |
| End a process | Untested | Not yet | Not yet |

"Yes" means covered by automated tests or observed there, not certified. On Linux, only automated tests have been run, not everyday use.

SmallTeamDesk is an independent project. It is not affiliated with, endorsed or sponsored by Anthropic. "Claude" and "Claude Code" are named only to describe what the app works with. The app was called ClaudeProfileManager until 31 December 2026.

Public, MIT-licensed and developed in the author's spare time without monetisation, with the aim of helping others. [Repository](https://github.com/qmisoftAI/SmallTeamDesk) · [MIT License](LICENSE) · [Non-binding CRA information](docs/CRA.md).

## Accounts, instances and sessions

- An **account** is who you sign in as. It is the only thing you add. **Existing login** is built in and stands for the Claude login already on the computer.
- An **instance** is one running Claude, started under one account. It can consist of several processes.
- A **session** is one conversation inside an instance. The app cannot see sessions, and you never add them.

One account is active: the one new instances start under. Changing it does not affect running instances. See [Accounts, instances and sessions](docs/SessionUI.md).

## Implemented features

| Feature | Current behavior |
|---|---|
| Live process tree | Claude processes, their child processes and deeper descendants, with immediate parent context where available. Unrelated sibling applications are excluded. |
| Process aliases | Save a local human-readable name while retaining executable, PID and reported parent information. Persistent aliases use PID plus start time; unknown-start aliases expire at the next successful observation. |
| Tree navigation | The process list starts closed and shows one line with the running instances and their accounts. Branches start closed too. Expand/collapse branches, expand/collapse all, search by alias/executable/PID, and filter Claude processes or subprocesses. Matching descendants retain ancestor context. Arrow keys support navigation. |
| Accounts | Add, activate and remove accounts. The active account has a contrasting row, coloured left border and Active badge. Removing an account leaves its login folder and running processes alone. The existing login cannot be removed. |
| Sign in (prototype) | Comes first. Opens a window that runs only `claude auth login` for an added account, using a separate login folder. You sign in there yourself; the app never sees the password or code. **Not yet tested with a real account.** |
| Start Claude Code (prototype) | Opens a Claude Code window under an added account. Locked until that account is signed in; the main process checks this again before starting. On Windows only a native `claude.exe` is supported. On Linux and macOS the app opens a terminal window; the links created by Anthropic's installer, Homebrew and npm are supported. **Not yet tested with a real account.** |
| Login locations | Lists where each account's logins are stored on this computer, with a link to open the folder and a button to copy the path. Shows names and dates only. |
| Check sign-in and account details | Runs `claude auth status`. Shows email, organization, plan, sign-in method, login end and login folder when Claude Code reports them. The details reported by this check are kept in memory only, not stored, logged or exported. Added accounts are also checked once at startup; the existing login is checked only when you press the button. The result describes the login stored on this computer and does not prove that it is still valid. |
| Running instances | Counts the topmost Claude process of each branch as one instance. A Claude Desktop window shows the e-mail address registered for the data folder it uses, however it was opened (Windows). A Claude Code instance shows its account only if this app started it. Neither proves who is signed in. Selecting a process only shows its details. |
| End a process (Windows) | **End process…** ends the selected Claude process, or a program started by it, after a confirmation that says what is lost. Meant for a process that hangs. **Not yet tested on Windows.** |
| Add-account wizard | Account name and colour, optional default folder, preferred tool access, network preference and final review. The default folder is used when starting Claude Code; the security preferences are saved but not applied. |
| Reusable security summary | After completing the wizard, adding the next account starts with a summary of saved choices and a Review / change action. Saved choices are not proof of enforcement. |
| Startup checks | Automatic platform, bundled-runtime, recorded Electron baseline, Claude discovery, process-visibility and local-storage checks. Problems are listed without intentionally aborting the app. |
| Explicit readiness overrides | Affected actions are blocked until checks pass or the user acknowledges an override for the current app run. This includes adding accounts, signing in, starting Claude Code and previewing settings. Errors stay visible; rerunning checks clears the override. |
| Account limits | The app does not query, estimate or show them; it only says where to find them. It never switches accounts automatically and is not meant for getting around a limit. |
| Selected-folder settings view | Explicit preview of `.claude/settings.json` and `.claude/settings.local.json`, showing only allowlisted values and summary counts. **Create missing files…** adds starter versions after a confirmation. |
| Diagnostics and CLI | Installation candidates, version metadata, process observations, selected path existence, environment-variable presence, risks, and sanitized JSON/text reports. |

This is a **prototype**. Each added account gets its own login folder, but the separation of logins has **not been verified** with a real second account, and signing in and starting Claude Code are untested with a real account. The app opens Claude's own login window but handles no credentials and performs no logout. It does not apply sandbox preferences. On Windows it opens each account in a Claude Desktop window of its own. Two windows in parallel worked on the user's computer on 2026-12-30; this is not supported by Anthropic. An earlier version exchanged the normal Desktop's folder; the app now only offers to put the original folder back, which closes Desktop after a confirmation (see [Isolation strategies](docs/IsolationStrategies.md)). No other process is stopped. No artificial row limit is imposed; operating-system and storage resources remain practical limits.

## Quick start

Requires Node.js 22+ and npm for development. All project tools are local dependencies.

```powershell
npm ci
npm test
npm start
```

Use `npm install` when intentionally changing dependencies and updating the root lockfile. If an nvm shim reports no active Node version, select an installed version in your terminal; the app does not change nvm configuration. Close the app before updating dependencies: on Windows, a running app locks Electron's files and the install fails.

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

At first startup, review the environment-check summary. Failure keeps the interface open and diagnostics accessible. An override allows retrying supported actions despite readiness issues; it cannot fix unavailable OS permissions, make storage writable, establish account identity or disable protection of the production environment. The recorded Electron version floor is not a fresh online vulnerability audit.

The home view shows your accounts and, separately, the running Claude processes. The process tree shows observed relationships, not conversations. The account of a Claude Desktop window comes from the data folder it uses; that of a Claude Code instance is known only if this app started it, matched by PID and start time. Otherwise it is shown as unknown. Refreshes are sequential with an eight-second delay after completion, pausing when the document is hidden or Diagnostics is selected. Failed observations retain previous rows as **Status unknown**. Successful empty observations are shown separately.

Use **Add account** or **Ctrl/Cmd+N** to add an account. It becomes the active account. Click another account to make that one active.

For an added account, press **Sign in** first. A window opens with only Claude's login. Check that the browser uses the intended account before approving. When the window closes, the app asks Claude Code for the result. **Start Claude Code** becomes available once the account is signed in; it opens the default folder, or asks for one if none is usable. **Check sign-in** refreshes the status and account details. Signing in and starting are not offered for the existing login: start that one the way you always do.

The wizard offers read-only, scoped development and isolated-debug/Playwright preferences. The last is a planned task mode, not a shipped Playwright integration or a verified isolated environment. These choices are not applied to any process yet. Adding an account starts nothing. Later runs show the saved security summary first.

To inspect settings, choose **Inspect project settings** in the details panel or **Choose project folder** under Diagnostics. The native picker authorizes that folder explicitly. The viewer reads only the two known Claude JSON files, limits their size, refuses linked paths, handles malformed/inaccessible files and never modifies existing ones. Environment values, commands, permission-rule contents and unknown/custom strings are hidden. Displayed values are declarations from those files, not a calculation of effective settings across all configuration layers. Codex TOML files are outside this viewer.

If a file is missing, **Create missing files…** shows the folder and the exact text of each new file. Nothing is written until you confirm, and an existing file is never changed. `settings.json` gets two rules that stop Claude's file tools from opening `.env` files; `settings.local.json` starts empty. `.claude/.gitignore` is created with it, because git does not ignore a personal file that was not written by Claude Code itself. The starter text holds nothing about any account. To undo, delete the new files.

All instances and sessions of one account share that account's usage allowance. Starting another instance or conversation does not grant a new quota. Remaining allowance is not available in the app. Running processes and credential-file presence are not evidence of a valid login.

### Projects in VS Code

**Projects** lists your project folders with their account, model and rules. **Add project…** asks for the folder and shows what would be written before anything is saved. **Open in VS Code** opens the project in a new window under its account. If another address is signed in than the one registered for the account, the app warns first.

There is no profile file of our own. Rules stay in `CLAUDE.md` and `.claude/`, the model in `.claude/settings.local.json`, and the recommendation for Anthropic's extension in `.vscode/extensions.json`. Only the account is remembered in the app, outside the project. It applies when you open the project from the app, not when you open the folder directly in VS Code.

**Local model with Ollama, not Claude** lists the models installed in the Ollama on this computer, without loading one. The address can be changed, for example for a second Ollama on another port. The app warns if other models are loaded. Set the context length you choose in Ollama too; Ollama recommends at least 64k tokens for Claude Code. Anthropic does not support Claude Code with other models. Choose **Claude** in the same dialog to go back.

### Open Claude Desktop for an account

`.\open-claude.cmd name@example.com` in the project folder, or **Open Claude Desktop** next to an account in the app, opens a second Claude Desktop with a folder of its own. The app asks for the e-mail when you add an account and keeps it in its data folder outside the repository. Once addresses are registered, the command refuses unknown ones and opens the normal Desktop for the existing login's address. **Change folder…** points the account to another folder; the old one stays as it is. **With folder…**, or a folder as second argument of the command, starts a new Code session in that folder. Experimental: see [Isolation strategies](docs/IsolationStrategies.md).

## Claude version compatibility evidence

| Product / version | Evidence | What remains unverified |
|---|---|---|
| Claude Code, Windows file version `2.1.319.0` | Detected at `<HOME>/.local/bin/claude.exe` using executable metadata. The CLI was not executed. | Launch behavior, account isolation, status verification and rule loading |
| Other Claude Code versions on Windows | Heuristic process/path discovery is implemented; no tested version range is established. | Native/runtime compatibility and version-dependent features |
| Claude Code on Linux/macOS | Discovery and start implemented. Version `2.1.358` was opened in `xterm` on Linux without signing in. macOS is untested. | Runtime behavior, complete discovery and isolation |
| Claude Desktop, any version | Known Windows paths/Appx and limited macOS bundle hints are inspected when accessible. On Windows, packaged and unpackaged configuration locations are reported separately (presence only). | Independent multi-account isolation; support is not claimed |

Detected does not mean tested or certified. Vendor-documented features and minimum versions are research evidence, not local acceptance results. The [compatibility document](docs/Compatibility.md) and [validation record](docs/Validation.md) describe the limits. No blanket “all Claude versions supported” claim is made.

## Protected environment and security

Existing Claude installations, authentication, settings, MCP configuration and third-party integrations have priority. There is no token copying, global account swapping, automatic logout, automatic process termination, global environment change or migration of Claude data. Official clients remain responsible for authentication. The app does not start, sign in or change the existing login.

For an added account, `CLAUDE_CONFIG_DIR` is set only for the started process, and inherited Claude and Anthropic credential or provider variables are removed from it. Managed settings, project settings, hooks and MCP servers of the chosen folder still apply. This separates logins; it is not a sandbox. Claude Console sign-ins without a key are stored elsewhere and are not separated. See [Isolation strategies](docs/IsolationStrategies.md).

Routine diagnostics inspect metadata only. The optional settings viewer is a separate, explicit, bounded content read with a narrow output allowlist. It does not open credential files or run hooks, helpers or MCP commands. Account names, process aliases and security preferences are local metadata, not authentication facts.

The renderer is sandboxed with context isolation, no Node integration, restricted IPC, local content policy, blocked navigation and no remote UI. Native operations are confined to main-process services. Readiness overrides acknowledge checks; they do not override filesystem guards or the confirmation before a process is ended.

The data folder keeps the app's former name, because existing logins are stored in it. Account data is stored **outside the repository**: `%LOCALAPPDATA%\ClaudeProfileManager` on Windows, `~/Library/Application Support/ClaudeProfileManager` on macOS, and `$XDG_DATA_HOME` or `~/.local/share` followed by `ClaudeProfileManager` on Linux. `app/` holds the app's own data, including the account names you enter and the times of the last sign-in and start; `profiles/` holds the login folders. On start, the app moves an earlier account list there from `.runtime/session/`. Do not delete that folder before the first start of this version. Never put Claude account information in this repository.

Compiled output goes to `dist/`, requested diagnostic exports to `reports/`, and the npm cache and UI-test data to `.runtime/`. These are ignored by Git. Review exports before sharing: custom paths and process names can still be sensitive even after redaction.

## Dependency and contribution rules

Maintain **one root npm project and lockfile**. No independent nested npm projects, npm workspaces or Git submodules. Install developer tools locally; no global npm installation, update, removal or linking is used for this project. Existing global packages remain untouched. Normal transitive dependencies remain locked and included in project audits.

Use declared npm scripts, not global tools or implicit npx/npm-exec downloads. Review dependency and lifecycle-script changes. Do not apply forced audit updates without assessing the change and validating it. Follow [AGENTS.md](AGENTS.md). Repository documentation, commit messages and PR descriptions default to English.

**Dependency status:** Electron `45.8.3` is installed and replaces `40.10.6`, which had high-severity advisories. `npm audit` reported 0 vulnerabilities on 30 December 2026. Electron no longer downloads its binary during `npm ci` or `npm install`; it does so on first use, for example with `npm start`, and checks it against checksums shipped in the package. A clean audit does not prove complete security or CRA conformity.

## Validation and next steps

TypeScript compilation and automated tests cover snapshots, process identity, descendants/ancestor context, aliases, filtering, accounts, start preparation, settings redaction and startup readiness. A link-creation test is skipped where links cannot be created. The hidden Electron test passes on the author's Windows host with Electron 45.8.3 and synthetic fixtures, including adding and activating an account. It never starts Claude. See the [validation record](docs/Validation.md). Manual native acceptance testing of new UI flows is still needed. The user's screenshot confirms rendering of the earlier overview in their Windows environment, not acceptance of every new flow.

The Rules view can add `CLAUDE.md`, rule files and, if ticked, permission rules from one account to another after a confirmed preview. It never writes to the existing login. Loading of synced rules by a real Claude Code has not been tested. See [Rules sharing](docs/RulesSharing.md) and [Security wizard](docs/SecurityWizard.md).

The next step is the one-account test in the [test plan](docs/TestPlan.md), including its rollback. Until it passes, separation of logins remains unverified. Claude Desktop has its own tests there. Applying security preferences, tray controls and supported usage status are later work.

## Documentation and layout

| Path | Responsibility |
|---|---|
| `src/main.ts`, `src/preload.ts` | Electron lifecycle and narrow native-operation bridge |
| `src/diagnostics.ts`, `src/model.ts`, `src/sanitize.ts` | Metadata collection, typed reports and export projection |
| `src/process-tree.ts`, `src/live-sessions.ts` | Relevant-process selection and observation projection |
| `src/instance-handlers.ts`, `src/instance-accounts.ts`, `tools/desktop-owners.ps1` | Account of each Claude Desktop window |
| `src/process-end.ts`, `tools/end-process.ps1` | Ending one selected process after a confirmation |
| `src/settings-preview.ts`, `src/readiness.ts` | Restricted settings viewer and startup action gating |
| `src/settings-create.ts`, `src/settings-handlers.ts` | Starter content for missing project settings, and its confirmation steps |
| `src/launcher.ts`, `src/account-handlers.ts`, `src/terminal.ts`, `tools/start-claude.ps1`, `tools/start-claude.sh` | Login folders, signing in, starting Claude Code and checking sign-in |
| `src/ui/`, `src/tests/`, `tools/` | UI, automated checks and fixed local helper tools |
| `concept.txt` | Original specification, preserved with documented technology overrides |

[Architecture](docs/Architecture.md) · [Security](docs/Security.md) · [Feasibility](docs/Feasibility.md) · [Session UI](docs/SessionUI.md) · [Test plan](docs/TestPlan.md) · [Decision log](docs/DecisionLog.md).

## Licence

[MIT](LICENSE), including its notice requirements and warranty disclaimer. Commercial use by third parties is permitted. The author's own project is provided without monetisation; see the separately documented, legally unreviewed [CRA orientation](docs/CRA.md).
