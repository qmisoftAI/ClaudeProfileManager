# Sharing standardized Claude rules across profiles

Status: research and proposed architecture only. Reviewed 30 December 2026 using ChatGPT web search and direct official-document retrieval. No profile, rule file or production configuration was changed.

## Recommendation

Maintain reviewed Markdown rule bundles in this repository, with immutable release identifiers and a manifest of permitted files and content digests. Let each managed profile explicitly opt in to a pinned bundle revision. Materialize independent copies into that profile's rules directory after preview and approval; do not share the entire configuration directory or use live shared links as the default. Synchronization remains off unless explicitly enabled.

This preserves deterministic versions, works with the project's Windows-first restrictions and keeps profile-specific modifications separate. Updating the source bundle must not silently change other profiles or running sessions. Stage updates and apply only when the affected profile is known to be idle; otherwise defer. Session-level immutable rule snapshots are an alternative only after an adapter verifies how they load without disturbing account isolation.

## Manufacturer mechanisms and evidence

Claude documents user/project instruction files, modular `.claude/rules/`, imports and symlink-based sharing. With `CLAUDE_CONFIG_DIR`, user rules belong under that directory. The documentation identifies instruction-loading behavior changes around v2.1.347, so detecting an older binary is not proof of those newer semantics. Native AGENTS.md support also has version/setting conditions. Instructions influence behavior; permission settings are a separate enforcement mechanism. These are documentation findings, not local profile-isolation or rule-loading tests.

Source: [Claude Code memory and instructions](https://code.claude.com/docs/en/memory).

| Approach | Benefits | Tradeoffs / decision |
|---|---|---|
| Shared project rules | Git review and a common baseline for profiles using that project | Changes affect every user of the project; never insert them into existing projects automatically |
| Version-pinned copies per managed profile | Predictable updates, rollback and platform behavior | Requires explicit synchronization and drift detection; preferred initial design |
| Shared symlinks | Central edits reach many profiles | Live coupling, external-import trust and Windows link constraints; not the default and currently refused by the manager's write/read guards |
| Imports of a shared file | Official instruction composition | Loading/approval behavior and external-file dependencies require version-specific validation |
| Plugins or skills | Suitable for distributable workflows | Broader executable capabilities require separate review; not a minimal rules-only transport |

## Content boundary

The initial bundle format should contain prose Markdown rules only. Exclude credentials, environment values, account metadata, session histories, auto memory, hooks, MCP configuration, settings.json, executable scripts, dynamic command-injection syntax and unreviewed external imports. A Markdown extension does not make content trustworthy: require human review for data-exfiltration instructions, dangerous permissions or unexpected external references. Do not execute bundle contents while inspecting them.

Keep three layers visible: shared guidance, profile-local guidance and project guidance. Explain conflict/load order as vendor-specific; do not invent an absolute precedence or pretend natural-language rules enforce least privilege. Sandbox and permission policies are independently reviewed, separately versioned and not silently broadened by a rule update.

## Proposed synchronization transaction

1. Select the bundle and exact revision; show source, review record and destination profiles.
2. Verify a fixed manifest of relative Markdown paths, bounded content and digests. Reject traversal, absolute paths and linked/reparse destinations. A digest establishes byte identity, not author trust.
3. Show additions, removals and a per-profile diff. Never overwrite local drift automatically; report a conflict.
4. Require the profile to be idle with reliable ownership evidence. Unknown/external process association means defer, not assume safe.
5. Apply only manager-owned rule paths using atomic writes and a recoverable operation journal. Preserve unrelated files.
6. Record the applied revision and safe audit metadata. Rollback restores only manager-owned rule files, never a whole configuration/authentication directory.

Keep bundles inside this repository without Git submodules or another npm project. Do not create a cloud service or background fetch/update loop by default. Offline reuse and export/import should remain possible.

## Acceptance before enabling writes

Verify actual loading under each supported Claude version and OS, including config-dir changes, project trust and path-scoped rules. Test conflicting/local rules, drift, interrupted transactions, rollback, malicious manifests, linked targets and a profile already in use. Confirm existing accounts/configurations and third-party integrations remain unchanged. The current Phase 1 code does not perform any of these writes.
