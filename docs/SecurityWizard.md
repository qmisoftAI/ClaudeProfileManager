# Security preparation wizard and readiness checks

## Implemented boundary

The creation wizard saves draft metadata: name/colour, default-folder note, access preference, network preference and always-ask approval preference. It does not create an isolated profile, authenticate an account, change Claude settings or enforce a runtime sandbox. The last completed security choices appear as a summary on the next wizard's first page, with Review / change. Unknown persisted values cannot restore an approval bypass.

The account verification control is explicitly unavailable without a linked account and validated official status provider. No successful verification is inferred from processes, files or metadata. Allowance/reset/plan information remains unavailable.

## Task-based access design

| Preference | Intended future scope | Present state |
|---|---|---|
| Read only | Minimal access to selected project files; no writes or network by default | Saved draft preference only |
| Project-folder writes | Scoped edits and task-specific tooling, with additional access requested only when needed | Saved draft preference only |
| Isolated debug / Playwright | Broad interaction with an owned test browser or disposable test environment | Preference only; no Playwright integration or verified environment is implemented |

A future wizard must show requested capabilities, enforced controls and unverified assumptions separately. It should default hooks/MCP, host mounts, production credentials and unrestricted network access off. Permission escalation must identify the task, destination, duration and rollback, rather than broadly disabling controls on the host. A protected default environment cannot be converted into a less-restricted profile through the wizard.

For browser debugging, full control means the dedicated test browser, not the user's personal browser or all host applications. Use a fresh context/profile, explicit allowed sites, test credentials, bounded download/artifact directories and review of state-changing actions. Traces and screenshots can contain secrets and need their own retention/access policy. Container/VM selection, browser installation and actual test execution remain later, separately approved implementation work.

## First-start checks

Checks run automatically when the app loads and are automatically presented on the first startup where manager-local storage can retain that acknowledgement. The summary remains available afterward; the user can rerun checks. Platform/architecture, bundled Node, the locally recorded Electron floor, installation candidates and process visibility are checked without launching Claude or changing policy. A small manager-local browser-storage probe checks draft persistence. Failure is listed instead of intentionally terminating startup.

Errors block affected supported actions (draft preparation or settings inspection). An explicit acknowledgement can override readiness blocks for the current app run. Errors remain visible and rerunning checks clears the override. The native settings picker also checks the main-process readiness state. Overrides do not create missing capabilities, defeat OS permissions, change script policy, disable filesystem guards, enable unimplemented launch/verification or make a vulnerable release ready for publication.

The Electron floor 45.8.3 comes from the user's reported audit. It is an offline baseline check, not a continuously updated audit or proof that later versions are vulnerability-free. Missing Claude discovery is a warning, not proof of absence. Native platform acceptance remains separate from identifying a supported platform string.

## Sources and interpretation

Reviewed 30 December 2026 with ChatGPT web search/direct official-page retrieval:

- [Claude permissions](https://code.claude.com/docs/en/permissions): permission rules and their relationship to other controls.
- [Claude Bash sandboxing](https://code.claude.com/docs/en/sandboxing): the vendor warns that Bash sandboxing is not a security boundary and recommends a container or VM when limiting the whole client is required. Native Windows and WSL2 capabilities differ.
- [Playwright browser contexts](https://playwright.dev/docs/browser-contexts): isolation of browser/test state. This is not a claim of host isolation.
- [Playwright Docker guidance](https://playwright.dev/docs/docker): runtime user/sandbox choices matter; a container image is not automatically a safe environment for untrusted sites.

The task presets and proposed VM/debug controls are project design decisions, not vendor certifications or already enforced guarantees.
