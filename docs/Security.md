# Security boundaries

## Ending a process

- **Reach:** Windows only. The interface sends the id of a listed row, never a free process ID. Only Claude processes and programs started by them can be ended. The parent that started Claude, services, other Windows users' programs and this app itself are refused. A process with an unknown start time is refused.
- **Confirmation:** the app names the process and what is lost. A confirmation works once and expires after two minutes.
- **Identity:** the script opens the process first, so that Windows cannot reuse its ID, and then compares ID, start time, name and program file. It also checks again that the process is Claude or was started by it; a parent younger than its child does not count.
- **Effect:** exactly one process is ended, at once and without saving. Programs it started may stop too or keep running. No administrator permission is requested.

## Account of a Claude Desktop window

A window keeps the lock file of its data folder open. The app asks Windows which process holds the lock file of each folder it knows, and shows the e-mail address registered for that folder. Command lines are not read, because they can contain secrets. The address is not proof of who is signed in. If Windows gives no answer, the account is shown as unknown. Addresses are not added to reports or logs.

## Read-only session overview

The live overview can end one selected process after a confirmation (see Ending a process); starting Claude Code is a separate feature, described below. `sessions:observe` returns sanitized Claude/descendant process metadata plus labelled parent context and availability, using the same sender/frame/document checks as diagnostic IPC. Aliases and tree selection do not infer an account and do not end a process. Auto-refresh does not replace the explicit diagnostic snapshot used for report export.

Session drafts contain names, directory notes, colours and explicit security preferences, persisted to manager-local browser storage in the data folder outside the repository. They are not profiles or authenticated sessions, and never acquire a running state. Restoration discards unrecognised properties. All metadata is rendered through textContent; no shell, HTML or executable path is constructed from it. Drafts cannot be launched. Account quotas and identities remain unknown without a verified supported integration.

The wizard additionally stores task-access/network/approval preferences, never credentials. Remembered security summaries are not enforcement attestations. Startup readiness overrides only acknowledge advisory action gates; they do not grant OS access or a less-protected default environment. An override does allow starting an added account despite a failed readiness check. Rechecks reset overrides. Electron was upgraded to 45.8.3 on 30 December 2026, and `npm audit` then reported no known vulnerabilities.

## Offline operation and untrusted names

The app itself makes no network requests, except to an Ollama on this computer when you list its models. Claude Code contacts Anthropic as usual when the app opens a sign-in window or a session. Content policy and a request filter cover the interface, and the main process also refuses all host lookups because Chromium can make requests of its own. In Linux tests with Electron 45.8.3, the spellchecker tried to download a dictionary from Google's `redirector.gvt1.com` at startup, which would expose the user's IP address and system language. Spellcheck is now off with an empty language list, and the network log no longer shows the request. This was not measured on Windows. Downloads and device access are refused as well.

Process and file names are untrusted. Control, bidirectional and invisible characters are replaced before names reach the interface, the terminal or an export, so a crafted name cannot forge report lines or disguise an executable. The settings viewer compares file identity using full 64-bit identifiers.

## Starting Claude Code under an added account

On Windows the app can open a sign-in window (`claude auth login`) or a Claude Code session for an added account, and run `claude auth status` for it. The main process refuses a session until that account is signed in. The app never starts Claude Code under the existing login or signs it in or out. It runs the status command for that login only when the user presses **Check sign-in**; Claude Code may then update its own files.

- Each added account has its own `CLAUDE_CONFIG_DIR` under a random id in the data folder, outside the repository. Claude Code writes that account's credentials there; the app does not open them. The app adds no encryption of its own.
- Inherited `ANTHROPIC_*`, `CLAUDE*` and Bedrock token variables are removed from the started process, except the Git Bash path. Other environment variables are passed on.
- The interface sends only an account id and a working folder. The main process validates both and refuses network paths and linked login folders. Fixed executables receive argument arrays, never a shell command string.
- `claude.exe` is taken from `~/.local/bin` or an absolute `PATH` entry. Its signature is not checked, so a program planted there by the same user would be run.
- The interface receives the process id and start time, and from the status command the email, organization, plan, sign-in method, login end date and login folder path. These account details are shown on screen and kept in memory only; they are not stored, logged or exported. The app does store the names you give accounts, the e-mail address you register for each, their activity times and which started process belongs to which account, in its data folder. The sign-in check can prefill the address field, but the address is stored only when you save it. Other fields are dropped, and no password, code or token is passed on.
- The status command reads the stored login and does not contact Anthropic. An expired or revoked login can still show as signed in.
- Hooks, MCP servers and settings of the chosen folder apply to the started Claude Code. This separates logins; it is not a sandbox. See [Isolation strategies](IsolationStrategies.md).

