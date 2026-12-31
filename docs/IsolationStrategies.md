# Isolation strategies

## Documented manufacturer behavior

The [authentication documentation](https://code.claude.com/docs/en/authentication), reviewed 2026-12-30, describes separate configuration directories for concurrent claude.ai accounts. On Windows the documented `.credentials.json` location follows `CLAUDE_CONFIG_DIR`. The same page identifies an exception: keyless Claude Console sign-ins are stored outside that directory. This is a material reason not to claim complete isolation for all authentication types.

## Recommendation, not a local verification

For a later claude.ai subscription prototype, use a unique directory and an explicit child-process environment with `CLAUDE_CONFIG_DIR`; never change the user's persistent environment. The prototype must examine inherited authentication/provider variables, managed settings, project settings, hooks, plugins, MCP, caches and update behavior. A configuration directory is not an OS sandbox and does not isolate shared project files or all external integrations.

No additional login or logout was performed in phases 0/1. Complete Windows authentication isolation remains **not verified** on this host. Existing third-party applications are not modified; how they inherit environment and obtain credentials remains an open question. Global changes or copying credentials could affect them and are excluded.

## Phase 2 prototype (approved 2026-12-30, not yet tested with a real second login)

`src/launcher.ts` gives every added account its own `CLAUDE_CONFIG_DIR`, set only in the environment of the started process. Data lives outside the repository:

| Platform | Folder |
| --- | --- |
| Windows | `%LOCALAPPDATA%\ClaudeProfileManager` |
| macOS | `~/Library/Application Support/ClaudeProfileManager` |
| Linux | `$XDG_DATA_HOME` or `~/.local/share`, then `ClaudeProfileManager` |

`app/` holds the manager's own data, including the account list. `profiles/<id>/code/` is an account's login folder; Claude Code writes `.credentials.json` there, and this app never opens it. Folder names are random ids, not account names.

- Inherited `ANTHROPIC_*`, `CLAUDE*` and Bedrock token variables are removed from the child, because they override a stored login. `CLAUDE_CODE_GIT_BASH_PATH` is kept.
- On Windows only a native `claude.exe` is started. Shims are not supported.
- On Linux and macOS `tools/start-claude.sh` runs in a new terminal window, removes the variables above again, because a terminal or shell profile can bring its own, sets `CLAUDE_CONFIG_DIR` and then becomes Claude Code. It reports its process id through a private temporary folder in the data folder, which is deleted afterwards. Linux uses `x-terminal-emulator` or a known terminal; macOS uses Terminal. On macOS Claude Code keeps logins in the Keychain, with [a separate entry per folder](https://code.claude.com/docs/en/authentication); this has not been tested.
- `claude auth status` runs for added accounts, and for the existing login only when the user presses Check sign-in (approved 2026-12-30). In a Linux test it changed no file in a login folder already in use; in a new folder Claude Code writes its own bookkeeping files. For added accounts a result counts only if its `configDirectory` is the account's folder, which needs Claude Code 2.1.268 or later. The command reads the stored login and does not contact Anthropic, so a login that ended on the server can still show as signed in. Email, organization, plan, sign-in method, end date and login folder are shown in the window. They are kept in memory only, never logged, exported or stored.
- Signing in is a separate step: a window runs only `claude auth login` for that account, and the app never sees the password or code. A session is refused, in the main process too, until the account is signed in.
- Claude Code does not report when a login happened. "Last login" is the time this app saw its own sign-in window succeed.
- Managed settings, project settings, hooks and MCP servers of the chosen working folder still apply. This is separation of logins, not a sandbox.
- Keyless Claude Console sign-ins are stored outside the folder and are not separated.

## Desktop

Desktop is independent of Code. Official downloads include Windows/MSIX deployment, but the reviewed sources do not establish an independently isolated multi-account command-line profile mechanism. Do not equate Electron's generic `user-data-dir` flag with a supported Claude isolation contract. Single-instance IPC, browser login selection, URL callbacks, Credential Manager and updates require separate validation.

Separate OS user contexts or persistent VMs are candidates for stronger separation, not implemented or validated solutions. No OS account or VM is created. Running two Desktop accounts at the same time remains unsupported. Native vendor support would be preferable if established later.

### Opening Desktop for an account by e-mail (experimental, preferred)

`open-claude name@example.com` (`open-claude.cmd`, `tools/open-claude.ps1`) and the button "Open Claude Desktop" next to each account start a second Claude Desktop next to the normal one. Nothing is closed or moved. Without an e-mail, the command opens the normal Desktop.

- **Folder:** `--user-data-dir=%APPDATA%\ClaudeAccount-<hash of the e-mail>`. The address only selects the folder; it is not written there or sent anywhere. Registered addresses are in `%LOCALAPPDATA%\ClaudeProfileManager\account-emails.json`; once there are any, the command refuses unknown ones unless their folder already exists.
- **Running or not:** Desktop keeps a `lockfile` in its folder while it runs, also when its window is hidden in the tray. The app only looks at whether the file exists. Opening a running account again should bring its window to the front.
- **Changing the folder:** the app shows the folder of each account and can point to another one ("Change folder…"). The old folder is neither moved nor deleted. Folders inside a git repository, the project folder, folders Claude or this app uses, network folders, links, another account's folder (or one inside or around it) and folders with other files are refused. A folder is accepted only if it is empty or holds this app's marker file `.claude-profile-manager` for the same account. The marker and the git, link and network checks are repeated before every start. Cloud-synced folders and folders outside `AppData\Roaming` (Cowork is [reported](https://github.com/vodongha/claude-desktop-clone) to need it) get a note. The choice is stored in `%LOCALAPPDATA%\ClaudeProfileManager\desktop-folders.json` under the hash, without the address.
- **The Start menu's Claude** keeps its own folder; we know no supported way to redirect it. Only this command, the button or an own shortcut opens another folder.
- **Newer versions** ignore that option ([issue](https://github.com/anthropics/claude-code/issues/103068)) unless the started process gets `LOCALAPPDATA` in the `\\?\` form ([third-party finding](https://github.com/thomasog/multi-claude/pull/2)). Programs started from that window inherit it. The script checks that the separate folder is really used and says so if not.
- **First sign-in:** the browser's `claude://` link always goes to the normal Desktop ([issue](https://github.com/anthropics/claude-code/issues/98549)). Use e-mail and "Sign in with a code"; Google and company sign-in would reach the wrong window.
- **Seen on Windows (2026-12-30, Desktop 20.10192.1.0, reported by the user):** the command opened a second Desktop, and both ran in parallel.
- **Not established:** reopening without a new login, updates, and Cowork in the second window (reports say only one Cowork VM runs at a time).
- Putting the original folder back, described below, closes these extra windows too.

### Working folder for a new Code session

- **Normal Desktop:** Windows opens the [documented link](https://claude.com/docs/desktop/deep-links) `claude://code/new?folder=<path>`. Desktop ignores network (`\\server`) paths, and this app refuses them. A mapped network drive with a letter is allowed. Desktop asks before it uses a folder that is not trusted yet.
- **Added account:** Windows always gives such links to the normal Desktop. The script therefore passes the link as an argument to `Claude.exe` together with that account's `--user-data-dir`. Desktop should hand it to the window that uses this folder. This is not documented and **not tested on Windows yet**. If it does not work, the folder is chosen in Desktop; the app offers its path to copy.
- **First start of an account:** the link is left out until Desktop has been set up there.

### Login locations shown by the app

| Login | Windows 11 | Ubuntu 24 |
|---|---|---|
| Normal Claude Desktop | `%LOCALAPPDATA%\Claude-Data\Claude_<publisher>`; older: `%LOCALAPPDATA%\Packages\Claude_<publisher>\LocalCache\Roaming\Claude` or `%APPDATA%\Claude` | `~/.config/Claude` (or `$XDG_CONFIG_HOME/Claude`) |
| Desktop window of an added account | `%APPDATA%\ClaudeAccount-<hash>`, possibly redirected into the package folder, or the chosen folder | Not available in this app |
| Set aside by the earlier switch | `%LOCALAPPDATA%\ClaudeProfileManager\desktop\...` | - |
| Claude Code, usual login | `%USERPROFILE%\.claude\.credentials.json` | `~/.claude/.credentials.json` |
| Claude Code, added account | `%LOCALAPPDATA%\ClaudeProfileManager\profiles\<id>\code\.credentials.json` | `~/.local/share/ClaudeProfileManager/profiles/<id>/code/.credentials.json` |

The Claude Code paths are [documented](https://code.claude.com/docs/en/authentication); `CLAUDE_CONFIG_DIR` changes them. [Claude Desktop for Linux](https://code.claude.com/docs/en/desktop-linux) is a beta and saves its sign-in with the system keyring. Its folder is not in that page; it is taken from a [report](https://github.com/anthropics/claude-code/issues/80494) that names `~/.config/Claude/logs/main.log`. The dialog has not been run on a real Windows 11 or Ubuntu 24 desktop yet.

### Putting the original Desktop folder back (earlier account switch)

The app no longer offers to switch the normal Desktop to another account (ADR-022). It only offers the way back, and only while the original folder is set aside. Keeping the current folder is also safe: chats belong to the Claude account; earlier Desktop settings and local Cowork data stay in the folder that is set aside. The notes below describe the code that remains for this.

`src/desktop-switch.ts` exchanges Desktop's data folder; `tools/desktop-control.ps1` reports, closes and starts Desktop. Neither the data location nor this method is documented by Anthropic.

- **Finding the folder:** third-party reports place it in `%LOCALAPPDATA%\Claude-Data\<package family>` ([report](https://github.com/thomasog/multi-claude/pull/2)), or earlier in the package's `LocalCache\Roaming\Claude`. The app accepts only these two, and only the one holding Chromium's `lockfile` while Desktop runs. No match, two matches or a changed location stops the switch.
- **Set-aside folders:** `%LOCALAPPDATA%\ClaudeProfileManager\desktop\existing` or `...\<account id>`. Folders are renamed on the same drive, so a login is never duplicated. A new account starts with an empty folder plus any `.user-data*` location markers found in the folder in use. On the test computer the only marker is in the older package folder, which is left alone.
- **Locked folder:** if the folder cannot be moved, Windows' Restart Manager names the programs that hold it. Third-party reports describe Cowork's `CoworkVMService` keeping files open after Desktop quits ([report](https://webiano.digital/claude-desktop-on-windows-has-no-single-command-to-stop-background-tasks/)); that is the likely cause on the test computer, not a confirmed one. The app offers to stop that service only in a second confirmation, and Windows then asks for administrator permission. Its settings are not changed.
- **Not verified:** the app knows which login folder Desktop uses, not who signed in there, because it does not open Desktop's files. The UI therefore says "in use" and never claims a verified account.
- **Closing:** Desktop is first asked to quit with Windows' session-end message, because closing its window only hides it; processes that remain are ended. Desktop must stay gone for two checks in a row before a folder moves; if something starts it again, it is closed again. If it stays open, nothing moves, the app names what is still running, and only a second confirmation forces it.
- **Chrome helper:** Chrome runs `chrome-native-host.exe` from Desktop's data folder and can restart it. It is stopped for the move and listed separately; Chrome itself is left alone.
- **Failure:** Windows refuses to rename a folder with an open file, so a move happens whole or not at all. A failed second move restores the previous account. `desktop.json` records a switch in progress, and the next attempt completes or undoes it.
- **Way back without the app:** `%LOCALAPPDATA%\ClaudeProfileManager\SWITCH-BACK.txt`, written before the first move.
- **Per account:** chats shown, Cowork data, Desktop settings and its Claude Code session list. Claude Code in a terminal keeps its own login.
- **Not established:** behaviour of Cowork's background service, whether Desktop recreates its folder as expected, and whether a set-aside login stays valid for a long time.

