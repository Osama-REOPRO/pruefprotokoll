// Druckansicht: kurze Liste der Türen und Tore ohne Wartungspflicht, hinten an einem Termin-Ausdruck.
// Gedrucktes Formular, bleibt deutsch. rows: [{ art, nr, standort, etage, objekt, grund }]
import { esc } from './print-tore.js';
import { SIG_AND_HEAD } from './print-tuer.js';

const PER_PAGE = 32;
export function printNoWp(rows, { datum = '' } = {}) {
  const pages = [];
  for (let i = 0; i < rows.length; i += PER_PAGE) pages.push(rows.slice(i, i + PER_PAGE));
  const objekt = rows.some(r => r.objekt !== rows[0]?.objekt);
  return pages.map((part, pi) => `<div class="ppage pnowp">
    ${SIG_AND_HEAD.head('Nicht wartungspflichtige Türen und Tore')}
    <p class="pnowp-intro">${datum ? `Termin vom <b>${esc(datum)}</b>. ` : ''}Diese Türen und Tore sind bekannt, unterliegen aber keiner Wartungspflicht und wurden daher nicht geprüft.${pages.length > 1 ? ` (Seite ${pi + 1} von ${pages.length})` : ''}</p>
    <table class="pnowp-t"><thead><tr><th>Art</th><th>Nr.</th><th>Standort / Lage</th><th>Etage</th>${objekt ? '<th>Objekt</th>' : ''}<th>Grund</th></tr></thead>
      <tbody>${part.map(r => `<tr><td>${esc(r.art)}</td><td>${esc(r.nr)}</td><td>${esc(r.standort)}</td><td>${esc(r.etage)}</td>${objekt ? `<td>${esc(r.objekt)}</td>` : ''}<td>${esc(r.grund)}</td></tr>`).join('')}</tbody></table>
  </div>`).join('');
}
