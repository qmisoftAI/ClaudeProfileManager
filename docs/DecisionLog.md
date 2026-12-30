# Decisions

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
