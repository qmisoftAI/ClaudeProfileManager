# Accounts, instances and sessions

- **Account**: who you are signed in as. The only thing a user adds. "Existing login" is built in and stands for the login already on the computer.
- **Instance**: one running Claude, started under one account. It can run as several processes; the app counts the topmost Claude process of each branch.
- **Session**: one conversation inside an instance. The app cannot see sessions and never lists or adds them.

Exactly one account is active: the one new instances start under. Clicking an account makes it active. Clicking a process only shows its details. Several accounts can run at the same time, and changing the active account does not affect running instances.

## Interaction

The default view has a persistent navigation rail, overview counters, account list, a separate searchable process tree, and a detail panel. The active account is conveyed by a contrasting row, left border, Active badge and accessible selected state; it is not conveyed by colour alone. Keyboard users can move with arrows, Home and End. Native dialogs provide focus containment and Escape dismissal. Ctrl/Cmd+N opens the preparation dialog. The layout rearranges its detail panels at narrower window sizes and honours reduced motion and forced colours.

Adding an account requires only a name; default folder and colour are optional. The new account becomes active. Accounts never acquire a Running badge. Sign in opens only Claude's login. Start Claude Code opens a session and stays disabled until the account is signed in. Check sign-in asks Claude Code for its status and refreshes the account details. For the existing login it runs only when pressed. Signing in and starting are not offered for the existing login. Removing an account requires a second explicit confirmation, makes the existing login active, and leaves the account's login folder and running processes alone.

Account metadata is versioned, validated and projected onto a fixed allowlist when restored from local storage; extra properties are dropped. Local storage lives in the manager's data folder outside the repository (see IsolationStrategies.md). Drafts from earlier versions are converted to accounts. Storage failures are shown and do not pretend an account was saved. No cloud sync, credential data or arbitrary process parameters are stored. No fixed row cap is imposed; browser storage and OS resources remain practical limits.

## Observation and identity

The main process exposes sender-validated read-only observation and explicit native-picker settings preview. Collection is shared rather than overlapped. The list includes Claude, non-Claude descendants at arbitrary depth and labelled immediate parent context. Unrelated sibling applications are excluded. Reported parent IDs are snapshot hints, not an account mapping or authority for process control. No process termination or external window focus is exposed. An instance shows its account only when this app started it, matched by PID and start time.

The process list starts closed on every start and shows one line: how many instances run and for which accounts. Branches start closed as well; only a parent that started Claude stays open. **End process…** acts on the selected row after a confirmation. Closing the list clears the selection.

Tree rows expose accessible levels, selection, sibling position and expansion state. Left/right arrows expand/collapse or navigate to visible children/parents. Type filters and alias/executable/PID search retain matching ancestors and temporarily expand their paths; collapse is disabled while those matches require expansion. Missing parents create roots, cycles are broken and impossible parent/child chronology is not attached. Stable PID ordering reduces reordering between observations.

Aliases are separate versioned local metadata. Executable name and PID remain visible after renaming. Known start times permit persistence; otherwise an alias expires on the next successful observation. Alias validation never changes account identity. Adding an account uses a three-step wizard with remembered security preferences, optional default-folder notes and a final review. Preferences are saved but not applied to any process yet.

Polling is sequential with an eight-second delay after each completed request. It pauses for hidden documents and for the Diagnostics view. In-flight collection may finish after a view change; it is not cancelled by terminating an OS utility. A successful empty snapshot and an inaccessible snapshot are distinct states. On failure, last-known rows are retained but Running badges are replaced by Status unknown and counts are unavailable. Only a fresh successful observation can restore Running.

An observed row is identified by PID plus process start timestamp. If a timestamp is unavailable, the selection is cleared on the next successful snapshot rather than asserting continuity across possible PID reuse. Rows are observations, not verified account or conversation mappings; several helper processes may belong to one application session. Filtering preserves the selection without changing or ending any process. Unchanged rows are not rebuilt on every poll, preserving keyboard focus.

## Account restrictions

The UI displays explicit unavailable/unverified values for remaining allowance, reset time and plan/model access. It does not invent progress percentages or infer an account from a process. Context-length and account usage constraints are different concepts; a new conversation or process is not an increase in account allowance.

Official documentation describes shared usage across Claude product surfaces and plan-dependent time windows, model allowances and access restrictions. These facts are explanatory text, not live account data. No quota endpoint, token extraction, automatic account rotation or billing change is implemented.

Sources reviewed **30 December 2026**, using ChatGPT web search and direct official-page retrieval:

- [Anthropic: How do usage and length limits work?](https://support.claude.com/en/articles/11647753-how-do-usage-and-length-limits-work): account usage versus conversation length, shared allowance, and variable limits.
- [Anthropic: Use Claude Code with your Pro, Max, or Ultra plan](https://support.claude.com/en/articles/11145838-use-claude-code-with-your-pro-max-or-ultra-plan): shared subscription usage and plan-dependent restrictions.

Exact quotas and plan names can change; they are not hardcoded as account facts. A future status integration must establish an officially supported mechanism and display its source, freshness and failure state before reporting actual remaining usage.

## Verification

`npm test` covers account validation/restoration, the active account, instance counting, absence of an arbitrary row limit, filtering, immutable selection, parent-process exclusion, failed versus empty observations, PID reuse and unavailable timestamps. `npm run test:ui` builds and runs an isolated hidden Electron renderer test with synthetic process fixtures and separate test-only local storage; it never starts Claude. It checks row selection, adding and activating accounts, the start and sign-in buttons against synthetic handlers, draft migration, filtering and loss-of-observation badges. See Validation.md for actual execution results and remaining platform gaps.
