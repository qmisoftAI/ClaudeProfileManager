# Architecture

Phase 1 has one privileged Electron main process, a sandboxed renderer, and a narrow preload bridge. The renderer can request collection and JSON/text export only. It cannot provide executable names, shell commands, filesystem paths or arbitrary IPC channels.

`diagnostics.ts` collects metadata and evaluates risks; `sanitize.ts` projects reports onto the public schema and removes home paths and common sensitive patterns; `model.ts` defines the versioned report. The CLI uses the same collector and sanitizer. Windows collection is a bundled, fixed PowerShell script invoked through the OS PowerShell binary with no profile. Other platforms use a fixed `/bin/ps` invocation. No discovered Claude executable or shim is run.

The main process checks sender identity, main-frame identity and exact document URL on every IPC request. Navigation, new windows, webviews, permissions and remote network requests are blocked. The local UI uses CSP, context isolation, no Node integration and Electron sandboxing. Main-process errors are displayed as generic failures.

Diagnostics are ephemeral until the user exports. Export targets are generated in the project `reports/` directory, created with exclusive file creation. Linked report directories are refused. Electron's own data is directed to `.runtime/`. There is no profile repository or process launcher in this phase: no production write capability is exposed.

Future session management must keep each session's immutable profile ID and process identity (PID plus start time). Selection focuses or chooses a session without mutating other live sessions. The protected default is a reference outside managed data; it must never become a writable managed profile. A future filesystem guard must handle canonical paths, reparse points, deletion and concurrent path changes before any profile writes ship.

Reference: [Electron security recommendations](https://www.electronjs.org/docs/latest/tutorial/security), reviewed 2026-12-30.
