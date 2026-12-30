# Sharing standardized Claude rules across profiles

Status: account-to-account sync is implemented as described first. The sections from "Earlier recommendation" on are the original research and are not implemented.

## Implemented: add-only sync between accounts

The Rules view copies rules from one account to another. Nothing is written before the user confirms a preview, and single entries can be unticked.

| Type | Files, inside each account's configuration folder | Default |
|---|---|---|
| CLAUDE.md | `CLAUDE.md` | on |
| Rules folder | `rules/**/*.md` | on |
| Permission rules | only `permissions.allow`, `ask` and `deny` in `settings.json` | off |

Hooks, environment values, other settings, MCP, skills, memory and credentials are not synced.

- **Accounts.** Added accounts can be source and target. The existing login can only be the source; the main process has no code path that accepts it as a target. Its files are read when the user presses Preview.
- **Text.** Rules are compared by bullet, paragraph, code block or numbered list, together with their headings. Missing ones are added under their headings, placed so that no existing line moves to another section. The result is parsed again and rejected unless all old and new rules are there. Existing text stays exactly as it is, and repeating a sync adds nothing.
- **Files that cannot be combined.** A rule file whose front matter differs has another scope, so it is saved beside the target's file as `name-2.md`. A `CLAUDE.md` that cannot be combined safely, for example because of an unclosed code block, becomes `rules/from-claude-md.md`.
- **Permission rules.** Missing entries are appended to the lists. All other settings keep their values, but the file is reformatted. Every allow rule starts unticked, because many programs can run any command and no list of risky ones would be complete. Paths relative to the source's own folder start unticked too. Claude Code evaluates deny, then ask, then allow.
- **Hidden characters.** Characters that cannot be seen are shown as �. Such entries carry a note and start unticked.
- **Reach.** A sync reaches Claude Code started from this app under the target account, not Claude Desktop. According to the [Desktop documentation](https://code.claude.com/docs/en/desktop), local Code sessions read settings and skills from `~/.claude` unless `CLAUDE_CONFIG_DIR` is set where Desktop starts, and this app does not set it for Desktop. So rules in the normal folder should already apply to Desktop under every account. Cowork takes skills, plugins and connectors from the claude.ai account. This is a conclusion from the documentation and has not been tested.
- **Contradictions.** Both rules stay. Claude may follow either one, so the user has to resolve them.
- **Limits.** Links, files over 1 MB, non-UTF-8 text and more than 200 rule files are refused or reported. Files referenced with `@` are not copied; the preview says so.
- **Writing.** Existing files are replaced through a temporary file, and only if they still match the preview. A failed sync is taken back.
- **Undo.** The last sync into an account can be undone. Files edited after the sync are left alone. The record, `rules-undo.json`, holds the earlier text of changed rule files and the added permission rules. It lives beside the account's `code` folder, outside the repository, and is deleted after a complete undo.

Rule texts are shown on screen and kept in memory. They are not logged or exported. Files written into a configuration folder change what Claude does there, so review text from the source as carefully as your own.

Tests use invented accounts. Loading of synced rules by a real Claude Code has not been tested. In such a test, `/memory` lists the loaded instruction files and `/permissions` the rules.

Sources, reviewed 30 December 2026: [memory and rules](https://code.claude.com/docs/en/memory), [the .claude directory](https://code.claude.com/docs/en/claude-directory), [permissions](https://code.claude.com/docs/en/permissions).

## Implemented: compare and merge with a project

The dialog on the Rules page shows a rule file of the normal `.claude` folder on the left and one of a project on the right. The user picks the project folder in the system's folder picker.

- **Files.** Left: `CLAUDE.md` and `rules/**/*.md`. Right: `CLAUDE.md`, `AGENTS.md`, `CLAUDE.local.md`, `.claude/CLAUDE.md` and `.claude/rules/**/*.md`. Links are refused, and the limits above apply.
- **Differences.** Files are compared rule by rule. A changed rule offers left, right or both. A rule or section that only one file has can be copied or removed. Everything starts as "Leave as is". Rules with the same meaning but different words are shown as separate rules.
- **Result.** The main process builds the result and keeps it under an id. Saving names that id, so only the text shown last can be written. Copied text is highlighted. The dialog warns about removed rules, rules that end up under another heading, hidden characters and email addresses.
- **Writing.** Only ticked files are written, after a second step with their complete new text. Both files must still be what was compared.
- **Git projects.** Copying rules from the left into a project inside a git repository needs an extra confirmation, because the text can be committed. The app does not check whether git ignores the file, and it cannot recognise all personal details.
- **Undo.** The earlier text is kept in `merges/` in the app's data folder, outside the repository, for the last 20 merges. Undo restores the latest one and leaves files alone that were edited afterwards.

Automated tests use made-up files in temporary folders. How Claude applies merged rules has not been tested.

## Earlier recommendation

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

Verify actual loading under each supported Claude version and OS, including config-dir changes, project trust and path-scoped rules. Test conflicting/local rules, drift, interrupted transactions, rollback, malicious manifests, linked targets and a profile already in use. Confirm existing accounts/configurations and third-party integrations remain unchanged.
