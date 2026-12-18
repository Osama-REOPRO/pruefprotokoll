// Termin senden / empfangen: ein Termin wird mit allem, was dazugehört, zu einer Datei.
// Die Datei geht per Mail, WhatsApp, AirDrop o. ä. auf das andere Gerät und wird dort geöffnet.
// Kein Server, kein Konto. Beim Empfangen gewinnt je Datensatz die neuere Fassung (updatedAt),
// es entstehen keine Doppelten, weil alles über die id abgeglichen wird.
// Konflikt-Erkennung: jedes Gerät merkt sich je Datensatz die Fassung (updatedAt), die zuletzt mit einem anderen
// Gerät ausgetauscht wurde (gesendet oder empfangen), und schickt diese Liste in der Datei mit (synced).
// Baut die empfangene Fassung auf der hiesigen auf (oder umgekehrt), ist es eine normale Änderung.
// Haben seit dem letzten Austausch beide Seiten geändert, ist es ein Konflikt: die App zeigt ihn vor dem Einspielen,
// und man wählt je Datensatz, welche Fassung bleibt.
// Ältere Dateien (Version 1: Protokolle mit visitId) werden danach von der App umgestellt (migrateTodos).
import { db } from './db.js';
import { L } from './i18n.js';
import { fileIdsOf, unionFiles } from './files.js';

const FORMAT = 'hotz-pruefprotokoll-termin';

const SEEN_KEY = 'hotz-sync-seen';
const TRACKED = ['customers', 'sites', 'gates', 'inspections', 'aufgaben', 'visits'];
const loadSeen = () => { try { return JSON.parse(localStorage.getItem(SEEN_KEY) || '{}') || {}; } catch { return {}; } };
const saveSeen = (m) => { try { localStorage.setItem(SEEN_KEY, JSON.stringify(m)); } catch (e) { console.warn('syncSeen', e); } };
function markSeen(data) {
  const m = loadSeen();
  for (const st of TRACKED) for (const r of st === 'visits' ? [data.visit] : data[st] || []) if (r?.id && r.updatedAt) m[r.id] = r.updatedAt;
  saveSeen(m);
}
// Inhalt ohne Zeitstempel und reine Ansichts-Felder (wie in db.js)
const VIEW_ONLY = new Set(['createdAt', 'updatedAt', 'lastStep', 'maxStep', 'filter', 'editPair', 'lastPair']);
const canon = (o) => JSON.stringify(o, (k, v) => (VIEW_ONLY.has(k) ? undefined
  : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(x => [x, v[x]])) : v));

const blobToDataURL = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
const dataURLToBlob = async (url) => (await fetch(url)).blob();

