# Implementation plan

1. Phase 0: establish authoritative sources, document documented behavior separately from host evidence, risks and unknowns. Keep original concept and record stack override.
2. Phase 1: shared typed diagnostics model, Windows metadata collector, partial Linux/macOS adapters, schema-based sanitization, CLI, sandboxed Electron UI, controlled report export, build and automated tests. Record actual validation and local findings.
3. Before Phase 2: review baseline and explicit approval. Implement managed-profile filesystem guard and child-process environment design, then a constrained Claude Code prototype. No general session-launch controls until isolation tests pass.
4. Phase 3: independent Desktop feasibility experiment only after its own approval and rollback plan. Unsupported results must stay unsupported.
5. Later MVP: profile metadata, simultaneous sessions, immutable identity, selection/focus, start-time-aware process ownership, tray and third-party launcher only after those foundations are validated. Never terminate unrelated processes.

Phase 1 is not the final MVP acceptance from concept.txt. Full isolation and concurrent-account acceptance require later phases. Installer/distribution builds and cross-platform release testing are also later work.
