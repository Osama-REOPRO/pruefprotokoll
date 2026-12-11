# Hersteller: Typen-Tabellen

Für jeden Hersteller eine Tabelle `<hersteller>-typen.xlsx` (+ `.csv`, Trennzeichen `;`) mit gleichen Spalten.
Später wird daraus `typen-<hersteller>.json` in der App (gebündelt, offline; eigene Korrekturen am Gerät haben Vorrang;
Ausfüllen nur leerer Felder).

Regeln beim Sammeln:
- Leere Zelle = nicht gefunden, nie geraten.
- Zulassungsnummer aus dem DIBt-Bescheid selbst. Die Nummer bleibt bei einer Verlängerung gleich, deshalb
  wird sie auch aus einem älteren Bescheid übernommen; „gültig bis“ nur, wenn der neueste gefundene Bescheid es nennt.
- Keine Zeilen zur Nachprüfung markieren: unklare Fälle selbst entscheiden und im Hinweis kurz begründen.

## Reihenfolge

- [x] Hörmann (`hoermann-typen.xlsx`, 119 Zeilen)
- [x] Teckentrup (`teckentrup-typen.xlsx`, 59 Zeilen)
- [x] Novoferm (`novoferm-typen.xlsx`, 56 Zeilen)
- [ ] Schörghuber
- [ ] Jeld-Wen (Prüm / Garant)
- [ ] Rohrrahmen-Systeme: Schüco, Hueck, Forster, Jansen
- [ ] Efaflex
- [ ] Butzbach
- [ ] Alpha Deuren
- [ ] Crawford / Assa Abloy
- [ ] Stöbich

## Bekannte Lücken (nicht veröffentlicht oder nicht gefunden)

- Hörmann: Zulassungen für Übergrößen (H3 G, H3-2 VM, H16 G), H16 S-1, HL 910/920 F, AS 30/90 FR;
  WA 400 Werte je Ausführung (vom Typenschild nehmen).
- Teckentrup: Zulassung 72 E T90; Antriebsdaten TAV / TAS / TAR.
- Novoferm: Maße und Gewichte der Industrie-Sektionaltore und Rolltore; Motordaten der Industrieantriebe.