export async function exportVisit(visitId) {
  const visit = await db.get('visits', visitId);
  if (!visit) throw new Error(L('Termin nicht gefunden', 'Appointment not found'));
  // Der Termin ist eine Liste von Aufgaben; die Protokolle gehören zu den Türen.
  // Mit kommen alle Protokolle der Türen im Termin, damit vor Ort „letztes Mal“ und offene Protokolle da sind.
  const aufgaben = (await db.all('aufgaben')).filter(t => t.visitId === visitId);
  const custIds = new Set(), siteIds = new Set(), gateIds = new Set(), photoIds = new Set();
  for (const p of visit.pairs || []) { custIds.add(p.customerId); siteIds.add(p.siteId); }
  custIds.add(visit.customerId); siteIds.add(visit.siteId);
  for (const t of aufgaben) if (t.gateId) gateIds.add(t.gateId);
  const inspections = (await db.all('inspections')).filter(i => gateIds.has(i.gateId));
  for (const i of inspections) {
    custIds.add(i.customerId); siteIds.add(i.siteId);
    for (const a of Object.values(i.answers || {})) (a.photos || []).forEach(id => photoIds.add(id));
    for (const a of Object.values(i.prev || {})) (a.photos || []).forEach(id => photoIds.add(id));
  }
  for (const t of aufgaben) (t.photos || []).forEach(id => photoIds.add(id));
  const pick = async (store, ids) => (await Promise.all([...ids].filter(Boolean).map(id => db.get(store, id)))).filter(Boolean);
  const gates = await pick('gates', gateIds);
  gates.forEach(g => { siteIds.add(g.siteId); custIds.add(g.customerId); });
  const sites = await pick('sites', siteIds);
  sites.forEach(s => custIds.add(s.customerId));
  // Etagenpläne der Objekte mitschicken
  sites.forEach(s => (s.etagen || []).forEach(f => { if (f.map?.photoId) photoIds.add(f.map.photoId); if (f.map?.pdfId) photoIds.add(f.map.pdfId); (f.map?.overlays || []).forEach(o => photoIds.add(o.id)); }));
  const customers = await pick('customers', custIds);
  // Angehängte Dateien von Termin, Kunden und Objekten kommen mit, damit sie vor Ort da sind
  fileIdsOf([visit, ...customers, ...sites]).forEach(id => photoIds.add(id));
  const photos = await Promise.all((await pick('photos', photoIds)).map(async ({ blob, ...rest }) => ({ ...rest, data: blob ? await blobToDataURL(blob) : null })));
  const data = {
    format: FORMAT, version: 2, exportedAt: new Date().toISOString(),
    visit, aufgaben, inspections, customers, sites, gates, photos,
  };
  // Welche Fassung jedes Datensatzes zuletzt ausgetauscht wurde (für die Konflikt-Erkennung auf dem anderen Gerät)
  const seen = loadSeen(), synced = {};
  for (const st of TRACKED) for (const r of st === 'visits' ? [visit] : data[st]) if (r?.id && seen[r.id]) synced[r.id] = seen[r.id];
  data.synced = synced;
  markSeen(data);
  return data;
}

export function fileName(title, datum) {
  const clean = `${title || 'Termin'} ${datum || ''}`.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  return `Termin ${clean}.json`; // i18n-ok: Dateiname bleibt deutsch
}

