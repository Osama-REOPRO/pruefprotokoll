// Tests für merge.js (Schutz gegen verlorene Änderungen beim Speichern). Aufruf: node tools/test-merge.mjs
import assert from 'node:assert/strict';
import { merge3, fillMerge, assignInPlace } from '../merge.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', name); };

const gate = (extra = {}) => ({ id: 'g1', templateId: 'tore', siteId: 's1', data: { tor: { standort: 'Halle 1' } }, ...extra });

t('alter Stand im Speicher überschreibt keine neue Tor-Nr.', () => {
  const base = gate();
  const theirs = gate({ data: { tor: { standort: 'Halle 1', nr: '7' } } }); // anderer Tab / Türseite
  const mine = gate({ pos: { etageId: 'e1', x: 1, y: 2 } }); // Plan mit altem Stand setzt den Punkt
  const r = merge3(base, mine, theirs);
  assert.equal(r.data.tor.nr, '7');
  assert.deepEqual(r.pos, { etageId: 'e1', x: 1, y: 2 });
});

t('eigenes Leeren eines Felds bleibt geleert', () => {
  const base = gate({ data: { tor: { standort: 'Halle 1', nr: '7' } } });
  const mine = gate({ data: { tor: { standort: 'Halle 1', nr: '' } } });
  const theirs = gate({ data: { tor: { standort: 'Halle 1', nr: '7' } }, intNote: 'x' });
  const r = merge3(base, mine, theirs);
  assert.equal(r.data.tor.nr, '');
  assert.equal(r.intNote, 'x');
});

t('gleiches Feld auf beiden Seiten geändert: der Speichernde gewinnt', () => {
  const r = merge3(gate({ data: { tor: { nr: '1' } } }), gate({ data: { tor: { nr: '2' } } }), gate({ data: { tor: { nr: '3' } } }));
  assert.equal(r.data.tor.nr, '2');
});

t('gelöschtes Feld (delete) bleibt gelöscht, wenn die andere Seite es nicht geändert hat', () => {
  const base = gate({ createdFrom: 'i1' }), mine = gate(), theirs = gate({ createdFrom: 'i1', pos: { x: 1 } });
  const r = merge3(base, mine, theirs);
  assert.equal('createdFrom' in r, false);
  assert.deepEqual(r.pos, { x: 1 });
});

t('📌-Einträge mit id werden je Eintrag zusammengeführt', () => {
  const base = gate({ todos: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }] });
  const mine = gate({ todos: [{ id: 'a', text: 'A', done: true }, { id: 'b', text: 'B' }, { id: 'c', text: 'C' }] });
  const theirs = gate({ todos: [{ id: 'a', text: 'A' }, { id: 'd', text: 'D' }] }); // b dort gelöscht, d neu
  const r = merge3(base, mine, theirs);
  assert.deepEqual(r.todos.map(x => x.id), ['a', 'c', 'd']);
  assert.equal(r.todos[0].done, true);
});

t('Änderungsprotokoll: beide Seiten angehängt, beides bleibt', () => {
  const l0 = { at: '1', field: 'Nr', from: '1', to: '2' };
  const base = gate({ log: [l0] });
  const mine = gate({ log: [l0, { at: '3', field: 'Etage' }] });
  const theirs = gate({ log: [l0, { at: '2', field: 'Standort' }] });
  assert.deepEqual(merge3(base, mine, theirs).log.map(x => x.at), ['1', '2', '3']);
});

t('Koordinaten (Liste ohne id) werden nicht vermischt', () => {
  const r = merge3({ p: [1, 2] }, { p: [3, 4] }, { p: [5, 6] });
  assert.deepEqual(r.p, [3, 4]);
});

t('ohne Ausgangsstand: fehlende Felder kommen aus der Datenbank dazu, nichts verschwindet', () => {
  const mine = { id: 'g1', data: { tor: { standort: 'Halle 2' } }, pos: { x: 1 } };
  const theirs = gate({ data: { tor: { standort: 'Halle 1', nr: '7' } }, todos: [{ id: 'a' }] });
  const r = fillMerge(mine, theirs);
  assert.equal(r.data.tor.nr, '7');
  assert.equal(r.data.tor.standort, 'Halle 2');
  assert.deepEqual(r.todos, [{ id: 'a' }]);
  assert.deepEqual(r.pos, { x: 1 });
});

t('ohne Ausgangsstand: absichtlich leerer Wert bleibt leer', () => {
  assert.equal(fillMerge({ data: { tor: { nr: '' } } }, { data: { tor: { nr: '7' } } }).data.tor.nr, '');
});

t('assignInPlace ersetzt den Inhalt des Objekts im Speicher', () => {
  const o = { a: 1, b: 2 }, ref = o;
  assignInPlace(o, { b: 3, c: 4 });
  assert.equal(o, ref);
  assert.deepEqual(o, { b: 3, c: 4 });
});

console.log(`\n${n} Tests bestanden.`);
