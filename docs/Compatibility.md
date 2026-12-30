# Compatibility

## Version evidence

| Product/version | Evidence | Status |
|---|---|---|
| Claude Code Windows product version 2.1.319.0 | Executable metadata observed locally; no CLI invocation | Detection evidence only, not a launch/isolation certification |
| Other Code versions | Heuristic metadata adapters | No verified runtime range |
| Claude Desktop | Known-path/package hints where accessible | Isolation unsupported/unvalidated |

The README lists this evidence explicitly. Manufacturer documentation for instruction loading is version-dependent; do not generalize a newer documented feature to an older detected executable. RulesSharing.md separates that research from local tests.

| Area | Windows | Linux | macOS |
|---|---|---|---|
| Electron/TypeScript source | Implemented | Implemented | Implemented |
| OS/version | Implemented | Implemented | Implemented |
| Process and parent hints | CIM, start timestamp | ps, start unknown | ps, start unknown |
| Code discovery | PATH EXE/CMD/PS1 metadata | Known binary paths | Known binary paths |
| Desktop discovery | Appx plus known executable paths | Configuration hint only | /Applications bundle hint |
| Claude version | File resource where available | Unknown | Unknown |
| .NET versions | Known shared-runtime folders | Not yet enumerated | Not yet enumerated |
| Credential/config contents | Never read | Never read | Never read |
| Authentication | Unknown | Unknown | Unknown |
| Native validation | See Validation.md | Pending | Pending |
| Isolation/session launching | Out of scope | Out of scope | Out of scope |

Windows package discovery is heuristic: MSIX names and executable paths can change. npm shims are identified but never executed or parsed. WSL installations are separate and are not inspected. A missing version or candidate is an explicit incomplete observation, not an installation failure. Binary version metadata is not proof of publisher authenticity.

Official [setup documentation](https://code.claude.com/docs/en/setup) describes native Windows, WSL and package-manager installation options. Historical npm/custom installations may still exist locally. See local diagnostic output for detected candidates; native installer origin cannot be inferred reliably from a PATH entry alone.