// Teilen-Menü (Handy) oder Download (Laptop)
export async function sendFile(data, name) {
  const file = new File([data instanceof Blob ? data : JSON.stringify(data)], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return 'shared'; }
    catch (e) { if (e.name === 'AbortError') return 'cancelled'; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return 'downloaded';
}

// Datei lesen und prüfen (noch nichts einspielen)
export async function readFile(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { throw new Error(L('Die Datei ist kein Termin aus dieser App.', 'This file is not an appointment from this app.')); }
  if (data?.format !== FORMAT || !data.visit?.id) throw new Error(L('Die Datei ist kein Termin aus dieser App.', 'This file is not an appointment from this app.'));
  return data;
}

// Vorschau: was beim Einspielen passiert, je Datensatz.
// kind: 'new' (kommt dazu), 'update' (empfangene Fassung ersetzt die hiesige), 'keep' (hier ist der neuere Stand),
// 'conflict' (beide Seiten haben seit dem letzten Austausch geändert). Gleicher Inhalt wird weggelassen.
export async function previewData(data) {
  const mine = loadSeen(), theirs = data.synced || {}, items = [];
  let photosNew = 0;
  for (const r of data.photos || []) if (r?.id && !(await db.get('photos', r.id))) photosNew++;
  for (const store of TRACKED) {
    for (const inc of store === 'visits' ? [data.visit] : data[store] || []) {
      if (!inc?.id) continue;
      const local = await db.get(store, inc.id);
      if (!local) { items.push({ store, kind: 'new', incoming: inc }); continue; }
      if ((local.updatedAt || '') === (inc.updatedAt || '') || canon(local) === canon(inc)) continue;
      const incNewer = (inc.updatedAt || '') > (local.updatedAt || '');
      const known = mine[inc.id] || theirs[inc.id];
      // Empfangene Fassung baut auf der hiesigen auf, oder die hiesige auf der empfangenen: kein Konflikt
      const ff = theirs[inc.id] === local.updatedAt || mine[inc.id] === inc.updatedAt;
      const kind = known && !ff ? 'conflict' : incNewer ? 'update' : 'keep';
      items.push({ store, kind, local, incoming: inc, incNewer });
    }
  }
  return { items, photosNew, isNew: !(await db.get('visits', data.visit.id)) };
}

// Einspielen. choices: { [id]: 'local' | 'incoming' } für Konflikte; ohne Wahl gewinnt die neuere Fassung.
// Gibt eine kurze Zusammenfassung zurück.
export async function importData(data, choices = {}) {
  const stamp = new Date().toISOString();
  const res = { added: 0, updated: 0, keptLocal: 0, visitId: data.visit.id, isNew: !(await db.get('visits', data.visit.id)) };
  const merge = async (store, rec, prep) => {
    if (!rec?.id) return;
    const local = await db.get(store, rec.id);
    const pick = local && choices[rec.id];
    // Bei einem Konflikt bewusst gewählt (frischer Zeitstempel kommt am Ende, siehe unten)
    if (pick === 'local') { if (local.updatedAt !== rec.updatedAt) res.keptLocal++; return; }
    if (pick === 'incoming') { await db.putRaw(store, rec); res.updated++; return; }
    if (local && (local.updatedAt || '') >= (rec.updatedAt || '')) { if (local.updatedAt !== rec.updatedAt) res.keptLocal++; return; }
    await db.putRaw(store, prep ? await prep(rec) : rec);
    local ? res.updated++ : res.added++;
  };
  // Kunden und Objekte: neuere Fassung gewinnt, angehängte Dateien von beiden Seiten bleiben
  const mergeF = async (store, r) => { const local = r?.id && await db.get(store, r.id); await merge(store, r); await unionFiles(store, local, r); };
  for (const r of data.customers || []) await mergeF('customers', r);
  for (const r of data.sites || []) await mergeF('sites', r);
  // Türen: neuere Fassung gewinnt, aber 📌-Einträge werden einzeln zusammengeführt (Häkchen hier, neuer Eintrag dort)
  for (const r of data.gates || []) {
    if (!r?.id) continue;
    const local = await db.get('gates', r.id);
    await merge('gates', r);
    if (!local) continue;
    const now = await db.get('gates', r.id), other = now.updatedAt === local.updatedAt ? r : local;
    const mine = now.todos || [], extra = (other.todos || []).filter(t => !mine.some(x => x.id === t.id));
    const later = (other.todos || []).filter(t => { const x = mine.find(y => y.id === t.id); return x && (t.doneAt || '') > (x.doneAt || '') && t.done; });
    if (extra.length || later.length) {
      now.todos = [...mine.map(x => later.find(t => t.id === x.id) || x), ...extra];
      await db.putRaw('gates', now);
    }
  }
  for (const r of data.photos || []) await merge('photos', r, async ({ data: url, ...rest }) => ({ ...rest, blob: url ? await dataURLToBlob(url) : null }));
  for (const r of data.inspections || []) await merge('inspections', r);
  for (const r of data.aufgaben || []) await merge('aufgaben', r);
  // Termin: neuere Fassung gewinnt, aber Paare (Kunde + Objekt) von beiden Seiten bleiben erhalten
  const localV = await db.get('visits', data.visit.id);
  await merge('visits', data.visit);
  await unionFiles('visits', localV, data.visit);
  if (localV) {
    const now = await db.get('visits', data.visit.id);
    const other = now.updatedAt === localV.updatedAt ? data.visit : localV;
    const missing = (other.pairs || []).filter(p => !(now.pairs || []).some(q => q.id === p.id));
    if (missing.length) { now.pairs = [...(now.pairs || []), ...missing]; await db.putRaw('visits', now); }
  }
  // Die gewählte Fassung bekommt einen frischen Zeitstempel, damit sie beim nächsten Austausch überall gewinnt
  for (const store of TRACKED) for (const r of store === 'visits' ? [data.visit] : data[store] || []) {
    if (!r?.id || !choices[r.id]) continue;
    const now = await db.get(store, r.id);
    if (now) await db.putRaw(store, { ...now, updatedAt: stamp });
  }
  markSeen(data);
  return res;
}
