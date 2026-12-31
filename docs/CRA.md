# Non-binding information on the Cyber Resilience Act (CRA)

Source review date: **30 December 2026**, reference timezone Europe/Berlin. This information has not been legally reviewed. It provides general orientation only, not legal advice, a binding classification, or proof or assurance of CRA conformity.

## Nature of the project

SmallTeamDesk is developed in the author's spare time without monetisation, with the aim of helping others. The source code is publicly available under the [MIT License](../LICENSE). Use, modification and redistribution, including commercial use, are permitted subject to that licence.

## Third-party use and redistribution

Our non-binding understanding is that third parties making derived products available on the EU market in the course of a commercial activity may incur their own CRA obligations. Their specific role, for example manufacturer, importer or distributor, and the circumstances of supply determine the applicable obligations. An open-source licence does not certify regulatory conformity of a derived product.

Exclusively internal use or adaptation for one's own use generally does not create CRA manufacturer obligations solely because of that use, provided there is no relevant making available on the market. Other legal or organisational obligations may still apply. Integration into a subsequently marketed product differs from purely internal use.

Classification depends on the individual case and applicable law. Review it again if the distribution or business model changes.

## Applicability and dates

Checked against the Official Journal text of Regulation (EU) 2024/2847 on 30 December 2026.

**Working assumption: the manufacturer obligations do not currently apply.** The Act covers products supplied "in the course of a commercial activity" (Article 3(22)). Recital 18 says that providing free and open-source software that its manufacturer does not monetise should not be considered a commercial activity. This rests on the project staying open source and unmonetised, as stated above.

Reassess before any of these changes:

- charging for the app, or for support beyond recovering actual costs (recital 15);
- using the app as a platform to monetise other services, or bundling it with a paid product or service (recital 15);
- accepting donations that exceed costs with the intention of making a profit (recital 15);
- requiring personal data for purposes other than security, compatibility or interoperability (recital 15);
- a company taking on sustained support of the app for commercial use by others. It could then be an open-source software steward (Article 3(14), recital 19).

The source is published under the `qmisoftAI` GitHub organisation. That alone does not decide the question, but who publishes the app, and whether it promotes paid services, are facts to confirm in a legal review.

| Date | What applies |
|---|---|
| 11 June 2026 | Rules on conformity-assessment bodies (Chapter IV) |
| 11 September 2026 | Manufacturers must report actively exploited vulnerabilities and severe incidents (Article 14): early warning within 24 hours, notification within 72 hours, then a final report. Article 69(3) extends this to in-scope products placed on the market before 11 December 2027 |
| 11 December 2027 | All remaining obligations (Article 71) |

## Technical readiness

This is a gap list against Annex I, not a conformity assessment.

| Annex I topic | Status | Evidence or gap |
|---|---|---|
| No known exploitable vulnerabilities, I(2)(a) | Met on 30 December 2026 | `npm audit` reported none after the upgrade from Electron 40.10.6 to 45.8.3. This needs repeating, because new advisories appear regularly |
| Secure defaults, I(2)(b) | Partly met | Sandboxed renderer, no Node integration, permissions denied. Starting or signing in to Claude Code is a user action, for added accounts only. Rule sync, merging rules and restoring the original Claude Desktop folder each need a confirmation, and permission rules are off by default. No in-app reset |
| Security updates, I(2)(c), II(7) | Gap | No packaged or signed release, update notice or update mechanism |
| Confidentiality and data minimisation, I(2)(e) and (g) | Partly met | The app does not read credential contents, and exports are redacted. Rule sync and merge backups keep earlier rule text unencrypted outside the repository. Account details from the status command are shown on screen and kept in memory only. The e-mail address registered for each account is stored in plain text in the data folder, because it selects that account's Desktop folder; it is not sent, logged or exported. Login folders of added accounts, set-aside Claude Desktop folders and `ClaudeAccount-*` folders hold credentials; the app adds no encryption to them or to the account list |
| Integrity, I(2)(f) | Gap | No code signing or integrity check of the installed app |
| Limited attack surface, I(2)(j) and (k) | Partly met | The app itself makes no network requests except to a local Ollama on request; restricted IPC and content policy. It starts `claude.exe` without checking its signature. Electron fuses need a packaged build |
| Availability, I(2)(h) | Partly met | Merges have backups, and an interrupted Desktop folder restore can be recovered. It depends on undocumented Desktop behaviour |
| Security logging, I(2)(l) | Gap | No security event log |
| Data removal, I(2)(m) | Partly met | Documented in [SECURITY.md](../SECURITY.md); removing an account in the app deletes its e-mail address but leaves its login folder on disk, and the app says so first. Removal by hand is error-prone, because the data folder can hold the original Desktop login |
| Software bill of materials, II(1) | Partly met | `npm sbom --package-lock-only --sbom-format cyclonedx` produces one from the lockfile. Nothing is published with a release |
| Security testing, II(3) | Partly met | Automated tests and manual audits; no scheduled audit or CI |
| Disclosure policy and contact, II(5) and (6) | Partly met | [SECURITY.md](../SECURITY.md). Private vulnerability reporting must be enabled on GitHub |

If the app becomes commercial, it would also need a documented cybersecurity risk assessment, technical documentation, a declared support period, user information under Annex II, a conformity assessment, an EU declaration of conformity and CE marking.

## Relationship to the licence and security

This information does not amend or extend the MIT License and creates no additional restrictions on use. The [LICENSE](../LICENSE) governs the permissions granted and its warranty and liability disclaimer.

Project security rules apply independently of any CRA classification. Neither those rules nor a clean npm audit guarantee complete security or regulatory conformity.

## Official sources

- [Regulation (EU) 2024/2847 — Cyber Resilience Act](https://eur-lex.europa.eu/eli/reg/2024/2847/oj): scope, definitions, and recitals 18 and 19 in particular.
- [European Commission: CRA and open source](https://digital-strategy.ec.europa.eu/en/policies/cra-open-source): noncommercial open-source supply and different roles.
- [European Commission: CRA implementation FAQs](https://digital-strategy.ec.europa.eu/en/library/cyber-resilience-act-implementation-frequently-asked-questions): question 1.5 on products for one's own use in particular.

These sources support independent review. Explanatory Commission material does not replace a binding interpretation in an individual case.

## Review record

| Item | Record |
|---|---|
| Source review date | 30 December 2026, Europe/Berlin |
| Method | AI-assisted research with ChatGPT/Codex; no legal review |
| Research tools | ChatGPT integrated web search and webpage retrieval (`search_service_web_run`: queries, page opening and text search in official sources) |
| Topics checked | Noncommercial open-source supply, commercial redistribution and internal use |
| Follow-up check | 30 December 2026: applicability, dates and Annex I gaps, by Claude (AI-assisted) from the Official Journal text; no legal review |
| Technical document check | Local PowerShell/Git checks using `git diff --check`; confirmation that LICENSE remains unchanged |
| Not performed | Legal professional review, authority confirmation, CRA conformity assessment or certification |

The Commission's open-source page was successfully retrieved again on the source review date and displayed a last-update date of 30 November 2026. The linked CRA FAQs, including question 1.5, were consulted earlier in this conversation. A subsequent direct retrieval of the Markdown download failed in the research tool; no additional confirmation of its currency is inferred from that attempt. The entry page is linked for traceability.

The English translation was prepared on 30 December 2026. Translation does not constitute a new legal assessment. An npm audit is a separate technical dependency check and was not used to determine CRA applicability. Continuous monitoring or automatic updates of this notice are not promised.
