#!/usr/bin/env node
// Prüft, dass jeder sichtbare deutsche Text der Oberfläche eine englische Übersetzung in i18n.js hat.
// Aufruf:  node tools/check-i18n.mjs          (Exit-Code 1, wenn etwas fehlt)
//          node tools/check-i18n.mjs --list   (alle gefundenen Texte mit Ergebnis zeigen)
// Liest die Texte direkt aus dem Quellcode (Strings und Template-Strings), zerlegt HTML in Textstücke
// und Attribute (placeholder, title, aria-label) und schlägt jedes Stück mit tr() aus i18n.js nach.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
globalThis.localStorage = { getItem: () => '"en"', setItem() {} };
const { tr, EN, knows } = await import(join(ROOT, 'i18n.js'));

const { strings } = await import(join(ROOT, 'tools', 'js-strings.mjs'));

// Dateien mit Oberflächentexten. print-*.js fehlen absichtlich: das Papierformular bleibt deutsch.
const FILES = ['app.js', 'guide-view.js', 'sync.js', 'backup.js', 'plan.js', 'pdfplan.js', 'template-tore.js', 'template-tuer.js', 'index.html'];

// Texte, die in beiden Sprachen gleich sind (Namen, Normen, Abkürzungen) oder keine Oberfläche sind.
const SAME = new Set(JSON.parse(readFileSync(join(ROOT, 'tools', 'i18n-same.json'), 'utf8')));

// Aufrufe, deren String-Argumente keine Oberflächentexte sind
const NONUI = new Set(['replace', 'startsWith', 'endsWith', 'includes', 'indexOf', 'split', 'match', 'test', 'matches', 'closest', 'querySelector', 'querySelectorAll',
  'getElementById', 'getItem', 'setItem', 'get', 'set', 'has', 'add', 'remove', 'toggle', 'contains', 'addEventListener', 'removeEventListener', 'getAttribute',
  'setAttribute', 'removeAttribute', 'warn', 'log', 'error', 'localeCompare', 'createElement', 'all', 'put', 'delete', 'getAll']);

