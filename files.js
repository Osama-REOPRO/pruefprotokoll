// Dateien (Anhänge) an Termin, Kunde und Objekt: PDF, Excel, Bilder, alles.
// Der Datensatz trägt die Liste:   rec.files = [{ id, name, type, size, note, addedAt }]
// Der Inhalt liegt als Blob in der Tabelle photos (id = Datei-id, fileOf = 'sites:<id>' usw.),
// so wie Fotos und Etagenpläne. Damit kommt er ohne Extra-Arbeit in die Datensicherung.
// Gelöschte Dateien merkt sich der Datensatz in rec.filesDel (nur ids), damit eine Datei, die hier
// gelöscht wurde, beim Abgleich mit einem anderen Gerät nicht wieder auftaucht.
import { db } from './db.js';
import { LANG } from './i18n.js';

export const FILE_STORES = ['visits', 'customers', 'sites'];

export const liveFiles = (rec) => (rec?.files || []).filter(f => f && f.id && !(rec.filesDel || []).includes(f.id));

// Beide Fassungen eines Datensatzes zusammenlegen: Dateien von beiden Seiten bleiben, gelöschte bleiben weg.
// Bei derselben Datei gewinnt die Fassung aus win (der neuere Datensatz, z. B. für die Notiz).
export function mergeFileLists(win = {}, other = {}) {
  const del = [...new Set([...(win.filesDel || []), ...(other.filesDel || [])])];
  const out = [...(win.files || [])];
  for (const f of other.files || []) if (f?.id && !out.some(x => x.id === f.id)) out.push(f);
  return { files: out.filter(f => !del.includes(f.id)), filesDel: del };
}

// Nach dem Einspielen (Termin empfangen, Sicherung): Dateilisten beider Fassungen vereinen.
// local = Datensatz vor dem Einspielen, incoming = empfangener Datensatz.
export async function unionFiles(store, local, incoming) {
  if (!local || !incoming || !FILE_STORES.includes(store)) return;
  if (!(local.files || local.filesDel || incoming.files || incoming.filesDel)) return;
  const now = await db.get(store, incoming.id); if (!now) return;
  const other = now.updatedAt === local.updatedAt ? incoming : local;
  const m = mergeFileLists(now, other);
  const same = (a, b) => JSON.stringify(a || []) === JSON.stringify(b || []);
  if (same(m.files, now.files) && same(m.filesDel, now.filesDel)) return;
  Object.assign(now, m);
  if (!now.filesDel.length) delete now.filesDel;
  await db.putRaw(store, now);
}

// Ids aller Datei-Inhalte, die zu diesen Datensätzen gehören (für „Termin senden“)
export const fileIdsOf = (recs) => recs.flatMap(r => liveFiles(r).map(f => f.id));

export function fmtSize(n) {
  if (!(n >= 0)) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  const mb = n / 1024 / 1024;
  const t = `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`; // i18n-ok: Einheit
  return LANG === 'en' ? t : t.replace('.', ',');
}

// Kann der Browser die Datei selbst anzeigen? Dann im neuen Tab öffnen, sonst herunterladen.
export const viewable = (type) => /^(application\/pdf|image\/|text\/plain|audio\/|video\/)/.test(type || '');

export function fileIcon(f) {
  const t = f.type || '', n = (f.name || '').toLowerCase();
  if (t === 'application/pdf' || n.endsWith('.pdf')) return '📕';
  if (t.startsWith('image/')) return '🖼';
  if (/sheet|excel|csv/.test(t) || /\.(xlsx?|xlsm|csv|ods)$/.test(n)) return '📊';
  if (/word|document|rtf/.test(t) || /\.(docx?|odt|rtf)$/.test(n)) return '📝';
  if (/zip|compressed/.test(t) || /\.(zip|7z|rar)$/.test(n)) return '🗜';
  return '📄';
}
