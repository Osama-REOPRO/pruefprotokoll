// Excel-Dateien (.xlsx) lesen, ohne fremde Bibliothek: eine .xlsx ist ein ZIP mit XML-Dateien.
// Ergebnis: [{ name, rows: [[Text, …], …], nums: [Zeilennummer in Excel, …] }] je Blatt. Jede Zelle als Text, so wie Excel sie zeigt:
// Formeln mit ihrem berechneten Wert, Datumszellen als TT.MM.JJJJ, Zahlen ohne Rundungsfehler.
// Ganz leere Zeilen und Spalten fallen weg. Verbundene Zellen: der Wert steht nur in der ersten.

// ----- ZIP -----
async function unzip(buf) {
  const v = new DataView(buf), u8 = new Uint8Array(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('zip');
  const n = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const files = new Map();
  for (let k = 0; k < n; k++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('zip');
    const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true);
    const nl = v.getUint16(p + 28, true), el = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
    files.set(name, { method, csize, off });
    p += 46 + nl + el + cl;
  }
  const read = async (name) => {
    const f = files.get(name); if (!f) return null;
    const start = f.off + 30 + v.getUint16(f.off + 26, true) + v.getUint16(f.off + 28, true);
    const raw = u8.subarray(start, start + f.csize);
    if (f.method === 0) return dec.decode(raw);
    if (f.method !== 8) throw new Error('zip');
    const s = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return await new Response(s).text();
  };
  return { read, names: [...files.keys()] };
}

// ----- Zellen -----
const xml = (s) => new DOMParser().parseFromString(s, 'application/xml');
const kids = (el, tag) => [...el.getElementsByTagName(tag)];
const colIdx = (ref) => { let n = 0; for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
const pad = (n) => String(n).padStart(2, '0');
function serialToDate(x) {
  const d = new Date(Math.round((x - 25569) * 86400000));
  return `${pad(d.getUTCDate())}.${pad(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`;
}
const numText = (s) => { const x = Number(s); return Number.isFinite(x) ? String(+x.toPrecision(12)).replace('.', ',') : s; };
const BUILTIN_DATES = new Set([14, 15, 16, 17, 22, 27, 30, 36, 50, 57]);
function dateStyles(stylesXml) {
  if (!stylesXml) return new Set();
  const d = xml(stylesXml), custom = new Map();
  for (const f of kids(d, 'numFmt')) custom.set(+f.getAttribute('numFmtId'), f.getAttribute('formatCode') || '');
  const isDate = (id) => BUILTIN_DATES.has(id) || (custom.has(id) && /[dy]/i.test(custom.get(id).replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')));
  const xfs = d.getElementsByTagName('cellXfs')[0];
  const out = new Set();
  if (xfs) kids(xfs, 'xf').forEach((xf, i) => { if (isDate(+xf.getAttribute('numFmtId'))) out.add(i); });
  return out;
}
const textOf = (el) => kids(el, 't').map(t => t.textContent).join('');

function sheetRows(sheetXml, shared, dates) {
  const d = xml(sheetXml), rows = [];
  for (const r of kids(d, 'row')) {
    const ri = (+r.getAttribute('r') || rows.length + 1) - 1, row = [];
    let ci = 0;
    for (const c of kids(r, 'c')) {
      const ref = c.getAttribute('r'); if (ref) ci = colIdx(ref);
      const t = c.getAttribute('t'), vEl = c.getElementsByTagName('v')[0], v = vEl ? vEl.textContent : '';
      let val = '';
      if (t === 's') val = shared[+v] ?? '';
      else if (t === 'inlineStr') val = textOf(c);
      else if (t === 'str' || t === 'e') val = v;
      else if (t === 'b') val = v === '1' ? 'WAHR' : v === '0' ? 'FALSCH' : v; // i18n-ok
      else if (v !== '') val = dates.has(+c.getAttribute('s')) ? serialToDate(+v) : numText(v);
      row[ci] = String(val).trim();
      ci++;
    }
    rows[ri] = row;
  }
  // Lücken füllen, ganz leere Zeilen und Spalten weglassen
  const width = Math.max(0, ...rows.filter(Boolean).map(r => r.length));
  const full = [], nums = [];
  rows.forEach((r, i) => { const row = Array.from({ length: width }, (_, k) => r?.[k] || ''); if (row.some(Boolean)) { full.push(row); nums.push(i + 1); } });
  const used = Array.from({ length: width }, (_, i) => full.some(r => r[i]));
  return { rows: full.map(r => r.filter((_, i) => used[i])), nums };
}

export async function readXlsx(file) {
  const z = await unzip(await file.arrayBuffer());
  const wbXml = await z.read('xl/workbook.xml');
  if (!wbXml) throw new Error('xlsx');
  const rels = new Map();
  const relXml = await z.read('xl/_rels/workbook.xml.rels');
  if (relXml) for (const r of kids(xml(relXml), 'Relationship')) rels.set(r.getAttribute('Id'), r.getAttribute('Target'));
  const sharedXml = await z.read('xl/sharedStrings.xml');
  const shared = sharedXml ? kids(xml(sharedXml), 'si').map(textOf) : [];
  const dates = dateStyles(await z.read('xl/styles.xml'));
  const out = [];
  for (const s of kids(xml(wbXml), 'sheet')) {
    if (s.getAttribute('state') && s.getAttribute('state') !== 'visible') continue;
    const rid = s.getAttribute('r:id') || [...s.attributes].find(a => a.name.endsWith(':id'))?.value;
    let target = rels.get(rid) || '';
    target = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
    const sx = await z.read(target); if (!sx) continue;
    out.push({ name: s.getAttribute('name') || '', ...sheetRows(sx, shared, dates) });
  }
  return out;
}