const ENT = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };
const decode = (s) => s.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, m => ENT[m]).replace(/\\n/g, '\n').replace(/\\(['"`\\])/g, '$1').replace(/\\u\{?([0-9a-f]+)\}?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)));
const HOLE = '\u0000';

// Sieht das Stück wie deutscher Text für Menschen aus (und nicht wie Schlüssel, CSS, Selektor, URL)?
const GERMAN_HINT = /[äöüÄÖÜß]|\b(und|oder|der|die|das|den|dem|des|ein|eine|einen|nicht|kein|keine|mit|ohne|für|bei|auf|aus|von|zum|zur|ist|sind|wird|noch|nur|alle|neu|neue|neuer|neues|hier|bitte|tippen|wählen|Tür|Tor|Tore|Termin|Termine|Objekt|Kunde|Kunden|Protokoll|Protokolle|Prüfung|Etage|Foto|Plan|Datei|Sicherung|Notiz|Speichern|Abbrechen|Schließen|Löschen|Ändern|Zurück|Weiter|leer|erledigt|offen|gelöscht|Stück|Seite|Seiten|Bild|Bilder|Suche|Name|Straße|Ort|Datum|Uhr|heute|gestern|morgen)\b/;
// Deutscher Wortschatz aus den Schlüsseln von EN (genaue Schreibweise), um auch kleingeschriebene Einzelwörter
// wie „erledigt“ oder „leer“ zu erkennen, ohne Code-Schlüssel wie 'tor' oder 'kunde' zu melden.
const VOCAB = new Set(Object.keys(EN).flatMap(k => k.match(/[\p{L}]{2,}/gu) || []));
function looksUi(t) {
  if (!/\p{L}{2}/u.test(t)) return false;
  if (/^(https?:|#\/|\.\/|data:|blob:)/.test(t)) return false;
  if (/^[.#\[][\w-]/.test(t) && /[,\]=]/.test(t) && !/\s\p{Ll}{3,}\s/u.test(t)) return false; // CSS-Selektor
  if (/[{};]\s*$/.test(t) && /:/.test(t)) return false; // CSS
  if (/^[\w.$-]+$/.test(t)) return /[äöüÄÖÜß]/.test(t) || VOCAB.has(t) || /^\p{Lu}\p{Ll}{2,}$/u.test(t); // ein Wort
  const words = t.match(/\p{L}{2,}/gu) || [];
  return GERMAN_HINT.test(t) || words.some(w => VOCAB.has(w) || /^\p{Lu}\p{Ll}{2,}$/u.test(w));
}

// Zerlegt einen (Template-)String in die Textstücke, die später im Bildschirm stehen.
// Ein Stück kann Lücken (HOLE) für ${…} enthalten: dann ist es ein zusammengesetzter Satz.
function pieces(parts) {
  const s = parts.join(HOLE);
  const out = [];
  if (/<[a-z!\/]/i.test(s)) {
    for (const m of s.matchAll(/\b(placeholder|title|aria-label|alt)="([^"]*)"/g)) out.push(m[2]);
    const text = s.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<[^>]*>/g, '\u0001');
    for (const t of text.split('\u0001')) out.push(t);
  } else out.push(s);
  return out.map(t => decode(t).replace(/\s+/g, ' ').trim()).filter(Boolean);
}

const has = (t) => SAME.has(t) || knows(t);
// Zusammengesetzte Sätze: mit Beispielwerten füllen und prüfen, ob eine Regel (RULES) greift.
const SAMPLES = ['1', '2', 'X', 'Tür', 'Tor', '01.01.2026', ''];
function known(t) {
  if (!t.includes(HOLE)) return has(t);
  const fill = (v, edge) => { const a = t.split(HOLE); return a.map((x, k) => (k ? (k === a.length - 1 && !x.trim() || k === 1 && !a[0].trim() ? edge : v) : '') + x).join('').replace(/\s+/g, ' ').trim(); };
  const fill2 = (v) => { const a = t.split(HOLE); return a.map((x, k) => (k ? (k === a.length - 1 && !x.trim() ? '' : v) : '') + x).join('').replace(/\s+/g, ' ').trim(); };
  return SAMPLES.some(v => [fill(v, v), fill(v, ''), fill2(v)].some(f => !f || has(f)));
}
const list = process.argv.includes('--list');
const missing = new Map();
for (const f of FILES) {
  const src = readFileSync(join(ROOT, f), 'utf8');
  const lits = f.endsWith('.html') ? [{ parts: [src], line: 1 }] : strings(src);
  const lines = src.split('\n');
  for (const lit of lits) {
    if (/i18n-ok/.test(lines[lit.line - 1] || '')) continue; // bewusst nicht übersetzt (z. B. Dateinamen)
    for (const t of pieces(lit.parts)) {
      if (!looksUi(t.split(HOLE).join(' '))) continue;
      if (lit.inL) continue;
      if (NONUI.has(lit.callee)) continue; // Argument von replace(), querySelector(), settings.get() usw. // L('deutsch', 'english') bringt beide Sprachen selbst mit
      const ok = known(t);
      if (list) console.log(`${ok ? 'ok ' : 'FEHLT'}\t${f}:${lit.line}\t${t.split(HOLE).join('${…}')}`);
      if (!ok && !missing.has(t)) missing.set(t.split(HOLE).join('${…}'), `${f}:${lit.line}`);
    }
  }
}
// Mehrzahl wie `${n} ${n === 1 ? 'Etage' : 'Etagen'}` ergibt im Bildschirm „3 Etagen“: das lässt sich nicht nachschlagen.
// Dafür cnt(n, 'Etage', 'Etagen') oder L(…) benutzen.
for (const f of FILES) {
  readFileSync(join(ROOT, f), 'utf8').split('\n').forEach((line, k) => {
    if (/i18n-ok/.test(line)) return;
    for (const m of line.matchAll(/\$\{([\w.]+)\} \$\{\1 === 1 \? '[^']*\p{L}/gu)) {
      const before = line.slice(0, m.index);
      if (/\bL\(/.test(before)) continue; // steht in L(…)
      missing.set(`${m[0]}… (Mehrzahl: cnt() oder L() benutzen)`, `${f}:${k + 1}`);
    }
  });
}
if (missing.size) {
  if (!list) for (const [t, at] of missing) console.log(`${at}\t${t}`);
  console.error(`\n${missing.size} Texte ohne englische Übersetzung. In i18n.js (EN) eintragen, oder – wenn der Text in beiden Sprachen gleich ist – in tools/i18n-same.json.`);
  process.exit(1);
}
console.log('i18n: alle Oberflächentexte haben eine englische Übersetzung.');
