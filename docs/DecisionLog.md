# Decisions

## ADR-030 — Projects with account, rules and model (requested by the user on 2026-12-31)

A project remembers its account, rules and model, and one click opens it in VS Code. The user ruled out a profile file format of our own, so everything goes where Claude Code and VS Code already look:

| Setting | Place |
|---|---|
| Rules | `CLAUDE.md`, `.claude/rules/`, permission rules in `.claude/settings.json` |
| Model and connection | `env` in `.claude/settings.local.json`, which is personal and ignored by git |
| VS Code extension | recommendation in `.vscode/extensions.json` |
| Account | the app's own local list, outside the project |

No standard project file can hold the account. Claude Code [ignores `CLAUDE_CONFIG_DIR` in project settings](https://code.claude.com/docs/en/env-vars), and in `.vscode/settings.json` the path would end up in git. The app therefore passes it to the new VS Code window as an environment variable. VS Code accepts the environment of a second start only if it is marked as coming from its command line, so the app sets `VSCODE_CLI` as VS Code's own `code` command does. This was read in VS Code's source code and is not documented. Windows opened later inherit the environment of the first one. That is why the app starts VS Code normally first if it is closed, and always passes an explicit value, an empty one for the existing login. Claude Code 2.1.358 on Linux treated the empty value like a missing one.

**Local models.** Ollama documents [Claude Code with local models](https://docs.ollama.com/integrations/claude-code). Anthropic [does not support](https://code.claude.com/docs/en/llm-gateway) routing Claude Code to non-Claude models; the pages checked contain no prohibition. The interface says both that it is unsupported and that answers do not come from Claude. Claude stays the default. Only addresses on this computer are accepted.

## ADR-029 — Interface checked against Anthropic's terms (requested by the user on 2026-12-31)

The user asked that nothing in the interface conflicts with Anthropic's terms. It was compared with the [consumer terms](https://www.anthropic.com/legal/consumer-terms), the [usage policy](https://www.anthropic.com/legal/aup) and the [Claude Code legal page](https://code.claude.com/docs/en/legal-and-compliance). Every view now says that the app is independent of Anthropic. The add-account dialog says that logins must not be shared and that further accounts are not a way around a suspension or usage limits. The empty allowance fields were removed. Slogans, phase labels and security statements that the app does not enforce were removed or reworded. This is not legal advice.

Open point: separate Claude Desktop windows are not documented by Anthropic. Newer versions ignore the separate folder unless `open-claude.ps1` starts them with a different form of `LOCALAPPDATA`. No term names this, and it is not known whether the change was intended. The interface marks the feature as experimental and unsupported.

## ADR-028 — Sign-in and start of Claude Code on Linux and macOS (requested by the user on 2026-12-31)

The app is meant for Windows, Linux and macOS, but added accounts could only be used on Windows. Linux and macOS now use the same steps: sign in first, then start, each account with its own `CLAUDE_CONFIG_DIR`. A shell script in a new terminal window sets the folder and becomes Claude Code with `exec`, so its process id is known without searching for it. Links named `claude` are accepted there, because Anthropic's installer creates one; the earlier check refused them and "Check sign-in" could not find Claude Code. Separate Claude Desktop windows and ending a process remain Windows only.

## ADR-027 — Renamed to SmallTeamDesk (requested by the user on 2026-12-31)

The app and its repository were called ClaudeProfileManager. The new name avoids using "Claude" in the product name; Claude is now only mentioned to describe what the app works with. It names the intended audience, small teams; the app itself still manages accounts on one computer only. The data folder `ClaudeProfileManager` and the marker file `.claude-profile-manager` keep their names, because existing logins and folder choices depend on them. Older entries below keep the former name. The old repository name must not be reused, because that would end GitHub's redirects.

## ADR-026 — Closed process list, ending a process, account of a window (requested by the user on 2026-12-30, changes ADR-008, ADR-010 and ADR-015)

The user found the process list of little help. It now starts closed with a one-line summary, and its branches start closed. The user also asked to end the selected process from the app, so the earlier rule that this app never stops a process no longer holds. Ending is always manual, for one listed process, with a confirmation and a new identity check. Each Claude Desktop window shows the e-mail address registered for the data folder it uses. The app finds that folder by its lock file and not by the command line, because that shows the folder really in use and avoids reading command lines.

## ADR-025 — Create missing project settings (requested by the user on 2026-12-30, extends ADR-011)

The user asked the app to create the settings files that the preview reports as missing. The app now writes fixed starter files into the chosen project, only after showing the folder and the full text. Existing files are never opened for writing. The content follows the [Claude Code settings documentation](https://code.claude.com/docs/en/settings) and is the same for everyone, so nothing about an account can reach a file that is normally committed. Claude Code hides `settings.local.json` from git only when it writes that file itself. The app therefore adds `.claude/.gitignore`, which avoids changing the project's own `.gitignore`.

## ADR-024 — Optional working folder when opening Claude Desktop (requested by the user on 2026-12-30)

**With folder…** next to each account, or a second argument of `open-claude`, starts a new Code session in a chosen folder, so that this project's `.claude` settings apply. It uses Anthropic's documented link `claude://code/new?folder=...`. Opening without a folder is unchanged. The app remembers the last folder per account as a starting point for the folder dialog. See IsolationStrategies.md for what is not proven.

## ADR-023 — Dialog with login locations (requested by the user on 2026-12-30)

The user wants to see where each account's login is stored, with links, on Windows 11 and Ubuntu 24. The dialog lists only folders that exist and hold a login file, with file names and dates. No file is opened. The renderer gets a random id per entry and can only ask to open or copy a listed folder. Paths are in IsolationStrategies.md.

## ADR-022 — One Desktop window per account replaces the folder switch (requested by the user on 2026-12-30, replaces ADR-020)

The user opened a second account with `open-claude` on Windows and both Desktop windows ran in parallel. This is now the only way offered to open an added account. The app no longer switches the normal Desktop to another account, because that closed running work and failed on locked folders. The switch code stays only to put an original folder back that an earlier version set aside; it can be removed once no installation needs it.

Adding an account means registering its e-mail address (user's definition, same day). The app keeps the addresses in `account-emails.json` in its data folder, outside the repository, refuses duplicates and stores no password, token or login. This changes the earlier choice to keep addresses in memory only.

## ADR-021 — Open Claude Desktop by account e-mail (requested by the user on 2026-12-30)

The user wants to open Claude Desktop with an account's e-mail as the argument. A second Desktop with its own folder needs no closing, moving or unlocking, so it becomes the preferred way; switching the normal Desktop's account stays available as a secondary option. E-mail addresses are kept in the app's storage outside the repository. See IsolationStrategies.md.

## ADR-019 — Compare and merge dialog for the normal .claude folder (accepted by the user on 2026-12-30)

The user asked for a diff and merge dialog between the rule files in the normal `.claude` folder and those of a project, because Code sessions in Claude Desktop use both. This is the first and only feature that can write to the normal `.claude` folder. It writes one `CLAUDE.md` or `rules/**/*.md` file at a time, only after the user has ticked that file, seen its complete new text and confirmed it. Settings, credentials and everything else in that folder stay out of reach. A backup is kept outside the repository. Copying personal rules into a git project needs a separate confirmation. See RulesSharing.md.

## ADR-020 — Switch the account Claude Desktop opens with (accepted by the user on 2026-12-30, supersedes ADR-002 and ADR-015 for Desktop)

The user wants any start of Claude Desktop to open with the selected account. Desktop holds one login in one data folder and offers no supported way to choose another email address, so the app closes Desktop, sets that whole folder aside and puts the chosen account's folder in place. The user approved moving the existing login's folder this way; it is never opened, copied or deleted. Every switch needs a confirmation that lists the local Claude work it stops. Only processes whose file lies in Desktop's own package or data folder are closed. Instructions for switching back by hand are written before the first move. This is experimental and can break with a Desktop update. See IsolationStrategies.md.

## ADR-018 — Add-only rule sync between accounts (accepted by the user on 2026-12-30, replaces the bundle proposal in ADR-013)

The user wants to read the rules of one account and add them to another. Rules are copied from account to account and not from bundles in this repository, because rule texts can hold personal details. The user chooses the types: `CLAUDE.md`, the rules folder, and permission rules (off by default). Syncing never changes or removes anything in the target. The user approved reading the existing login's `CLAUDE.md`, rules folder and permission rules as a source; it is never a target. A running target does not block a sync, unlike the earlier proposal; the preview says that Claude is running there. See RulesSharing.md.

## ADR-017 — Sign in before starting, and visible account details (accepted by the user on 2026-12-30)

The user requires an account to be authenticated before Claude Code is started under it, so signing in is its own step using Claude Code's official login command. The user also asked for detailed account information, so the details Claude Code reports are shown on screen. They stay out of storage, logs, exports and the repository. For the existing login, the user approved running the status command when they press Check sign-in; it is never run automatically.

## ADR-016 — No account information in the repository (accepted, supersedes part of ADR-003)

The user requires that no information about any Claude account is ever kept in the git repository. The account list and login folders are therefore stored outside the project folder, even though `.runtime/` is git-ignored. On start, the earlier account list is moved out of `.runtime/`. Tests, documentation and screenshots use invented names only. Build output and exported reports stay in the project.

## ADR-015 — Claude Code start prototype (accepted by the user on 2026-12-30)

The user approved starting Claude Code under a second account and testing it with one account. Each account gets its own configuration directory; the user signs in inside the Claude window. The app performs no logout, never starts the existing login, and never stops a process. Claude Desktop stays unsupported. See IsolationStrategies.md and the test in TestPlan.md.

## ADR-014 — Accounts, instances and sessions (accepted, supersedes the drafts of ADR-008)

The user adds accounts only. An instance is a running Claude started under an account; a session is a conversation inside it and is never added by hand. The active account is the one new instances start under. Parallel accounts are a working assumption taken from concept.txt.

## ADR-010 — Process aliases and descendant tree (accepted)

Show Claude descendants, including non-Claude tooling processes, in an expandable/filterable tree with labelled parent context. Preserve ancestors for search matches. Aliases are local labels keyed to PID plus start time; unavailable times cannot establish persistent identity. Process relationships and aliases do not identify an account.

## ADR-011 — Explicit Claude settings preview (accepted)

The user corrected the requested TOML view to Claude JSON only. A native folder picker authorizes two known project files; a bounded read-only allowlist projection omits sensitive/custom contents. Codex TOML, credential files, commands and global configuration are not opened by this feature.

## ADR-012 — Draft security wizard and nonfatal startup (accepted)

Prepare minimal-access preferences, an optional default folder and an isolated-debug/Playwright task preference; show the saved security summary first after completion. These are draft choices, not enforced controls. Startup lists readiness failures and gates affected actions with an explicit per-run override, without disabling protected-environment invariants or unsupported-feature limits. Account verification remains unavailable until an actual supported provider exists.

## ADR-013 — Rule-sharing recommendation (proposed)

Prefer opt-in version-pinned copies of reviewed Markdown bundles into managed profiles, with diff/approval, idle-profile updates, drift detection and rollback. Never share credentials or a whole config directory. No synchronization writes are implemented in Phase 1. See RulesSharing.md for alternatives and manufacturer evidence.

## ADR-008 — Read-only live overview and explicit drafts (accepted)

The user chose a live list of existing processes with active highlighting rather than a launcher. New session preparation is intentionally a draft workflow, clearly separated from actual Running observations. No launcher, automatic account rotation, quota claim or account inference is introduced. Other processes remain unchanged when selection moves.

## ADR-009 — English repository communication (accepted)

Repository documentation, commit messages and PR descriptions default to English. The CRA orientation document has been translated while retaining its review date, tool/source record and legal-review limitations. The historical concept remains in its original form.

## ADR-007 — One local dependency tree (accepted)

The user requires one root npm project, no nested npm projects/workspaces or Git submodules, and no global npm operations for project tools. Existing global packages remain untouched. Local transitive dependencies are allowed and audited through the root lockfile. AGENTS.md makes this mandatory for future work; an install/build layout check detects common violations. The rule reduces dependency-management blind spots but is not a security guarantee.

## ADR-001 — Public stack and scope (accepted)

Electron/TypeScript replaces the original concept's .NET/WPF stack. Target Windows, Linux and macOS, with separate validation for platform adapters. Implement only phases 0 and 1 now. Repository: https://github.com/qmisoftAI/ClaudeProfileManager.

## ADR-002 — Protected default and session semantics (accepted)

The default production environment remains unchanged. Future selection focuses or chooses a session; it does not change identities of existing processes. Unselected sessions remain active. No global account swapping, token copying, automatic logout or automatic termination. Only official login mechanisms; authentication unknown unless independently verified through supported mechanisms.

## ADR-003 — Filesystem destination (accepted, supersedes earlier path)

The user explicitly changed the project destination from `G:\AI\ClaudeProfileManager` to `C:\Users\Qa46\Documents\ChatGPT\ClaudeProfileManager`. All implementation files, build output, exports and Electron data belong inside the current project. Original concept.txt is preserved.

## ADR-004 — Metadata-only diagnostics (accepted)

Do not invoke Claude even for version/status. Read executable version resources instead, or mark unknown. Inspect configuration/credential existence only. Do not collect command lines, environment values, account names, chat contents or config contents. This trades detection completeness for a predictable read-only boundary.

## ADR-005 — Isolation evidence levels (accepted)

Separate manufacturer documentation, local observations, hypotheses and experimental results. Current documentation describes CLAUDE_CONFIG_DIR for multiple claude.ai accounts, with a keyless Console exception. This does not constitute a local isolation test. Desktop isolation remains unvalidated. No experimental launch capability is included.

## ADR-006 — Phase boundaries (accepted)

Phase 2 requires separate explicit approval after findings and test plan review; Desktop follows independently. No placeholder authentication/launch result may claim success. Phase 1 exposes only collection and fixed-destination report export.