## Rule sync between accounts

The Rules view adds rules from one account to another. It writes only into added accounts.

- **Reads:** when the user presses Preview, `CLAUDE.md`, `rules/**/*.md` and, if ticked, `settings.json` of the source and target. Only the permission lists are taken from the settings. The existing login can be the source.
- **Writes:** only into added accounts, never the existing login, and only after the user confirms the preview. The interface can name entries of that preview but cannot send text or paths to write. Linked folders are refused, and a file that changed since the preview stops the sync.
- **Undo:** `profiles/<id>/rules-undo.json`, outside the repository, keeps the earlier rule text and the added permission rules until the sync is undone completely. It is not encrypted.
- **Risk:** synced text instructs Claude, and an added allow rule lets Claude act without asking. Every allow rule, and any entry with hidden characters, starts unticked; the preview marks hidden characters. Review the source as carefully as your own rules. See [Rules sharing](RulesSharing.md).

## Compare and merge with a project

This is the only feature that writes to the normal `.claude` folder.

- **Reach:** in the normal folder only `CLAUDE.md` and `rules/**/*.md`; in a project chosen in the native picker only its known rule files. The interface names listed files and choices; it cannot send text or paths to write. Settings and credentials are out of reach, and links are refused.
- **Confirmation:** the user ticks each file, sees its complete new text and confirms. The main process writes only the exact result it last built for display. Writing stops if either file changed since it was compared.
- **Git projects:** copying rules into a project inside a git repository needs an extra confirmation, enforced in the main process. The app cannot recognise all personal details.
- **Backups:** `merges/` in the data folder keeps the earlier text of the last 20 merges, unencrypted.
- **Risk:** rules copied from a project into the normal folder apply to every project. Review text from a project you did not write.

## Registered e-mail addresses

Adding an account registers its e-mail address, because the address selects the account's Claude Desktop folder.

- **Storage:** `account-emails.json` in the data folder, outside the repository, in plain text. Programs running as the same user can read it. No password, token or login is stored with it.
- **Use:** the app and `tools/open-claude.ps1` read it on this computer only. Addresses are not sent, logged or exported. An address typed in an earlier version is moved there from the window's local storage.
- **Checks:** the main process accepts only known kinds of account ids and complete addresses, and refuses an address that another account already has.
- **Removal:** removing an account deletes its address first and stops if that fails. **Forget e-mail** deletes the address of any account, including the existing login, and keeps the account. At startup the app clears addresses whose account is no longer in its list. Login and Desktop folders stay.

## Opening Claude Desktop with a working folder

**With folder…** next to an account, or a second argument of `open-claude`, starts a new Code session in a chosen folder through Anthropic's documented link [`claude://code/new?folder=…`](https://claude.com/docs/desktop/deep-links).

- **Input:** in the app the folder comes only from the native picker, and the path is URL-encoded. No prompt text is sent with the link. `\\server` paths and a folder that is itself a link are refused in the app. The command accepts existing folders on a drive letter and does not check for links. Mapped network drives are allowed in both, because no login is stored in the working folder.
- **Trust:** the settings, hooks and MCP servers of the chosen folder can apply to the session. Anthropic says Desktop asks before it uses a folder that is not trusted yet; this app does not check that. Trust only projects you have reviewed.
- **Wrong login:** for an added account the link is passed to the separate Desktop window. This is untested on Windows. If a Desktop version ignores the separate data folder, the session can open in the normal Desktop under its login before the script can warn. Check the account shown in the window before you send anything.
- **Storage:** the last folder of each account is kept in the window's local storage, in the data folder outside the repository.

## Login locations

The **Login locations** dialog lists the folders on this computer that hold a Claude Desktop or Claude Code login, with login file names and change dates.

- **Reads:** it looks only at names and dates in known places and opens no login file. Linked folders are left out, so a linked `.claude` folder is not listed.
- **Reach:** the interface receives the folder paths to show and a random id per entry. It can only ask by id to open a listed folder in the file manager or to copy its path. The main process first checks that the entry was listed and is still a real folder.
- **Risk:** the paths can contain the Windows user name, and the dialog shows registered addresses. Neither is logged or exported by it. Check screenshots before sharing them. The listed files are credentials: do not copy or share them.

