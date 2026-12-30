# Decisions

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
