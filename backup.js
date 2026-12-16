// Datensicherung: alles, was in der App gespeichert ist, in eine Datei.
// Kunden, Objekte, Türen und Tore, Termine und ihre Aufgaben, Protokolle, Vorlagen, Fotos, Etagenpläne (Bild und PDF),
// angehängte Dateien (liegen wie Fotos in photos)
// und die eigenen Einstellungen (Name und Unterschrift des Prüfers, Darstellung).
// Die Datei wird Stück für Stück gebaut (Blob aus Teilen), damit auch viele Fotos nicht als ein riesiger Text
// im Speicher liegen müssen.
//
// Einspielen löscht nie etwas: je Datensatz gewinnt die neuere Fassung (updatedAt), wie beim Termin empfangen.
// So kann man eine Sicherung gefahrlos auf einem Gerät einspielen, das schon Daten hat.
// Ausnahme „sauber einspielen“: dort wird vorher mit wipeLocal() alles auf dem Gerät gelöscht.
import { db, clearAll } from './db.js';
import { unionFiles, FILE_STORES } from './files.js';

export const BACKUP_FORMAT = 'hotz-pruefprotokoll-sicherung';
// Reihenfolge beim Einspielen: erst Stammdaten, dann Fotos, dann Protokolle und Termine
const STORES = ['customers', 'sites', 'gates', 'photos', 'inspections', 'visits', 'aufgaben', 'vorlagen'];
// Einstellungen, die mitgesichert werden ('last' = zuletzt offene Stelle, gehört nur zu diesem Gerät)
const SETTING_KEYS = ['techName', 'techSig', 'rememberSig', 'theme', 'size', 'lang', 'visitSort', 'visitGroup', 'doorFilter', 'colW', 'planList', 'planListOther'];

const blobToDataURL = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
const dataURLToBlob = async (url) => (await fetch(url)).blob();

// Gibt { blob, counts } zurück
export async function exportAll() {
  const parts = [`{"format":"${BACKUP_FORMAT}","version":1,"exportedAt":${JSON.stringify(new Date().toISOString())}`];
  const counts = {};
  for (const store of STORES) {
    const recs = await db.all(store);
    counts[store] = recs.length;
    parts.push(`,${JSON.stringify(store)}:[`);
    for (let i = 0; i < recs.length; i++) {
      let r = recs[i];
      if (store === 'photos') { const { blob, ...rest } = r; r = { ...rest, data: blob ? await blobToDataURL(blob) : null }; }
      parts.push((i ? ',' : '') + JSON.stringify(r));
    }
    parts.push(']');
  }
  const settings = {};
  for (const k of SETTING_KEYS) { try { const v = localStorage.getItem('s.' + k); if (v != null) settings[k] = v; } catch {} }
  parts.push(`,"settings":${JSON.stringify(settings)},"counts":${JSON.stringify(counts)}}`);
  return { blob: new Blob(parts, { type: 'application/json' }), counts };
}

export function backupFileName(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `Pruefprotokoll-Sicherung-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.json`; // i18n-ok: Dateiname
}

export const isBackup = (data) => data?.format === BACKUP_FORMAT && STORES.some(s => Array.isArray(data[s]));

// Was steckt in der Sicherung, und was davon ist hier neu / neuer / schon aktuell?
export async function previewRestore(data) {
  const out = {};
  for (const store of STORES) {
    const recs = (data[store] || []).filter(r => r?.id);
    const local = new Map((await db.all(store)).map(r => [r.id, r.updatedAt || '']));
    let add = 0, upd = 0, same = 0, keep = 0;
    const inFile = new Set(recs.map(r => r.id));
    const lost = [...local.keys()].filter(id => !inFile.has(id)).length; // gibt es nur hier, ginge beim sauberen Einspielen verloren
    for (const r of recs) {
      if (!local.has(r.id)) add++;
      else { const l = local.get(r.id), u = r.updatedAt || ''; if (l < u) upd++; else if (l === u) same++; else keep++; }
    }
    out[store] = { total: recs.length, add, upd, same, keep, lost, here: local.size };
  }
  return out;
}

export async function restoreAll(data) {
  const res = { added: 0, updated: 0, keptLocal: 0 };
  for (const store of STORES) {
    const local = new Map((await db.all(store)).map(r => [r.id, r.updatedAt || '']));
    for (const rec of data[store] || []) {
      if (!rec?.id) continue;
      const has = local.has(rec.id);
      const before = has && FILE_STORES.includes(store) ? await db.get(store, rec.id) : null;
      if (has && local.get(rec.id) >= (rec.updatedAt || '')) { if (local.get(rec.id) !== rec.updatedAt) res.keptLocal++; await unionFiles(store, before, rec); continue; }
      let r = rec;
      if (store === 'photos') { const { data: url, ...rest } = rec; r = { ...rest, blob: url ? await dataURLToBlob(url) : null }; }
      await db.putRaw(store, r);
      await unionFiles(store, before, rec); // angehängte Dateien von beiden Seiten behalten
      has ? res.updated++ : res.added++;
    }
  }
  // Einstellungen nur dort übernehmen, wo hier noch nichts eingestellt ist (z. B. neues Handy)
  for (const [k, v] of Object.entries(data.settings || {})) {
    if (!SETTING_KEYS.includes(k) || typeof v !== 'string') continue;
    try { if (localStorage.getItem('s.' + k) == null) localStorage.setItem('s.' + k, v); } catch {}
  }
  return res;
}

// Wie viele Datensätze liegen auf diesem Gerät? (für die Nachfrage vor dem Löschen)
export async function localCounts() {
  const out = {};
  for (const store of STORES) out[store] = (await db.all(store)).length;
  return out;
}

// Gehören zum Gerät, nicht zu den Daten: bleiben beim Löschen (Sprache, Darstellung, Schriftgröße)
const DEVICE_KEYS = ['lang', 'theme', 'size'];
// Alles auf diesem Gerät löschen: alle Tabellen und die gespeicherten Einstellungen (Prüfer, Unterschrift,
// letzte Sicherung, Ansichten …). Nur Sprache und Darstellung bleiben.
export async function wipeLocal() {
  await clearAll();
  try {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k?.startsWith('s.') && !DEVICE_KEYS.includes(k.slice(2))) keys.push(k); }
    keys.forEach(k => localStorage.removeItem(k));
  } catch {}
}