## Restoring the original Claude Desktop folder

Earlier versions could switch the account of the normal Claude Desktop by renaming its whole data folder. The app no longer offers that. Only the way back remains, and only while an original folder is set aside. The points below apply to it.

- It closes Claude Desktop after a confirmation that lists the local work it stops. It first asks Desktop to quit, then ends the processes that remain. Processes are matched by file location and start time, not by name.
- Only two known data locations are accepted, and linked folders are refused. The app does not open the contents, apart from copying Desktop's `.user-data*` location markers.
- Set-aside folders under `desktop/` in the data folder hold complete Desktop logins and local data. The app adds no encryption. **Deleting them destroys those logins and data.**
- If Desktop recreates its folder during a failed switch, that folder is kept as `desktop/unexpected-<id>`. Earlier versions could also leave `desktop/replaced-<id>` folders. Both kinds can hold logins and are never deleted by the app.
- If Cowork's background service keeps the folder locked, the app can stop that one service (`CoworkVMService`) after a further confirmation. Windows then asks for administrator permission. No other feature needs it.
- An interrupted switch is completed or undone on the next attempt, and `SWITCH-BACK.txt` explains the manual way back. Neither the data location nor the method is documented by Anthropic. See [Isolation strategies](IsolationStrategies.md).

## Separate Claude Desktop window per account

`open-claude.cmd` and a button in the app start a second Claude Desktop with its own data folder. The normal Desktop is not closed, and no login file is opened, moved or deleted.

