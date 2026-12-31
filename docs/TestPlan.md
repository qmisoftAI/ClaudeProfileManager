# Test plan

## Session overview

Additional coverage now includes non-Claude descendants and parent-context labelling, alias persistence without PID reuse, cycles/missing parents, search ancestor retention, security-preference validation, unavailable account verification, bounded/sanitized JSON previews, and nonfatal readiness failures with explicit overrides. Native acceptance must test startup errors/override reset, wizard step validation and remembered summary, alias editing, left/right tree navigation, settings picker cancellation/errors and persistence failures. None of these tests is an account-isolation test.

Creating missing project settings is covered by `settings-create.test.ts` and the UI test, both in temporary projects. Native acceptance on Windows: choose a test project without `.claude`, create the files, check that `git status` does not list `settings.local.json`, and confirm with `/status` in Claude Code that both files load. Choosing the home folder must be refused.

`npm test` also covers live snapshot projection, parent exclusion, empty versus failed observations, selection continuity across PID reuse/unknown timestamps, draft restoration, bounded field validation, no arbitrary row cap, filtering and nonmutation of other rows. `npm run test:ui` exercises the sandboxed renderer in an isolated hidden Electron window with synthetic process fixtures: active highlight, unchanged Running peers, new draft creation, search and stale-status badges. No production process is launched or controlled. Run this on each target platform; an executable that cannot start in the restricted environment is an unresolved UI validation gap, not a passing acceptance result.

Run `npm test` for TypeScript compilation and automated tests. Tests cover fixed-schema export, home/email/common-token redaction, authentication-environment risk reporting, unknown authentication status, readable report completeness, missing-file handling, and refusal to traverse a linked configuration ancestor. Temporary fixtures stay inside the project and are removed after the test. A link test explicitly skips if the OS denies link creation.

Run `npm run check` for a separate type check. Run `node dist/cli.js --json` for a local read-only collection. Verify unavailable metadata is shown as partial, no secret values are present, versions remain unknown when resources are absent, and detected process parents are not represented as managed sessions. Do not execute discovered Claude binaries as part of this test.

Desktop acceptance: `npm start`; run diagnostics; verify loading/disabled states, keyboard focus, readable risks, and both export formats. Confirm exports appear only in project `reports/`; no login window or Claude instance should appear. Verify new-window/navigation requests and remote requests are blocked. Repeat natively on Linux/macOS before claiming platform validation.

Failure cases: denied CIM/Appx, no Claude installation, multiple PATH candidates, unavailable/linked config directory, malformed metadata, no file version, permission-denied export, linked reports directory, and duplicate concurrent scan requests. Diagnostics should remain partial or fail without production writes.

## Phase 2 test with one account (approved, not executed)

1. Note that the existing Claude Code still works in a normal terminal, and which account `/status` shows.
2. In the app, add an account and press Sign in. Start Claude Code must stay disabled until this has succeeded. Sign in as the second account. The browser may already be signed in as the first one, so check the account before approving.
3. The app must say Signed in and show the second account's email. Press Start Claude Code and run `/status` in the new window: it must show the second account.
4. Run `/status` in a normal terminal again: it must still show the first account.
5. Use both windows at the same time, close and reopen both, and repeat steps 3 and 4.
6. Check that the existing third-party applications still work.

On Linux and macOS the steps are the same. Also check that the new window is a normal terminal, and on macOS that the first account is still signed in afterwards, because both logins are in the Keychain.

Stop at the first unexpected result. Rollback: close the new window and remove the account in the app. Its login folder under `profiles/` can then be deleted by hand. Do not delete anything in the normal `.claude` folder.

## Phase 2 gate conditions

Obtain explicit user approval for a separate prototype. Record baseline application health without reading/copying tokens. Use one fresh profile, a separate empty test work directory and child-only environment. Test official login, account identity via supported status mechanism, parallel existing-session health, logout confined to the test profile, inherited provider settings and restart behavior. Stop on any cross-profile effect.

Rollback: close only positively identified prototype processes after user action; remove only manager-owned test data through a verified path guard; leave production credentials/configuration untouched. A baseline copy of credentials is not an acceptable rollback. Phase 3 Desktop requires an independent test and rollback plan.

## Claude Desktop tests (with the user present)

Separate windows:

1. Run `open-claude` with an added account's e-mail. A second Desktop opens next to the normal one. (Passed on 2026-12-30, reported by the user.)
2. Sign in there with e-mail and code, close the window, run the command again. It must open without a login.
3. Open the normal Desktop from the Start menu. It must still show its own account.

Putting the original folder back, only if the app says it is set aside:

1. Finish or stop Cowork and Claude Code work in Desktop, restart Windows and do not open Claude or Chrome.
2. Start the app, choose **Existing login**, press **Put my original folder back…**, check the list, confirm.
3. Desktop must open with the original account and its earlier settings. A login screen is possible if that login has ended.

Stop at the first unexpected result. If the app cannot finish, follow `SWITCH-BACK.txt`. Do not delete a set-aside folder.

## Process list tests (Windows, with the user present)

1. Open the normal Desktop and one added account. Open **Running Claude**. Each window must show its own registered address; the normal one shows the address saved for Existing login, or "Existing login".
2. Start a Claude Code session that may be lost. Select it, press **End process…**, check the text, cancel. It must keep running.
3. Repeat and confirm. Only that session must end.
4. Select a Claude process, press **End process…**, close that Claude yourself, then confirm. The app must say that it has already ended.

Stop at the first unexpected result.

## Project tests (with the user present)

Automated tests use a made-up Ollama, sign-in status and VS Code. With the real programs, on Windows and on Linux:

1. Add a test project, keep **Claude**, save, and press **Open in VS Code**. Run `/status` in the extension: it must show the existing login.
2. Choose an added account for the project, close its VS Code window, open it from the app. `/status` must show the added account. Open another folder from VS Code itself: it must still use the existing login. Repeat with VS Code closed at the start.
3. Choose an account that is signed in with another address than the registered one. The app must warn before VS Code opens.
4. Choose a local model. `ollama ps` must be unchanged after listing the models. Set the same context length in Ollama, open the project, trust the folder and ask something. `/status` must show the local address.
5. Switch back to **Claude** and reload the window. The model settings must be gone from `.claude/settings.local.json`, and other entries must still be there.

Stop at the first unexpected result.
