# Unverbindlicher Hinweis zum Cyber Resilience Act (CRA)

Stand der Quellenprüfung: **30. Dezember 2026**. Dieser Hinweis ist rechtlich ungeprüft und dient ausschließlich der allgemeinen Orientierung. Er ist keine Rechtsberatung, keine verbindliche rechtliche Einordnung und kein Nachweis oder Versprechen einer CRA-Konformität.

## Charakter des Projekts

ClaudeProfileManager entsteht als Freizeitprojekt ohne Monetarisierung und soll eine Hilfe für alle sein. Der Quellcode wird öffentlich unter der [MIT-Lizenz](../LICENSE) bereitgestellt. Die Nutzung, Änderung und Weitergabe ist im Rahmen dieser Lizenz auch für kommerzielle Zwecke erlaubt.

## Nutzung und Weitervertrieb durch Dritte

Nach unserem unverbindlichen Verständnis können für Dritte, die darauf basierende Produkte im Rahmen einer kommerziellen Tätigkeit auf dem EU-Markt bereitstellen, eigene Pflichten nach dem CRA entstehen. Welche Pflichten greifen, hängt unter anderem von ihrer Rolle als Hersteller, Importeur oder Händler sowie von der konkreten Bereitstellung ab. Die Open-Source-Lizenz stellt keine Bestätigung der regulatorischen Konformität eines daraus abgeleiteten Produkts dar.

Die ausschließlich interne Nutzung oder Anpassung für den eigenen Bedarf begründet grundsätzlich keine CRA-Herstellerpflichten allein aufgrund dieser Nutzung, solange keine entsprechende Marktbereitstellung erfolgt. Andere gesetzliche oder betriebliche Pflichten können dennoch bestehen. Eine Integration in ein anschließend vermarktetes Produkt ist von rein interner Nutzung zu unterscheiden.

Die konkrete Einordnung hängt vom Einzelfall und dem jeweils geltenden Recht ab. Bei Änderungen des Vertriebs- oder Geschäftsmodells sollte sie erneut geprüft werden.

## Verhältnis zur Lizenz und zur Sicherheit

Dieser Hinweis ändert oder erweitert die MIT-Lizenz nicht und enthält keine zusätzlichen Nutzungsbeschränkungen. Maßgeblich für die eingeräumten Nutzungsrechte und den dort enthaltenen Gewährleistungs- und Haftungsausschluss ist die [LICENSE](../LICENSE).

Die Sicherheitsregeln des Projekts gelten unabhängig von der rechtlichen CRA-Einordnung. Weder diese Regeln noch ein unauffälliges npm-Audit garantieren vollständige Sicherheit oder regulatorische Konformität.

## Offizielle Quellen

- [Verordnung (EU) 2024/2847 – Cyber Resilience Act](https://eur-lex.europa.eu/eli/reg/2024/2847/oj): insbesondere Anwendungsbereich und Begriffsbestimmungen sowie Erwägungsgründe 18 und 19.
- [Europäische Kommission: CRA und Open Source](https://digital-strategy.ec.europa.eu/en/policies/cra-open-source): nichtkommerzielle Open-Source-Bereitstellung und unterschiedliche Rollen.
- [Europäische Kommission: FAQs zur CRA-Umsetzung](https://digital-strategy.ec.europa.eu/en/library/cyber-resilience-act-implementation-frequently-asked-questions): insbesondere Frage 1.5 zu Produkten für den Eigenbedarf.

Die Quellen dienen der eigenen Prüfung; auch erläuternde Hinweise der Kommission ersetzen keine verbindliche Auslegung im Einzelfall.

## Prüfprotokoll

| Merkmal | Dokumentation |
|---|---|
| Datum der Quellenprüfung | 30. Dezember 2026, Bezugszeitzone Europe/Berlin |
| Durchführung | KI-unterstützte Recherche mit ChatGPT/Codex; keine juristische Prüfung |
| Recherchewerkzeuge | Integrierte Websuche und Webseitenabruf von ChatGPT (`search_service_web_run`: Suchabfragen, Öffnen und Textsuche in offiziellen Quellen) |
| Inhaltlicher Abgleich | Nichtkommerzielle Open-Source-Bereitstellung, kommerzieller Weitervertrieb und rein interner Eigenbedarf |
| Technische Dokumentprüfung | Lokale PowerShell-/Git-Prüfung mit `git diff --check`; Kontrolle, dass LICENSE unverändert bleibt |
| Nicht durchgeführt | Anwaltliche Begutachtung, behördliche Bestätigung, CRA-Konformitätsbewertung oder Zertifizierung |

Die Kommissionsseite „CRA und Open Source“ wurde am Prüfdatum erfolgreich erneut abgerufen; sie weist als letzte Aktualisierung den 30. November 2026 aus. Die oben verlinkten CRA-FAQs wurden in der Recherche dieser Unterhaltung einschließlich Frage 1.5 ausgewertet. Ein erneuter Direktabruf des dahinterliegenden Markdown-Downloads am Prüfdatum schlug im Recherchewerkzeug fehl; daraus wird keine zusätzliche Bestätigung seiner Aktualität abgeleitet. Die Einstiegsseite ist deshalb als dauerhaft nachvollziehbare Quelle verlinkt.

Ein npm-Audit ist eine gesonderte technische Abhängigkeitsprüfung und wurde nicht als Werkzeug zur rechtlichen CRA-Prüfung verwendet. Es wird keine kontinuierliche Überwachung oder automatische Aktualisierung dieses Hinweises zugesichert.