- The e-mail address only selects the folder, `%APPDATA%\ClaudeAccount-<hash>`. The hash is shortened and unsalted, so someone who guesses the address can confirm it. Once addresses are registered, the script refuses an unknown one unless its folder already exists, so that a typing error does not create another empty Desktop.
- These folders hold complete logins and local data. The app adds no encryption. `%APPDATA%` can be copied to a server on managed computers with roaming profiles.
- The user can choose another folder in the native picker. It must be empty or carry this app's marker file for the same account. Git repositories, the project folder, network folders, folders used by Claude or by another account, and links into any of these are refused; cloud-synced folders only cause a warning. The git check runs again before each start, and for chosen folders also the marker, link and network-drive checks. The path is stored in `desktop-folders.json` in the data folder under the hash.
- Inherited `ANTHROPIC_*`, `CLAUDE*` and Bedrock token variables are removed. The started program gets `LOCALAPPDATA` in the `\\?\` form, a third-party workaround that programs started from that window inherit.
- The script checks that the separate folder is really in use and warns if not. To show whether a window is running, the app only looks for Desktop's `lockfile` in each account folder; it opens no file there. The user reported on 30 December 2026 that two Desktop windows ran side by side on Windows. Anthropic does not support this method. See [Isolation strategies](IsolationStrategies.md).

## Explicit project-settings preview

Routine diagnostics continue to inspect file existence without contents. The user can separately choose a project folder in the native picker to preview only `.claude/settings.json` and `.claude/settings.local.json`. Main-process code checks path components, refuses observed links, bounds input to 64 KiB, opens read-only, verifies file identity/change indicators and parses JSON without executing contents. The returned schema exposes finite allowed values, booleans and counts; environment values, rule contents, custom strings, helper commands and unknown keys are never returned or logged. Counts do not establish active hooks/MCP, and declarations do not establish effective policy. This viewer does not read user/global settings or credential stores; rule sync reads user settings as described above. Same-user hostile filesystem races are not claimed to be fully preventable with these portable Node APIs; this viewer writes nothing.

### Creating missing project settings

- **Writes:** only `.claude/settings.json`, `.claude/settings.local.json` and `.claude/.gitignore` in the folder chosen in the native picker, only if missing, and only after the user confirms the shown text. Files are opened in create-only mode, so a file that appears in the meantime is kept. There is no undo; delete the new files.
- **Content:** fixed in `src/settings-create.ts`. The interface can name files of the shown plan but cannot send text or paths. No account data, environment value or existing setting is copied in.
- **Refused:** linked folders, the home folder and any folder holding the normal Claude login's settings, and this app's data folder with the added accounts.
- **Limit:** the `.env` rules cover Claude's file tools and the shell file commands Claude Code recognises. Other commands and scripts can still read those files; the rules are not a sandbox. If git already tracks `settings.local.json`, an ignore file does not remove it.

## Projects, VS Code and local models

- **Writes:** only `.claude/settings.json`, `.claude/settings.local.json`, `.claude/.gitignore` and `.vscode/extensions.json` of a project, after the changes were shown. An existing file is changed only for the model: the app adds or removes its own `env` entries in `settings.local.json` and refuses if that file has other connection settings or changed since the preview. The other values of that file are not shown.
- **Folder:** projects are added in the native picker. Later the interface sends the remembered path, so it could name another folder; the refusals under "Creating missing project settings" and the fixed file names limit what that can do.
- **Network:** listing models is the only request the app makes itself. It goes to `127.0.0.1` or `::1` only, over plain HTTP, without redirects or proxy, and reads `/api/tags`, `/api/ps` and `/api/show`. None of them loads a model. If another address than port 11434 is used, port 11434 is also asked which models are loaded.
- **Local model:** `ANTHROPIC_AUTH_TOKEN` is set to the placeholder `ollama`. It is not a secret and replaces the Claude login in requests to that address. Any program on this computer that listens on that port receives the prompts. Claude Code itself can still contact Anthropic. The model also applies when Claude Code is started in that folder in any other way.
- **Account:** the project list with folders and account ids is kept in the window's local storage in the data folder, never in the project. The account reaches VS Code as `CLAUDE_CONFIG_DIR` of the new window, so terminals and extensions in that window see the folder path. Credential variables inherited from the app are emptied there for added accounts.
- **Check before opening:** `claude auth status` is compared with the registered e-mail address. A difference, a missing sign-in or a failed check needs a confirmation. Without a registered address there is nothing to compare, and with a local model the check is skipped. A project that is already open in VS Code keeps the account of that window; the app cannot see this.

## Mandatory dependency policy

Maintain one root npm manifest and lockfile. No independent nested npm projects, workspaces or Git submodules. All project tools and dependencies are installed locally; global npm installation/update/removal/linking is prohibited for this project. Existing host-global packages are left unchanged and excluded from the project audit. Node/npm are host prerequisites. Transitive node_modules packages remain necessary, locked and audited. No undeclared automatic tool downloads through npx/npm exec.

`npm run check:project` checks source layout and tracked Git submodules; install/build invoke the check. It excludes dependencies and generated output. It is a repository check, not an OS restriction: users can bypass lifecycle scripts or manually execute global commands outside this workflow. A single dependency tree improves audit coverage but does not guarantee security or CRA compliance.

The manager does not own Claude credentials. It neither opens credential files nor calls credential stores, keychains, DPAPI, browser cookies or authentication endpoints. Diagnostics record file existence only, which cannot establish authentication, so their status remains `unknown`. It reads sign-in status only through `claude auth status`, as described above.

Process enumeration requests name, PID, parent PID and start time on Windows. Command lines and process environment blocks are excluded. Parents provide integration hints only, not verified account associations. On Linux and macOS the start time comes from `ps` and has a resolution of one second. That is enough to label an instance, but it must not authorize ending a process there.

Environment collection uses a fixed list and records booleans. PowerShell and `ps` helper processes do not inherit `ANTHROPIC_*`, `CLAUDE*` or Bedrock token variables. A custom configuration directory is used only as a metadata path if absolute; it is never exported as an environment value. Configuration traversal checks ancestors for symlinks/junctions and skips linked paths. No recursive project or home-directory search occurs. Windows executable/runtime metadata enumeration is separate from configuration inspection and may follow installation links; it never reads authentication contents.

The collector does not write to Claude, its settings, registry, user environment or production directories. Running Electron necessarily creates manager cache/session data in the data folder outside the repository. Export creates manager reports only. Build and dependency installation create project-local files. No telemetry or application network service is implemented.

Exports reconstruct a fixed report schema. Home paths are replaced with `<HOME>`; email addresses and common token patterns are redacted. This is data minimization, not a guarantee of anonymous output: arbitrary custom path segments, installation directories and executable names can identify organizations/projects. Review before sharing. Raw utility errors/stdout are never displayed as errors or logged. Reports are not automatically uploaded.

Threats: local tampering with scripts or dependencies, malicious filesystem redirection, unusual secrets embedded in metadata, unsupported package layouts, and concurrent filesystem changes. The export directory check reduces accidental redirection but is not a race-proof defense against another process running as the same user. Phase 1 must not be used as a security boundary against a hostile same-user process. No recursive deletion of user data is implemented.

Electron is a privileged dependency. Keep it current, commit the lockfile, review dependency changes, and validate releases per OS. No administrator privileges are required, except to stop Cowork's service as described above. No auto-update, installer, startup registration or global protocol registration is included.
