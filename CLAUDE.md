# Hinweise für Claude

## Jeder Text der Oberfläche auf Deutsch UND Englisch (Pflicht)

Die App hat einen Sprachknopf DE / EN. Jeder neue oder geänderte Text, den man im Bildschirm sieht
(Knöpfe, Überschriften, Hinweise, Snackbar-Meldungen, Dialoge, Platzhalter, `title`/`aria-label`,
Tablet- und PC-Ansicht), kommt **in derselben Änderung** auf Deutsch und Englisch hinein. So geht es:

- **Fester Text** (`'Neue Etage'`, `<button>Speichern</button>`): deutsch im Code schreiben und die
  englische Übersetzung in `EN` in `i18n.js` eintragen. Die App übersetzt den Bildschirm dann selbst.
- **Satz mit eingesetzten Werten** (`${…}` mitten im Text, z. B. Namen, Zahlen, Datum, Tür/Tor):
  `L('deutsch', 'english')` aus `i18n.js` benutzen, z. B.
  ``L(`Seit ${d} unverändert`, `Unchanged since ${d}`)``. Solche Sätze lassen sich nicht nachschlagen.
- **Anzahl mit Wort**: `cnt(n, 'Etage', 'Etagen')` statt `` `${n} ${n === 1 ? 'Etage' : 'Etagen'}` ``.
  Beide Wörter müssen in `EN` stehen.
- Tür/Tor im englischen Satz: `lc(noun)` ergibt „door“/„gate“, `T(noun)` (= `tr`) „Door“/„Gate“.
- Begriffe einheitlich übersetzen: Termin = appointment, Objekt = site, Kunde = customer,
  Tür = door, Tor = gate, Protokoll = report, Etage = floor, o.B. = OK, B. = Defect, n.v. = N/A.
- Was bewusst deutsch bleibt: das gedruckte Formular (`print-*.js`, `.ppage`), gespeicherte Werte
  und Dateinamen. Eine Zeile, die absichtlich nicht
  übersetzt wird, bekommt den Kommentar `// i18n-ok`. Text, der in beiden Sprachen gleich ist
  (Herstellernamen, Kürzel wie EG/OG), kommt in `tools/i18n-same.json`.

## Feldhandbuch (zweisprachig)

Das Handbuch steht als Markdown in `guide/src/` (deutsch) und `guide/src-en/` (englisch), gleiche
Dateinamen. Jede Änderung in **beiden** Ordnern machen, mit denselben Überschriften an derselben
Stelle (die englischen bekommen die IDs der deutschen, sonst bricht der Bau ab). Die `####`-Überschriften
in den Formular-Seiten heißen wie die Zeilen auf dem Papierformular; daran hängen die 📖-Links.
Danach `python3 tools/build-guide.py` (schreibt `guide/data.js` und `guide/data-en.js`).
Der Handbuch-Text läuft nicht durch `i18n.js` (`notr`), er ist schon übersetzt.

Vor jedem Commit prüfen (läuft auch als GitHub Action bei jedem Push und Pull Request):

```
node tools/check-i18n.mjs
```

Das Skript liest alle Texte aus dem Quellcode und meldet jeden deutschen Text ohne englische
Übersetzung. Es muss ohne Fehler durchlaufen.

## Farben und Gestaltung

Verbindliche Farbsprache mit lebenden Beispielen: [`docs/design.html`](docs/design.html) (im Browser öffnen).
Kurz: Orange = braucht jetzt Aufmerksamkeit, Blau = antippbar, Ausgegraut = erledigt / nicht Teil dieser Arbeit,
Rot nur für Fehler und Löschen. Mängel nicht „außen“ zeigen (keine Farbe an Plan-Markierungen oder Listenzeilen).
Abschnitte mit dem Schild **PROPOSED** sind noch nicht freigegeben und werden nicht eingebaut, bis dort **AGREED** steht.
Im Code nur die Variablen aus `styles.css` benutzen (`--attn`, `--brand`, `--quiet`, `--info-bg`, `--ok`/`--bad`/`--na`, `--error`), keine neuen festen Farben.
Ändert sich die Farbsprache, die Seite in derselben Änderung anpassen.

## Sonst

- Kein Build-Schritt. Nach jeder Änderung `VERSION` in `sw.js` erhöhen.
- Handy (`styles.css`), PC (`desk.css`) und Tablet (`tablet.css`) jeweils mitdenken.
