# Phase 0 feasibility report

Reviewed 2026-12-30. This is documentation research plus passive local metadata, not an account-isolation experiment.

## Evidence and recommended scope

| Question | Finding | Evidence level |
|---|---|---|
| Current Code installation | See Validation.md and local report; executable/shim candidates do not prove installer origin | Local metadata |
| Official isolation mechanism | CLAUDE_CONFIG_DIR is documented for multiple claude.ai accounts | Manufacturer documentation [1] |
| Complete Windows authentication isolation | Not verified locally; keyless Console sign-ins are explicitly outside this boundary | Documentation plus open verification [1] |
| Third-party effects | Child-only environment should limit inheritance changes; project/managed settings and authentication selection can still be shared | Design inference; integrations unknown |
| Independent Desktop instances | No reliable isolated profile contract established in the reviewed sources | Open question [4] |
| Recommended approach | Later controlled Code prototype with child environment, then independent Desktop investigation | Architecture decision |
| Reliable initial deliverable | Metadata diagnostics, unknown auth status, risk summary, JSON/text reports | Implemented Phase 1 |
| Further investigations | Auth method/version, hooks/plugins/MCP, updater/cache scope, OAuth callback routing, process trees, Linux/macOS native behavior | Not tested |

## Risk matrix

| Risk | Impact | Likelihood before validation | Mitigation |
|---|---|---|---|
| Global auth/config mutation | Critical | Unknown | No Claude launch/login/logout or production writes in Phase 1 |
| Inherited auth/provider settings defeat intended identity | High | Host dependent | Presence warnings; later explicit environment design |
| Console login stored outside config directory | High | Auth-method dependent | Do not claim universal isolation; constrain future supported methods |
| Project hooks/MCP/shared settings affect sessions | High | Host dependent | Treat config-dir as settings routing, not security sandbox |
| Desktop callback reaches wrong instance | High | Unknown | Keep Desktop unsupported until independent tests |
| Secret exposure in diagnostics | High | Low with metadata policy | No config contents/args/env values; sanitize and review exports |
| Missing/custom install gives false absence | Medium | Plausible | Mark partial discovery and unknown versions |
| OS behavior differs | High | Unknown | Separate native validation before platform support claims |

## Terms and limits

The manager does not automate account rotation, bypass limits, impersonate an OAuth provider or transfer secrets. Only the official client would perform future approved login. [5] was reviewed for account/access and service-use obligations; this research is not a legal determination that any future multi-account workflow is permitted. Recheck current terms and organization policy before release.

## Sources

1. [Claude Code authentication](https://code.claude.com/docs/en/authentication): multiple accounts, credential locations, authentication precedence and Console exception.
2. [Claude Code advanced setup](https://code.claude.com/docs/en/setup): Windows/WSL and package-manager options, native updater behavior.
3. [Claude Code settings](https://code.claude.com/docs/en/settings): personal/project/managed settings and precedence.
4. [Official Claude downloads](https://claude.com/download): Desktop distributions and Windows enterprise deployment links; no proof of profile isolation.
5. [Anthropic Consumer Terms](https://www.anthropic.com/legal/consumer-terms): account and service-use conditions; retrieved page effective 2025-10-08.
6. [Electron security](https://www.electronjs.org/docs/latest/tutorial/security): sandboxing, context isolation, navigation, IPC and renderer protections.

No source establishes that this particular installed version fully isolates every credential provider, update artifact or third-party integration. No missing section of that verification is inferred from filenames.
