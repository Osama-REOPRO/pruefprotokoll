// Schutz gegen verlorene Änderungen beim Speichern.
//
// Viele Stellen der App halten einen Datensatz eine Weile im Speicher (offene Tür, Plan, Protokoll, ein zweiter Tab)
// und speichern ihn später als Ganzes. Hat in der Zwischenzeit jemand anderes denselben Datensatz gespeichert,
// würde der alte Stand im Speicher dessen Änderung überschreiben (z. B. eine eben eingetragene Tor-Nr. verschwindet).
//
// db.put erkennt das am Zeitstempel updatedAt und führt dann zusammen statt zu überschreiben:
// - merge3(base, mine, theirs): base = der Stand, den „mine“ einmal gelesen hat. Was nur eine Seite geändert hat,
//   bleibt erhalten; haben beide dasselbe Feld geändert, gewinnt der Speichernde (mine).
// - fillMerge(mine, theirs): ohne bekannten Ausgangsstand. mine gewinnt, aber was mine gar nicht kennt
//   (fehlendes Feld, Eintrag mit anderer id), kommt aus theirs dazu. Es geht nichts verloren.
// Reine Funktionen ohne Datenbank, damit sie sich mit node testen lassen (tools/test-merge.mjs).

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x) && !(x instanceof Blob);
const stable = (o) => JSON.stringify(o, (k, v) => (isObj(v) ? Object.fromEntries(Object.keys(v).sort().map(x => [x, v[x]])) : v));
export const same = (a, b) => a === b || stable(a) === stable(b);
const idList = (a) => Array.isArray(a) && a.length > 0 && a.every(x => isObj(x) && x.id != null)
  && new Set(a.map(x => x.id)).size === a.length;
const idOk = (a) => Array.isArray(a) && (a.length === 0 || idList(a));
const startsWith = (a, b) => a.length >= b.length && b.every((x, i) => same(x, a[i]));

export function merge3(base, mine, theirs) {
  if (same(mine, theirs)) return mine;
  if (same(mine, base)) return theirs;
  if (same(theirs, base)) return mine;
  if (isObj(mine) && isObj(theirs)) {
    const b = isObj(base) ? base : {}, out = {};
    for (const k of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
      const r = merge3(b[k], mine[k], theirs[k]);
      if (r !== undefined) out[k] = r;
    }
    return out;
  }
  if (Array.isArray(mine) && Array.isArray(theirs)) {
    const b = Array.isArray(base) ? base : [];
    // Listen mit id (📌-Einträge, Etagen, Paare …): je Eintrag zusammenführen
    if (idOk(mine) && idOk(theirs) && idOk(b) && (mine.length || theirs.length)) {
      const bm = new Map(b.map(x => [x.id, x])), tm = new Map(theirs.map(x => [x.id, x])), mm = new Map(mine.map(x => [x.id, x]));
      const out = [];
      for (const x of mine) {
        if (tm.has(x.id)) out.push(merge3(bm.get(x.id), x, tm.get(x.id)));
        else if (!bm.has(x.id) || !same(x, bm.get(x.id))) out.push(x); // neu hier, oder dort gelöscht und hier geändert
      }
      for (const y of theirs) if (!mm.has(y.id) && (!bm.has(y.id) || !same(y, bm.get(y.id)))) out.push(y);
      return out;
    }
    // Beide Seiten haben nur hinten angehängt (z. B. Änderungsprotokoll, Foto-Liste): beides behalten
    if (startsWith(mine, b) && startsWith(theirs, b)) return [...theirs, ...mine.slice(b.length)];
  }
  return mine;
}

export function fillMerge(mine, theirs) {
  if (mine === undefined) return theirs;
  if (isObj(mine) && isObj(theirs)) {
    const out = { ...mine };
    for (const k of Object.keys(theirs)) out[k] = fillMerge(mine[k], theirs[k]);
    return out;
  }
  if (idList(mine) && idList(theirs)) {
    const tm = new Map(theirs.map(x => [x.id, x])), mm = new Set(mine.map(x => x.id));
    return [...mine.map(x => (tm.has(x.id) ? fillMerge(x, tm.get(x.id)) : x)), ...theirs.filter(y => !mm.has(y.id))];
  }
  return mine;
}

// Ergebnis in das Objekt im Speicher zurückschreiben, damit die Ansicht den zusammengeführten Stand weiterbenutzt
export function assignInPlace(target, src) {
  for (const k of Object.keys(target)) if (!(k in src)) delete target[k];
  Object.assign(target, src);
  return target;
}
