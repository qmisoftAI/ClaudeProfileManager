# Security boundaries

## Read-only session overview

The live overview has no process-control capability. `sessions:observe` returns sanitized Claude/descendant process metadata plus labelled parent context and availability, using the same sender/frame/document checks as diagnostic IPC. Aliases and tree selection do not infer an account or authorize process control. Auto-refresh does not replace the explicit diagnostic snapshot used for report export.

Session drafts contain names, directory notes, colours and explicit security preferences, persisted to manager-local browser storage under `.runtime/`. They are not profiles or authenticated sessions, and never acquire a running state. Restoration discards unrecognised properties. All metadata is rendered through textContent; no shell, HTML or executable path is constructed from it. Launch remains unavailable. Account quotas and identities remain unknown without a verified supported integration.

The wizard additionally stores task-access/network/approval preferences, never credentials. Remembered security summaries are not enforcement attestations. Startup readiness overrides only acknowledge advisory action gates; they do not enable account verification, process launching, OS access or a less-protected default environment. Rechecks reset overrides. The existing Electron dependency audit issue remains a release blocker.

## Explicit project-settings preview

Routine diagnostics continue to inspect file existence without contents. The user can separately choose a project folder in the native picker to preview only `.claude/settings.json` and `.claude/settings.local.json`. Main-process code checks path components, refuses observed links, bounds input to 64 KiB, opens read-only, verifies file identity/change indicators and parses JSON without executing contents. The returned schema exposes finite allowed values, booleans and counts; environment values, rule contents, custom strings, helper commands and unknown keys are never returned or logged. Counts do not establish active hooks/MCP, and declarations do not establish effective policy. The viewer does not read user/global settings or credential stores. Same-user hostile filesystem races are not claimed to be fully preventable with these portable Node APIs; no production writes are implemented.

## Mandatory dependency policy

Maintain one root npm manifest and lockfile. No independent nested npm projects, workspaces or Git submodules. All project tools and dependencies are installed locally; global npm installation/update/removal/linking is prohibited for this project. Existing host-global packages are left unchanged and excluded from the project audit. Node/npm are host prerequisites. Transitive node_modules packages remain necessary, locked and audited. No undeclared automatic tool downloads through npx/npm exec.

`npm run check:project` checks source layout and tracked Git submodules; install/build invoke the check. It excludes dependencies and generated output. It is a repository check, not an OS restriction: users can bypass lifecycle scripts or manually execute global commands outside this workflow. A single dependency tree improves audit coverage but does not guarantee security or CRA compliance.

The manager does not own Claude credentials. It neither opens credential files nor calls credential stores, keychains, DPAPI, browser cookies, authentication endpoints or status commands. It records file existence only. Presence cannot establish authentication; status remains `unknown`.

Process enumeration requests name, PID, parent PID and start time on Windows. Command lines and process environment blocks are excluded. Parents provide integration hints only, not verified account associations. Linux/macOS process start times remain unknown, so their identities must never authorize future termination.

Environment collection uses a fixed list and records booleans. A custom configuration directory is used only as a metadata path if absolute; it is never exported as an environment value. Configuration traversal checks ancestors for symlinks/junctions and skips linked paths. No recursive project or home-directory search occurs. Windows executable/runtime metadata enumeration is separate from configuration inspection and may follow installation links; it never reads authentication contents.

The collector does not write to Claude, its settings, registry, user environment or production directories. Running Electron necessarily creates manager cache/session data inside `.runtime/`. Export creates manager reports only. Build and dependency installation create project-local files. No telemetry or application network service is implemented.

Exports reconstruct a fixed report schema. Home paths are replaced with `<HOME>`; email addresses and common token patterns are redacted. This is data minimization, not a guarantee of anonymous output: arbitrary custom path segments, installation directories and executable names can identify organizations/projects. Review before sharing. Raw utility errors/stdout are never displayed as errors or logged. Reports are not automatically uploaded.

Threats: local tampering with scripts or dependencies, malicious filesystem redirection, unusual secrets embedded in metadata, unsupported package layouts, and concurrent filesystem changes. The export directory check reduces accidental redirection but is not a race-proof defense against another process running as the same user. Phase 1 must not be used as a security boundary against a hostile same-user process. No recursive deletion of user data is implemented.

Electron is a privileged dependency. Keep it current, commit the lockfile, review dependency changes, and validate releases per OS. No administrator privileges are required. No auto-update, installer, startup registration or global protocol registration is included.
