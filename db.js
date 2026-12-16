// Lokale Datenbank (IndexedDB). Alles bleibt auf dem Handy, auch ohne Netz.
// Getrennte Tabellen, damit später ein Server/Sync dazukommen kann:
//   customers, sites, gates, inspections, photos (Fotos als Blob, getrennt von der Prüfung),
//   visits (Termin: Datum und Paare aus Kunde + Objekt), aufgaben (die To-dos eines Termins: Wartung, Reparatur, Sonstiges),
//   vorlagen (benannte Vorlagen: Häkchen, Auswahl, Notizen und Bemerkungen eines Protokolls, ohne Tür)
// Protokolle (inspections) gehören zur Tür, nicht zum Termin.
// Jeder Datensatz hat id, createdAt, updatedAt (für späteren Abgleich).

import { merge3, fillMerge, assignInPlace, same } from './merge.js';

const DB_NAME = 'hotz-protokoll';
const DB_VERSION = 5;
const STORES = ['customers', 'sites', 'gates', 'inspections', 'photos', 'visits', 'aufgaben', 'vorlagen'];

let dbPromise;
function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const s of STORES) {
          if (!db.objectStoreNames.contains(s)) {
            const os = db.createObjectStore(s, { keyPath: 'id' });
            os.createIndex('updatedAt', 'updatedAt');
          }
        }
      };
      // Öffnet ein anderer Tab eine neuere Fassung der Datenbank: diese Verbindung freigeben und neu laden
      req.onsuccess = () => { const d = req.result; d.onversionchange = () => { d.close(); location.reload(); }; resolve(d); };
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function tx(store, mode, fn) {
  return open().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const result = fn(t.objectStore(store));
    t.oncomplete = () => resolve(result && 'result' in result ? result.result : result);
    t.onerror = () => reject(t.error);
  }));
}

export const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

const VIEW_ONLY = new Set(['createdAt', 'updatedAt', 'lastStep', 'maxStep', 'filter', 'editPair', 'lastPair']);
const canon = (o) => JSON.stringify(o, (k, v) => (VIEW_ONLY.has(k) ? undefined
  : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(x => [x, v[x]])) : v));
const sameContent = (a, b) => canon(a) === canon(b);

// Mehrere Browser-Tabs teilen dieselbe Datenbank. Jede echte Änderung wird den anderen Tabs gemeldet,
// damit sie ihre Ansicht neu laden und nicht mit einem alten Stand weiterarbeiten (oder ihn zurückschreiben).
const chan = typeof BroadcastChannel === 'function' ? new BroadcastChannel('hotz-db') : null;
const told = (store, id) => { try { chan?.postMessage({ store, id }); } catch {} };
export const onOtherTabChange = (fn) => chan?.addEventListener('message', (e) => fn(e.data || {}));

// Zuletzt gelesene / geschriebene Fassungen je Datensatz (id + updatedAt), als Ausgangsstand fürs Zusammenführen.
// Je Datensatz die letzten 3 Fassungen; geklont wird nur eine Fassung, die noch nicht bekannt ist.
const seen = new Map();
function remember(store, rec) {
  if (store === 'photos' || !rec?.id || !rec.updatedAt) return;
  const k = `${store}|${rec.id}`, list = seen.get(k) || [];
  if (list.some(v => v.at === rec.updatedAt)) return;
  list.push({ at: rec.updatedAt, rec: structuredClone(rec) });
  if (list.length > 3) list.shift();
  seen.set(k, list);
}
const baseOf = (store, rec) => seen.get(`${store}|${rec.id}`)?.find(v => v.at === rec.updatedAt)?.rec;

// Lesen und Schreiben in einer einzigen Transaktion: dazwischen kann niemand (auch kein anderer Tab) speichern.
// Ist der Datensatz seit dem Lesen von anderer Stelle geändert worden (anderes updatedAt), wird zusammengeführt
// statt der alte Stand im Speicher zurückgeschrieben (siehe merge.js).
function putMerged(store, rec) {
  return open().then(d => new Promise((resolve, reject) => {
    const t = d.transaction(store, 'readwrite'), os = t.objectStore(store);
    let out = { rec, changed: true };
    const r = os.get(rec.id);
    r.onsuccess = () => {
      const cur = r.result, now = new Date().toISOString();
      // Inzwischen gelöscht: nicht wieder anlegen (sonst käme eine gelöschte Tür zurück)
      if (!cur && rec.updatedAt) { out = { rec, changed: false, gone: true }; return; }
      if (cur && (cur.updatedAt || '') !== (rec.updatedAt || '')) {
        const base = rec.updatedAt && baseOf(store, rec);
        const merged = base ? merge3(base, rec, cur) : fillMerge(rec, cur);
        console.warn(`[db] ${store} ${rec.id}: zwischendurch anderswo geändert, zusammengeführt (${base ? '3-Wege' : 'ergänzt'})`);
        assignInPlace(rec, merged);
        rec.updatedAt = cur.updatedAt;
      }
      rec.createdAt ??= cur?.createdAt ?? now;
      const unchanged = !!cur && sameContent(cur, rec);
      rec.updatedAt = unchanged ? cur.updatedAt : now;
      out = { rec, changed: !unchanged };
      if (!unchanged || !same(cur, rec)) os.put(rec);
    };
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
  }));
}

export const db = {
  get: (store, id) => tx(store, 'readonly', s => s.get(id)).then(r => { remember(store, r); return r; }),
  all: (store) => tx(store, 'readonly', s => s.getAll()).then(rs => { if (store !== 'photos') rs.forEach(r => remember(store, r)); return rs; }),
  // updatedAt ändert sich nur, wenn sich am Inhalt wirklich etwas geändert hat.
  // Nur Ansehen / Blättern (Ansichts-Felder unten) zählt nicht als Änderung, damit beim
  // Abgleich zwischen Handy und Laptop die echte neuere Fassung gewinnt.
  put: async (store, rec) => {
    if (store === 'photos') {
      const now = new Date().toISOString(); rec.createdAt ??= now; rec.updatedAt = now;
      return tx(store, 'readwrite', s => s.put(rec)).then(() => { told(store, rec.id); return rec; });
    }
    const { changed } = await putMerged(store, rec);
    remember(store, rec);
    if (changed) told(store, rec.id);
    return rec;
  },
  // Unverändert speichern (Empfang von einem anderen Gerät: Zeitstempel bleiben erhalten)
  putRaw: (store, rec) => tx(store, 'readwrite', s => s.put(rec)).then(() => { told(store, rec.id); return rec; }),
  del: (store, id) => tx(store, 'readwrite', s => s.delete(id)).then((r) => { told(store, id); return r; }),
};

// Alle Tabellen leeren (Neuanfang, oder vor dem sauberen Einspielen einer Sicherung). Andere Tabs laden danach neu.
export async function clearAll() {
  const d = await open();
  await new Promise((resolve, reject) => {
    const t = d.transaction(STORES, 'readwrite');
    for (const s of STORES) t.objectStore(s).clear();
    t.oncomplete = resolve; t.onerror = () => reject(t.error); t.onabort = () => reject(t.error);
  });
  seen.clear();
  try { chan?.postMessage({ wipe: true }); } catch {}
}

// Browser bitten, die Daten nicht automatisch zu löschen (wichtig auf iPhone)
export async function requestPersistence() {
  try { if (navigator.storage?.persist) return await navigator.storage.persist(); } catch {}
  return false;
}
