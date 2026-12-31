# Architecture

## Phase 2 additions

The statements below about Phase 1 having no launcher are superseded here. `launcher.ts` locates `claude.exe`, or `claude` on Linux and macOS, where `terminal.ts` opens the window, prepares an account's login folder, builds the child environment and reads the sign-in verdict. `account-handlers.ts` exposes two sender-validated IPC calls, `accounts:start` and `accounts:check`. The renderer sends an account id and a preferred folder; the main process validates both and opens a native folder picker if the folder is unusable. `tools/start-claude.ps1` opens the window and returns only PID and start time. All account data is stored outside the repository; see IsolationStrategies.md.

`rules-merge.ts` combines rule texts and permission lists without file access. `rules-sync.ts` plans, applies and undoes a sync. `rules-handlers.ts` exposes `rules:preview`, `rules:apply`, `rules:last` and `rules:undo`. The main process keeps the plan; the renderer sends only account ids, rule types and the ids of ticked entries, never text or paths to write. `rules-diff.ts` compares and merges two rule files as text, `rules-compare.ts` reads, writes and restores them, and `compare-handlers.ts` exposes the `compare:*` calls on the same principle: the renderer names listed files and choices only. See RulesSharing.md.

`model-connection.ts` reads and changes the model settings of one project as text, `ollama.ts` lists the models of a local Ollama, `vscode-project.ts` plans and writes the standard files, and `vscode-open.ts` starts VS Code with the environment of one account. `vscode-handlers.ts` exposes the `vscode:*` calls. The main process keeps the model list and the plan; the renderer names a listed model, a listed context length and files of the plan. It does send the remembered project folder, which is checked again on every use. See ADR-030.

## Phase 1 session overview extension

The renderer includes a local preparation wizard and read-only live process tree. `process-tree.ts` selects Claude, its descendants and labelled immediate parent context; `live-sessions.ts` projects sanitized snapshots. Sender-validated observation and readiness IPC share diagnostic collection. Reports include an additive `processObservation` field; failure is distinct from a successful empty observation. Local aliases use PID plus start timestamp and do not infer accounts.

Draft metadata is kept in versioned manager-local browser storage and has no process permissions. Selection uses PID plus start time where available, and never by itself authorizes process focus, termination or account inference. Account-limit values remain unavailable. See SessionUI.md for details. The phase boundary is unchanged: no Claude launch or isolation experiment has been approved.

Startup readiness lists errors without intentionally aborting the app and gates draft/settings actions. Explicit per-run overrides retain unresolved issues and cannot enable unsupported launch or disable native path guards. The selected-folder JSON viewer is a separate opt-in, size-bounded read of two fixed project settings files with an allowlisted projection. No raw file contents or renderer-supplied paths cross IPC. `settings-create.ts` can add missing project settings with fixed content; `settings-handlers.ts` keeps the folder and plan in the main process. Wizard security modes, including isolated debugging, are metadata preferences only. See SecurityWizard.md.

Phase 1 has one privileged Electron main process, a sandboxed renderer, and a narrow preload bridge. The renderer can request collection and JSON/text export only. It cannot provide executable names, shell commands, filesystem paths or arbitrary IPC channels.

`diagnostics.ts` collects metadata and evaluates risks; `sanitize.ts` projects reports onto the public schema and removes home paths and common sensitive patterns; `model.ts` defines the versioned report. The CLI uses the same collector and sanitizer. Windows collection is a bundled, fixed PowerShell script invoked through the OS PowerShell binary with no profile. Other platforms use a fixed `/bin/ps` invocation. No discovered Claude executable or shim is run.

The main process checks sender identity, main-frame identity and exact document URL on every IPC request. Navigation, new windows, webviews, permissions and remote network requests are blocked. The local UI uses CSP, context isolation, no Node integration and Electron sandboxing. Main-process errors are displayed as generic failures.

Diagnostics are ephemeral until the user exports. Export targets are generated in the project `reports/` directory, created with exclusive file creation. Linked report directories are refused. Electron's own data is directed to `.runtime/`. There is no profile repository or process launcher in this phase: no production write capability is exposed.

Future session management must keep each session's immutable profile ID and process identity (PID plus start time). Selection focuses or chooses a session without mutating other live sessions. The protected default is a reference outside managed data; it must never become a writable managed profile. A future filesystem guard must handle canonical paths, reparse points, deletion and concurrent path changes before any profile writes ship.

`process-end.ts` ends one selected process. The renderer sends the id of a row the main process listed itself, gets a one-time plan valid for two minutes, and sends the plan id back. `tools/end-process.ps1` checks the process again before ending it. `instance-accounts.ts` asks Windows' Restart Manager, through `tools/desktop-owners.ps1`, which process holds the lock file of each known Desktop folder, and adds the account id to that process in the snapshot.

The Desktop switch (`desktop-switch.ts`) is the only feature that moves Claude data, and besides `process-end.ts` the only one that stops processes. It only puts an original folder back that an earlier version set aside. The renderer gets a one-time plan listing what would stop; the main process rechecks it on confirmation. See IsolationStrategies.md.

Reference: [Electron security recommendations](https://www.electronjs.org/docs/latest/tutorial/security), reviewed 2026-12-30.
