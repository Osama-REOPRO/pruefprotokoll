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
- Was bewusst deutsch bleibt: das gedruckte Formular (`print-*.js`, `.ppage`), gespeicherte Werte,
  Dateinamen und die Kapitelnamen des Feldhandbuchs (`notr`). Eine Zeile, die absichtlich nicht
  übersetzt wird, bekommt den Kommentar `// i18n-ok`. Text, der in beiden Sprachen gleich ist
  (Herstellernamen, Kürzel wie EG/OG), kommt in `tools/i18n-same.json`.

Vor jedem Commit prüfen (läuft auch als GitHub Action bei jedem Push und Pull Request):

```
node tools/check-i18n.mjs
```

Das Skript liest alle Texte aus dem Quellcode und meldet jeden deutschen Text ohne englische
Übersetzung. Es muss ohne Fehler durchlaufen.

## Sonst

- Kein Build-Schritt. Nach jeder Änderung `VERSION` in `sw.js` erhöhen.
- Handy (`styles.css`), PC (`desk.css`) und Tablet (`tablet.css`) jeweils mitdenken.
