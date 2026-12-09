# Prüfprotokoll

Offline-fähige Web-App (PWA) zum Ausfüllen von Prüfprotokollen für kraftbetätigte Tore (ASR A1.7, DIN 14677) auf dem Handy.

- Alle Daten bleiben lokal auf dem Gerät (IndexedDB). Es gibt keinen Server.
- Jeder Tipp wird sofort gespeichert. Nach einer Unterbrechung geht es dort weiter, wo man aufgehört hat.
- An Termin, Kunde und Objekt lassen sich beliebig viele Dateien (PDF, Excel, …) mit je einer Notiz anhängen (`files.js`). Sie liegen wie Fotos in der Datenbank, kommen in die Datensicherung und gehen mit „Termin senden“ mit.
- Formulare sind reine Daten (`template-tore.js`). Weitere Formulare, z. B. für Türen, kommen als eigene Vorlage dazu.

Tablets (Touch, Maßstab iPad mini) bekommen in `tablet.css` mehr Breite: quer die Abschnitte des Protokolls links, Türen in zwei Spalten, Formulare vierspaltig. Handy (`styles.css`) und PC (`desk.css`) bleiben davon unberührt.

Kein Build-Schritt: die Dateien werden direkt über GitHub Pages ausgeliefert.
Nach einer Änderung `VERSION` in `sw.js` erhöhen, damit installierte Apps das Update laden.

Sprache: Die Oberfläche gibt es auf Deutsch und Englisch (`i18n.js`). Jeder neue Text braucht beide Sprachen; `node tools/check-i18n.mjs` prüft das (auch als GitHub Action). Details in `CLAUDE.md`.
