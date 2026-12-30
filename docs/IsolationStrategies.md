# Isolation strategies

## Documented manufacturer behavior

The [authentication documentation](https://code.claude.com/docs/en/authentication), reviewed 2026-12-30, describes separate configuration directories for concurrent claude.ai accounts. On Windows the documented `.credentials.json` location follows `CLAUDE_CONFIG_DIR`. The same page identifies an exception: keyless Claude Console sign-ins are stored outside that directory. This is a material reason not to claim complete isolation for all authentication types.

## Recommendation, not a local verification

For a later claude.ai subscription prototype, use a unique directory and an explicit child-process environment with `CLAUDE_CONFIG_DIR`; never change the user's persistent environment. The prototype must examine inherited authentication/provider variables, managed settings, project settings, hooks, plugins, MCP, caches and update behavior. A configuration directory is not an OS sandbox and does not isolate shared project files or all external integrations.

No additional login or logout was performed in phases 0/1. Complete Windows authentication isolation remains **not verified** on this host. Existing third-party applications are not modified; how they inherit environment and obtain credentials remains an open question. Global changes or copying credentials could affect them and are excluded.

## Desktop

Desktop is independent of Code. Official downloads include Windows/MSIX deployment, but the reviewed sources do not establish an independently isolated multi-account command-line profile mechanism. Do not equate Electron's generic `user-data-dir` flag with a supported Claude isolation contract. Single-instance IPC, browser login selection, URL callbacks, Credential Manager and updates require separate validation.

Separate OS user contexts or persistent VMs are candidates for stronger separation, not implemented or validated solutions. No OS account or VM is created. Desktop support remains unvalidated. Native vendor support would be preferable if established later.
