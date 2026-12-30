# ClaudeProfileManager

Public MIT-licensed leisure-time project without monetisation. See the [non-binding CRA information (German)](docs/CRA.md) for general orientation on internal use and third-party distribution. This information does not alter the MIT licence or certify regulatory compliance.

## Purpose

ClaudeProfileManager aims to make multiple Claude accounts easier to use side by side while preserving an existing working environment. It is intended for people who want to keep personal, work or other explicitly separated sessions available without repeatedly changing the account of a shared installation.

The planned interaction is session-based: selecting a session chooses where a new instance will run or focuses an existing instance. It must not change the identity of processes that are already running. Unselected sessions remain active. Claude Code and Claude Desktop require independent isolation strategies; support for one does not establish support for the other.

Repository: [qmisoftAI/ClaudeProfileManager](https://github.com/qmisoftAI/ClaudeProfileManager).

## Current functionality

This repository currently provides a read-only diagnostic foundation, not a working multi-account launcher.

| Component | Available now |
|---|---|
| Desktop interface | Local Electron diagnostic interface with collection and report export; graphical acceptance testing pending |
| CLI | Readable text or schema-versioned JSON diagnostics |
| Windows discovery | Known Code/Desktop installation candidates, executable version metadata, .NET runtime directories, process and parent metadata when permitted |
| Configuration hints | Existence of selected configuration, credential and MCP-related paths; contents are never read |
| Environment hints | Presence of an allowlisted set of variables; values are not collected |
| Risk reporting | Unverified isolation, unsupported Desktop isolation, incomplete detection and possible authentication environment conflicts |
| Research and design | Feasibility findings, source references, architecture decisions, security boundaries and later-phase test plan |
| Automated verification | TypeScript compilation, diagnostic/sanitization tests and a repository layout check |

Missing permissions or unsupported installation layouts produce partial results. A detected credential file is not proof of a valid login. File metadata is not proof of executable authenticity. Authentication status remains **unknown**.

## Protected environment

Existing Claude installations, credentials, settings, MCP configuration and third-party integrations have priority over new functionality. The manager does not copy tokens, swap global accounts, trigger automatic logout, terminate existing processes or change global environment variables. Official Claude clients remain responsible for authentication.

No session launching, account login, isolation experiment, profile CRUD, tray session switching or third-party application launcher is included in this phase. Features that have not been verified are not represented as supported.

## Platform status

The public implementation uses Electron and TypeScript and targets Windows, Linux and macOS. Platform-specific integration must be validated independently.

| Platform | Present state |
|---|---|
| Windows | Main diagnostic implementation; local compilation and tests passed, with restricted metadata access and one skipped link test |
| Linux | Basic path/process adapter implemented; native validation and broader package discovery pending |
| macOS | Basic path/process and application-bundle hints implemented; native validation pending |

Full Claude Code authentication isolation has not been demonstrated on the local installation. The documentation identifies a candidate mechanism and authentication-specific exceptions. Independent Claude Desktop isolation remains unvalidated.

## Roadmap

1. **Phase 0 — research:** document official mechanisms, assumptions, risks and unresolved questions.
2. **Phase 1 — diagnostics:** inspect the existing environment without altering it. This is the current implementation scope.
3. **Phase 2 — Claude Code prototype:** only after explicit approval and an isolation test/rollback plan.
4. **Phase 3 — Desktop investigation:** independently establish a supported isolation boundary or retain an unsupported status.
5. **Later MVP:** profile metadata, simultaneous sessions, process ownership, session selection/focus, tray integration and optional explicit third-party assignments after validation.

The prototype and later MVP criteria in `concept.txt` are not met by the diagnostic foundation alone.

Electron/TypeScript session manager for Windows, Linux and macOS. This initial release implements **Phase 0 (feasibility)** and **Phase 1 (read-only diagnostics)** only.

The existing Claude environment is the protected default. Diagnostics never start Claude, trigger login/logout, inspect credential contents, change global environment variables, or stop existing processes. Authentication status is always unknown. Selecting sessions and launching isolated processes belong to later phases.

## Development

Requires Node.js 22+ and npm. Run from this project directory:

```powershell
npm install
npm test
npm start
```

If the nvm shim reports no active version, select an already installed Node version in your terminal, or invoke its `node.exe` and `npm.cmd` directly with that version directory on PATH. The application does not modify nvm settings.

```powershell
npm run diagnose
npm run diagnose -- --json
```

For machine-readable stdout without npm/build banners, first run `npm run build`, then `node dist/cli.js --json`. The CLI writes only to stdout. The desktop UI exports on request to `reports/`. Electron cache, logs, dependency caches used during setup and session data are under `.runtime/`. Reports are ignored by Git. Local installation paths and process names can still be sensitive: review reports before sharing.

Windows diagnostics inspect OS/process metadata, executable version resources, PATH command candidates, Appx registrations, known desktop paths, runtime directory versions, configuration-file existence and environment-variable presence. No file contents from Claude configurations are read. Versions without readable metadata remain unknown; npm shims are never executed. Linux/macOS implement basic paths/process discovery but require native validation. Absence of a result is not proof of absence of an installation.

See [Feasibility](docs/Feasibility.md), [Architecture](docs/Architecture.md), [Security](docs/Security.md), [Compatibility](docs/Compatibility.md), [Test plan](docs/TestPlan.md) and [Decision log](docs/DecisionLog.md).

The original `concept.txt` remains unchanged. Later user decisions replace .NET/WPF with Electron/TypeScript and set the current project directory to `C:\Users\Qa46\Documents\ChatGPT\ClaudeProfileManager`.

## Current validation limits

After the user installed dependencies, TypeScript checking, compilation and compiled tests passed (6 passed, 1 link-creation test skipped). Graphical UI validation and a reported high-severity dependency audit finding remain pending; see [Validation](docs/Validation.md). With Node 24.22+ you can run `npm run test:source` and `npm run diagnose:source -- --json` without downloading packages. These source tests do not type-check the project. PowerShell execution policies and metadata permissions are respected; blocked collection produces an explicit partial report.

## Dependency and contribution rules

Maintain one root `package.json` and one `package-lock.json`. Independent nested npm projects, npm workspaces and Git submodules are prohibited. Install project dependencies and developer tools locally; no global npm installation, update, removal or linking is used for this project. Existing global packages remain untouched. Normal transitive dependencies in `node_modules` remain allowed and must be included in the lockfile and dependency audit.

Use declared npm scripts rather than globally installed tools or implicit downloads through npx/npm exec. Node.js and npm are host prerequisites. Use `npm ci` for reproducible installation when the manifest and lockfile agree. `npm run check:project` runs during installation and builds to detect layout violations. Review lifecycle scripts before approving them; do not apply forced audit updates without reviewing the version change and validating the result.

Contributions must follow [AGENTS.md](AGENTS.md), preserve the protected environment and include appropriate validation. A clean audit does not prove security. The currently reported Electron audit finding is unresolved in this checkout; the suggested major-version upgrade still needs installation and validation. No release-readiness or CRA-conformity claim is made.

## Repository layout

| Path | Responsibility |
|---|---|
| `src/main.ts` | Electron lifecycle, restricted IPC and report export |
| `src/preload.ts` | Narrow diagnostic bridge for the sandboxed renderer |
| `src/diagnostics.ts`, `src/model.ts` | Shared collector, risk evaluation and typed report schema |
| `src/sanitize.ts` | Fixed-schema export projection and redaction |
| `src/cli.ts` | Diagnostic command-line entry point |
| `src/ui/` | Local interface assets |
| `src/tests/` | Automated diagnostic and boundary checks |
| `tools/` | Windows metadata script, asset copying, layout check and source-test helper |
| `docs/` | Feasibility, design, security, compatibility, validation and CRA orientation |
| `concept.txt` | Original specification, retained with documented technology overrides |
| `.runtime/`, `dist/`, `reports/`, `node_modules/` | Ignored local runtime data, generated output, reports and dependencies |

## Licence

Published under the [MIT License](LICENSE), including its notice requirements and warranty disclaimer. Commercial use by third parties is permitted by that licence. The author's own project is developed in spare time without monetisation, with the aim of helping others.
