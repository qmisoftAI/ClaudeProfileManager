# Security policy

## Supported versions

Only the latest commit on `main` is maintained. There are no packaged releases yet. The project is maintained in spare time, so no response time or support period is promised.

## Reporting a vulnerability

Please do not open a public issue for a suspected vulnerability. Use **Report a vulnerability** under the repository's **Security** tab ([private report form](https://github.com/qmisoftAI/SmallTeamDesk/security/advisories/new)).

Include the affected commit, operating system, steps to reproduce and the likely impact. Remove tokens, account names, email addresses, rule texts and personal paths from logs, diagnostic exports and screenshots first. The app shows account details on screen.

## What happens next

1. The report is reviewed privately and reproduced if possible.
2. A confirmed vulnerability is fixed on `main` with a regression test where practical.
3. The fix is disclosed in a GitHub security advisory describing the affected versions, impact, severity and the action users should take. Reporters are credited if they wish.

Vulnerabilities in Electron, Node.js or npm packages should be reported to those projects. Please still tell us if this app is affected.

## Getting security fixes

The app has no automatic update and makes no requests to the internet of its own, so it cannot announce updates. Watch the repository's security advisories. To update, close the app, pull the latest `main`, then run `npm ci` and `npm start`.

## Removing the app and its data

**First restore your original Claude Desktop login.** If an earlier version of this app switched the account in Claude Desktop, your original login and its local data may be set aside in `ClaudeProfileManager\desktop\existing`. Deleting the data folder would then destroy them. In the app, choose **Existing login** and press **Put my original folder back…**, or follow `SWITCH-BACK.txt` in the data folder. Before you continue, check that `desktop\existing` is gone and that Claude Desktop opens signed in with your chats. If it shows a login screen, keep the data folder, because switching is experimental. Also keep any `desktop\unexpected-*` or `desktop\replaced-*` folder until you have checked it, because it can hold a login and local data. The other folders under `desktop` hold the Desktop logins and local data of added accounts.

Deleting the project folder does not remove everything. Close the app and any Claude Code windows it opened, then delete:

1. the data folder: `%LOCALAPPDATA%\ClaudeProfileManager` on Windows, `~/Library/Application Support/ClaudeProfileManager` on macOS, or `$XDG_DATA_HOME/ClaudeProfileManager` (by default `~/.local/share/ClaudeProfileManager`) on Linux;
2. on Windows, the `ClaudeAccount-*` folders in `%APPDATA%`, or in `%LOCALAPPDATA%\Packages\Claude_*\LocalCache\Roaming`. Each holds the login and local data of a separate Claude Desktop window. Close that window first. If you chose another folder for an account, delete that one too: it contains a file named `.claude-profile-manager`, and `desktop-folders.json` in the data folder lists its path;
3. the project folder, which holds diagnostic exports in `reports/` and may hold data from earlier versions in `.runtime/`.

**The data folder contains login credentials and e-mail addresses.** `account-emails.json` lists the address of each registered account in plain text. Claude Code stores the sign-in of each added account under `profiles/`, and the app keeps an undo copy of synced rules there. `desktop/` holds set-aside Claude Desktop data, and `merges/` holds the earlier text of merged rule files. Do not share, sync or commit it. Removing an account in the app deletes its address but not its login folder. **Forget e-mail** deletes one address and keeps the account. To delete all of them, close the app and delete `account-emails.json`. Deleting a login folder does not by itself revoke the sign-in, so sign out of that account in Claude Code first.

The app does not start Claude Code under your existing login or sign it in or out. Two features can change files that belong to your existing setup, each only after you confirm:

- **Compare and merge** can write `CLAUDE.md` or files under `rules/` in your normal `.claude` folder, and rule files in a project you choose.
- **Put my original folder back** appears only if an earlier version set your original Claude Desktop folder aside. It closes Claude Desktop, sets the folder in use aside and starts Desktop again with the original one.

Rule sync can read your existing rules when you choose them as the source. If you press **Check sign-in** for that login, Claude Code runs its status command and may update its own files there.
