# ClaudeProfileManager — mandatory project rules

- Write repository documentation, commit messages and pull-request descriptions in English by default. Preserve historical source specifications unless a translation is requested.

- Use one npm project at the repository root, with one package.json and one package-lock.json. No independent nested npm projects, npm workspaces, or Git submodules are permitted in maintained project sources.
- Install all project dependencies and developer tools locally. Never use global npm installation, update, removal or linking for this project. Do not rely on globally installed Electron, TypeScript or other project tools.
- Run tools through declared npm scripts and local node_modules. Do not use npx/npm exec to implicitly download undeclared packages. Node.js and npm themselves are host prerequisites.
- Leave existing global packages unchanged; they are outside the project's dependency audit. Transitive packages within node_modules are allowed and must remain included in the root lockfile and npm audit.
- Preserve the lockfile. Use npm ci for reproducible installs after the manifest and lockfile agree. Review install scripts and dependency changes; do not apply npm audit fix --force blindly.
- Dependency layout and a clean audit do not prove security. Resolve known vulnerabilities before release and validate platform behavior separately.
- Never keep information about any Claude account in this repository: no account names, email addresses, logins, tokens or per-account folders, in code, tests, docs, screenshots or commit messages. App account data is stored outside the project folder.
- The existing Claude environment is protected. Implement phases 0/1 only until the user explicitly authorizes a later isolation prototype. No token extraction/copying, login/logout, session launching, or production configuration changes.
