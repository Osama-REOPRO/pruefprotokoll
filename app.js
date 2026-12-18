import { TEMPLATE_TORE } from './template-tore.js';
import { TEMPLATE_TUER } from './template-tuer.js';
import { db, uid, requestPersistence, onOtherTabChange } from './db.js';
import { printTore } from './print-tore.js';
import { printTuer } from './print-tuer.js';
import { printNoWp } from './print-nowp.js';
import { LANG, setLang, startI18n, L, lc, cnt, tr as T } from './i18n.js';
import { exportVisit, sendFile, readFile, previewData, importData, fileName } from './sync.js';
import { exportAll, backupFileName, isBackup, previewRestore, restoreAll, localCounts, wipeLocal } from './backup.js';
import { mountPlan, preparePlanImage } from './plan.js';
import { mountMarkup, moveMarks, markSvg, INKS, WIDTHS } from './markup.js';
import { PDF_U, isPdfFile, openPdf, closePdf, pageSize, renderThumb, guessFloor, mountPdfLayer } from './pdfplan.js';
import { liveFiles, fmtSize, viewable, fileIcon } from './files.js';
import { readXlsx } from './xlsx.js';
import { renderGuide, guideHref, guidePopHTML, openGuideToc, openZoom, closeZoom } from './guide-view.js';

const TEMPLATES = { [TEMPLATE_TORE.id]: TEMPLATE_TORE, [TEMPLATE_TUER.id]: TEMPLATE_TUER };
const BY_KIND = { tor: TEMPLATE_TORE, tuer: TEMPLATE_TUER };
const PRINTERS = { [TEMPLATE_TORE.id]: printTore, [TEMPLATE_TUER.id]: printTuer };
const STATE_BTN = { ok: ['s-ok', '✓', 'o.B.'], b: ['s-b', '✗', 'B.'], nv: ['s-nv', '–', 'n.v.'] };
// Kurzbeschreibung eines Tors oder einer Tür (Standort, Typ, Nummer) unabhängig vom Formular
function unitOf(i) {
  const t = TEMPLATES[i.templateId] || TEMPLATE_TORE, u = t.unit, h = i.header || {};
  const grp = h[u.group] || {};
  const val = (k) => grp[k] ?? Object.values(h).find(g => g && g[k])?.[k];
  return { noun: u.noun, standort: val(u.standort), typ: val(u.typ), nr: val(u.nr), nrLabel: u.nrLabel };
}
// Kopfzeile: erst Nummer, dann Standort
const unitHead = (u) => u.nr ? `<b class="h-nr">${esc(u.nr)}</b>${u.standort ? ` <span class="h-st">${esc(u.standort)}</span>` : ''}` : `<b>${esc(u.standort || u.noun)}</b>`;
const unitSub = (u) => [u.typ, u.nr && `${u.nrLabel} ${u.nr}`].filter(Boolean).join(' · ');
const $app = document.getElementById('app');
// Laptop / PC (Maus): eigene, dichte Oberfläche bei jeder Fensterbreite; im schmalen Fenster rückt sie zusammen (desk.css). Handy und Tablet (Touch) haben ihre eigene Oberfläche; Tablet: tablet.css.
const deskMQ = matchMedia('(hover: hover) and (pointer: fine)');
let DESK = false;
function applyDesk() { DESK = deskMQ.matches; document.documentElement.classList.toggle('desk', DESK); if (!DESK) document.getElementById('dknav').innerHTML = ''; }
applyDesk();
// Safari/WebKit druckt nur im bedruckbaren Bereich des Druckers (@page margin:0 wird ignoriert):
// dort das Formular etwas kleiner setzen, damit es auf eine Seite passt
if (/AppleWebKit/.test(navigator.userAgent) && !/Chrome\/|Chromium|Edg\/|Android/.test(navigator.userAgent)) document.documentElement.classList.add('webkit-print');
deskMQ.addEventListener('change', () => { if (matchMedia('print').matches) return; applyDesk(); route(); }); // beim Drucken nicht umbauen

// PC im schmalen Fenster: die PC-Oberfläche bleibt und rückt zusammen.
// Leiste links → ☰-Menü (unter 900 px, desk.css). Knöpfe der Kopfzeile, die nicht mehr passen, wandern von hinten
// in ein „»“-Menü; wird das Fenster breiter, kommen sie an ihren Platz zurück.
let fitBusy = false, fitRaf = 0;
function fitDesk() {
  if (!DESK || fitBusy) return;
  const bar = $app.querySelector(':scope > header.bar');
  if (!bar) return;
  fitBusy = true;
  try {
    if (!bar.querySelector(':scope > .dk-burger')) bar.insertAdjacentHTML('afterbegin', '<button class="tb-btn icon dk-burger" data-act="navToggle" title="Menü" aria-label="Menü">☰</button>');
    let over = bar.querySelector(':scope > .tb-over');
    if (over) { // erst alles zurück an seinen Platz
      over.querySelectorAll('.tb-over-menu > *').forEach(el => { const ph = el._tbHome; if (ph?.isConnected) ph.replaceWith(el); else over.before(el); });
      over.remove(); over = null;
    }
    if (bar.scrollWidth <= bar.clientWidth + 1) return;
    const keep = (el) => el.matches('.dk-burger, .bar-title, .nav-x, .saved, [title="Zurück"], [aria-label="Zurück"], [title="Back"], [aria-label="Back"], [data-act=menu]');
    const movable = [...bar.children].filter(el => !keep(el) && !el.hidden && getComputedStyle(el).display !== 'none');
    if (!movable.length) return;
    over = document.createElement('details');
    over.className = 'tb-over';
    over.innerHTML = '<summary class="tb-btn icon" title="Weitere Knöpfe" aria-label="Weitere Knöpfe">»</summary><div class="tb-over-menu"></div>';
    const menu = over.lastChild, anchor = bar.querySelector(':scope > [data-act=menu]') || bar.querySelector(':scope > .nav-x');
    anchor ? anchor.before(over) : bar.append(over);
    const title = bar.querySelector(':scope > .bar-title');
    const fits = () => bar.scrollWidth <= bar.clientWidth + 1 && (!title || title.getBoundingClientRect().width >= 90);
    for (let i = movable.length - 1; i >= 0 && !fits(); i--) {
      const el = movable[i], ph = document.createElement('span');
      ph.hidden = true; ph.className = 'tb-ph'; el._tbHome = ph; el.replaceWith(ph);
      // Knöpfe nur mit Zeichen (🖨, 🗑) bekommen im Menü ihren Namen dazu
      const name = el.getAttribute('title') || el.getAttribute('aria-label');
      if (name && el.textContent.trim().length <= 2) el.setAttribute('data-tb-label', name);
      menu.prepend(el);
    }
    if (!menu.children.length) over.remove();
  } finally { fitBusy = false; }
}
const fitSoon = () => { if (!fitRaf) fitRaf = requestAnimationFrame(() => { fitRaf = 0; fitDesk(); }); };
new MutationObserver(fitSoon).observe($app, { childList: true });
addEventListener('resize', fitSoon);
addEventListener('hashchange', () => document.documentElement.classList.remove('nav-open'));
document.addEventListener('click', (e) => {
  const html = document.documentElement;
  if (e.target.closest('.dk-burger')) { html.classList.toggle('nav-open'); return; }
  if (html.classList.contains('nav-open') && (!e.target.closest('#dknav') || e.target.closest('#dknav a[href], #dknav [data-act]'))) html.classList.remove('nav-open');
  const ov = document.querySelector('.tb-over[open]');
  if (ov && (!ov.contains(e.target) || e.target.closest('.tb-over-menu [data-act], .tb-over-menu a'))) ov.open = false;
}, true);

// Tablet (Touch, ab 700 px, Maßstab iPad mini; tablet.css): quer steht im Protokoll die Abschnittsleiste links.
// Sie beginnt unter der Kopfzeile (deren Höhe als --hdr) und hält den aktuellen Abschnitt in Sicht.
function tabFit() {
  if (DESK) return;
  const bar = $app.querySelector(':scope > header.bar');
  if (bar) document.documentElement.style.setProperty('--hdr', bar.offsetHeight + 'px');
  const rail = $app.querySelector(':scope > .side-steps'), cur = rail?.querySelector('.side-step.cur');
  if (cur && rail.offsetParent !== null && getComputedStyle(rail).display !== 'none') {
    const r = rail.getBoundingClientRect(), c = cur.getBoundingClientRect();
    if (c.top < r.top + 8) rail.scrollTop -= r.top + 8 - c.top;
    else if (c.bottom > r.bottom - 100) rail.scrollTop += c.bottom - (r.bottom - 100);
  }
}
new MutationObserver(tabFit).observe($app, { childList: true });
addEventListener('resize', tabFit);
// Bildschirmtastatur offen (Handy/Tablet, nicht PC): html.kb. Auf dem Tablet blendet tablet.css dann die untere Leiste aus,
// damit sie nicht das Feld verdeckt, in das man gerade tippt. Die Tastatur verkleinert nur den sichtbaren Bereich (visualViewport).
if (window.visualViewport) {
  const vv = window.visualViewport;
  const kb = () => {
    const typing = !!document.activeElement?.matches?.('input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, [contenteditable]');
    document.documentElement.classList.toggle('kb', !DESK && typing && vv.scale < 1.05 && window.innerHeight - vv.height > 150);
  };
  vv.addEventListener('resize', kb);
  document.addEventListener('focusin', kb);
  document.addEventListener('focusout', () => setTimeout(kb, 60));
}

// ---------- kleine Helfer ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const buzz = (ms = 12) => { try { navigator.vibrate?.(ms); } catch {} };
const todayDE = () => new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
const settings = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('s.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('s.' + k, JSON.stringify(v)); } catch {} },
};

// ---------- Darstellung (Hell / Dunkel / Sonne) & Schriftgröße ----------
const THEMES = ['auto', 'hell', 'sonne', 'dunkel']; // auto = hell oder dunkel wie im System eingestellt
function applyLook() {
  document.documentElement.dataset.theme = settings.get('theme', 'auto');
  document.documentElement.dataset.size = settings.get('size', 'normal');
}
applyLook();

// ---------- Zustand ----------
let insp = null;      // aktuell geöffnete Prüfung
let tpl = null;       // ihre Vorlage
let step = 0;         // 0 = Stammdaten, 1..n = Abschnitte, n+1 = Abschluss
let undoState = null;

const stepCount = () => tpl.sections.length + 2;
// Abschnitt ausgeschaltet (betrifft diese Tür nicht)? Ältere Protokolle ohne Schalter: alles an.
const secOff = (sec, i = insp) => !!sec && i?.secOn?.[sec.id] === false;
// Datengruppen, die nicht jede Tür hat (Antrieb, Fangvorrichtung, Grunddaten Tür): Schalter wie bei Abschnitten.
// Gespeichert in secOn unter „h.<Gruppe>“; aus = ausgeblendet und im Ausdruck leer, Eingetragenes bleibt erhalten.
const grpSwitchable = (t, g) => g.scope === 'gate' && g.id !== t.unit.group;
const grpOff = (g, so) => so?.['h.' + g.id] === false;
const grpSwitch = (g, on, act) => `<button type="button" class="sec-sw grp-sw ${on ? 'on' : ''}" role="switch" aria-checked="${on}" data-act="${act}" data-g="${g.id}" title="${on ? 'Hat diese Tür das nicht? Ausschalten' : 'Wieder einschalten'}"><span class="sw"><i></i></span>${on ? 'an' : 'aus'}</button>`;
const grpOffNote = (noun) => `<p class="muted small off-note">${L(`Aus: hat ${noun === 'Tor' ? 'dieses Tor' : 'diese ' + esc(noun)} nicht. Bleibt im Ausdruck leer; mit dem Schalter wieder einschalten.`, `Off: this ${esc(lc(noun))} doesn't have it. Stays empty on the printout; switch it back on with the toggle.`)}</p>`;
const stepOff = (n) => n > 0 && n < stepCount() - 1 && secOff(tpl.sections[n - 1]);
const defaultSecOn = (t) => Object.fromEntries(t.sections.map(x => [x.id, !!x.always]));
// Für eine Tür ohne gespeicherte Schalter: an, wenn im letzten Protokoll dort etwas eingetragen war
const secOnFrom = (t, answers) => Object.fromEntries(t.sections.map(x => [x.id, !!x.always || x.items.some(it => answers?.[it.id]?.s || (answers?.[it.id]?.x ?? '') !== '')]));
const allItems = () => tpl.sections.filter(x => !secOff(x)).flatMap(s => s.items).filter(it => it.id);
const isCheck = (it) => it.id && !it.noStatus;
const checkItems = () => allItems().filter(isCheck);

function stats() {
  const a = insp.answers, prev = insp.prev || {};
  let ok = 0, b = 0, nv = 0, open = 0, same = 0, changed = 0;
  for (const it of checkItems()) {
    const s = a[it.id]?.s;
    if (s === 'ok') ok++; else if (s === 'b') b++; else if (s === 'nv') nv++; else open++;
    if (s && prev[it.id]?.s) (prev[it.id].s === s ? same++ : changed++);
  }
  return { ok, b, nv, open, same, changed, total: ok + b + nv + open };
}

function stepStatus(i) {
  if (i === 0) return isOn(0) ? 'done' : 'open';
  if (stepOff(i)) return 'off';
  if (i === stepCount() - 1) return isOn(i) ? 'done' : 'open';
  const sec = tpl.sections[i - 1];
  const st = sec.items.filter(isCheck).map(it => insp.answers[it.id]?.s);
  // Erledigt: alle Punkte ausgefüllt oder mit „✓ Geprüft“ bestätigt. Nur Ansehen zählt nicht.
  if (st.includes('b')) return 'defect';
  return isOn(i) ? 'done' : 'open';
}
// „✓ Geprüft“ je Abschnitt (Stammdaten: 'head', Bemerkungen & Unterschrift: 'finish', sonst die Abschnitts-ID).
// checked[key]: true = von Hand geprüft, false = von Hand zurückgenommen (gilt auch, wenn alles ausgefüllt ist),
// fehlt = automatisch (geprüft, sobald alle Punkte ausgefüllt sind bzw. der Kunde unterschrieben hat).
const secKey = (i) => i === 0 ? 'head' : i === stepCount() - 1 ? 'finish' : tpl.sections[i - 1]?.id;
const isMarked = (i) => insp.checked?.[secKey(i)] === true;
const isUnmarked = (i) => insp.checked?.[secKey(i)] === false;
const isOn = (i) => isMarked(i) || (!isUnmarked(i) && autoDone(i));
function autoDone(i) {
  if (i === stepCount() - 1) return sigOn() ? isSigned(insp) : !!(insp.datum || '').trim();
  if (i <= 0 || i >= stepCount() - 1) return false;
  const st = tpl.sections[i - 1].items.filter(isCheck).map(it => insp.answers[it.id]?.s);
  return st.length > 0 && st.every(Boolean);
}
function secHasData(i) {
  return insp.checked?.[secKey(i)] !== undefined || tpl.sections[i - 1].items.some(it => { const a = insp.answers[it.id]; return a && (a.s || a.note || a.photos?.length || (a.x !== undefined && a.x !== '' && !(Array.isArray(a.x) && !a.x.length))); });
}
// Abschnitt leeren: Häkchen, Notizen, Fotos, Angaben und „✓ Geprüft“; mit Rückgängig
function clearSection(i) {
  const sec = tpl.sections[i - 1];
  const before = Object.fromEntries(sec.items.map(it => [it.id, insp.answers[it.id]]).filter(([, a]) => a));
  const wasMarked = insp.checked?.[secKey(i)];
  for (const it of sec.items) delete insp.answers[it.id];
  sec.items.forEach(it => openNotes.delete(it.id));
  setMarked(i, null);
  buzz(20); saveNow(); renderStepKeepScroll();
  undoInline('Abschnitt geleert (Häkchen, Notizen, Fotos)', () => {
    for (const [id, a] of Object.entries(before)) if (!insp.answers[id]) insp.answers[id] = a;
    if (wasMarked !== undefined) setMarked(i, wasMarked);
    saveNow(); renderStepKeepScroll();
  });
}
// on: true = geprüft, false = nicht geprüft, null = zurück auf automatisch
function setMarked(i, on) {
  insp.checked = { ...(insp.checked || {}) };
  if (on === true || on === false) insp.checked[secKey(i)] = on; else delete insp.checked[secKey(i)];
}
// Von Hand umschalten. Stimmt der neue Stand mit dem automatischen überein, bleibt nichts Eigenes gespeichert;
// sonst merkt sich das Protokoll die Entscheidung, bis man wieder tippt.
function toggleMarked(i) {
  const next = !isOn(i);
  setMarked(i, next === autoDone(i) ? null : next);
}
function checkBtn(i = step) {
  const auto = autoDone(i), on = isOn(i);
  const why = auto ? (i === stepCount() - 1 ? (sigOn() ? 'unterschrieben' : 'Datum eingetragen') : 'alle Punkte ausgefüllt') : '';
  const hint = on ? [why, DESK ? 'nochmal klicken zum Zurücknehmen' : 'nochmal tippen zum Zurücknehmen'].filter(Boolean).join(' · ')
    : auto ? 'von Hand zurückgenommen' : '';
  return `<div class="sec-check"><button class="check-btn ${on ? 'on' : ''}" data-act="secCheck" data-step="${i}" aria-pressed="${on}">${on ? '✓ Geprüft' : '☐ Abschnitt als geprüft markieren'}</button>${hint ? `<span class="muted small">${hint}</span>` : ''}</div>`;
}

// ---------- Speichern ----------
let saveTimer = null;
function saveNow() {
  clearTimeout(saveTimer); saveTimer = null;
  insp.lastStep = step;
  // Neue Tür aus diesem Protokoll: nur die Felder an die Tür geben, die das Protokoll seit dem letzten Mal geändert hat
  let sent = null;
  if (insp.freshGate && insp.gateId) { sent = insp.freshSent || null; insp.freshSent = doorData(insp); }
  const p = db.put(vlStore(insp), insp);
  p.then(() => showSaved());
  if (sent !== null || (insp.freshGate && insp.gateId)) { const i = insp; p.then(() => syncFreshGate(i, sent)); }
  return p;
}
function saveSoon() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 400); markUnsaved(); }
function markUnsaved() { const el = document.getElementById('saved'); if (el) { el.textContent = '…'; el.classList.remove('ok'); } }
function showSaved() {
  const el = document.getElementById('saved');
  if (el) { el.textContent = '✓ gespeichert'; el.classList.add('ok'); }
}
// Bei Unterbrechung (Anruf, App-Wechsel, Bildschirm aus) sofort sichern
document.addEventListener('visibilitychange', () => { if (document.hidden && insp) saveNow(); else if (!document.hidden && insp) keepAwake(); });
window.addEventListener('pagehide', () => { if (insp) saveNow(); });

// Bildschirm während der Prüfung anlassen
let wakeLock = null;
async function keepAwake() {
  try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => wakeLock = null); } } catch {}
}
function releaseAwake() { try { wakeLock?.release(); } catch {} wakeLock = null; }

// ---------- Snackbar mit Rückgängig ----------
// Hinweise: kurz einblenden, blockieren keine Knöpfe (Tipps gehen durch)
function snack(text) {
  const el = document.getElementById('snack');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 3500);
}
// Hinweis mit „Rückgängig“ (der Knopf lässt sich antippen, der Rest der Leiste nicht)
function snackUndo(text, undoFn) {
  const el = document.getElementById('snack');
  el.innerHTML = `<span>${esc(text)}</span><button class="snack-undo" data-act="undo">↶ Rückgängig</button>`;
  el.classList.add('show');
  undoState = undoFn;
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.classList.remove('show'); if (undoState === undoFn) undoState = null; }, 7000);
}

// Rückgängig erscheint genau dort, wo der Sammel-Knopf war, und verdeckt nichts
let undoTimer = null;
function undoInline(text, undoFn) {
  const tools = (DESK && document.querySelector(`#sec-${step} .sec-tools`)) || document.querySelector('.sec-tools');
  if (!tools) return;
  tools.innerHTML = `<div class="undo-bar"><span>${esc(text)}</span><button data-act="undo">↶ Rückgängig</button></div>`;
  undoState = undoFn;
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => { undoState = null; if (document.querySelector('.undo-bar')) renderStepKeepScroll(); }, 6000);
}
function renderStepKeepScroll() { const y = window.scrollY; if (DESK) renderAllDesk(null); else renderStep(); window.scrollTo(0, y); }

// ---------- Desktop: alle Abschnitte einer Prüfung auf einer Seite ----------
// Die einzelnen Schritte werden wie auf dem Handy erzeugt, hier aber gesammelt und untereinander gezeigt.
let COLLECT = null, deskShown = null;
function paint(html) {
  if (!COLLECT) { $app.innerHTML = html; return false; }
  let body = (html.match(/<main class="step">([\s\S]*)<\/main>/) || [])[1] || '';
  const nav = html.match(/<nav class="bottom">([\s\S]*)<\/nav>/);
  if (step === stepCount() - 1 && nav) body += `<div class="dk-finish-nav">${nav[1].replace(/<button class="nav-btn" data-act="prev">[^<]*<\/button>/, '')}</div>`;
  COLLECT.push(`<section class="dk-sec" id="sec-${step}" data-step="${step}">${body}</section>`);
  return true;
}
function renderAllDesk(target) {
  const keep = step;
  COLLECT = [];
  try { for (let i = 0; i < stepCount(); i++) { step = i; renderStep(); } }
  finally { var parts = COLLECT; COLLECT = null; step = keep; }
  $app.innerHTML = `${topBar()}<main class="step dk-all">${parts.join('')}</main>`;
  deskShown = insp.id;
  hydrateThumbs(); initSigPad('ag'); initSigPad('an'); checkDupes();
  refreshChrome();
  if (target != null) scrollToSec(target);
}
function scrollToSec(i) {
  const el = document.getElementById('sec-' + i);
  if (!el) return;
  spyLock = Date.now();
  window.scrollTo(0, i === 0 ? 0 : el.getBoundingClientRect().top + window.scrollY - 56);
  markSide(i);
}
function markSide(i) {
  document.querySelectorAll('.side-step').forEach(b => b.classList.toggle('cur', +b.dataset.step === i));
}
// Beim Scrollen: Abschnitt links markieren und Adresse mitführen (ohne neu aufzubauen)
let spyLock = 0, spyRaf = 0;
window.addEventListener('scroll', () => {
  if (!DESK || spyRaf || !insp || !document.querySelector('main.dk-all')) return;
  spyRaf = requestAnimationFrame(() => {
    spyRaf = 0;
    if (Date.now() - spyLock < 150) return;
    let cur = 0;
    const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
    document.querySelectorAll('.dk-sec').forEach(el => { if (el.getBoundingClientRect().top <= 140) cur = +el.dataset.step; });
    if (atEnd) cur = Math.max(cur, stepCount() - 1);
    if (cur === step) return;
    spySet(cur);
  });
}, { passive: true });
function spySet(cur) {
  if (cur === step) return;
  step = cur; markSide(cur);
  const h = `#/p/${insp.id}/${cur}`;
  history.replaceState(null, '', h); lastHash = h;
  settings.set('last', { id: insp.id, step: cur, at: Date.now() });
}

// ---------- Routing ----------
let lastHash = '', prevHash = '', listBack = '', routing = 0;
// Zuletzt besuchte Seite außerhalb eines Protokolls (z. B. die Türseite): dorthin nach dem Löschen
let lastOutside = '';
const backOf = { o: '#/o', k: '#/k' };
// Spur der besuchten Seiten: ‹ Zurück geht immer den Weg zurück, den man gekommen ist (wie ein Stapel).
// Geht man zur vorigen Seite, wird die aktuelle abgelegt; so kommt man immer wieder zum Anfang.
// Ein Protokoll (alle Schritte, Ansicht/Bearbeiten) und ein Plan (alle Etagen) zählen je als eine Seite.
let trail = (() => { try { return JSON.parse(sessionStorage.getItem('trail')) || []; } catch { return []; } })(), trailBackStep = false, trailBackY = 0;
const trailKey = (h) => { const p = (h || '').replace(/^#\/?/, '').split('/'); return p[0] === 'p' || p[0] === 'plan' ? `${p[0]}/${p[1]}` : p.join('/'); };
function trailVisit(h) {
  const k = trailKey(h), p = (h || '').replace(/^#\/?/, '').split('/');
  const top = !p[0] || (['k', 'o', 'tueren'].includes(p[0]) && !p[1]); // Hauptlisten: neuer Anfang
  const n = trail.length;
  trailBackStep = n > 1 && trail[n - 2].k === k; // zurück zur vorigen Seite
  trailBackY = trailBackStep && trail[n - 2].h === h ? trail[n - 2].y || 0 : 0;
  if (top) trail = [{ k, h }];
  else if (trailBackStep) { trail.pop(); trail[n - 2].h = h; }
  else if (n && trail[n - 1].k === k) trail[n - 1].h = h; // gleiche Seite (anderer Schritt / andere Etage)
  else trail.push({ k, h });
  if (trail.length > 40) trail = trail.slice(-40);
  try { sessionStorage.setItem('trail', JSON.stringify(trail)); } catch {}
}
const trailPrev = () => trail.length > 1 ? trail[trail.length - 2].h : '';
// ✕ schließt die ganze Kette: zurück zum Anfang, also zum letzten Anker vor dieser Seite
// (Übersicht, Kunden, Objekte, Türen und Tore oder ein Termin). Auf der Übersicht gibt es nichts zu schließen.
const hParts = (h) => (h || '').replace(/^#\/?/, '').split('/');
const isAnchor = (h) => { const p = hParts(h); return !p[0] || (['k', 'o', 'tueren'].includes(p[0]) && !p[1]) || (p[0] === 't' && !!p[1] && !p[2]); };
function chainStart() {
  if (!hParts(location.hash)[0]) return null;
  for (let i = trail.length - 2; i >= 0; i--) if (isAnchor(trail[i].h)) return i;
  return -1; // ohne Spur (z. B. direkt geöffnet): zur Übersicht
}
const xBtn = (cls = 'icon-btn') => chainStart() === null ? '' : `<button class="${cls} nav-x" data-act="navClose" aria-label="Schließen" title="Schließen">✕</button>`;
async function navClose() {
  const i = chainStart(); if (i === null) return;
  closeJump();
  if (insp) await saveNow();
  if (visit && /^#\/t\//.test(location.hash)) await saveVisit();
  const h = i >= 0 ? trail[i].h : '#/';
  trail = i >= 0 ? trail.slice(0, i + 1) : [];
  try { sessionStorage.setItem('trail', JSON.stringify(trail)); } catch {}
  location.hash = h;
}
const screenOf = (h) => (h || '').replace(/^#\/?/, '').split('/').slice(0, 2).join('/');
// Handbuch: merken, woher man kam, damit ✕ genau dorthin (und an dieselbe Stelle) zurückführt
let guideReturn = null, pendingY = null;
const isGuide = (h) => /^#\/handbuch/.test(h || '');
async function route() {
  if (isGuide(location.hash) && !isGuide(lastHash)) guideReturn = { hash: lastHash || '#/', y: window.scrollY };
  routing++;
  try { await routeInner(); } finally { routing--; }
  if (DESK) await renderNav();
  if (pendingY != null) { const y = pendingY; pendingY = null; requestAnimationFrame(() => window.scrollTo(0, y)); }
}
async function routeInner() {
  await flushReg();
  prevHash = lastHash;
  if (!/^#\/p\//.test(location.hash)) lastOutside = location.hash;
  // Bildlauf der verlassenen Seite merken: bei ‹ Zurück steht man wieder an derselben Stelle
  if (location.hash !== lastHash && trail.length && trail[trail.length - 1].h === lastHash) trail[trail.length - 1].y = window.scrollY;
  if (location.hash !== lastHash) { lastHash = location.hash; window.scrollTo(0, 0); }
  if (trailKey(location.hash) !== trail[trail.length - 1]?.k || location.hash !== trail[trail.length - 1]?.h) { trailVisit(location.hash); if (trailBackStep && trailBackY && pendingY == null) pendingY = trailBackY; }
  closeJump();
  closeZoom();
  document.getElementById('snack').classList.remove('show');
  const h = location.hash.replace(/^#\/?/, '');
  const parts = h.split('/');
  if (parts[0] !== 'plan') planClose();
  if (parts[0] !== 'p') { viewMode = false; document.documentElement.classList.remove('vl'); }
  if (parts[0] === 'plan' && parts[1]) {
    if (insp) await leaveInsp();
    insp = null; tpl = null; visit = null; curDoor = null; doorScope = null;
    const ret = planMem && planMem.hash === location.hash && (trailBackStep || planReload);
    planReload = false;
    planBack = trailPrev() || `#/o/${parts[1]}`;
    planRestore = ret ? planMem : null;
    // Zusatz im Pfad: /g/<Tür> (diese Tür zeigen) und /t/<Termin> (Aufgaben dieses Termins auf dem Plan)
    planCtx = {}; for (let i = 3; i + 1 < parts.length; i += 2) { if (parts[i] === 't') planCtx.vid = parts[i + 1]; if (parts[i] === 'g') planCtx.gid = parts[i + 1]; }
    return renderPlan(parts[1], parts[2]);
  }
  if (!['p', 'd', 'druck', 'druck-t', 'handbuch'].includes(parts[0])) {
    // Woher man kam: Türseite, Objekt und Kunde führen mit ‹ genau dorthin zurück
    if ((parts[0] === 'o' || parts[0] === 'k') && parts[1] && !parts[2]) backOf[parts[0]] = trailPrev() || `#/${parts[0]}`;
  }
  if ((parts[0] === 'druck' || parts[0] === 'druck-t') && parts[1]) {
    if (insp) await saveNow();
    releaseAwake();
    if (parts[0] === 'druck') {
      const r = await db.get('inspections', parts[1]);
      return renderPrint([parts[1]], `#/p/${parts[1]}/${(TEMPLATES[r?.templateId]?.sections.length ?? 0) + 1}`);
    }
    // Termin drucken: je Wartung das neueste Protokoll ihrer Tür (so wie es in der Liste steht).
    // Türen ohne Wartungspflicht nicht; die kommen auf Wunsch als kurze Liste ans Ende.
    const v = ensurePairs(await db.get('visits', parts[1]));
    const rows = (await visitRows(v)).doors.filter(r => !parts[2] || r.pairId === parts[2]);
    const ids = rows.filter(r => r.wartung && r.proto && !noWp(r.gate)).map(r => r.proto.id);
    return renderPrint(ids, `#/t/${v.id}`, { nowp: await noWpOfVisit(v, rows, parts[2]) });
  }
  if (parts[0] === 'vorlagen') {
    if (insp) await leaveInsp();
    insp = null; tpl = null; visit = null;
    releaseAwake();
    settings.set('last', null);
    return renderPresets();
  }
  if (parts[0] === 'handbuch') {
    if (insp) await saveNow();
    releaseAwake();
    return renderGuide($app, parts[1], parts[2]);
  }
  if (parts[0] === 't' && parts[1]) {
    if (insp) await leaveInsp();
    insp = null; tpl = null;
    releaseAwake();
    settings.set('last', null);
    if (visit?.id !== parts[1]) { selItems = new Set(); selMode = false; } // Auswahl gilt nur für diesen Termin
    visitQuery = searchMem['t/' + parts[1]] || ''; // Suche bleibt je Termin stehen (auch nach Tür oder Protokoll und zurück)
    visit = await db.get('visits', parts[1]);
    if (!visit) { location.hash = '#/'; return; }
    const migrate = !Array.isArray(visit.pairs);
    ensurePairs(visit);
    // Paare zeigen den aktuellen Stand von Kunde und Objekt (auf deren Seiten geändert); sonst schriebe der Termin die alte Kopie zurück
    let fresh = false;
    for (const p of visit.pairs) {
      const st = await db.get('sites', p.siteId), c = await db.get('customers', p.customerId);
      fresh = takeStamm(p, 'objekt', st) | fresh;
      if (c && p.kPicked != null && p.kPicked === p.kunde?.name) p.kPicked = c.name || '';
      fresh = takeStamm(p, 'kunde', c) | fresh;
    }
    if (fresh) await db.put('visits', visit);
    if (migrate) await saveVisit();
    return parts[2] === 'edit' ? renderVisitEdit() : renderVisit();
  }
  if (['o', 'd', 'k', 'tueren'].includes(parts[0])) {
    if (insp) await leaveInsp();
    insp = null; tpl = null; visit = null;
    releaseAwake();
    settings.set('last', null);
    if (parts[0] === 'd' && parts[1]) { listBack = trailPrev(); loadLearn(); return renderDoor(parts[1]); }
    curDoor = null; doorScope = null;
    if (screenOf(location.hash) !== screenOf(prevHash)) selDoors = new Set();
    regKey = screenOf(location.hash); regQuery = searchMem[regKey] || ''; // Suche bleibt je Liste stehen (Tür öffnen und zurück)
    if (parts[0] === 'k') return parts[1] ? renderKunde(parts[1]) : renderKunden();
    if (parts[0] === 'o' && parts[1] && parts[2] === 'import') return renderImport(parts[1]);
    if (parts[0] === 'o') return parts[1] ? renderObjekt(parts[1]) : renderObjekte();
    return renderDoors();
  }
  if (parts[0] === 'p' && parts[1]) {
    // Link aus einem Termin (z. B. in einem neuen Tab geöffnet): #/p/<Protokoll>/<Schritt>/t/<Termin>
    if (parts[3] === 't' && parts[4]) { setCtx(parts[1], parts[4]); history.replaceState(null, '', `#/p/${parts[1]}/${parts[2]}`); lastHash = location.hash; if (trail.length) trail[trail.length - 1].h = lastHash; parts.length = 3; }
    protoFrom = trailPrev();
    { const m = (protoFrom || '').match(/^#\/t\/([^/]+)/) || (protoFrom || '').match(/^#\/plan\/.*\/t\/([^/]+)/); if (m) setCtx(parts[1], m[1]); }
    if (!insp || insp.id !== parts[1]) {
      if (insp) await leaveInsp();
      insp = await db.get('inspections', parts[1]) || await db.get('vorlagen', parts[1]);
      if (!insp) { location.hash = '#/'; return; }
      tpl = TEMPLATES[insp.templateId];
      // Neueste Protokolle folgen der Tür; „letztes Mal“ ist das jüngste Protokoll vor diesem Datum
      if (insp.gateId) { insp.live = await isLive(insp); if (insp.live) await refreshFromDoor(insp); else await refreshPrev(insp); }
      await loadTodos();
      await loadCtxNotes();
      loadLearn();
      await loadPresets();
      // Anzahl der Flügel steht jetzt unter Grunddaten Tür (früher bei Tür)
      if (insp.header?.tuer?.fluegel && !insp.header.grund?.fluegel) { (insp.header.grund ||= {}).fluegel = insp.header.tuer.fluegel; delete insp.header.tuer.fluegel; }
      // Name des Kunden-Unterzeichners vom letzten Tor dieses Termins vorschlagen
      if (ctxVid() && !insp.sig.ag.name) {
        const v = await db.get('visits', ctxVid());
        if (v?.agName) insp.sig.ag.name = v.agName;
      }
    }
    doorNow = insp.gateId && insp.live === false ? await db.get('gates', insp.gateId) : null;
    if (doorNow && doorNow.templateId !== insp.templateId) doorNow = null; // umgewandelt: Felder passen nicht zueinander
    // Ansicht (nur lesen) nur auf Wunsch; sonst öffnet jedes Protokoll zum Bearbeiten
    document.documentElement.classList.toggle('vl', !!insp.vorlage);
    if (parts[2] === 'v' && insp.vorlage) { history.replaceState(null, '', `#/p/${insp.id}/1`); lastHash = location.hash; parts[2] = '1'; }
    if (parts[2] === 'v') {
      viewBack = protoFrom || '';
      if (!viewBack) viewBack = ctxVid() ? `#/t/${ctxVid()}` : insp.gateId ? `#/d/${insp.gateId}` : '#/';
      viewMode = true; releaseAwake();
      return renderView();
    }
    viewMode = false; deskShown = null;
    step = Math.max(0, Math.min(stepCount() - 1, parseInt(parts[2] ?? (insp.lastStep > 0 ? insp.lastStep : 1), 10) || 0));
    if (step > (insp.maxStep ?? 0)) insp.maxStep = step;
    settings.set('last', { id: insp.id, step, at: Date.now() });
    keepAwake();
    renderStep();
  } else {
    if (insp) await leaveInsp();
    insp = null; tpl = null; visit = null;
    releaseAwake();
    settings.set('last', null);
    return renderHome();
  }
}
window.addEventListener('hashchange', route);

// ---------- Türen in neuem Tab ----------
// Jede Zeile, die eine Tür, ein Protokoll, einen Termin, Kunden oder ein Objekt öffnet, ist ein echter Link:
// Rechtsklick „Link in neuem Tab öffnen“, Mittelklick und Strg/⌘-Klick gehen wie auf jeder Webseite.
// Tabellenzeilen am PC bekommen dafür einen unsichtbaren Link über die ganze Zeile (desk.css .row-lk).
const ROW_HREF = { openDoor: (id) => `#/d/${id}`, open: (id) => `#/p/${id}`, openVisit: (id) => `#/t/${id}` };
const rowHref = (el) => el.dataset.link || (el.dataset.act === 'menuGo' ? el.dataset.href : ROW_HREF[el.dataset.act]?.(el.dataset.id)) || '';
function linkRows() {
  $app.querySelectorAll('tr.dt-click:not(.has-lk)').forEach(tr => {
    const h = rowHref(tr), td = [...tr.cells].find(c => !c.matches('.cb, .acts, .wcb'));
    if (!h || !td) return;
    tr.classList.add('has-lk');
    td.insertAdjacentHTML('afterbegin', `<a class="row-lk" href="${esc(h)}" tabindex="-1" aria-hidden="true"></a>`);
  });
}
new MutationObserver(linkRows).observe($app, { childList: true, subtree: true });
// Strg/⌘/Umschalt-Klick auf einen Link: das macht der Browser (neuer Tab / neues Fenster), diese Seite bleibt, wo sie ist
addEventListener('click', (e) => { if ((e.ctrlKey || e.metaKey || e.shiftKey || e.button > 0) && e.target.closest?.('a[href^="#/"]')) e.stopPropagation(); }, true);
// Auf dem Plan öffnet eine Tür am PC immer in einem neuen Tab: der Plan bleibt, wie er ist (Handy/Tablet: im selben Fenster)
function openDoorFromPlan(gid) { if (DESK) window.open(`${location.pathname}${location.search}#/d/${gid}`, '_blank'); else location.hash = `#/d/${gid}`; }
// Im Termin öffnet die Tür (Zeile, Name, PC-Tabelle) immer die Seite der Tür. Nur die Aufgabe „Wartung“ darunter öffnet
// das heutige Protokoll (wartHref), sonst ebenfalls die Tür. Der Termin steht im Link, damit ein neuer Tab ihn kennt.
const wartToday = (r, v = visit) => { const p = r.wartung && r.proto; return p && v && dateKey(p.datum) === dateKey(v.datum || todayDE()) ? p : null; };
const wartHref = (r, v = visit) => { const p = wartToday(r, v); return p ? `#/p/${p.id}/${p.lastStep > 0 ? p.lastStep : 1}/t/${v.id}` : `#/d/${r.id}`; };
// Kennzeichen an der Wartung, wenn sie zum Protokoll führt (nicht zur Tür)
const wartGo = (r, v = visit) => wartToday(r, v) ? ` <span class="link-ish small">📄 Protokoll ›</span>` : '';

// ---------- Mehrere Tabs nebeneinander ----------
// Ändert ein anderer Tab etwas, lädt dieser Tab seine Ansicht neu aus der Datenbank, damit er keinen alten Stand
// zeigt oder zurückschreibt. Wer hier gerade tippt oder ein Fenster offen hat, wird nicht gestört: dann erst danach.
let otherChanged = false, otherT = 0;
const otherSoon = () => { if (otherChanged) { clearTimeout(otherT); otherT = setTimeout(otherRefresh, 250); } };
onOtherTabChange((m) => { if (m.wipe) return dropAndReload(); otherChanged = true; otherSoon(); });
const busyHere = () => !!(document.activeElement?.matches?.('input, textarea, select, [contenteditable="true"]')
  || document.getElementById('sheet')?.classList.contains('show') || document.querySelector('.tb-over[open], details.col-pick[open], #gzoom.show')
  || document.body.classList.contains('col-resizing') || PS?.draw);
async function otherRefresh() {
  if (!otherChanged) return;
  if (routing) return void (otherT = setTimeout(otherRefresh, 250));
  if (!document.hidden && document.hasFocus() && busyHere()) return; // weiter, sobald man das Feld verlässt oder den Tab wechselt
  if (/^#\/(handbuch|druck)|\/import$/.test(location.hash)) return; // nichts aus der Datenbank zu zeigen
  otherChanged = false;
  if (saveTimer && insp) await saveNow();
  if (visitTimer && visit) await saveVisit();
  await flushReg();
  const y = scrollY;
  insp = null; tpl = null; // Protokoll neu laden, nicht den alten Stand speichern
  if (planCtl && PS) { planClose(); planReload = true; }
  await route();
  window.scrollTo(0, y);
}
document.addEventListener('focusout', () => setTimeout(otherSoon, 0));
document.addEventListener('visibilitychange', otherSoon);
addEventListener('blur', otherSoon);
addEventListener('focus', otherSoon);
const go = (s) => { location.hash = `#/p/${insp.id}/${s}`; };
// Nächster / voriger Abschnitt, ausgeschaltete Abschnitte werden übersprungen
// Zurück / Weiter zeigen auch ausgeschaltete Abschnitte (klein, mit Schalter), damit man sie wieder einschalten kann;
// „Check und weiter“ springt über sie hinweg.
function stepBy(d, skipOff = false) { let n = step + d; while (skipOff && stepOff(n)) n += d; return Math.max(0, Math.min(stepCount() - 1, n)); }

// ---------- Startseite ----------
// ---------- Suchen (Tür-Nr. zuerst) und doppelte Türen erkennen ----------
// Nummern vergleichen ohne Leerzeichen, Punkte, Striche: „1.UG 14“ = „1ug14“
const normNr = (s) => String(s || '').toLowerCase().replace(/[\s.\-_/]+/g, '');
const normTxt = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');
// Unscharfe Suche für Vorschläge: die getippten Zeichen müssen in dieser Reihenfolge vorkommen, aber nicht direkt
// hintereinander („t2h3“ findet „T30-2 H3-2“). Leerzeichen in der Eingabe zählen nicht. Ergebnis: Punkte, -1 = kein Treffer.
// Ganz gleich > Anfang > zusammenhängend > verstreut; Treffer an Wortanfängen und am Stück zählen mehr.
function fuzzyScore(q, text) {
  q = normTxt(q).replace(/\s+/g, ''); if (!q) return 0;
  const t = normTxt(text), n = t.length, m = q.length;
  if (m > n) return -1;
  if (t === q) return 10000;
  if (t.startsWith(q)) return 5000 - n;
  const al = (c) => /[a-z0-9]/.test(c), dg = (c) => /[0-9]/.test(c);
  const start = (i) => i === 0 || !al(t[i - 1]) || dg(t[i]) !== dg(t[i - 1]);
  const at = t.indexOf(q);
  if (at >= 0) return 3000 + (start(at) ? 500 : 0) - at - n;
  // beste Zuordnung: prev[i] = Punkte, wenn das bisher letzte Zeichen von q auf t[i] liegt
  let prev = new Array(n).fill(-Infinity);
  for (let j = 0; j < m; j++) {
    const cur = new Array(n).fill(-Infinity); let best = j === 0 ? 0 : -Infinity;
    for (let i = 0; i < n; i++) {
      if (t[i] === q[j]) {
        const run = i > 0 && prev[i - 1] > -Infinity ? prev[i - 1] + 3 : -Infinity; // direkt hinter dem vorigen Treffer
        const jump = best > -Infinity ? best + (start(i) ? 2 : 0) : -Infinity;
        if (run > -Infinity || jump > -Infinity) cur[i] = Math.max(run, jump) + 1;
      }
      if (j > 0 && prev[i] > best) best = prev[i]; // erst danach: der nächste Treffer muss weiter hinten liegen
    }
    prev = cur;
  }
  const sc = Math.max(...prev);
  return sc === -Infinity ? -1 : 1000 + sc * 10 - n;
}
// Liste nach Treffer-Güte sortieren (bei Gleichstand bleibt die bisherige Reihenfolge, z. B. Häufigkeit)
const fuzzyFilter = (list, q, txt = (x) => x) => list.map((x, i) => ({ x, i, s: fuzzyScore(q, txt(x)) })).filter(o => o.s >= 0)
  .sort((a, b) => b.s - a.s || a.i - b.i).map(o => o.x);
// Treffer-Punkte: Nummer zählt am meisten, dann Standort usw.; 0 = kein Treffer
function matchScore(i, q) {
  const nq = normNr(q), toks = normTxt(q).split(/\s+/).filter(Boolean);
  if (!toks.length) return 1;
  const u = unitOf(i), h = i.header || {}, g = h.tor || h.grund || {}, nr = normNr(u.nr);
  let sc = 0;
  if (nr && nq) sc = nr === nq ? 100 : nr.startsWith(nq) ? 60 : nr.includes(nq) ? 40 : 0;
  const hay = normTxt([u.nr, u.standort, u.typ, g.hersteller, g.fabrNr, u.noun, h.objekt?.name, h.objekt?.strasse, h.kunde?.name].join(' '));
  if (toks.every(t => hay.includes(t))) sc = Math.max(sc, 10 + (normTxt(u.standort).includes(toks[0]) ? 5 : 0));
  return sc;
}
const kindOf = (i) => TEMPLATES[i.templateId]?.kind;
// Gleiche Nummer, gleiche Art, gleiches Objekt in derselben Liste (Termin) = doppelt
const dupKey = (i) => { const n = normNr(unitOf(i).nr); return n ? `${i.siteId || ''}|${kindOf(i)}|${n}` : null; };
function dupSet(items) {
  const c = new Map(); items.forEach(i => { const k = dupKey(i); if (k) c.set(k, (c.get(k) || 0) + 1); });
  return new Set(items.filter(i => c.get(dupKey(i)) > 1).map(i => i.id));
}
const dupPill = '<span class="pill red dup-pill" title="Diese Nummer gibt es in diesem Termin mehrmals">doppelt</span>';
const searchBox = (id, q, ph) => `<div class="search-box"><input class="field" type="search" id="${id}" value="${esc(q)}" placeholder="${ph}" autocomplete="off" enterkeyhint="search">${q ? `<button class="search-x" data-act="clearSearch" data-for="${id}" aria-label="Suche leeren">×</button>` : ''}</div>`;
let homeQuery = '', visitQuery = '';
// Gemerkte Suchtexte je Seite (Türen und Tore, ein Objekt, ein Termin), damit die Suche nach dem Öffnen eines Treffers und ‹ Zurück noch da ist
const searchMem = {};
const setVisitQ = (v) => { visitQuery = v; if (visit) searchMem['t/' + visit.id] = v; };
const setRegQ = (v) => { regQuery = v; if (regKey) searchMem[regKey] = v; };
// Suchfeld neu zeichnen, ohne dass der Cursor springt
async function rerenderKeepFocus(id, fn) {
  const el = document.getElementById(id), pos = el?.selectionStart;
  await fn();
  const n = document.getElementById(id);
  if (n && el) { n.focus(); try { n.setSelectionRange(pos, pos); } catch {} }
}
// Treffer über alle Termine (Übersicht)
function searchResults(all, visits, q) {
  const vById = new Map(visits.map(v => [v.id, v]));
  const hits = all.map(i => [i, matchScore(i, q)]).filter(([, sc]) => sc > 0)
    .sort((a, b) => b[1] - a[1] || dateKey(b[0].datum).localeCompare(dateKey(a[0].datum))).slice(0, 60).map(([i]) => i);
  return { hits, vOf: () => null };
}

async function renderHome() {
  const { infos: vInfo, visits, inspections } = await visitInfos();
  const all = inspections.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const isDone = (x) => x.n && x.d === x.n;
  const open = vInfo.filter(x => !isDone(x)).sort((a, b) => dateKey(a.v.datum).localeCompare(dateKey(b.v.datum)));
  const done = vInfo.filter(isDone).sort((a, b) => dateKey(b.v.datum).localeCompare(dateKey(a.v.datum)));
  // Protokolle ohne Tür (sehr alte Einzelprüfungen); alle anderen findet man über ihre Tür
  const single = all.filter(i => !i.gateId);
  const resume = all.find(i => Object.values(i.answers || {}).some(a => a.s) && openCount(i) > 0 && dateKey(i.datum) >= dateKey(todayDE()));
  if (DESK) return renderHomeDesk({ open, done, single, resume, all, visits });
  const sr = homeQuery.trim() ? searchResults(all, visits, homeQuery) : null;

  $app.innerHTML = `
    <header class="bar">
      <div class="bar-title">Prüfprotokolle</div>
      <a class="icon-btn as-a" href="#/handbuch" aria-label="Handbuch öffnen" title="Feldhandbuch">📖</a>
      <button class="icon-btn" data-act="size" aria-label="Schriftgröße">A<small>A</small></button>
      <button class="icon-btn lang-btn" data-act="lang" aria-label="Sprache">${LANG === 'en' ? 'DE' : 'EN'}</button>
      <button class="icon-btn" data-act="theme" aria-label="Darstellung">${{ auto: '<small>Auto</small>', hell: '☀︎', sonne: '◐', dunkel: '☾' }[settings.get('theme', 'auto')]}</button>
    </header>
    <main class="home">
      ${resume ? `
        <button class="resume-card" data-act="open" data-id="${resume.id}">
          <span class="eyebrow">Weitermachen</span>
          <strong>${esc(unitOf(resume).standort || inspTitle(resume))}</strong>
          <span class="muted">${esc(inspTitle(resume))}</span>
          ${progressMini(resume)}
        </button>` : ''}
      ${all.length ? searchBox('homeSearch', homeQuery, 'Tür suchen: Tür-Nr., Standort, Objekt …') : ''}
      ${sr ? `<section class="card"><h2>Treffer <span class="muted small">${sr.hits.length}</span></h2>${sr.hits.map(i => {
        const u = unitOf(i), v = sr.vOf(i), [cls, label] = itemState(i);
        return `<div class="row-wrap"><a class="list-row as-a lk" href="#/p/${i.id}" data-act="open" data-id="${i.id}"><span><strong>${u.nr ? `<span class="nr-tag">${esc(u.nr)}</span> ` : ''}${esc(u.standort || `${u.noun} ohne Standort`)}</strong><br>
          <span class="muted small">${esc(u.noun)} · ${esc(inspTitle(i))}${v ? ` · Termin ${esc(v.datum || '')}` : i.datum ? ' · ' + esc(i.datum) : ''}</span></span>
          <span class="pill ${cls === 'maengel' ? 'red' : cls === 'fertig' ? 'green' : cls === 'arbeit' ? 'attn' : ''}">${esc(label)}</span></a></div>`;
      }).join('') || '<p class="muted">Nichts gefunden.</p>'}</section>` : ''}
      ${sr ? '' : `<button class="big-btn primary" data-act="newVisit">＋ Neuer Termin</button>
      <div class="nav3"><a class="big-btn as-a" href="#/k">👤 Kunden</a><a class="big-btn as-a" href="#/o">🏢 Objekte</a><a class="big-btn as-a" href="#/tueren">🚪 Türen</a></div>
      <a class="big-btn as-a" href="#/vorlagen">📋 Vorlagen</a>
      <label class="big-btn recv-btn">⇅ Termin empfangen (Datei öffnen)<input type="file" accept=".json,application/json" data-import hidden></label>
      ${open.length ? `<section class="card"><h2>Termine</h2>${open.map(visitRow).join('')}</section>` : ''}
      ${done.length ? `<section class="card"><h2>Erledigt</h2>${done.slice(0, 30).map(visitRow).join('')}</section>` : ''}
      ${single.length ? `<section class="card"><h2>Einzelne Prüfungen</h2>${single.slice(0, 30).map(listRow).join('')}</section>` : ''}
      ${backupCard(all.length + visits.length > 0)}
      `}
      ${!all.length && !visits.length ? `<p class="empty">Noch keine Termine. Im Büro einen Termin anlegen: Kunde, Objekt und die Tore eintragen. Vor Ort dann nur noch die Checkliste.<br><br>Alles wird nur auf diesem Handy gespeichert und funktioniert auch ohne Netz.</p>` : ''}
    </main>`;
}
// "17.11.2026" -> "2026-11-17" zum Sortieren
// Kurzeingabe im Datumsfeld: 140923 -> 14.09.2023, 14092023 -> 14.09.2023, 1409 -> 14.09.<dieses Jahr>.
// Auch 14.9.23, 14.9., 14/9 oder 14-9-2023. Was kein gültiges Datum ergibt, bleibt wie getippt.
function normDate(raw = '') {
  const s = String(raw).trim(); if (!s) return s;
  let d, m, y;
  if (/^\d+$/.test(s)) {
    if (s.length === 4) [d, m] = [s.slice(0, 2), s.slice(2)];
    else if (s.length === 6 || s.length === 8) [d, m, y] = [s.slice(0, 2), s.slice(2, 4), s.slice(4)];
    else return s;
  } else {
    const x = s.match(/^(\d{1,2})[.\/\-, ](\d{1,2})(?:[.\/\-, ]+(\d{2}|\d{4})?)?\.?$/); if (!x) return s;
    [, d, m, y] = x;
  }
  y = !y ? new Date().getFullYear() : y.length === 2 ? 2000 + +y : +y;
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== +d) return s;
  return `${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}.${y}`;
}
function dateKey(d = '') { const m = String(d).match(/(\d{1,2})\.(\d{1,2})\.(\d{2,4})/); return m ? `${m[3].padStart(4, '20')}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '0000'; }
function visitRow({ v, n, d: done, def: defects }) {
  const today = dateKey(v.datum) === dateKey(todayDE());
  return `<div class="row-wrap"><button class="list-row" data-act="openVisit" data-id="${v.id}">
    <span><strong>${esc(visitTitle(v))}</strong><br>
      <span class="muted small">${today ? '<b class="today">Heute</b> · ' : esc(v.datum || '') + ' · '}${esc(visitKunden(v))}</span><br>
      <span class="muted small">${n ? `${done} von ${n} erledigt` : 'noch keine Aufgaben'}${defects ? ` · ${defects} mit Mängeln` : ''}</span></span>
    <span class="chev">›</span></button><button class="more-btn" data-act="menu" data-for="visit" data-id="${v.id}" aria-label="Mehr">⋯</button></div>`;
}
// Ein Termin hat eine Liste von Paaren aus Kunde + Objekt. Jede Tür / jedes Tor gehört zu genau einem Paar.
// Alte Termine (ein Kunde, ein Objekt) werden beim Laden in ein Paar umgewandelt, ohne Daten zu verlieren.
const pairsOf = (v) => (Array.isArray(v?.pairs) && v.pairs.length) ? v.pairs : [{ kunde: v?.kunde || {}, objekt: v?.objekt || {} }];
const uniq = (a) => [...new Set(a.filter(Boolean))];
const short = (list) => list.length > 2 ? `${list.slice(0, 2).join(', ')} +${list.length - 2}` : list.join(', ');
const visitTitle = (v) => short(uniq(pairsOf(v).map(p => [p.objekt?.name, p.objekt?.strasse].filter(Boolean).join(', ')))) || short(uniq(pairsOf(v).map(p => p.kunde?.name))) || 'Neuer Termin';
const visitKunden = (v) => short(uniq(pairsOf(v).map(p => p.kunde?.name)));
function ensurePairs(v) {
  if (!v) return v;
  if (!Array.isArray(v.pairs) || !v.pairs.length) {
    v.pairs = [{ id: uid(), customerId: v.customerId || uid(), siteId: v.siteId || uid(), kunde: v.kunde || {}, objekt: v.objekt || {} }];
  }
  if (!v.pairs.some(p => p.id === v.editPair)) v.editPair = v.pairs[0].id;
  if (v.filter !== 'all' && !v.pairs.some(p => p.id === v.filter)) v.filter = v.pairs.length > 1 ? 'all' : v.pairs[0].id;
  return v;
}
const pairById = (v, id) => v.pairs.find(p => p.id === id);
const editPair = (v) => pairById(v, v.editPair) || v.pairs[0];
const pairOfItem = (v, i) => pairById(v, i.pairId) || v.pairs.find(p => p.siteId === i.siteId && p.customerId === i.customerId) || v.pairs[0];
const pairLabel = (p) => [p.kunde?.name, p.objekt?.name || p.objekt?.strasse].filter(Boolean).join(' · ') || 'Neues Paar';

function inspTitle(i) {
  const o = i.header?.objekt || {}, k = i.header?.kunde || {};
  return o.name || o.strasse || k.name || 'Neue Prüfung';
}
function inspSub(i) {
  const t = unitOf(i);
  return [t.noun, t.standort, t.typ, i.datum].filter(Boolean).join(' · ') || 'Noch keine Angaben';
}
function progressMini(i) {
  const t = TEMPLATES[i.templateId];
  const items = t.sections.filter(x => !secOff(x, i)).flatMap(s => s.items).filter(isCheck);
  const answered = items.filter(it => i.answers?.[it.id]?.s).length;
  const defects = items.filter(it => i.answers?.[it.id]?.s === 'b').length;
  return `<span class="mini-progress"><span style="width:${Math.round(answered / items.length * 100)}%"></span></span>
    <span class="muted small">${answered} von ${items.length} Punkten${defects ? ` · ${defects} Mängel` : ''}</span>`;
}
function listRow(i) {
  const defects = Object.values(i.answers || {}).filter(a => a.s === 'b').length;
  return `<div class="row-wrap"><button class="list-row" data-act="open" data-id="${i.id}">
    <span><strong>${esc(inspTitle(i))}</strong><br><span class="muted small">${esc(inspSub(i))}</span></span>
    ${protoPill(i)}
  </button><button class="more-btn" data-act="menu" data-for="item" data-id="${i.id}" aria-label="Mehr">⋯</button></div>`;
}
function gateListHTML(gates, q) {
  q = q.trim().toLowerCase();
  const hits = gates.filter(g => !q || JSON.stringify(g.search || '').toLowerCase().includes(q)).slice(0, 12);
  if (!hits.length) return '<p class="muted">Nichts gefunden.</p>';
  return hits.map(g => `<button class="list-row" data-act="fromGate" data-id="${g.id}">
    <span><strong>${esc(g.label)}</strong><br><span class="muted small">${esc(g.sub)}</span></span><span class="chev">›</span></button>`).join('');
}

// Auswahl Tor oder Tür beim Anlegen
function openKindPicker() {
  const sheet = document.getElementById('sheet');
  sheet.innerHTML = `<div class="sheet-inner">
    <div class="sheet-grab"></div>
    <h2 class="sheet-h">Was wird geprüft?</h2>
    <button class="big-btn primary" data-act="newKind" data-kind="tor">Tor<br><span class="small">Prüfprotokoll kraftbetätigte Tore (ASR A1.7, DIN 14677)</span></button>
    <button class="big-btn" disabled>Tür<br><span class="small">Formular folgt, sobald das Türformular vorliegt</span></button>
  </div>`;
  sheet.classList.add('show');
}

// Ein neues Protokoll beginnt beim ersten Abschnitt (die Stammdaten kommen von der Tür und sind über „Daten ›“ erreichbar)
async function newInspection(prefill = {}, { open = true, step: startStep = 1 } = {}) {
  const tplNew = TEMPLATES[prefill.templateId] || BY_KIND[prefill.kind] || TEMPLATE_TORE;
  // Antworten der letzten Prüfung dieses Tors als Vorschlag (nicht als Antwort) mitnehmen
  const prev = prefill.prev || null;
  const answers = {};
  if (prev) for (const [id, a] of Object.entries(prev)) if (a.x !== undefined && a.x !== '') answers[id] = { x: structuredClone(a.x) };
  const rec = {
    id: uid(), templateId: tplNew.id, templateVersion: tplNew.version, status: 'draft',
    header: { ...Object.fromEntries(tplNew.header.map(g => [g.id, {}])), ...structuredClone(prefill.header || {}) },
    customerId: prefill.customerId || null, siteId: prefill.siteId || null, gateId: prefill.gateId || null,
    prev, prevDatum: prefill.prevDatum || null, prevRemarks: prefill.prevRemarks || '', prevId: prefill.prevId || null,
    gateBase: prefill.gateBase || null,
    secOn: structuredClone(prefill.secOn || defaultSecOn(tplNew)),
    answers, remarks: '', angebot: false, ort: '', datum: prefill.datum ?? todayDE(),
    sig: { ag: { name: prefill.agName || '', img: null, absent: false }, an: { name: settings.get('techName', ''), img: null } },
    sigOn: settings.get('sigOn', false),
    lastStep: startStep, own: {}, ownInit: true,
  };
  await db.put('inspections', rec);
  if (open) { insp = rec; tpl = tplNew; await loadCtxNotes(); await loadPresets(); location.hash = `#/p/${rec.id}/${startStep}`; }
  return rec;
}

// ---------- Kopfzeile + Fortschritt für alle Schritte ----------
function stepTitle(i) {
  if (i === 0) return insp?.vorlage ? 'Vorlage' : 'Stammdaten';
  if (i === stepCount() - 1) return insp?.vorlage || !sigOn() ? 'Bemerkungen' : 'Bemerkungen & Unterschrift';
  return tpl.sections[i - 1].title;
}
// Großer Bildschirm: Abschnitte dauerhaft links (auf dem Handy per CSS ausgeblendet)
function sideSteps() {
  const labels = { done: '✓', defect: '✗', open: '', off: '–' };
  return `<aside class="side-steps">${Array.from({ length: stepCount() }, (_, i) => {
    const st = stepStatus(i);
    let count = '';
    if (i > 0 && i < stepCount() - 1) {
      const items = tpl.sections[i - 1].items.filter(isCheck);
      count = stepOff(i) ? 'aus' : items.length ? `${items.filter(it => insp.answers[it.id]?.s).length}/${items.length}` : '';
    }
    return `<button class="side-step ${i === step ? 'cur' : ''} ${st === 'off' ? 'off' : ''}" data-act="goto" data-step="${i}"><span class="dot st-${st}">${labels[st] ?? ''}</span><span class="side-t">${esc(stepTitle(i))}</span><span class="muted small">${count}</span></button>`;
  }).join('')}${standBox()}</aside>`;
}
// Abschnittsname groß direkt über den Prüfpunkten (nicht nur klein in der Kopfzeile)
function secTitle(i = step) {
  let count = '';
  if (i > 0 && i < stepCount() - 1) {
    const items = tpl.sections[i - 1].items.filter(isCheck);
    if (items.length) count = `${items.filter(it => insp.answers[it.id]?.s).length}/${items.length}`;
  }
  return `<h1 class="sec-title"><span class="sec-n">${i + 1} / ${stepCount()}</span> ${esc(stepTitle(i))}${count ? ` <span class="sec-c">${count}</span>` : ''}</h1>`;
}
function topBar() {
  const n = stepCount();
  const segs = Array.from({ length: n }, (_, i) => `<span class="seg st-${stepStatus(i)} ${i === step ? 'cur' : ''}"></span>`).join('');
  return `
    <header class="bar">
      <button class="icon-btn" data-act="home" aria-label="Zurück" title="Zurück">‹</button>
      <button class="bar-title as-btn" data-act="jump">
        <span class="small muted">${insp.vorlage ? esc(L(`Vorlage · ${kindNoun(insp.templateId)}`, `Preset · ${T(kindNoun(insp.templateId))}`)) : esc(inspTitle(insp))}</span>
        <span class="t"><span class="t-main">${insp.vorlage ? `<b class="${insp.name ? 'notr' : ''}">${esc(insp.name || 'Vorlage ohne Namen')}</b>` : unitHead(unitOf(insp))}</span> <span class="caret">▾</span></span>
      </button>
      <span id="saved" class="saved ok">✓ gespeichert</span>
      ${DESK && !insp.vorlage ? `${doorBtnTop('tb-btn', true)}<button class="icon-btn" data-act="print" aria-label="Protokoll ansehen / drucken / PDF" title="Protokoll ansehen / drucken / PDF">🖨</button>
      <button class="icon-btn danger" data-act="askDel" data-kind="inspection" data-id="${insp.id}" aria-label="Dieses Protokoll löschen" title="Dieses Protokoll löschen">🗑</button>` : ''}
      <button class="icon-btn" data-act="menu" data-for="${insp.vorlage ? 'vl' : 'insp'}" data-id="${insp.id}" aria-label="Mehr">⋯</button>
      ${xBtn()}
    </header>
    <div class="segs" data-act="jump">${segs}</div>${DESK ? '' : sideSteps()}`;
}
function bottomBar(nextLabel, nextClass = '') {
  return `<nav class="bottom">
    <button class="nav-btn" data-act="prev" ${step === 0 ? 'disabled' : ''}>‹ Zurück</button>
    <button class="nav-btn" data-act="next">${nextLabel}</button>
    <button class="nav-btn next ${nextClass}" data-act="checkNext">✓ Check und weiter</button>
  </nav>`;
}
function refreshChrome() {
  const segs = document.querySelector('.segs');
  if (segs) segs.outerHTML = `<div class="segs" data-act="jump">${Array.from({ length: stepCount() }, (_, i) => `<span class="seg st-${stepStatus(i)} ${i === step ? 'cur' : ''}"></span>`).join('')}</div>`;
  const side = document.querySelector('.side-steps');
  if (side) side.outerHTML = sideSteps();
  if (DESK) document.querySelectorAll('.dk-sec').forEach(el => { const t = el.querySelector('.sec-title'); if (t) t.outerHTML = secTitle(+el.dataset.step); });
  else { const st = document.querySelector('.sec-title'); if (st) st.outerHTML = secTitle(); }
  document.querySelectorAll('.sec-check').forEach(el => { el.outerHTML = checkBtn(+el.querySelector('[data-step]').dataset.step); });
  const tools = (i, root) => {
    const untouched = tpl.sections[i - 1].items.filter(isCheck).filter(it => !insp.answers[it.id]?.s);
    const clr = root.querySelector('[data-act="clearSec"]');
    if (clr) clr.disabled = !secHasData(i);
    const last = root.querySelector('[data-act="asLast"]');
    if (last) last.disabled = !untouched.some(it => insp.prev?.[it.id]?.s);
  };
  if (DESK) document.querySelectorAll('.dk-sec').forEach(el => { const i = +el.dataset.step; if (i > 0 && i < stepCount() - 1) tools(i, el); });
  else if (step > 0 && step < stepCount() - 1) tools(step, document);
}

// ---------- Ansicht: fertiges Protokoll nur lesen (dicht, ohne Knöpfe) ----------
let viewMode = false, viewBack = '';
const VSTATE = { ok: ['v-ok', '✓', 'o.B.'], b: ['v-b', '✗', 'B.'], nv: ['v-nv', '–', 'n.v.'] };
// Am PC: so nah wie möglich am Papierformular (dieselbe Seite wie beim Drucken, auf Fensterbreite gebracht)
async function renderViewPaper(u, edit) {
  const id = insp.id, pages = await paperHTML(insp);
  if (!viewMode || insp?.id !== id) return;
  $app.innerHTML = `
    ${regBar(viewBack, unitHead(u), `${esc(u.noun)} · ${esc(inspTitle(insp))}`, `${planBtnInsp()}${doorBtnTop('tb-btn', true)}<button class="tb-btn" data-act="menuGo" data-href="#/druck/${insp.id}">🖨 Drucken</button>${edit}<button class="tb-btn icon" data-act="menu" data-for="insp" data-id="${insp.id}" aria-label="Mehr">⋯</button>`)}
    <main class="dk-page vw-paper">
      ${insp.intNote ? `<section class="dk-panel inote-card vw-inote"><span class="lbl">📝 Interne Notiz <span class="muted small">nur für uns, nicht im Protokoll</span></span><p>${esc(insp.intNote)}</p></section>` : ''}
      ${takeDoorBox('dk-take')}
      <div class="print-stage"><div class="print-scale">${pages}</div></div>
    </main>`;
  fitPaper();
}
function fitPaper() {
  const sc = document.querySelector('.vw-paper .print-scale'); if (!sc) return;
  sc.style.transform = '';
  const pg = sc.querySelector('.ppage'); if (!pg) return;
  const pageW = pg.offsetWidth, avail = sc.parentElement.clientWidth;
  const k = Math.min(1.6, avail / pageW);
  sc.style.transform = `scale(${k})`; sc.style.width = pageW + 'px';
  sc.style.marginLeft = Math.max(0, (avail - pageW * k) / 2) + 'px';
  sc.parentElement.style.height = sc.offsetHeight * k + 20 + 'px';
}
function renderView() {
  const u = unitOf(insp), st = stats(), h = insp.header || {};
  const kv = (label, val) => val ? `<div class="vw-kv"><span>${esc(label)}</span><b>${esc(val)}</b></div>` : '';
  const groups = tpl.header.filter(g => !(grpSwitchable(tpl, g) && grpOff(g, insp.secOn))).map(g => {
    const vals = h[g.id] || {};
    const rows = g.fields.filter(f => !f.showIf || vals[f.showIf[0]] === f.showIf[1]).map(f => kv(f.label, fmtDoorVal(f.key, vals[f.key]))).join('');
    return rows ? `<div class="vw-grp"><h3>${esc(g.title)}</h3>${rows}</div>` : '';
  }).join('');
  const val = (it, a) => {
    if (a.x == null || a.x === '' || (Array.isArray(a.x) && !a.x.length)) return '';
    return `<span class="vw-x">${esc(Array.isArray(a.x) ? a.x.join(', ') : a.x)}</span>`;
  };
  const off = tpl.sections.filter(x => secOff(x));
  const secs = tpl.sections.filter(x => !secOff(x)).map(sec => {
    const rows = sec.items.map(it => {
      if (it.heading) return `<div class="vw-sub">${esc(it.heading)}</div>`;
      const a = insp.answers[it.id] || {};
      if (it.noStatus) return `<div class="vw-row info"><span class="vw-s"></span><span class="vw-l">${esc(it.label)}</span>${val(it, a) || '<span class="vw-x muted">–</span>'}</div>`;
      const [cls, ic, lb] = VSTATE[a.s] || ['v-0', '', 'leer'];
      return `<div class="vw-row ${a.s === 'b' ? 'bad' : ''}"><span class="vw-s ${cls}" title="${lb}">${ic || '·'}</span><span class="vw-l">${esc(it.label)}${val(it, a)}${a.note ? `<span class="vw-note">${esc(a.note)}</span>` : ''}</span>${a.photos?.length ? `<span class="vw-ph">${a.photos.map(pid => `<img alt="" data-pid="${pid}" data-vzoom src="${photoUrls.get(pid) || ''}">`).join('')}</span>` : ''}</div>`;
    }).join('');
    const nb = sec.items.filter(isCheck).filter(it => insp.answers[it.id]?.s === 'b').length;
    return `<section class="vw-sec"><h3>${esc(sec.title)}${nb ? ` <span class="pill red">${nb} B.</span>` : ''}</h3>${rows}</section>`;
  }).join('');
  const sig = (who, lbl) => { const s = insp.sig?.[who] || {}; return `<div class="vw-sig"><span class="muted small">${lbl}</span>${s.img ? `<img alt="" src="${s.img}">` : who === 'ag' && s.paper ? '<i class="muted">Unterschrift liegt auf Papier vor</i>' : who === 'ag' && s.absent ? '<i class="muted">niemand vor Ort</i>' : '<i class="muted">keine Unterschrift</i>'}${s.name ? `<b>${esc(s.name)}</b>` : ''}</div>`; };
  const edit = DESK ? `<button class="tb-btn primary" data-act="viewEdit">✎ Bearbeiten</button>` : '';
  const P = (h2, body, cls = '') => `<section class="${DESK ? 'dk-panel' : 'card'} vw-card ${cls}">${h2 ? `<h2>${h2}</h2>` : ''}${body}</section>`;
  if (DESK) return renderViewPaper(u, edit);
  $app.innerHTML = `
    ${regBar(viewBack, unitHead(u), `${esc(u.noun)} · ${esc(inspTitle(insp))}`, `${edit}<button class="${DESK ? 'tb-btn icon' : 'icon-btn'}" data-act="menu" data-for="insp" data-id="${insp.id}" aria-label="Mehr">⋯</button>`)}
    <main class="${DESK ? 'dk-page' : 'home'} vw-page">
      ${insp.intNote ? `<section class="${DESK ? 'dk-panel' : 'card'} inote-card vw-inote"><span class="lbl">📝 Interne Notiz</span><p>${esc(insp.intNote)}</p></section>` : ''}
      <section class="vw-head">
        <div class="vw-tiles">
          <span class="vw-t v-ok"><b>${st.ok}</b> o.B.</span><span class="vw-t v-b"><b>${st.b}</b> B.</span>
          ${tpl.states?.includes('nv') ? `<span class="vw-t v-nv"><b>${st.nv}</b> n.v.</span>` : ''}${st.open ? `<span class="vw-t"><b>${st.open}</b> leer</span>` : ''}
        </div>
        <div class="vw-meta">${protoPill(insp)} ${isSigned(insp) ? '<span class="pill green">unterschrieben</span>' : sigOn() ? '<span class="pill paper">nicht unterschrieben</span>' : ''}${insp.angebot ? ' <span class="pill red">Bitte um Angebot</span>' : ''}
          <span>${esc([insp.ort, insp.datum].filter(Boolean).join(', '))}</span>${planBtnInsp()}${insp.sig?.an?.name ? `<span class="muted">Prüfer: ${esc(insp.sig.an.name)}</span>` : ''}</div>
      </section>
      ${insp.remarks ? P('Bemerkungen / Festgestellte Mängel', `<p class="vw-rem">${esc(insp.remarks).replace(/\n/g, '<br>')}</p>`) : ''}
      ${insp.doorChanges?.length ? `<div class="chg-box"><b>ⓘ ${L(`${tpl.kind === 'tuer' ? 'An der Tür' : 'Am Tor'} geändert:`, `Changed on the ${tpl.kind === 'tuer' ? 'door' : 'gate'}:`)}</b> ${insp.doorChanges.map(c => `${esc(c.field)} <s>${esc(c.from)}</s> → <b>${esc(c.to)}</b>`).join(', ')}</div>` : ''}
      ${takeDoorBox()}
      ${P('Daten', `<div class="vw-grps">${groups || '<p class="muted">Keine Angaben</p>'}</div>`)}
      ${P('Prüfung', `<div class="vw-secs">${secs}</div>${off.length ? `<p class="muted small vw-off">${L('Nicht vorhanden', 'Not present')}: ${off.map(x => esc(T(x.title))).join(' · ')}</p>` : ''}`)}
      ${sigOn() ? P('Unterschriften', `<div class="vw-sigs">${sig('ag', 'Auftraggeber')}${sig('an', 'Auftragnehmer (Prüfer)')}</div>`) : ''}
    </main>
    ${DESK ? '' : '<nav class="bottom vw-bottom"><button class="nav-btn next ready" data-act="viewEdit">✎ Bearbeiten</button></nav>'}`;
  hydrateThumbs();
}
function renderStep() {
  if (DESK && !COLLECT) {
    if (deskShown === insp.id && document.querySelector('main.dk-all')) return scrollToSec(step);
    return renderAllDesk(step);
  }
  if (step === 0) return insp.vorlage ? renderPresetHead() : renderHeader();
  if (step === stepCount() - 1) return insp.vorlage ? renderPresetFinish() : renderFinish();
  return renderSection(tpl.sections[step - 1]);
}

// ---------- Schritt 0: Stammdaten ----------
const openGrps = new Set(); // aufgeklappte Türdaten-Gruppen (nur für diese Sitzung)
// Einklappbar, sobald die Gruppe irgendeinen Wert hat (von der Tür oder in diesem Protokoll)
const grpFoldable = (g) => g.scope === 'gate' && !!insp.gateId && !insp.freshGate
  && g.fields.some(f => !f.perInspection && (!blank(insp.header?.[g.id]?.[f.key]) || (insp.live !== false && !blank(insp.gateBase?.[g.id]?.[f.key]))));
// Weicht in dieser Gruppe etwas von der Tür ab? Dann „↺ Tordaten“ für die ganze Gruppe
const grpDiffers = (g) => g.scope === 'gate' && g.fields.some(f => !f.perInspection && doorDiffers(g.id, f.key));
const grpResetBtn = (g) => grpDiffers(g) ? `<button type="button" class="mini-link push-r" data-act="doorResetGrp" data-g="${g.id}" title="${L(`Alle Felder dieses Abschnitts auf die Daten ${tpl.kind === 'tuer' ? 'der Tür' : 'des Tors'} zurücksetzen (auch leere)`, `Reset all fields of this section to the ${tpl.kind === 'tuer' ? 'door' : 'gate'} data (empty ones too)`)}">↺ ${tpl.kind === 'tuer' ? 'Tür' : 'Tor'}daten</button>` : '';
function grpSummary(g, vals) {
  const items = g.fields.filter(f => !f.perInspection && !blank(vals[f.key])).map(f => {
    const note = openTodos(`h:${g.id}.${f.key}`).length, diff = doorDiffers(g.id, f.key) || oldDoorDiffs().some(c => c.gid === g.id && c.key === f.key);
    return `<span class="gs-i"><span class="muted">${esc(f.label)}</span> <b>${esc(fmtDoorVal(f.key, vals[f.key]))}${f.unit ? ` ${esc(f.unit)}` : ''}</b>${diff ? ' <span class="gs-diff" title="weicht von der Tür ab">●</span>' : ''}${note ? ' <span title="Notiz: zu prüfen">📌</span>' : ''}</span>`;
  });
  const empty = g.fields.filter(f => !f.perInspection && blank(vals[f.key])).length;
  return `<button type="button" class="grp-line" data-act="grpOpen" data-g="${g.id}"><span class="gs-items">${items.join('<span class="gs-sep"> · </span>')}${empty ? ` <span class="muted small">(${L(`${empty} leer`, `${empty} empty`)})</span>` : ''}</span> <span class="link-ish nw">ändern ›</span></button>`;
}
function renderHeader() {
  // Kunde und Objekt kommen von der Tür (gepflegt auf der Seite von Objekt und Kunde); nur ohne Objekt hier eintragen
  const fromDoor = !!insp.siteId;
  const groups = tpl.header.filter(g => !(fromDoor && (g.scope === 'customer' || g.scope === 'site'))).map(g => {
    const vals = insp.header[g.id] || {};
    const filled = g.fields.filter(f => vals[f.key]).length;
    // Türdaten schon vorhanden: eingeklappt als eine Zeile (wie Kunde und Objekt), „ändern ›“ klappt auf
    const sw = grpSwitchable(tpl, g), off = sw && grpOff(g, insp.secOn);
    if (off) return `<section class="card form-group grp-off"><h2>${esc(g.title)} ${grpSwitch(g, false, 'grpToggle')}</h2>${grpOffNote(unitOf(insp).noun)}</section>`;
    const canFold = grpFoldable(g), fold = canFold && !openGrps.has(`${insp.id}:${g.id}`);
    const shown = g.fields.filter(f => (!f.showIf || vals[f.showIf[0]] === f.showIf[1]) && (!fold || f.perInspection));
    return `<section class="card form-group ${fold ? 'grp-folded' : ''}">
      <h2>${esc(g.title)} <span class="muted small">${filled}/${g.fields.length}</span>${sw ? grpSwitch(g, true, 'grpToggle') : ''}${grpResetBtn(g)}${canFold && !fold ? `<button type="button" class="mini-link ${grpDiffers(g) ? '' : 'push-r'}" data-act="grpFold" data-g="${g.id}">▴ einklappen</button>` : ''}</h2>
      ${fold ? grpSummary(g, vals) : ''}
      <div class="grid">
      ${shown.map(f => f.type === 'etage' ? (insp.siteId ? `
        <label class="fld half">
          <span class="lbl">${esc(f.label)}${pinBtn(`h:${g.id}.${f.key}`, f.label)}${unlockBtn(g.id, f.key)}</span>
          <select class="field ${doorLocked(g.id, f.key) ? 'locked' : ''}" data-hsel="${g.id}.${f.key}" ${doorLocked(g.id, f.key) ? 'disabled' : ''}><option value="">– keine Etage –</option>${floorsOf(ctxSite).reverse().map(o => `<option value="${o.id}" ${o.id === vals[f.key] ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}${!blank(vals[f.key]) && !floorName(ctxSite, vals[f.key]) ? `<option value="${esc(vals[f.key])}" selected>(gelöschte Etage)</option>` : ''}<option value="__new">＋ Neue Etage …</option></select>
          ${planBtnInsp()}
          ${chgNote(g.id, f.key)}
        </label>` : '') : f.type === 'choice' ? `
        <div class="fld">
          <span class="lbl">${esc(f.label)}${pinBtn(`h:${g.id}.${f.key}`, f.label)}${unlockBtn(g.id, f.key)}</span>
          <span class="chips opt ${doorLocked(g.id, f.key) ? 'locked' : ''}">${f.options.map(o => `<button type="button" class="chip ${vals[f.key] === o ? 'on' : ''}" data-act="hchoice" data-h="${g.id}.${f.key}" data-v="${esc(o)}" ${doorLocked(g.id, f.key) ? 'disabled' : ''}>${esc(o)}</button>`).join('')}</span>
          ${g.scope === 'gate' && !f.perInspection ? chgNote(g.id, f.key) : ''}
        </div>` : `
        <label class="fld ${f.half ? 'half' : ''}">
          <span class="lbl">${esc(f.label)}${f.required ? ' <i class="req">*</i>' : ''}${pinBtn(`h:${g.id}.${f.key}`, f.label)}${unlockBtn(g.id, f.key)}</span>
          <span class="inwrap">
            <input class="field ${doorLocked(g.id, f.key) ? 'locked' : ''}" data-h="${g.id}.${f.key}" value="${esc(vals[f.key])}" ${doorLocked(g.id, f.key) ? 'readonly tabindex="-1"' : ''}
              ${f.inputmode ? `inputmode="${f.inputmode}"` : ''} enterkeyhint="next" autocomplete="off"
              ${f.hint ? `placeholder="${esc(f.hint)}"` : ''} ${learnable(g, f, tpl) ? `data-learn="${g.id}.${f.key}"` : ''}>
            ${f.unit ? `<span class="unit">${esc(f.unit)}</span>` : ''}
          </span>
          ${g.scope === 'gate' && !f.perInspection ? chgNote(g.id, f.key) : ''}
          ${f.suggest && !DESK && !doorLocked(g.id, f.key) ? `<span class="chips">${f.suggest.map(s => `<button type="button" class="chip" data-act="fill" data-h="${g.id}.${f.key}" data-v="${esc(s)}">${esc(s)}</button>`).join('')}</span>` : ''}
        </label>`).join('')}
      </div>
    </section>`;
  }).join('');

  if (paint(`${topBar()}
    <main class="step">
      ${secTitle()}
      ${noteSection('inspections', insp.id, insp.intNote)}
      ${insp.prev ? `<section class="card copy-last">
          <p><b>Nichts geändert seit ${esc(insp.prevDatum || 'letztem Mal')}?</b><br>Alle Häkchen, Angaben und Mängelbeschreibungen übernehmen und direkt ans Ende.</p>
          <button class="big-btn primary" data-act="copyAll">↺ Alles wie letztes Mal</button>
        </section>
        <p class="hint">Oder Daten unten prüfen und dann Abschnitt für Abschnitt bestätigen.</p>` : ''}
      ${todoListCard()}
      ${takeDoorBox()}
      <div id="dupWarn" class="dup-warn"></div>
      ${fromDoor ? `<button class="hint pair-line" data-act="${insp.gateId ? 'openDoor' : 'openSite'}" data-id="${insp.gateId || insp.siteId}"><span>${L(`Kunde und Objekt kommen ${unitOf(insp).noun === 'Tor' ? 'vom Tor' : 'von der ' + esc(unitOf(insp).noun)}:`, `Customer and site come from the ${esc(lc(unitOf(insp).noun))}:`)}</span> <b>${esc(pairLabel({ objekt: insp.header.objekt, kunde: insp.header.kunde }))}</b> <span class="link-ish">ändern ›</span></button>` : ''}
      ${groups}
      ${checkBtn()}
      ${presetBar()}
    </main>
    ${bottomBar('Weiter ›')}`)) return;
  checkDupes();
}
// Gibt es diese Nummer schon? Im selben Termin = doppelt; an diesem Objekt bekannt = verknüpfen anbieten
const gateNr = (g) => { const u = TEMPLATES[g.templateId]?.unit; return u ? g.data?.[u.group]?.[u.nr] : ''; };
async function findKnownGate(i, inspections) {
  const n = normNr(unitOf(i).nr);
  if (!n || !i.siteId) return null;
  const g = (await db.all('gates')).find(g => g.id !== i.gateId && g.siteId === i.siteId && TEMPLATES[g.templateId]?.kind === kindOf(i) && normNr(gateNr(g)) === n);
  if (!g) return null;
  // schon als eigene Zeile im Termin, aus dem das Protokoll geöffnet wurde? Dann ist es der Fall „doppelt im Termin“
  const vid = ctxVid(i);
  return vid && (await todosOf(vid)).some(t => t.gateId === g.id) ? null : g;
}
// Andere Tür im selben Termin mit derselben Nummer (gleiches Objekt, gleiche Art)
async function twinInVisit(i, n) {
  const vid = ctxVid(i); if (!vid || !n) return null;
  const ids = new Set((await todosOf(vid)).map(t => t.gateId).filter(Boolean)); ids.delete(i.gateId);
  return (await db.all('gates')).find(g => ids.has(g.id) && g.siteId === i.siteId && gateKind(g) === kindOf(i) && normNr(gateNr(g)) === n) || null;
}
let dupTimer = null;
// Hinweis auch direkt am Nummernfeld (der Kasten oben ist beim Tippen evtl. nicht im Blick)
function markNrField(kind) {
  const inp = document.querySelector(`input[data-h="${tpl.unit.group}.${tpl.unit.nr}"]`);
  if (!inp) return;
  inp.classList.toggle('dup', kind === 'twin');
  let tip = inp.parentElement.querySelector('.dup-inline');
  if (!kind) { tip?.remove(); return; }
  if (!tip) { tip = document.createElement('button'); tip.type = 'button'; tip.className = 'dup-inline'; inp.after(tip); }
  tip.dataset.act = 'toDupWarn';
  tip.textContent = kind === 'twin' ? '⚠ Diese Nummer gibt es in diesem Termin schon ›' : 'ⓘ An diesem Objekt schon bekannt ›';
}
async function checkDupes() {
  const box = document.getElementById('dupWarn');
  if (!box || !insp) return;
  const u = unitOf(insp), n = normNr(u.nr);
  if (!n) { box.innerHTML = ''; markNrField(null); return; }
  const inspections = await db.all('inspections');
  const twin = await twinInVisit(insp, n);
  if (twin) {
    const tu = gateUnit(twin);
    box.innerHTML = `<div class="dup-box"><p><b>⚠ ${L(`${esc(u.nrLabel)} ${esc(u.nr)} gibt es in diesem Termin schon`, `${esc(T(u.nrLabel))} ${esc(u.nr)} already exists in this appointment`)}</b> (${esc(tu.standort || L(`${tu.noun} ohne Standort`, `${T(tu.noun)} without location`))}). ${L(`Jede ${esc(u.noun)} sollte nur einmal im Termin stehen.`, `Each ${esc(lc(u.noun))} should be in the appointment only once.`)}</p>
      <div class="dup-acts"><a class="dup-b lk" href="#/d/${twin.id}" data-act="openDoor" data-id="${twin.id}">${L(`Zur vorhandenen ${esc(u.noun)}`, `To the existing ${esc(lc(u.noun))}`)} ›</a><button class="dup-b danger" data-act="askDel" data-kind="inspection" data-id="${insp.id}">Diese hier löschen</button></div></div>`;
    markNrField('twin');
    return;
  }
  // Ältere Protokolle tragen die Nummer von damals; dort nicht anbieten, sie an eine andere Tür zu hängen
  const g = insp.live === false ? null : await findKnownGate(insp, inspections);
  box.innerHTML = g ? `<div class="dup-box info"><p><b>${L(`${esc(u.nrLabel)} ${esc(u.nr)} ist an diesem Objekt schon bekannt`, `${esc(T(u.nrLabel))} ${esc(u.nr)} is already known at this site`)}</b> (${esc(g.standort || '')}${g.lastInspected ? L(`, zuletzt geprüft ${esc(g.lastInspected)}`, `, last inspected ${esc(g.lastInspected)}`) : ''}). ${L(`Übernehmen, damit es keine doppelte ${esc(u.noun)} gibt. Die letzte Prüfung steht dann zum Vergleich bereit.`, `Take it over so there is no duplicate ${esc(lc(u.noun))}. The last inspection is then available for comparison.`)}</p>
    <div class="dup-acts"><button class="dup-b primary" data-act="linkGate" data-id="${g.id}">${L(`Als diese ${esc(u.noun)} übernehmen`, `Use as this ${esc(lc(u.noun))}`)}</button></div></div>` : '';
  markNrField(g ? 'known' : null);
}
async function linkGate(gid) {
  const pre = await prefillFromGate(gid, { datum: insp.datum });
  // die eben erst mit diesem Protokoll angelegte Tür ist dann überflüssig
  const old = insp.gateId && insp.gateId !== gid ? await db.get('gates', insp.gateId) : null;
  const allI = await db.all('inspections');
  if (old?.createdFrom === insp.id && !allI.some(x => x.id !== insp.id && x.gateId === old.id)) {
    await db.del('gates', old.id);
  }
  if (old) await repointTodos(old.id, gid);
  insp.gateId = gid; insp.freshGate = false; insp.gateBase = pre.gateBase;
  await loadTodos();
  for (const [k, val] of Object.entries(pre.header)) {
    if (k === 'kunde' || k === 'objekt') continue;
    const mine = Object.fromEntries(Object.entries(insp.header[k] || {}).filter(([, x]) => x !== '' && x != null));
    insp.header[k] = { ...val, ...mine };
  }
  await refreshPrev(insp);
  buzz(); await saveNow(); renderStepKeepScroll();
  snack(L(`Übernommen${pre.prevDatum ? `: letzte Prüfung vom ${pre.prevDatum} zum Vergleich` : ''}.`, `Taken over${pre.prevDatum ? `: last inspection of ${pre.prevDatum} for comparison` : ''}.`));
}

// ---------- Prüfabschnitt ----------
const photoUrls = new Map(); // photoId -> objectURL
function thumbsHTML(ids = [], itemId = null, removable = false) {
  if (!ids.length) return '';
  return `<div class="thumbs">${ids.map(pid => `<span class="thumb" data-photo="${pid}">
      <img alt="" data-pid="${pid}" src="${photoUrls.get(pid) || ''}">
      ${removable ? `<button class="thumb-x" data-act="delPhoto" data-id="${itemId}" data-pid="${pid}" aria-label="Foto löschen">×</button>` : ''}
    </span>`).join('')}</div>`;
}
async function hydrateThumbs(root = document) {
  for (const img of root.querySelectorAll('img[data-pid]')) {
    const pid = img.dataset.pid;
    if (!photoUrls.has(pid)) {
      const rec = await db.get('photos', pid);
      if (!rec) continue;
      photoUrls.set(pid, URL.createObjectURL(rec.blob));
    }
    img.src = photoUrls.get(pid);
  }
}

function rowHTML(it) {
  if (DESK && !it.heading) return rowDesk(it);
  if (it.heading) return `<h3 class="row-head">${esc(it.heading)}</h3>`;
  const a = insp.answers[it.id] || {};
  // Nur Angabe, ohne o.B./B. (z. B. Typ, Anzahl bei der Feststellanlage)
  if (it.noStatus) {
    const input = it.choice
      ? `<div class="chips opt">${it.choice.map(o => `<button class="chip ${a.x === o ? 'on' : ''}" data-act="xchoice" data-id="${it.id}" data-v="${esc(o)}">${esc(o)}</button>`).join('')}</div>`
      : `<input class="field sm" data-x="${it.id}" value="${esc(a.x)}" ${it.inputmode ? `inputmode="${it.inputmode}"` : ''} enterkeyhint="next" autocomplete="off">`;
    return `<div class="row info" id="r-${it.id}"><label class="row-lbl">${esc(it.label)}${pinBtn('i:' + it.id, it.label)}</label>${input}</div>`;
  }
  const s = a.s;
  const p = insp.prev?.[it.id] || {};
  const ex = it.extra;
  let extra = '';
  if (ex?.type === 'single' || ex?.type === 'multi') {
    const sel = ex.type === 'multi' ? (a.x || []) : [a.x];
    extra = `<div class="chips opt">${ex.options.map(o => `<button class="chip ${sel.includes(o) ? 'on' : ''}" data-act="extra" data-id="${it.id}" data-v="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
  } else if (ex?.type === 'text') {
    extra = `<input class="field sm" data-x="${it.id}" value="${esc(a.x)}" placeholder="${esc(ex.placeholder || '')}" enterkeyhint="done" autocomplete="off">`;
  }
  // Mangel vom letzten Mal sichtbar machen, damit man prüft, ob er behoben ist
  const takeNote = p.note && !a.note ? `<button class="chip note-prev" data-act="notePrev" data-id="${it.id}" title="Notiz vom letzten Mal übernehmen">↺ übernehmen</button>` : '';
  const prevDefect = p.s === 'b' ? `<div class="prev-defect"><b>Letztes Mal B.${insp.prevDatum ? ` (${esc(insp.prevDatum)})` : ''}${p.note ? ':' : ''}</b> ${esc(p.note || '')} ${takeNote}
      ${thumbsHTML(p.photos)}</div>` : '';
  const dOpen = s === 'b' && openDefects.has(it.id);
  const note = dOpen ? `
    <div class="defect">
      <button class="note-btn dclose" data-act="defectClose" data-id="${it.id}">▴ zuklappen</button>
      <div class="chips">${tpl.defectChips.map(c => `<button class="chip" data-act="chipNote" data-id="${it.id}" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</div>
      <textarea class="field" rows="2" data-note="${it.id}" placeholder="Mangel beschreiben, steht auf dem Ausdruck neben der Zeile">${esc(a.note)}</textarea>
      ${thumbsHTML(a.photos, it.id, true)}
      <label class="photo-btn">📷 Foto aufnehmen<input type="file" accept="image/*" capture="environment" data-photo-for="${it.id}" hidden></label>
    </div>` : '';
  // Kurze Notiz neben jeder Zeile (kommt auf dem Ausdruck in den freien Platz neben das Kästchen)
  const dBtn = s === 'b' && !dOpen ? `<button class="note-btn" data-act="defectOpen" data-id="${it.id}">📷 Foto / Vorschläge${a.photos?.length ? ` (${a.photos.length})` : ''}</button>` : '';
  const shortNote = dOpen ? '' : (s === 'b' && !a.note && !openNotes.has(it.id) ? '<div class="note-line">' : '') + ((a.note || openNotes.has(it.id))
    ? `<div class="row-note"><input class="field sm" data-note="${it.id}" value="${esc(a.note)}" placeholder="${p.note ? 'letztes Mal: ' + esc(p.note) : 'Notiz zu dieser Zeile'}" enterkeyhint="done" autocomplete="off"></div>`
    : `<button class="note-btn" data-act="noteOpen" data-id="${it.id}">✎ Notiz${p.note ? ` <span class="muted">(letztes Mal: ${esc(p.note)})</span>` : ''}</button>${p.s !== 'b' ? takeNote : ''}`) + (s === 'b' ? dBtn + (!a.note && !openNotes.has(it.id) ? '</div>' : '') : '');
  const ghost = (v) => !s && p.s === v ? 'ghost' : '';
  return `<div class="row ${s || ''} ${!s && p.s ? 'has-prev' : ''} ${p.s === 'b' ? 'was-b' : ''}" id="r-${it.id}">
    <div class="row-lbl">${esc(it.label)}${guideLink(it)}${pinBtn('i:' + it.id, it.label)}</div>
    ${prevDefect}
    ${extra}
    <div class="seg2 n${(tpl.states || ['ok', 'b']).length}" role="group">
      ${(tpl.states || ['ok', 'b']).map(v => { const [cls, icon, txt] = STATE_BTN[v];
        return `<button class="${cls} ${s === v ? 'on' : ''} ${ghost(v)}" data-act="set" data-id="${it.id}" data-v="${v}"><b>${icon}</b> ${txt}${ghost(v) ? '<i>letztes Mal</i>' : ''}</button>`; }).join('')}
    </div>
    ${shortNote}
    ${note}
  </div>`;
}
const openNotes = new Set();
const openDefects = new Set(); // B.-Zeilen, deren Mangel-Feld (Vorschläge, Foto) aufgeklappt ist
// Kleiner Buch-Link neben der Zeile: springt zum passenden Abschnitt im Feldhandbuch
function guideLink(it) {
  const sec = tpl.sections.find(s => s.items.includes(it));
  if (!sec) return '';
  const before = sec.items.slice(0, sec.items.indexOf(it)).reverse().find(x => x.heading);
  const href = guideHref(tpl.kind, sec.title, (before ? before.heading + ' ' : '') + it.label);
  return href ? ` <button type="button" class="guide-link" data-act="guidePop" data-href="${href}" aria-label="Im Handbuch nachlesen" title="Im Handbuch nachlesen">📖</button>` : '';
}
// Handbuch-Abschnitt als Fenster über der Seite: Bild und Erklärung, Schließen führt genau hierher zurück
function openGuidePop(href) {
  const html = guidePopHTML(href);
  if (!html) return (location.hash = href);
  const sheet = document.getElementById('sheet');
  sheet.innerHTML = `<div class="sheet-inner gpop-sheet">${html}</div>`;
  sheet.classList.add('show');
}

// Ein/Aus-Schalter für Abschnitte, die nicht jede Tür hat
function secSwitch(i) {
  const sec = tpl.sections[i - 1];
  if (!sec) return '';
  const on = !secOff(sec);
  return `<button class="sec-sw ${on ? 'on' : ''}" role="switch" aria-checked="${on}" data-act="secToggle" data-step="${i}"><span class="sw"><i></i></span>${on ? 'Abschnitt an' : 'Abschnitt aus'}</button>`;
}
async function secToggle(i) {
  const sec = tpl.sections[i - 1]; if (!sec) return;
  const turnOff = !secOff(sec);
  const before = Object.fromEntries(sec.items.map(it => [it.id, insp.answers[it.id]]).filter(([, a]) => a)), wasMarked = insp.checked?.[secKey(i)];
  insp.secOn = { ...(insp.secOn || Object.fromEntries(tpl.sections.map(x => [x.id, true]))), [sec.id]: !turnOff };
  if (turnOff) { for (const it of sec.items) delete insp.answers[it.id]; setMarked(i, null); }
  buzz(15); await saveNow(); syncSecOn(); renderStepKeepScroll();
  if (turnOff && Object.keys(before).length) undoInline('Abschnitt ausgeschaltet, Einträge entfernt', () => {
    insp.secOn = { ...insp.secOn, [sec.id]: true };
    for (const [id, a] of Object.entries(before)) if (!insp.answers[id]) insp.answers[id] = a;
    if (wasMarked !== undefined) setMarked(i, wasMarked);
    saveNow(); syncSecOn(); renderStepKeepScroll();
  });
}
// Schalter gehören zur Tür: dort speichern, damit die nächste Prüfung gleich so startet
async function syncSecOn() {
  if (!insp?.gateId) return;
  const g = await db.get('gates', insp.gateId); if (!g) return;
  g.secOn = { ...(insp.secOn || {}) }; await saveGate(g);
}
function renderSection(sec) {
  if (secOff(sec)) {
    if (paint(`${topBar()}
      <main class="step">
        <div class="sec-line">${secTitle()}${secSwitch(step)}</div>
        <p class="muted off-note">${L(`Ausgeschaltet: diesen Abschnitt hat ${unitOf(insp).noun === 'Tor' ? 'dieses Tor' : 'diese ' + esc(unitOf(insp).noun)} nicht. Beim nächsten Mal ist er auch aus. Mit dem Schalter wieder einschalten.`, `Switched off: this ${esc(lc(unitOf(insp).noun))} doesn't have this section. It will be off next time too. Switch it back on with the toggle.`)}</p>
      </main>
      ${bottomBar('Weiter ›')}`)) return;
    return;
  }
  const untouched = sec.items.filter(isCheck).filter(it => !insp.answers[it.id]?.s);
  const prevAvail = untouched.some(it => insp.prev?.[it.id]?.s);
  const t = unitOf(insp);
  const first = step === 1;
  const nothingYet = !Object.values(insp.answers).some(a => a.s);
  const summary = first && !DESK && !insp.vorlage ? `
    <button class="gate-sum" data-act="goto" data-step="0">
      <span><b>${esc(t.standort || `${t.noun} ohne Standort`)}</b><br><span class="muted small">${esc(t.noun)}${unitSub(t) ? ' · ' + esc(unitSub(t)) : ' · Daten eintragen'}</span></span>
      <span class="small link-ish">Daten ›</span>
    </button>
    ${insp.prev && nothingYet ? `<section class="card copy-last">
      <p><b>Nichts geändert seit ${esc(insp.prevDatum || 'letztem Mal')}?</b></p>
      <button class="big-btn primary" data-act="copyAll">↺ Alles wie letztes Mal</button></section>` : ''}
    ` : '';
  if (paint(`${topBar()}
    <main class="step">
      ${summary}
      ${first && !DESK ? todoListCard() : ''}
      <div class="sec-line">
      ${secTitle()}
      ${secSwitch(step)}
      <div class="sec-tools">
        ${insp.prev ? `<button class="tool prev" data-act="asLast" data-step="${step}" ${prevAvail ? '' : 'disabled'}>↺ Wie letztes Mal</button>` : ''}
        <button class="tool clr" data-act="clearSec" data-step="${step}" ${secHasData(step) ? '' : 'disabled'} title="Alle Häkchen, Notizen und Fotos dieses Abschnitts entfernen">⌫ Leeren</button>
      </div>
      </div>
      ${colHead(sec)}
      ${sec.items.map(rowHTML).join('')}
      ${checkBtn()}
    </main>
    ${bottomBar('Weiter ›')}`)) return;
  hydrateThumbs();
}

// Knöpfe über den Spalten: ganzen Abschnitt auf o.B. / B. / n.v. setzen, nochmal = alle wieder leer
function colHead(sec) {
  const items = sec.items.filter(isCheck);
  if (items.length < 2) return '';
  const i = tpl.sections.indexOf(sec) + 1, states = tpl.states || ['ok', 'b'];
  // Bewusst kein Kästchen wie bei den Prüfpunkten: nur ein kleiner Pfeil über der Spalte
  const btns = states.map(v => { const [cls, , txt] = STATE_BTN[v];
    const on = items.every(it => insp.answers[it.id]?.s === v);
    return `<button class="ch-btn ${cls} ${on ? 'on' : ''}" data-act="colSet" data-step="${i}" data-v="${v}" aria-pressed="${on}" aria-label="${on ? L(`Alle ${txt} wieder leeren`, `Clear all ${T(txt)}`) : L(`Ganze Spalte ${txt}`, `Whole column ${T(txt)}`)}" title="${on ? L(`Alle ${txt} wieder leeren`, `Clear all ${T(txt)}`) : L(`Alle Punkte dieses Abschnitts auf ${txt}`, `Set all items of this section to ${T(txt)}`)}">${on ? '<b>↺</b> leeren' : '<b>↓</b> alle'}</button>`; }).join('');
  return `<div class="col-head" id="ch-${sec.id}"><span></span><div class="ch-st n${states.length}" role="group">${btns}</div><span></span></div>`;
}
function refreshColHead(id) {
  const sec = tpl.sections.find(x => x.items.some(it => it.id === id));
  const el = sec && document.getElementById('ch-' + sec.id);
  if (el) el.outerHTML = colHead(sec);
}
function colSet(i, v) {
  const sec = tpl.sections[i - 1]; if (!sec) return;
  const items = sec.items.filter(isCheck);
  const before = Object.fromEntries(items.map(it => [it.id, structuredClone(insp.answers[it.id])]));
  const clear = items.every(it => insp.answers[it.id]?.s === v);
  for (const it of items) {
    const a = insp.answers[it.id] || (insp.answers[it.id] = {});
    if (clear) a.s = undefined;
    else {
      a.s = v;
      if (v === 'b' && !a.note && insp.prev?.[it.id]?.s === 'b') a.note = insp.prev[it.id].note || '';
    }
    if (!a.s && !a.note && !a.x && !a.photos?.length) delete insp.answers[it.id];
  }
  buzz(20); saveNow(); renderStepKeepScroll();
  const txt = STATE_BTN[v][2];
  // Nur Punkte zurücknehmen, die seitdem nicht von Hand geändert wurden
  const now = Object.fromEntries(items.map(it => [it.id, insp.answers[it.id]?.s]));
  undoInline(clear ? L(`${items.length} ${txt} entfernt`, `${items.length} ${T(txt)} removed`) : L(`${items.length} auf ${txt} gesetzt`, `${items.length} set to ${T(txt)}`), () => {
    for (const it of items) {
      if (insp.answers[it.id]?.s !== now[it.id]) continue;
      if (before[it.id]) insp.answers[it.id] = before[it.id]; else delete insp.answers[it.id];
    }
    saveNow(); renderStepKeepScroll();
  });
}

function rerenderRow(id) {
  const it = allItems().find(x => x.id === id);
  const el = document.getElementById('r-' + id);
  if (el) { el.outerHTML = rowHTML(it); hydrateThumbs(document.getElementById('r-' + id)); }
}

function setAnswer(id, v) {
  const a = insp.answers[id] || (insp.answers[id] = {});
  a.s = a.s === v ? undefined : v; // nochmal tippen = zurücknehmen
  // Mangel vom letzten Mal bestätigt: alte Beschreibung als Startpunkt übernehmen
  if (a.s === 'b' && !a.note && insp.prev?.[id]?.s === 'b') a.note = insp.prev[id].note || '';
  if (!a.s && !a.note && !a.x && !a.photos?.length) delete insp.answers[id];
  buzz(v === 'b' ? [10, 40, 10] : 12);
  rerenderRow(id); refreshColHead(id);
  saveNow(); refreshChrome();
}

function bulk(sec, mode) {
  const before = structuredClone(insp.answers);
  let n = 0;
  for (const it of sec.items.filter(isCheck)) {
    const a = insp.answers[it.id];
    if (a?.s) continue;
    const p = insp.prev?.[it.id];
    if (mode === 'last') {
      if (!p?.s) continue;
      insp.answers[it.id] = { ...(a || {}), s: p.s, ...(p.note && !a?.note ? { note: p.note } : {}) };
    } else insp.answers[it.id] = { ...(a || {}), s: 'ok' };
    n++;
  }
  buzz(20);
  saveNow(); renderStepKeepScroll();
  // Nur die Punkte zurücknehmen, die der Sammel-Knopf gesetzt hat und die seitdem nicht geändert wurden
  const filled = sec.items.filter(isCheck).filter(it => !before[it.id]?.s && insp.answers[it.id]?.s).map(it => [it.id, insp.answers[it.id].s]);
  undoInline(mode === 'last' ? L(`${n} wie letztes Mal bestätigt`, `${n} confirmed as last time`) : L(`${n} auf o.B. gesetzt`, `${n} set to OK`), () => {
    for (const [id, v] of filled) {
      if (insp.answers[id]?.s !== v) continue;
      if (before[id]) insp.answers[id] = before[id]; else delete insp.answers[id];
    }
    saveNow(); renderStepKeepScroll();
  });
}

// Foto verkleinern (spart Speicher auf dem Handy) und ablegen
async function addPhoto(itemId, file) {
  const bmp = await createImageBitmap(file).catch(() => null);
  let blob = file;
  if (bmp) {
    const max = 1600, k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.8)) || file;
  }
  const pid = uid();
  await db.put('photos', { id: pid, inspectionId: insp.id, itemId, blob });
  const a = insp.answers[itemId] ||= {};
  (a.photos ||= []).push(pid);
  await saveNow();
  rerenderRow(itemId);
  buzz();
}

// ---------- Abschluss ----------
function renderFinish() {
  if (DESK && !COLLECT) return renderStepKeepScroll();
  const st = stats();
  const defects = allItems().filter(it => insp.answers[it.id]?.s === 'b');
  if (!insp.ort) insp.ort = (insp.header.objekt?.plzOrt || '').replace(/^\s*\d{5}\s*/, '');
  const openSecs = tpl.sections.filter(x => !secOff(x)).map((s, i) => ({ s, i, n: s.items.filter(it => !insp.answers[it.id]?.s).length })).filter(x => x.n);
  const savedSig = settings.get('techSig', null);

  if (paint(`${topBar()}
    <main class="step">
      ${secTitle()}
      <section class="card summary">
        <div class="tiles ${tpl.states?.includes('nv') ? 'four' : ''}">
          <div class="tile green"><b>${st.ok}</b><span>o.B.</span></div>
          <div class="tile red"><b>${st.b}</b><span>B.</span></div>
          ${tpl.states?.includes('nv') ? `<div class="tile gray"><b>${st.nv}</b><span>n.v.</span></div>
          <div class="tile gray"><b>${st.open}</b><span>leer</span></div>` : `<div class="tile gray"><b>${st.open}</b><span>trifft nicht zu</span></div>`}
        </div>
        ${insp.prev ? `<p class="muted small center">${L(`Seit ${esc(insp.prevDatum || 'letztem Mal')}: ${st.same} unverändert bestätigt, <b>${st.changed} geändert</b>`, `Since ${esc(insp.prevDatum || 'last time')}: ${st.same} confirmed unchanged, <b>${st.changed} changed</b>`)}</p>` : ''}
        ${insp.doorChanges?.length ? `<div class="chg-box"><b>ⓘ ${L(`${tpl.kind === 'tuer' ? 'An der Tür' : 'Am Tor'} gespeichert:`, `Saved on the ${tpl.kind === 'tuer' ? 'door' : 'gate'}:`)}</b> ${insp.doorChanges.map(c => `${esc(c.field)} <s>${esc(c.from)}</s> → <b>${esc(c.to)}</b>`).join(', ')}${insp.gateId ? ` <a class="link-ish" href="#/d/${insp.gateId}">${esc(zuDer(unitOf(insp).noun))} ›</a>` : ''}</div>` : ''}

      </section>

      ${(() => {
        const d = doorFields(tpl).filter(([gid, f]) => doorDiffers(gid, f.key));
        return d.length ? `<section class="card chg-box"><b>ⓘ ${L(`Weicht ${anDer(tpl.kind).replace(/^an der/, 'von der').replace(/^am/, 'vom')} ab:`, `Differs from the ${tpl.kind === 'tuer' ? 'door' : 'gate'}:`)}</b> ${d.map(([gid, f]) => `${esc(f.label)} <s>${esc(insp.gateBase?.[gid]?.[f.key] || L('(leer)', '(empty)'))}</s> → <b>${esc(insp.header[gid]?.[f.key] || L('(leer)', '(empty)'))}</b>`).join(', ')}
          <button class="tb-btn sm primary" data-act="doorPushAll">${L(`→ Alle an ${tpl.kind === 'tuer' ? 'Tür' : 'Tor'} übernehmen`, `→ Apply all to the ${tpl.kind === 'tuer' ? 'door' : 'gate'}`)}</button></section>` : '';
      })()}
      <section class="card">
        <h2>Bemerkungen / Festgestellte Mängel</h2>
        <textarea class="field" rows="3" data-f="remarks" placeholder="${defects.length ? 'Bemerkungen für das Protokoll' : 'z. B. Ohne Mängel'}">${esc(insp.remarks)}</textarea>
        ${!defects.length && !insp.remarks ? '<div class="chips"><button class="chip" data-act="remark" data-v="Ohne Mängel">Ohne Mängel</button></div>' : ''}
        ${defects.length ? `<p class="muted small sugg-h">Punkte mit B. (die Notiz steht schon neben dem Kästchen). Bei Bedarf in die Bemerkungen übernehmen:</p>
        <ol class="defects sugg">${defects.map(it => {
          const a = insp.answers[it.id];
          const sIdx = tpl.sections.findIndex(s => s.items.includes(it)) + 1;
          const txt = a.note ? `${it.label}: ${a.note}` : it.label;
          const added = (insp.remarks || '').includes(txt);
          return `<li><button class="link" data-act="goto" data-step="${sIdx}"><b>${esc(it.label)}</b>${a.note ? `: ${esc(a.note)}` : ''}${a.photos?.length ? ` <span class="pill">📷 ${a.photos.length}</span>` : ''}</button>
            <button class="chip sugg-add ${added ? 'on' : ''}" data-act="addRemark" data-v="${esc(txt)}" ${added ? 'disabled' : ''}>${added ? '✓ übernommen' : '＋ übernehmen'}</button></li>`;
        }).join('')}</ol>` : ''}
        ${prevTakeHTML()}
        <label class="toggle"><input type="checkbox" data-f="angebot" ${insp.angebot ? 'checked' : ''}><span>Kunde bittet um Angebot</span></label>
      </section>

      <section class="card">
        <div class="grid">
          <label class="fld half"><span class="lbl">Ort</span><input class="field" data-f="ort" value="${esc(insp.ort)}"></label>
          <label class="fld half"><span class="lbl">Datum der Prüfung <i class="req">*</i></span><input class="field" data-f="datum" data-date value="${esc(insp.datum)}" inputmode="numeric" placeholder="TT.MM.JJJJ" autocomplete="off"></label>
        </div>
        <p class="muted small">${insp.prevDatum ? L(`Letztes Mal: Protokoll vom ${esc(insp.prevDatum)}.`, `Last time: report of ${esc(insp.prevDatum)}.`) : 'Kein früheres Protokoll vor diesem Datum.'}</p>
      </section>

      <div class="sig-line">${sigSwitch()}</div>
      ${sigOn() ? `
      <section class="card sig-card ${isSigned(insp) ? 'signed' : ''}">
        <h2>Unterschrift Auftraggeber</h2>
        <label class="toggle"><input type="checkbox" data-sig-paper ${insp.sig.ag.paper ? 'checked' : ''}><span>Auf Papier unterschrieben</span></label>
        ${insp.sig.ag.paper ? '' : `<label class="toggle"><input type="checkbox" data-sig-absent ${insp.sig.ag.absent ? 'checked' : ''}><span>Niemand vor Ort zum Unterschreiben</span></label>`}
        <div id="agBox">
          <input class="field" data-sig-name="ag" value="${esc(insp.sig.ag.name)}" placeholder="Name (z. B. i.A. Müller)">
          ${insp.sig.ag.paper || insp.sig.ag.absent ? '' : sigPadHTML('ag')}
        </div>
        <p class="sig-state small">${isSigned(insp) ? '✓ Vom Kunden unterschrieben.' : 'Noch nicht unterschrieben (hier oder auf Papier).'}</p>
      </section>

      <section class="card">
        <h2>Unterschrift Auftragnehmer (Prüfer)</h2>
        <input class="field" data-sig-name="an" value="${esc(insp.sig.an.name)}" placeholder="Ihr Name">
        ${!insp.sig.an.img && savedSig ? `<button class="big-btn" data-act="useSig">Meine gespeicherte Unterschrift einsetzen</button>` : ''}
        ${sigPadHTML('an')}
        <label class="toggle"><input type="checkbox" id="rememberSig" ${settings.get('rememberSig', true) ? 'checked' : ''}><span>Name und Unterschrift für nächste Prüfungen merken</span></label>
      </section>
      ` : `<p class="muted small off-note">${L('Unterschriften aus. Im Ausdruck bleiben die Felder leer (zum Unterschreiben auf Papier). Neue Protokolle starten wie zuletzt eingestellt.', 'Signatures off. On the printout the fields stay empty (for signing on paper). New reports start as last set.')}</p>`}
      <p class="disclaimer">${tpl.disclaimer.map(esc).join(' ')}</p>
      ${checkBtn()}
    </main>
    <nav class="bottom">
      <button class="nav-btn" data-act="prev">‹ Zurück</button>
      <button class="nav-btn next ready" data-act="protoDone">Fertig ›</button>
    </nav>`)) return;
  initSigPad('ag'); initSigPad('an');
  saveSoon();
}

// Schalter für den Unterschriften-Teil; die Wahl gilt auch für die nächsten neuen Protokolle
function sigSwitch() {
  const on = sigOn();
  return `<button type="button" class="sec-sw ${on ? 'on' : ''}" role="switch" aria-checked="${on}" data-act="sigToggle"><span class="sw"><i></i></span>${on ? 'Unterschriften an' : 'Unterschriften aus'}</button>`;
}
async function sigToggle() {
  insp.sigOn = !sigOn(); settings.set('sigOn', insp.sigOn);
  buzz(15); await saveNow(); renderStepKeepScroll();
}
function sigPadHTML(who) {
  return `<div class="sigwrap"><canvas class="sig" id="sig-${who}"></canvas>
    <span class="sig-hint ${insp.sig[who].img ? 'hidden' : ''}">Hier mit dem Finger unterschreiben</span>
    <button class="sig-clear" data-act="sigClear" data-who="${who}">Löschen</button></div>`;
}
function initSigPad(who) {
  const c = document.getElementById('sig-' + who);
  if (!c) return;
  const dpr = window.devicePixelRatio || 1;
  const r = c.getBoundingClientRect();
  c.width = r.width * dpr; c.height = r.height * dpr;
  const ctx = c.getContext('2d');
  ctx.scale(dpr, dpr); ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = '#0b2a6b';
  const img = insp.sig[who].img;
  if (img) { const im = new Image(); im.onload = () => ctx.drawImage(im, 0, 0, r.width, r.height); im.src = img; }
  let drawing = false, last = null;
  const pos = (e) => { const b = c.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  c.addEventListener('pointerdown', e => { drawing = true; last = pos(e); c.setPointerCapture(e.pointerId); c.parentElement.querySelector('.sig-hint')?.classList.add('hidden'); });
  c.addEventListener('pointermove', e => {
    if (!drawing) return;
    const p = pos(e); ctx.beginPath(); ctx.moveTo(...last); ctx.lineTo(...p); ctx.stroke(); last = p;
  });
  const end = () => { if (!drawing) return; drawing = false; insp.sig[who].img = c.toDataURL('image/png'); if (who === 'ag') updSigState(); else rememberTech(); saveNow(); };
  c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
}

// Unterschrift des Kunden: Hinweis auf dem Abschluss mitführen, ohne die Seite neu aufzubauen
function updSigState() {
  const el = document.querySelector('.sig-card'); if (!el) return;
  el.classList.toggle('signed', isSigned(insp));
  const p = el.querySelector('.sig-state'); if (p) p.textContent = isSigned(insp) ? '✓ Vom Kunden unterschrieben.' : 'Noch nicht unterschrieben (hier oder auf Papier).';
  refreshChrome();
}
// Bemerkungen und Notizen vom letzten Mal: einzeln oder alle auf einmal übernehmen (nur leere Notizen werden gefüllt)
const prevNotesOpen = () => allItems().filter(it => insp.prev?.[it.id]?.note && !insp.answers[it.id]?.note);
function prevTakeHTML() {
  if (!insp.prev) return '';
  const rem = (insp.prevRemarks || '').trim(), has = rem && (insp.remarks || '').includes(rem), n = prevNotesOpen().length;
  if (!rem && !n) return '';
  return `<div class="prev-take">
    <p class="muted small sugg-h">${L('Vom letzten Mal', 'From last time')}${insp.prevDatum ? ` (${esc(insp.prevDatum)})` : ''}:</p>
    ${rem ? `<div class="prev-rem">${esc(rem).replace(/\n/g, '<br>')}</div>
    <button class="chip sugg-add ${has ? 'on' : ''}" data-act="takePrevRemarks" ${has ? 'disabled' : ''}>${has ? '✓ übernommen' : '＋ Bemerkungen übernehmen'}</button>` : ''}
    ${n ? `<button class="chip sugg-add" data-act="takePrevNotes">＋ ${L(`${cnt(n, 'Notiz', 'Notizen')} an den Prüfpunkten übernehmen`, `Add ${cnt(n, 'Notiz', 'Notizen')} on the check items`)}</button>` : ''}
  </div>`;
}
function takePrevNotes(ids) {
  let n = 0;
  for (const it of ids ? allItems().filter(x => ids.includes(x.id)) : prevNotesOpen()) {
    const pn = insp.prev?.[it.id]?.note; if (!pn || insp.answers[it.id]?.note) continue;
    (insp.answers[it.id] ||= {}).note = pn; n++;
  }
  return n;
}

// Ein Protokoll ist einfach ein Datensatz, es gibt kein „Abschließen“. Beim Verlassen des Protokolls gehen
// Kunde, Objekt und leere Felder der Tür in die Stammdaten (siehe leaveInsp).
async function syncMaster(i) {
  if (!i || !isReal(i)) return;
  const keepI = insp, keepT = tpl, ls = i.lastStep;
  insp = i; tpl = TEMPLATES[i.templateId];
  try { await upsertMasterData(); } catch (e) { console.error(e); }
  finally { i.lastStep = ls; await db.put('inspections', i); insp = keepI; tpl = keepT; }
}
async function leaveInsp() {
  if (!insp) return;
  await saveNow();
  if (insp.vorlage) return;
  if (ctxVid() && insp.sig?.ag?.name) { const v = await db.get('visits', ctxVid()); if (v && v.agName !== insp.sig.ag.name) { v.agName = insp.sig.ag.name; await db.put('visits', v); } }
  await syncMaster(insp);
}
// Name und Unterschrift des Prüfers für nächste Protokolle merken
function rememberTech() {
  const cb = document.getElementById('rememberSig'); if (!cb || !insp) return;
  if (cb.checked) { settings.set('techSig', insp.sig.an.img); settings.set('techName', insp.sig.an.name); settings.set('rememberSig', true); }
  else settings.set('rememberSig', false);
}
// Letzte Seite „Fertig“: zurück, woher man kam
async function protoDone() {
  const back = protoFrom || (insp?.vorlage ? '#/vorlagen' : insp?.gateId ? `#/d/${insp.gateId}` : '#/');
  location.hash = back;
}

// Kunde, Objekt und Tür als eigene Datensätze ablegen. Korrekturen vor Ort gehen sichtbar an die Tür:
// was vorher anders war, steht im Änderungsprotokoll der Tür und in insp.doorChanges.
async function upsertMasterData() {
  const h = insp.header, all = await db.all('inspections');
  let g = insp.gateId ? await db.get('gates', insp.gateId) : null;
  // Neue Tür mit einer Nummer, die es an diesem Objekt schon gibt: mit der vorhandenen verknüpfen statt doppelt anlegen
  const fresh = !g || (g.createdFrom === insp.id && !all.some(x => x.id !== insp.id && x.gateId === g.id && isReal(x)));
  if (fresh) {
    const known = await findKnownGate(insp, all);
    if (known) {
      if (g) { await db.del('gates', g.id); await repointTodos(g.id, known.id); }
      g = known; insp.gateId = known.id;
    }
  }
  insp.customerId ||= uid(); insp.siteId ||= uid();
  // Kunde und Objekt nur neu anlegen; vorhandene werden auf ihren eigenen Seiten gepflegt
  if (!(await db.get('customers', insp.customerId))) await db.put('customers', { id: insp.customerId, ...h.kunde });
  if (!(await db.get('sites', insp.siteId))) await db.put('sites', { id: insp.siteId, customerId: insp.customerId, ...h.objekt });
  if (!g) { g = { id: insp.gateId ||= uid(), templateId: tpl.id, data: {} }; }
  // Altes Protokoll im anderen Formular (Tür inzwischen in ein Tor umgewandelt oder umgekehrt): schreibt nichts in die Tür
  if (g.templateId && g.templateId !== tpl.id) { await saveNow(); return; }
  const isNew = !g.siteId;
  // Gibt es schon ein jüngeres Protokoll dieser Tür? Dann nur Lücken füllen, nichts überschreiben.
  const newer = all.some(x => x.id !== insp.id && x.gateId === g.id && isReal(x) && isBefore(insp, x));
  // Ändert keine Werte der Tür, füllt dort nur leere Felder (ändern nur mit „→ An Tür übernehmen“)
  // Ältere Protokolle füllen nichts mehr (sonst käme ein an der Tür gelöschter Wert zurück). Beim neuesten zählt ein Wert
  // nicht, der nur von der Tür kam und dort inzwischen gelöscht ist.
  const dd = newer ? {} : doorData(insp);
  { const ug = tpl.unit.group, ev = insp.header?.[ug]?.etageId; if (!newer && !blank(ev) && floorName(ctxSite?.id === insp.siteId ? ctxSite : await db.get('sites', insp.siteId), ev)) (dd[ug] ||= {}).etageId = ev; }
  if (!isNew) for (const [gid, f] of doorFields(tpl)) {
    const v = dd[gid]?.[f.key], b = insp.gateBase?.[gid]?.[f.key];
    if (!blank(v) && v === b && !insp.own?.[ownKey(gid, f.key)] && blank(gateVal(g, gid, f.key))) delete dd[gid][f.key];
  }
  const changes = applyDoorData(g, dd, { fillOnly: true });
  if (!g.siteId) { g.siteId = insp.siteId; g.customerId = insp.customerId; }
  if (!newer && insp.secOn) g.secOn = { ...insp.secOn };
  g.templateId ||= tpl.id;
  delete g.createdFrom;
  insp.freshGate = false;
  insp.doorChanges = isNew ? (insp.doorChanges || []) : [...(insp.doorChanges || []), ...changes];
  if (!isNew) logDoor(g, changes, `Prüfung vom ${insp.datum}`);
  await saveNow();
  await saveGate(g, { last: true });
}

// Kunde und Objekt in Protokollen: nur die Felder des Formulars (Kopfzeile und Ausdruck)
const STAMM = { objekt: TEMPLATE_TORE.header.find(g => g.id === 'objekt').fields.map(f => f.key), kunde: TEMPLATE_TORE.header.find(g => g.id === 'kunde').fields.map(f => f.key) };
// Angaben aus dem Datensatz (Objekt oder Kunde) ins Protokoll bzw. Paar übernehmen. true, wenn sich etwas geändert hat.
function takeStamm(h, gid, rec) {
  if (!rec) return false;
  const cur = h[gid] ||= {};
  let ch = false;
  for (const k of STAMM[gid]) { const v = rec[k] ?? ''; if ((cur[k] ?? '') !== v) { cur[k] = v; ch = true; } }
  return ch;
}
// Das neueste Protokoll jeder Tür und alle ab heute folgen Kunde und Objekt; ältere behalten die Angaben von damals.
const followsStamm = (i, its) => dateKey(i.datum) >= dateKey(todayDE()) || !its.some(x => x.id !== i.id && x.gateId === i.gateId && isBefore(i, x));
// Objekt oder Kunde wurde geändert (im Termin, auf der Objekt- oder Kundenseite): Protokolle nachziehen, damit der Ausdruck stimmt
async function stammToProtos({ siteId = null, customerId = null } = {}) {
  if (!siteId && !customerId) return;
  const its = await db.all('inspections');
  const site = siteId && await db.get('sites', siteId), cust = customerId && await db.get('customers', customerId);
  for (const i of its) {
    if (!i.header || !i.gateId || !((site && i.siteId === siteId) || (cust && i.customerId === customerId)) || !followsStamm(i, its)) continue;
    const a = site && i.siteId === siteId && takeStamm(i.header, 'objekt', site);
    const b = cust && i.customerId === customerId && takeStamm(i.header, 'kunde', cust);
    if (a || b) { await db.put('inspections', i); if (insp?.id === i.id) { takeStamm(insp.header, 'objekt', site && insp.siteId === siteId ? site : null); takeStamm(insp.header, 'kunde', cust && insp.customerId === customerId ? cust : null); } }
  }
}
// Umstellung (v117): Protokolle, die vor dieser Version eine alte Adresse behalten haben, beim Start nachziehen. Doppelt schadet nicht.
async function migrateStamm() {
  const its = await db.all('inspections');
  const sites = new Map((await db.all('sites')).map(x => [x.id, x])), custs = new Map((await db.all('customers')).map(x => [x.id, x]));
  for (const i of its) {
    if (!i.header || !i.gateId || !followsStamm(i, its)) continue;
    const a = takeStamm(i.header, 'objekt', sites.get(i.siteId)), b = takeStamm(i.header, 'kunde', custs.get(i.customerId));
    if (a || b) await db.put('inspections', i);
  }
}
const strip = ({ id, createdAt, updatedAt, customerId, kundenIds, intNote, files, filesDel, mergedFrom, etageAlias, ...rest }) => rest;
async function prefillFromGate(gateId, { datum = todayDE() } = {}) {
  const g = await db.get('gates', gateId);
  const site = await db.get('sites', g.siteId) || {};
  const cust = await db.get('customers', g.customerId) || {};
  // „Letztes Mal“ = jüngstes Protokoll dieser Tür mit einem Datum vor diesem
  const last = await latestProto(gateId, null, { datum }, g.templateId);
  return { gateId, datum, siteId: g.siteId, customerId: g.customerId, templateId: g.templateId,
    header: { kunde: strip(cust), objekt: strip(site), ...gateDataFull(g) }, gateBase: gateDataFull(g),
    secOn: g.secOn ? structuredClone(g.secOn) : last ? secOnFrom(TEMPLATES[g.templateId], last.answers) : null,
    prev: last ? structuredClone(last.answers) : null, prevDatum: last?.datum || null, prevRemarks: last?.remarks || '', prevId: last?.id || null };
}
// „＋ Protokoll“ in der Tür: von Hand, mit beliebigem Datum (im Protokoll änderbar). Kam man aus einem Termin, in dem
// diese Tür ist, gilt zunächst das Datum des Termins, sonst heute.
async function fromGate(gateId) {
  const i = chainStart(), vid = i >= 0 && hParts(trail[i].h)[0] === 't' ? hParts(trail[i].h)[1] : null;
  const v = vid && await db.get('visits', vid);
  if (v && (await todosOf(v.id)).some(t => t.gateId === gateId)) { const rec = await newProtoFor(gateId, v); return (location.hash = `#/p/${rec.id}/1`); }
  await newInspection(await prefillFromGate(gateId));
}

// ---------- Vorlagen ----------
// Eine Vorlage ist ein Protokoll ohne Tür mit Namen (Store „vorlagen“): o.B./B./n.v., Auswahl, Notizen an den Punkten,
// eingeschaltete Abschnitte und Bemerkungen. Nie Türdaten, Fotos, Unterschriften oder Datum.
// Tür- und Torvorlagen sind getrennt (templateId). „Vorlage anwenden“ überschreibt das Protokoll, mit Rückgängig.
// Bearbeitet wird eine Vorlage wie ein Protokoll (#/p/<id>/…); route lädt sie aus „vorlagen“, saveNow speichert dorthin.
const hasMarks = (i) => Object.values(i?.answers || {}).some(a => a?.s);
const vlStore = (i) => i?.vorlage ? 'vorlagen' : 'inspections';
let presets = [];
async function loadPresets() { presets = (await db.all('vorlagen')).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'de')); }
const presetsFor = (tid) => presets.filter(v => v.templateId === tid);
const kindNoun = (tid) => TEMPLATES[tid]?.unit.noun || 'Tor';
// Nur was zur Vorlage gehört: Häkchen, Auswahl/Angaben, Notizen (keine Fotos)
function presetAnswers(t, answers) {
  const out = {};
  for (const it of t.sections.flatMap(x => x.items)) {
    const a = it.id && answers?.[it.id]; if (!a) continue;
    const n = {};
    if (a.s) n.s = a.s;
    if (a.x !== undefined && !blank(a.x) && !(Array.isArray(a.x) && !a.x.length)) n.x = structuredClone(a.x);
    if (a.note) n.note = a.note;
    if (Object.keys(n).length) out[it.id] = n;
  }
  return out;
}
function presetRec(t, name, src = null) {
  return {
    id: uid(), vorlage: true, name, templateId: t.id, templateVersion: t.version, status: 'draft',
    header: Object.fromEntries(t.header.map(g => [g.id, {}])),
    customerId: null, siteId: null, gateId: null, prev: null,
    secOn: src ? Object.fromEntries(t.sections.map(x => [x.id, src.secOn?.[x.id] ?? !!x.always])) : defaultSecOn(t),
    answers: src ? presetAnswers(t, src.answers) : {}, remarks: src?.remarks || '', angebot: false, ort: '', datum: '',
    sig: { ag: { name: '', img: null, absent: false }, an: { name: '', img: null } },
    lastStep: 1, own: {}, ownInit: true,
  };
}
// Fenster mit einem Namensfeld (Als Vorlage speichern, Umbenennen, Neue Vorlage)
function presetNameSheet(title, act, id, val = '', extra = '') {
  const sheet = document.getElementById('sheet');
  sheet.innerHTML = `<div class="sheet-inner">
    <div class="sheet-grab"></div>
    <h2 class="sheet-h">${esc(title)}</h2>
    ${extra}
    <label class="fld"><span class="lbl">Name der Vorlage</span><input class="field" id="vlName" value="${esc(val)}" placeholder="z. B. Brandschutztür Standard" enterkeyhint="done" autocomplete="off"></label>
    <button class="big-btn primary" data-act="${act}" data-id="${esc(id)}">Speichern</button>
    <button class="big-btn" data-act="cancelDel">Abbrechen</button>
  </div>`;
  sheet.classList.add('show');
  setTimeout(() => document.getElementById('vlName')?.focus(), 60);
}
const vlNameIn = () => (document.getElementById('vlName')?.value || '').trim();
async function presetSaveAsk(id) {
  const i = insp?.id === id ? insp : await db.get('inspections', id); if (!i) return;
  presetNameSheet(L(`Als Vorlage speichern (${kindNoun(i.templateId)})`, `Save as preset (${lc(kindNoun(i.templateId))})`), 'vlSave', id, '',
    `<p class="muted small">Gespeichert werden Häkchen, Auswahl, Notizen an den Punkten, eingeschaltete Abschnitte und Bemerkungen. Keine Türdaten, Fotos oder Unterschriften.</p>`);
}
async function presetSave(id) {
  const name = vlNameIn(); if (!name) return document.getElementById('vlName')?.focus();
  if (insp?.id === id) await saveNow();
  const i = insp?.id === id ? insp : await db.get('inspections', id); if (!i) return closeJump();
  const rec = presetRec(TEMPLATES[i.templateId], name, i);
  await db.put('vorlagen', rec); await loadPresets();
  closeJump();
  vlPick = rec.id; // neue Vorlage gleich in der Auswahl der Leiste
  if (insp?.id === id) renderStepKeepScroll();
  snack(L(`Vorlage „${name}“ gespeichert.`, `Preset “${name}” saved.`));
}
// Gewählte Vorlage mit dem Stand dieses Protokolls überschreiben (Name bleibt), mit Rückgängig
async function presetUpdate(id) {
  if (!insp || insp.vorlage) return;
  await saveNow();
  const old = await db.get('vorlagen', id); if (!old || old.templateId !== insp.templateId) return;
  const fresh = presetRec(tpl, old.name, insp);
  const rec = { ...old, answers: fresh.answers, secOn: fresh.secOn, remarks: fresh.remarks, templateVersion: fresh.templateVersion };
  const keep = structuredClone(old);
  await db.put('vorlagen', rec); await loadPresets();
  renderStepKeepScroll();
  snackUndo(L(`Vorlage „${old.name}“ mit diesem Protokoll aktualisiert.`, `Preset “${old.name}” updated from this report.`), async () => {
    await db.putRaw('vorlagen', keep); await loadPresets();
    snack(L(`Vorlage „${old.name}“ wiederhergestellt.`, `Preset “${old.name}” restored.`));
  });
}
async function presetNew(kind) {
  presetNameSheet(L(`Neue Vorlage (${BY_KIND[kind].unit.noun})`, `New preset (${lc(BY_KIND[kind].unit.noun)})`), 'vlCreate', kind);
}
async function presetCreate(kind) {
  const name = vlNameIn(); if (!name) return document.getElementById('vlName')?.focus();
  const rec = presetRec(BY_KIND[kind], name);
  await db.put('vorlagen', rec); await loadPresets();
  closeJump();
  location.hash = `#/p/${rec.id}/1`;
}
async function presetRenameAsk(id) {
  const v = await db.get('vorlagen', id); if (!v) return;
  presetNameSheet('Vorlage umbenennen', 'vlRename', id, v.name || '');
}
async function presetRename(id) {
  const name = vlNameIn(); if (!name) return document.getElementById('vlName')?.focus();
  if (insp?.id === id) { insp.name = name; await saveNow(); }
  else { const v = await db.get('vorlagen', id); if (!v) return closeJump(); v.name = name; await db.put('vorlagen', v); }
  await loadPresets();
  closeJump();
  route();
}
async function presetDup(id) {
  if (insp?.id === id) await saveNow();
  const v = await db.get('vorlagen', id); if (!v) return closeJump();
  const { createdAt, updatedAt, ...rest } = structuredClone(v);
  await db.put('vorlagen', { ...rest, id: uid(), name: L(`${v.name} (Kopie)`, `${v.name} (copy)`) }); // i18n-ok: gespeicherter Name
  await loadPresets();
  closeJump();
  if (/^#\/vorlagen/.test(location.hash)) renderPresets();
  snack(L(`Vorlage „${v.name}“ dupliziert.`, `Preset “${v.name}” duplicated.`));
}
async function presetDel(id) {
  const v = insp?.id === id ? structuredClone(insp) : await db.get('vorlagen', id); if (!v) return closeJump();
  if (insp?.id === id) { clearTimeout(saveTimer); saveTimer = null; insp = null; tpl = null; }
  await db.del('vorlagen', id); await loadPresets();
  closeJump();
  if (/^#\/vorlagen/.test(location.hash)) renderPresets(); else location.hash = '#/vorlagen';
  setTimeout(() => snackUndo(L(`Vorlage „${v.name}“ gelöscht.`, `Preset “${v.name}” deleted.`), async () => {
    await db.putRaw('vorlagen', v); await loadPresets();
    if (/^#\/vorlagen/.test(location.hash)) renderPresets();
  }), 150);
}
async function presetApply(id) {
  closeJump();
  const v = presets.find(x => x.id === id) || await db.get('vorlagen', id);
  if (!v || !insp || insp.vorlage || v.templateId !== insp.templateId) return;
  const before = protoSnap();
  let n = 0;
  insp.secOn ||= {};
  for (const sec of tpl.sections) {
    if (v.secOn && sec.id in v.secOn) insp.secOn[sec.id] = v.secOn[sec.id];
    for (const it of sec.items) {
      if (!it.id) continue;
      // Überschreiben: o.B./B./n.v., Angabe und Notiz kommen aus der Vorlage (leer, wenn sie dort leer sind); Fotos bleiben
      const a = { ...(insp.answers[it.id] || {}) }, p = v.answers?.[it.id] || {};
      delete a.s; delete a.x; delete a.note;
      if (p.s) { a.s = p.s; n++; }
      if (p.x !== undefined) a.x = structuredClone(p.x);
      if (p.note) a.note = p.note;
      if (Object.keys(a).length) insp.answers[it.id] = a; else delete insp.answers[it.id];
    }
  }
  insp.remarks = v.remarks || '';
  openNotes.clear();
  buzz([20, 60, 20]);
  saveNow();
  renderStepKeepScroll();
  setTimeout(() => snackUndo(L(`Vorlage „${v.name}“ angewendet: ${cnt(n, 'Punkt', 'Punkte')}. Bitte prüfen.`, `Preset “${v.name}” applied: ${cnt(n, 'Punkt', 'Punkte')}. Please check.`), protoUndo), 150);
}
// Rückgängig für „Vorlage anwenden“ und „Protokoll leeren“ (letzter Schritt, nur dieses Protokoll)
let vlUndo = null;
function protoSnap() {
  const s = { id: insp.id, answers: structuredClone(insp.answers), secOn: structuredClone(insp.secOn || {}), remarks: insp.remarks, checked: structuredClone(insp.checked || {}) };
  vlUndo = s; return s;
}
function protoUndo() {
  const s = vlUndo; if (!s || !insp || s.id !== insp.id) return;
  vlUndo = null;
  insp.answers = s.answers; insp.secOn = s.secOn; insp.remarks = s.remarks; insp.checked = s.checked;
  saveNow(); renderStepKeepScroll();
  snack(L('Rückgängig gemacht.', 'Undone.'));
}
const protoHasData = () => tpl.sections.some((x, k) => secHasData(k + 1)) || !!(insp.remarks || '').trim();
// Ganzes Protokoll leeren: wie „Leeren“ je Abschnitt (Häkchen, Notizen, Fotos, „✓ Geprüft“), dazu die Bemerkungen.
// Daten der Tür, Abschnitts-Schalter und Unterschriften bleiben.
function protoClear() {
  if (!insp || insp.vorlage) return;
  protoSnap();
  tpl.sections.forEach((sec, k) => { for (const it of sec.items) { delete insp.answers[it.id]; openNotes.delete(it.id); } setMarked(k + 1, null); });
  insp.remarks = '';
  buzz(20); saveNow(); renderStepKeepScroll();
  setTimeout(() => snackUndo(L('Protokoll geleert (Häkchen, Notizen, Fotos, Bemerkungen).', 'Report cleared (ticks, notes, photos, remarks).'), protoUndo), 150);
}
// PC: Leiste unter den Türdaten, direkt über dem ersten Abschnitt (dem, was sie ändert)
let vlPick = null;
function presetBar() {
  if (insp.vorlage) return '';
  const list = presetsFor(insp.templateId), sel = list.some(v => v.id === vlPick) ? vlPick : list[0]?.id;
  // Reihenfolge (osama): Protokoll leeren ganz links; Vorlage, Auswahl, Anwenden, Aktualisieren, Verwalten, Rückgängig, Als Vorlage speichern
  return `<div class="vl-bar">
    <button class="tb-btn sm vl-clear" data-act="protoClear" ${protoHasData() ? '' : 'disabled'} title="Alle Häkchen, Notizen, Fotos und Bemerkungen dieses Protokolls entfernen">⌫ Protokoll leeren</button>
    <span class="vl-bar-l">📋 Vorlage</span>
    ${list.length ? `<select class="field sm" id="vlPick" aria-label="Vorlage">${list.map(v => `<option value="${v.id}" class="${v.name ? 'notr' : ''}" ${v.id === sel ? 'selected' : ''}>${esc(v.name || 'Vorlage ohne Namen')}</option>`).join('')}</select>
    <button class="tb-btn sm primary" data-act="vlApplySel" title="Häkchen, Notizen, Abschnitte und Bemerkungen der Vorlage setzen (überschreibt)">Anwenden</button>
    <button class="tb-btn sm" data-act="vlUpdateSel" title="Die gewählte Vorlage mit Häkchen, Notizen, Abschnitten und Bemerkungen dieses Protokolls überschreiben">⟳ Vorlage aktualisieren</button>`
      : `<a class="muted small" href="#/vorlagen">Noch keine Vorlagen</a>`}
    <a class="tb-btn sm lk" href="#/vorlagen" title="Vorlagen verwalten">Verwalten ›</a>
    <button class="tb-btn sm" data-act="vlUndo" ${vlUndo?.id === insp.id ? '' : 'disabled'}>↶ Rückgängig</button>
    <button class="tb-btn sm" data-act="vlSaveAsk" data-id="${insp.id}">＋ Als Vorlage speichern</button>
  </div>`;
}
// Vorlage bearbeiten, Schritt 0: Name statt Türdaten
function renderPresetHead() {
  const noun = kindNoun(insp.templateId);
  if (paint(`${topBar()}
    <main class="step">
      ${secTitle()}
      <section class="card form-group">
        <h2>📋 ${L(`Vorlage für ${noun === 'Tor' ? 'Tore' : 'Türen'}`, `Preset for ${noun === 'Tor' ? 'gates' : 'doors'}`)}</h2>
        <label class="fld"><span class="lbl">Name der Vorlage</span><input class="field" data-vlname="1" value="${esc(insp.name || '')}" autocomplete="off"></label>
        <p class="muted small">Eine Vorlage enthält Häkchen, Auswahl, Notizen an den Punkten, eingeschaltete Abschnitte und Bemerkungen. Türdaten, Fotos und Unterschriften gehören nicht dazu.</p>
        <p class="muted small">${L(`Anwenden: in einem Protokoll ${noun === 'Tor' ? 'eines Tors' : 'einer Tür'} über ⋯ „Vorlage anwenden“.`, `To apply: in a ${lc(noun)} report, ⋯ “Apply preset”.`)}</p>
      </section>
    </main>
    ${bottomBar('Weiter ›')}`)) return;
}
// Vorlage bearbeiten, letzter Schritt: nur Bemerkungen
function renderPresetFinish() {
  if (DESK && !COLLECT) return renderStepKeepScroll();
  if (paint(`${topBar()}
    <main class="step">
      ${secTitle()}
      <section class="card">
        <h2>Bemerkungen / Festgestellte Mängel</h2>
        <textarea class="field" rows="4" data-f="remarks" placeholder="z. B. Ohne Mängel">${esc(insp.remarks)}</textarea>
        ${!insp.remarks ? '<div class="chips"><button class="chip" data-act="remark" data-v="Ohne Mängel">Ohne Mängel</button></div>' : ''}
      </section>
    </main>
    <nav class="bottom">
      <button class="nav-btn" data-act="prev">‹ Zurück</button>
      <button class="nav-btn next ready" data-act="protoDone">Fertig ›</button>
    </nav>`)) return;
}
// Seite „Vorlagen“: Tür- und Torvorlagen getrennt; antippen = bearbeiten
async function renderPresets() {
  await loadPresets();
  const row = (v) => {
    const n = Object.values(v.answers || {}).filter(a => a.s).length;
    const sub = [cnt(n, 'Punkt', 'Punkte'), v.updatedAt && L(`geändert ${fmtDay(v.updatedAt)}`, `changed ${fmtDay(v.updatedAt)}`)].filter(Boolean).join(' · ');
    return DESK ? `<tr class="dt-click" data-act="menuGo" data-href="#/p/${v.id}/1"><td><b class="${v.name ? 'notr' : ''}">${esc(v.name || 'Vorlage ohne Namen')}</b></td><td class="nw">${esc(cnt(n, 'Punkt', 'Punkte'))}</td><td class="nw muted small">${v.updatedAt ? esc(fmtDay(v.updatedAt)) : ''}</td><td class="acts"><button class="ib" data-act="menu" data-for="vl" data-id="${v.id}" title="Mehr">⋯</button></td></tr>`
      : `<div class="row-wrap"><a class="list-row as-a lk" href="#/p/${v.id}/1" data-act="menuGo" data-href="#/p/${v.id}/1"><span><strong class="${v.name ? 'notr' : ''}">${esc(v.name || 'Vorlage ohne Namen')}</strong><br><span class="muted small">${esc(sub)}</span></span><span class="chev">›</span></a><button class="more-btn" data-act="menu" data-for="vl" data-id="${v.id}" aria-label="Mehr">⋯</button></div>`;
  };
  const group = (kind, title) => {
    const list = presetsFor(BY_KIND[kind].id);
    const add = `<button class="${DESK ? 'tb-btn sm' : 'big-btn'}" data-act="vlNew" data-kind="${kind}">${L(`＋ Neue Vorlage (${BY_KIND[kind].unit.noun})`, `＋ New preset (${lc(BY_KIND[kind].unit.noun)})`)}</button>`;
    const body = list.length ? (DESK ? `<table class="dt"><thead><tr><th>Name</th><th>Ausgefüllt</th><th>Geändert</th><th class="acts"></th></tr></thead><tbody>${list.map(row).join('')}</tbody></table>` : list.map(row).join(''))
      : `<p class="muted vl-empty">${kind === 'tor' ? 'Noch keine Vorlagen für Tore.' : 'Noch keine Vorlagen für Türen.'}</p>`;
    return panel(`${title} <span class="muted small">${list.length}</span>`, `${body}<div class="vl-foot">${add}</div>`);
  };
  $app.innerHTML = `
    ${regBar('#/', 'Vorlagen', '')}
    <main class="${DESK ? 'dk-page' : 'home'}">
      <p class="muted small">Eine Vorlage ist ein Protokoll ohne Tür: Häkchen, Auswahl, Notizen, Abschnitte und Bemerkungen. Speichern im Protokoll über ⋯ „Als Vorlage speichern“, anwenden über ⋯ „Vorlage anwenden“.</p>
      ${group('tuer', 'Türen')}
      ${group('tor', 'Tore')}
    </main>`;
}

// Ganze letzte Prüfung übernehmen (Fotos nicht, die gehören zur alten Prüfung)
function copyAllFromLast() {
  const before = { answers: structuredClone(insp.answers), remarks: insp.remarks };
  let n = 0;
  for (const it of allItems()) {
    const p = insp.prev?.[it.id];
    if (!p?.s && p?.x === undefined) continue;
    const a = insp.answers[it.id] || {};
    insp.answers[it.id] = { ...a, ...(p.s ? { s: p.s } : {}), ...(p.x !== undefined ? { x: structuredClone(p.x) } : {}), ...(p.note || a.note ? { note: a.note || p.note } : {}) };
    if (p.s) n++;
  }
  if (!insp.remarks && insp.prevRemarks) insp.remarks = insp.prevRemarks;
  for (let i = 0; i < stepCount() - 1; i++) setMarked(i, true); // „Nichts geändert“ = alles angesehen
  buzz([20, 60, 20]);
  saveNow();
  go(stepCount() - 1);
  setTimeout(() => snack(`${n} Punkte wie am ${insp.prevDatum || 'letzten Termin'} übernommen.`), 150);
}

// ---------- Termine: eine Liste von Aufgaben ----------
// Ein Termin hat ein Datum und Paare aus Kunde + Objekt. Seine Aufgaben (Store „aufgaben“) zeigen auf eine Tür und haben
// eine Art: Wartung, Reparatur oder Sonstiges (bei Sonstiges ist die Tür freiwillig). Erledigt ist eine Aufgabe, wenn man
// sie abhakt; die App hakt nie selbst ab. Protokolle gehören zur Tür, nicht zum Termin: eine Wartung zeigt einfach das
// neueste Protokoll ihrer Tür mit Datum und Stand, daran sieht man, ob für heute schon eins unterschrieben ist.
let visit = null;
const TYPEN = { wartung: 'Wartung', reparatur: 'Reparatur', sonstiges: 'Sonstiges' };
const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0);
let lastOrder = 0;
const nextOrder = () => (lastOrder = Math.max(Date.now(), lastOrder + 1));
async function todosOf(vid) { return vid ? (await db.all('aufgaben')).filter(t => t.visitId === vid).sort(byOrder) : []; }
function protosByGate(inspections) {
  const m = new Map();
  for (const i of inspections) if (i.gateId) { if (!m.has(i.gateId)) m.set(i.gateId, []); m.get(i.gateId).push(i); }
  return m;
}
// Protokoll einer Tür für einen Termin mit diesem Datum: eins vom selben Tag zuerst,
// sonst das jüngste bis zum Datum des Termins, sonst das jüngste überhaupt
function latestProtoOf(protos, datum) {
  if (!protos?.length) return null;
  const newest = (a, b) => dateKey(b.datum).localeCompare(dateKey(a.datum)) || String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
  const d = dateKey(datum || todayDE());
  const same = protos.filter(i => dateKey(i.datum) === d).sort(newest);
  if (same.length) return same[0];
  return protos.filter(i => dateKey(i.datum) <= d).sort(newest)[0] || protos.slice().sort(newest)[0];
}
const pairForTodo = (v, t, g) => pairById(v, t.pairId) || (g && (v.pairs.find(x => x.siteId === g.siteId && x.customerId === g.customerId) || v.pairs.find(x => x.siteId === g.siteId))) || v.pairs[0];
// Zeilen eines Termins: je Tür eine Zeile mit ihren Aufgaben, Aufgaben ohne Tür einzeln („Allgemein“).
// Eine Zeile trägt die Angaben der Tür (templateId, header), damit Sortieren, Gruppieren und Suchen wie bei Protokollen gehen.
async function visitRows(v, pre = null) {
  if (!v) return { doors: [], loose: [], todos: [] };
  ensurePairs(v);
  const [todos, gates, inspections] = pre ? [pre.todos.filter(t => t.visitId === v.id).sort(byOrder), pre.gates, pre.inspections]
    : await Promise.all([todosOf(v.id), db.all('gates'), db.all('inspections')]);
  const gById = new Map(gates.map(g => [g.id, g])), byG = pre?.byG || protosByGate(inspections);
  const doors = new Map(), loose = [];
  for (const t of todos) {
    const g = t.gateId && gById.get(t.gateId);
    if (!g) { loose.push(t); continue; }
    if (!doors.has(g.id)) {
      const p = pairForTodo(v, t, g);
      doors.set(g.id, { id: g.id, gate: g, gateId: g.id, siteId: g.siteId, customerId: g.customerId, pairId: p?.id, templateId: g.templateId,
        header: { ...structuredClone(g.data || {}), kunde: p?.kunde || {}, objekt: p?.objekt || {} }, todos: [], order: t.order,
        proto: latestProtoOf(byG.get(g.id), v.datum) });
    }
    doors.get(g.id).todos.push(t);
  }
  // Jede Tür ist eine Gruppe mit eigenem Häkchen „Tür fertig“ (v.doorDone[gateId]) und ihren Aufgaben darunter,
  // auch mit nur einer Wartung. Alle Häkchen sind von Hand und unabhängig: das der Tür hakt keine Aufgabe ab, und umgekehrt.
  for (const d of doors.values()) {
    d.wartung = d.todos.find(t => t.typ === 'wartung') || null; d.others = d.todos.filter(t => t !== d.wartung);
    d.group = true; d.doorDone = !!v.doorDone?.[d.id]; d.doorDoneAt = v.doorDone?.[d.id] || null;
  }
  return { doors: [...doors.values()], loose, todos };
}
// Kurzer Stand je Termin für Übersichten: Aufgaben, davon abgehakt, Wartungen mit Mängeln im neuesten Protokoll
async function visitInfos() {
  const [visits, todos, gates, inspections] = await Promise.all(['visits', 'aufgaben', 'gates', 'inspections'].map(x => db.all(x)));
  const byG = protosByGate(inspections), gById = new Map(gates.map(g => [g.id, g]));
  const infos = visits.map(v => {
    const ts = todos.filter(t => t.visitId === v.id), kinds = (k) => uniq(ts.filter(t => t.gateId && gateKind(gById.get(t.gateId) || {}) === k).map(t => t.gateId)).length;
    // Nur was rowState braucht, ohne die Kopfdaten zu kopieren (die Übersicht rechnet das für alle Termine)
    const dm = new Map(), loose = [];
    for (const t of ts) { if (!t.gateId || !gById.has(t.gateId)) { loose.push(t); continue; } if (!dm.has(t.gateId)) dm.set(t.gateId, { id: t.gateId, todos: [] }); dm.get(t.gateId).todos.push(t); }
    const ds = [...dm.values()].map(r => ({ ...r, gate: gById.get(r.id), group: true, doorDone: !!v.doorDone?.[r.id], proto: r.todos.some(t => t.typ === 'wartung') ? latestProtoOf(byG.get(r.id), v.datum) : null }));
    const P = progOf(ds, loose);
    const def = ts.filter(t => t.typ === 'wartung' && t.done && t.gateId && (() => { const p = latestProtoOf(byG.get(t.gateId), v.datum); return p && hasDefects(p); })()).length;
    return { v, n: P.n, d: P.d, def, tore: kinds('tor'), tueren: kinds('tuer') };
  });
  return { infos, visits, inspections };
}
// Stand des Protokolls einer Tür als kurzer Text (für die Zeile im Termin)
// Stand eines Protokolls, nur aus seinen Daten
function protoLabel(p) {
  if (!p) return ['', 'noch kein Protokoll'];
  const d = p.datum || 'ohne Datum', [c, l] = protoState(p);
  return [c === 'maengel' ? 'red' : c === 'fertig' ? 'green' : c === 'arbeit' ? 'attn' : '', `${d} · ${l}`];
}
// Nur zwei Stände: ausgefüllt oder in Arbeit. Mängel färben „ausgefüllt“ rot, ohne eigenen Text.
// Ausgefüllt genau dann, wenn die Abschnittsleiste links jeden Schritt (Stammdaten, Abschnitte, Bemerkungen) als
// erledigt (✓/✗) oder aus (–) zeigt. Von Hand gesetzt (i.stand = 'fertig' | 'arbeit') geht vor.
// Wie die Abschnittsleiste (stepStatus/isOn), aber für jedes Protokoll, nicht nur das offene.
function panelDone(i) {
  const t = TEMPLATES[i.templateId] || TEMPLATE_TORE, ck = i.checked || {};
  const on = (key, auto) => ck[key] === true || (ck[key] !== false && auto);
  if (!on('head', false)) return false;
  if (!on('finish', sigOn(i) ? isSigned(i) : !!(i.datum || '').trim())) return false;
  return t.sections.every(x => {
    if (secOff(x, i)) return true;
    const st = x.items.filter(isCheck).map(it => i.answers?.[it.id]?.s);
    return on(x.id, st.length > 0 && st.every(Boolean));
  });
}
function protoState(i) {
  const done = [defectCount(i) ? 'maengel' : 'fertig', 'ausgefüllt'];
  if (i.stand === 'fertig') return done;
  if (i.stand === 'arbeit') return ['arbeit', 'in Arbeit'];
  return panelDone(i) ? done : ['arbeit', 'in Arbeit'];
}
const protoPill = (i) => { const [c, l] = protoState(i); return `<span class="pill ${c === 'maengel' ? 'red' : c === 'fertig' ? 'green' : c === 'arbeit' ? 'attn' : ''}"${i.stand ? ` title="${'Von Hand gesetzt'}"` : ''}>${esc(l)}${i.stand ? ' ✎' : ''}</span>`; };
// Stand von Hand setzen: 'fertig', 'arbeit' oder '' (wieder automatisch)
async function setStand(id, st) {
  const inJump = !!document.querySelector('#sheet.show .stand-box');
  const i = insp?.id === id ? insp : await db.get('inspections', id); if (!i) return;
  if (st) i.stand = st; else delete i.stand;
  if (insp?.id === id) { await saveNow(); refreshChrome(); if (inJump) { const sc = document.querySelector('#sheet .sheet-inner')?.scrollTop || 0; openJump(); const n = document.querySelector('#sheet .sheet-inner'); if (n) n.scrollTop = sc; } }
  else await db.put('inspections', i);
  buzz(15);
}
// Unten in der Abschnittsleiste: Stand des ganzen Protokolls. Ein Tipp auf den Stand, der sich ohnehin ergibt,
// nimmt das Eigene zurück (wie „✓ Geprüft“ bei den Abschnitten).
function standBox(i = insp) {
  if (!i || i.vorlage) return '';
  const cur = protoState(i)[0] === 'arbeit' ? 'arbeit' : 'fertig';
  const auto = (({ stand, ...rest }) => protoState(rest)[0] === 'arbeit' ? 'arbeit' : 'fertig')(i);
  const b = (st, label) => `<button type="button" class="stand-b ${st} ${cur === st ? 'on' : ''}" data-act="setStand" data-id="${i.id}" data-st="${st === auto ? '' : st}" aria-pressed="${cur === st}">${label}</button>`;
  return `<div class="stand-box"><span class="stand-l">${'Stand'}</span><div class="stand-seg">${b('fertig', '✓ ausgefüllt')}${b('arbeit', 'in Arbeit')}</div>
    <span class="muted small">${i.stand ? 'von Hand gesetzt' : 'automatisch'}</span></div>`;
}
// Stand einer Zeile im Termin: abgehakt = fertig (rot, wenn das Protokoll Mängel hat), sonst nach dem Protokoll
function rowState(r) {
  const p = r.proto, m = p ? defectCount(p) : 0;
  if (r.doorDone) return [m ? 'maengel' : 'fertig', 'erledigt'];
  if (p && Object.values(p.answers || {}).some(a => a.s)) return ['arbeit', 'in Arbeit'];
  return ['offen', 'offen'];
}
const itemState = (i) => i?.todos ? rowState(i) : protoState(i);
// Fortschritt eines Termins: gezählt werden Türen und Tore (erledigt = wie die Zeile, bei mehreren Aufgaben das Häkchen
// der Tür), dazu Aufgaben ohne Tür („Allgemein“). Die Aufgaben einer Tür zählen nicht einzeln.
const doorDoneCount = (doors) => doors.filter(r => ['fertig', 'maengel'].includes(rowState(r)[0])).length;
// Eine Tür ohne Wartungspflicht, die nur zur Wartung im Termin ist, zählt nicht mit (hat sie z. B. eine Reparatur, schon)
const countsDoor = (r) => !(noWp(r.gate) && r.todos.every(t => t.typ === 'wartung'));
const progOf = (doors, loose) => { doors = doors.filter(countsDoor); return { n: doors.length + loose.length, d: doorDoneCount(doors) + loose.filter(t => t.done).length }; };
const doorKinds = (doors) => { const k = (x) => doors.filter(r => (TEMPLATES[r.templateId]?.kind || 'tor') === x).length; return { tore: k('tor'), tueren: k('tuer') }; };
const kindsLabel = ({ tore, tueren }) => [tueren && cnt(tueren, 'Tür', 'Türen'), tore && cnt(tore, 'Tor', 'Tore')].filter(Boolean).join(' · ');
async function newVisit(pair = null) {
  const v = ensurePairs({ id: uid(), datum: todayDE(), agName: '', pairs: [pair || { id: uid(), customerId: uid(), siteId: uid(), kunde: {}, objekt: {} }] });
  await db.put('visits', v);
  return v;
}
function openItem(i) {
  if (!i) return;
  const st = i.lastStep > 0 ? i.lastStep : 1;
  location.hash = `#/p/${i.id}/${st}`;
}
// Zu welchem Termin gehört das gerade offene Protokoll? Nur für die Bedienung (Nächstes, Zurück, Name des Kunden),
// gespeichert wird es im Protokoll nicht. Gemerkt, wenn man es aus einem Termin öffnet.
let PCTX = (() => { try { return JSON.parse(sessionStorage.getItem('pctx')) || {}; } catch { return {}; } })();
function setCtx(pid, vid) { if (!pid) return; if (vid) PCTX[pid] = vid; else delete PCTX[pid]; try { sessionStorage.setItem('pctx', JSON.stringify(PCTX)); } catch {} }
const ctxVid = (i = insp) => (i && PCTX[i.id]) || null;
// Neues Protokoll für eine Tür, mit dem Datum des Termins; „letztes Mal“ ist das jüngste davor
async function newProtoFor(gid, v = null) {
  const pre = await prefillFromGate(gid, { datum: v?.datum || todayDE() });
  const rec = await newInspection({ ...pre, agName: v?.agName || '' }, { open: false, step: 1 });
  if (v) setCtx(rec.id, v.id);
  return rec;
}
// Wartung im Termin antippen: Protokoll der Tür vom Tag des Termins öffnen, sonst zur Tür.
// Protokolle entstehen nie von selbst, nur mit „＋ Protokoll“ in der Tür (oder „Neues Protokoll anlegen“ im Menü).
async function openWartung(gid, v = visit) {
  const p = latestProtoOf((await db.all('inspections')).filter(i => i.gateId === gid), v?.datum);
  if (p && dateKey(p.datum) === dateKey(v?.datum || todayDE())) { if (v) setCtx(p.id, v.id); return openItem(p); }
  location.hash = `#/d/${gid}`;
}
// Aufgabe anlegen; eine Wartung oder Reparatur gibt es je Tür nur einmal im Termin
async function addTodo(v, { typ = 'wartung', gateId = null, pairId = null, text = '' } = {}) {
  if (gateId && typ === 'wartung') {
    const have = (await todosOf(v.id)).find(t => t.gateId === gateId && t.typ === typ);
    if (have) return have;
  }
  const t = { id: uid(), visitId: v.id, typ, gateId: gateId || null, pairId: pairId || null, text: text || '', done: false, order: nextOrder() };
  await db.put('aufgaben', t);
  return t;
}
// Abhaken: der neue Stand kommt vom Häkchen, wie man es sieht (done = true/false), nicht vom Umschalten in der Datenbank.
// So zählt ein zweites schnelles Tippen richtig, auch wenn der Bildschirm noch nicht neu gezeichnet ist.
let tickChain = Promise.resolve();
function todoTick(id, done = null) { return (tickChain = tickChain.then(() => todoTick1(id, done)).catch(e => console.warn('Abhaken', e))); }
async function todoTick1(id, done) {
  const t = await db.get('aufgaben', id); if (!t) return;
  const want = done == null ? !t.done : done;
  if (want === !!t.done) return;
  t.done = want; t.doneAt = t.done ? new Date().toISOString() : null;
  await db.put('aufgaben', t);
  buzz(15);
  if (t.done && t.gateId) {
    const g = await db.get('gates', t.gateId), n = (g?.todos || []).filter(x => !x.done).length;
    if (n) setTimeout(() => snack(L(`Abgehakt. An dieser ${gateUnit(g).noun} ${n === 1 ? 'ist noch 1 Punkt' : `sind noch ${n} Punkte`} 📌 zu prüfen offen.`, `Ticked. This ${lc(gateUnit(g).noun)} still has ${n === 1 ? '1 item' : `${n} items`} 📌 to check.`)), 50);
  }
}
// Häkchen „Tür fertig“ einer Tür mit mehreren Aufgaben: steht im Termin, ändert keine Aufgabe
async function doorTick(vid, gid, on) {
  const set = (v) => { v.doorDone = { ...(v.doorDone || {}) }; if (on) v.doorDone[gid] = new Date().toISOString(); else delete v.doorDone[gid]; };
  if (visit?.id === vid) { set(visit); await saveVisit(); }
  else { const v = await db.get('visits', vid); if (!v) return; set(v); await db.put('visits', v); }
  buzz(15);
}
// Alle Türen eines Paars (Objekt + Kunde) als Wartung in den Termin; Türen anderer Kunden am Objekt nicht,
// Türen ohne Wartungspflicht auch nicht (die kann man von Hand dazunehmen). wpSkipped: so viele wurden deshalb ausgelassen.
let wpSkipped = 0;
const wpSkipTxt = () => wpSkipped ? ' ' + L(`${wpSkipped === 1 ? '1 Tür' : `${wpSkipped} Türen / Tore`} ohne Wartungspflicht nicht hinzugefügt.`, `${wpSkipped === 1 ? '1 door' : `${wpSkipped} doors / gates`} without required maintenance not added.`) : '';
async function addDoorsOfPair(v, p) {
  wpSkipped = 0;
  if (!p?.siteId) return 0;
  const have = new Set((await todosOf(v.id)).filter(t => t.typ === 'wartung').map(t => t.gateId));
  let n = 0;
  for (const g of (await db.all('gates')).filter(g => g.siteId === p.siteId && (!g.customerId || g.customerId === p.customerId) && !have.has(g.id)).sort(byNr)) {
    if (noWp(g)) { wpSkipped++; continue; }
    await addTodo(v, { typ: 'wartung', gateId: g.id, pairId: p.id }); n++;
  }
  return n;
}
// Eine Tür ist im Termin durch eine andere ersetzt worden (z. B. als bekannte Tür übernommen): Aufgaben umhängen
async function repointTodos(fromGid, toGid) {
  if (!fromGid || !toGid || fromGid === toGid) return;
  const all = await db.all('aufgaben');
  for (const t of all.filter(x => x.gateId === fromGid)) {
    const dup = t.typ === 'wartung' && all.some(x => x.visitId === t.visitId && x.gateId === toGid && x.typ === t.typ);
    if (dup) await db.del('aufgaben', t.id); else { t.gateId = toGid; await db.put('aufgaben', t); }
  }
}
// Umstellung (v87): Protokolle gehörten früher zum Termin (visitId). Jetzt hat der Termin Aufgaben, das Protokoll gehört
// zur Tür. Jedes Protokoll im Termin wird eine Wartung für seine Tür; abgehakt ist sie, wenn das Protokoll unterschrieben
// und nicht älter als der Termin ist. Die id der Aufgabe hängt am Protokoll, damit zwei Geräte dieselbe Aufgabe anlegen.
// Läuft beim Start, nach dem Einspielen und nach „Termin empfangen“; doppelt schadet nicht.
// Umstellung (v157): Bis v156 hatte eine Tür mit nur einer Aufgabe kein eigenes Häkchen, sie war mit ihrer Aufgabe fertig.
// Jetzt hat jede Tür eines: einmal je Termin bekommen solche Türen, deren eine Aufgabe abgehakt ist, das Häkchen der Tür
// mit derselben Zeit, damit fertige Termine fertig bleiben. Danach nie wieder (v.doorMig), auch nicht nach Abwählen.
async function migrateDoorDone() {
  const todos = await db.all('aufgaben');
  for (const v of await db.all('visits')) {
    if (v.doorMig) continue;
    const by = new Map();
    for (const t of todos) if (t.visitId === v.id && t.gateId) by.set(t.gateId, [...(by.get(t.gateId) || []), t]);
    const dd = { ...(v.doorDone || {}) };
    for (const [gid, ts] of by) if (ts.length === 1 && ts[0].done && !dd[gid]) dd[gid] = ts[0].doneAt || v.updatedAt || new Date().toISOString();
    v.doorDone = dd; v.doorMig = 1;
    await db.put('visits', v);
    if (visit?.id === v.id) { visit.doorDone = dd; visit.doorMig = 1; }
  }
}
async function migrateTodos() {
  const its = await db.all('inspections');
  if (!its.some(i => 'visitId' in i || 'pairId' in i || 'nachgetragen' in i || 'fromVisit' in i)) return;
  const visits = new Map((await db.all('visits')).map(v => [v.id, ensurePairs(v)]));
  const todos = await db.all('aufgaben');
  for (const i of its) {
    const v = i.visitId && visits.get(i.visitId);
    if (v) {
      const p = pairById(v, i.pairId) || v.pairs.find(x => x.siteId === i.siteId && x.customerId === i.customerId) || v.pairs[0];
      if (!i.siteId) { i.siteId = p.siteId; i.customerId ||= p.customerId; }
      if (!i.gateId || !(await db.get('gates', i.gateId))) {
        const g = { id: uid(), siteId: i.siteId, customerId: i.customerId, templateId: i.templateId, data: doorData(i), secOn: { ...(i.secOn || {}) }, ...(i.status === 'done' ? {} : { createdFrom: i.id }) };
        await saveGate(g, { last: true }); i.gateId = g.id; if (i.status !== 'done') i.freshGate = true;
      }
      const id = 'm-' + i.id, done = i.status === 'done' && dateKey(i.datum) >= dateKey(v.datum);
      const twin = todos.find(t => t.visitId === v.id && t.gateId === i.gateId && t.typ === 'wartung');
      if (twin) { if (done && !twin.done) { twin.done = true; twin.doneAt = i.finishedAt || new Date().toISOString(); await db.put('aufgaben', twin); } }
      else if (!todos.some(t => t.id === id)) {
        const t = { id, visitId: v.id, typ: 'wartung', gateId: i.gateId, pairId: p.id, text: '', done, doneAt: done ? (i.finishedAt || null) : null, order: i.order ?? 0 };
        await db.put('aufgaben', t); todos.push(t);
      }
    }
    delete i.visitId; delete i.pairId; delete i.nachgetragen; delete i.fromVisit; delete i.order;
    await db.put('inspections', i);
  }
}

// Tür/Tor duplizieren: eine ganz normale neue Tür mit allen Daten, Notizen, offenen 📌-Einträgen und allen Protokollen
// (samt Fotos). Nichts daran ist als Kopie gekennzeichnet. Nur die Tür-Nr. zählt weiter, damit sie nicht doppelt ist.
// Tür-Nr. weiterzählen: letzte Zahl um 1 erhöhen, führende Nullen bleiben (OG1-02 → OG1-03).
// Ist die Nummer am Objekt schon vergeben, die nächste freie nehmen.
function nextNr(nr, used) {
  const m = String(nr || '').match(/^(.*?)(\d+)(\D*)$/);
  if (!m) return '';
  let n = +m[2];
  for (let i = 0; i < 500; i++) {
    n++;
    const cand = m[1] + String(n).padStart(m[2].length, '0') + m[3];
    if (!used.has(normNr(cand))) return cand;
  }
  return '';
}
// Ein Protokoll mit neuer Id kopieren, Fotos gleich mit (eigene Fotos, damit Löschen der einen Tür die andere nicht trifft)
async function cloneProto(p, patch) {
  const c = structuredClone(p);
  delete c.updatedAt; delete c.kopie; delete c.prevKopie; delete c.copiedFrom; delete c.nrNext; delete c.nrFrom;
  delete c.visitId; delete c.pairId; delete c.nachgetragen; delete c.fromVisit; delete c.order;
  Object.assign(c, { id: uid(), ...patch });
  for (const a of Object.values(c.answers || {})) {
    if (!a.photos?.length) continue;
    const ids = [];
    for (const pid of a.photos) {
      const ph = await db.get('photos', pid); if (!ph) continue;
      const np = { ...ph, id: uid(), inspectionId: c.id }; delete np.createdAt; delete np.updatedAt;
      await db.put('photos', np); ids.push(np.id);
    }
    a.photos = ids;
  }
  return c;
}
async function duplicateItem(id) {
  const src = await db.get('inspections', id);
  if (!src) return;
  const srcGate = src.gateId && await db.get('gates', src.gateId);
  // Protokoll ohne Tür (kein Objekt): nur das Protokoll kopieren
  if (!srcGate) {
    const c = await cloneProto(src, {}); delete c.createdAt;
    await db.put('inspections', c); buzz();
    location.hash = `#/p/${c.id}/0`;
    return;
  }
  return duplicateGate(srcGate.id, src.id);
}
async function duplicateGate(gateId, srcInspId = null) {
  const srcGate = await db.get('gates', gateId); if (!srcGate) return;
  const src = srcInspId ? await db.get('inspections', srcInspId) : null;
  const t = TEMPLATES[srcGate.templateId] || TEMPLATE_TORE, u = t.unit;
  const g = structuredClone(srcGate);
  for (const k of ['createdAt', 'updatedAt', 'createdFrom', 'pos', 'log', 'lastInspectionId', 'lastInspected']) delete g[k];
  g.id = uid();
  g.todos = (srcGate.todos || []).filter(x => !x.done).map(x => ({ ...x, id: uid() }));
  // Tür-Nr.: nächste freie am Objekt
  const srcNr = srcGate.data?.[u.group]?.[u.nr];
  if (u.nr && srcNr) {
    const kind = t.kind, [gates, its] = await Promise.all([db.all('gates'), db.all('inspections')]);
    const used = new Set([...gates.filter(x => x.siteId === srcGate.siteId && gateKind(x) === kind).map(x => normNr(gateUnit(x).nr)),
      ...its.filter(i => i.siteId === srcGate.siteId && TEMPLATES[i.templateId]?.kind === kind).map(i => normNr(unitOf(i).nr))].filter(Boolean));
    g.data[u.group][u.nr] = nextNr(srcNr, used);
  }
  await saveGate(g);
  // Alle Protokolle der Tür mitnehmen (Datum und Reihenfolge bleiben)
  const protos = (await db.all('inspections')).filter(p => p.gateId === srcGate.id);
  const idMap = new Map(protos.map(p => [p.id, uid()]));
  let copyOfSrc = null;
  for (const p of protos) {
    const c = await cloneProto(p, { id: idMap.get(p.id), gateId: g.id, siteId: g.siteId, customerId: g.customerId });
    if (c.prevId) c.prevId = idMap.get(c.prevId) || null;
    // Werte, die nur von der alten Tür kamen, folgen ab jetzt der neuen Tür (nur das neueste Protokoll folgt ohnehin)
    c.own ||= {}; c.gateBase ||= {};
    for (const [gid, f] of doorFields(TEMPLATES[p.templateId] || t)) {
      const v = c.header?.[gid]?.[f.key], sv = gateVal(srcGate, gid, f.key), k = ownKey(gid, f.key);
      if (!c.ownInit ? (!blank(v) && v !== sv && v !== c.gateBase[gid]?.[f.key]) : c.own[k] && v !== sv) c.own[k] = true; else delete c.own[k];
      (c.gateBase[gid] ||= {})[f.key] = gateVal(g, gid, f.key) ?? '';
    }
    c.ownInit = true;
    await db.put('inspections', c);
    if (p.id === src?.id) copyOfSrc = c;
  }
  await saveGate(g, { last: true });
  // Aus einem Termin heraus: die neue Tür kommt als Wartung in denselben Termin
  const vid = src ? ctxVid(src) : (/^#\/t\//.test(location.hash) && visit?.id), cv = vid && await db.get('visits', vid);
  if (cv) {
    const st = (await todosOf(cv.id)).find(x => x.gateId === srcGate.id);
    await addTodo(cv, { typ: 'wartung', gateId: g.id, pairId: st?.pairId || null });
    if (copyOfSrc) setCtx(copyOfSrc.id, cv.id);
  }
  buzz();
  location.hash = `#/d/${g.id}`;
  const n = protos.length;
  setTimeout(() => snack(L(`${u.noun} dupliziert${n ? ` mit ${n} ${n === 1 ? 'Protokoll' : 'Protokollen'}` : ''}.`, `${T(u.noun)} duplicated${n ? ` with ${n} report${n === 1 ? '' : 's'}` : ''}.`)), 250);
}

// ---------- Tür ↔ Tor umwandeln ----------
// Ein Element wurde als Tür angelegt und ist in Wirklichkeit ein Tor (oder umgekehrt). Felder mit gleichem Schlüssel
// (Nr., Standort, Etage, Typ, Hersteller, Fabr.-Nr., Baujahr) wechseln mit, die Nummer von Tür-Nr. zu Tor-Nr.
// Felder, die das andere Formular nicht kennt, kommen in die interne Notiz und bleiben an der Tür gemerkt (g.alt),
// damit ein Zurückwandeln sie wieder einträgt. Notiz, Punkt auf dem Plan, Etage, Kunde, Wartungspflicht, Termine,
// 📌 Zu prüfen und das Änderungsprotokoll bleiben, wie sie sind.
// Protokolle: Ältere und unterschriebene bleiben unverändert im alten Formular (so wurde geprüft und gedruckt).
// Protokolle von heute (oder noch leere) wechseln mit. Häkchen und Fotos an Prüfpunkten, die es im neuen Formular nicht
// gibt, werden im Protokoll gemerkt (i.alt) und beim Zurückwandeln wiederhergestellt; ihre Notizen kommen in die Bemerkungen.
const unitFields = (t, perInsp = false) => t.header.filter(g => g.scope === 'gate').flatMap(g => g.fields.filter(f => perInsp || !f.perInspection).map(f => [g.id, f]));
function convTarget(from, to, key, perInsp = false) {
  const k = key === from.unit.nr ? to.unit.nr : key;
  return unitFields(to, perInsp).find(([, f]) => f.key === k) || null;
}
// Werte (gate.data oder Kopf eines Protokolls) ins andere Formular: out = neue Werte, moved / lost für die Vorschau
function convData(src, from, to, perInsp = false) {
  const out = {}, moved = [], lost = [];
  for (const [gid, f] of unitFields(from, perInsp)) {
    const v = src?.[gid]?.[f.key]; if (blank(v)) continue;
    const m = convTarget(from, to, f.key, perInsp);
    if (m) { (out[m[0]] ||= {})[m[1].key] = v; moved.push({ f: m[1], v }); } else lost.push({ gid, f, v });
  }
  return { out, moved, lost };
}
const lostData = (lost) => lost.reduce((o, x) => { (o[x.gid] ||= {})[x.f.key] = x.v; return o; }, {});
// Gemerkte Werte von früher dort eintragen, wo jetzt nichts steht
function convRestore(out, saved, to, perInsp = false) {
  const back = [];
  for (const [gid, f] of unitFields(to, perInsp)) {
    const v = saved?.[gid]?.[f.key];
    if (blank(v) || !blank(out[gid]?.[f.key])) continue;
    (out[gid] ||= {})[f.key] = v; back.push({ f, v });
  }
  return back;
}
// Abschnitts-Schalter: gemerkte von früher, sonst Standard des neuen Formulars und gleiche Abschnitte wie bisher
function convSecOn(so, saved, from, to) {
  if (saved) return structuredClone(saved);
  const out = defaultSecOn(to), ids = new Set(from.sections.map(x => x.id));
  for (const x of to.sections) if (ids.has(x.id) && so?.[x.id] !== undefined) out[x.id] = so[x.id];
  return out;
}
const dropLine = (txt, line) => line && txt ? txt.replace('\n\n' + line, '').replace(line, '').trim() : (txt || '');
// Protokolle, die mitwechseln: nicht unterschrieben und von heute (oder später), oder noch ganz leer
const convMoves = (i) => !isSigned(i) && i.status !== 'done' && i.status !== 'wartet' && (dateKey(i.datum) >= dateKey(todayDE()) || !isReal(i));
const itemsOf = (t) => new Map(t.sections.flatMap(s => s.items.filter(it => it.id).map(it => [it.id, it])));

async function convertPlan(gateId) {
  const g = await db.get('gates', gateId); if (!g) return null;
  const from = TEMPLATES[g.templateId] || TEMPLATE_TORE, to = BY_KIND[from.kind === 'tuer' ? 'tor' : 'tuer'];
  const { out, moved, lost } = convData(g.data, from, to);
  const back = convRestore(out, g.alt?.[to.id]?.data, to);
  const protos = (await db.all('inspections')).filter(i => i.gateId === g.id && i.templateId === from.id);
  const conv = protos.filter(convMoves), keep = protos.filter(i => !convMoves(i));
  const toItems = itemsOf(to);
  let ticks = 0, photos = 0, notes = 0;
  for (const i of conv) for (const [id, a] of Object.entries(i.answers || {})) {
    if (toItems.has(id)) continue;
    if (a.s || (a.x !== undefined && a.x !== '' && !(Array.isArray(a.x) && !a.x.length))) ticks++;
    photos += a.photos?.length || 0; if (a.note) notes++;
  }
  const nr = out[to.unit.group]?.[to.unit.nr];
  const twins = nr ? (await db.all('gates')).filter(x => x.id !== g.id && x.siteId === g.siteId && gateKind(x) === to.kind && normNr(gateUnit(x).nr) === normNr(nr)) : [];
  return { g, from, to, out, moved, lost, back, conv, keep, ticks, photos, notes, twins, site: await db.get('sites', g.siteId) };
}

let pendingConv = null;
async function askConvert(gateId) {
  await flushReg();
  if (insp) await saveNow();
  const p = await convertPlan(gateId); if (!p) return;
  pendingConv = gateId;
  const { from, to } = p, u = gateUnit(p.g), toTor = to.kind === 'tor';
  const val = (f, v) => esc(fmtDoorVal(f.key, v, p.site));
  const li = (f, v, extra = '') => `<li><span>${esc(f.label)}</span>: <b>${val(f, v)}</b>${extra}</li>`;
  const sheet = document.getElementById('sheet');
  sheet.innerHTML = `<div class="sheet-inner conv-sheet">
    <div class="sheet-grab"></div>
    <h2 class="sheet-h">🔁 ${toTor ? 'In Tor umwandeln?' : 'In Tür umwandeln?'}</h2>
    <p><b>${u.nr ? `${esc(u.nrLabel)} ${esc(u.nr)} · ` : ''}${esc(u.standort || p.g.standort || u.noun)}</b></p>
    <div class="conv-box"><b>✓ ${L('Wird übernommen', 'Carried over')}</b>
      ${p.moved.length || p.back.length ? `<ul>${p.moved.map(x => li(x.f, x.v)).join('')}${p.back.map(x => li(x.f, x.v, ` <span class="muted small">${L('(von früher)', '(from before)')}</span>`)).join('')}</ul>` : ''}
      <p class="muted small">${L('Interne Notiz, Punkt auf dem Plan, Etage, Kunde, Wartungspflicht, Termine, „Zu prüfen“ und Änderungen bleiben.', 'Internal note, plan pin, floor, customer, maintenance duty, appointments, “To check” and the change log stay.')}</p></div>
    ${p.lost.length ? `<div class="conv-box lost"><b>⚠ ${toTor ? 'Gibt es beim Tor nicht' : 'Gibt es bei der Tür nicht'}</b>
      <ul>${p.lost.map(x => li(x.f, x.v)).join('')}</ul>
      <p class="muted small">${L('Diese Angaben kommen in die interne Notiz. Beim Zurückwandeln werden sie wieder eingetragen.', 'These details go into the internal note. Converting back fills them in again.')}</p></div>` : ''}
    ${p.conv.length || p.keep.length ? `<div class="conv-box"><b>📄 Protokolle</b><ul>
      ${p.conv.length ? `<li>${L(`${cnt(p.conv.length, 'Protokoll', 'Protokolle')} von heute ${p.conv.length === 1 ? 'wechselt' : 'wechseln'} ins ${esc(to.unit.noun)}-Formular.`, `${cnt(p.conv.length, 'Protokoll', 'Protokolle')} from today ${p.conv.length === 1 ? 'moves' : 'move'} to the ${esc(lc(to.unit.noun))} form.`)}</li>` : ''}
      ${p.ticks || p.photos ? `<li class="conv-warn">${L(`${p.ticks ? `${p.ticks} ${p.ticks === 1 ? 'Antwort' : 'Antworten'}` : ''}${p.ticks && p.photos ? ' und ' : ''}${p.photos ? cnt(p.photos, 'Foto', 'Fotos') : ''} an Prüfpunkten, die es dort nicht gibt, ${p.ticks + p.photos === 1 ? 'wird' : 'werden'} ausgeblendet und beim Zurückwandeln wiederhergestellt.`, `${p.ticks ? `${p.ticks} ${p.ticks === 1 ? 'answer' : 'answers'}` : ''}${p.ticks && p.photos ? ' and ' : ''}${p.photos ? cnt(p.photos, 'Foto', 'Fotos') : ''} on check items that do not exist there ${p.ticks + p.photos === 1 ? 'is' : 'are'} hidden and restored when converting back.`)}</li>` : ''}
      ${p.notes ? `<li>${L(`${p.notes === 1 ? 'Die Notiz an einem solchen Prüfpunkt kommt' : `Die ${p.notes} Notizen an solchen Prüfpunkten kommen`} in die Bemerkungen.`, `${p.notes === 1 ? 'The note on such a check item goes' : `The ${p.notes} notes on such check items go`} into the remarks.`)}</li>` : ''}
      ${p.keep.length ? `<li>${L(`${cnt(p.keep.length, 'älteres Protokoll', 'ältere Protokolle')} ${p.keep.length === 1 ? 'bleibt' : 'bleiben'} unverändert als ${esc(from.unit.noun)}-${p.keep.length === 1 ? 'Protokoll' : 'Protokolle'} (so wurde geprüft und gedruckt).`, `${cnt(p.keep.length, 'älteres Protokoll', 'ältere Protokolle')} ${p.keep.length === 1 ? 'stays' : 'stay'} unchanged as ${esc(lc(from.unit.noun))} ${p.keep.length === 1 ? 'report' : 'reports'} (as inspected and printed).`)}</li>` : ''}
    </ul></div>` : ''}
    ${p.twins.length ? `<p class="red small">⚠ ${L(`${esc(to.unit.nrLabel)} ${esc(p.out[to.unit.group][to.unit.nr])} gibt es an diesem Objekt schon.`, `${esc(T(to.unit.nrLabel))} ${esc(p.out[to.unit.group][to.unit.nr])} already exists at this site.`)}</p>` : ''}
    <button class="big-btn primary" data-act="convGo">🔁 ${toTor ? 'In Tor umwandeln' : 'In Tür umwandeln'}</button>
    <button class="big-btn" data-act="cancelDel">Abbrechen</button>
  </div>`;
  sheet.classList.add('show');
}

async function convertGate(gateId) {
  const p = await convertPlan(gateId); if (!p) return;
  const { g, from, to, out, lost } = p, stamp = todayDE();
  // Tür / Tor
  const saved = g.alt?.[to.id];
  g.alt = { ...(g.alt || {}) }; delete g.alt[to.id];
  let note = dropLine(g.intNote, saved?.note);
  const line = lost.length ? `${from.kind === 'tuer' ? 'Als Tür erfasst' : 'Als Tor erfasst'} (bis ${stamp}): ${lost.map(x => `${x.f.label}: ${fmtDoorVal(x.f.key, x.v, p.site)}`).join(' · ')}` : ''; // i18n-ok: gespeicherter Text der Notiz
  if (line) note = note ? `${note}\n\n${line}` : line;
  if (lost.length || g.secOn) g.alt[from.id] = { data: lostData(lost), secOn: g.secOn ? structuredClone(g.secOn) : null, note: line };
  if (!Object.keys(g.alt).length) delete g.alt;
  if (note) g.intNote = note; else delete g.intNote;
  g.secOn = convSecOn(g.secOn, saved?.secOn, from, to);
  g.data = out; g.templateId = to.id;
  g.todos = (g.todos || []).map(t => {
    const m = t.ref?.match(/^h:([^.]+)\.(.+)$/), tg = m && convTarget(from, to, m[2]);
    return tg ? { ...t, ref: `h:${tg[0]}.${tg[1].key}`, label: tg[1].label } : t;
  });
  logDoor(g, [{ field: 'Tür / Tor', from: from.unit.noun, to: to.unit.noun }], 'umgewandelt');
  // Offene Protokolle wechseln mit
  const toItems = itemsOf(to), fromItems = itemsOf(from);
  for (const i of p.conv) {
    const keepIt = await db.get('inspections', i.id); if (!keepIt) continue;
    const isav = keepIt.alt?.[to.id];
    const h = convData(keepIt.header, from, to, true);
    convRestore(h.out, isav?.header, to, true);
    const answers = {}, dropped = {}, lines = [];
    for (const [id, a] of Object.entries(keepIt.answers || {})) {
      if (toItems.has(id)) answers[id] = a;
      else { dropped[id] = a; if (a.note) lines.push(`${fromItems.get(id)?.label || id}: ${a.note}`); }
    }
    for (const [id, a] of Object.entries(isav?.answers || {})) if (toItems.has(id) && !answers[id]) answers[id] = a;
    let remarks = dropLine(keepIt.remarks, isav?.remarks);
    const add = lines.length ? `Aus dem ${from.unit.noun}-Protokoll:\n${lines.join('\n')}` : ''; // i18n-ok: Bemerkung im Protokoll (Ausdruck bleibt deutsch)
    if (add) remarks = remarks ? `${remarks}\n\n${add}` : add;
    const ids = new Set(to.sections.map(x => x.id)), checked = {};
    for (const [k, v] of Object.entries(keepIt.checked || {})) if (k === 'head' || k === 'finish' || ids.has(k)) checked[k] = v;
    const own = {};
    for (const k of Object.keys(keepIt.own || {})) { const [, key] = k.split('.'), m = convTarget(from, to, key, true); if (m) own[ownKey(m[0], m[1].key)] = true; }
    const alt = { ...(keepIt.alt || {}) }; delete alt[to.id];
    alt[from.id] = { header: lostData(h.lost), answers: dropped, secOn: keepIt.secOn || null, checked: keepIt.checked || null, remarks: add };
    Object.assign(keepIt, {
      templateId: to.id, templateVersion: to.version, alt,
      header: { kunde: keepIt.header?.kunde || {}, objekt: keepIt.header?.objekt || {}, ...Object.fromEntries(to.header.filter(x => x.scope === 'gate').map(x => [x.id, {}])), ...h.out },
      answers, remarks, checked, own, ownInit: true,
      secOn: convSecOn(keepIt.secOn, isav?.secOn, from, to),
      gateBase: gateDataFull(g), prev: null, prevId: null, prevDatum: null, prevRemarks: '', lastStep: 0,
    });
    delete keepIt.maxStep;
    if (keepIt.freshSent) keepIt.freshSent = convData(keepIt.freshSent, from, to, true).out;
    await db.put('inspections', keepIt);
  }
  await saveGate(g, { last: true });
  return p;
}
async function convertGo() {
  const id = pendingConv; pendingConv = null; closeJump();
  if (!id) return;
  if (insp) await saveNow();
  const here = insp?.id;
  const p = await convertGate(id); if (!p) return;
  // Offenes Protokoll und Türseite neu laden (sonst schriebe der alte Stand im Speicher zurück)
  if (here) { insp = null; tpl = null; }
  curDoor = null;
  buzz();
  // Ein mitgewandeltes Protokoll beginnt wieder bei den Stammdaten (die Abschnitte sind jetzt andere)
  const h = here && p.conv.some(i => i.id === here) && /^#\/p\//.test(location.hash) ? `#/p/${here}/0` : null;
  if (h && location.hash !== h) location.hash = h; else await route();
  setTimeout(() => snack(p.to.kind === 'tor' ? 'In ein Tor umgewandelt.' : 'In eine Tür umgewandelt.'), 250);
}

// ---------- Löschen ----------
// Was mitgelöscht wird: Kunde -> seine Objekte, Türen/Tore, Termine, Protokolle; Objekt -> seine Türen/Tore, Termine,
// Protokolle; Tür/Tor -> ihre Protokolle und Aufgaben; Termin (oder ein Paar daraus) -> nur seine Aufgaben, die Protokolle
// gehören zur Tür und bleiben.
let pendingDelete = null;
async function deletePlan(kind, id) {
  const [customers, sites, gates, visits, inspections, todos] = await Promise.all(['customers', 'sites', 'gates', 'visits', 'inspections', 'aufgaben'].map(x => db.all(x)));
  const p = { kind, id, customers: [], sites: [], gates: [], visits: [], inspections: [], pairRemovals: [], aufgaben: [] };
  visits.forEach(ensurePairs);
  if (kind === 'customer') {
    p.customers = [id];
    // Objekte nur mitlöschen, wenn dort keine Türen anderer Kunden sind
    p.sites = sites.filter(x => x.customerId === id && !gates.some(g => g.siteId === x.id && g.customerId && g.customerId !== id)
      && !(x.kundenIds || []).some(k => k !== id)).map(x => x.id);
  }
  if (kind === 'site') p.sites = [id];
  if (kind === 'customer' || kind === 'site') {
    const S = new Set(p.sites);
    p.gates = gates.filter(g => S.has(g.siteId) || (kind === 'customer' && g.customerId === id)).map(g => g.id);
    // Termine mit mehreren Paaren: nur die betroffenen Paare entfernen, den Termin behalten
    for (const v of visits) {
      const hit = v.pairs.filter(pr => S.has(pr.siteId) || (kind === 'customer' && pr.customerId === id));
      if (!hit.length) continue;
      if (hit.length === v.pairs.length) p.visits.push(v.id);
      else p.pairRemovals.push({ visitId: v.id, pairIds: hit.map(x => x.id) });
    }
  }
  if (kind === 'pair') {
    const [vid, pid] = id.split(':');
    const v = visits.find(x => x.id === vid);
    if (v && v.pairs.length <= 1) p.visits.push(vid); else p.pairRemovals.push({ visitId: vid, pairIds: [pid] });
    p.aufgaben = todos.filter(t => t.visitId === vid && v && pairForTodo(v, t, gates.find(g => g.id === t.gateId)).id === pid).map(t => t.id);
    p.name = v ? pairLabel(pairById(v, pid) || {}) : '';
  }
  if (kind === 'visit') p.visits = [id];
  if (kind === 'gate') { p.gates = [id]; p.inspections = inspections.filter(i => i.gateId === id).map(i => i.id); }
  if (kind === 'gates') { const G = new Set(id); p.gates = gates.filter(g => G.has(g.id)).map(g => g.id); p.inspections = inspections.filter(i => G.has(i.gateId)).map(i => i.id); }
  if (kind === 'inspection') p.inspections = [id];
  if (kind === 'todo') p.aufgaben = [id];
  if (kind === 'vdoor') { const [vid, gid] = id.split(':'); p.aufgaben = todos.filter(t => t.visitId === vid && t.gateId === gid).map(t => t.id); }
  const V = new Set(p.visits), S = new Set(p.sites);
  if (kind === 'customer' || kind === 'site') {
    const G = new Set(p.gates);
    p.inspections = inspections.filter(i => S.has(i.siteId) || G.has(i.gateId) || (kind === 'customer' && i.customerId === id)).map(i => i.id);
  }
  // Aufgaben: die der gelöschten Termine und die an gelöschten Türen; bei entfernten Paaren die Aufgaben dieser Paare
  {
    const G = new Set(p.gates), A = new Set(p.aufgaben);
    for (const t of todos) {
      if (V.has(t.visitId) || (t.gateId && G.has(t.gateId))) A.add(t.id);
      const pr = p.pairRemovals.find(x => x.visitId === t.visitId), v = pr && visits.find(x => x.id === t.visitId);
      if (pr && v && pr.pairIds.includes(pairForTodo(v, t, gates.find(g => g.id === t.gateId))?.id)) A.add(t.id);
    }
    p.aufgaben = [...A];
  }
  // Ein einzelnes Protokoll löschen entfernt nur das Protokoll, nie seine Tür: die Tür bleibt im Register
  // (runDelete löst nur ihre Bindung an das Protokoll). Nur eine völlig leere Tür, die mit diesem Protokoll angelegt
  // wurde und sonst nichts hat, verschwindet mit ihm.
  const I = new Set(p.inspections);
  for (const g of gates) if (g.createdFrom && I.has(g.createdFrom) && !p.gates.includes(g.id) && !inspections.some(i => i.gateId === g.id && !I.has(i.id))
    && (kind !== 'inspection' || gateIsEmpty(g))) {
    p.gates.push(g.id);
    for (const t of todos) if (t.gateId === g.id && !p.aufgaben.includes(t.id)) p.aufgaben.push(t.id);
  }
  if (kind === 'pair') return p;
  p.name = kind === 'customer' ? customers.find(x => x.id === id)?.name
    : kind === 'site' ? [sites.find(x => x.id === id)?.name, sites.find(x => x.id === id)?.strasse].filter(Boolean).join(', ')
    : kind === 'visit' ? visitTitle(visits.find(x => x.id === id) || {})
    : kind === 'gate' ? (gates.find(x => x.id === id)?.standort || gates.find(x => x.id === id)?.label)
    : kind === 'gates' ? cnt(p.gates.length, 'Tür / Tor', 'Türen und Tore')
    : kind === 'vdoor' ? (() => { const g = gates.find(x => x.id === id.split(':')[1]); return g ? gateUnit(g).standort || g.standort || gateUnit(g).noun : ''; })()
    : kind === 'todo' ? (todos.find(x => x.id === id)?.text || TYPEN[todos.find(x => x.id === id)?.typ] || 'Aufgabe')
    : unitOf(inspections.find(x => x.id === id) || {}).standort;
  return p;
}
// Tür ohne jede Angabe (keine Daten, kein Etagenplatz, kein Verlauf): bleibt nicht als leerer Eintrag zurück
function gateIsEmpty(g) {
  return !g.etageId && !g.pos && !(g.log || []).length && !Object.values(g.data || {}).some(sec => Object.values(sec || {}).some(x => !blank(x)));
}
async function runDelete(p) {
  if (!p) return;
  const I = new Set(p.inspections);
  // Protokoll gelöscht: auf der Türseite bleiben, wenn man von dort kommt (oder dort gelöscht hat); sonst zurück in den Termin
  const doorHere = (h) => { const m = /^#\/d\/([^/]+)/.exec(h || ''); return m && !p.gates.includes(m[1]) ? `#/d/${m[1]}` : null; };
  if (p.kind === 'inspection' && doorHere(location.hash)) p.backTo = doorHere(location.hash);
  if (insp && I.has(insp.id)) {
    if (!p.backTo) { const cv = ctxVid(), door = insp.gateId && `#/d/${insp.gateId}`, fromDoor = door && (doorHere(lastOutside) === door); p.backTo = fromDoor ? `#/d/${insp.gateId}` : cv && !p.visits.includes(cv) ? `#/t/${cv}` : insp.gateId && !p.gates.includes(insp.gateId) ? `#/d/${insp.gateId}` : '#/'; }
    clearTimeout(saveTimer); insp = null; tpl = null;
  }
  if (p.kind === 'gate' && curDoor?.id === p.id) { p.backTo = listBack && !/^#\/d\//.test(listBack) ? listBack : `#/o/${curDoor.siteId}`; curDoor = null; }
  const S = new Set(p.sites || []);
  // Angehängte Dateien gelöschter Termine, Kunden und Objekte
  const F = new Set(['visits', 'sites', 'customers'].flatMap(st => (p[st] || []).map(id => `${st}:${id}`)));
  const photos = (await db.all('photos')).filter(ph => I.has(ph.inspectionId) || S.has(ph.planSite) || F.has(ph.fileOf));
  for (const ph of photos) await db.del('photos', ph.id);
  for (const id of p.inspections) await db.del('inspections', id);
  for (const id of p.aufgaben || []) await db.del('aufgaben', id);
  for (const store of ['visits', 'gates', 'sites', 'customers']) for (const id of p[store]) await db.del(store, id);
  // Türen, die mit einem der gelöschten Protokolle angelegt wurden und bleiben: ab jetzt eigenständig
  if (I.size) for (const g of await db.all('gates')) if ((g.createdFrom && I.has(g.createdFrom)) || I.has(g.lastInspectionId)) {
    delete g.createdFrom; await saveGate(g, { last: true });
  }
  for (const pr of p.pairRemovals || []) {
    const v = await db.get('visits', pr.visitId); if (!v) continue;
    ensurePairs(v); v.pairs = v.pairs.filter(x => !pr.pairIds.includes(x.id));
    if (!v.pairs.length) { await db.del('visits', v.id); continue; }
    delete v.editPair; if (v.filter !== 'all') delete v.filter; ensurePairs(v);
    Object.assign(v, { customerId: v.pairs[0].customerId, siteId: v.pairs[0].siteId, kunde: v.pairs[0].kunde, objekt: v.pairs[0].objekt });
    await db.put('visits', v);
    if (visit?.id === v.id) visit = v;
  }
  if (visit && p.visits.includes(visit.id)) visit = null;
  if (p.kind === 'gates') selDoors = new Set();
}
function rerenderAfterDelete(p) {
  const h = location.hash;
  if (p?.backTo) return p.backTo === h ? route() : (location.hash = p.backTo);
  if (/^#\/t\//.test(h) && !visit) return (location.hash = '#/');
  if (/^#\/t\/.+\/edit/.test(h)) return renderVisitEdit();
  if (/^#\/t\//.test(h)) return renderVisit();
  return route();
}
async function askDelete(kind, id) {
  const p = await deletePlan(kind, id);
  pendingDelete = p;
  const noun = { customer: 'Kunde', site: 'Objekt', visit: 'Termin', gate: 'Tür / Tor', gates: 'Türen und Tore', inspection: 'Protokoll', pair: 'Paar', todo: 'Aufgabe', vdoor: 'Aus dem Termin' }[kind];
  const n = (k, one, many) => p[k].length ? cnt(p[k].length, one, many) : '';
  const also = [n('sites', 'Objekt', 'Objekte'), n('gates', 'Tür / Tor', 'Türen und Tore'), n('visits', 'Termin', 'Termine'), n('inspections', 'Protokoll', 'Protokolle')]
    .filter((x, i) => x && !(kind === 'site' && i === 0)).filter(x => !(kind === 'gate') && !(kind === 'inspection'));
  const note = kind === 'pair' ? L(`${p.aufgaben.length ? `Dabei werden auch ${n('aufgaben', 'Aufgabe', 'Aufgaben')} aus dem Termin gelöscht. ` : ''}Kunde, Objekt und die Protokolle der Türen bleiben gespeichert.`, `${p.aufgaben.length ? `This also deletes ${n('aufgaben', 'Aufgabe', 'Aufgaben')} from the appointment. ` : ''}Customer, site and the door reports stay saved.`)
    : kind === 'visit' ? L(`${p.aufgaben.length ? `Dabei werden seine ${n('aufgaben', 'Aufgabe', 'Aufgaben')} gelöscht. ` : ''}Die Protokolle gehören zu den Türen und bleiben erhalten.`, `${p.aufgaben.length ? `Its ${n('aufgaben', 'Aufgabe', 'Aufgaben')} are deleted too. ` : ''}The reports belong to the doors and are kept.`)
    : kind === 'gate' ? L(`Sie verschwindet aus dem Register und wird nicht mehr vorgeschlagen.${p.inspections.length ? ` Ihre ${n('inspections', 'Protokoll', 'Protokolle')} werden mitgelöscht.` : ''}${p.aufgaben.length ? ` Sie verschwindet aus ${p.aufgaben.length === 1 ? '1 Aufgabe' : p.aufgaben.length + ' Aufgaben'} in Terminen.` : ''}`, `It disappears from the register and is no longer suggested.${p.inspections.length ? ` Its ${n('inspections', 'Protokoll', 'Protokolle')} are deleted too.` : ''}${p.aufgaben.length ? ` It is removed from ${n('aufgaben', 'Aufgabe', 'Aufgaben')} in appointments.` : ''}`)
    : kind === 'gates' ? L(`Sie verschwinden aus dem Register.${p.inspections.length ? ` Ihre ${n('inspections', 'Protokoll', 'Protokolle')} werden mitgelöscht.` : ''}${p.aufgaben.length ? ` Sie verschwinden aus ${n('aufgaben', 'Aufgabe', 'Aufgaben')} in Terminen.` : ''}`, `They disappear from the register.${p.inspections.length ? ` Their ${n('inspections', 'Protokoll', 'Protokolle')} are deleted too.` : ''}${p.aufgaben.length ? ` They are removed from ${n('aufgaben', 'Aufgabe', 'Aufgaben')} in appointments.` : ''}`)
    : kind === 'todo' || kind === 'vdoor' ? L(`${kind === 'vdoor' ? `${n('aufgaben', 'Aufgabe', 'Aufgaben')} dieser Tür im Termin. ` : ''}Die Tür und ihre Protokolle bleiben erhalten.`, `${kind === 'vdoor' ? `${n('aufgaben', 'Aufgabe', 'Aufgaben')} of this door in the appointment. ` : ''}The door and its reports are kept.`)
    : also.length ? L(`Dabei wird auch gelöscht: ${also.join(', ')}.`, `This also deletes: ${also.join(', ')}.`) : '';
  const sheet = document.getElementById('sheet');
  sheet.innerHTML = `<div class="sheet-inner">
    <div class="sheet-grab"></div>
    <h2 class="sheet-h">${kind === 'vdoor' ? 'Aus dem Termin entfernen?' : L(`${esc(noun)} löschen?`, `Delete ${esc(lc(noun))}?`)}</h2>
    <p><b>${esc(p.name || noun)}</b></p>
    ${note ? `<p class="muted">${esc(note)}</p>` : ''}
    <p class="muted small">Das lässt sich nicht rückgängig machen.</p>
    <button class="big-btn danger solid" data-act="confirmDel">🗑 Endgültig löschen</button>
    <button class="big-btn" data-act="cancelDel">Abbrechen</button>
  </div>`;
  sheet.classList.add('show');
}

// ---------- Zusammenführen ----------
// Zwei Objekte (oder zwei Kunden) sind in Wirklichkeit dasselbe: alles, was am aufgelösten Eintrag hängt, wechselt zum
// bleibenden. Objekt: Türen/Tore, Termine, Protokolle, Etagen und Pläne. Kunde: Objekte, Türen/Tore, Termine, Protokolle.
// Unterschriebene Protokolle behalten ihre Kopfdaten (so wie sie unterschrieben wurden), offene bekommen die neuen.
// Der bleibende Eintrag merkt sich die alte id (mergedFrom). Kommt sie über „Termin empfangen“ oder eine Sicherung
// wieder herein, wird sie gleich wieder umgehängt (reconcileMerges).
const MERGE_META = new Set(['id', 'createdAt', 'updatedAt', 'customerId', 'kundenIds', 'etagen', 'intNote', 'files', 'filesDel', 'log', 'mergedFrom', 'etageAlias']);
const MERGE_EXTRA = { ansprech: 'Ansprechpartner', tel: 'Telefon', email: 'E-Mail' };
const mergeLabel = (kind, r) => kind === 'site' ? sname(r) : (r?.name || 'Kunde ohne Namen');
const canonStr = (o) => JSON.stringify(Object.entries(o || {}).filter(([, v]) => v != null && v !== '').sort());
const mergeSnap = (r) => Object.fromEntries(Object.entries(r || {}).filter(([k]) => !MERGE_META.has(k)));
// Felder, die im Fenster zur Wahl stehen (beide Seiten gefüllt und verschieden)
function mergeDiffs(kind, a, b) {
  const tf = TEMPLATE_TORE.header.find(x => x.id === (kind === 'site' ? 'objekt' : 'kunde')).fields;
  const keys = uniq([...tf.map(f => f.key), ...Object.keys(MERGE_EXTRA)]);
  return keys.map(k => ({ key: k, label: tf.find(f => f.key === k)?.label || MERGE_EXTRA[k], a: String(a[k] ?? '').trim(), b: String(b[k] ?? '').trim() }))
    .filter(f => f.a && f.b && normTxt(f.a) !== normTxt(f.b));
}
// Etagen von D zu K: gleichnamige Etagen werden eine (der Plan kommt mit, wenn K dort noch keinen hat).
// Haben beide einen Plan, bleiben es zwei Etagen, die von D heißt dann „EG (Objektname)“.
function mergeFloors(K, D) {
  const norm = (n) => normTxt(n).replace(/[\s.]/g, '');
  const fl = floorsOf(K), alias = {};
  for (const f of floorsOf(D)) {
    const same = fl.find(x => norm(x.name) === norm(f.name));
    if (same && !(same.map && f.map)) { alias[f.id] = same.id; if (!same.map && f.map) same.map = f.map; continue; }
    const nf = { ...f, name: same ? `${f.name} (${sname(D)})` : f.name }, r = floorRank(f.name);
    const at = r == null ? -1 : fl.findIndex(x => (floorRank(x.name) ?? Infinity) > r);
    at < 0 ? fl.push(nf) : fl.splice(at, 0, nf);
  }
  fl.forEach((x, k) => { x.order = k; });
  K.etagen = fl;
  return alias;
}
// Was wechselt beim Zusammenführen? (für die Zusammenfassung vor dem Bestätigen)
function mergeCount(kind, id, R) {
  const key = kind === 'site' ? 'siteId' : 'customerId', st = R.sById.get(id);
  return {
    sites: kind === 'customer' ? R.sites.filter(s => s.customerId === id || (s.kundenIds || []).includes(id)).length : 0,
    gates: R.gates.filter(g => g[key] === id).length,
    visits: R.visits.filter(v => pairsOf(v).some(p => p[key] === id) || v[key] === id).length,
    inspections: R.inspections.filter(i => i[key] === id).length,
    floors: kind === 'site' ? floorsOf(st).length : 0,
    plans: kind === 'site' ? floorsOf(st).filter(f => f.map).length : 0,
  };
}
const countText = (c) => [
  c.sites && cnt(c.sites, 'Objekt', 'Objekte'), c.gates && nDoors(c.gates),
  c.visits && cnt(c.visits, 'Termin', 'Termine'), c.inspections && cnt(c.inspections, 'Protokoll', 'Protokolle'),
  c.floors && cnt(c.floors, 'Etage', 'Etagen'), c.plans && cnt(c.plans, 'Plan', 'Pläne')].filter(Boolean).join(', ');

// Das eigentliche Umhängen. picks: gewählte Feldwerte für den bleibenden Eintrag (oder null).
// Läuft auch ohne D (D schon gelöscht, nur noch Verweise darauf übrig).
async function mergeRecords(kind, keepId, dropId, picks = null) {
  if (!keepId || !dropId || keepId === dropId) return;
  const isSite = kind === 'site', store = isSite ? 'sites' : 'customers', key = isSite ? 'siteId' : 'customerId', head = isSite ? 'objekt' : 'kunde';
  const K = await db.get(store, keepId); if (!K) return;
  const D = await db.get(store, dropId);
  const fromName = D ? mergeLabel(kind, D) : 'früherer Eintrag';
  if (D) {
    for (const [k, v] of Object.entries(D)) if (!MERGE_META.has(k) && (K[k] == null || K[k] === '')) K[k] = v;
    if (picks) Object.assign(K, picks);
    if (D.intNote && D.intNote !== K.intNote) K.intNote = [K.intNote, D.intNote].filter(Boolean).join('\n\n');
    // Angehängte Dateien wandern mit
    const dF = liveFiles(D).filter(f => !(K.files || []).some(x => x.id === f.id));
    if (dF.length) {
      K.files = [...(K.files || []), ...dF];
      for (const f of dF) { const ph = await db.get('photos', f.id); if (ph) { ph.fileOf = `${store}:${keepId}`; await db.put('photos', ph); } }
    }
    if (isSite) {
      K.customerId ||= D.customerId;
      K.kundenIds = uniq([...(K.kundenIds || []), ...(D.kundenIds || []), D.customerId]);
      const alias = mergeFloors(K, D), ea = { ...(K.etageAlias || {}), ...alias };
      for (const [o, n] of Object.entries(D.etageAlias || {})) ea[o] = alias[n] || n;
      if (Object.keys(ea).length) K.etageAlias = ea;
    }
  }
  K.mergedFrom = uniq([...(K.mergedFrom || []), dropId, ...(D?.mergedFrom || [])]).filter(x => x !== keepId);
  await db.put(store, K);
  const toName = mergeLabel(kind, K), snap = mergeSnap(K);
  const E = (id) => (isSite && id && K.etageAlias?.[id]) || id;
  const src = isSite ? 'Objekte zusammengeführt' : 'Kunden zusammengeführt';

  for (const g of await db.all('gates')) {
    let ch = false;
    if (g[key] === dropId) { logDoor(g, [{ field: isSite ? 'Objekt' : 'Kunde', from: fromName, to: toName }], src); g[key] = keepId; ch = true; }
    if (isSite && g.siteId === keepId) {
      if (g.etageId && E(g.etageId) !== g.etageId) { g.etageId = E(g.etageId); ch = true; }
      if (g.pos?.etageId && E(g.pos.etageId) !== g.pos.etageId) { g.pos = { ...g.pos, etageId: E(g.pos.etageId) }; ch = true; }
    }
    if (ch) await db.put('gates', g);
  }
  if (!isSite) for (const s of await db.all('sites')) {
    if (s.customerId !== dropId && !(s.kundenIds || []).includes(dropId)) continue;
    if (s.customerId === dropId) s.customerId = keepId;
    if (s.kundenIds) s.kundenIds = uniq(s.kundenIds.map(k => k === dropId ? keepId : k));
    await db.put('sites', s);
  }
  const its = await db.all('inspections');
  for (const i of its) {
    let ch = false;
    if (i[key] === dropId) { i[key] = keepId; ch = true; }
    // Offene Protokolle zeigen die (evtl. ergänzten) Angaben des bleibenden Eintrags
    if (i[key] === keepId && dateKey(i.datum) >= dateKey(todayDE()) && D && canonStr(i.header?.[head]) !== canonStr(snap)) { i.header ||= {}; i.header[head] = structuredClone(snap); ch = true; }
    if (isSite && i.siteId === keepId && i.etageId && E(i.etageId) !== i.etageId) { i.etageId = E(i.etageId); ch = true; }
    if (ch) await db.put('inspections', i);
  }
  for (const v of await db.all('visits')) {
    if (!(v.pairs || []).some(p => p[key] === dropId || (D && p[key] === keepId && canonStr(p[head]) !== canonStr(snap))) && v[key] !== dropId) continue;
    ensurePairs(v);
    v.pairs.forEach(p => { if (p[key] === dropId) p[key] = keepId; if (p[key] === keepId) p[head] = structuredClone(snap); });
    // Wurden dadurch zwei Paare gleich (gleicher Kunde, gleiches Objekt), werden sie eins
    const seen = new Map(), repl = {};
    v.pairs = v.pairs.filter(p => { const k = `${p.customerId}|${p.siteId}`; if (seen.has(k)) { repl[p.id] = seen.get(k); return false; } seen.set(k, p.id); return true; });
    if (Object.keys(repl).length) for (const t of await db.all('aufgaben')) if (t.visitId === v.id && repl[t.pairId]) { t.pairId = repl[t.pairId]; await db.put('aufgaben', t); }
    ensurePairs(v);
    Object.assign(v, { customerId: v.pairs[0].customerId, siteId: v.pairs[0].siteId, kunde: v.pairs[0].kunde, objekt: v.pairs[0].objekt });
    await db.put('visits', v);
  }
  if (isSite) for (const ph of await db.all('photos')) {
    if (ph.planSite !== dropId && !(ph.planSite === keepId && ph.planEtage && E(ph.planEtage) !== ph.planEtage)) continue;
    ph.planSite = keepId; if (ph.planEtage) ph.planEtage = E(ph.planEtage);
    await db.putRaw('photos', ph);
  }
  if (D) await db.del(store, dropId);
}
// Nach „Termin empfangen“ / „Sicherung einspielen“: alte, schon zusammengeführte Einträge wieder umhängen.
// snap: die zusammengeführten Einträge von vor dem Einspielen (falls eine ältere Fassung darübergeschrieben wurde).
async function mergeMemory() {
  const out = [];
  for (const store of ['customers', 'sites']) for (const r of await db.all(store)) if (r.mergedFrom?.length) out.push([store, r]);
  return out;
}
async function reconcileMerges(snap = []) {
  for (const [store, old] of snap) {
    const cur = await db.get(store, old.id); if (!cur) continue;
    if (old.mergedFrom.every(x => (cur.mergedFrom || []).includes(x))) continue;
    cur.mergedFrom = uniq([...(cur.mergedFrom || []), ...old.mergedFrom]);
    if (store === 'sites') {
      if (old.etageAlias) cur.etageAlias = { ...old.etageAlias, ...(cur.etageAlias || {}) };
      const have = new Set((cur.etagen || []).map(f => f.id));
      cur.etagen = [...(cur.etagen || []), ...(old.etagen || []).filter(f => !have.has(f.id))];
    }
    await db.put(store, cur);
  }
  const R = await regData();
  if (!R.sites.some(s => s.mergedFrom?.length) && !R.custs.some(c => c.mergedFrom?.length)) return;
  const planSites = new Set((await db.all('photos')).map(ph => ph.planSite).filter(Boolean));
  const used = (key, id) => R.gates.some(g => g[key] === id) || R.inspections.some(i => i[key] === id) || R.visits.some(v => v[key] === id || (v.pairs || []).some(p => p[key] === id))
    || (key === 'customerId' ? R.sites.some(s => s.customerId === id || (s.kundenIds || []).includes(id)) : planSites.has(id));
  for (const [kind, list, by, key] of [['site', R.sites, R.sById, 'siteId'], ['customer', R.custs, R.cById, 'customerId']])
    for (const K of list) for (const old of K.mergedFrom || []) if (by.has(old) || used(key, old)) await mergeRecords(kind, K.id, old);
}

// Fenster: 1. den anderen Eintrag suchen, 2. wählen, was bleibt, 3. bestätigen
let mg = null;
async function openMerge(kind, id) {
  await flushReg(); await ckChain;
  const R = await regData();
  const me = kind === 'site' ? R.sById.get(id) : R.cById.get(id); if (!me) return;
  mg = { kind, a: id, b: null, R };
  const noun = kind === 'site' ? 'Objekt' : 'Kunde';
  const sheet = document.getElementById('sheet');
  sheet.innerHTML = `<div class="sheet-inner">
    <div class="sheet-grab"></div>
    <h2 class="sheet-h">${L(`${noun} zusammenführen`, `Merge ${lc(noun)}`)}</h2>
    <p class="muted small">${L(`${kind === 'site' ? 'Welches andere Objekt ist dasselbe wie' : 'Welcher andere Kunde ist derselbe wie'} <b>${esc(mergeLabel(kind, me))}</b>? Im nächsten Schritt wählen Sie, welcher Eintrag bleibt.`, `Which other ${kind === 'site' ? 'site' : 'customer'} is the same as <b>${esc(mergeLabel(kind, me))}</b>? In the next step you choose which entry stays.`)}</p>
    <input class="field" id="mgSearch" placeholder="${kind === 'site' ? 'Objekt suchen: Name, Straße, Ort …' : 'Kunde suchen: Name, Ort …'}" autocomplete="off">
    <div id="mgList" class="kp-list"></div>
    <button class="big-btn" data-act="cancelDel">Abbrechen</button>
  </div>`;
  sheet.classList.add('show');
  drawMg('');
  setTimeout(() => document.getElementById('mgSearch')?.focus(), 50);
}
function drawMg(q) {
  const box = document.getElementById('mgList'); if (!box || !mg) return;
  const { kind, R, a } = mg, me = kind === 'site' ? R.sById.get(a) : R.cById.get(a);
  const parts = (r) => kind === 'site' ? [r.name, r.strasse, r.plzOrt, ...kundenAt(r, R.gates).map(k => R.cById.get(k)?.name)] : [r.name, r.zusatz, r.strasse, r.plzOrt];
  const pool = (kind === 'site' ? R.sites.filter(s => hasName(s) || R.gates.some(g => g.siteId === s.id)) : R.custs.filter(c => c.name || R.gates.some(g => g.customerId === c.id))).filter(r => r.id !== a);
  // Ohne Suchtext zuerst die, deren Name ähnlich klingt
  const first = normTxt((me.name || me.strasse || '').split(/[\s,]+/)[0] || '');
  const hits = (q.trim() ? pool.filter(r => txtHit(q, parts(r))) : pool)
    .sort((x, y) => (q.trim() ? 0 : (normTxt(parts(y).join(' ')).includes(first) && first.length > 2) - (normTxt(parts(x).join(' ')).includes(first) && first.length > 2)) || mergeLabel(kind, x).localeCompare(mergeLabel(kind, y), 'de'))
    .slice(0, 12);
  box.innerHTML = hits.map(r => `<button class="list-row" data-act="mgPick" data-id="${r.id}"><span><strong>${esc(mergeLabel(kind, r))}</strong><br>
      <span class="muted small">${esc([kind === 'site' ? r.plzOrt : [r.strasse, r.plzOrt].filter(Boolean).join(', '), countText(mergeCount(kind, r.id, R))].filter(Boolean).join(' · '))}</span></span><span class="chev">›</span></button>`).join('')
    || `<p class="muted small">${q.trim() ? 'Nichts gefunden.' : 'Es gibt keinen anderen Eintrag.'}</p>`;
}
function mgPick(bid) {
  const { kind, R, a } = mg, by = kind === 'site' ? R.sById : R.cById;
  mg.b = bid; mg.keep = 'a'; mg.picks = {};
  // Vorschlag: es bleibt der Eintrag, an dem mehr hängt
  const ca = mergeCount(kind, a, R), cb = mergeCount(kind, bid, R), w = (c) => c.gates * 3 + c.inspections + c.visits + c.sites * 2 + c.floors;
  if (w(cb) > w(ca)) mg.keep = 'b';
  mg.diffs = mergeDiffs(kind, by.get(a), by.get(bid));
  mg.diffs.forEach(f => { mg.picks[f.key] = mg.keep; });
  drawMergeSheet();
}
function drawMergeSheet() {
  const { kind, R, a, b, keep, picks, diffs } = mg, by = kind === 'site' ? R.sById : R.cById;
  const A = by.get(a), B = by.get(b), noun = kind === 'site' ? 'Objekt' : 'Kunde';
  const K = keep === 'a' ? A : B, D = keep === 'a' ? B : A, cD = mergeCount(kind, D.id, R);
  const opt = (side, r) => { const c = mergeCount(kind, r.id, R); return `<button class="mg-opt ${keep === side ? 'on' : ''}" data-act="mgKeep" data-v="${side}">
      <span class="mg-tag">${keep === side ? '✓ bleibt' : 'wird aufgelöst'}</span><strong>${esc(mergeLabel(kind, r))}</strong>
      <span class="muted small">${esc([kind === 'site' ? r.plzOrt : [r.strasse, r.plzOrt].filter(Boolean).join(', '), countText(c) || 'nichts zugeordnet'].filter(Boolean).join(' · '))}</span></button>`; };
  const fill = (kind === 'site' ? TEMPLATE_TORE.header.find(x => x.id === 'objekt') : TEMPLATE_TORE.header.find(x => x.id === 'kunde')).fields
    .filter(f => !String(K[f.key] ?? '').trim() && String(D[f.key] ?? '').trim()).map(f => f.label);
  const fRow = (f) => `<div class="mg-field"><span class="lbl">${esc(f.label)}</span><div class="mg-vals">
      ${['a', 'b'].map(s => `<button class="chip ${picks[f.key] === s ? 'on' : ''}" data-act="mgField" data-k="${f.key}" data-v="${s}">${esc(f[s])}</button>`).join('')}</div></div>`;
  const sheet = document.getElementById('sheet');
  sheet.innerHTML = `<div class="sheet-inner">
    <div class="sheet-grab"></div>
    <h2 class="sheet-h">${L(`${noun} zusammenführen`, `Merge ${lc(noun)}`)}</h2>
    <p class="lbl">Welcher Eintrag bleibt?</p>
    <div class="mg-opts">${opt('a', A)}${opt('b', B)}</div>
    ${diffs.length ? `<p class="lbl">Wo die Angaben verschieden sind: welche gilt?</p>${diffs.map(fRow).join('')}` : ''}
    ${fill.length ? `<p class="muted small">${L('Beim bleibenden Eintrag leer, daher übernommen', 'Empty in the remaining entry, so taken over')}: ${esc(fill.map(x => T(x)).join(', '))}.</p>` : ''}
    <div class="mg-sum">
      <p>${L(`<b>„${esc(mergeLabel(kind, D))}“</b> wird aufgelöst.${countText(cD) ? ` Zu „${esc(mergeLabel(kind, K))}“ wechseln: ${esc(countText(cD))}.` : ''}`, `<b>“${esc(mergeLabel(kind, D))}”</b> is merged away.${countText(cD) ? ` Moving to “${esc(mergeLabel(kind, K))}”: ${esc(countText(cD))}.` : ''}`)}</p>
      ${kind === 'site' && cD.floors ? '<p class="muted small">Gleichnamige Etagen werden eine. Haben beide Objekte für dieselbe Etage einen Plan, bleiben beide Etagen erhalten.</p>' : ''}
      <p class="muted small">Jede betroffene Tür und jedes Tor bekommt einen Eintrag im Änderungsprotokoll. Unterschriebene Protokolle bleiben, wie sie unterschrieben wurden.</p>
    </div>
    <p class="muted small">Das lässt sich nicht rückgängig machen.</p>
    <button class="big-btn danger solid" data-act="mgGo">⇆ Jetzt zusammenführen</button>
    <button class="big-btn" data-act="mgBack">‹ Anderen Eintrag wählen</button>
    <button class="big-btn" data-act="cancelDel">Abbrechen</button>
  </div>`;
}
async function mgGo() {
  const { kind, a, b, keep, picks, diffs } = mg; mg = null;
  closeJump();
  const keepId = keep === 'a' ? a : b, dropId = keep === 'a' ? b : a;
  const values = Object.fromEntries(diffs.map(f => [f.key, f[picks[f.key]]]));
  if (insp) await saveNow();
  if (visit) await saveVisit();
  await mergeRecords(kind, keepId, dropId, values);
  if (insp) insp = await db.get('inspections', insp.id) || null;
  if (visit) visit = ensurePairs(await db.get('visits', visit.id)) || null;
  curDoor = null;
  buzz([20, 40, 20]);
  const h = kind === 'site' ? `#/o/${keepId}` : `#/k/${keepId}`;
  if (location.hash === h) await route(); else location.hash = h;
  setTimeout(() => snack('Zusammengeführt.'), 250);
}

// ⋯-Menü: Aktionen direkt dort, wo Termin, Kunde, Objekt oder Tür/Tor angezeigt wird
async function openMenu(forWhat, id) {
  const del = (kind, kid, label) => `<button class="big-btn danger-row" data-act="askDel" data-kind="${kind}" data-id="${kid}">🗑 ${esc(label)}</button>`;
  const go = (href, label) => `<a class="big-btn lk" href="${href}" data-act="menuGo" data-href="${href}">${label}</a>`;
  const btn = (act, kid, label) => `<button class="big-btn" data-act="${act}" data-id="${kid}">${label}</button>`;
  let title = '', rows = [];
  if (forWhat === 'visit' || forWhat === 'kunde' || forWhat === 'objekt') {
    const v = ensurePairs(await db.get('visits', id)); if (!v) return;
    const P = forWhat === 'visit' && v.pairs.length > 1 ? null : editPair(v);
    const kName = P?.kunde?.name || 'Kunde', oName = [P?.objekt?.name, P?.objekt?.strasse].filter(Boolean).join(', ') || 'Objekt';
    const removePair = v.pairs.length > 1 && P ? [del('pair', `${v.id}:${P.id}`, `Paar aus Termin entfernen: ${pairLabel(P)}`)] : [];
    if (forWhat === 'visit') {
      title = visitTitle(v);
      rows = [go(`#/t/${v.id}/edit`, '✎ Termin bearbeiten'), btn('addPair', v.id, '＋ Paar (weiterer Kunde / weiteres Objekt)'), btn('vTodoNew', v.id, '＋ Aufgabe (Reparatur, Sonstiges)'), btn('signAllAsk', v.id, '✍ Protokolle als „Auf Papier unterschrieben“ markieren'), go(`#/druck-t/${v.id}`, '🖨 Protokolle drucken'), btn('sendVisit', v.id, '📤 Termin senden (an Handy / Laptop)'), del('visit', v.id, 'Termin löschen'),
        ...(P ? [del('site', P.siteId, `Objekt löschen: ${oName}`), del('customer', P.customerId, `Kunde löschen: ${kName}`)] : [])];
    } else if (forWhat === 'kunde') { title = kName; rows = [...removePair, del('customer', P.customerId, 'Kunde löschen')]; }
    else { title = oName; rows = [...removePair, del('site', P.siteId, 'Objekt löschen')]; }
  } else if (forWhat === 'site') {
    const st = await db.get('sites', id); if (!st) return;
    const c = st.customerId && await db.get('customers', st.customerId);
    title = [st.name, st.strasse].filter(Boolean).join(', ') || 'Objekt';
    rows = [...(/^#\/o\//.test(location.hash) ? [] : [btn('openSite', st.id, '🏢 Objekt öffnen')]), btn('mergeSite', st.id, '⇆ Mit anderem Objekt zusammenführen'), del('site', st.id, 'Objekt löschen')];
  } else if (forWhat === 'customer') {
    const c = await db.get('customers', id); if (!c) return;
    title = c.name || 'Kunde';
    rows = [...(/^#\/k\//.test(location.hash) ? [] : [go(`#/k/${c.id}`, '👤 Kunde öffnen')]), btn('newSiteFor', c.id, '＋ Objekt für diesen Kunden'), btn('mergeCustomer', c.id, '⇆ Mit anderem Kunden zusammenführen'), del('customer', c.id, 'Kunde löschen')];
  } else if (forWhat === 'gate') {
    const g = await db.get('gates', id); if (!g) return;
    title = g.standort || g.label || 'Tür / Tor';
    const gst = await db.get('sites', g.siteId);
    rows = [...(/^#\/d\//.test(location.hash) ? [] : [go(`#/d/${g.id}`, '🚪 Öffnen')]), ...(floorsOf(gst).some(f => f.map) ? [btn('planFor', g.id, `📍 ${g.pos ? 'Auf dem Plan zeigen' : 'Auf dem Plan setzen'}`)] : []), btn('moveDoorsAsk', g.id, '⇄ Kunde ändern'), btn('dupGate', g.id, `⧉ ${gateUnit(g).noun} duplizieren`), btn('convertAsk', g.id, gateKind(g) === 'tuer' ? '🔁 In Tor umwandeln' : '🔁 In Tür umwandeln'), del('gate', g.id, `${gateUnit(g).noun} löschen`)];
  } else if (forWhat === 'vdoor') {
    // Tür in einem Termin
    const g = await db.get('gates', id); if (!g || !visit) return;
    const u = gateUnit(g), ts = (await todosOf(visit.id)).filter(t => t.gateId === id), w = ts.find(t => t.typ === 'wartung');
    const p = latestProtoOf((await db.all('inspections')).filter(i => i.gateId === id), visit.datum);
    title = `${u.noun} · ${u.standort || g.standort || 'ohne Standort'}`;
    rows = [
      ...(w ? [] : [btn('vAddWartung', id, '＋ Wartung')]),
      btn('vAddTodo', id, L(`＋ Reparatur oder andere Aufgabe für diese ${u.noun}`, `＋ Repair or other task for this ${lc(u.noun)}`)),
      ...(w && p && dateKey(p.datum) === dateKey(visit.datum || todayDE()) ? [btn('vOpenWartung', id, '📄 Heutiges Protokoll öffnen')] : []),
      btn('vNewProto', id, '📄 Neues Protokoll anlegen'),
      go(`#/d/${id}`, `🚪 ${L(`${zuDer(u.noun)} (Daten und alle Protokolle)`, `To ${lc(u.noun)} (data and all reports)`)}`),
      ...(floorsOf(await db.get('sites', g.siteId)).some(f => f.map) ? [btn('planFor', id, `📍 ${g.pos ? 'Auf dem Plan zeigen' : 'Auf dem Plan setzen'}`)] : []),
      ...(p ? [btn('dupInVisit', p.id, `⧉ ${u.noun} duplizieren`), go(`#/druck/${p.id}`, L(`🖨 Neuestes Protokoll drucken (${esc(p.datum || 'ohne Datum')})`, `🖨 Print latest report (${esc(p.datum || 'no date')})`))] : []),
      btn('convertAsk', id, gateKind(g) === 'tuer' ? '🔁 In Tor umwandeln' : '🔁 In Tür umwandeln'),
      del('vdoor', `${visit.id}:${id}`, 'Aus diesem Termin entfernen'),
      del('gate', id, `${u.noun} löschen (aus dem Register)`),
    ];
  } else if (forWhat === 'todo') {
    const t = await db.get('aufgaben', id); if (!t) return;
    title = TYPEN[t.typ] + (t.text ? `: ${t.text}` : '');
    rows = [btn('todoEdit', id, '✎ Ändern'), ...(t.gateId ? [go(`#/d/${t.gateId}`, '🚪 Zur Tür / zum Tor')] : []), del('todo', id, 'Aufgabe löschen')];
  } else if (forWhat === 'vl') {
    const v = insp?.id === id ? insp : await db.get('vorlagen', id); if (!v) return;
    title = L(`Vorlage · ${v.name || ''}`, `Preset · ${v.name || ''}`);
    rows = [
      ...(insp?.id === id ? [] : [go(`#/p/${id}/1`, '✎ Bearbeiten')]),
      btn('vlRenameAsk', id, '✎ Umbenennen'),
      btn('vlDup', id, '⧉ Duplizieren'),
      `<button class="big-btn danger-row" data-act="vlDel" data-id="${id}">🗑 Vorlage löschen</button>`,
    ];
  } else if (forWhat === 'item' || forWhat === 'insp') {
    const i = await db.get('inspections', id) || (insp?.id === id ? insp : null); if (!i) return;
    const u = unitOf(i);
    title = `${u.noun} · ${u.standort || 'ohne Standort'}`;
    const gate = i.gateId && await db.get('gates', i.gateId);
    rows = [
      ...(!(viewMode && insp?.id === i.id) ? [go(`#/p/${i.id}/v`, '👁 Ansicht (nur lesen)')] : []),
      ...(forWhat === 'item' ? [go(`#/p/${i.id}/0`, '✎ Daten bearbeiten')] : [go(`#/p/${i.id}/0`, '✎ Stammdaten')]),
      ...(gate && !(DESK && insp?.id === i.id) ? [go(`#/d/${gate.id}`, `🚪 ${L(`${zuDer(u.noun)} (Daten und alle Protokolle)`, `To ${lc(u.noun)} (data and all reports)`)}`)] : []),
      ...(gate && floorsOf(await db.get('sites', gate.siteId)).some(f => f.map) ? [btn('planFor', gate.id, `📍 ${gate.pos ? 'Auf dem Plan zeigen' : 'Auf dem Plan setzen'}`)] : []),
      ...(gate ? [btn('duplicate', i.id, `⧉ ${u.noun} duplizieren`), btn('convertAsk', gate.id, gateKind(gate) === 'tuer' ? '🔁 In Tor umwandeln' : '🔁 In Tür umwandeln')] : []),
      go(`#/druck/${i.id}`, '🖨 Drucken / PDF'),
      del('inspection', i.id, 'Protokoll löschen'),
      ...(gate ? [del('gate', gate.id, `${u.noun} löschen (aus dem Register)`)] : []),
    ];
  }
  const sheet = document.getElementById('sheet');
  sheet.innerHTML = `<div class="sheet-inner">
    <div class="sheet-grab"></div>
    <h2 class="sheet-h">${esc(title)}</h2>
    ${rows.join('')}
    <button class="big-btn" data-act="cancelDel">Abbrechen</button>
  </div>`;
  sheet.classList.add('show');
}

// Vor Ort: Liste der Tore, Antippen führt direkt zur Checkliste.
// Mehrere Paare (Kunde + Objekt): oben Chips zum Filtern, "Alle" zeigt alles nach Paar gruppiert.
function pairChips(v, items, { edit = false } = {}) {
  const multi = v.pairs.length > 1;
  if (!multi && !edit) return '';
  const cntP = (p) => items.filter(i => pairOfItem(v, i).id === p.id).length;
  const cur = edit ? v.editPair : v.filter;
  return `<div class="pair-chips" role="tablist">
    ${!edit ? `<button class="pchip ${cur === 'all' ? 'on' : ''}" data-act="filterPair" data-id="all">Alle <span class="n">${items.length}</span></button>` : ''}
    ${v.pairs.map(p => `<button class="pchip ${cur === p.id ? 'on' : ''}" data-act="${edit ? 'editPairSel' : 'filterPair'}" data-id="${p.id}">${esc(pairLabel(p))} <span class="n">${cntP(p)}</span></button>`).join('')}
    <button class="pchip add" data-act="addPair">＋ Paar</button>
  </div>`;
}
// ---------- Liste im Termin sortieren (Spalte anklicken / Auswahl auf dem Handy) ----------
const SORTS = [['nr0', 'Reihenfolge'], ['kind', 'Tor / Tür'], ['standort', 'Standort / Lage'], ['nr', 'Nr.'], ['typ', 'Typ'], ['hersteller', 'Hersteller'], ['bj', 'Baujahr'], ['pair', 'Kunde · Objekt'], ['status', 'Status'], ['maengel', 'Mängel']];
const getSort = () => { const s = settings.get('visitSort', null); return s && SORTS.some(([k]) => k === s.k) ? s : { k: 'nr0', d: 1 }; };
function sortVal(i, k, v) {
  const u = unitOf(i), h = i.header || {}, g = h.tor || h.grund || {};
  switch (k) {
    case 'kind': return u.noun;
    case 'standort': return u.standort || '';
    case 'nr': return u.nr || '';
    case 'typ': return u.typ || '';
    case 'hersteller': return g.hersteller || '';
    case 'bj': return g.bj || '';
    case 'pair': return v ? pairLabel(pairOfItem(v, i)) : '';
    case 'status': return { offen: 0, arbeit: 1, fertig: 2, maengel: 3 }[itemState(i)[0]];
    case 'maengel': return i.todos ? (i.proto?.status === 'done' ? defectCount(i.proto) : 0) : defectCount(i);
  }
  return 0;
}
// Gibt [Element, ursprüngliche Nummer] zurück; leere Werte stehen immer am Ende
function sortItems(list, v) {
  const { k, d } = getSort();
  const rows = list.map((i, n) => [i, n + 1]);
  if (k === 'nr0') return d === 1 ? rows : rows.reverse();
  const key = new Map(rows.map(([i]) => [i, sortVal(i, k, v)]));
  return rows.sort(([a, na], [b, nb]) => {
    const x = key.get(a), y = key.get(b);
    const ex = x === '' || x == null, ey = y === '' || y == null;
    if (ex || ey) return ex === ey ? na - nb : ex ? 1 : -1;
    const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'de', { numeric: true, sensitivity: 'base' });
    return c * d || na - nb;
  });
}
function setSort(k) {
  const cur = getSort();
  settings.set('visitSort', { k, d: cur.k === k ? -cur.d : 1 });
  renderVisit();
}

// ---------- Liste im Termin gruppieren: frei nach Objekt, Kunde, Etage; Standard Objekt und darin Etage ----------
const VGROUPS = [['objekt-etage', 'Objekt, darin Etage'], ['objekt', 'Objekt'], ['kunde', 'Kunde'], ['kunde-objekt', 'Kunde, darin Objekt'], ['etage', 'Etage'], ['', 'nicht gruppieren']];
const getVGroup = () => { const g = settings.get('visitGroup', 'objekt-etage'); return VGROUPS.some(([k]) => k === g) ? g : 'objekt-etage'; };
async function groupCtx() { const [gates, sites] = await Promise.all([db.all('gates'), db.all('sites')]); return { gById: new Map(gates.map(g => [g.id, g])), sById: new Map(sites.map(x => [x.id, x])) }; }
// rows: [[item, nr], …] schon sortiert. Ergebnis: [{ h, lvl, n, rows }]; h = null heißt ohne Überschrift
function groupVisit(rows, mode, C) {
  if (!mode || !rows.length) return [{ h: null, rows }];
  const objL = (i) => { const st = C.sById.get(i.siteId); return st && hasName(st) ? sname(st) : [i.header?.objekt?.name, i.header?.objekt?.strasse].filter(Boolean).join(', ') || 'Ohne Objekt'; };
  const kunL = (i) => i.header?.kunde?.name || 'Ohne Kunde';
  const byName = (a, b) => a[0].startsWith('Ohne ') - b[0].startsWith('Ohne ') || a[0].localeCompare(b[0], 'de', { numeric: true });
  const part = (rs, key) => { const m = new Map(); rs.forEach(r => { const k = key(r[0]); if (!m.has(k)) m.set(k, []); m.get(k).push(r); }); return [...m].sort(byName); };
  // Etagen von oben nach unten; in einem Objekt nach seiner Reihenfolge, über Objekte hinweg nach Geschoss
  const etParts = (rs, oneSite) => {
    const et = (i) => { const st = C.sById.get(i.siteId), eid = C.gById.get(i.gateId)?.etageId, f = floorsOf(st).find(x => x.id === eid); return f ? { k: f.name, o: oneSite ? f.order : (floorRank(f.name) ?? f.order) } : null; };
    if (!rs.some(r => et(r[0]))) return null;
    const m = new Map();
    rs.forEach(r => { const e = et(r[0]), k = e ? e.k : 'Ohne Etage'; if (!m.has(k)) m.set(k, { o: e ? e.o : -1e9, rows: [] }); m.get(k).rows.push(r); });
    return [...m].sort((a, b) => b[1].o - a[1].o).map(([k, x]) => [k, x.rows]);
  };
  const out = [];
  const nest = (outer, inner) => {
    const groups = part(rows, outer), many = groups.length > 1;
    for (const [h, rs] of groups) {
      const sub = inner(rs);
      if (many) out.push({ h, lvl: 1, n: rs.length, rows: sub ? [] : rs });
      if (sub) sub.forEach(([h2, rs2]) => out.push({ h: h2, lvl: many ? 2 : 1, n: rs2.length, rows: rs2 }));
      else if (!many) out.push({ h: null, rows: rs });
    }
  };
  if (mode === 'objekt-etage') nest(objL, (rs) => etParts(rs, new Set(rs.map(r => r[0].siteId)).size === 1));
  else if (mode === 'kunde-objekt') nest(kunL, (rs) => { const g = part(rs, objL); return g.length > 1 ? g : null; });
  else if (mode === 'objekt') nest(objL, () => null);
  else if (mode === 'kunde') nest(kunL, () => null);
  else if (mode === 'etage') { const g = etParts(rows, new Set(rows.map(r => r[0].siteId)).size === 1); if (!g) return [{ h: null, rows }]; g.forEach(([h, rs]) => out.push({ h, lvl: 1, n: rs.length, rows: rs })); }
  return out.length ? out : [{ h: null, rows }];
}
// Spalten der Termin-Tabelle (PC). Welche ausgeblendet sind, merkt sich das Gerät; Anfangs sichtbar: Standort, Nr., Wartung · Protokoll, ✓.
const VCOLS = [['nr0', '#', 'num'], ['kind', 'Tor / Tür'], ['standort', 'Standort / Lage'], ['nr', 'Nr.'], ['typ', 'Typ'], ['hersteller', 'Hersteller'], ['bj', 'Bj.', 'num'], ['pair', 'Kunde · Objekt'], ['status', 'Wartung · Protokoll'], ['wartung', '✓', 'wcb'], ['maengel', 'Mängel', 'num'], ['weitere', 'Weitere Aufgaben · 📌']];
const VCOL_NAMES = { nr0: '# (Reihenfolge)', bj: 'Baujahr', wartung: '✓ Wartung erledigt', weitere: 'Weitere Aufgaben · 📌' };
const getVColsHidden = () => { const h = settings.get('visitColsHidden', null); return Array.isArray(h) ? h : ['nr0', 'kind', 'typ', 'hersteller', 'bj', 'pair', 'maengel', 'weitere']; };
let vColPickOpen = false;
document.addEventListener('click', (e) => { const d = document.querySelector('details.col-pick[open]'); if (d && !d.contains(e.target)) { d.open = false; vColPickOpen = false; } }, true);
document.addEventListener('toggle', (e) => { if (e.target.matches?.('details.col-pick') && !e.target.open) vColPickOpen = false; }, true);
// Spalten-Menü nie über den Fensterrand hinaus: ragt es rechts hinaus, rechtsbündig am Knopf öffnen
document.addEventListener('toggle', (e) => {
  const d = e.target; if (!d.matches?.('details.col-pick') || !d.open) return;
  const m = d.querySelector('.col-pick-menu'); if (!m) return;
  m.classList.remove('to-left'); if (m.getBoundingClientRect().right > document.documentElement.clientWidth - 8) m.classList.add('to-left');
}, true);
const vColPick = (showAll) => { const h = getVColsHidden(); return `<details class="col-pick" ${vColPickOpen ? 'open' : ''}><summary class="field sm" title="Spalten ein- und ausblenden">☷ Spalten</summary><div class="col-pick-menu">${VCOLS.filter(([k]) => k !== 'pair' || showAll).map(([k, t]) => `<label><input type="checkbox" data-vcol="${k}" ${h.includes(k) ? '' : 'checked'}> ${VCOL_NAMES[k] || t}</label>`).join('')}</div></details>`; };
const vGroupSel = (cls = 'field sm') => `<select class="${cls}" data-vgroup title="Gruppieren">${VGROUPS.map(([k, t]) => `<option value="${k}" ${getVGroup() === k ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
function sortBarHTML() {
  const { k, d } = getSort();
  return `<div class="sort-bar"><label class="muted small" for="visitSortSel">Sortieren</label>
    <select class="field sm" id="visitSortSel" data-sort-sel>${SORTS.filter(([x]) => x !== 'pair').map(([x, t]) => `<option value="${x}" ${x === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
    <button class="icon-btn sm sort-dir" data-act="sortDir" aria-label="${d === 1 ? 'Aufsteigend' : 'Absteigend'}" title="Richtung umkehren">${d === 1 ? '↑' : '↓'}</button></div>
    <div class="sort-bar"><label class="muted small">Gruppieren</label>${vGroupSel()}</div>`;
}

// Häkchen einer Aufgabe (oder eines 📌-Punkts): ein Knopf, damit es mit den übrigen Knöpfen der Liste geht
// Wann abgehakt wurde (doneAt / doorDone, ISO-Zeit): kurz „10.12. 14:05“ in der Liste, ganz im Tooltip
const tickWhen = (iso, long = false) => { if (!iso) return ''; const d = new Date(iso); if (isNaN(d)) return ''; const z = (n) => String(n).padStart(2, '0');
  return `${z(d.getDate())}.${z(d.getMonth() + 1)}.${long || d.getFullYear() !== new Date().getFullYear() ? d.getFullYear() : ''} ${z(d.getHours())}:${z(d.getMinutes())}`; };
const whenTag = (on, iso) => on && iso ? ` <span class="vt-when" title="${L(`Abgehakt am ${tickWhen(iso, true)}`, `Ticked on ${tickWhen(iso, true)}`)}">✓ ${tickWhen(iso)}</span>` : '';
const cbBtn = (on, act, attrs, label, at = null) => `<button class="vt-cb ${on ? 'on' : ''}" data-act="${act}" ${attrs} role="checkbox" aria-checked="${on}" aria-label="${esc(label)}" title="${on ? (at ? L(`Abgehakt am ${tickWhen(at, true)}`, `Ticked on ${tickWhen(at, true)}`) : 'Abgehakt') : 'Abhaken'}">${on ? '✓' : ''}</button>`;
// Häkchen rechts, damit es nicht mit dem Auswahlkästchen (links) verwechselt wird
const todoLine = (t) => `<div class="vt-sub"><button class="vt-txt ${t.done ? 'done' : ''}" data-act="todoEdit" data-id="${t.id}"><b>${TYPEN[t.typ]}</b>${t.text ? ': ' + esc(t.text) : ''}${whenTag(t.done, t.doneAt)}</button>${cbBtn(t.done, 'todoTick', `data-id="${t.id}"`, L(`${TYPEN[t.typ]} erledigt`, `${T(TYPEN[t.typ])} done`), t.doneAt)}<button class="dup-btn" data-act="menu" data-for="todo" data-id="${t.id}" aria-label="Mehr zur Aufgabe">⋯</button></div>`;
const pinLine = (gid, t) => `<div class="vt-sub pin"><span class="vt-txt">📌 ${t.label ? `<b>${esc(t.label)}</b>: ` : ''}${esc(t.text)}</span>${cbBtn(false, 'pinTick', `data-gid="${gid}" data-id="${t.id}"`, 'Zu prüfen erledigt')}<span class="vt-gap"></span></div>`;
// Tür mit mehreren Aufgaben: Häkchen „Tür fertig“ mit Zähler der abgehakten Aufgaben darunter.
// Gestrichelt grau, solange Aufgaben offen sind; orange, wenn alle abgehakt sind und nur die Tür noch fehlt.
// fold = true (PC-Tabelle): der Zähler ist zugleich der Knopf zum Auf- und Zuklappen der Aufgaben, denn er steht in der
// rechts festen ✓-Spalte und wird nie abgeschnitten (anders als ein Knopf hinter einem langen Standort).
const doorCb = (r, u, vid, fold = false) => {
  const d = r.todos.filter(t => t.done).length, n = r.todos.length, o = fold && tasksOpen(r);
  const st = r.doorDone ? '' : d === n ? 'ready' : 'wait';
  const tip = L(`${d} von ${n} Aufgaben abgehakt`, `${d} of ${n} tasks ticked`);
  const count = fold ? `<button class="vt-cnt ${d < n && !o ? 'has-open' : ''}" data-act="vtFold" data-id="${r.id}" aria-expanded="${o}" title="${tip}. ${o ? L('Aufgaben zuklappen', 'Hide tasks') : L('Aufgaben zeigen', 'Show tasks')}">${o ? '▾' : '▸'} ${d}/${n}</button>`
    : `<small title="${tip}">${d}/${n}</small>`;
  return `<span class="vt-gcb ${st}">${cbBtn(r.doorDone, 'doorTick', `data-id="${r.id}" data-vid="${vid}"`, L(`${u.standort || u.noun} fertig`, `${u.standort || T(u.noun)} done`), r.doorDoneAt)}${count}</span>`;
};
// Aufgaben einer Gruppe: Wartung zuerst (mit Stand des Protokolls, öffnet es), dann die übrigen
const wartLine = (r) => { const w = r.wartung, [pc, pl] = protoLabel(r.proto); return `<div class="vt-sub"><a class="vt-txt ${w.done ? 'done' : ''}" href="${wartHref(r)}" data-act="vOpenWartung" data-id="${r.id}"><b>${TYPEN.wartung}</b> · <span class="pill ${pc}">${esc(pl)}</span>${whenTag(w.done, w.doneAt)}${wartGo(r)}</a>${cbBtn(w.done, 'todoTick', `data-id="${w.id}"`, L(`${TYPEN.wartung} erledigt`, `${T(TYPEN.wartung)} done`), w.doneAt)}<button class="dup-btn" data-act="menu" data-for="todo" data-id="${w.id}" aria-label="Mehr zur Aufgabe">⋯</button></div>`; };
// Aufgaben einer Tür auf- und zuklappen (immer erreichbar). Von selbst zu, wenn die Tür nur eine Wartung hat (ihr Stand
// steht dann in der Kopfzeile) oder Tür und alle Aufgaben abgehakt sind; sonst offen. Was man selbst auf- oder zuklappt,
// bleibt bis zum Neuladen so.
const vtOpen = new Map();
const tasksOpen = (r) => vtOpen.has(r.id) ? vtOpen.get(r.id) : (r.todos.length > 1 || !r.wartung) && !(r.doorDone && r.todos.every(t => t.done));
const foldBtn = (r) => { const o = tasksOpen(r), n = r.todos.filter(t => !t.done).length;
  return `<button class="vt-fold mini-link" data-act="vtFold" data-id="${r.id}" aria-expanded="${o}">${o ? '▾' : '▸'} ${cnt(r.todos.length, 'Aufgabe', 'Aufgaben')}${!o && n ? `<span class="vt-fold-n">${L(` · ${n} offen`, ` · ${n} open`)}</span>` : ''}</button>`; };
// Eine Tür im Termin: Kopfzeile mit eigenem Häkchen „Tür fertig“, darunter (aufklappbar) jede Aufgabe mit eigenem Häkchen.
function vDoorRow(r, dup = false, pin = false) {
  const [cls] = rowState(r), u = unitOf(r), w = r.wartung, [pc, pl] = protoLabel(r.proto), G = r.group;
  const pins = (r.gate.todos || []).filter(t => !t.done);
  const at = G ? whenTag(r.doorDone, r.doorDoneAt) : r.todos.length === 1 ? whenTag(r.todos[0].done, r.todos[0].doneAt) : '';
  const open = !G || tasksOpen(r);
  const tasks = !G ? r.others.map(todoLine).join('')
    : `<div class="vt-sub vt-foldrow">${foldBtn(r)}</div>${open ? `<div class="vt-tree">${w ? wartLine(r) : ''}${r.others.map(todoLine).join('')}</div>` : ''}`;
  return `<div class="vt-item vt-card st-${cls} ${G ? 'vt-group' : ''}"><div class="gate-line vt-line">${selMode ? `<label class="sel-cb"><input type="checkbox" class="sel-in" data-seli="${r.id}" ${selItems.has(r.id) ? 'checked' : ''} aria-label="Auswählen"></label>` : ''}
    <a class="gate-row vt-main lk st-${cls}" href="#/d/${r.id}" data-act="rowOpen" data-id="${r.id}">
    <span class="gate-txt"><b>${esc(u.standort || `${u.noun} ohne Standort`)}</b>${u.nr ? `<span class="vt-nr">${L(`${esc(u.nrLabel)} ${esc(u.nr)}`, `${esc(T(u.nrLabel))} ${esc(u.nr)}`)}</span>` : ''}${at}<br><span class="muted small"><span class="kind">${esc(u.noun)}</span> ${esc(unitSub(u))}</span>${noWp(r.gate) ? ' ' + wpPill(r.gate) : ''}
    ${w && !open ? `<br><span class="small vt-proto"><span class="muted">Wartung · </span><span class="pill ${pc}" title="${L(`Neuestes Protokoll ${u.noun === 'Tor' ? 'dieses Tors' : 'dieser ' + esc(u.noun)}`, `Latest report of this ${esc(lc(u.noun))}`)}">${esc(pl)}</span></span>` : ''}</span>
    ${dup ? dupPill : ''}</a>
    ${G ? doorCb(r, u, visit?.id) : w ? cbBtn(w.done, 'todoTick', `data-id="${w.id}"`, L(`Wartung ${u.standort || u.noun} erledigt`, `Maintenance ${u.standort || lc(u.noun)} done`), w.doneAt) : '<span class="vt-cb none"></span>'}
    ${pin ? pinBtnRow(r.id) : ''}<button class="dup-btn" data-act="menu" data-for="vdoor" data-id="${r.id}" aria-label="Mehr zu ${esc(u.noun)}">⋯</button></div>
    ${tasks}${pins.map(t => pinLine(r.id, t)).join('')}</div>`;
}
// Was der Termin (gefiltert nach Paar) zeigt
async function visitView(v) {
  const R = await visitRows(v);
  const multi = v.pairs.length > 1, showAll = multi && v.filter === 'all';
  const inP = (pid) => !multi || showAll || !pid || pid === v.filter;
  const doors = R.doors.filter(r => inP(r.pairId)), loose = R.loose.filter(t => inP(t.pairId));
  const todos = [...doors.flatMap(r => r.todos), ...loose];
  const one = !multi ? v.pairs[0] : (showAll ? null : pairById(v, v.filter));
  const P = progOf(doors, loose);
  return { R, multi, showAll, one, doors, loose, todos, done: P.d, n: P.n, kinds: kindsLabel(doorKinds(doors)),
    def: doors.filter(r => r.wartung?.done && r.proto && hasDefects(r.proto)).length, protos: doors.filter(r => r.wartung && r.proto).length };
}
// Nur die zuletzt begonnene Zeichnung des Termins kommt auf den Bildschirm (schnell hintereinander abgehakt)
let visitSeq = 0;
async function renderVisit() {
  if (DESK) return renderVisitDesk();
  const seq = ++visitSeq;
  const v = ensurePairs(visit), V = await visitView(v), { doors, loose, one, multi } = V;
  const dups = dupSet(V.R.doors);
  const q = visitQuery.trim();
  const C = await groupCtx();
  const rowM = (r) => vDoorRow(r, dups.has(r.id), onPlan(r.gate, C.sById.get(r.siteId)));
  const list = q ? (() => { const hits = sortItems(doors.filter(r => matchScore(r, q) > 0), v).sort((a, b) => matchScore(b[0], q) - matchScore(a[0], q)); return hits.map(([r]) => rowM(r)).join('') || '<p class="empty">Keine Tür und kein Tor passt zur Suche.</p>'; })()
    : !doors.length ? (loose.length ? '' : '<p class="empty">Noch keine Aufgaben in diesem Termin. Unten Tor oder Tür hinzufügen, oder unter ✎ Kunde und Objekt wählen: dann kommen alle bekannten Türen als Wartung dazu.</p>')
    : groupVisit(sortItems(doors, v), getVGroup(), C).map(g => (g.h ? `<h3 class="pair-h vg-h lvl${g.lvl}">${esc(g.h)} <span class="muted small">${g.n}</span></h3>` : '') + g.rows.map(([r]) => rowM(r)).join('')).join('');
  const html = `
    <header class="bar">
      <button class="icon-btn" data-act="navBack" aria-label="Zurück" title="Zurück">‹</button>
      <div class="bar-title"><span class="small muted block">${esc(v.datum || '')} · ${esc(visitKunden(v))}</span>${esc(visitTitle(v))}</div>
      <button class="icon-btn" data-act="editVisit" aria-label="Termin bearbeiten">✎</button>
      <button class="icon-btn" data-act="menu" data-for="visit" data-id="${v.id}" aria-label="Mehr">⋯</button>
      ${xBtn()}
    </header>
    <main class="home visit-page">
      ${extrasSection('visits', v)}
      ${pairChips(v, V.R.doors)}
      <section class="card visit-head">
        ${one ? `<div class="muted small">${esc([one.kunde?.name, [one.objekt?.name, one.objekt?.strasse, one.objekt?.plzOrt].filter(Boolean).join(', ')].filter(Boolean).join(' · '))}</div>` : ''}
        <div class="vprog"><span class="mini-progress"><span style="width:${V.n ? Math.round(V.done / V.n * 100) : 0}%"></span></span>
        <b>${V.done} von ${V.n} erledigt</b></div>
        ${V.kinds ? `<div class="muted small vkinds">${V.kinds}</div>` : ''}
        ${await visitHasPlan(v) ? '<button class="big-btn plan-open" data-act="planOpenVisit">🗺 Auf dem Etagenplan zeigen</button>' : ''}
      </section>
      ${doors.length > 1 ? searchBox('visitSearch', visitQuery, 'Suchen: Tür-Nr., Standort …') : ''}
      ${doors.length > 1 && !q ? sortBarHTML() : ''}
      ${doors.length ? `<div class="sel-mode">${selMode ? '<button class="mini-link" data-act="selAll">☑ Alle auswählen</button>' : ''}<button class="mini-link" data-act="selMode">${selMode ? '✓ Auswahl beenden' : '☑ Mehrere auswählen: Aufgabe hinzufügen oder ändern'}</button></div>` : ''}
      ${list}
      ${loose.length && !q ? `<h3 class="pair-h vg-h lvl1">Allgemein <span class="muted small">${loose.length}</span></h3><div class="vt-item loose">${loose.map(todoLine).join('')}</div>` : ''}
      <div class="two">
        <button class="big-btn" data-act="addNewGate" data-kind="tor">＋ Tor</button>
        <button class="big-btn" data-act="addNewGate" data-kind="tuer">＋ Tür</button>
      </div>
      <button class="big-btn" data-act="vTodoNew" data-id="${v.id}">＋ Aufgabe (Reparatur, Sonstiges)</button>
      <button class="big-btn" data-act="sendVisit" data-id="${v.id}">📤 Termin senden (an Handy / Laptop)</button>
      ${V.protos ? `<button class="big-btn" data-act="printVisit">🖨 ${V.protos === 1 ? 'Protokoll drucken / PDF' : `${V.protos} Protokolle drucken / PDF`}</button>` : ''}
      ${selMode ? '<div class="sel-space"></div>' : ''}
    </main>
    ${selBar()}`;
  if (seq !== visitSeq) return; // inzwischen neu gezeichnet: nicht mit älterem Stand überschreiben
  $app.innerHTML = html;
}
// Tür im Termin antippen: immer zur Seite der Tür (auch mit Wartung; das Protokoll öffnet die Zeile „Wartung“)
async function rowOpen(gid) {
  if (visit && !insp) await saveVisit();
  location.hash = `#/d/${gid}`;
}
// Zeile „Wartung“ im Termin: heutiges Protokoll der Tür, sonst die Tür
async function vOpenWartung(gid, v = visit) {
  if (visit && !insp) await saveVisit();
  return openWartung(gid, v);
}
// Aufgabe anlegen oder ändern: Art, Tür (bei Reparatur nötig, bei Sonstiges freiwillig) und Text
async function todoSheet(vid, { id = null, gid = null } = {}) {
  const v = ensurePairs(await db.get('visits', vid)); if (!v) return;
  const t = id ? await db.get('aufgaben', id) : null;
  const R = await visitRows(v), typ = t?.typ || (gid ? 'reparatur' : 'sonstiges'), g0 = t ? t.gateId : gid;
  const doorOpt = (r) => { const u = unitOf(r); return `<option value="${r.id}" ${r.id === g0 ? 'selected' : ''}>${esc([u.noun, u.nr, u.standort].filter(Boolean).join(' · '))}</option>`; };
  const sheet = document.getElementById('sheet');
  sheet.innerHTML = `<div class="sheet-inner">
    <div class="sheet-grab"></div>
    <h2 class="sheet-h">${t ? 'Aufgabe ändern' : 'Neue Aufgabe'}</h2>
    ${t?.typ === 'wartung' ? '' : `<div class="fld"><span class="lbl">Art</span><div class="chips opt" role="group" id="tsTyp" data-v="${typ}">
      ${['reparatur', 'sonstiges'].map(k => `<button type="button" class="chip ${typ === k ? 'on' : ''}" data-act="tsTyp" data-v="${k}" aria-pressed="${typ === k}">${TYPEN[k]}</button>`).join('')}</div>
      <span class="muted small">Sonstiges: jede andere Aufgabe mit eigenem Text, mit oder ohne Tür / Tor.</span></div>`}
    <label class="fld"><span class="lbl">Tür / Tor</span><select class="field" id="tsGate" ${t?.typ === 'wartung' ? 'disabled' : ''}>
      <option value="">– ohne Tür / Tor –</option>${R.doors.map(doorOpt).join('')}</select></label>
    <label class="fld"><span class="lbl">Was ist zu tun?</span><textarea class="field" rows="3" id="tsText" placeholder="z. B. Federn tauschen, Schlüssel abholen">${esc(t?.text || '')}</textarea></label>
    ${t ? '' : '<p class="muted small">Wartung: Tür mit „＋ Tor“ / „＋ Tür“ oder unter ✎ Termin bearbeiten hinzufügen.</p>'}
    <button class="big-btn primary" data-act="tsSave" data-vid="${v.id}" data-id="${t?.id || ''}">${t ? 'Speichern' : 'Hinzufügen'}</button>
    <button class="big-btn" data-act="cancelDel">Abbrechen</button>
  </div>`;
  sheet.classList.add('show');
  setTimeout(() => document.getElementById('tsText')?.focus(), 50);
}
async function tsSave(b) {
  const v = ensurePairs(await db.get('visits', b.dataset.vid)); if (!v) return;
  const t = b.dataset.id ? await db.get('aufgaben', b.dataset.id) : null;
  const typ = document.getElementById('tsTyp')?.dataset.v || t?.typ || 'sonstiges';
  const gateId = t?.typ === 'wartung' ? t.gateId : (document.getElementById('tsGate')?.value || null);
  const text = document.getElementById('tsText')?.value.trim() || '';
  if (typ === 'reparatur' && !gateId) return snack('Eine Reparatur braucht eine Tür oder ein Tor.');
  if (typ === 'sonstiges' && !text) return snack('Bitte kurz notieren, was zu tun ist.');
  const g = gateId && await db.get('gates', gateId);
  const pairId = g ? pairForTodo(v, { pairId: null }, g)?.id : (v.pairs.length > 1 && v.filter !== 'all' ? v.filter : null);
  if (t) { Object.assign(t, { typ, gateId, text, ...(t.gateId !== gateId ? { pairId } : {}) }); await db.put('aufgaben', t); }
  else await addTodo(v, { typ, gateId, pairId, text });
  closeJump(); buzz();
  if (visit?.id === v.id && /^#\/t\//.test(location.hash)) await rerenderVisitKeep();
}
// Eine Aufgabe für alle ausgewählten Türen eines Termins auf einmal. Jede Tür bekommt ihre eigene Aufgabe (einzeln abzuhaken).
// Eine Wartung gibt es je Tür nur einmal im Termin: Türen, die schon eine haben, bekommen keine zweite.
let BT = null;
async function bulkTodoSheet() {
  const v = visit && ensurePairs(visit); if (!v) return;
  if (visit && !insp) await saveVisit();
  const R = await visitRows(v), rows = R.doors.filter(r => selItems.has(r.id));
  if (!rows.length) return snack('Nichts ausgewählt.');
  BT = { vid: v.id, rows };
  const sheet = document.getElementById('sheet');
  sheet.innerHTML = `<div class="sheet-inner">
    <div class="sheet-grab"></div>
    <h2 class="sheet-h">${L(`Aufgabe für ${cnt(rows.length, 'ausgewählte Tür / ausgewähltes Tor', 'ausgewählte Türen / Tore')}`, `Task for ${cnt(rows.length, 'ausgewählte Tür / ausgewähltes Tor', 'ausgewählte Türen / Tore')}`)}</h2>
    <div class="fld"><span class="lbl">Art</span><div class="chips opt" role="group" id="btTyp" data-v="reparatur">
      ${['wartung', 'reparatur', 'sonstiges'].map(k => `<button type="button" class="chip ${k === 'reparatur' ? 'on' : ''}" data-act="btTyp" data-v="${k}" aria-pressed="${k === 'reparatur'}">${TYPEN[k]}</button>`).join('')}</div></div>
    <label class="fld"><span class="lbl">Was ist zu tun? <span class="muted small" id="btOpt">(freiwillig)</span></span><textarea class="field" rows="3" id="btText" placeholder="z. B. Federn tauschen, Schlüssel abholen"></textarea></label>
    <p class="muted small bt-hint">Jede Tür bekommt ihre eigene Aufgabe, die man einzeln abhakt.</p>
    <div class="bt-info hidden" id="btInfo"></div>
    <button class="big-btn primary" data-act="btSave" id="btGo"></button>
    <button class="big-btn" data-act="cancelDel">Abbrechen</button>
  </div>`;
  sheet.classList.add('show');
  btUpd();
}
// Welche ausgewählten Türen die gewählte Art bekommen; Hinweis und Knopf passen sich an
function btTargets() {
  const typ = document.getElementById('btTyp')?.dataset.v || 'reparatur';
  const rows = BT?.rows || [], add = typ === 'wartung' ? rows.filter(r => !r.wartung) : rows;
  return { typ, rows, add };
}
function btUpd() {
  const { typ, rows, add } = btTargets(), info = document.getElementById('btInfo'), go = document.getElementById('btGo');
  if (!info || !go) return;
  document.getElementById('btOpt')?.classList.toggle('hidden', typ === 'sonstiges');
  const have = rows.length - add.length;
  info.classList.toggle('hidden', !have);
  info.textContent = !have ? '' : !add.length ? 'Alle ausgewählten haben in diesem Termin schon eine Wartung.'
    : L(`${have} von ${rows.length} haben in diesem Termin schon eine Wartung und bekommen keine zweite.`, `${have} of ${rows.length} already have maintenance in this appointment and won't get a second one.`);
  go.disabled = !add.length;
  go.textContent = add.length ? L(`Zu ${cnt(add.length, 'Tür / Tor', 'Türen / Toren')} hinzufügen`, `Add to ${cnt(add.length, 'Tür / Tor', 'Türen / Toren')}`) : 'Hinzufügen';
}
async function btSave() {
  const v = BT && ensurePairs(await db.get('visits', BT.vid)); if (!v) return;
  const { typ, add } = btTargets(), text = document.getElementById('btText')?.value.trim() || '';
  if (!add.length) return;
  if (typ === 'sonstiges' && !text) return snack('Bitte kurz notieren, was zu tun ist.');
  const before = new Set((await todosOf(v.id)).map(t => t.id)), made = [];
  for (const r of add) { const t = await addTodo(v, { typ, gateId: r.id, pairId: r.pairId, text }); if (!before.has(t.id)) made.push(t.id); }
  BT = null; closeJump(); buzz();
  selItems = new Set(); selMode = false;
  if (visit?.id === v.id && /^#\/t\//.test(location.hash)) await rerenderVisitKeep();
  snackUndo(L(`${TYPEN[typ]} zu ${cnt(made.length, 'Tür / Tor', 'Türen / Toren')} hinzugefügt.`, `${T(TYPEN[typ])} added to ${cnt(made.length, 'Tür / Tor', 'Türen / Toren')}.`), async () => {
    for (const id of made) await db.del('aufgaben', id);
    document.getElementById('snack')?.classList.remove('show');
    if (visit?.id === v.id && /^#\/t\//.test(location.hash)) await rerenderVisitKeep();
  });
}
// Termin neu zeichnen, ohne dass die Liste springt
async function rerenderVisitKeep() { const y = scrollY; await (/\/edit$/.test(location.hash) ? renderVisitEdit() : renderVisit()); window.scrollTo(0, y); if (DESK) renderNav(); } // Seitenleiste: Stand „x/y“ des Termins

// Welches Paar bekommt eine neue Tür / ein neues Tor? Gefiltertes Paar, sonst das zuletzt gewählte, sonst fragen.
function pairForNew(v, inEdit) {
  if (inEdit) return editPair(v);
  if (v.pairs.length === 1) return v.pairs[0];
  if (v.filter !== 'all') return pairById(v, v.filter);
  return pairById(v, v.lastPair) || null;
}
function askPairFor(kind) {
  const v = visit;
  const sheet = document.getElementById('sheet');
  sheet.innerHTML = `<div class="sheet-inner">
    <div class="sheet-grab"></div>
    <h2 class="sheet-h">${kind === 'tuer' ? 'Neue Tür: für welchen Kunden / welches Objekt?' : 'Neues Tor: für welchen Kunden / welches Objekt?'}</h2>
    ${v.pairs.map(p => `<button class="big-btn" data-act="addNewGateIn" data-kind="${kind}" data-pair="${p.id}">${esc(pairLabel(p))}</button>`).join('')}
    <button class="big-btn" data-act="cancelDel">Abbrechen</button>
  </div>`;
  sheet.classList.add('show');
}
// Im Büro: Kunde, Objekt, Datum und die Tore vorbereiten
async function renderVisitEdit() {
  const v = ensurePairs(visit), R = await visitRows(v), P = editPair(v);
  const items = R.doors.filter(r => r.pairId === P.id);
  const allGates = await db.all('gates');
  // Bekannte Türen an diesem Objekt, die noch nicht im Termin sind: zuerst die dieses Kunden, dann die anderer Kunden (die kommen in ihr eigenes Paar)
  const atSite = allGates.filter(g => g.siteId === P.siteId && !R.doors.some(r => r.id === g.id)).sort(byNr);
  const gates = atSite.filter(g => !g.customerId || g.customerId === P.customerId);
  const others = atSite.filter(g => g.customerId && g.customerId !== P.customerId);
  const custs = new Map((await db.all('customers')).map(c => [c.id, c]));
  const sites = await db.all('sites');
  const knownRow = (g, kn) => `<div class="list-row static"><button class="row-main" data-act="addKnownGate" data-id="${g.id}">
            <span><b>${gateUnit(g).nr ? `<span class="nr-tag">${esc(gateUnit(g).nr)}</span> ` : ''}${esc(g.standort || g.label)}</b><br><span class="muted small"><span class="kind">${esc(TEMPLATES[g.templateId]?.unit.noun || 'Tor')}</span> ${esc([g.sub, kn].filter(Boolean).join(' · '))}</span>${noWp(g) ? '<br>' + wpPill(g) : ''}</span><span class="pill">＋</span></button>
            <button class="more-btn" data-act="menu" data-for="gate" data-id="${g.id}" aria-label="Mehr">⋯</button></div>`;
  $app.innerHTML = `
    <header class="bar">
      <button class="icon-btn" data-act="openVisit" data-id="${v.id}" aria-label="Zum Termin">‹</button>
      <div class="bar-title">Termin vorbereiten</div>
      <span id="saved" class="saved ok">✓ gespeichert</span>
      ${xBtn()}
    </header>
    <main class="step">
      ${noteSection('visits', v.id, v.intNote)}
      <section class="card"><label class="fld"><span class="lbl">Datum</span>
        <input class="field" data-vf="datum" data-date value="${esc(v.datum)}" inputmode="numeric" placeholder="TT.MM.JJJJ" autocomplete="off"></label></section>
      ${v.pairs.length > 1 ? '' : '<p class="muted small pair-tip">Mehrere Kunden oder Objekte in diesem Termin? Mit „＋ Paar“ ein weiteres Paar aus Kunde und Objekt anlegen.</p>'}
      ${pairChips(v, R.doors, { edit: true })}
      <div class="pair-ents">${pairEntHTML('objekt', P)}${pairEntHTML('kunde', P)}</div>
      <section class="card">
        <h2>${v.pairs.length > 1 ? 'Tore und Türen für dieses Paar' : 'Tore und Türen in diesem Termin'} <span class="muted small">${items.length}</span></h2>
        ${items.map(r => {
          const t = unitOf(r), [, pl] = protoLabel(r.proto);
          const what = uniq(r.todos.map(x => TYPEN[x.typ])).join(', ');
          return `<div class="list-row static"><a class="row-main lk" href="#/d/${r.id}" data-act="openDoor" data-id="${r.id}"><span><b>${esc(t.standort || `${t.noun} ohne Standort`)}</b><br><span class="muted small"><span class="kind">${esc(t.noun)}</span> ${esc(unitSub(t) || 'Daten eintragen ›')}</span><br><span class="muted small">${L(`${esc(what)} · Protokoll: ${esc(pl)}`, `${esc(what.split(', ').map(x => T(x)).join(', '))} · Report: ${esc(T(pl))}`)}</span></span></a>
            <button class="mini-x" data-act="askDel" data-kind="vdoor" data-id="${v.id}:${r.id}" data-quick="1" aria-label="Aus dem Termin entfernen" title="Aus dem Termin entfernen (Tür und Protokolle bleiben)">×</button></div>`;
        }).join('')}
        ${gates.length ? `<h3 class="sub">Schon bekannt an diesem Objekt</h3>
          ${gates.map(g => knownRow(g, '')).join('')}
          ${(() => { const nW = gates.filter(g => !noWp(g)).length; return nW > 1 ? `<button class="big-btn" data-act="addAllKnown">${L(`Alle ${nW} hinzufügen`, `Add all ${nW}`)}${nW < gates.length ? ` <span class="muted small">${L('(mit Wartungspflicht)', '(maintenance required)')}</span>` : ''}</button>` : ''; })()}` : ''}
        ${others.length ? `<h3 class="sub">Türen anderer Kunden an diesem Objekt</h3>
          ${others.map(g => knownRow(g, custs.get(g.customerId)?.name || '')).join('')}` : ''}
        ${P.siteId && (P.objekt?.name || P.objekt?.strasse) ? `<p class="muted small"><a class="link-ish" href="#/o/${P.siteId}">🏢 Objekt mit allen Türen öffnen ›</a></p>` : ''}
        <div class="two">
          <button class="big-btn" data-act="addNewGate" data-kind="tor">＋ Neues Tor</button>
          <button class="big-btn" data-act="addNewGate" data-kind="tuer">＋ Neue Tür</button>
        </div>
      </section>
      <button class="big-btn danger" data-act="askDel" data-kind="visit" data-id="${v.id}">🗑 Termin löschen</button>
    </main>
    <nav class="bottom"><button class="nav-btn next ready" data-act="openVisit" data-id="${v.id}">Fertig ›</button></nav>`;

  await setupSuggest(sites);
}

// Kunde und Objekt sind eigene Datensätze: im Termin als Karte, Antippen öffnet ihre Seite (dort werden sie geändert).
// × nimmt sie aus dem Termin; dann steht dort ein Suchfeld, mit dem man einen bekannten wählt oder einen neuen anlegt.
function pairEntHTML(gid, P) {
  const kunde = gid === 'kunde', e = P[gid] || {};
  const has = kunde ? !!e.name : !!(e.name || e.strasse);
  const head = `<h2>${kunde ? 'Kunde' : 'Objekt'}</h2>`;
  if (!has) return `<section class="card pair-ent">${head}
    <div class="fld ent-search"><input class="field" data-suggest="${gid}" role="combobox" aria-autocomplete="list" aria-expanded="false" enterkeyhint="go" autocomplete="off"
      placeholder="${kunde ? 'Kunde suchen oder neuen Namen eingeben' : 'Objekt suchen oder neu anlegen: Name, Straße …'}" aria-label="${kunde ? 'Kunde suchen oder neu anlegen' : 'Objekt suchen oder neu anlegen'}">
      <div class="suggest hidden" id="sg-${gid}" role="listbox"></div></div>
  </section>`;
  const main = kunde ? e.name : (e.name || e.strasse);
  const sub = (kunde ? [e.zusatz, e.strasse, e.plzOrt] : [e.name ? e.strasse : '', e.plzOrt]).filter(Boolean).join(', ');
  const href = kunde ? `#/k/${P.customerId}` : `#/o/${P.siteId}`;
  return `<section class="card pair-ent">${head}
    <div class="row-wrap">
      <button class="list-row ent-card" data-act="pairEntOpen" data-href="${href}" title="${kunde ? 'Kunde öffnen' : 'Objekt öffnen'}">
        <span><span class="ent-ic">${kunde ? '👤' : '🏢'}</span> <b>${esc(main)}</b><br>
        <span class="muted small">${esc(sub)}</span>${!kunde && !e.plzOrt ? `${sub ? '<span class="muted small"> · </span>' : ''}<span class="attn-t small">PLZ Ort fehlt</span>` : ''}</span><span class="chev">›</span></button>
      <button class="mini-x" data-act="pairEntDel" data-g="${gid}" aria-label="${kunde ? 'Kunde aus dem Termin entfernen' : 'Objekt aus dem Termin entfernen'}" title="${kunde ? 'Kunde aus dem Termin entfernen' : 'Objekt aus dem Termin entfernen'}">×</button>
    </div>
  </section>`;
}
// Kunde oder Objekt aus dem Paar nehmen: an seine Stelle tritt ein leerer Platzhalter. Kunde, Objekt und Türen selbst bleiben.
async function pairEntDel(gid) {
  clearTimeout(visitTimer);
  const P = editPair(visit);
  if (gid === 'kunde') { P.customerId = uid(); P.kunde = {}; delete P.kPicked; }
  else { P.siteId = uid(); P.objekt = {}; }
  await saveVisit();
  await renderVisitEdit(); if (DESK) renderNav(); // Seitenleiste zeigt den Termin mit neuem Kunden / Objekt
  document.querySelector(`input[data-suggest="${gid}"]`)?.focus();
  if ((await visitRows(visit)).doors.some(r => r.pairId === P.id)) snack('Die Türen bleiben im Termin. Nicht gewollte mit × entfernen.');
}
// Neuen Kunden / neues Objekt mit dem getippten Namen anlegen. Der leere Platzhalter des Paars wird dieser Datensatz,
// so bleiben Türen, die schon im Termin angelegt wurden, damit verbunden.
async function pairEntNew(gid, q) {
  q = String(q || '').trim(); if (!q) return;
  clearTimeout(visitTimer);
  const P = editPair(visit);
  if (gid === 'kunde') { P.kunde = { ...(P.kunde || {}), name: q }; delete P.kPicked; }
  else P.objekt = { ...(P.objekt || {}), name: q };
  await saveVisit();
  await renderVisitEdit(); if (DESK) renderNav(); // Seitenleiste zeigt den Termin mit neuem Kunden / Objekt
  snack(gid === 'kunde' ? L(`Kunde „${q}“ angelegt. Antippen, um die Adresse einzutragen.`, `Customer “${q}” created. Tap it to enter the address.`)
    : L(`Objekt „${q}“ angelegt. Antippen, um die Adresse einzutragen.`, `Site “${q}” created. Tap it to enter the address.`));
  document.querySelector('main input[data-suggest]')?.focus();
}

// Suchfeld für Kunde / Objekt: beim Tippen bekannte Einträge vorschlagen, darunter immer „＋ Neu anlegen“.
// Enter übernimmt den markierten Vorschlag (beim Tippen der erste), Pfeiltasten wählen.
async function setupSuggest(sites) {
  const v = editPair(visit);
  const custs = await db.all('customers');
  const byId = Object.fromEntries(custs.map(c => [c.id, c]));
  const norm = (x) => String(x || '').toLowerCase();
  const find = (gid, q) => {
    q = norm(q).trim();
    if (gid === 'kunde') {
      if (!q) return [];
      return fuzzyFilter(custs.filter(c => c.id !== v.customerId && c.name), q, c => [c.name, c.zusatz, c.strasse, c.plzOrt].join(' ')).slice(0, 6)
        .map(c => ({ act: 'pickCustomer', id: c.id, main: c.name, sub: [c.zusatz, c.strasse, c.plzOrt].filter(Boolean).join(', ') }));
    }
    let list = sites.filter(st => st.id !== v.siteId && (st.name || st.strasse) && (q || st.customerId === v.customerId));
    list.sort((a, b) => (b.customerId === v.customerId) - (a.customerId === v.customerId));
    if (q) list = fuzzyFilter(list, q, st => [st.name, st.strasse, st.plzOrt, byId[st.customerId]?.name].join(' '));
    return list.slice(0, 6).map(st => ({ act: 'pickSite', id: st.id, main: [st.name, st.strasse].filter(Boolean).join(', '), sub: [st.plzOrt, byId[st.customerId]?.name].filter(Boolean).join(' · ') }));
  };
  for (const input of document.querySelectorAll('input[data-suggest]')) {
    const gid = input.dataset.suggest, box = document.getElementById('sg-' + gid);
    let active = -1, items = [];
    const draw = () => {
      const q = input.value.trim();
      const hits = find(gid, input.value);
      box.innerHTML = hits.map(h => `<button type="button" class="sg-item" role="option" data-act="${h.act}" data-id="${h.id}">
          <b>${esc(h.main)}</b>${h.sub ? `<span class="muted small">${esc(h.sub)}</span>` : ''}</button>`).join('')
        + (q ? `<button type="button" class="sg-item sg-add" role="option" data-act="pairEntNew" data-g="${gid}" data-q="${esc(q)}"><b>＋ ${gid === 'kunde' ? L(`Neuer Kunde „${esc(q)}“`, `New customer “${esc(q)}”`) : L(`Neues Objekt „${esc(q)}“`, `New site “${esc(q)}”`)}</b></button>` : '');
      items = [...box.querySelectorAll('.sg-item')];
      active = items.length && q ? 0 : -1;
      box.classList.toggle('hidden', !items.length);
      input.setAttribute('aria-expanded', items.length ? 'true' : 'false');
      mark();
    };
    const mark = () => items.forEach((el, i) => el.classList.toggle('on', i === active));
    input.addEventListener('input', draw);
    input.addEventListener('focus', draw);
    input.addEventListener('blur', () => setTimeout(() => box.classList.add('hidden'), 150));
    box.addEventListener('pointerdown', (e) => e.preventDefault()); // Fokus behalten, damit der Klick ankommt
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { box.classList.add('hidden'); return; }
      if (!items.length) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); box.classList.remove('hidden'); active = (active + 1) % items.length; mark(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); box.classList.remove('hidden'); active = (active - 1 + items.length) % items.length; mark(); }
      else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); e.stopImmediatePropagation(); box.classList.add('hidden'); items[active].click(); }
    });
  }
}

// Beim Übernehmen eines bekannten Eintrags: den gerade erst angetippten, nirgends genutzten Entwurf wieder entfernen
async function dropIfUnused(kind, id) {
  if (!id) return;
  const [visits, inspections, gates, sites] = await Promise.all(['visits', 'inspections', 'gates', 'sites'].map(x => db.all(x)));
  const key = kind === 'customers' ? 'customerId' : 'siteId';
  const used = visits.some(x => x[key] === id) || inspections.some(x => x[key] === id) || gates.some(x => x[key] === id)
    || (kind === 'customers' && sites.some(x => x.customerId === id));
  if (!used) await db.del(kind, id);
}
async function pickCustomer(id) {
  clearTimeout(visitTimer);
  const c = await db.get('customers', id); if (!c) return;
  const P = editPair(visit), oldC = P.customerId;
  Object.assign(P, { customerId: c.id, kunde: strip(c), kPicked: c.name || '' });
  await saveVisit();
  await dropIfUnused('customers', oldC);
  const n = await addDoorsOfPair(visit, P);
  await renderVisitEdit(); if (DESK) renderNav(); // Seitenleiste zeigt den Termin mit neuem Kunden / Objekt
  if (n) snack(L(`${n === 1 ? '1 Tür' : `${n} Türen und Tore`} als Wartung hinzugefügt. Nicht gewollte mit × entfernen.`, `${n === 1 ? '1 door' : `${n} doors and gates`} added as maintenance. Remove unwanted ones with ×.`) + wpSkipTxt());
  else if (wpSkipped) snack(wpSkipTxt().trim());
  document.querySelector('main input[data-suggest]')?.focus();
}

function refreshPairChip() {
  const el = document.querySelector(`.pair-chips [data-id="${visit.editPair}"]`);
  if (el) el.firstChild.nodeValue = pairLabel(editPair(visit)) + ' ';
}
let visitTimer = null;
// Paare, in denen gerade der Kundenname getippt wurde
const kunTyped = new Set();
// Jeder Kunde im Termin bekommt seinen eigenen Datensatz. Sonst schreibt saveVisit zwei Namen
// nacheinander in denselben Kunden, der letzte gewinnt, und der andere Kunde fehlt in der Kundenliste.
// Ergebnis: Paar-ID → bisherige Kunden-ID, für die Paare, die einen neuen Kunden bekommen haben.
function keepKundenApart(v) {
  const moved = new Map();
  // Übernommenen Kunden überschrieben („Oder weitertippen: neuer Kunde“): neuer Kunde statt Umbenennen
  for (const p of v.pairs) {
    if (kunTyped.has(p.id) && p.kPicked != null && normTxt(p.kunde?.name).trim() !== normTxt(p.kPicked).trim()) {
      moved.set(p.id, p.customerId); p.customerId = uid(); delete p.kPicked;
    }
  }
  kunTyped.clear();
  // Ältere Termine: zwei Paare mit derselben Kunden-ID, aber verschiedenen Namen. Das erste Paar behält den Kunden.
  const first = new Map();
  for (const p of v.pairs) {
    const f = first.get(p.customerId);
    if (!f) { first.set(p.customerId, p); continue; }
    if (normTxt(f.kunde?.name).trim() === normTxt(p.kunde?.name).trim()) continue;
    if (!moved.has(p.id)) moved.set(p.id, p.customerId);
    p.customerId = uid(); delete p.kPicked;
  }
  return moved;
}
function saveVisitSoon() { clearTimeout(visitTimer); markUnsaved(); visitTimer = setTimeout(saveVisit, 400); }
async function saveVisit() {
  clearTimeout(visitTimer); visitTimer = null;
  const v = visit;
  if (!v) return;
  ensurePairs(v);
  const moved = keepKundenApart(v);
  // Felder des ersten Paars zusätzlich oben ablegen (für ältere Programmteile und Suche)
  if (v.pairs?.length) Object.assign(v, { customerId: v.pairs[0].customerId, siteId: v.pairs[0].siteId, kunde: v.pairs[0].kunde, objekt: v.pairs[0].objekt });
  await db.put('visits', v);
  // Kunde und Objekt jedes Paars als eigene Datensätze, und in die offenen Protokolle des jeweiligen Paars übernehmen
  ensurePairs(v);
  for (const p of v.pairs) {
    await db.put('customers', { ...(await db.get('customers', p.customerId) || {}), id: p.customerId, ...p.kunde });
    const os = await db.get('sites', p.siteId) || {};
    await db.put('sites', { ...os, id: p.siteId, customerId: os.customerId || p.customerId, ...p.objekt });
  }
  // Offene Protokolle der Türen im Termin bekommen die geänderten Angaben von Kunde und Objekt
  const R = await visitRows(v), its = await db.all('inspections');
  for (const r of R.doors) {
    const p = pairById(v, r.pairId); if (!p) continue;
    for (const i of its.filter(i => i.gateId === r.id)) {
      let ch = false;
      if (moved.get(p.id) && moved.get(p.id) === i.customerId) { i.customerId = p.customerId; ch = true; }
      if (ch) await db.put('inspections', i);
    }
    if (moved.get(p.id) && r.gate.customerId === moved.get(p.id)) { r.gate.customerId = p.customerId; await saveGate(r.gate); }
  }
  // Neueste Protokolle aller Türen an diesen Objekten und bei diesen Kunden bekommen die neuen Angaben (auch Türen, die nicht im Termin sind)
  for (const p of v.pairs) await stammToProtos({ siteId: p.siteId, customerId: p.customerId });
  showSaved();
}
async function pickSite(siteId) {
  clearTimeout(visitTimer);
  const st = await db.get('sites', siteId); if (!st) return;
  const c = await db.get('customers', st.customerId) || {};
  const P = editPair(visit), oldS = P.siteId, oldC = P.customerId;
  Object.assign(P, { siteId: st.id, customerId: st.customerId || P.customerId, objekt: strip(st), ...(st.customerId ? { kunde: strip(c), kPicked: c.name || '' } : {}) });
  await saveVisit();
  await dropIfUnused('sites', oldS);
  if (oldC !== P.customerId) await dropIfUnused('customers', oldC);
  // Alle bekannten Türen dieses Kunden an dem Objekt kommen als Wartung dazu; nicht gewollte einfach entfernen
  const n = await addDoorsOfPair(visit, P);
  await renderVisitEdit(); if (DESK) renderNav(); // Seitenleiste zeigt den Termin mit neuem Kunden / Objekt
  if (n) snack(L(`${n === 1 ? '1 Tür' : `${n} Türen und Tore`} als Wartung hinzugefügt. Nicht gewollte mit × entfernen.`, `${n === 1 ? '1 door' : `${n} doors and gates`} added as maintenance. Remove unwanted ones with ×.`) + wpSkipTxt());
  else if (wpSkipped) snack(wpSkipTxt().trim());
  document.querySelector('main input[data-suggest]')?.focus();
}
// Tür in den Termin: als Wartung. Eine neue Tür ist nur die Tür mit ihren Grunddaten, ohne Protokoll;
// Protokolle legt man in der Tür selbst an („＋ Protokoll“, mit beliebigem Datum).
async function addGateToVisit(gateId, kind = 'tor', pair = null) {
  const v = ensurePairs(visit), p = pair || editPair(v);
  if (gateId) return { todo: await addTodo(v, { typ: 'wartung', gateId, pairId: p.id }) };
  const g = { id: uid(), siteId: p.siteId, customerId: p.customerId || null, templateId: (BY_KIND[kind] || TEMPLATE_TORE).id, data: {} };
  await saveGate(g);
  const todo = await addTodo(v, { typ: 'wartung', gateId: g.id, pairId: p.id });
  return { todo, id: g.id };
}
// Tür für ein Protokoll sicherstellen (ältere Protokolle ohne Tür)
async function ensureGateFor(i) {
  if (i.gateId && await db.get('gates', i.gateId)) return i.gateId;
  if (!i.siteId) return null;
  const g = { id: uid(), siteId: i.siteId, customerId: i.customerId, templateId: i.templateId, data: doorData(i), createdFrom: i.id, secOn: { ...(i.secOn || {}) } };
  await saveGate(g); i.gateId = g.id; i.freshGate = true; await db.put('inspections', i);
  return g.id;
}
// Termin für eine Tür anlegen, mit ihrem Kunden und Objekt; die Tür kommt als Wartung hinein
async function newVisitForGate(gid) {
  const g = await db.get('gates', gid); if (!g) return;
  const site = (g.siteId && await db.get('sites', g.siteId)) || {}, cust = (g.customerId && await db.get('customers', g.customerId)) || {};
  const v = ensurePairs({ id: uid(), datum: todayDE(), agName: '', pairs: [{ id: uid(), customerId: g.customerId || uid(), siteId: g.siteId || uid(), kunde: strip(cust), objekt: strip(site), ...(g.customerId ? { kPicked: cust.name || '' } : {}) }] });
  await db.put('visits', v);
  visit = v;
  await addGateToVisit(g.id, gateKind(g), v.pairs[0]);
  location.hash = `#/t/${v.id}/edit`;
  setTimeout(() => snack('Termin angelegt. Datum bei Bedarf ändern.'), 250);
}
// Protokolle der Türen eines Termins als „Auf Papier unterschrieben“ markieren (z. B. einen alten Termin nachtragen).
// Nur Protokolle mit mindestens einem Häkchen und ohne Unterschrift. Abgehakt wird dabei nichts, das entscheidet man selbst.
async function visitOpenProtos(v) { return (await visitRows(v)).doors.map(r => r.proto).filter(i => i && dateKey(i.datum) >= dateKey(v.datum)); }
const signable = (i) => !isSigned(i) && Object.values(i.answers || {}).some(a => a.s);
async function signAllAsk(vid) {
  const v = await db.get('visits', vid); if (!v) return;
  const go = (await visitOpenProtos(v)).filter(signable);
  const sheet = document.getElementById('sheet');
  sheet.innerHTML = `<div class="sheet-inner">
    <div class="sheet-grab"></div>
    <h2 class="sheet-h">Alle als auf Papier unterschrieben markieren?</h2>
    ${go.length ? `<p>${L(`<b>${go.length} ${go.length === 1 ? 'Protokoll' : 'Protokolle'}</b> mit Häkchen und noch ohne Unterschrift ${go.length === 1 ? 'bekommt' : 'bekommen'} „Auf Papier unterschrieben“.`, `<b>${cnt(go.length, 'Protokoll', 'Protokolle')}</b> with ticks and no signature yet will be marked “Signed on paper”.`)}</p>` : '<p>Kein Protokoll mit Häkchen ohne Unterschrift in diesem Termin.</p>'}
    ${go.length ? `<button class="big-btn primary" data-act="signAll" data-id="${v.id}">✍ ${L(`${go.length} markieren`, `Mark ${go.length}`)}</button>` : ''}
    <button class="big-btn" data-act="cancelDel">Abbrechen</button>
  </div>`;
  sheet.classList.add('show');
}
async function signAll(vid) {
  closeJump();
  const v = await db.get('visits', vid); if (!v) return;
  if (insp) await saveNow();
  let n = 0;
  for (const i of (await visitOpenProtos(v)).filter(signable)) {
    if (dateKey(i.datum) === '0000') i.datum = v.datum || todayDE();
    i.sig ||= { ag: {}, an: {} };
    i.sig.ag = { ...(i.sig.ag || {}), paper: true, absent: false };
    if (insp?.id === i.id) insp.sig = i.sig;
    await db.put('inspections', i);
    await syncMaster(i);
    n++;
  }
  buzz([20, 60, 20]);
  if (visit?.id === vid) renderVisit();
  snack(L(`${n} ${n === 1 ? 'Protokoll' : 'Protokolle'} als auf Papier unterschrieben markiert.`, `${cnt(n, 'Protokoll', 'Protokolle')} marked as signed on paper.`));
}
// Datum des Termins geändert: offene Protokolle mit dem alten Termin-Datum ziehen mit
let visitDatum0 = null;
async function syncVisitDatum() {
  const old = visitDatum0; visitDatum0 = null;
  if (!visit || old == null || dateKey(old) === dateKey(visit.datum)) return;
  for (const i of await visitOpenProtos(visit)) {
    if (dateKey(i.datum) !== dateKey(old)) continue;
    i.datum = visit.datum;
    await refreshPrev(i);
    await db.put('inspections', i);
  }
}
// Datum im Protokoll geändert: „letztes Mal“ neu bestimmen
async function onInspDatum() {
  if (!insp) return;
  if (!(await refreshPrev(insp))) return;
  await saveNow();
  renderStepKeepScroll();
  snack(insp.prevDatum ? L(`Letztes Mal ist jetzt das Protokoll vom ${insp.prevDatum}.`, `Last time is now the report of ${insp.prevDatum}.`) : 'Vor diesem Datum gibt es kein Protokoll.');
}

// Letzte Seite im Termin: zur nächsten Tür im Termin, deren Wartung noch nicht abgehakt ist (gleiches Paar zuerst)
async function nextInVisit() {
  await leaveInsp();
  const vid = ctxVid(), v = vid && ensurePairs(await db.get('visits', vid));
  if (!v) return (location.hash = insp?.gateId ? `#/d/${insp.gateId}` : '#/');
  const doors = sortItems((await visitRows(v)).doors, v).map(([r]) => r);
  const idx = doors.findIndex(r => r.id === insp.gateId), cur = doors[idx];
  const rest = [...doors.slice(idx + 1), ...doors.slice(0, Math.max(idx, 0))].filter(r => r.id !== insp.gateId && r.wartung && !r.wartung.done);
  const next = rest.find(r => r.pairId === cur?.pairId) || rest[0];
  visit = v;
  if (next) { insp = null; return openWartung(next.id, v); }
  location.hash = `#/t/${v.id}`;
  setTimeout(() => snack('Alle anderen Wartungen dieses Termins sind abgehakt.'), 200);
}

// ---------- Objekte und Türen (Register) ----------
// Türen und Tore sind eigene Datensätze (Store „gates“). Jede zeigt auf ihr Objekt (siteId) und ihren Kunden (customerId),
// denn an einem Objekt kann es für verschiedene Türen verschiedene Kunden geben.
// Termine und Protokolle zeigen nur auf die Tür, sie enthalten sie nicht.
// Ein Protokoll zählt (für „letztes Mal“ und „zuletzt geprüft“), sobald etwas darin eingetragen ist. Ein Abschließen gibt es nicht.
// Ein altes Protokoll nachtragen = Termin mit dem alten Datum, Tür dazu, ausfüllen, als unterschrieben markieren.
const gateUnit = (g) => unitOf({ templateId: g.templateId, header: g.data || {} });
const gateKind = (g) => TEMPLATES[g.templateId]?.kind || 'tor';
// Etage ist ein Türfeld wie die anderen, liegt an der Tür aber als gate.etageId (Pläne, Listen und Filter lesen es dort).
// gateVal/setGateVal lesen und schreiben jedes Türfeld an der richtigen Stelle; fmtDoorVal zeigt die Etage mit Namen.
const isEtF = (key) => key === 'etageId';
// Wartungspflicht: Ja ist der Normalfall und wird nicht gespeichert. Nein steht als gate.keineWartung = true an der Tür,
// dazu freiwillig ein Grund (gate.wpGrund). Für Excel-Import und Werte-Vergleich als Pseudo-Gruppe „wp“ (pflicht, grund).
const noWp = (g) => g?.keineWartung === true;
const WP_GRUENDE = ['Bestandsschutz', 'kein Prüfobjekt', 'außer Betrieb', 'stillgelegt'];
const wpPill = (g) => noWp(g) ? `<span class="pill wp-pill" ${g.wpGrund ? `title="${esc(g.wpGrund)}"` : ''}>keine Wartungspflicht</span>` : '';
// Eine Wartung an einer Tür ohne Wartungspflicht zählt nicht zu „x von y erledigt“ (Listen, die Aufgaben zählen)
const countsTodo = (t, gById) => !(t.typ === 'wartung' && t.gateId && noWp(gById.get(t.gateId)));
const gateVal = (g, gid, key) => isEtF(key) ? (g?.etageId || '') : gid === 'wp' ? (key === 'pflicht' ? (noWp(g) ? 'Nein' : '') : g?.wpGrund || '') : g?.data?.[gid]?.[key];
function setGateVal(g, gid, key, v) {
  if (isEtF(key)) g.etageId = blank(v) ? null : v;
  else if (gid === 'wp') { if (key === 'pflicht') setWp(g, v !== 'Nein', g.wpGrund); else if (!blank(v)) setWp(g, false, v); else if (noWp(g)) setWp(g, false, ''); }
  else ((g.data ||= {})[gid] ||= {})[key] = v;
}
// Wartungspflicht setzen; gibt die Änderungen für das Änderungsprotokoll der Tür zurück
function setWp(g, ja, grund = '') {
  const ch = [], oj = !noWp(g), og = g.wpGrund || '';
  grund = ja ? '' : String(grund ?? '').trim();
  if (oj !== ja) ch.push({ field: 'Wartungspflicht', from: oj ? 'Ja' : 'Nein', to: ja ? 'Ja' : 'Nein' });
  if (og !== grund && !(oj !== ja && !og && !grund)) ch.push({ field: 'Grund (keine Wartungspflicht)', from: og || '(leer)', to: grund || '(leer)' });
  if (ja) delete g.keineWartung; else g.keineWartung = true;
  if (grund) g.wpGrund = grund; else delete g.wpGrund;
  return ch;
}
const fmtDoorVal = (key, v, site = ctxSite) => isEtF(key) && !blank(v) ? (floorName(site, v) || '(gelöschte Etage)') : v;
// Alle Türfelder einer Tür als Kopie (mit Etage), z. B. für ein neues Protokoll
function gateDataFull(g) {
  const d = structuredClone(g?.data || {}), ug = (TEMPLATES[g?.templateId] || TEMPLATE_TORE).unit.group;
  if (g?.etageId) (d[ug] ||= {}).etageId = g.etageId;
  return d;
}
const doorFields = (t) => (t || TEMPLATE_TORE).header.filter(g => g.scope === 'gate').flatMap(g => g.fields.filter(f => !f.perInspection).map(f => [g.id, f]));
const blank = (x) => x === undefined || x === null || x === '';
function doorData(i) {
  const d = {};
  for (const [gid, f] of doorFields(TEMPLATES[i.templateId])) { const v = i.header?.[gid]?.[f.key]; if (!blank(v) && !isEtF(f.key)) (d[gid] ||= {})[f.key] = v; }
  return d;
}
const protoAt = (i) => String(i?.finishedAt || i?.createdAt || '');
const protoSort = (a, b) => dateKey(b.datum).localeCompare(dateKey(a.datum)) || protoAt(b).localeCompare(protoAt(a));
// Etwas eingetragen? (Häkchen, Bemerkungen, Unterschrift; alte abgeschlossene Protokolle zählen immer)
const isReal = (i) => !!(i && (i.status === 'done' || i.status === 'wartet' || isSigned(i) || (i.remarks || '').trim() || Object.values(i.answers || {}).some(a => a.s)));
const protosOf = (gid, inspections) => inspections.filter(i => i.gateId === gid && isReal(i)).sort(protoSort);
// Offene Prüfpunkte (ohne o.B./B./n.v.) in den eingeschalteten Abschnitten
// Offene Punkte: nur in eingeschalteten Abschnitten, die nicht mit „✓ Geprüft“ bestätigt sind
// (wie die Abschnitts-Häkchen im Protokoll; beim Tor heißt ein leerer Punkt „trifft nicht zu“).
// Ein von Hand zurückgenommener Abschnitt („nicht geprüft“, obwohl alles ausgefüllt) zählt als ein offener Punkt.
function openCount(i) {
  const t = TEMPLATES[i.templateId] || TEMPLATE_TORE, secs = t.sections.filter(x => !secOff(x, i));
  return secs.filter(x => i.checked?.[x.id] !== true).flatMap(x => x.items).filter(isCheck).filter(it => !i.answers?.[it.id]?.s).length
    + secs.filter(x => i.checked?.[x.id] === false).length;
}
// Folgt das Protokoll der Tür? Nur das neueste einer Tür; ältere behalten ihre Werte von damals.
// Ein Protokoll im anderen Formular (Tür später in ein Tor umgewandelt oder umgekehrt) folgt der Tür nicht mehr
async function isLive(i) {
  if (!i.gateId) return true;
  const g = await db.get('gates', i.gateId);
  if (g && g.templateId !== i.templateId) return false;
  return !(await db.all('inspections')).some(x => x.id !== i.id && x.gateId === i.gateId && isBefore(i, x));
}
const isSigned = (i) => !!(i?.sig?.ag?.img || i?.sig?.ag?.paper || i?.legacyDone);
// Unterschriften-Teil im Abschluss ein-/ausschaltbar (insp.sigOn). Neue Protokolle: wie zuletzt eingestellt, sonst aus.
// Ältere Protokolle ohne Schalter: an, wenn dort schon unterschrieben oder etwas eingetragen wurde.
const hasSigData = (i) => !!(i?.sig?.ag?.img || i?.sig?.ag?.paper || i?.sig?.ag?.absent || i?.sig?.an?.img);
const sigOn = (i = insp) => !i?.vorlage && (i?.sigOn ?? hasSigData(i));
// Umstellung (v77): alte Papierprotokolle werden normale Protokolle, „Auf Papier unterschrieben“.
// Was vorher schon abgeschlossen war, bleibt abgeschlossen, auch ohne Unterschrift. Läuft beim Start und nach dem Einspielen; doppelt schadet nicht.
async function migrateSigned() {
  const touched = new Set();
  for (const i of await db.all('inspections')) {
    if (i.paper) {
      delete i.paper; delete i.returnTo;
      i.sig ||= { ag: {}, an: {} }; i.sig.ag = { ...(i.sig.ag || {}), paper: true, absent: false };
    } else if (i.status === 'done' && !isSigned(i)) i.legacyDone = true;
    else continue;
    await db.put('inspections', i);
    if (i.gateId) touched.add(i.gateId);
  }
  for (const g of await db.all('gates')) if (touched.has(g.id) || 'lastPaper' in g) await saveGate(g, { last: true });
}
// Reparatur (v148): Durch einen Fehler beim Speichern konnten Türdaten (z. B. die Tor-Nr.) still verschwinden.
// Einmal je Gerät: leere Türfelder aus dem jüngsten Protokoll dieser Tür, das dort einen Wert hat, wieder eintragen.
// Nicht, wenn das Feld laut Änderungsprotokoll absichtlich geleert wurde. Jede Reparatur steht unter „Änderungen“ der Tür.
async function migrateRestoreLost() {
  if (settings.get('restoreLost148', false)) return 0;
  const all = await db.all('inspections');
  let n = 0;
  for (const g of await db.all('gates')) {
    const protos = all.filter(i => i.gateId === g.id && i.id !== g.createdFrom).sort(protoSort);
    if (!protos.length) continue;
    const changes = [];
    for (const [gid, f] of doorFields(TEMPLATES[g.templateId])) {
      if (isEtF(f.key) || !blank(gateVal(g, gid, f.key))) continue;
      if ((g.log || []).some(l => l.field === f.label && (l.to === '(leer)' || l.to === ''))) continue;
      const src = protos.find(i => !blank(i.header?.[gid]?.[f.key]));
      if (!src) continue;
      const v = src.header[gid][f.key];
      setGateVal(g, gid, f.key, v);
      changes.push({ field: f.label, from: '(leer)', to: v });
    }
    if (!changes.length) continue;
    logDoor(g, changes, 'automatisch wiederhergestellt');
    await saveGate(g); n += changes.length;
  }
  settings.set('restoreLost148', true);
  return n;
}
// Umstellung (v101): Kopierte Türen sind ganz normale Türen. Alte Vermerke „Kopie von …“ an Protokollen und
// „kopiert von …“ an 📌-Einträgen entfernen. Doppelt laufen schadet nicht.
async function migrateKopie() {
  for (const i of await db.all('inspections')) {
    if (!('kopie' in i || 'prevKopie' in i || 'copiedFrom' in i || 'nrNext' in i || 'nrFrom' in i)) continue;
    for (const k of ['kopie', 'prevKopie', 'copiedFrom', 'nrNext', 'nrFrom']) delete i[k];
    await db.put('inspections', i);
  }
  for (const g of await db.all('gates')) {
    if (!(g.todos || []).some(t => /kopiert von /.test(t.src || ''))) continue;
    g.todos = g.todos.map(t => ({ ...t, src: (t.src || '').replace(/\s*·?\s*kopiert von .*$/, '') }));
    await db.put('gates', g);
  }
}
// Liegt Protokoll x vor ref? Nach dem Datum der Prüfung, am selben Tag nach dem Zeitpunkt des Abschlusses.
function isBefore(x, ref) {
  const a = dateKey(x.datum), b = dateKey(ref.datum);
  return a < b || (a === b && (!protoAt(ref) || protoAt(x) < protoAt(ref)));
}
// Jüngstes erledigtes Protokoll der Tür; mit before nur solche, die davor liegen (für „letztes Mal“)
// tplId: nur Protokolle im selben Formular (nach Umwandeln Tür ↔ Tor passen die Prüfpunkte nicht zum „letzten Mal“)
async function latestProto(gid, exclId = null, before = null, tplId = null) { return protosOf(gid, await db.all('inspections')).find(i => i.id !== exclId && (!before || isBefore(i, before)) && (!tplId || i.templateId === tplId)) || null; }
const hasName = (s) => !!(s?.name || s?.strasse);
const sname = (s) => [s?.name, s?.strasse].filter(Boolean).join(', ') || 'Objekt ohne Namen';
const anDer = (kind) => kind === 'tuer' ? 'an der Tür' : 'am Tor';
const zuDer = (noun) => noun === 'Tor' ? 'Zum Tor' : `Zur ${noun}`;
// Am PC: „Zum Tor“ / „Zur Tür“ oben links neben Drucken (statt im ⋯-Menü)
const doorBtnTop = (cls, text) => insp?.gateId ? `<a class="${cls} lk" href="#/d/${insp.gateId}" data-act="menuGo" data-href="#/d/${insp.gateId}" title="${L(`${zuDer(unitOf(insp).noun)} (Daten und alle Protokolle)`, `To ${lc(unitOf(insp).noun)} (data and all reports)`)}" aria-label="${zuDer(unitOf(insp).noun)}">${text ? `🚪 ${zuDer(unitOf(insp).noun)}` : '🚪'}</a>` : '';
const changeText = (list) => list.map(c => `${c.field} ${c.from} → ${c.to}`).join(', ');

// Tür speichern; Anzeige- und Suchtext neu berechnen, bei last: true auch „zuletzt geprüft“
async function saveGate(g, { last = false } = {}) {
  if (last) { const lp = protosOf(g.id, await db.all('inspections'))[0]; g.lastInspectionId = lp?.id || null; g.lastInspected = lp?.datum || ''; delete g.lastPaper; }
  const site = (g.siteId && await db.get('sites', g.siteId)) || {}, cust = (g.customerId && await db.get('customers', g.customerId)) || {};
  const u = gateUnit(g);
  Object.assign(g, {
    standort: u.standort || '',
    label: `${site.name || site.strasse || cust.name || ''} · ${u.standort || (u.nr ? `${u.nrLabel} ${u.nr}` : '')}`,
    sub: [unitSub(u), g.lastInspected && `zuletzt ${g.lastInspected}`].filter(Boolean).join(' · '), // i18n-ok: gespeicherter Wert, beim Anzeigen übersetzt (SUBS)
    search: [cust.name, site.name, site.strasse, site.plzOrt, u.standort, u.nr, u.typ].join(' '),
  });
  return db.put('gates', g);
}
// Daten in die Tür übernehmen. Leere Felder werden gefüllt; ein anderer Wert ersetzt den alten (außer fillOnly) und wird gemeldet.
function applyDoorData(g, data, { fillOnly = false } = {}) {
  const changes = [];
  g.data ||= {};
  for (const [gid, f] of doorFields(TEMPLATES[g.templateId])) {
    const nv = data[gid]?.[f.key], ov = gateVal(g, gid, f.key);
    if (blank(nv) || nv === ov || (!blank(ov) && fillOnly)) continue;
    setGateVal(g, gid, f.key, nv);
    if (!blank(ov)) changes.push({ field: f.label, from: fmtDoorVal(f.key, ov), to: fmtDoorVal(f.key, nv) });
  }
  return changes;
}
function logDoor(g, changes, src) {
  if (!changes.length) return;
  const at = new Date().toISOString();
  g.log = [...(g.log || []), ...changes.map(c => ({ at, datum: todayDE(), src, ...c }))].slice(-300);
}
// Neue Tür aus einem offenen Protokoll: solange sie nur dort existiert, bekommt sie dessen Angaben.
// Nur Felder, die im Protokoll seit dem letzten Abgleich (sent) geändert wurden. Früher wurden alle Türdaten durch die
// des Protokolls ersetzt: eine auf der Türseite, auf dem Plan oder per Excel eingetragene Tor-Nr. war dann wieder weg.
async function syncFreshGate(i, sent = null) {
  const g = await db.get('gates', i.gateId);
  if (!g || g.createdFrom !== i.id) { i.freshGate = false; return; }
  const norm = (v) => blank(v) ? '' : v;
  for (const [gid, f] of doorFields(TEMPLATES[g.templateId || i.templateId])) {
    if (isEtF(f.key)) continue;
    const pv = norm(i.header?.[gid]?.[f.key]);
    if (pv === norm(sent?.[gid]?.[f.key])) continue; // im Protokoll nicht geändert: Wert der Tür bleibt
    if (pv === '' && !sent) continue; // ohne bekannten Stand nie leeren
    if (pv === '') { if (g.data?.[gid]) delete g.data[gid][f.key]; } else setGateVal(g, gid, f.key, pv);
  }
  g.siteId = i.siteId; g.customerId = i.customerId;
  if (i.secOn) g.secOn = { ...i.secOn };
  await saveGate(g);
}
// Umgekehrt: was an der neuen Tür eingetragen wurde (Türseite, Plan, Excel), erscheint im Protokoll,
// solange das Protokoll das Feld nicht selbst geändert hat.
function pullFreshGate(i, g) {
  const norm = (v) => blank(v) ? '' : v;
  i.freshSent ||= doorData(i);
  for (const [gid, f] of doorFields(TEMPLATES[i.templateId])) {
    if (isEtF(f.key)) continue;
    const gv = norm(gateVal(g, gid, f.key)), pv = norm(i.header?.[gid]?.[f.key]);
    if (gv === pv || pv !== norm(i.freshSent[gid]?.[f.key])) continue;
    (i.header[gid] ||= {})[f.key] = gv;
    if (gv === '') { if (i.freshSent[gid]) delete i.freshSent[gid][f.key]; } else (i.freshSent[gid] ||= {})[f.key] = gv;
  }
}
// Beim Öffnen eines offenen Protokolls: neue Angaben der Tür (z. B. aus einem nachgetragenen alten Protokoll) und das
// jüngste Protokoll als „letztes Mal“ übernehmen. Eigene Eingaben bleiben unangetastet.
async function refreshFromDoor(i) {
  const g = await db.get('gates', i.gateId); if (!g) return;
  // Kunde und Objekt: aktueller Stand (z. B. im Termin geänderte Adresse)
  if (i.siteId) takeStamm(i.header ||= {}, 'objekt', await db.get('sites', i.siteId));
  if (i.customerId) takeStamm(i.header ||= {}, 'kunde', await db.get('customers', i.customerId));
  i.freshGate = g.createdFrom === i.id;
  if (i.freshGate) return pullFreshGate(i, g);
  i.gateBase ||= {};
  // Abschnitts-Schalter der Tür übernehmen, wo in diesem Protokoll noch nichts eingetragen ist
  if (g.secOn && i.secOn) for (const x of TEMPLATES[i.templateId].sections) {
    if (g.secOn[x.id] === undefined) continue;
    if (!x.items.some(it => i.answers[it.id])) i.secOn[x.id] = g.secOn[x.id];
  }
  if (g.secOn && i.secOn) for (const [k, v] of Object.entries(g.secOn)) if (k.startsWith('h.')) i.secOn[k] = v;
  // Umstellung: Felder, die in diesem Protokoll schon von Hand anders eingetragen wurden, bleiben freigegeben
  if (!i.ownInit) {
    i.own ||= {};
    for (const [gid, f] of doorFields(TEMPLATES[i.templateId])) {
      const v = i.header[gid]?.[f.key];
      if (!blank(v) && v !== i.gateBase[gid]?.[f.key]) i.own[ownKey(gid, f.key)] = true;
    }
    i.ownInit = true;
  }
  // Gesperrte Felder zeigen immer den aktuellen Stand der Tür
  // Auch Löschen zählt: war der Wert von der Tür und ist er dort jetzt leer, wird er auch hier leer.
  for (const [gid, f] of doorFields(TEMPLATES[i.templateId])) {
    const gv = gateVal(g, gid, f.key), before = i.gateBase[gid]?.[f.key];
    (i.gateBase[gid] ||= {})[f.key] = blank(gv) ? '' : gv;
    if (i.own?.[ownKey(gid, f.key)]) continue;
    if (!blank(gv)) (i.header[gid] ||= {})[f.key] = gv;
    else if (!blank(before) && i.header[gid]?.[f.key] === before) i.header[gid][f.key] = '';
  }
  await refreshPrev(i);
}
// „Letztes Mal“ neu bestimmen: jüngstes Protokoll der Tür vor dem Datum dieses Protokolls.
// Ändert sich das Datum, wechselt der Vergleich mit. Übernommene Messwerte wechseln mit, eigene Eingaben bleiben.
async function refreshPrev(i) {
  if (!i.gateId) return false;
  const lp = await latestProto(i.gateId, i.id, i, i.templateId);
  if ((lp?.id || null) === (i.prevId || null) && (lp || !i.prev)) return false;
  const old = i.prev || {};
  Object.assign(i, { prev: lp ? structuredClone(lp.answers || {}) : null, prevDatum: lp?.datum || null, prevRemarks: lp?.remarks || '', prevId: lp?.id || null });
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  for (const id of new Set([...Object.keys(old), ...Object.keys(i.prev || {})])) {
    const a = i.answers[id], ox = old[id]?.x, nx = i.prev?.[id]?.x;
    if (a?.x !== undefined && a.x !== '' && !same(a.x, ox)) continue; // selbst eingetragen
    if (nx !== undefined && nx !== '') (i.answers[id] ||= {}).x = structuredClone(nx);
    else if (a && a.x !== undefined) delete a.x;
  }
  return true;
}
// Türdaten im offenen Protokoll: Die Werte kommen von der Tür und sind gesperrt (grau).
// ✎ gibt ein Feld für dieses Protokoll frei (insp.own). Weicht es dann von der Tür ab: ↺ zurück auf den Türwert,
// „→ An Tür“ schreibt den Wert in die Tür. Nur dieser Knopf ändert Werte der Tür; beim Verlassen werden dort nur leere Felder gefüllt.
const ownKey = (gid, key) => `${gid}.${key}`;
const doorLocked = (gid, key) => !!insp && insp.live !== false && !!insp.gateId && !insp.freshGate
  && !insp.own?.[ownKey(gid, key)] && !blank(insp.gateBase?.[gid]?.[key]);
function doorDiffers(gid, key) {
  if (!insp || insp.live === false || !insp.gateId || insp.freshGate) return false;
  const b = insp.gateBase?.[gid]?.[key], v = insp.header[gid]?.[key];
  return !blank(v) && v !== b || (!blank(b) && blank(v) && !!insp.own?.[ownKey(gid, key)]);
}
const unlockBtn = (gid, key) => doorLocked(gid, key) ? `<button type="button" class="unlock-btn" data-act="doorUnlock" data-h="${gid}.${key}" title="${L(`Kommt ${tpl.kind === 'tuer' ? 'von der Tür' : 'vom Tor'}. Antippen, um es in diesem Protokoll zu ändern.`, `Comes from the ${tpl.kind === 'tuer' ? 'door' : 'gate'}. Tap to change it in this report.`)}" aria-label="Ändern">✎</button>` : '';
function chgNote(gid, key) {
  const show = doorDiffers(gid, key), b = insp.gateBase?.[gid]?.[key];
  return `<span class="chg-note ${show ? '' : 'hidden'}" id="cn-${gid}-${key}">${show ? `ⓘ ${blank(b) ? L(`${anDer(tpl.kind).replace(/^a/, 'A')} noch leer`, `Still empty on the ${tpl.kind === 'tuer' ? 'door' : 'gate'}`) : L(`${anDer(tpl.kind).replace(/^a/, 'A')}: „${esc(fmtDoorVal(key, b))}“`, `On the ${tpl.kind === 'tuer' ? 'door' : 'gate'}: “${esc(fmtDoorVal(key, b))}”`)}
    ${blank(b) ? '' : `<button type="button" class="mini-link" data-act="doorReset" data-h="${gid}.${key}">↺ Türwert</button>`}
    <button type="button" class="mini-link" data-act="doorPush" data-h="${gid}.${key}">${L(`→ An ${tpl.kind === 'tuer' ? 'Tür' : 'Tor'} übernehmen`, `→ Apply to ${tpl.kind === 'tuer' ? 'door' : 'gate'}`)}</button>` : ''}</span>`;
}
async function doorUnlock(h) {
  (insp.own ||= {})[h] = true; buzz(); await saveNow(); renderStepKeepScroll();
  setTimeout(() => { const el = document.querySelector(`input[data-h="${h}"]`); if (el) { el.focus(); el.select?.(); } }, 30);
}
async function doorResetGrp(grp) {
  const g = tpl.header.find(x => x.id === grp); if (!g) return;
  for (const f of g.fields.filter(f => !f.perInspection)) {
    (insp.header[grp] ||= {})[f.key] = insp.gateBase?.[grp]?.[f.key] ?? '';
    delete insp.own?.[ownKey(grp, f.key)];
  }
  buzz(); await saveNow(); renderStepKeepScroll();
  snack(L(`${g.title}: Daten ${tpl.kind === 'tuer' ? 'der Tür' : 'des Tors'} wiederhergestellt.`, `${T(g.title)}: ${tpl.kind === 'tuer' ? 'door' : 'gate'} data restored.`));
}
async function doorReset(h) {
  const [gid, key] = h.split('.');
  (insp.header[gid] ||= {})[key] = insp.gateBase?.[gid]?.[key] ?? '';
  delete insp.own?.[h]; buzz(); await saveNow(); renderStepKeepScroll();
}
// Geänderte Werte dieses Protokolls in die Tür schreiben (ein Feld, oder alle mit h = null)
async function doorPush(h) {
  const g = await db.get('gates', insp.gateId); if (!g) return;
  const keys = h ? [h] : doorFields(tpl).map(([gid, f]) => ownKey(gid, f.key)).filter(k => doorDiffers(...k.split('.')));
  const changes = [];
  g.data ||= {};
  for (const k of keys) {
    const [gid, key] = k.split('.'), f = doorFields(tpl).find(([x, ff]) => x === gid && ff.key === key)?.[1];
    const nv = insp.header[gid]?.[key] ?? '', ov = gateVal(g, gid, key);
    if (nv === (ov ?? '')) { delete insp.own?.[k]; continue; }
    setGateVal(g, gid, key, nv);
    if (isEtF(key) && insp.gateId === g.id) ctxEtage = g.etageId;
    changes.push({ field: f?.label || key, from: blank(ov) ? '(leer)' : fmtDoorVal(key, ov), to: blank(nv) ? '(leer)' : fmtDoorVal(key, nv) });
    (insp.gateBase[gid] ||= {})[key] = nv;
    delete insp.own?.[k];
  }
  if (!changes.length) return snack('Nichts zu übernehmen.');
  logDoor(g, changes, `Protokoll vom ${insp.datum || todayDE()}`);
  insp.doorChanges = [...(insp.doorChanges || []), ...changes];
  await saveGate(g); await saveNow(); buzz();
  renderStepKeepScroll();
  snack(L(`${tpl.kind === 'tuer' ? 'An der Tür' : 'Am Tor'} gespeichert: ${changeText(changes)}.`, `Saved on the ${tpl.kind === 'tuer' ? 'door' : 'gate'}: ${changeText(changes)}.`));
}
// Türseite: Werte aus dem jüngsten Protokoll übernehmen
function protoDiffs(g, i, site = null) {
  const out = [];
  for (const [gid, f] of doorFields(TEMPLATES[g.templateId])) {
    const nv = i.header?.[gid]?.[f.key], ov = gateVal(g, gid, f.key);
    if (!blank(nv) && nv !== ov) out.push({ gid, key: f.key, field: f.label, from: blank(ov) ? '(leer)' : fmtDoorVal(f.key, ov, site), to: fmtDoorVal(f.key, nv, site), val: nv });
  }
  return out;
}
async function doorTakeProto(iid, gateId) {
  const g = await db.get('gates', gateId), i = await db.get('inspections', iid); if (!g || !i) return;
  const d = protoDiffs(g, i, await db.get('sites', g.siteId)); if (!d.length) return;
  for (const c of d) setGateVal(g, c.gid, c.key, c.val);
  logDoor(g, d.map(({ field, from, to }) => ({ field, from, to })), `Protokoll vom ${i.datum || '–'} übernommen`);
  { for (const c of d) { (i.gateBase ||= {})[c.gid] ||= {}; i.gateBase[c.gid][c.key] = c.val; delete i.own?.[ownKey(c.gid, c.key)]; } await db.put('inspections', i); }
  await saveGate(g); buzz();
  const y = scrollY; await renderDoor(g.id); window.scrollTo(0, y);
  snack(`${L('Übernommen', 'Taken over')}: ${changeText(d)}.`);
}
// Ältere Protokolle behalten die Türdaten von damals. Hat die Tür inzwischen andere Daten (z. B. nach dem Duplizieren
// geändert oder gelöscht), gleicht „Türdaten übernehmen“ das Protokoll an.
let doorNow = null;
function oldDoorDiffs() {
  if (!insp || insp.live !== false || !doorNow || doorNow.id !== insp.gateId) return [];
  const out = [];
  for (const [gid, f] of doorFields(tpl)) {
    const dv = gateVal(doorNow, gid, f.key), pv = insp.header?.[gid]?.[f.key];
    if (blank(dv) ? !blank(pv) : dv !== pv) out.push({ gid, key: f.key, field: f.label, from: blank(pv) ? '(leer)' : fmtDoorVal(f.key, pv), to: blank(dv) ? '(leer)' : fmtDoorVal(f.key, dv), val: blank(dv) ? '' : dv });
  }
  return out;
}
function takeDoorBox(cls = '') {
  const d = oldDoorDiffs(); if (!d.length) return '';
  const n = tpl.kind === 'tuer' ? 'Tür' : 'Tor';
  return `<div class="chg-box take-door ${cls}"><b>ⓘ ${L(`${tpl.kind === 'tuer' ? 'Die Tür' : 'Das Tor'} hat jetzt andere Daten:`, `The ${tpl.kind === 'tuer' ? 'door' : 'gate'} now has different data:`)}</b> ${d.map(c => `${esc(c.field)} <s>${esc(c.from)}</s> → <b>${esc(c.to)}</b>`).join(', ')}
    <button class="tb-btn sm primary" data-act="takeDoor">${n}daten übernehmen</button></div>`;
}
async function takeDoor() {
  const d = oldDoorDiffs(); if (!d.length) return;
  for (const c of d) {
    (insp.header[c.gid] ||= {})[c.key] = c.val;
    ((insp.gateBase ||= {})[c.gid] ||= {})[c.key] = c.val;
    delete insp.own?.[ownKey(c.gid, c.key)];
  }
  await saveNow(); buzz();
  if (viewMode) renderView(); else renderStepKeepScroll();
  refreshChrome();
  snack(`${L('Übernommen', 'Taken over')}: ${changeText(d)}.`);
}
function updChgNote(gid, key) { const el = document.getElementById(`cn-${gid}-${key}`); if (el) el.outerHTML = chgNote(gid, key); }

// ----- Seiten -----
let regQuery = '', regKey = '', curSite = null, curDoor = null, doorBase = null, selDoors = new Set(), selItems = new Set(), selMode = false, selSite = null, focusNr = false;
let doorTimer = null, siteTimer = null, kp = null;
async function flushReg() {
  if (doorTimer) { clearTimeout(doorTimer); doorTimer = null; if (curDoor) await saveGate(curDoor); }
  if (siteTimer) { clearTimeout(siteTimer); siteTimer = null; if (curSite) await db.put('sites', curSite); }
}
async function regData() {
  const [sites, gates, custs, inspections, visits, todos] = await Promise.all(['sites', 'gates', 'customers', 'inspections', 'visits', 'aufgaben'].map(x => db.all(x)));
  return { sites, gates, custs, inspections, visits, todos, cById: new Map(custs.map(c => [c.id, c])), sById: new Map(sites.map(x => [x.id, x])) };
}
const kundenAt = (site, gates) => uniq([...gates.filter(g => g.siteId === site.id).map(g => g.customerId), site.customerId, ...(site.kundenIds || [])]);
function doorScore(g, q, R) {
  const nq = normNr(q), toks = normTxt(q).split(/\s+/).filter(Boolean);
  if (!toks.length) return 1;
  const u = gateUnit(g), nr = normNr(u.nr), d = g.data || {}, gg = d.tor || d.grund || {};
  const s = R.sById.get(g.siteId) || {}, c = R.cById.get(g.customerId) || {};
  let sc = 0;
  if (nr && nq) sc = nr === nq ? 100 : nr.startsWith(nq) ? 60 : nr.includes(nq) ? 40 : 0;
  const hay = normTxt([u.nr, u.standort, u.typ, gg.hersteller, gg.fabrNr, u.noun, s.name, s.strasse, s.plzOrt, c.name, floorName(s, g.etageId)].join(' '));
  if (toks.every(t => hay.includes(t))) sc = Math.max(sc, 10);
  return sc;
}
const byNr = (a, b) => (gateUnit(a).nr || '~').localeCompare(gateUnit(b).nr || '~', 'de', { numeric: true }) || (a.standort || '').localeCompare(b.standort || '', 'de');
const lastPill = (g) => g.lastInspected ? `<span class="pill">${esc(g.lastInspected)}</span>` : '<span class="pill">noch nie</span>';
function regDupSet(gates) {
  const key = (g) => { const n = normNr(gateUnit(g).nr); return n ? `${g.siteId}|${gateKind(g)}|${n}` : null; };
  const c = new Map(); gates.forEach(g => { const k = key(g); if (k) c.set(k, (c.get(k) || 0) + 1); });
  return new Set(gates.filter(g => c.get(key(g)) > 1).map(g => g.id));
}
const regDupPill = '<span class="pill red dup-pill" title="Diese Nummer gibt es an diesem Objekt mehrmals">doppelt</span>';
// Liegt die Tür auf einem Etagenplan? Dann gibt es überall 📍 „Auf dem Plan zeigen“
const onPlan = (g, st) => !!(g?.pos && floorsOf(st).some(f => f.id === g.pos.etageId && f.map));
const pinBtnRow = (gid) => DESK ? `<button class="ib" data-act="planFor" data-id="${gid}" title="Auf dem Plan zeigen">📍</button>` : `<button class="dup-btn pin-row" data-act="planFor" data-id="${gid}" aria-label="Auf dem Plan zeigen">📍</button>`;
// Eine Tür in einer Liste (Handy: Zeile, PC: Tabellenzeile)
// Wann die Tür angelegt wurde (von Hand, aus einem Protokoll oder aus Excel: egal), z. B. 09.12.2026 20:31
const createdTxt = (g) => { const d = g.createdAt && new Date(g.createdAt); return d && !isNaN(d) ? `${d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })} ${d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}` : ''; };
function doorRow(g, R, { site = false, kunde = false, sel = false, dup = false, created = false } = {}) {
  const u = gateUnit(g), s = R.sById.get(g.siteId), c = R.cById.get(g.customerId);
  const cb = sel ? `<input type="checkbox" class="sel-in" data-sel="${g.id}" ${selDoors.has(g.id) ? 'checked' : ''} aria-label="Auswählen">` : '';
  if (DESK) return `<tr class="dt-click" data-act="openDoor" data-id="${g.id}">${sel ? `<td class="cb">${cb}</td>` : ''}
    <td class="nw"><b>${esc(u.nr || '')}</b></td><td><span class="kind-tag ${gateKind(g)}">${esc(u.noun)}</span></td><td class="nw">${esc(floorName(s, g.etageId))}</td>
    <td><b>${esc(u.standort || '–')}</b>${dup ? ' ' + regDupPill : ''}${noWp(g) ? ' ' + wpPill(g) : ''}</td><td>${esc(u.typ || '')}</td>
    ${site ? `<td>${esc(sname(s))}</td>` : ''}${kunde ? `<td>${esc(c?.name || '')}</td>` : ''}<td class="nw">${lastPill(g)}</td><td class="nw muted small">${esc(createdTxt(g))}</td><td class="acts">${onPlan(g, s) ? pinBtnRow(g.id) : ''}</td></tr>`;
  return `<div class="gate-line">${sel ? `<label class="sel-cb">${cb}</label>` : ''}<a class="gate-row door-row lk" href="#/d/${g.id}" data-act="openDoor" data-id="${g.id}">
    <span class="gate-txt"><b>${u.nr ? `<span class="nr-tag">${esc(u.nr)}</span> ` : ''}${esc(u.standort || `${u.noun} ohne Standort`)}</b>${dup ? ' ' + regDupPill : ''}<br>
    <span class="muted small"><span class="kind">${esc(u.noun)}</span> ${esc([floorName(s, g.etageId), u.typ, site && sname(s), kunde && c?.name].filter(Boolean).join(' · '))}${created ? ` · ${L(`angelegt ${createdTxt(g)}`, `created ${createdTxt(g)}`)}` : ''}</span>${noWp(g) ? ' ' + wpPill(g) : ''}</span>
    ${lastPill(g)}</a>${onPlan(g, s) ? pinBtnRow(g.id) : ''}</div>`;
}
const doorHead = ({ site = false, kunde = false, sel = false } = {}) => `<thead><tr>${sel ? '<th class="cb"><input type="checkbox" class="sel-in" data-selall="1" title="Alle auswählen" aria-label="Alle auswählen"></th>' : ''}<th>Nr.</th><th>Art</th><th>Etage</th><th>Standort / Lage</th><th>Typ</th>${site ? '<th>Objekt</th>' : ''}${kunde ? '<th>Kunde</th>' : ''}<th>Zuletzt geprüft</th><th>Angelegt</th><th class="acts"></th></tr></thead>`;
const doorTable = (rows, opts) => DESK ? `<table class="dt">${doorHead(opts)}<tbody>${rows}</tbody></table>` : rows;
const regBar = (back, title, sub, right = '') => DESK
  ? `<header class="bar dk-tb">${back ? `<button class="tb-btn icon" data-act="menuGo" data-href="${back}" title="Zurück">‹</button>` : ''}<div class="bar-title"><span class="t">${title}</span>${sub ? `<span class="sub">${sub}</span>` : ''}</div>${right}${xBtn('tb-btn icon')}</header>`
  : `<header class="bar"><button class="icon-btn" data-act="menuGo" data-href="${back || '#/'}" aria-label="Zurück">‹</button><div class="bar-title">${sub ? `<span class="small muted block">${sub}</span>` : ''}${title}</div>${right}${xBtn()}</header>`;
const panel = (h, body, cls = '') => DESK ? `<section class="dk-panel ${cls}"><h2>${h}</h2>${body}</section>` : `<section class="card ${cls}"><h2>${h}</h2>${body}</section>`;

// Türenliste: gleiche Suche, Filter und Gruppierung auf „Türen und Tore“ und auf jedem Objekt.
// Auf einem Objekt (doorScope) ist das Objekt fest, gruppiert wird dort standardmäßig nach Etage.
const DF0 = { site: '', kunde: '', kind: '', herst: '', etage: '', wp: '', group: '', sort: '' };
let doorScope = null;
const getDF = () => {
  if (!doorScope) return { ...DF0, ...(settings.get('doorFilter', {}) || {}) };
  const s = settings.get('objFilter', {}) || {};
  return { ...DF0, group: 'etage', ...(s.id === doorScope ? s : {}), site: doorScope, id: doorScope };
};
const setDF = (F) => settings.set(doorScope ? 'objFilter' : 'doorFilter', doorScope ? { ...F, id: doorScope } : F);
const rerenderDL = () => doorScope ? renderObjekt(doorScope) : renderDoors();
const herstOf = (g) => { const d = g.data || {}; return (d.tor || d.grund || {}).hersteller || Object.values(d).find(x => x?.hersteller)?.hersteller || ''; };
const GROUPS = [['', 'nichts'], ['etage', 'Etage'], ['objekt', 'Objekt'], ['kunde', 'Kunde'], ['art', 'Art'], ['herst', 'Hersteller']];
function doorList(R, F, q) {
  const scoped = !!doorScope;
  const sitesUsed = R.sites.filter(x => x.name || x.strasse || R.gates.some(g => g.siteId === x.id)).sort((a, b) => sname(a).localeCompare(sname(b), 'de'));
  // Kunden-Auswahl: bei gewähltem Objekt nur die dort vorkommenden
  const kIds = new Set(R.gates.filter(g => !F.site || g.siteId === F.site).map(g => g.customerId).filter(Boolean));
  if (F.kunde) kIds.add(F.kunde);
  const kunden = R.custs.filter(c => c.name && (kIds.has(c.id) || (!F.site && R.sites.some(x => x.customerId === c.id)))).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const base = R.gates.filter(g => !F.site || g.siteId === F.site);
  const hersts = uniq(base.map(herstOf)).sort((a, b) => a.localeCompare(b, 'de'));
  const fSite = F.site && R.sById.get(F.site), floors = floorsOf(fSite), fIds = new Set(floors.map(f => f.id));
  const etOk = (g) => !F.site || !F.etage || (F.etage === 'none' ? !fIds.has(g.etageId) : g.etageId === F.etage);
  let list = base.filter(g => (!F.kunde || g.customerId === F.kunde) && (!F.kind || gateKind(g) === F.kind) && (!F.herst || herstOf(g) === F.herst) && (!F.wp || (F.wp === 'nein') === noWp(g)) && etOk(g));
  const total = list.length;
  list = q ? list.map(g => [g, doorScore(g, q, R)]).filter(([, sc]) => sc > 0).sort((a, b) => b[1] - a[1] || byNr(a[0], b[0])).map(([g]) => g)
    : F.sort === 'neu' ? list.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')) || byNr(a, b))
    : list.sort((a, b) => sname(R.sById.get(a.siteId)).localeCompare(sname(R.sById.get(b.siteId)), 'de') || byNr(a, b));
  const dups = regDupSet(R.gates);
  const sel = (k, label, opts, all = 'Alle') => `<label class="flt ${F[k] ? 'on' : ''}"><span class="lbl">${label}</span><select class="field" data-flt="${k}">
    <option value="">${all}</option>${opts.map(([v, t]) => `<option value="${esc(v)}" ${F[k] === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
  const groups = GROUPS.filter(([k]) => k && (k === 'etage' ? !!F.site : k === 'objekt' ? !F.site : true));
  const group = groups.some(([k]) => k === F.group) ? F.group : '';
  const anyF = ['kunde', 'kind', 'herst', 'etage', 'wp', ...(scoped ? [] : ['site'])].some(k => F[k]);
  const filters = `<div class="flt-bar">
    ${scoped ? '' : sel('site', 'Objekt', sitesUsed.map(x => [x.id, sname(x)]))}
    ${F.site ? sel('etage', 'Etage', [...floors.slice().reverse().map(f => [f.id, f.name]), ['none', 'ohne Etage']]) : ''}
    ${sel('kunde', 'Kunde', kunden.map(c => [c.id, c.name]))}
    ${sel('kind', 'Art', [['tuer', 'Türen'], ['tor', 'Tore']])}
    ${hersts.length ? sel('herst', 'Hersteller', hersts.map(h => [h, h])) : ''}
    ${F.wp || base.some(noWp) ? sel('wp', 'Wartungspflicht', [['ja', 'Ja'], ['nein', 'Nein']]) : ''}
    <label class="flt flt-g ${F.sort ? 'on' : ''}"><span class="lbl">Sortieren</span><select class="field" data-flt="sort"><option value="">nach Nr.</option><option value="neu" ${F.sort === 'neu' ? 'selected' : ''}>Neueste zuerst</option></select></label>
    <label class="flt flt-g"><span class="lbl">Gruppieren nach</span><select class="field" data-flt="group"><option value="">nichts</option>${groups.map(([k, t]) => `<option value="${k}" ${group === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    ${anyF ? '<button class="flt-x" data-act="fltReset">Filter zurücksetzen</button>' : ''}</div>`;
  const opts = { site: !F.site, kunde: !F.kunde, sel: true, created: F.sort === 'neu' };
  const fKunde = F.kunde && R.cById.get(F.kunde);
  const info = !scoped && (fSite || fKunde) ? `<p class="muted small flt-info">${fSite ? `<span>🏢 <a class="link-ish" href="#/o/${fSite.id}">${esc([sname(fSite), fSite.plzOrt].filter(Boolean).join(', '))} ›</a></span>` : ''}
    ${fKunde ? `<span>👤 <a class="link-ish" href="#/k/${fKunde.id}">${esc([fKunde.name, fKunde.plzOrt].filter(Boolean).join(', '))} ›</a></span>` : ''}</p>` : '';
  const count = `${list.length}${list.length !== total ? L(` von ${total}`, ` of ${total}`) : ''}`;
  const head = (h, n) => DESK ? `<tr class="dt-group"><td colspan="12"><b>${esc(h)}</b> <span class="muted">${n}</span></td></tr>` : `<h3 class="pair-h fl-h">${esc(h)} <span class="muted small">${n}</span></h3>`;
  const body = list.length
    ? doorTable(groupList(list, q ? '' : group, R, floors, fIds).map(([h, gs]) => (h ? head(h, gs.length) : '') + gs.map(g => doorRow(g, R, { ...opts, dup: dups.has(g.id) })).join('')).join(''), opts)
    : `<p class="${DESK ? 'dk-empty' : 'muted'}">${total || q ? 'Nichts passt zu Suche und Filtern.' : base.length ? 'Keine Tür passt zu den Filtern.' : scoped ? 'Noch keine Türen an diesem Objekt. Mit „＋ Tür“ oder „＋ Tor“ anlegen.' : 'Noch keine Türen. Mit „＋ Tür“ anlegen oder in einem Termin. Türen aus Terminen erscheinen hier automatisch.'}</p>`;
  const title = F.kind === 'tor' ? 'Tore' : F.kind === 'tuer' ? 'Türen' : 'Türen und Tore';
  return { filters, info, title, count, body };
}
const addDoorBtns = (cls) => `<button class="${cls}" data-act="newDoorAsk" data-kind="tuer">＋ Tür</button><button class="${cls}" data-act="newDoorAsk" data-kind="tor">＋ Tor</button>`;
// Auswahl: in Türenlisten Türen (selDoors), im Termin Prüfungen (selItems)
const inTermin = () => !!visit && /^#\/t\//.test(location.hash);
const selSet = () => inTermin() ? selItems : selDoors;
const selBar = () => `<div class="sel-bar ${inTermin() ? 'vt-sel' : ''} ${selSet().size ? '' : 'hidden'}" id="selBar"><span id="selN">${L(`${selSet().size} ausgewählt`, `${selSet().size} selected`)}</span>
      <button class="sel-b" data-act="selAll" title="Alle in der Liste auswählen">Alle</button>${inTermin() ? '<span class="sel-br"></span><button class="sel-b primary sel-wide" data-act="bulkTodo" title="Eine Aufgabe zu allen ausgewählten Türen und Toren hinzufügen">＋ Aufgabe</button>' : ''}<button class="sel-b ${inTermin() ? 'sel-wide' : 'primary'}" data-act="bulkOpen">✎ Ändern</button>${inTermin() ? '' : '<button class="sel-b danger" data-act="bulkDel" title="Ausgewählte Türen und Tore löschen">🗑 Löschen</button>'}<button class="sel-b sel-x" data-act="selClear" title="Auswahl aufheben" aria-label="Auswahl aufheben">✕</button></div>`;
async function renderDoors() {
  doorScope = null;
  const R = await regData(), D = doorList(R, getDF(), regQuery.trim());
  $app.innerHTML = `
    ${regBar('#/', 'Türen und Tore', '', DESK ? `${addDoorBtns('tb-btn primary')}${searchBox('regSearch', regQuery, L('Suchen: Tür-Nr., Standort, Objekt …', 'Search: door no., location, site …'))}` : '')}
    <main class="${DESK ? 'dk-page' : 'home'} reg-page">
      ${DESK ? '' : searchBox('regSearch', regQuery, L('Suchen: Tür-Nr., Standort, Objekt …', 'Search: door no., location, site …'))}
      ${D.filters}
      ${D.info}
      ${panel(`${D.title} <span class="muted small">${D.count}</span>`, D.body)}
      ${DESK ? '' : `<div class="two">${addDoorBtns('big-btn primary')}</div>`}
    </main>
    ${selBar()}`;
}
// Gruppen in Anzeige-Reihenfolge; Etagen von oben nach unten wie im Haus
function groupList(list, key, R, floors, fIds) {
  if (!key) return [[null, list]];
  if (key === 'etage') {
    if (!floors.length) return [[null, list]];
    const groups = floors.slice().reverse().map(f => [f.name, list.filter(g => g.etageId === f.id)]);
    groups.push(['Ohne Etage', list.filter(g => !fIds.has(g.etageId))]);
    return groups.filter(([, gs]) => gs.length);
  }
  const lab = { objekt: (g) => sname(R.sById.get(g.siteId)) || 'Ohne Objekt', kunde: (g) => R.cById.get(g.customerId)?.name || 'Ohne Kunde', art: (g) => gateKind(g) === 'tor' ? 'Tore' : 'Türen', herst: (g) => herstOf(g) || 'Ohne Hersteller' }[key];
  const m = new Map(); list.forEach(g => { const k = lab(g); if (!m.has(k)) m.set(k, []); m.get(k).push(g); });
  return [...m].sort((a, b) => a[0].startsWith('Ohne ') - b[0].startsWith('Ohne ') || a[0].localeCompare(b[0], 'de', { numeric: true }));
}

// ----- Kunden und Objekte: eigene Listen und eigene Seiten -----
let kQuery = '', oQuery = '';
const txtHit = (q, parts) => normTxt(q).split(/\s+/).filter(Boolean).every(t => normTxt(parts.join(' ')).includes(t));
const sitesOfKunde = (R, cid) => R.sites.filter(s => s.customerId === cid || (s.kundenIds || []).includes(cid) || R.gates.some(g => g.siteId === s.id && g.customerId === cid));
const visitsOfKunde = (R, cid) => R.visits.filter(v => pairsOf(v).some(p => p.customerId === cid)).sort((a, b) => dateKey(b.datum).localeCompare(dateKey(a.datum)));
const nDoors = (n) => cnt(n, 'Tür/Tor', 'Türen/Tore');
const fold = (key, h, body, open) => {
  const o = settings.get('fold:' + key, open);
  return `<details class="${DESK ? 'dk-panel' : 'card'} fold" data-fold="${key}" ${o ? 'open' : ''}><summary><h2>${h}</h2></summary><div class="fold-body">${body}</div></details>`;
};
document.addEventListener('toggle', (e) => { const k = e.target.dataset?.fold; if (k) settings.set('fold:' + k, e.target.open); }, true);
const fieldGrid = (fields, rec, attr, idAttr) => `<div class="grid ${DESK ? 'dk-form' : ''}">${fields.map(f => `<label class="fld ${f.half ? 'half' : ''}"><span class="lbl">${esc(f.label)}</span><input class="field" ${attr}="${f.key}" ${idAttr}="${rec.id}" value="${esc(rec[f.key])}" autocomplete="off"></label>`).join('')}</div>`;

async function renderKunden() {
  const R = await regData(), q = kQuery.trim();
  const list = R.custs.filter(c => c.name || R.gates.some(g => g.customerId === c.id))
    .filter(c => !q || txtHit(q, [c.name, c.zusatz, c.strasse, c.plzOrt, c.ansprech, c.tel]))
    .sort((a, b) => (a.name || '~').localeCompare(b.name || '~', 'de'));
  const row = (c) => {
    const st = sitesOfKunde(R, c.id), n = R.gates.filter(g => g.customerId === c.id).length, vs = visitsOfKunde(R, c.id);
    return DESK ? `<tr class="dt-click" data-act="menuGo" data-href="#/k/${c.id}"><td><b>${esc(c.name || 'Kunde ohne Namen')}</b></td><td>${esc([c.strasse, c.plzOrt].filter(Boolean).join(', '))}</td>
        <td class="nw">${st.length}</td><td class="nw">${n}</td><td class="nw">${esc(vs[0]?.datum || '–')}</td></tr>`
      : `<div class="row-wrap"><button class="list-row" data-act="menuGo" data-href="#/k/${c.id}"><span><strong>${esc(c.name || 'Kunde ohne Namen')}</strong><br>
        <span class="muted small">${esc([[c.strasse, c.plzOrt].filter(Boolean).join(', '), cnt(st.length, 'Objekt', 'Objekte'), nDoors(n)].filter(Boolean).join(' · '))}</span></span><span class="chev">›</span></button></div>`;
  };
  $app.innerHTML = `
    ${regBar('#/', 'Kunden', '', DESK ? `<button class="tb-btn primary" data-act="newKunde">＋ Neuer Kunde</button>${searchBox('kSearch', kQuery, 'Kunde suchen …')}` : '')}
    <main class="${DESK ? 'dk-page' : 'home'} reg-page">
      ${DESK ? '' : `${searchBox('kSearch', kQuery, 'Kunde suchen: Name, Ort …')}<button class="big-btn primary" data-act="newKunde">＋ Neuer Kunde</button>`}
      ${panel(`Kunden <span class="muted small">${list.length}</span>`, list.length ? (DESK ? `<table class="dt"><thead><tr><th>Name</th><th>Adresse</th><th>Objekte</th><th>Türen und Tore</th><th>Letzter Termin</th></tr></thead><tbody>${list.map(row).join('')}</tbody></table>` : list.map(row).join(''))
        : `<p class="${DESK ? 'dk-empty' : 'muted'}">${q ? 'Kein Kunde passt zur Suche.' : 'Noch keine Kunden.'}</p>`)}
    </main>`;
}
async function renderKunde(id) {
  const R = await regData(), c = R.cById.get(id);
  if (!c) { location.hash = '#/k'; return; }
  const kg = TEMPLATE_TORE.header.find(x => x.id === 'kunde');
  const sites = sitesOfKunde(R, id).sort((a, b) => sname(a).localeCompare(sname(b), 'de')), vs = visitsOfKunde(R, id);
  const nAll = R.gates.filter(g => g.customerId === id).length, gByK = new Map(R.gates.map(g => [g.id, g]));
  const sRow = (s) => {
    const mine = R.gates.filter(g => g.siteId === s.id && g.customerId === id).length, all = R.gates.filter(g => g.siteId === s.id).length;
    const others = kundenAt(s, R.gates).filter(k => k !== id).map(k => R.cById.get(k)?.name).filter(Boolean);
    const nTxt = `${nDoors(mine)}${all > mine ? L(` (von ${all})`, ` (of ${all})`) : ''}`;
    return DESK ? `<tr class="dt-click" data-act="menuGo" data-href="#/o/${s.id}"><td><b>${esc(sname(s))}</b></td><td>${esc(s.plzOrt || '')}</td><td class="nw">${nTxt}</td><td class="nw">${floorsOf(s).length || '–'}</td><td>${esc(others.join(', '))}</td></tr>`
      : `<div class="row-wrap"><button class="list-row" data-act="menuGo" data-href="#/o/${s.id}"><span><strong>${esc(sname(s))}</strong><br>
        <span class="muted small">${esc([s.plzOrt, nTxt, others.length ? L('auch: ', 'also: ') + others.join(', ') : ''].filter(Boolean).join(' · '))}</span></span><span class="chev">›</span></button></div>`;
  };
  const vRow = (v) => {
    const its = R.todos.filter(t => t.visitId === v.id && countsTodo(t, gByK)), d = its.filter(t => t.done).length;
    return DESK ? `<tr class="dt-click" data-act="openVisit" data-id="${v.id}"><td class="nw"><b>${esc(v.datum || '–')}</b></td><td>${esc(visitTitle(v))}</td><td class="nw">${d} / ${its.length}</td></tr>`
      : `<div class="row-wrap"><button class="list-row" data-act="openVisit" data-id="${v.id}"><span><strong>${esc(v.datum || 'ohne Datum')}</strong> <span class="muted small">${esc(visitTitle(v))}</span><br><span class="muted small">${d} von ${its.length} erledigt</span></span><span class="chev">›</span></button></div>`;
  };
  $app.innerHTML = `
    ${regBar(backOf.k, `<span id="scrT">${esc(c.name || 'Neuer Kunde')}</span>`, 'Kunde', `${DESK ? '<button class="tb-btn primary" data-act="newSiteFor" data-id="' + id + '">＋ Objekt</button>' : ''}<button class="${DESK ? 'tb-btn icon' : 'icon-btn'}" data-act="menu" data-for="customer" data-id="${id}" aria-label="Mehr">⋯</button>`)}
    <main class="${DESK ? 'dk-page' : 'home'} reg-page ent-page">
      ${extrasSection('customers', c, id)}
      <div class="ent-top">
        ${fold('kData', 'Kundendaten', fieldGrid(kg.fields, c, 'data-ck', 'data-cid'), !c.name || DESK)}
      </div>
      ${panel(`Objekte <span class="muted small">${sites.length}</span>${DESK ? '' : `<button class="mini-link push-r" data-act="newSiteFor" data-id="${id}">＋ Objekt</button>`}`, sites.length
        ? (DESK ? `<table class="dt"><thead><tr><th>Objekt</th><th>Ort</th><th>Türen und Tore</th><th>Etagen</th><th>Weitere Kunden</th></tr></thead><tbody>${sites.map(sRow).join('')}</tbody></table>` : sites.map(sRow).join(''))
        : `<p class="${DESK ? 'dk-empty' : 'muted'}">Noch keine Objekte. Mit „＋ Objekt“ anlegen.</p>`)}
      ${nAll ? `<p class="muted small"><button class="link-ish" data-act="kundeDoors" data-id="${id}">🚪 ${L(`Alle ${nDoors(nAll)} dieses Kunden in einer Liste`, `All ${nDoors(nAll)} of this customer in one list`)} ›</button></p>` : ''}
      ${panel(`Termine <span class="muted small">${vs.length}</span>`, vs.length ? (DESK ? `<table class="dt"><thead><tr><th>Datum</th><th>Termin</th><th>Fertig</th></tr></thead><tbody>${vs.map(vRow).join('')}</tbody></table>` : vs.map(vRow).join(''))
        : `<p class="${DESK ? 'dk-empty' : 'muted'}">Noch keine Termine.</p>`)}
    </main>`;
  if (!c.name) document.querySelector('input[data-ck="name"]')?.focus();
}
async function renderObjekte() {
  const R = await regData(), q = oQuery.trim();
  const list = R.sites.filter(s => s.name || s.strasse || R.gates.some(g => g.siteId === s.id))
    .map(s => ({ s, ks: kundenAt(s, R.gates).map(k => R.cById.get(k)?.name).filter(Boolean) }))
    .filter(({ s, ks }) => !q || txtHit(q, [s.name, s.strasse, s.plzOrt, ...ks]))
    .sort((a, b) => (sname(a.s) || '~').localeCompare(sname(b.s) || '~', 'de'));
  const row = ({ s, ks }) => {
    const n = R.gates.filter(g => g.siteId === s.id).length, fl = floorsOf(s).length;
    return DESK ? `<tr class="dt-click" data-act="menuGo" data-href="#/o/${s.id}"><td><b>${esc(sname(s))}</b></td><td>${esc(s.plzOrt || '')}</td><td>${esc(ks.join(', '))}</td><td class="nw">${n}</td><td class="nw">${fl || '–'}</td></tr>`
      : `<div class="row-wrap"><button class="list-row" data-act="menuGo" data-href="#/o/${s.id}"><span><strong>${esc(sname(s))}</strong><br>
        <span class="muted small">${esc([s.plzOrt, ks.join(', '), nDoors(n), fl ? cnt(fl, 'Etage', 'Etagen') : ''].filter(Boolean).join(' · '))}</span></span><span class="chev">›</span></button></div>`;
  };
  $app.innerHTML = `
    ${regBar('#/', 'Objekte', '', DESK ? `<button class="tb-btn primary" data-act="newSiteFor">＋ Neues Objekt</button>${searchBox('oSearch', oQuery, 'Objekt suchen …')}` : '')}
    <main class="${DESK ? 'dk-page' : 'home'} reg-page">
      ${DESK ? '' : `${searchBox('oSearch', oQuery, 'Objekt suchen: Name, Straße, Kunde …')}<button class="big-btn primary" data-act="newSiteFor">＋ Neues Objekt</button>`}
      ${panel(`Objekte <span class="muted small">${list.length}</span>`, list.length ? (DESK ? `<table class="dt"><thead><tr><th>Objekt</th><th>Ort</th><th>Kunden</th><th>Türen und Tore</th><th>Etagen</th></tr></thead><tbody>${list.map(row).join('')}</tbody></table>` : list.map(row).join(''))
        : `<p class="${DESK ? 'dk-empty' : 'muted'}">${q ? 'Kein Objekt passt zur Suche.' : 'Noch keine Objekte.'}</p>`)}
    </main>`;
}
async function renderObjekt(id) {
  if (siteTimer) await flushReg();
  const R = await regData(), st = R.sById.get(id);
  if (!st) { location.hash = '#/o'; return; }
  doorScope = id; curSite = st;
  const og = TEMPLATE_TORE.header.find(x => x.id === 'objekt');
  const ks = kundenAt(st, R.gates).map(k => R.cById.get(k)).filter(Boolean);
  const kChips = ks.map(c => { const n = R.gates.filter(g => g.siteId === id && g.customerId === c.id).length;
    return `<span class="ent-chip"><a href="#/k/${c.id}">👤 ${esc(c.name || 'ohne Namen')}</a> <span class="muted small">${n}</span>${n ? '' : `<button class="mini-x" data-act="siteKundeDel" data-id="${c.id}" aria-label="Vom Objekt entfernen" title="Vom Objekt entfernen">×</button>`}</span>`; }).join('');
  const D = doorList(R, getDF(), regQuery.trim());
  const maps = floorsOf(st).filter(f => f.map);
  const plan = `<p class="muted small plan-soon">Mit „＋ Plan“ ein Bild des Grundrisses zu einer Etage hinzufügen. Türen auf dem Plan markieren kommt als Nächstes.</p>`;
  const planRow = maps.length ? `<section class="${DESK ? 'dk-sum' : 'card'} ent-kunden ent-plans"><span class="muted">🗺 Pläne</span> ${maps.slice().reverse().map(f => `<button class="chip" data-act="planGo" data-site="${id}" data-id="${f.id}">${esc(f.name)}</button>`).join('')}</section>` : '';
  $app.innerHTML = `
    ${regBar(backOf.o, `<span id="scrT">${esc(hasName(st) ? sname(st) : 'Neues Objekt')}</span>`, `Objekt${st.plzOrt ? ' · ' + esc(st.plzOrt) : ''}`, `${DESK ? `<button class="tb-btn primary" data-act="siteVisit" data-id="${id}" title="Neuer Termin an diesem Objekt: alle Türen des Kunden kommen als Wartung hinein">📅 Neuer Termin</button>${addDoorBtns('tb-btn primary')}<label class="tb-btn" title="Türen oder Tore aus einer Excel-Liste (.xlsx) an diesem Objekt anlegen">⇪ Aus Excel<input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" data-xlsx="${id}" hidden></label>${searchBox('regSearch', regQuery, 'Tür suchen …')}` : ''}<button class="${DESK ? 'tb-btn icon' : 'icon-btn'}" data-act="menu" data-for="site" data-id="${id}" aria-label="Mehr">⋯</button>`)}
    <main class="${DESK ? 'dk-page' : 'home'} reg-page ent-page">
      ${extrasSection('sites', st, id)}
      <section class="${DESK ? 'dk-sum' : 'card'} ent-kunden"><span class="muted">Kunden</span> ${kChips || '<span class="muted small">noch keiner</span>'} <button class="mini-link" data-act="siteKundeAdd" data-id="${id}">＋ Kunde</button></section>
      ${planRow}
      <div class="ent-top">
        ${fold('oData', 'Objektdaten', fieldGrid(og.fields, st, 'data-os', 'data-sid'), !hasName(st) || DESK)}
        ${fold('oFloors', `Etagen und Pläne <span class="muted small">${floorsOf(st).length}</span>`, floorsEditor(st) + plan, DESK)}
      </div>
      ${DESK ? '' : `<button class="big-btn primary" data-act="siteVisit" data-id="${id}">📅 Neuer Termin an diesem Objekt</button>`}
      ${DESK ? '' : searchBox('regSearch', regQuery, 'Tür suchen: Nr., Standort …')}
      ${D.filters}
      ${panel(`${D.title} <span class="muted small">${D.count}</span>`, D.body)}
      ${DESK ? '' : `<div class="two">${addDoorBtns('big-btn primary')}</div>`}
    </main>
    ${selBar()}`;
  if (!hasName(st)) document.querySelector('input[data-os="name"]')?.focus();
}
// ---------- Türen aus Excel übernehmen ----------
// Bewusst einfach: die Liste wird vorher in Excel aufgeräumt (eine Überschrift, eine Zeile je Tür, die Nummer in einer Spalte).
// Hier nur: Zeilen und Spalten löschen, jeder Spalte ein Feld geben, Vorschau, anlegen. Alle Türen kommen an dieses Objekt.
// Vorhandene Türen (gleiche Nummer an diesem Objekt) werden je Zeile übersprungen oder nur in leeren Feldern ergänzt.
// Die Zuordnung der Spalten wird je Überschrift gemerkt (settings xlsMap) und beim nächsten Mal wieder gesetzt.
let XI = null;
const XI_NOTE = '__note'; // Spalte ohne passendes Feld: kommt als Liste „Überschrift: Wert“ in die interne Notiz der Tür
const xiNorm = (s) => normTxt(s).replace(/\s+/g, ' ').trim();
const flKey = (s) => normTxt(s).replace(/[\s.]/g, '');
function xiFields(kind) {
  const t = BY_KIND[kind], out = [];
  for (const g of t.header.filter(x => x.scope === 'gate')) for (const f of g.fields.filter(f => !f.perInspection)) out.push({ k: `${g.id}.${f.key}`, gid: g.id, f, gt: g.title });
  // Wartungspflicht liegt nicht im Formular, sondern an der Tür (siehe noWp); erst Ja/Nein, dann der Grund
  out.push({ k: 'wp.pflicht', gid: 'wp', f: { key: 'pflicht', label: 'Wartungspflicht', type: 'choice', options: ['Ja', 'Nein'], wp: true }, gt: '' },
    { k: 'wp.grund', gid: 'wp', f: { key: 'grund', label: 'Grund (keine Wartungspflicht)' }, gt: '' });
  const n = new Map(); out.forEach(x => n.set(x.f.label, (n.get(x.f.label) || 0) + 1));
  out.forEach(x => { x.label = n.get(x.f.label) > 1 ? `${x.f.label} (${x.gt})` : x.f.label; });
  return out;
}
const xiRows = () => XI.sheets[XI.si]?.rows || [];
const xiNum = (r) => XI.sheets[XI.si]?.nums?.[r] ?? r + 1; // Zeilennummer wie in Excel
const xiCols = () => { const w = Math.max(0, ...xiRows().map(r => r.length)); return Array.from({ length: w }, (_, i) => i).filter(i => !XI.delC.has(i)); };
const xiVisRows = () => xiRows().map((r, i) => i).filter(i => !XI.delR.has(i));
const xiHeadRow = () => XI.head ? xiVisRows()[0] : undefined;
const xiHeadText = (c) => { const h = xiHeadRow(); return h === undefined ? '' : xiRows()[h][c] || ''; };
// Gemerkte Zuordnung auf die Spalten legen (beim Öffnen, bei anderem Blatt, anderer Art oder Überschrift an/aus)
// Ohne gemerkte Wahl kommt jede Spalte in die Notiz (nichts geht verloren); „–“ wird als XI_OFF gemerkt
const XI_OFF = '-';
function xiApplyMem() {
  XI.map = {};
  const mem = XI.head ? (settings.get('xlsMap', {}) || {})[XI.kind] || {} : {}, keys = new Set([...xiFields(XI.kind).map(x => x.k), XI_NOTE]);
  for (const c of xiCols()) { const k = mem[xiNorm(xiHeadText(c))]; if (k === XI_OFF) continue; XI.map[c] = k && keys.has(k) ? k : XI_NOTE; }
}
function xiRemember(c, k) {
  const h = xiNorm(xiHeadText(c)); if (!h) return;
  const all = settings.get('xlsMap', {}) || {}, mem = all[XI.kind] ||= {};
  mem[h] = k || XI_OFF;
  settings.set('xlsMap', all);
}
async function xiOpen(sid, file) {
  if (!file) return;
  let sheets;
  try { sheets = await readXlsx(file); } catch { sheets = null; }
  if (!sheets?.length) return snack('Die Datei ließ sich nicht lesen. Bitte eine .xlsx-Datei wählen (ältere .xls in Excel als .xlsx speichern).');
  const R = await regData(), st = R.sById.get(sid); if (!st) return;
  const ks = kundenAt(st, R.gates), F = getDF();
  const si = Math.max(0, sheets.findIndex(s => s.rows.length > 1));
  XI = { sid, file: file.name, sheets, si, kind: 'tuer', head: true, delR: new Set(), delC: new Set(), mark: new Set(), last: null, map: {}, step: 1, choice: {}, kunde: (F.kunde && ks.includes(F.kunde) ? F.kunde : ks[0]) || '' };
  xiApplyMem();
  location.hash = `#/o/${sid}/import`;
}
function xiReset() { XI.delR = new Set(); XI.delC = new Set(); XI.mark = new Set(); XI.last = null; XI.choice = {}; xiApplyMem(); }
// Aus den Zeilen werden Türen: je Zeile die Werte der zugeordneten Spalten (mehrere Spalten für ein Feld: mit Leerzeichen verbunden)
async function xiBuild() {
  const R = await regData(), st = R.sById.get(XI.sid), fields = xiFields(XI.kind), fk = new Map(fields.map(x => [x.k, x]));
  const t = BY_KIND[XI.kind], nrK = `${t.unit.group}.${t.unit.nr}`;
  const used = [...new Set(Object.values(XI.map).filter(k => k && k !== XI_NOTE))].sort((a, b) => fields.findIndex(x => x.k === a) - fields.findIndex(x => x.k === b));
  const head = xiHeadRow(), floors = floorsOf(st);
  const have = R.gates.filter(g => g.siteId === XI.sid && gateKind(g) === XI.kind);
  const byNr = new Map(); have.forEach(g => { const n = normNr(gateUnit(g).nr); if (n && !byNr.has(n)) byNr.set(n, g); });
  const out = [];
  for (const r of xiVisRows()) {
    if (r === head) continue;
    const row = xiRows()[r], vals = {}, bad = {}, note = [];
    for (const c of xiCols()) { const k = XI.map[c], v = (row[c] || '').replace(/\s*\n\s*/g, ' ').trim(); if (k === XI_NOTE) { if (v) note.push(`${xiHeadText(c).replace(/\s*\n\s*/g, ' ').trim() || L(`Spalte ${c + 1}`, `Column ${c + 1}`)}: ${v}`); continue; } if (k && v) vals[k] = !vals[k] ? v : /[-/.]$/.test(vals[k]) ? vals[k] + v : `${vals[k]} ${v}`; }
    for (const [k, v] of Object.entries(vals)) {
      const f = fk.get(k).f;
      // Ja/Nein auch als x, 1, ja, yes … bzw. 0, nein, no, keine
      if (f.wp) { const n = xiNorm(v); vals[k] = /^(ja|j|yes|y|x|1|true|wahr)$/.test(n) ? 'Ja' : /^(nein|n|no|0|false|falsch|keine?|-)$/.test(n) ? 'Nein' : v; }
      if (f.type === 'choice') { const o = f.options.find(o => xiNorm(o) === xiNorm(vals[k])); if (o) vals[k] = o; else { bad[k] = v; delete vals[k]; } }
    }
    if (!Object.keys(vals).length && !Object.keys(bad).length && !note.length) continue;
    const n = normNr(vals[nrK]), g = n ? byNr.get(n) : null;
    out.push({ r, vals, bad, g, n, note: note.join('\n') });
  }
  const cnt0 = new Map(); out.forEach(x => x.n && cnt0.set(x.n, (cnt0.get(x.n) || 0) + 1));
  out.forEach(x => { x.dup = !!x.n && cnt0.get(x.n) > 1; });
  const oldVal = (g, k) => { const [gid, key] = k.split('.'); return isEtF(key) ? floorName(st, g.etageId) : (gateVal(g, gid, key) ?? ''); };
  const newFloor = (name) => !floors.some(f => flKey(f.name) === flKey(name));
  return { st, fields: used.map(k => fk.get(k)), rows: out, oldVal, newFloor, hasNote: Object.values(XI.map).includes(XI_NOTE) };
}
// Neu zeichnen, ohne die Stelle zu verlieren: Seite und die eigene Bildlaufleiste der Tabelle (senkrecht und waagrecht)
function xiRedraw() { const y = window.scrollY, s0 = document.querySelector('.xi-scroll'), sx = s0?.scrollLeft || 0, sy = s0?.scrollTop || 0; return renderImport(XI.sid).then(() => { window.scrollTo(0, y); const s = document.querySelector('.xi-scroll'); if (s) { s.scrollLeft = sx; s.scrollTop = sy; } }); }
const xiTitle = () => XI.kind === 'tor' ? 'Tore aus Excel übernehmen' : 'Türen aus Excel übernehmen';
async function renderImport(sid) {
  if (!XI || XI.sid !== sid) { location.hash = `#/o/${sid}`; return; }
  const R = await regData(), st = R.sById.get(sid);
  if (!st) { XI = null; location.hash = '#/o'; return; }
  const sub = `${esc(sname(st))} · ${esc(XI.file)}`;
  const steps = `<div class="xi-steps"><span class="${XI.step === 1 ? 'on' : ''}">1 Zeilen und Spalten</span><span class="${XI.step === 2 ? 'on' : ''}">2 Vorschau</span></div>`;
  const body = XI.step === 1 ? await xiStep1(R, st) : await xiStep2();
  $app.innerHTML = `${regBar(`#/o/${sid}`, xiTitle(), sub)}
    <main class="${DESK ? 'dk-page' : 'home'} xi-page">${steps}${body}</main>`;
}
async function xiStep1(R, st) {
  const rows = xiRows(), cols = xiCols(), vis = xiVisRows(), head = xiHeadRow(), fields = xiFields(XI.kind);
  const ks = kundenAt(st, R.gates).map(k => R.cById.get(k)).filter(Boolean);
  const nMark = [...XI.mark].filter(r => !XI.delR.has(r)).length, nMapped = cols.filter(c => XI.map[c]).length;
  const nDoors = vis.filter(r => r !== head && cols.some(c => XI.map[c] && rows[r][c])).length;
  const opt = (c) => `<select class="field sm xi-sel ${XI.map[c] ? 'on' : ''}" data-xicol="${c}" title="${esc(xiHeadText(c))}"><option value="">–</option><option value="${XI_NOTE}" ${XI.map[c] === XI_NOTE ? 'selected' : ''}>→ Notiz (als Liste)</option>${fields.map(x => `<option value="${x.k}" ${XI.map[c] === x.k ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select>`;
  const cell = (v) => `<td title="${esc(v)}">${esc(v.replace(/\s*\n\s*/g, ' '))}</td>`;
  const top = `<div class="xi-top">
    <span class="xi-seg"><button class="chip ${XI.kind === 'tuer' ? 'on' : ''}" data-act="xiKind" data-v="tuer">Türen</button><button class="chip ${XI.kind === 'tor' ? 'on' : ''}" data-act="xiKind" data-v="tor">Tore</button></span>
    ${XI.sheets.length > 1 ? `<label class="flt"><span class="lbl">Blatt</span><select class="field" data-xi="sheet">${XI.sheets.map((s, i) => `<option value="${i}" ${i === XI.si ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>` : ''}
    ${ks.length > 1 ? `<label class="flt"><span class="lbl">Kunde</span><select class="field" data-xi="kunde">${ks.map(c => `<option value="${c.id}" ${c.id === XI.kunde ? 'selected' : ''}>${esc(c.name || 'ohne Namen')}</option>`).join('')}</select></label>` : ''}
    <label class="xi-cb"><input type="checkbox" data-xi="head" ${XI.head ? 'checked' : ''}> Erste Zeile ist die Überschrift</label></div>`;
  const bar = `<div class="xi-bar">
    <button class="tb-btn danger" data-act="xiDelRows" ${nMark ? '' : 'disabled'}>✕ ${nMark ? L(`${nMark} markierte ${nMark === 1 ? 'Zeile' : 'Zeilen'} löschen`, `Delete ${nMark} marked row${nMark === 1 ? '' : 's'}`) : 'Markierte Zeilen löschen'}</button>
    ${XI.delR.size || XI.delC.size ? '<button class="tb-btn" data-act="xiRestore">↺ Gelöschte zurückholen</button>' : ''}
    <span class="muted small">Zeilennummer anklicken zum Markieren, mit Umschalt einen Bereich. ✕ über einer Spalte löscht sie. Alles andere bitte vorher in Excel.</span></div>`;
  const table = rows.length && cols.length ? `<div class="xi-scroll"><table class="dt xi-grid">
    <thead><tr><th class="rn"></th>${cols.map(c => `<th><div class="xi-th"><button class="xi-x" data-act="xiDelCol" data-c="${c}" title="Spalte löschen" aria-label="Spalte löschen">✕</button>${opt(c)}</div></th>`).join('')}</tr></thead>
    <tbody>${vis.map(r => `<tr class="${r === head ? 'xi-head' : ''} ${XI.mark.has(r) ? 'xi-mark' : ''}"><td class="rn" data-act="xiMark" data-r="${r}" title="Markieren">${xiNum(r)}</td>${cols.map(c => cell(rows[r][c] || '')).join('')}</tr>`).join('')}</tbody></table></div>`
    : '<p class="dk-empty">Dieses Blatt ist leer.</p>';
  const foot = `<div class="xi-foot"><span class="muted">${nMapped ? L(`${nDoors} ${nDoors === 1 ? 'Zeile wird' : 'Zeilen werden'} übernommen`, `${nDoors} row${nDoors === 1 ? '' : 's'} will be imported`) : 'Oben jeder Spalte, die übernommen werden soll, ein Feld geben.'}</span>
    <button class="tb-btn" data-act="menuGo" data-href="#/o/${XI.sid}">Abbrechen</button><button class="tb-btn primary" data-act="xiStep" data-v="2" ${nDoors ? '' : 'disabled'}>Weiter: Vorschau ›</button></div>`;
  return `<section class="dk-panel">${top}${bar}${table}${foot}</section>`;
}
async function xiStep2() {
  const B = await xiBuild(), { fields, rows } = B, kind = XI.kind;
  const old = rows.filter(x => x.g), nNew = rows.length - old.length, nFill = old.filter(x => XI.choice[x.r] === 'fill').length;
  const fill = (x) => XI.choice[x.r] === 'fill';
  const td = (x, fd) => {
    const v = x.vals[fd.k], bad = x.bad[fd.k], o = x.g ? B.oldVal(x.g, fd.k) : null;
    const willFill = x.g && fill(x) && v && !o;
    const nf = !x.g && fd.f.type === 'etage' && v && B.newFloor(v) ? ' <span class="pill">neue Etage</span>' : '';
    const main = bad ? `<s class="muted" title="${esc(L(`Passt zu keiner Auswahl (${fd.f.options.join(', ')}), wird nicht übernommen`, `Matches no option (${fd.f.options.join(', ')}), not imported`))}">${esc(bad)}</s>` : esc(v || '');
    return `<td class="${willFill ? 'xi-fill' : ''}">${main}${nf}${x.g ? `<div class="xi-old">${o ? esc(o) : '<i>leer</i>'}</div>` : ''}</td>`;
  };
  // Notiz: neue Zeilen kommen unten an eine vorhandene Notiz (beim Ergänzen nur die, die dort noch fehlen)
  const noteTd = (x) => { const add = xiNoteAdd(x.g?.intNote, x.note); return `<td class="xi-note ${x.g && fill(x) && add ? 'xi-fill' : ''}">${esc(x.g ? add : x.note).replace(/\n/g, '<br>')}${x.g && x.g.intNote ? `<div class="xi-old">${esc(x.g.intNote).replace(/\n/g, '<br>')}</div>` : ''}</td>`; };
  const stat = (x) => x.g
    ? `<div class="xi-have">${x.dup ? '<span class="pill dup-pill">doppelt in der Liste</span> ' : ''}<span class="pill attn">gibt es schon</span><br><span class="xi-seg"><button class="chip sm ${fill(x) ? '' : 'on'}" data-act="xiChoice" data-r="${x.r}" data-v="skip">Überspringen</button><button class="chip sm ${fill(x) ? 'on' : ''}" data-act="xiChoice" data-r="${x.r}" data-v="fill">Leeres ergänzen</button></span></div>`
    : `${x.dup ? '<span class="pill dup-pill">doppelt in der Liste</span> ' : ''}<span class="pill">neu</span>`;
  const noun = (n) => kind === 'tor' ? cnt(n, 'Tor', 'Tore') : cnt(n, 'Tür', 'Türen');
  const nF = old.filter(fill).length;
  const allBtns = old.length ? `<span class="xi-seg"><span class="muted small">${L(`Alle ${old.length} vorhandenen:`, `All ${old.length} existing:`)}</span><button class="chip sm ${nF === 0 ? 'on' : ''}" data-act="xiChoiceAll" data-v="skip">Alle überspringen</button><button class="chip sm ${nF === old.length ? 'on' : ''}" data-act="xiChoiceAll" data-v="fill">Bei allen Leeres ergänzen</button></span>` : '';
  const sum = `<div class="xi-bar"><b>${esc(L(`${noun(nNew)} neu`, `${noun(nNew)} new`))}</b>${old.length ? `<span class="muted">· ${esc(L(`${old.length} gibt es schon an diesem Objekt (gleiche Nummer). Grau darunter: was in der App steht.`, `${old.length} already exist at this site (same number). Grey below: what the app has.`))}</span>` : ''}</div>${allBtns ? `<div class="xi-bar">${allBtns}</div>` : ''}`;
  const table = `<div class="xi-scroll"><table class="dt xi-prev"><thead><tr><th class="rn">Zeile</th>${fields.map(fd => `<th>${esc(fd.label)}</th>`).join('')}${B.hasNote ? '<th>Interne Notiz</th>' : ''}<th></th></tr></thead>
    <tbody>${rows.map(x => `<tr class="${x.g && !fill(x) ? 'xi-skip' : ''}"><td class="rn">${xiNum(x.r)}</td>${fields.map(fd => td(x, fd)).join('')}${B.hasNote ? noteTd(x) : ''}<td class="nw">${stat(x)}</td></tr>`).join('')}</tbody></table></div>`;
  const go = nNew || nFill ? [nNew ? L(`${noun(nNew)} anlegen`, `Create ${noun(nNew)}`) : '', nFill ? L(`${nFill} ergänzen`, `fill in ${nFill}`) : ''].filter(Boolean).join(' · ') : 'Nichts zu übernehmen';
  const foot = `<div class="xi-foot"><button class="tb-btn" data-act="xiStep" data-v="1">‹ Zurück</button><button class="tb-btn primary" data-act="xiGo" ${nNew || nFill ? '' : 'disabled'}>${esc(go)}</button></div>`;
  return `<section class="dk-panel">${sum}${table}${foot}</section>`;
}
const xiNoteAdd = (old, add) => (add || '').split('\n').filter(l => l && !(old || '').split('\n').includes(l)).join('\n');
async function xiGo() {
  if (!XI) return;
  const B = await xiBuild(), st = await db.get('sites', XI.sid); if (!st) return;
  const t = BY_KIND[XI.kind], floorId = (name) => addFloor(st, name)?.id || null;
  const etK = B.fields.find(fd => fd.f.type === 'etage')?.k;
  // Neue Etagen zuerst am Objekt speichern
  const nFl = floorsOf(st).length;
  if (etK) B.rows.forEach(x => { if (x.vals[etK] && (!x.g || XI.choice[x.r] === 'fill')) floorId(x.vals[etK]); });
  if (floorsOf(st).length !== nFl) await db.put('sites', st);
  let made = 0, filled = 0;
  for (const x of B.rows) {
    if (x.g && XI.choice[x.r] !== 'fill') continue;
    const g = x.g ? await db.get('gates', x.g.id) : { id: uid(), siteId: XI.sid, customerId: XI.kunde || null, templateId: t.id, data: {} };
    if (!g) continue;
    const changes = [];
    for (const fd of B.fields) {
      const v = x.vals[fd.k]; if (!v) continue;
      const val = fd.f.type === 'etage' ? floorId(v) : v;
      if (x.g && !blank(gateVal(g, fd.gid, fd.f.key))) continue;
      setGateVal(g, fd.gid, fd.f.key, val);
      if (x.g) changes.push({ field: fd.f.label, from: '(leer)', to: v });
    }
    const add = xiNoteAdd(g.intNote, x.note);
    if (add) { g.intNote = [g.intNote, add].filter(Boolean).join('\n'); if (x.g) changes.push({ field: 'Interne Notiz', from: '', to: add.replace(/\n/g, ' · ') }); }
    if (x.g) { if (!changes.length) continue; logDoor(g, changes, 'aus Excel-Liste'); filled++; } else made++;
    await saveGate(g);
  }
  const sid = XI.sid, noun = XI.kind === 'tor' ? cnt(made, 'Tor', 'Tore') : cnt(made, 'Tür', 'Türen');
  XI = null;
  buzz();
  location.hash = `#/o/${sid}`;
  setTimeout(() => snack([made ? L(`${noun} angelegt`, `${noun} created`) : '', filled ? L(`${filled} ergänzt`, `${filled} filled in`) : ''].filter(Boolean).join(', ') + '.'), 250);
}
// Neuer Termin an einem Objekt: für welchen Kunden (bei mehreren fragen); seine Türen dort kommen als Wartung hinein
async function siteVisitAsk(sid) {
  const R = await regData(), st = R.sById.get(sid); if (!st) return;
  const ks = kundenAt(st, R.gates).map(k => R.cById.get(k)).filter(Boolean);
  if (ks.length <= 1) return siteVisitGo(sid, ks[0]?.id || null);
  const sheet = document.getElementById('sheet');
  sheet.innerHTML = `<div class="sheet-inner">
    <div class="sheet-grab"></div>
    <h2 class="sheet-h">Neuer Termin: für welchen Kunden?</h2>
    ${ks.map(c => `<button class="big-btn" data-act="siteVisitGo" data-site="${sid}" data-id="${c.id}">${esc(c.name || 'ohne Namen')} <span class="muted small">${R.gates.filter(g => g.siteId === sid && g.customerId === c.id).length}</span></button>`).join('')}
    <button class="big-btn" data-act="cancelDel">Abbrechen</button>
  </div>`;
  sheet.classList.add('show');
}
async function siteVisitGo(sid, cid) {
  await flushReg();
  const st = await db.get('sites', sid), c = cid ? await db.get('customers', cid) : null; if (!st) return;
  const v = await newVisit({ id: uid(), customerId: cid || uid(), siteId: sid, kunde: strip(c || {}), objekt: strip(st), ...(c ? { kPicked: c.name || '' } : {}) });
  const n = await addDoorsOfPair(v, v.pairs[0]);
  visit = null;
  location.hash = `#/t/${v.id}`;
  setTimeout(() => snack(n ? L(`Termin angelegt mit ${n === 1 ? '1 Tür' : `${n} Türen und Toren`} als Wartung. Nicht gewollte im Menü ⋯ entfernen.`, `Appointment created with ${n === 1 ? '1 door' : `${n} doors and gates`} as maintenance. Remove unwanted ones in the ⋯ menu.`) + wpSkipTxt() : L('Termin angelegt.', 'Appointment created.') + wpSkipTxt()), 250);
}
// Neue Tür: Objekt und Kunde kommen aus den Filtern, sonst kurz fragen
async function newDoorAsk(kind) {
  const F = getDF(), R = await regData();
  if (F.site && F.kunde) return newDoor(F.site, F.kunde, kind);
  const ks = F.site && R.sById.get(F.site) ? kundenAt(R.sById.get(F.site), R.gates) : [];
  if (ks.length === 1) return newDoor(F.site, ks[0], kind);
  const sites = R.sites.filter(x => x.name || x.strasse).sort((a, b) => sname(a).localeCompare(sname(b), 'de'));
  const custs = R.custs.filter(c => c.name).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const sheet = document.getElementById('sheet');
  sheet.innerHTML = `<div class="sheet-inner">
    <div class="sheet-grab"></div>
    <h2 class="sheet-h">${kind === 'tuer' ? 'Neue Tür' : 'Neues Tor'}</h2>
    <label class="fld"><span class="lbl">Objekt</span><select class="field" id="ndSite"><option value="">＋ Neues Objekt …</option>${sites.map(x => `<option value="${x.id}" ${x.id === F.site ? 'selected' : ''}>${esc([sname(x), x.plzOrt].filter(Boolean).join(', '))}</option>`).join('')}</select></label>
    <input class="field ${F.site ? 'hidden' : ''}" id="ndSiteNew" placeholder="Name oder Straße des neuen Objekts" autocomplete="off">
    <label class="fld"><span class="lbl">Kunde</span><select class="field" id="ndKunde"><option value="">＋ Neuer Kunde …</option>${custs.map(c => `<option value="${c.id}" ${c.id === F.kunde ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
    <input class="field ${F.kunde ? 'hidden' : ''}" id="ndKundeNew" placeholder="Name des neuen Kunden" autocomplete="off">
    <button class="big-btn primary" data-act="newDoorGo" data-kind="${kind}">Anlegen ›</button>
    <button class="big-btn" data-act="cancelDel">Abbrechen</button>
  </div>`;
  sheet.classList.add('show');
}
async function newDoorGo(kind) {
  let sid = document.getElementById('ndSite').value, cid = document.getElementById('ndKunde').value;
  const sNew = document.getElementById('ndSiteNew').value.trim(), cNew = document.getElementById('ndKundeNew').value.trim();
  if (!sid && !sNew) { snack('Bitte ein Objekt wählen oder neu eintragen.'); return document.getElementById('ndSiteNew').focus(); }
  if (!cid && !cNew) { snack('Bitte einen Kunden wählen oder neu eintragen.'); return document.getElementById('ndKundeNew').focus(); }
  if (!cid) { cid = uid(); await db.put('customers', { id: cid, name: cNew }); }
  if (!sid) { sid = uid(); await db.put('sites', { id: sid, customerId: cid, ...(/\d/.test(sNew) ? { strasse: sNew } : { name: sNew }) }); }
  closeJump();
  return newDoor(sid, cid, kind);
}
async function editSite(sid) {
  const st = await db.get('sites', sid); if (!st) return;
  const og = TEMPLATE_TORE.header.find(x => x.id === 'objekt');
  const sheet = document.getElementById('sheet');
  sheet.innerHTML = `<div class="sheet-inner">
    <div class="sheet-grab"></div>
    <h2 class="sheet-h">Objekt</h2>
    <div class="grid">${og.fields.map(f => `<label class="fld ${f.half ? 'half' : ''}"><span class="lbl">${esc(f.label)}</span><input class="field" data-os="${f.key}" data-sid="${sid}" value="${esc(st[f.key])}" autocomplete="off"></label>`).join('')}</div>
    ${floorsEditor(st)}
    <p class="muted small">Gilt für alle Türen an diesem Objekt. Fertige Protokolle behalten die Angaben von damals.</p>
    <button class="big-btn primary" data-act="kundeDone">Fertig</button>
  </div>`;
  sheet.classList.add('show');
}
// Alle Zeilen der Liste an- oder abwählen
// Ein Kästchen angehakt oder abgehakt; mit gedrückter Umschalttaste alle zwischen dem vorigen und diesem genauso
let selShift = false, selLast = null;
document.addEventListener('click', (e) => { if (e.target.closest?.('.sel-in, .sel-cb, td.cb')) selShift = e.shiftKey; }, true);
document.addEventListener('mousedown', (e) => { if (e.shiftKey && e.target.closest?.('.sel-in, .sel-cb, td.cb')) e.preventDefault(); }, true); // kein Text markieren
function selPick(t) {
  const S = selSet(), on = t.checked, boxes = [...document.querySelectorAll('input[data-sel], input[data-seli]')];
  const i = boxes.indexOf(t), j = selShift && selLast ? boxes.indexOf(selLast) : -1;
  const range = j >= 0 && i >= 0 ? boxes.slice(Math.min(i, j), Math.max(i, j) + 1) : [t];
  for (const x of range) { x.checked = on; const id = x.dataset.sel || x.dataset.seli; on ? S.add(id) : S.delete(id); }
  selShift = false; selLast = t;
  updSelBar();
}
function selAllToggle(on) {
  const S = selSet();
  document.querySelectorAll('input[data-sel], input[data-seli]').forEach(x => { x.checked = on; const id = x.dataset.sel || x.dataset.seli; on ? S.add(id) : S.delete(id); });
  updSelBar();
}

// ---------- Mehrere Türen gemeinsam ändern ----------
// Jede Eigenschaft der Tür (alle Felder der Stammdaten, Etage, Kunde) für alle ausgewählten auf einmal.
// Im Termin werden auch die offenen Protokolle angepasst; fertige Protokolle behalten die Angaben von damals.
let BE = null;
async function bulkOpen() {
  const termin = inTermin();
  let items = [], gids;
  if (termin) {
    // Im Termin sind Türen ausgewählt; ihre offenen Protokolle bekommen die Änderung mit
    gids = [...selItems];
    const all = await db.all('inspections');
    items = gids.map(g => latestProtoOf(all.filter(i => i.gateId === g), visit?.datum)).filter(Boolean);
  } else gids = [...selDoors];
  const gates = (await Promise.all(gids.map(id => db.get('gates', id)))).filter(Boolean);
  const open = items;
  if (!gates.length && !open.length) return snack('Nichts ausgewählt.');
  BE = { termin, gids: gates.map(g => g.id), items, open, sites: uniq(gates.map(g => g.siteId)) };
  bulkDraw();
}
// Die Datensätze, die eine Änderung bekommen: Türen und (im Termin) offene Protokolle ohne Tür
const beUnits = async () => {
  const gates = (await Promise.all(BE.gids.map(id => db.get('gates', id)))).filter(Boolean);
  const open = (await Promise.all(BE.open.map(i => db.get('inspections', i.id)))).filter(Boolean);
  return { gates, open };
};
// Felder aller vorkommenden Formulare (Tür und Tor haben verschiedene)
function beFields(units) {
  const kinds = new Map();
  for (const u of units) { const t = TEMPLATES[u.templateId] || TEMPLATE_TORE; if (!kinds.has(t.id)) kinds.set(t.id, t); }
  const out = [];
  for (const t of kinds.values()) for (const gr of t.header.filter(x => x.scope === 'gate')) for (const f of gr.fields.filter(f => !f.perInspection && f.type !== 'etage'))
    out.push({ k: `${t.id}|${gr.id}|${f.key}`, t, gr, f });
  return out;
}
// Aktueller Wert eines Felds: im Termin aus dem offenen Protokoll, sonst aus der Tür
function beValues(fd, gates, open) {
  const byGate = new Map(open.filter(i => i.gateId).map(i => [i.gateId, i]));
  const vals = [];
  for (const g of gates.filter(g => (g.templateId || TEMPLATE_TORE.id) === fd.t.id)) { const i = byGate.get(g.id); vals.push((i ? i.header?.[fd.gr.id]?.[fd.f.key] : g.data?.[fd.gr.id]?.[fd.f.key]) ?? ''); }
  for (const i of open.filter(i => !i.gateId && i.templateId === fd.t.id)) vals.push(i.header?.[fd.gr.id]?.[fd.f.key] ?? '');
  return vals;
}
const beSummary = (vals) => {
  const set = [...new Set(vals.map(v => String(v).trim()))];
  if (set.length === 1) return set[0] ? esc(set[0]) : '<span class="muted">leer</span>';
  return `<span class="muted">${L(`${set.length} verschiedene`, `${set.length} different`)}</span>`;
};
async function bulkDraw() {
  if (!BE) return;
  const { gates, open } = await beUnits(), units = [...gates, ...open.filter(i => !i.gateId)];
  const n = units.length, mixed = new Set(units.map(u => gateKind(u))).size > 1;
  const noun = mixed ? 'Türen und Tore' : gateKind(units[0] || {}) === 'tuer' ? (n === 1 ? 'Tür' : 'Türen') : (n === 1 ? 'Tor' : 'Tore');
  const fields = beFields(units);
  const row = (k, label, sum, extra = '') => `<button class="be-row" data-act="beField" data-k="${esc(k)}"${extra}><span class="be-l">${esc(label)}</span><span class="be-v">${sum}</span><span class="chev">›</span></button>`;
  let html = '';
  // Etage: nur wenn alle am selben Objekt sind
  if (gates.length) {
    if (BE.sites.length === 1) { const st = await db.get('sites', BE.sites[0]); const names = gates.map(g => floorName(st, g.etageId)); html += row('etage', 'Etage', beSummary(names)); }
    html += row('wp', 'Wartungspflicht', beSummary(gates.map(g => noWp(g) ? L('Nein', 'No') + (g.wpGrund ? ` (${g.wpGrund})` : '') : L('Ja', 'Yes'))));
    if (!BE.termin) { const cs = await Promise.all([...new Set(gates.map(g => g.customerId || ''))].map(id => id && db.get('customers', id))); html += `<button class="be-row" data-act="beKunde"><span class="be-l">Kunde</span><span class="be-v">${cs.length === 1 ? esc(cs[0]?.name || '–') : `<span class="muted">${L(`${cs.length} verschiedene`, `${cs.length} different`)}</span>`}</span><span class="chev">›</span></button>`; }
  }
  let lastHead = '';
  for (const fd of fields) {
    const head = (mixed ? (fd.t.kind === 'tuer' ? L('Nur Türen · ', 'Doors only · ') : L('Nur Tore · ', 'Gates only · ')) : '') + T(fd.gr.title);
    if (head !== lastHead) { html += `<h3 class="be-h">${esc(head)}</h3>`; lastHead = head; }
    html += row(fd.k, fd.f.label, beSummary(beValues(fd, gates, open)));
  }
  const sheet = document.getElementById('sheet');
  sheet.innerHTML = `<div class="sheet-inner be"><div class="sheet-grab"></div>
    <h2 class="sheet-h">${L(`${n} ${noun} gemeinsam ändern`, `Change ${n} ${lc(noun)} together`)}</h2>
    <p class="muted small">${L('Eigenschaft wählen.', 'Choose a property.')} ${BE.termin ? 'Geändert werden die Türen und die offenen Protokolle dieses Termins; fertige Protokolle bleiben, wie sie sind.' : 'Jede Änderung steht im Änderungsprotokoll der Tür.'}</p>
    <div class="be-list">${html}</div>
    <button class="big-btn" data-act="cancelDel">Fertig</button></div>`;
  sheet.classList.add('show');
}
async function bulkField(k) {
  if (!BE) return;
  const { gates, open } = await beUnits(), units = [...gates, ...open.filter(i => !i.gateId)];
  BE.k = k;
  const sheet = document.getElementById('sheet');
  const back = '<button class="big-btn" data-act="beBack">‹ Andere Eigenschaft</button>';
  if (k === 'etage') {
    const st = await db.get('sites', BE.sites[0]), cur = [...new Set(gates.map(g => g.etageId || ''))];
    sheet.innerHTML = `<div class="sheet-inner be"><div class="sheet-grab"></div><h2 class="sheet-h">${L(`Etage für ${gates.length} ${gates.length === 1 ? 'Tür' : 'Türen / Tore'}`, `Floor for ${gates.length} ${gates.length === 1 ? 'door' : 'doors / gates'}`)}</h2>
      <div class="be-opts">${floorsOf(st).slice().reverse().map(f => `<button class="chip be-opt ${cur.length === 1 && cur[0] === f.id ? 'on' : ''}" data-act="bePick" data-v="${f.id}">${esc(f.name)}</button>`).join('')}</div>
      ${floorsOf(st).length ? '' : '<p class="muted small">Dieses Objekt hat noch keine Etagen.</p>'}
      <button class="big-btn primary" data-act="beApply">Übernehmen</button>${cur.some(Boolean) ? '<button class="big-btn" data-act="beClear">Etage entfernen</button>' : ''}${back}</div>`;
    return;
  }
  if (k === 'wp') {
    const nNo = gates.filter(noWp).length, gr = uniq(gates.filter(noWp).map(g => g.wpGrund || ''));
    const all = uniq([...WP_GRUENDE, ...(await db.all('gates')).map(g => g.wpGrund)]);
    sheet.innerHTML = `<div class="sheet-inner be"><div class="sheet-grab"></div><h2 class="sheet-h">${L(`Wartungspflicht für ${gates.length} ${gates.length === 1 ? 'Tür' : 'Türen / Tore'}`, `Maintenance required for ${gates.length} ${gates.length === 1 ? 'door' : 'doors / gates'}`)}</h2>
      <p class="small be-now"><span class="muted">Jetzt:</span> ${gates.length - nNo ? `<span class="pill">${L(`Ja · ${gates.length - nNo}`, `Yes · ${gates.length - nNo}`)}</span>` : ''} ${nNo ? `<span class="pill">${L(`Nein · ${nNo}`, `No · ${nNo}`)}</span>` : ''}</p>
      <div class="be-opts"><button class="chip be-opt ${!nNo ? 'on' : ''}" data-act="beWp" data-v="ja">Ja</button><button class="chip be-opt ${nNo === gates.length ? 'on' : ''}" data-act="beWp" data-v="nein">Nein</button></div>
      <div id="beWpG" class="${nNo === gates.length ? '' : 'hidden'}"><label class="fld"><span class="lbl">Grund (freiwillig)</span><input class="field" id="beWpGrund" value="${esc(gr.length === 1 ? gr[0] : '')}" placeholder="z. B. Bestandsschutz" autocomplete="off"></label>
      <div class="be-opts">${all.map(x => `<button class="chip sm" data-act="beWpG" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div></div>
      <button class="big-btn primary" data-act="beApplyWp">${L(`Für alle ${gates.length} übernehmen`, `Apply to all ${gates.length}`)}</button>${back}</div>`;
    return;
  }
  const fd = beFields(units).find(x => x.k === k); if (!fd) return bulkDraw();
  const vals = beValues(fd, gates, open), cnt = new Map();
  vals.forEach(v => { v = String(v).trim(); cnt.set(v, (cnt.get(v) || 0) + 1); });
  const same = cnt.size === 1 ? [...cnt.keys()][0] : '';
  const n = vals.length, noun = fd.t.kind === 'tuer' ? (n === 1 ? 'Tür' : 'Türen') : (n === 1 ? 'Tor' : 'Tore');
  const now = [...cnt].sort((a, b) => b[1] - a[1]).map(([v, c]) => `<span class="pill">${v ? esc(v) : 'leer'} · ${c}</span>`).join(' ');
  let input;
  if (fd.f.type === 'choice') input = `<div class="be-opts">${fd.f.options.map(o => `<button class="chip be-opt ${same === o ? 'on' : ''}" data-act="bePick" data-v="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
  else {
    // Vorschläge: Werte dieses Felds an allen Türen
    const all = new Map(); (await db.all('gates')).forEach(g => { const v = String(g.data?.[fd.gr.id]?.[fd.f.key] ?? '').trim(); if (v) all.set(v, (all.get(v) || 0) + 1); });
    BE.sugg = [...all].sort((a, b) => b[1] - a[1]).map(([v]) => v); BE.same = same;
    const sugg = BE.sugg.slice(0, 10);
    input = `<label class="fld"><span class="lbl">Neuer Wert</span><span class="inwrap"><input class="field" id="beVal" value="${esc(same)}" ${fd.f.inputmode ? `inputmode="${fd.f.inputmode}"` : ''} placeholder="${cnt.size > 1 ? 'verschiedene Werte' : esc(fd.f.hint || '')}" autocomplete="off">${fd.f.unit ? `<span class="unit">${esc(fd.f.unit)}</span>` : ''}</span></label>
      ${sugg.length ? `<div class="be-opts" id="beSugg">${beChips(sugg)}</div>` : ''}`;
  }
  sheet.innerHTML = `<div class="sheet-inner be"><div class="sheet-grab"></div>
    <h2 class="sheet-h">${L(`${esc(fd.f.label)} für ${n} ${noun}`, `${esc(T(fd.f.label))} for ${n} ${lc(noun)}`)}</h2>
    <p class="small be-now"><span class="muted">Jetzt:</span> ${now}</p>
    ${input}
    <button class="big-btn primary" data-act="beApply">${L(`Für alle ${n} übernehmen`, `Apply to all ${n}`)}</button>
    ${vals.some(v => !blank(v)) ? `<button class="big-btn" data-act="beClear">Bei allen leeren</button>` : ''}
    ${back}</div>`;
  setTimeout(() => { const x = document.getElementById('beVal'); if (x && FINE.matches) { x.focus(); x.select(); } }, 60);
}
const beChips = (list) => list.map(v => `<button class="chip be-opt" data-act="bePick" data-v="${esc(v)}">${esc(v)}</button>`).join('');
// Beim Tippen ins Feld „Neuer Wert“ die Vorschläge unscharf filtern, beste Treffer zuerst
document.addEventListener('input', (e) => {
  if (e.target.id !== 'beVal' || !BE?.sugg) return;
  const box = document.getElementById('beSugg'); if (!box) return;
  const q = e.target.value.trim();
  box.innerHTML = beChips(!q || q === BE.same ? BE.sugg.slice(0, 10) : fuzzyFilter(BE.sugg.filter(v => normTxt(v) !== normTxt(q)), q).slice(0, 10));
});
async function bulkApply(val) {
  if (!BE || val == null) return snack('Bitte einen Wert wählen.');
  const k = BE.k, { gates, open } = await beUnits();
  let n = 0;
  if (k === 'etage') {
    for (const g of gates) if ((g.etageId || '') !== (val || '')) { await setDoorEtage(g.id, val || null); n++; }
  } else if (k === 'wp') {
    const ja = val === 'ja', grund = ja ? '' : (document.getElementById('beWpGrund')?.value || '');
    for (const g of gates) { const ch = setWp(g, ja, grund); if (!ch.length) continue; logDoor(g, ch, `von Hand geändert (${gates.length} gemeinsam)`); await saveGate(g); n++; }
  } else {
    const fd = beFields([...gates, ...open]).find(x => x.k === k); if (!fd) return;
    const nv = String(val).trim(), src = `von Hand geändert (${gates.length} gemeinsam)`;
    const byGate = new Map(open.filter(i => i.gateId).map(i => [i.gateId, i]));
    for (const g of gates.filter(g => (g.templateId || TEMPLATE_TORE.id) === fd.t.id)) {
      const ov = g.data?.[fd.gr.id]?.[fd.f.key] ?? '', i = byGate.get(g.id);
      let ch = false;
      if (ov !== nv) {
        if (!blank(ov) || nv) logDoor(g, [{ field: fd.f.label, from: blank(ov) ? '(leer)' : ov, to: nv || '(leer)' }], src);
        ((g.data ||= {})[fd.gr.id] ||= {})[fd.f.key] = nv; await saveGate(g); ch = true;
      }
      if (i && (i.header?.[fd.gr.id]?.[fd.f.key] ?? '') !== nv) { ((i.header ||= {})[fd.gr.id] ||= {})[fd.f.key] = nv; await db.put('inspections', i); ch = true; }
      if (ch) n++;
    }
    for (const i of open.filter(i => !i.gateId && i.templateId === fd.t.id)) {
      if ((i.header?.[fd.gr.id]?.[fd.f.key] ?? '') === nv) continue;
      ((i.header ||= {})[fd.gr.id] ||= {})[fd.f.key] = nv; await db.put('inspections', i); n++;
    }
  }
  if (BE.termin && visit) visit = await db.get('visits', visit.id) || visit;
  await route();
  await bulkDraw();
  snack(n ? L(`${n} geändert.`, `${n} changed.`) : 'Nichts geändert, alle hatten schon diesen Wert.');
}
function updSelBar() {
  const bar = document.getElementById('selBar'); if (!bar) return;
  const S = selSet(); bar.classList.toggle('hidden', !S.size);
  document.getElementById('selN').textContent = L(`${S.size} ausgewählt`, `${S.size} selected`);
  const boxes = [...document.querySelectorAll('input[data-sel], input[data-seli]')], all = document.querySelector('input[data-selall]');
  if (all) { const n = boxes.filter(x => x.checked).length; all.checked = !!boxes.length && n === boxes.length; all.indeterminate = n > 0 && n < boxes.length; }
}

async function renderDoor(id) {
  // Noch nicht gespeicherte Eingabe zuerst sichern; sonst ginge sie mit dem neu geladenen Stand verloren
  if (doorTimer) await flushReg();
  const R = await regData(), g = R.gates.find(x => x.id === id);
  if (!g) { location.hash = '#/tueren'; return; }
  curDoor = g; doorBase = structuredClone(g.data || {});
  const t = TEMPLATES[g.templateId] || TEMPLATE_TORE, u = gateUnit(g), st = R.sById.get(g.siteId), c = R.cById.get(g.customerId);
  const protos = R.inspections.filter(i => i.gateId === id).sort(protoSort);
  const nr = normNr(u.nr);
  const twins = nr ? R.gates.filter(x => x.id !== id && x.siteId === g.siteId && gateKind(x) === gateKind(g) && normNr(gateUnit(x).nr) === nr) : [];
  const vals = g.data || {};
  const groups = t.header.filter(x => x.scope === 'gate').map(gr => {
    const v = vals[gr.id] || {}, sw = grpSwitchable(t, gr);
    if (sw && grpOff(gr, g.secOn)) return panel(`${esc(gr.title)} ${grpSwitch(gr, false, 'gdToggle')}`, grpOffNote(u.noun), 'grp-off');
    const fields = gr.fields.filter(f => !f.perInspection && f.type !== 'etage' && (!f.showIf || v[f.showIf[0]] === f.showIf[1]));
    return panel(`${esc(gr.title)}${sw ? ' ' + grpSwitch(gr, true, 'gdToggle') : ''}`, `<div class="grid ${DESK ? 'dk-form' : ''}">${fields.map(f => f.type === 'choice' ? `
      <div class="fld"><span class="lbl">${esc(f.label)}</span><span class="chips opt">${f.options.map(o => `<button type="button" class="chip ${v[f.key] === o ? 'on' : ''}" data-act="gdchoice" data-h="${gr.id}.${f.key}" data-v="${esc(o)}">${esc(o)}</button>`).join('')}</span></div>` : `
      <label class="fld ${f.half ? 'half' : ''}"><span class="lbl">${esc(f.label)}</span><span class="inwrap">
        <input class="field" data-gd="${gr.id}.${f.key}" ${learnable(gr, f, t) ? `data-learn="${gr.id}.${f.key}"` : ''} value="${esc(v[f.key])}" ${f.inputmode ? `inputmode="${f.inputmode}"` : ''} enterkeyhint="next" autocomplete="off" ${f.hint ? `placeholder="${esc(f.hint)}"` : ''}>
        ${f.unit ? `<span class="unit">${esc(f.unit)}</span>` : ''}</span></label>`).join('')}</div>`);
  }).join('');
  const vById = new Map(R.visits.map(v => [v.id, v]));
  // Termine, in denen diese Tür eine Aufgabe hat (neueste zuerst)
  const inV = uniq(R.todos.filter(t => t.gateId === id && vById.has(t.visitId)).map(t => t.visitId)).map(x => vById.get(x))
    .sort((a, b) => dateKey(b.datum).localeCompare(dateKey(a.datum)));
  const vLine = inV.length ? `<p class="muted small door-visits">${L(`In ${inV.length === 1 ? 'Termin' : 'Terminen'}`, `In ${inV.length === 1 ? 'appointment' : 'appointments'}`)}: ${inV.slice(0, 6).map(v => {
    const ts = R.todos.filter(t => t.visitId === v.id && t.gateId === id), ok = ts.every(t => t.done);
    return `<a class="link" href="#/t/${v.id}">${esc(v.datum || 'ohne Datum')}</a>${ok ? ' ✓' : ''}`; }).join(' · ')}</p>` : '';
  const protoRow = (i) => {
    const [cls, label] = itemState(i);
    const src = [i.sig?.ag?.paper ? 'auf Papier unterschrieben' : '', kindOf(i) && kindOf(i) !== t.kind ? (kindOf(i) === 'tuer' ? 'Tür-Protokoll' : 'Tor-Protokoll') : ''].filter(Boolean).map(x => `<span>${x}</span>`).join(' · ');
    const act = `data-act="open" data-id="${i.id}"`;
    return DESK ? `<tr class="dt-click" ${act}><td class="nw"><b>${esc(i.datum || '–')}</b></td><td>${src}</td><td>${esc(i.header?.kunde?.name || '')}</td>
        <td><span class="pill ${cls === 'maengel' ? 'red' : cls === 'fertig' ? 'green' : cls === 'arbeit' ? 'attn' : ''}">${esc(label)}</span></td><td class="muted">${esc((i.remarks || '').split('\n')[0].slice(0, 80))}</td></tr>`
      : `<div class="row-wrap"><button class="list-row" ${act}><span><strong>${esc(i.datum || 'ohne Datum')}</strong> <span class="muted small">${src}</span><br>
        <span class="muted small">${esc((i.remarks || '').split('\n')[0].slice(0, 60))}</span></span>
        <span class="pill ${cls === 'maengel' ? 'red' : cls === 'fertig' ? 'green' : cls === 'arbeit' ? 'attn' : ''}">${esc(label)}</span></button></div>`;
  };
  const log = (g.log || []).slice().reverse();
  $app.innerHTML = `
    ${regBar(listBack || `#/o/${g.siteId}`, u.nr ? unitHead(u) : esc(u.standort || `${u.noun} ohne Standort`), `${esc(u.noun)} · ${esc(sname(st))}`,
      `${DESK ? `<button class="tb-btn primary" data-act="visitForGate" data-id="${g.id}" title="${L(`Neuer Termin mit Kunde, Objekt und ${u.noun === 'Tor' ? 'diesem Tor' : 'dieser ' + esc(u.noun)} als Wartung`, `New appointment with customer, site and this ${esc(lc(u.noun))} as maintenance`)}">📅 ${L(`Termin mit ${u.noun === 'Tor' ? 'diesem Tor' : 'dieser ' + esc(u.noun)}`, `Appointment with this ${esc(lc(u.noun))}`)}</button>` : ''}<button class="${DESK ? 'tb-btn icon' : 'icon-btn'}" data-act="menu" data-for="gate" data-id="${g.id}" aria-label="Mehr">⋯</button>`)}
    <main class="${DESK ? 'dk-page' : 'home'} reg-page">
      ${noteSection('gates', g.id, g.intNote)}
      ${twins.length ? `<div class="dup-box"><p>${L(`<b>⚠ ${esc(u.nrLabel)} ${esc(u.nr)} gibt es an diesem Objekt ${twins.length === 1 ? 'noch einmal' : `noch ${twins.length}-mal`}.</b> Bitte prüfen, ob es dieselbe ${esc(u.noun)} ist, und die doppelte löschen.`, `<b>⚠ ${esc(T(u.nrLabel))} ${esc(u.nr)} exists at this site ${twins.length === 1 ? 'once more' : `${twins.length} more times`}.</b> Please check whether it is the same ${esc(lc(u.noun))} and delete the duplicate.`)}</p>
        <div class="dup-acts">${twins.map(x => `<a class="dup-b lk" href="#/d/${x.id}" data-act="openDoor" data-id="${x.id}">${L('Zur anderen', 'To the other')}: ${esc(x.standort || L('ohne Standort', 'without location'))} ›</a>`).join('')}</div></div>` : ''}
      <section class="${DESK ? 'dk-sum' : 'card'} door-who">
        <span><span class="muted">Objekt</span> <a class="link" href="#/o/${g.siteId}" title="Objekt öffnen">${esc(sname(st))}</a></span>
        <span class="door-et"><span class="muted">Etage</span> ${etageSelect(st, g.etageId, g.id)}${floorsOf(st).some(f => f.map) ? ` <button class="mini-link" data-act="planFor" data-id="${g.id}">📍 ${g.pos ? 'Auf dem Plan zeigen' : 'Auf dem Plan setzen'}</button>` : ''}</span>
        <span><span class="muted">Kunde</span> ${c ? `<a class="link" href="#/k/${c.id}" title="Kunde öffnen">${esc(c.name || 'ohne Namen')}</a>` : '<b>kein Kunde</b>'} <button class="mini-link" data-act="moveDoorsAsk" data-id="${g.id}">ändern</button></span>
      </section>
      ${wpBox(g)}
      ${DESK ? '' : `<button class="big-btn primary" data-act="visitForGate" data-id="${g.id}">📅 ${L(`Termin mit ${u.noun === 'Tor' ? 'diesem Tor' : 'dieser ' + esc(u.noun)}`, `Appointment with this ${esc(lc(u.noun))}`)}</button>`}
      ${(() => {
        const tf = (t) => (t.ref?.startsWith('i:') ? t.label : t.ref?.startsWith('h:') ? t.label : '') || 'Allgemein';
        const open = (g.todos || []).filter(t => !t.done), done = (g.todos || []).filter(t => t.done).slice(-10).reverse();
        return panel(`📌 Zu prüfen <span class="muted small">${open.length}</span><button class="mini-link push-r" data-act="todoAdd" data-ref="" data-label="" data-gid="${g.id}">＋ Merken</button>`,
          `<div class="todo-wrap">${open.map(t => `<div class="todo-li"><span><b>${esc(tf(t))}</b>: ${esc(t.text)} <span class="muted small">${esc(t.src)}</span></span><button class="todo-ok" data-act="todoDone" data-id="${t.id}" title="Erledigt">✓</button><button class="mini-link" data-act="todoDel" data-id="${t.id}" title="Entfernen">✕</button></div>`).join('')
            || '<p class="muted small">Nichts offen. Im Protokoll jedes Feld mit 📌 merken, oder hier mit „＋ Merken“.</p>'}
          ${done.length ? `<details class="todo-done"><summary class="muted small">${L('Erledigt', 'Done')} (${done.length})</summary>${done.map(t => `<div class="todo-li done"><span><s>${esc(tf(t))}: ${esc(t.text)}</s> <span class="muted small">${L('erledigt', 'done')} ${esc(t.doneDatum || '')}</span></span><button class="mini-link" data-act="todoUndone" data-id="${t.id}">wieder öffnen</button></div>`).join('')}</details>` : ''}</div>`);
      })()}
      ${panel(`Protokolle <span class="muted small">${protos.length}</span><button class="mini-link push-r" data-act="fromGate" data-id="${g.id}" title="${L(`Neues Protokoll für ${u.noun === 'Tor' ? 'dieses Tor' : 'diese ' + esc(u.noun)}. Für ein früheres (z. B. vom Papier) einfach dessen Datum eintragen.`, `New report for this ${esc(lc(u.noun))}. For an earlier one (e.g. from paper) just enter its date.`)}">＋ Protokoll</button>`, vLine + (protos.length ? (DESK ? `<table class="dt"><thead><tr><th>Datum</th><th>Herkunft</th><th>Kunde</th><th>Ergebnis</th><th>Bemerkungen</th></tr></thead><tbody>${protos.map(protoRow).join('')}</tbody></table>` : protos.map(protoRow).join(''))
        : `<p class="${DESK ? 'dk-empty' : 'muted'}">Noch keine Protokolle. Mit „＋ Protokoll“ eins anlegen, für heute oder ein früheres vom Papier (dessen Datum eintragen).</p><button class="big-btn primary" data-act="fromGate" data-id="${g.id}">＋ Protokoll</button>`))}
      ${(() => {
        // Nur Werte, die im Protokoll selbst geändert wurden (✎); gesperrte Felder folgen ohnehin der Tür
        const lp = protos.filter(isReal)[0], d = lp ? protoDiffs(g, lp, st).filter(c => !lp.ownInit || lp.own?.[ownKey(c.gid, c.key)]) : [];
        return d.length ? `<div class="chg-box door-take"><b>ⓘ ${L(`Protokoll vom ${esc(lp.datum || '–')} weicht ab:`, `Report of ${esc(lp.datum || '–')} differs:`)}</b> ${d.map(c => `${esc(c.field)} <s>${esc(c.from)}</s> → <b>${esc(c.to)}</b>`).join(', ')}
          <button class="tb-btn sm primary" data-act="doorTakeProto" data-id="${lp.id}" data-gid="${g.id}">Übernehmen</button></div>` : '';
      })()}
      <div class="door-groups">${groups}</div>
      ${log.length ? panel(`Änderungen <span class="muted small">${log.length}</span>`, `<ul class="door-log">${log.slice(0, 50).map(l => `<li><span class="muted">${esc(l.datum)} · ${esc(T(l.src))}:</span> ${esc(T(l.field))} <s>${esc(T(l.from))}</s> → <b>${esc(T(l.to))}</b></li>`).join('')}</ul>`) : ''}
    </main>`;
  if (focusNr) { focusNr = false; document.querySelector(`input[data-gd="${t.unit.group}.${t.unit.nr}"]`)?.focus(); }
}
// Wartungspflicht an der Türseite: Ja / Nein, bei Nein ein freiwilliger Grund
function wpBox(g) {
  const no = noWp(g), u = gateUnit(g);
  return `<section class="${DESK ? 'dk-sum' : 'card'} door-wp ${no ? 'off' : ''}">
    <span class="muted">Wartungspflicht</span>
    <span class="chips opt"><button type="button" class="chip ${no ? '' : 'on'}" data-act="wpSet" data-id="${g.id}" data-v="ja" aria-pressed="${!no}">Ja</button><button type="button" class="chip ${no ? 'on' : ''}" data-act="wpSet" data-id="${g.id}" data-v="nein" aria-pressed="${no}">Nein</button></span>
    ${no ? `<label class="fld wp-grund"><span class="lbl">Grund (freiwillig)</span><input class="field" data-wpgrund="${g.id}" value="${esc(g.wpGrund || '')}" placeholder="z. B. Bestandsschutz" autocomplete="off"></label>
      <span class="chips wp-sugg">${WP_GRUENDE.filter(x => x !== g.wpGrund).map(x => `<button type="button" class="chip sm" data-act="wpGrund" data-id="${g.id}" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</span>
      <p class="muted small wp-note">${L(`${u.noun === 'Tor' ? 'Dieses Tor' : 'Diese ' + esc(u.noun)} kommt nicht von selbst in neue Termine, zählt dort nicht mit und wird beim Drucken eines Termins nur in der kurzen Liste „nicht wartungspflichtig“ genannt.`, `This ${esc(lc(u.noun))} is not added to new appointments automatically, does not count there and is only named in the short “not subject to maintenance” list when an appointment is printed.`)}</p>` : ''}
  </section>`;
}
async function wpChange(id, ja, grund) {
  const g = curDoor?.id === id ? curDoor : await db.get('gates', id); if (!g) return;
  const ch = setWp(g, ja, grund);
  if (!ch.length) return;
  logDoor(g, ch, 'von Hand geändert');
  await saveGate(g);
  if (location.hash === `#/d/${id}`) await renderDoor(id);
}
// Tür von Hand geändert (Türseite): beim Verlassen des Felds protokollieren, wenn vorher etwas anderes drinstand
function logDoorEdit(h) {
  const [gid, key] = h.split('.'), g = curDoor; if (!g) return;
  const from = doorBase[gid]?.[key], to = g.data?.[gid]?.[key] ?? '';
  if (!blank(from) && from !== to) {
    const f = doorFields(TEMPLATES[g.templateId]).find(([x, ff]) => x === gid && ff.key === key)?.[1];
    logDoor(g, [{ field: f?.label || key, from, to: to || '(leer)' }], 'von Hand geändert');
  }
  (doorBase[gid] ||= {})[key] = to;
  clearTimeout(doorTimer); doorTimer = null; return saveGate(g);
}
async function newDoor(siteId, customerId, kind) {
  const g = { id: uid(), siteId, customerId: customerId || null, templateId: BY_KIND[kind].id, data: {} };
  await saveGate(g);
  focusNr = true;
  location.hash = `#/d/${g.id}`;
}
// Kunde wählen: an einem Objekt hinzufügen oder für ausgewählte Türen setzen
async function openKundePicker(mode, ids = []) {
  kp = { mode, ids, custs: await db.all('customers') };
  const R = await regData();
  const site = mode === 'site' ? curSite : R.sById.get(R.gates.find(g => g.id === ids[0])?.siteId);
  kp.here = new Set(site ? kundenAt(site, R.gates) : []);
  kp.cur = mode === 'doors' && ids.length === 1 ? R.gates.find(g => g.id === ids[0])?.customerId : null;
  const sheet = document.getElementById('sheet');
  sheet.innerHTML = `<div class="sheet-inner">
    <div class="sheet-grab"></div>
    <h2 class="sheet-h">${mode === 'site' ? 'Kunde an diesem Objekt hinzufügen' : ids.length === 1 ? 'Kunde für diese Tür' : L(`Kunde für ${ids.length} Türen`, `Customer for ${ids.length} doors`)}</h2>
    <input class="field" id="kpSearch" placeholder="Kunde suchen oder neuen Namen eingeben" autocomplete="off">
    <div id="kpList" class="kp-list"></div>
    <button class="big-btn" data-act="cancelDel">Abbrechen</button>
  </div>`;
  sheet.classList.add('show');
  drawKp('');
}
function drawKp(q) {
  const box = document.getElementById('kpList'); if (!box || !kp) return;
  const toks = normTxt(q).split(/\s+/).filter(Boolean);
  const hits = kp.custs.filter(c => c.name && toks.every(t => normTxt([c.name, c.zusatz, c.strasse, c.plzOrt].join(' ')).includes(t)))
    .sort((a, b) => kp.here.has(b.id) - kp.here.has(a.id) || a.name.localeCompare(b.name, 'de')).slice(0, 12);
  box.innerHTML = hits.map(c => `<button class="list-row" data-act="kpPick" data-id="${c.id}"><span><strong>${c.id === kp.cur ? '✓ ' : ''}${esc(c.name)}</strong><br><span class="muted small">${esc([c.strasse, c.plzOrt].filter(Boolean).join(', '))}${kp.here.has(c.id) ? L(' · an diesem Objekt', ' · at this site') : ''}</span></span></button>`).join('')
    + (q.trim() ? `<button class="list-row" data-act="kpNew"><span><strong>＋ ${L(`Neuer Kunde „${esc(q.trim())}“`, `New customer “${esc(q.trim())}”`)}</strong></span></button>` : '')
    + (!hits.length && !q.trim() ? '<p class="muted small">Namen eintippen, um einen Kunden zu suchen oder neu anzulegen.</p>' : '');
}
async function kpApply(cid) {
  const { mode, ids } = kp; kp = null; closeJump();
  if (mode === 'site') {
    const st = await db.get('sites', curSite.id);
    st.kundenIds = uniq([...(st.kundenIds || []), cid]); if (!st.customerId) st.customerId = cid;
    await db.put('sites', st); curSite = st;
    return route();
  }
  const c = await db.get('customers', cid);
  let n = 0;
  for (const id of ids) {
    const g = await db.get('gates', id); if (!g || g.customerId === cid) continue;
    const old = g.customerId && await db.get('customers', g.customerId);
    logDoor(g, [{ field: 'Kunde', from: old?.name || '–', to: c?.name || '–' }], 'von Hand geändert');
    g.customerId = cid; await saveGate(g); n++;
  }
  selDoors = new Set();
  await route();
  snack(n ? L(`${n === 1 ? '1 Tür' : `${n} Türen`} jetzt bei ${c?.name || 'Kunde'}.`, `${n === 1 ? '1 door' : `${n} doors`} now with ${c?.name || 'customer'}.`) : 'Nichts geändert.');
}
async function editKunde(cid) {
  const c = await db.get('customers', cid); if (!c) return;
  const kg = TEMPLATE_TORE.header.find(x => x.id === 'kunde');
  const sheet = document.getElementById('sheet');
  sheet.innerHTML = `<div class="sheet-inner">
    <div class="sheet-grab"></div>
    <h2 class="sheet-h">Kunde</h2>
    <div class="grid">${kg.fields.map(f => `<label class="fld ${f.half ? 'half' : ''}"><span class="lbl">${esc(f.label)}</span><input class="field" data-ck="${f.key}" data-cid="${cid}" value="${esc(c[f.key])}" autocomplete="off"></label>`).join('')}</div>
    <p class="muted small">Gilt für alle Objekte und Türen dieses Kunden. Fertige Protokolle behalten die Angaben von damals.</p>
    <button class="big-btn primary" data-act="kundeDone">Fertig</button>
  </div>`;
  sheet.classList.add('show');
}


// ---------- Zu prüfen: Merkzettel an der Tür ----------
// In jedem Protokoll lässt sich jedes Feld mit 📌 und einer Notiz merken (z. B. beim Nachtragen eines alten Protokolls).
// Die Einträge gehören zur Tür (gate.todos) und erscheinen in späteren Protokollen am Feld und oben in einer Liste, bis sie erledigt sind.
// Im Protokoll, in dem ein Eintrag entstand, lässt er sich nur entfernen; in Protokollen mit früherem Datum erscheint er nicht.
let curTodos = [];
async function loadTodos() { curTodos = insp?.gateId ? ((await db.get('gates', insp.gateId))?.todos || []) : []; }
const openTodos = (ref) => curTodos.filter(t => !t.done && (ref === undefined || t.ref === ref) && !(t.fromDatum && insp && dateKey(t.fromDatum) > dateKey(insp.datum)));
const ownTodo = (t) => !!insp && t.inspId === insp.id;
// Am Feld nur der 📌: grau = keine Notiz, rot = offene Notiz. Der Text erscheint erst beim Antippen (im Blatt unten).
const pinBtn = (ref, label) => {
  if (!insp || insp.vorlage) return '';
  const n = openTodos(ref).length;
  const tip = n ? `${L('Zu prüfen', 'To check')}: ${openTodos(ref).map(t => t.text).join(' · ')}` : 'Für vor Ort merken: zu prüfen';
  return `<button type="button" class="pin-btn ${n ? 'on' : ''}" data-act="todoAdd" data-ref="${esc(ref)}" data-label="${esc(label)}" title="${esc(tip)}" aria-label="${n ? 'Notiz zu prüfen ansehen' : 'Zu prüfen merken'}">📌${n > 1 ? `<sup>${n}</sup>` : ''}</button>`;
};
// Zu welchem Abschnitt gehört ein Eintrag? i:<Prüfpunkt> -> Abschnitt, h:<Gruppe.Feld> -> Stammdaten
function todoStep(t) {
  if (!t.ref?.startsWith('i:')) return 0;
  const n = tpl.sections.findIndex(x => x.items.some(it => it.id === t.ref.slice(2)));
  return n < 0 ? 0 : n + 1;
}
function todoListCard() {
  const list = openTodos(); if (!list.length) return '';
  return `<section class="card todo-card"><h2>📌 ${L(`Zu prüfen an ${unitOf(insp).noun === 'Tor' ? 'diesem Tor' : 'dieser ' + esc(unitOf(insp).noun)}`, `To check on this ${esc(lc(unitOf(insp).noun))}`)} <span class="muted small">${list.length}</span></h2>
    ${list.map(t => `<div class="todo-li"><button class="link" data-act="goto" data-step="${todoStep(t)}"><b>${esc(t.label || 'Allgemein')}</b>: ${esc(t.text)}</button>
      <span class="muted small">${esc(t.src)}</span>${ownTodo(t) ? '' : `<button class="todo-ok" data-act="todoDone" data-id="${t.id}">✓</button>`}</div>`).join('')}</section>`;
}
function todoAddSheet(ref, label, gid = null) {
  const existing = insp && !gid && ref ? openTodos(ref) : [];
  const sheet = document.getElementById('sheet');
  sheet.innerHTML = `<div class="sheet-inner">
    <div class="sheet-grab"></div>
    <h2 class="sheet-h">📌 ${L('Vor Ort prüfen', 'Check on site')}${label ? `: ${esc(T(label))}` : ''}</h2>
    ${existing.map(t => `<div class="todo-box"><span>${esc(t.text)} <span class="muted small">(${esc(t.src)})</span></span>
      ${ownTodo(t) ? `<button class="mini-link" data-act="todoDel" data-id="${t.id}">entfernen</button>` : `<button class="todo-ok" data-act="todoDone" data-id="${t.id}">✓ Erledigt</button>`}</div>`).join('')}
    ${`<textarea class="field" rows="3" id="todoText" placeholder="${existing.length ? 'Weitere Notiz …' : 'z. B. Schließer war undicht, prüfen ob getauscht'}"></textarea>`}
    ${`<button class="big-btn primary" data-act="todoSave" data-ref="${esc(ref)}" data-label="${esc(label)}" data-gid="${gid || ''}">Merken</button>`}
    <button class="big-btn" data-act="cancelDel">${existing.length ? 'Schließen' : 'Abbrechen'}</button>
  </div>`;
  sheet.classList.add('show');
  if (!existing.length) setTimeout(() => document.getElementById('todoText')?.focus(), 50);
}
async function todoChange(gid, fn) {
  const g = await db.get('gates', gid); if (!g) return null;
  g.todos = fn([...(g.todos || [])]);
  await saveGate(g);
  if (insp?.gateId === gid) curTodos = g.todos;
  if (curDoor?.id === gid) curDoor.todos = g.todos;
  return g;
}
async function todoSave(b) {
  const text = document.getElementById('todoText')?.value.trim();
  if (!text) { snack('Bitte kurz notieren, was zu prüfen ist.'); return; }
  const gid = b.dataset.gid || insp?.gateId; if (!gid) return;
  const own = insp && insp.gateId === gid;
  const src = own ? `aus Protokoll vom ${insp.datum || todayDE()}` : `notiert ${todayDE()}`;
  await todoChange(gid, (l) => [...l, { id: uid(), ref: b.dataset.ref || '', label: b.dataset.label || '', text, src, at: new Date().toISOString(), done: false, ...(own ? { inspId: insp.id, fromDatum: insp.datum || todayDE() } : {}) }]);
  closeJump(); buzz();
  if (insp) renderStepKeepScroll(); else { const y = scrollY; await renderDoor(gid); window.scrollTo(0, y); }
}
async function todoSetDone(id, done, gid0 = null) {
  const inT = !!gid0 && /^#\/(t|plan)\//.test(location.hash), inP = /^#\/plan\//.test(location.hash); // Termin-Liste oder Plan mit Termin
  const gid = gid0 || insp?.gateId || curDoor?.id; if (!gid) return;
  await todoChange(gid, (l) => l.map(t => t.id === id ? { ...t, done, doneAt: done ? new Date().toISOString() : null, doneDatum: done ? todayDE() : null, doneIn: done ? (inT ? null : insp?.id || null) : null } : t));
  buzz(15); closeJump();
  const rr = async () => { if (inP) return planRefresh(); if (inT) return rerenderVisitKeep(); if (insp) renderStepKeepScroll(); else { const y = scrollY; await renderDoor(gid); window.scrollTo(0, y); } };
  await rr();
  if (done) undoInline('Als erledigt markiert', async () => { await todoChange(gid, (l) => l.map(t => t.id === id ? { ...t, done: false, doneAt: null, doneDatum: null, doneIn: null } : t)); rr(); });
}
async function todoDel(id) {
  const gid = insp?.gateId || curDoor?.id; if (!gid) return;
  await todoChange(gid, (l) => l.filter(t => t.id !== id));
  closeJump();
  if (insp) renderStepKeepScroll(); else { const y = scrollY; await renderDoor(gid); window.scrollTo(0, y); }
}
async function todoCounts() { const m = new Map(); for (const g of await db.all('gates')) { const n = (g.todos || []).filter(t => !t.done).length; if (n) m.set(g.id, n); } return m; }
const todoPill = (n) => n ? `<span class="pill todo-pill" title="${L(`${n} Punkte zu prüfen`, `${n} items to check`)}">📌 ${n}</span>` : '';


// ---------- Vorschläge aus früheren Einträgen ----------
// Felder mit wiederkehrenden Werten (Hersteller, Typ, Antrieb …): alle bisherigen Werte aller Türen als Liste,
// die beim Tippen enger wird. Nummern, Standort und Zahlenfelder bekommen keine Vorschläge.
const learnable = (g, f, t) => g.scope === 'gate' && f.type !== 'choice' && !f.perInspection && !f.inputmode
  && f.key !== t.unit.nr && f.key !== t.unit.standort && !/fabrNr|nr$/i.test(f.key);
let learnVals = new Map();
async function loadLearn() {
  const cnt = new Map();
  const add = (k, v, w) => { v = String(v ?? '').trim(); if (!v) return; const m = cnt.get(k) || new Map(); const key = v.toLowerCase(); const o = m.get(key) || { v, n: 0 }; o.n += w; m.set(key, o); cnt.set(k, m); };
  for (const t of Object.values(TEMPLATES)) for (const g of t.header) for (const f of g.fields) (f.suggest || []).forEach(v => add(`${t.kind}|${g.id}.${f.key}`, v, 0.5));
  for (const gate of await db.all('gates')) { const k = gateKind(gate); for (const [gid, grp] of Object.entries(gate.data || {})) for (const [key, v] of Object.entries(grp || {})) add(`${k}|${gid}.${key}`, v, 1); }
  learnVals = new Map([...cnt].map(([k, m]) => [k, [...m.values()].sort((a, b) => b.n - a.n || a.v.localeCompare(b.v, 'de')).map(o => o.v)]));
}
const learnKind = () => tpl?.kind || (curDoor && gateKind(curDoor)) || 'tuer';
// learnIdx: markierter Vorschlag (beim Tippen der erste), learnMoved: mit Pfeiltasten gewählt
let learnIdx = -1, learnMoved = false;
function learnShow(inp) {
  const q = normTxt(inp.value.trim());
  const all = learnVals.get(`${learnKind()}|${inp.dataset.learn}`) || [];
  const hits = fuzzyFilter(all.filter(v => normTxt(v) !== q), q).slice(0, 8);
  let box = inp.parentElement.querySelector('.learn-sg');
  if (!hits.length) { box?.remove(); return; }
  if (!box) { box = document.createElement('div'); box.className = 'suggest learn-sg'; box.setAttribute('role', 'listbox'); inp.after(box); box.addEventListener('pointerdown', (e) => e.preventDefault()); }
  learnIdx = q ? 0 : -1; learnMoved = false;
  box.innerHTML = hits.map((v, i) => `<button type="button" class="sg-item ${i === learnIdx ? 'on' : ''}" role="option" data-act="learnPick" data-i="${i}" data-v="${esc(v)}">${esc(v)}</button>`).join('');
}
function learnPick(btn) {
  const inp = btn.closest('.inwrap, .fld')?.querySelector('input[data-learn]'); if (!inp) return;
  inp.value = btn.dataset.v;
  btn.closest('.learn-sg')?.remove();
  inp.dispatchEvent(new Event('input', { bubbles: true }));
  inp.dispatchEvent(new Event('change', { bubbles: true }));
  buzz();
}
// Im Feld-Label steht der 📌-Knopf vor dem Eingabefeld, darum ist er für den Browser das Ziel des Labels:
// ein Klick irgendwo ins Label (Feldname, Vorschlag, der dabei verschwindet) würde „Vor Ort prüfen“ öffnen.
// Das verhindern; ein Klick auf den Feldnamen setzt stattdessen den Cursor ins Feld.
document.addEventListener('click', (e) => {
  if (e.target.matches?.('input.field.locked[data-h]')) { e.preventDefault(); return doorUnlock(e.target.dataset.h); }
  const lb = e.target.closest?.('label'); if (!lb || !lb.querySelector('.pin-btn, .unlock-btn')) return;
  if (e.target.closest('.pin-btn, .unlock-btn, input, textarea, select')) return;
  e.preventDefault();
  if (!e.target.closest('button, a')) lb.querySelector('input, textarea, select')?.focus();
}, true);
document.addEventListener('focusin', (e) => { if (e.target.matches?.('input[data-learn]')) learnShow(e.target); });
// Datumsfelder: Kurzeingabe beim Verlassen des Felds (oder mit Enter) in TT.MM.JJJJ umwandeln und speichern
function dateFix(inp) { const v = normDate(inp.value); if (v !== inp.value) { inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); } }
document.addEventListener('focusout', (e) => { if (e.target.matches?.('input[data-date]')) dateFix(e.target); });
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches?.('input[data-date]')) dateFix(e.target); });
document.addEventListener('focusout', (e) => { if (e.target.matches?.('input[data-learn]')) setTimeout(() => e.target.parentElement?.querySelector('.learn-sg')?.remove(), 150); });
document.addEventListener('input', (e) => { if (e.target.matches?.('input[data-learn]')) learnShow(e.target); });
// Deckung des Scans (Plan ↔ Scan), beim Ansehen und beim Ausrichten
document.addEventListener('input', (e) => {
  if (!e.target.matches?.('input[data-pvova]') || !PS) return;
  const a = +e.target.value;
  if (PS.ovEdit) PS.ovEdit.a = a; else { PS.ovA = a; planOvMem[PS.fid] = { id: PS.ov, a }; }
  ovApply();
});
document.addEventListener('keydown', (e) => {
  const inp = e.target; if (!inp.matches?.('input[data-learn]')) return;
  const box = inp.parentElement.querySelector('.learn-sg'); if (!box) return;
  const items = [...box.querySelectorAll('.sg-item')];
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopImmediatePropagation(); learnMoved = true; learnIdx = (learnIdx + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; items.forEach((x, i) => x.classList.toggle('on', i === learnIdx)); }
  else if (e.key === 'Enter' && learnMoved && learnIdx >= 0) { e.preventDefault(); e.stopImmediatePropagation(); learnPick(items[learnIdx]); }
  // Tab übernimmt den markierten Vorschlag; der Browser springt danach wie gewohnt ins nächste Feld
  else if (e.key === 'Tab' && !e.shiftKey && learnIdx >= 0 && items[learnIdx]) { learnPick(items[learnIdx]); inp.parentElement.querySelector('.learn-sg')?.remove(); }
  else if (e.key === 'Escape') { e.stopImmediatePropagation(); box.remove(); }
}, true);


// ---------- Interne Notizen (nur für uns, kommen nie ins Protokoll) ----------
// Jede Tür, jeder Termin, Kunde, jedes Objekt und Protokoll hat ein Feld intNote.
let ctxNotes = {};
// Eine Notiz pro Ding, immer am Ende seiner eigenen Seite. Nur für uns, kommt nie ins Protokoll.
const INOTE_LBL = { inspections: ['diesem Protokoll', 'this report'], gates: ['dieser Tür', 'this door'], sites: ['diesem Objekt', 'this site'], customers: ['diesem Kunden', 'this customer'], visits: ['diesem Termin', 'this appointment'] }; // i18n-ok: beide Sprachen
const openINotes = new Set();
function noteSection(store, id, val) {
  if (!id) return '';
  const key = `${store}:${id}`;
  if (!val && !openINotes.has(key)) return `<button type="button" class="inote-btn" data-act="inoteOpen" data-key="${key}">📝 ＋ Interne Notiz</button>`;
  return `<section class="${DESK ? 'dk-panel' : 'card'} inote-card"><button type="button" class="inote-x" data-act="inoteDel" data-key="${key}" aria-label="Notiz entfernen" title="Notiz entfernen">✕</button><label class="inote-l"><span class="lbl">📝 Interne Notiz <span class="muted small">nur für uns, nicht im Protokoll</span></span>
    <textarea class="field" rows="2" data-inote="${key}" placeholder="${L(`Notiz zu ${INOTE_LBL[store][0]}`, `Note on ${INOTE_LBL[store][1]}`)}">${esc(val || '')}</textarea></label></section>`;
}
let inoteChain = Promise.resolve();
function saveINote(key, val) {
  const [store, id] = key.split(':');
  if (store === 'inspections' && insp?.id === id) { insp.intNote = val; return saveSoon(); }
  if (store === 'visits' && visit?.id === id && !insp) { visit.intNote = val; return saveVisitSoon(); }
  if (store === 'gates' && curDoor?.id === id) { curDoor.intNote = val; clearTimeout(doorTimer); doorTimer = setTimeout(() => { doorTimer = null; saveGate(curDoor); }, 400); return; }
  if (insp) ctxNotes[store] = val;
  inoteChain = inoteChain.then(async () => { const r = await db.get(store, id); if (r) { r.intNote = val; await db.put(store, r); } });
}

// ---------- Dateien (Anhänge) an Termin, Kunde, Objekt ----------
// Beliebig viele Dateien (PDF, Excel, Bilder …), jede mit eigener kurzer Notiz. Inhalt liegt in photos (siehe files.js).
// Steht direkt bei der internen Notiz. Ohne Dateien nur ein kleiner Knopf „📎 ＋ Datei“.
const FILE_WARN = 50 * 1024 * 1024; // ab hier Hinweis: Sicherung und „Termin senden“ werden groß
const fileUrls = new Map();          // Datei-id → blob:-URL (für Öffnen und Herunterladen)
function extrasSection(store, rec, id = rec?.id) {
  const n = noteSection(store, id, rec?.intNote), f = filesSection(store, rec, id);
  return n.startsWith('<button') && f.startsWith('<label') ? `<div class="extra-btns">${n}${f}</div>` : n + f;
}
const fileAddBtn = (key, cls) => `<label class="${cls} file-add" title="${L('Datei anhängen (PDF, Excel, Bild …). Am PC auch einfach ins Fenster ziehen.', 'Attach a file (PDF, Excel, image …). On a PC you can also drag it into the window.')}">📎 ＋ Datei<input type="file" multiple data-fileadd="${key}" hidden></label>`;
function filesSection(store, rec, id = rec?.id) {
  if (!id) return '';
  const key = `${store}:${id}`, fs = liveFiles(rec);
  if (!fs.length) return fileAddBtn(key, 'inote-btn');
  const total = fs.reduce((a, f) => a + (f.size || 0), 0);
  return `<section class="${DESK ? 'dk-panel' : 'card'} files-card" data-files="${key}">
    <div class="files-h"><span class="lbl">📎 ${cnt(fs.length, 'Datei', 'Dateien')} <span class="muted small">${fmtSize(total)}</span></span>${fileAddBtn(key, 'mini-link')}</div>
    <ul class="file-list">${fs.map(f => fileRow(key, f)).join('')}</ul></section>`;
}
function fileRow(key, f) {
  const meta = [fmtSize(f.size), f.addedAt ? new Date(f.addedAt).toLocaleDateString(LANG === 'en' ? 'en-GB' : 'de-DE') : ''].filter(Boolean).join(' · ');
  const url = fileUrls.get(f.id), view = viewable(f.type);
  const href = url ? ` href="${url}"` : '';
  return `<li class="file-row" data-fid="${f.id}">
    <a class="file-open"${href} data-fopen="${f.id}" ${view ? 'target="_blank" rel="noopener"' : `download="${esc(f.name)}"`} title="${view ? 'Öffnen' : 'Herunterladen'}"><span class="file-ic">${fileIcon(f)}</span><span class="file-nm notr">${esc(f.name || 'Datei')}</span></a>
    <span class="muted small file-meta notr">${esc(meta)}</span>
    <a class="file-dl"${href} data-fopen="${f.id}" download="${esc(f.name || 'Datei')}" title="Herunterladen" aria-label="Herunterladen">⤓</a>
    <button type="button" class="file-x" data-act="fileDel" data-key="${key}" data-id="${f.id}" title="Datei löschen" aria-label="Datei löschen">✕</button>
    <input class="field sm file-note" data-filenote="${key}:${f.id}" value="${esc(f.note || '')}" placeholder="${L('Notiz zur Datei (was ist das?)', 'Note on this file (what is it?)')}" autocomplete="off" enterkeyhint="done">
  </li>`;
}
// Nach jedem Neuzeichnen: echte Links (blob:) eintragen, damit Öffnen ohne Umweg über ein Popup klappt.
// Fehlt der Inhalt auf diesem Gerät, wird die Zeile ausgegraut.
let fileHydrating = false;
async function hydrateFiles() {
  if (fileHydrating) return; fileHydrating = true;
  try {
    for (const a of document.querySelectorAll('a[data-fopen]:not([href])')) {
      const id = a.dataset.fopen;
      if (!fileUrls.has(id)) {
        const ph = await db.get('photos', id).catch(() => null);
        if (!ph?.blob) { a.closest('.file-row')?.classList.add('file-missing'); a.removeAttribute('data-fopen'); a.title = L('Inhalt fehlt auf diesem Gerät', 'Content is missing on this device'); continue; }
        fileUrls.set(id, URL.createObjectURL(ph.blob));
      }
      a.href = fileUrls.get(id);
    }
  } finally { fileHydrating = false; }
  if (document.querySelector('a[data-fopen]:not([href])')) setTimeout(hydrateFiles, 50);
}
new MutationObserver(() => { if (document.querySelector('a[data-fopen]:not([href])')) hydrateFiles(); }).observe(document.getElementById('app'), { childList: true, subtree: true });
// Datensatz ändern (über dieselbe Kette wie die Felder von Kunde/Objekt, damit nichts überschrieben wird)
function fileUpdate(key, fn) {
  const [store, id] = key.split(':');
  return (ckChain = ckChain.then(async () => {
    const r = await db.get(store, id); if (!r) return;
    fn(r);
    if (!(r.filesDel || []).length) delete r.filesDel;
    await db.put(store, r);
    if (store === 'visits' && visit?.id === id) Object.assign(visit, { files: r.files, filesDel: r.filesDel, updatedAt: r.updatedAt });
    if (!r.filesDel && visit?.id === id) delete visit.filesDel;
  }).catch(e => console.warn('Datei', e)));
}
async function addFiles(key, list) {
  const files = [...(list || [])].filter(f => f && f.size >= 0);
  if (!files.length) return;
  const need = files.reduce((a, f) => a + f.size, 0);
  try {
    const est = await navigator.storage?.estimate?.();
    if (est?.quota && est.quota - (est.usage || 0) < need * 1.2) return snack(L(`Nicht genug Speicher auf diesem Gerät (${fmtSize(need)} nötig, ${fmtSize(Math.max(0, est.quota - (est.usage || 0)))} frei).`, `Not enough storage on this device (needs ${fmtSize(need)}, ${fmtSize(Math.max(0, est.quota - (est.usage || 0)))} free).`));
  } catch {}
  snack(L(`${cnt(files.length, 'Datei', 'Dateien')} wird gespeichert …`, `Saving ${cnt(files.length, 'Datei', 'Dateien')} …`));
  const added = [];
  for (const file of files) {
    const id = uid();
    try { await db.put('photos', { id, blob: file, fileOf: key, name: file.name || '', type: file.type || '' }); }
    catch (e) { snack(e?.name === 'QuotaExceededError' ? L(`Kein Platz mehr für „${file.name}“.`, `No space left for “${file.name}”.`) : L(`„${file.name}“ ließ sich nicht speichern.`, `“${file.name}” could not be saved.`)); continue; }
    added.push({ id, name: file.name || 'Datei', type: file.type || '', size: file.size, note: '', addedAt: new Date().toISOString() });
  }
  if (!added.length) return;
  await fileUpdate(key, (r) => { r.files = [...liveFiles(r), ...added]; });
  requestPersistence();
  buzz();
  await route();
  const big = added.some(f => f.size >= FILE_WARN);
  setTimeout(() => snack(big ? L('Gespeichert. Große Datei: Sicherung und „Termin senden“ werden dadurch entsprechend größer.', 'Saved. Large file: backups and “Send appointment” get bigger accordingly.')
    : L(`${cnt(added.length, 'Datei', 'Dateien')} angehängt.`, `${cnt(added.length, 'Datei', 'Dateien')} attached.`)), 200);
}
function askFileDel(key, fid) {
  const [store, id] = key.split(':');
  db.get(store, id).then(r => {
    const f = liveFiles(r).find(x => x.id === fid); if (!f) return;
    const sheet = document.getElementById('sheet');
    sheet.innerHTML = `<div class="sheet-inner">
      <div class="sheet-grab"></div>
      <h2 class="sheet-h">Datei löschen?</h2>
      <p class="notr"><b>${esc(f.name)}</b>${f.note ? `<br><span class="muted">${esc(f.note)}</span>` : ''}</p>
      <p class="muted small">Die Datei wird von diesem Gerät gelöscht. Das lässt sich nicht rückgängig machen.</p>
      <button class="big-btn danger solid" data-act="fileDelYes" data-key="${key}" data-id="${fid}">🗑 Datei löschen</button>
      <button class="big-btn" data-act="cancelDel">Abbrechen</button>
    </div>`;
    sheet.classList.add('show');
  });
}
async function delFile(key, fid) {
  await fileUpdate(key, (r) => { r.files = (r.files || []).filter(f => f.id !== fid); r.filesDel = [...new Set([...(r.filesDel || []), fid])]; });
  await db.del('photos', fid);
  const u = fileUrls.get(fid); if (u) { URL.revokeObjectURL(u); fileUrls.delete(fid); }
  await route();
  setTimeout(() => snack('Datei gelöscht.'), 200);
}
const fileNoteTimers = new Map();
function saveFileNote(ref, val) {
  const [store, id, fid] = ref.split(':');
  clearTimeout(fileNoteTimers.get(ref));
  fileNoteTimers.set(ref, setTimeout(() => fileUpdate(`${store}:${id}`, (r) => { const f = (r.files || []).find(x => x.id === fid); if (f) f.note = val; }), 400));
}
// Laptop: Datei auf eine Seite mit Dateien ziehen (Termin, Kunde, Objekt)
const fileDropKey = () => document.querySelector('#app [data-fileadd]')?.dataset.fileadd || null;
let ctxPos = false;
// Knopf „Auf dem Plan zeigen/setzen“ für die Tür dieses Protokolls (nur wenn das Objekt einen Plan hat)
const planBtnInsp = () => insp?.gateId && floorsOf(ctxSite).some(f => f.map) ? `<button type="button" class="mini-link plan-btn" data-act="planFor" data-id="${insp.gateId}">📍 ${ctxPos ? 'Auf dem Plan zeigen' : 'Auf dem Plan setzen'}</button>` : '';
async function loadCtxNotes() {
  const [g, st, c] = await Promise.all([insp?.gateId && db.get('gates', insp.gateId), insp?.siteId && db.get('sites', insp.siteId), insp?.customerId && db.get('customers', insp.customerId)]);
  ctxSite = st || null; ctxEtage = g?.etageId || null; ctxPos = !!g?.pos;
  ctxNotes = { gates: g?.intNote || '', sites: st?.intNote || '', customers: c?.intNote || '', visits: ctxVid() ? (await db.get('visits', ctxVid()))?.intNote || '' : '' };
}


// ---------- Etagen ----------
// Jedes Objekt hat eine geordnete Liste von Etagen: site.etagen = [{ id, name, order }].
// Eine Tür zeigt mit gate.etageId auf eine davon. Später kann jede Etage einen Plan bekommen (z. B. etage.map)
// und jede Tür ihre Lage darauf (z. B. gate.pos = { etageId, x, y }), ohne dass sich hier etwas ändert.
function floorRank(name) {
  const n = normTxt(name).replace(/[\s.]+/g, ''); let m;
  if ((m = n.match(/^(\d+)(ug|kg|untergeschoss|keller)/))) return -Number(m[1]);
  if (/^(ug|kg|keller|untergeschoss|souterrain)/.test(n)) return -1;
  if (/^(eg|erdgeschoss|hochparterre|hp|parterre)/.test(n)) return 0;
  if ((m = n.match(/^(\d+)(og|obergeschoss|etage|stock)/))) return Number(m[1]);
  if (/^(dg|dach)/.test(n)) return 90;
  return null;
}
const floorsOf = (site) => (site?.etagen || []).slice().sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'de', { numeric: true }));
const floorName = (site, id) => floorsOf(site).find(f => f.id === id)?.name || '';
const FLOOR_QUICK = ['2. UG', 'UG', 'EG', '1. OG', '2. OG', '3. OG', '4. OG', 'DG'];
function addFloor(site, name) {
  name = name.trim(); if (!name) return null;
  const fl = floorsOf(site), same = fl.find(f => normTxt(f.name).replace(/[\s.]/g, '') === normTxt(name).replace(/[\s.]/g, ''));
  if (same) return same;
  // Nach Geschoss einsortieren (UG unter EG unter 1. OG …), unbekannte Namen ans Ende
  const r = floorRank(name), f = { id: uid(), name, order: 0 };
  const at = r == null ? -1 : fl.findIndex(x => (floorRank(x.name) ?? Infinity) > r);
  at < 0 ? fl.push(f) : fl.splice(at, 0, f);
  fl.forEach((x, k) => { x.order = k; });
  site.etagen = fl;
  return f;
}
function etageSelect(site, cur, gid) {
  return `<select class="field" data-etage="${gid}"><option value="">– keine Etage –</option>${floorsOf(site).reverse().map(f => `<option value="${f.id}" ${f.id === cur ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}<option value="__new">＋ Neue Etage …</option></select>`;
}
async function setDoorEtage(gid, eid) {
  const g = await db.get('gates', gid); if (!g) return;
  const st = await db.get('sites', g.siteId);
  const from = floorName(st, g.etageId), to = floorName(st, eid);
  if ((g.etageId || '') === (eid || '')) return;
  if (from) logDoor(g, [{ field: 'Etage', from, to: to || '(keine)' }], insp ? `Prüfung vom ${insp.datum || todayDE()}` : 'von Hand geändert');
  g.etageId = eid || null;
  await saveGate(g);
  if (curDoor?.id === gid) Object.assign(curDoor, { etageId: g.etageId, log: g.log });
  if (insp?.gateId === gid) ctxEtage = g.etageId;
}
let ctxSite = null, ctxEtage = null;
function askNewEtage(siteId, gid, h = '') {
  const sheet = document.getElementById('sheet');
  sheet.innerHTML = `<div class="sheet-inner">
    <div class="sheet-grab"></div>
    <h2 class="sheet-h">Neue Etage</h2>
    <input class="field" id="etName" placeholder="z. B. 1. OG, Zwischengeschoss, Halle 2" autocomplete="off">
    <div class="chips">${FLOOR_QUICK.map(n => `<button class="chip" data-act="etQuick" data-v="${esc(n)}">${esc(n)}</button>`).join('')}</div>
    <button class="big-btn primary" data-act="etSave" data-site="${siteId}" data-gid="${gid || ''}" data-h="${h}">Anlegen</button>
    <button class="big-btn" data-act="etCancel">Abbrechen</button>
  </div>`;
  sheet.classList.add('show');
  setTimeout(() => document.getElementById('etName')?.focus(), 50);
}
async function etSave(siteId, gid, name, h = '') {
  const st = await db.get('sites', siteId); if (!st || !name.trim()) return;
  const f = addFloor(st, name); await db.put('sites', st);
  if (gid) await setDoorEtage(gid, f.id);
  if (h && insp) { const [g, k] = h.split('.'); (insp.header[g] ||= {})[k] = f.id; await saveNow(); }
  closeJump();
  if (insp) { await loadCtxNotes(); renderStepKeepScroll(); } else route();
}
// Etagen eines Objekts verwalten (im Objekt-Fenster)
function floorsEditor(st) {
  // Angezeigt wie im Haus: oberste Etage oben. ↑ macht eine Etage höher, ↓ tiefer.
  const fl = floorsOf(st), top = fl.slice().reverse();
  return `<div class="fl-edit"><span class="lbl">Etagen <span class="muted small">(oben die oberste)</span></span>
    ${top.map((f, i) => `<div class="fl-row"><input class="field sm" data-flname="${st.id}:${f.id}" value="${esc(f.name)}" autocomplete="off">
      <button class="mini-x" data-act="flMove" data-site="${st.id}" data-id="${f.id}" data-d="1" ${i === 0 ? 'disabled' : ''} aria-label="Nach oben" title="Eine Etage höher">↑</button>
      <button class="mini-x" data-act="flMove" data-site="${st.id}" data-id="${f.id}" data-d="-1" ${i === top.length - 1 ? 'disabled' : ''} aria-label="Nach unten" title="Eine Etage tiefer">↓</button>
      ${f.map ? `<button class="mini-x plan-b on" data-act="planGo" data-site="${st.id}" data-id="${f.id}" title="Plan öffnen" aria-label="Plan öffnen">🗺</button>` : planPickBtn(st.id, f.id, '＋ Plan', 'mini-x plan-b')}
      <button class="mini-x" data-act="flDel" data-site="${st.id}" data-id="${f.id}" aria-label="Löschen">×</button></div>`).join('') || '<p class="muted small">Noch keine Etagen.</p>'}
    <div class="chips">${FLOOR_QUICK.filter(n => !fl.some(f => normTxt(f.name).replace(/[\s.]/g, '') === normTxt(n).replace(/[\s.]/g, ''))).map(n => `<button class="chip" data-act="flAdd" data-site="${st.id}" data-v="${esc(n)}">＋ ${esc(n)}</button>`).join('')}
      <button class="chip" data-act="flAddAsk" data-site="${st.id}">＋ andere …</button></div></div>`;
}
let flChain = Promise.resolve();
async function flUpdate(siteId, fn) {
  await flChain; await ckChain;
  const st = await db.get('sites', siteId); if (!st) return;
  fn(st); await db.put('sites', st);
  if (doorScope === siteId && !document.getElementById('sheet').classList.contains('show')) { const y = scrollY; await renderObjekt(siteId); return window.scrollTo(0, y); }
  const box = document.querySelector('.fl-edit'); if (box) box.outerHTML = floorsEditor(st);
}


// ---------- Etagenplan ansehen ----------
// Bild liegt im Speicher "photos" ({ planSite, planEtage }), die Etage zeigt mit etage.map = { photoId, w, h } darauf.
let planCtl = null, planUrl = null, planCur = null, planPdf = null, MK = null;
const FINE = matchMedia('(hover: hover) and (pointer: fine)');
// Zurück vom Protokoll / von der Tür zum Plan: Ausschnitt, Drehung und gewählte Tür wie vorher
let planMem = null, planRestore = null, planReload = false, planHashCur = '', protoFrom = '';
function planClose() { MK = null; if (planCtl && PS) planMem = { hash: planHashCur, view: planCtl.view, sel: PS.sel, back: planBack }; planCtl?.destroy(); planCtl = null; planPdf?.destroy(); planPdf = null; planCur = null; PS = null; ovClear(); if (planUrl) { URL.revokeObjectURL(planUrl); planUrl = null; } document.documentElement.classList.remove('pv-open'); }
// cam: direkt die Kamera öffnen (Handy / Tablet)
const planUpBtn = (sid, fid, label, cls = 'chip', cam = false) => `<label class="${cls} plan-up">${label}<input type="file" accept="${cam ? 'image/*' : 'image/*,application/pdf,.pdf'}" ${cam ? 'capture="environment"' : ''} data-planup="${sid}:${fid}" hidden></label>`;
const ovUpBtn = (sid, fid, label, cam = false) => `<label class="big-btn plan-up">${label}<input type="file" accept="${cam ? 'image/*' : 'image/*,application/pdf,.pdf'}" ${cam ? 'capture="environment"' : ''} data-ovup="${sid}:${fid}" hidden></label>`;
// PDFs, die in diesem Objekt schon als Plan dienen (jede nur einmal gespeichert)
const sitePdfs = (st) => { const m = new Map(); floorsOf(st).forEach(f => { if (f.map?.pdfId && !m.has(f.map.pdfId)) m.set(f.map.pdfId, { id: f.map.pdfId, name: f.map.name || 'PDF', pages: f.map.pages || 1 }); }); return [...m.values()]; };
const pdfPickBtns = (st, fid, cls = 'big-btn') => sitePdfs(st).map(p => `<button class="${cls}" data-act="pdfPick" data-site="${st.id}" data-id="${fid}" data-pdf="${p.id}">📄 ${L('Seite aus', 'Page from')} ${esc(p.name)}</button>`).join('');
// Auf Touch-Geräten: Foto aufnehmen oder Bild wählen; am PC direkt die Dateiauswahl
const planPickBtn = (sid, fid, label, cls) => FINE.matches ? planUpBtn(sid, fid, label, cls) : `<button class="${cls}" data-act="planAdd" data-site="${sid}" data-id="${fid}">${label}</button>`;
const planSources = (sid, fid, cls = 'big-btn') => FINE.matches ? planUpBtn(sid, fid, '🖼 Bild oder PDF wählen', cls)
  : `${planUpBtn(sid, fid, '📷 Foto aufnehmen', cls + ' primary', true)}${planUpBtn(sid, fid, '🖼 Bild oder PDF aus Galerie oder Dateien', cls)}`;
async function planAdd(sid, fid) {
  const st = await db.get('sites', sid);
  const sheet = document.getElementById('sheet');
  sheet.innerHTML = `<div class="sheet-inner"><div class="sheet-grab"></div><h2 class="sheet-h">Plan für diese Etage</h2>
    <p class="muted small">Den Grundriss möglichst gerade von oben fotografieren, z. B. den Fluchtplan an der Wand. Oder eine PDF der Grundrisse wählen: Sie bleibt bei jedem Zoom scharf.</p>
    ${planSources(sid, fid)}${pdfPickBtns(st, fid)}<button class="big-btn" data-act="cancelDel">Abbrechen</button></div>`;
  sheet.classList.add('show');
}
async function renderPlan(sid, fid) {
  planClose();
  const st = await db.get('sites', sid); if (!st) { location.hash = '#/o'; return; }
  const fl = floorsOf(st), f = fl.find(x => x.id === fid) || fl.find(x => x.map) || fl[0];
  if (!f) { location.hash = `#/o/${sid}`; return; }
  // Tür zeigen: liegt sie auf einer anderen Etage, dorthin wechseln
  if (planCtx.gid) { const g0 = await db.get('gates', planCtx.gid); if (g0?.pos?.etageId && g0.pos.etageId !== fid && fl.some(x => x.id === g0.pos.etageId)) { location.replace(`#/plan/${sid}/${g0.pos.etageId}${planSuffix(true)}`); return; } }
  if (f.id !== fid) { history.replaceState(null, '', `#/plan/${sid}/${f.id}${planSuffix(true)}`); lastHash = location.hash; }
  const isPdf = !!f.map?.pdfId;
  const ph = f.map && await db.get('photos', isPdf ? f.map.pdfId : f.map.photoId);
  if (ph?.blob && !isPdf) planUrl = URL.createObjectURL(ph.blob);
  if (planSqSid !== sid) { planSq = ''; planSqSid = sid; }
  planCur = { sid, fid: f.id }; planHashCur = location.hash;
  const rs = planRestore && planRestore.hash === location.hash ? planRestore : null; planRestore = null;
  const fine = FINE.matches;
  const tabs = planTabs(st, f.id);
  const ctrls = fine ? `<div class="pv-ui pv-tools">
      <button class="pv-b" data-act="pvZoom" data-d="-1" title="Verkleinern">−</button><span class="pv-val" id="pvZ">100 %</span><button class="pv-b" data-act="pvZoom" data-d="1" title="Vergrößern">＋</button>
      <span class="pv-sep"></span>
      <button class="pv-b" data-act="pvRot" data-d="-15" title="Nach links drehen">⟲</button><span class="pv-val" id="pvR">0°</span><button class="pv-b" data-act="pvRot" data-d="15" title="Nach rechts drehen">⟳</button>
      <span class="pv-sep"></span>
      <button class="pv-b wide" data-act="pvNorth" title="Drehung auf 0°">⬆ Gerade</button><button class="pv-b wide" data-act="pvFit" title="Ganzen Plan zeigen">⤢ Ganz</button>
      <span class="pv-sep"></span>
      <button class="pv-b wide" data-act="mkOn" title="Auf dem Plan zeichnen: Zeichen, Pfeile, Freihand">✏️ Zeichnen</button><button class="pv-b" data-act="pvKeys" title="Maus-Hilfe">?</button></div>`
    : `<div class="pv-ui pv-fab"><button class="pv-round place" data-act="pvPlace" aria-label="Türen platzieren">📍</button><button class="pv-round" data-act="pvNorth" aria-label="Drehung auf 0°"><span class="pv-compass" id="pvC">⬆</span></button><button class="pv-round" data-act="pvFit" aria-label="Ganzen Plan zeigen">⤢</button><button class="pv-round" data-act="mkOn" aria-label="Auf dem Plan zeichnen">✏️</button></div>`;
  $app.innerHTML = `<div class="pv ${fine ? 'fine' : 'touch'}">
    <header class="pv-ui pv-top">
      <button class="pv-b" data-act="menuGo" data-href="${esc(planBack || `#/o/${sid}`)}" aria-label="Zurück" title="Zurück">‹</button>
      <div class="pv-title"><b>${esc(f.name)}</b><span>${esc(sname(st))}</span></div>
      ${ph ? `<button class="pv-b" data-act="pvSrch" aria-label="Tür suchen" title="${FINE.matches ? 'Tür suchen (Strg + F)' : 'Tür suchen'}">🔍</button>` : ''}
      ${ph ? `<button class="pv-b" data-act="planMenu" data-site="${sid}" data-id="${f.id}" aria-label="Plan ändern" title="Plan ersetzen oder entfernen">⋯</button>` : ''}
      ${xBtn('pv-b')}
    </header>
    <nav class="pv-ui pv-tabs" id="pvTabs">${tabs}</nav>
    ${ph ? '<div class="pv-ui pv-vbar hidden" id="pvVbar"></div><div class="pv-ui pv-vbar pv-obar hidden" id="pvObar"></div>' : ''}
    ${ph ? `<div class="pv-stage" id="pvStage"><div class="pv-world">${isPdf ? `<canvas id="pvImg" class="pv-pdf" style="width:${f.map.w}px;height:${f.map.h}px" aria-label="${L('Plan', 'Plan')} ${esc(f.name)}"></canvas>` : `<img id="pvImg" src="${planUrl}" width="${f.map.w}" height="${f.map.h}" alt="${L('Plan', 'Plan')} ${esc(f.name)}" draggable="false">`}</div><div class="pv-pins" id="pvPins"></div></div>
      ${ctrls}
      <p class="pv-ui pv-placehint hidden" id="pvPlaceHint"></p>
      <div class="pv-ui pv-draw hidden" id="pvDraw"></div>
      <div class="pv-ui pv-ovedit hidden" id="pvOvEdit"></div>
      <div class="pv-ui pv-list" id="pvList"></div>
      <p class="pv-ui pv-hint" id="pvHint">${fine ? 'Doppelklick: Tür oder Tor setzen · Ziehen: verschieben · Mausrad: zoomen · Umschalt + Rad oder rechte Maustaste: drehen · Nummer ziehen: woanders hinlegen' : 'Ein Finger: verschieben<br>Zwei Finger: zoomen und drehen<br>Nummer lange drücken: woanders hinlegen<br>📍 tippen, um Türen zu setzen'}</p>`
    : `<div class="pv-empty"><p>${L(`Für <b>${esc(f.name)}</b> gibt es noch keinen Plan.`, `There is no plan for <b>${esc(f.name)}</b> yet.`)}</p><p class="muted small">Ein Foto, Bild oder eine PDF des Grundrisses wählen. Bei einer PDF mit mehreren Seiten lässt sich jede Seite einer Etage zuordnen, und sie bleibt bei jedem Zoom scharf. Der Plan bleibt auf diesem Gerät und wird mit Terminen mitgeschickt.</p>
      <div class="pv-src">${FINE.matches ? planUpBtn(sid, f.id, '🖼 Bild oder PDF für den Plan wählen', 'big-btn primary') : planSources(sid, f.id)}${pdfPickBtns(st, f.id)}</div></div>`}
  </div>`;
  document.documentElement.classList.add('pv-open');
  if (!ph) return;
  const stage = document.getElementById('pvStage'), zEl = document.getElementById('pvZ'), rEl = document.getElementById('pvR'), cEl = document.getElementById('pvC');
  planCtl = mountPlan(stage, document.getElementById('pvImg'), {
    w: f.map.w, h: f.map.h, rot: +settings.get('planRot:' + f.id, 0) || 0,
    initView: rs?.view,
    pad: FINE.matches ? 28 : 18,
    onRot: (r) => settings.set('planRot:' + f.id, Math.round(r * 10) / 10),
    onTap: (x, y, t) => planTap(x, y, t),
    onDbl: (x, y) => planTap(x, y, 'mouse', true),
    tapMode: () => !!(PS && (PS.place || PS.armed || PS.find || PS.ovEdit?.pick)),
    adjust: ovAdjust,
    draw: { on: () => !!PS?.draw, start: (x, y) => MK?.start(x, y), move: (x, y) => MK?.move(x, y), end: () => MK?.end(), cancel: () => MK?.cancel() },
    onChange: (v, fitS) => {
      layoutPins(); planPdf?.changed(); MK?.viewChanged(); if (PS?.ovEdit?.pick) ovPts(document.getElementById('pvPins'));
      if (zEl) zEl.textContent = `${Math.round(v.s / fitS * 100)} %`;
      if (rEl) rEl.textContent = `${Math.round(v.r)}°`;
      if (cEl) { cEl.style.transform = `rotate(${v.r}deg)`; cEl.parentElement.classList.toggle('off', Math.abs(v.r) < 0.5); }
    },
  });
  setTimeout(() => { document.getElementById('pvHint')?.classList.add('gone'); layoutPins(); }, 4000);
  { const ctl = planCtl; MK = mountMarkup(stage.querySelector('.pv-world'), { w: f.map.w, h: f.map.h, marks: f.map.marks || [], ctl: () => ctl, onSave: (m) => mkSave(sid, f.id, m), onChange: drawMkBar, onTextAt: (at) => mkTextOpen(at) });
    Object.assign(MK.st, settings.get('mkSt', {})); }
  if (isPdf) {
    const ctl = planCtl;
    openPdf(ph.id, ph.blob).then(doc => {
      if (planCtl !== ctl) return;
      planPdf = mountPdfLayer(stage.querySelector('.pv-world'), document.getElementById('pvImg'), f.map, doc, stage);
      planPdf.attach(ctl);
      planPdf.ready.catch(() => snack('Diese PDF-Seite lässt sich nicht zeichnen.'));
    }).catch(() => snack('Diese PDF lässt sich nicht öffnen.'));
  }
  const om = planOvMem[f.id], ovs = (f.map.overlays || []).map(o => ({ ...o }));
  PS = { sid, fid: f.id, site: st, w: f.map.w, h: f.map.h, place: false, armed: null, sel: null, ovs, ov: ovs.some(o => o.id === om?.id) ? om.id : null, ovA: om?.a ?? 100, ovEdit: null };
  await planLoad(sid);
  drawVbar(); drawTabs(); drawObar(); drawOv();
  const ovNew = ovs.some(o => o.id === planOvEditNext) ? planOvEditNext : null; planOvEditNext = null;
  pinPointers(document.getElementById('pvPins')); listDrag();
  drawPins();
  if (ovNew) return ovEditMode(ovNew);
  if (rs) { if (rs.sel && PS.gates.some(g => g.id === rs.sel)) setTimeout(() => openCard(rs.sel), 150); return; }
  if (planCtx.gid) {
    const g = PS.gates.find(x => x.id === planCtx.gid);
    if (g?.pos?.etageId === f.id) { const fl0 = planFlashNext === g.id; planFlashNext = null; setTimeout(() => { planCtl?.focus(g.pos.x, g.pos.y, 2.5, fl0); openCard(g.id); if (fl0) pinFlash(g.id); }, 120); }
    else if (g) { PS.armed = g.id; setPlaceHint(); }
  }
}

// ---------- Zeichnen auf dem Plan (markup.js) ----------
// ✏️ schaltet den Zeichenmodus ein. Dann zeichnet ein Finger / die linke Maustaste; Türen lassen sich nicht antippen.
// Zeichnungen gehören zur Etage (etage.map.marks) und werden sofort gespeichert.
function mkSave(sid, fid, marks) {
  flChain = flChain.then(async () => {
    const st = await db.get('sites', sid), f = st?.etagen?.find(x => x.id === fid); if (!f?.map) return;
    if (marks.length) f.map.marks = marks; else delete f.map.marks;
    await db.put('sites', st);
  }).catch(() => snack('Zeichnung konnte nicht gespeichert werden.'));
}
const MK_TOOLS = [['select', 'Auswählen: Zeichnung antippen, dann ziehen; am runden Griff ziehen: Größe und Drehung'], ['pen', 'Freihand'], ['arrow', 'Pfeil'], ['rect', 'Rechteck: von Ecke zu Ecke ziehen'], ['o', 'Kreis: tippen, oder von der Mitte aus ziehen'], ['text', 'Text: auf den Plan tippen, dann schreiben']];
const MK_STAMPS = [['x', 'Kreuz'], ['ok', 'Haken'], ['warn', 'Warnzeichen'], ['q', 'Fragezeichen']];
const MK_INK = { red: 'Rot', blue: 'Blau', green: 'Grün', pink: 'Pink', black: 'Schwarz' };
const MK_W = ['Dünn', 'Mittel', 'Dick'];
const MK_IC = { pen: { p: [3, 17, 7, 8, 11, 15, 15, 6, 21, 12] }, arrow: { s: 8, p: [4, 20, 20, 4] }, x: { s: 15, x: 12, y: 12 }, o: { s: 17, x: 12, y: 12 }, ok: { s: 18, x: 12, y: 12 }, warn: { s: 16, x: 12, y: 13 }, q: { s: 18, x: 12, y: 12 }, rect: { p: [4, 6, 20, 6, 20, 18, 4, 18] }, text: { s: 19, x: 12, y: 12, b: 2, txt: 'T' } };
const mkIcon = (t, c) => t === 'select' ? '<svg class="mk-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3v16l4.2-4.1 3 6.6 2.8-1.3-3-6.4H19z" fill="currentColor"/></svg>' : `<svg class="mk-ic" viewBox="0 0 24 24" aria-hidden="true">${markSvg({ t, c, w: 2.6, ...MK_IC[t] })}</svg>`;
function drawMkBar() {
  const el = document.getElementById('pvDraw'); if (!el || !PS || !MK) return;
  el.classList.toggle('hidden', !PS.draw);
  if (!PS.draw) return;
  const s = MK.st, on = (x) => x ? ' on' : '', selM = MK.selected;
  const tb = ([t, n]) => `<button type="button" class="pv-b mk-t${on(s.tool === t)}" data-act="mkTool" data-t="${t}" title="${n}" aria-label="${n}" aria-pressed="${s.tool === t}">${mkIcon(t, s.ink)}</button>`;
  // Zeilen: Werkzeuge · Zeichen und Aktionen · Farben und Stärken (am PC nebeneinander)
  el.innerHTML = `<div class="pv-dr">${MK_TOOLS.map(tb).join('')}<button type="button" class="pv-b wide mk-done" data-act="mkOff">Fertig</button></div>
    <div class="pv-dr">${MK_STAMPS.map(tb).join('')}
      <button type="button" class="pv-b mk-t${on(s.tool === 'erase')}" data-act="mkTool" data-t="erase" title="Radierer: über eine Zeichnung wischen" aria-label="Radierer" aria-pressed="${s.tool === 'erase'}">🧽</button>
      <button type="button" class="pv-b" data-act="mkUndo" title="Rückgängig" aria-label="Rückgängig" ${MK.canUndo ? '' : 'disabled'}>↶</button>
      ${selM?.t === 'text' ? '<button type="button" class="pv-b" data-act="mkTxtEdit" title="Text ändern" aria-label="Text ändern">✎</button>' : ''}
      ${selM ? '<button type="button" class="pv-b mk-del" data-act="mkDel" title="Ausgewählte Zeichnung löschen" aria-label="Ausgewählte Zeichnung löschen">🗑</button>' : ''}</div>
    <div class="pv-dr">${INKS.map(c => `<button type="button" class="mk-ink mk-bg-${c}${on(s.ink === c)}" data-act="mkInk" data-c="${c}" title="${MK_INK[c]}" aria-label="${MK_INK[c]}" aria-pressed="${s.ink === c}"></button>`).join('')}
      <span class="pv-sep"></span>
      ${WIDTHS.map((w, i) => `<button type="button" class="pv-b mk-w${on(s.wi === i)}" data-act="mkW" data-i="${i}" title="${MK_W[i]}" aria-label="${MK_W[i]}" aria-pressed="${s.wi === i}"><i class="mk-bg-${s.ink}" style="width:${w * 1.6 + 3}px;height:${w * 1.6 + 3}px"></i></button>`).join('')}
</div>`;
}
// Text schreiben / ändern: kleines Fenster oben über dem Plan (Tastatur am Handy verdeckt es nicht)
function mkTextOpen(at, val = '') {
  mkTextClose();
  PS.txt = at ? { at } : { edit: true };
  document.getElementById('pvStage')?.insertAdjacentHTML('beforeend', `<div class="pv-ui pv-txt" id="pvTxt">
    <textarea class="field" id="pvTxtIn" rows="3" translate="no" placeholder="Text eingeben (mehrere Zeilen möglich)">${esc(val)}</textarea>
    <div class="pv-txt-b"><button type="button" class="pv-b" data-act="mkTxtX">Abbrechen</button><button type="button" class="pv-b wide mk-done" data-act="mkTxtOk">Übernehmen</button></div></div>`);
  const ta = document.getElementById('pvTxtIn');
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); mkTextOk(); } // i18n-ok (Taste)
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); mkTextClose(); } // i18n-ok (Taste)
  });
  setTimeout(() => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 30);
}
function mkTextClose() { document.getElementById('pvTxt')?.remove(); if (PS) PS.txt = null; }
function mkTextOk() {
  const val = document.getElementById('pvTxtIn')?.value || '', t = PS?.txt; mkTextClose();
  if (!t || !MK) return;
  if (t.edit) MK.setText(val); else MK.addText(t.at, val);
}
function mkMode(onOff) {
  if (!PS || !MK) return;
  PS.draw = onOff; if (!onOff) { MK.deselect(); mkTextClose(); }
  if (onOff) { closeSrch(); PS.place = false; PS.armed = null; if (PS.find) closeFind(); if (PS.sel) { closeCard(); drawPins(); } setPlaceHint(); }
  document.querySelector('.pv')?.classList.toggle('drawing', onOff);
  drawMkBar();
  const h = document.getElementById('pvHint');
  if (h && onOff) {
    h.innerHTML = FINE.matches ? 'Ziehen: zeichnen · Mausrad: zoomen · Leertaste oder mittlere Maustaste + Ziehen: verschieben' : 'Ein Finger: zeichnen<br>Zwei Finger: verschieben, zoomen und drehen';
    h.classList.remove('gone'); clearTimeout(h._t); h._t = setTimeout(() => h.classList.add('gone'), 3500);
  }
}
// Ist etwas (mit „Auswählen“ oder durch Antippen) gewählt, ändern Farbe und Stärke die gewählte Zeichnung. Ein eben
// gesetztes Zeichen ist nur zum Verschieben / Drehen gewählt: Farbe und Stärke gelten dann für das Nächste. ein anderes Werkzeug hebt die Auswahl auf
function mkSet(k, v) { if (!MK) return; MK.st[k] = v; if (MK.selected && (k === 'ink' || k === 'wi')) { if (MK.selAuto) MK.deselect(); else MK.restyle(k, v); } if (k === 'tool' && v !== 'select') MK.deselect(); if (k === 'ink' && MK.st.tool === 'erase') MK.st.tool = 'pen'; settings.set('mkSt', { ...MK.st }); drawMkBar(); }

// ---------- Scans über dem Plan (z. B. ein ausgedruckter Plan mit Notizen) ----------
// etage.map.overlays = [{ id, name, w, h, x, y, s, r }]: das Bild liegt in "photos" (id, { planSite, planEtage, overlay: true })
// und wird in Planpunkten aufgelegt: Planpunkt = (x, y) + Drehung(r) · s · Scanpunkt. Türen und Zeichnungen bleiben darüber.
// Anzeige (ein/aus, welcher Scan, Deckung) gilt nur, solange die App offen ist.
let planOvMem = {};
const ovUrls = new Map();
const ovCur = () => PS?.ovs?.find(o => o.id === (PS.ovEdit?.id || PS.ov)) || null;
const ovRot = (x, y, d) => { const a = d * Math.PI / 180; return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]; };
async function ovUrlOf(id) {
  if (!ovUrls.has(id)) { const ph = await db.get('photos', id); if (!ph?.blob) return null; ovUrls.set(id, URL.createObjectURL(ph.blob)); }
  return ovUrls.get(id);
}
function ovClear() { ovUrls.forEach(u => URL.revokeObjectURL(u)); ovUrls.clear(); }
// Lage und Deckung setzen (läuft bei jeder Geste, daher ohne Warten)
function ovApply() {
  const el = document.getElementById('pvOv'), o = ovCur(); if (!el || !o) return;
  const E = PS.ovEdit, pk = E?.pick;
  el.style.transform = `translate(${o.x}px, ${o.y}px) rotate(${o.r}deg) scale(${o.s})`;
  el.style.opacity = pk ? (pk.pts.length % 2 ? 0 : 1) : (E ? E.a : PS.ovA) / 100;
  el.classList.toggle('edit', !!E && !pk);
}
async function drawOv() {
  if (!PS) return;
  const world = document.querySelector('#pvStage .pv-world'), o = ovCur();
  let el = document.getElementById('pvOv');
  if (!world || !o) { el?.remove(); return; }
  // Das Bild sofort anlegen (nicht erst nach dem Laden), sonst entstehen bei schnellem Umschalten zwei
  if (!el) { el = document.createElement('img'); el.id = 'pvOv'; el.className = 'pv-ov'; el.alt = ''; el.draggable = false; world.appendChild(el); }
  el.style.width = o.w + 'px'; el.style.height = o.h + 'px'; ovApply();
  if (el.dataset.id === o.id) return;
  el.dataset.id = o.id; el.removeAttribute('src');
  const url = await ovUrlOf(o.id); if (!PS || ovCur() !== o || !el.isConnected) return;
  if (!url) { el.remove(); return snack('Dieser Scan ist nicht mehr auf dem Gerät.'); }
  el.src = url;
}
// Leiste unter den Etagen: Scan ein/aus, welcher Scan, Deckung, Ausrichten
function drawObar() {
  const el = document.getElementById('pvObar'); if (!el || !PS) return;
  const n = PS.ovs.length, show = n && !PS.ovEdit;
  el.classList.toggle('hidden', !show); el.closest('.pv')?.classList.toggle('has-obar', !!show);
  if (!show) { el.innerHTML = ''; return; }
  const o = PS.ovs.find(x => x.id === PS.ov), on = !!o;
  el.innerHTML = `<button type="button" class="pv-vt ${on ? 'on' : ''}" data-act="ovT" role="switch" aria-checked="${on}" title="${on ? 'Scan ausblenden' : 'Scan über dem Plan zeigen'}"><span class="pv-sw"></span>Scan</button>`
    + (on ? (n > 1 ? `<select class="pv-vsel" data-pvov aria-label="Scan wählen">${PS.ovs.map(x => `<option value="${x.id}" ${x.id === o.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>` : '')
      + `<button type="button" class="pv-vgo" data-act="ovEdit" data-id="${o.id}">✎ Ausrichten</button>`
      + `<label class="pv-ova" title="Wie stark der Scan den Plan verdeckt"><span>Plan</span><input type="range" min="0" max="100" step="5" value="${PS.ovA}" data-pvova aria-label="Deckung des Scans"><span>Scan</span></label>`
      : `<span class="pv-voff">${cnt(n, 'Scan', 'Scans')}</span>`);
}
function ovShow(id) {
  if (!PS) return;
  PS.ov = id || null; planOvMem[PS.fid] = { id: PS.ov, a: PS.ovA };
  drawObar(); drawOv();
}
// Ausrichten: Gesten bewegen den Scan (oder wahlweise den Plan); 2 Punkte: je zweimal Scan und Plan antippen
function ovEditMode(id) {
  if (!PS) return;
  const o = PS.ovs.find(x => x.id === id); if (!o) return;
  if (PS.draw) mkMode(false);
  PS.place = false; PS.armed = null; if (PS.find) closeFind(); if (PS.sel) { PS.sel = null; closeCard(); drawPins(); } setPlaceHint();
  closeSrch();
  PS.ovEdit = { id, orig: { ...o }, move: 'scan', a: 50, pick: null };
  document.querySelector('.pv')?.classList.add('ov-edit');
  drawObar(); drawOvEdit(); drawOv();
}
function ovEditEnd(save) {
  const E = PS?.ovEdit; if (!E) return;
  const o = PS.ovs.find(x => x.id === E.id);
  if (!save && o) Object.assign(o, E.orig);
  PS.ovEdit = null; document.querySelector('.pv')?.classList.remove('ov-edit');
  document.getElementById('pvOvEdit')?.classList.add('hidden');
  if (save) { ovSave(); PS.ov = E.id; planOvMem[PS.fid] = { id: PS.ov, a: PS.ovA }; }
  drawObar(); drawOv(); ovPts(document.getElementById('pvPins'));
}
function drawOvEdit() {
  const el = document.getElementById('pvOvEdit'), E = PS?.ovEdit; if (!el) return;
  el.classList.toggle('hidden', !E); if (!E) { el.innerHTML = ''; return; }
  const fine = FINE.matches, pk = E.pick, scan = E.move === 'scan';
  if (pk) {
    const n = pk.pts.length;
    const msg = [L('Auf dem <b>Scan</b> einen gut erkennbaren Punkt antippen, z. B. eine Tür oder Ecke.', 'On the <b>scan</b>, tap a point that is easy to recognise, e.g. a door or corner.'),
      L('Denselben Punkt jetzt auf dem <b>Plan</b> antippen.', 'Now tap the same point on the <b>plan</b>.'),
      L('Einen zweiten Punkt auf dem <b>Scan</b> antippen, möglichst weit weg vom ersten.', 'Tap a second point on the <b>scan</b>, as far from the first as possible.'),
      L('Denselben zweiten Punkt auf dem <b>Plan</b> antippen.', 'Tap the same second point on the <b>plan</b>.')][n];
    el.innerHTML = `<div class="pv-ovh">📍 ${L(`2 Punkte · Schritt ${n + 1} von 4`, `2 points · step ${n + 1} of 4`)}</div><p class="pv-ovm">${msg}</p>
      <p class="pv-ovm small">${fine ? 'Ziehen und Mausrad bewegen und zoomen dabei den Plan.' : 'Ziehen und zwei Finger bewegen und zoomen dabei den Plan.'}</p>
      <div class="pv-ovr end"><button type="button" class="pv-b wide" data-act="ovPick" data-on="0">Abbrechen</button></div>`;
    return;
  }
  const hint = scan ? (fine ? 'Ziehen: Scan verschieben · Mausrad: Größe · Umschalt + Rad oder rechte Maustaste: drehen' : 'Ein Finger: Scan verschieben · Zwei Finger: Größe und Drehung')
    : (fine ? 'Ziehen, Mausrad: Plan verschieben und zoomen, um genau hinzusehen' : 'Finger: Plan verschieben und zoomen, um genau hinzusehen');
  el.innerHTML = `<div class="pv-ovh">🗂 Scan ausrichten</div>
    <p class="pv-ovm">${hint}${fine ? '<br>Den Scan so legen, dass die Türen auf ihren Punkten liegen.' : ''}</p>
    <div class="pv-ovr"><span class="pv-seg"><button type="button" class="${scan ? 'on' : ''}" data-act="ovMove" data-m="scan" aria-pressed="${scan}">Scan bewegen</button><button type="button" class="${scan ? '' : 'on'}" data-act="ovMove" data-m="plan" aria-pressed="${!scan}">Plan bewegen</button></span>
      <button type="button" class="pv-b wide" data-act="ovR90" title="Scan um 90° drehen">↻ 90°</button>
      <button type="button" class="pv-b wide" data-act="ovPick" data-on="1" title="Zweimal je einen Punkt auf dem Scan und auf dem Plan antippen; der Scan wird danach passend gelegt">📍 2 Punkte</button></div>
    <div class="pv-ovr"><label class="pv-ova"><span>Plan</span><input type="range" min="0" max="100" step="5" value="${E.a}" data-pvova aria-label="Deckung des Scans"><span>Scan</span></label></div>
    <div class="pv-ovr end"><button type="button" class="pv-b wide" data-act="ovEditEnd" data-save="0">Abbrechen</button><button type="button" class="pv-b wide mk-done" data-act="ovEditEnd" data-save="1">✓ Fertig</button></div>`;
}
// Gesten beim Ausrichten (Planpunkte)
const ovAdjust = {
  on: () => !!(PS?.ovEdit && PS.ovEdit.move === 'scan' && !PS.ovEdit.pick),
  pan: (dx, dy) => { const o = ovCur(); if (!o) return; o.x += dx; o.y += dy; ovApply(); },
  zoom: (k, px, py) => { const o = ovCur(); if (!o) return; const ns = Math.min(Math.max(o.s * k, 0.01), 100); k = ns / o.s; o.x = px + (o.x - px) * k; o.y = py + (o.y - py) * k; o.s = ns; ovApply(); },
  rotate: (d, px, py) => { const o = ovCur(); if (!o) return; const [dx, dy] = ovRot(o.x - px, o.y - py, d); o.x = px + dx; o.y = py + dy; o.r = ((o.r + d) % 360 + 540) % 360 - 180; ovApply(); },
};
function ovR90() {
  const o = ovCur(); if (!o) return;
  const [cx, cy] = ovRot(o.w / 2 * o.s, o.h / 2 * o.s, o.r);
  ovAdjust.rotate(90, o.x + cx, o.y + cy);
}
function ovPick(on) {
  const E = PS?.ovEdit; if (!E) return;
  E.pick = on ? { pts: [], q: [] } : null;
  drawOvEdit(); ovApply(); ovPts(document.getElementById('pvPins'));
}
// Ein Tipp beim Verfahren mit 2 Punkten: abwechselnd Scan und Plan
function ovPickTap(sx, sy) {
  const E = PS.ovEdit, pk = E.pick, o = ovCur(); if (!o) return;
  const [px, py] = planCtl.toImage(sx, sy);
  if (pk.pts.length % 2 === 0) { const [qx, qy] = ovRot(px - o.x, py - o.y, -o.r); pk.q.push([qx / o.s, qy / o.s]); }
  pk.pts.push([px, py]);
  if (pk.pts.length < 4) { drawOvEdit(); ovApply(); ovPts(document.getElementById('pvPins')); return; }
  const [qa, qb] = pk.q, pa = pk.pts[1], pb = pk.pts[3];
  const dq = Math.hypot(qb[0] - qa[0], qb[1] - qa[1]), dp = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
  E.pick = null;
  if (dq < 1 || dp < 1) snack('Die beiden Punkte liegen zu nah beieinander. Bitte zwei Punkte weiter auseinander wählen.');
  else {
    const s = dp / dq, r = (Math.atan2(pb[1] - pa[1], pb[0] - pa[0]) - Math.atan2(qb[1] - qa[1], qb[0] - qa[0])) * 180 / Math.PI;
    const [tx, ty] = ovRot(qa[0] * s, qa[1] * s, r);
    Object.assign(o, { s, r: ((r % 360) + 540) % 360 - 180, x: pa[0] - tx, y: pa[1] - ty });
    snack('Scan liegt jetzt auf den beiden Punkten. Mit halber Deckung prüfen, dann „Fertig“.');
  }
  drawOvEdit(); ovApply(); ovPts(document.getElementById('pvPins'));
}
// Markierungen der getippten Punkte (1, 2) beim Verfahren mit 2 Punkten
function ovPts(box) {
  box.querySelectorAll('.pv-ovpt').forEach(e => e.remove());
  const pk = PS?.ovEdit?.pick; if (!pk) return;
  pk.pts.forEach(([x, y], i) => {
    const [sx, sy] = planCtl.toScreen(x, y);
    box.insertAdjacentHTML('beforeend', `<span class="pv-ovpt ${i % 2 ? 'pl' : 'sc'}" style="transform:translate(${sx}px, ${sy}px) translate(-50%, -50%)">${(i >> 1) + 1}</span>`);
  });
}
function ovSave() {
  if (!PS) return;
  const { sid, fid } = PS, list = PS.ovs.map(o => ({ ...o }));
  flChain = flChain.then(async () => {
    const st = await db.get('sites', sid), f = st?.etagen?.find(x => x.id === fid); if (!f?.map) return;
    if (list.length) f.map.overlays = list; else delete f.map.overlays;
    await db.put('sites', st);
  }).catch(() => snack('Scan konnte nicht gespeichert werden.'));
  return flChain;
}
// Neuer Scan: Bild oder erste Seite einer PDF; zuerst passend auf den Plan gelegt, dann gleich ausrichten
async function ovUpload(input) {
  const [sid, fid] = input.dataset.ovup.split(':'), file = input.files?.[0];
  input.value = '';
  if (!file) return;
  closeJump();
  snack('Scan wird gespeichert …');
  let img;
  try {
    if (isPdfFile(file)) {
      const tmp = 'ov-' + uid(), doc = await openPdf(tmp, file);
      const c = await renderThumb(doc, 1, 3000); closePdf(tmp);
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.88));
      img = { blob, w: c.width, h: c.height };
    } else img = await preparePlanImage(file, 3000);
  } catch { return snack('Diese Datei lässt sich nicht öffnen. Bitte ein JPG, PNG oder eine PDF wählen.'); }
  await flChain; await ckChain;
  const st = await db.get('sites', sid), f = st?.etagen?.find(x => x.id === fid); if (!f?.map) return;
  const ph = { id: uid(), blob: img.blob, planSite: sid, planEtage: fid, overlay: true };
  await db.put('photos', ph);
  const s = Math.min(f.map.w / img.w, f.map.h / img.h);
  const name = (file.name || '').replace(/\.[^.]+$/, '') || L(`Scan ${(f.map.overlays?.length || 0) + 1}`, `Scan ${(f.map.overlays?.length || 0) + 1}`);
  f.map.overlays = [...(f.map.overlays || []), { id: ph.id, name, w: img.w, h: img.h, s, r: 0, x: (f.map.w - img.w * s) / 2, y: (f.map.h - img.h * s) / 2 }];
  await db.put('sites', st);
  document.getElementById('snack').classList.remove('show');
  planOvMem[fid] = { id: ph.id, a: planOvMem[fid]?.a ?? 100 };
  planOvEditNext = ph.id;
  const h = `#/plan/${sid}/${fid}`;
  if (location.hash.startsWith(h)) return route();
  location.hash = h;
}
let planOvEditNext = null;
async function ovRemove(sid, fid, id) {
  await flChain;
  const st = await db.get('sites', sid), f = st?.etagen?.find(x => x.id === fid); if (!f?.map) return;
  f.map.overlays = (f.map.overlays || []).filter(o => o.id !== id); if (!f.map.overlays.length) delete f.map.overlays;
  await db.put('sites', st);
  await planGc(st, [id]);
  if (planOvMem[fid]?.id === id) planOvMem[fid].id = null;
  closeJump(); route();
}

// ---------- Türen und Tore auf dem Plan ----------
// gate.pos = { etageId, x, y } in Bildpixeln. Markierungen liegen über dem Bild und bleiben beim Zoomen und Drehen
// aufrecht und gleich groß. Türen sind rund, Tore eckig; die Farbe zeigt den Stand der Prüfung.
let planCtx = {}, planBack = '', PS = null;
// keepG: die Tür, die gezeigt werden soll, mitnehmen (nur beim ersten Öffnen; beim Wechsel der Etage nicht)
const planSuffix = (keepG = false) => `${keepG && planCtx.gid ? `/g/${planCtx.gid}` : ''}${planCtx.vid ? `/t/${planCtx.vid}` : ''}`;
async function planLoad(sid) {
  const [gates, its] = await Promise.all([db.all('gates'), db.all('inspections')]);
  PS.gates = gates.filter(g => g.siteId === sid);
  PS.custs = new Map((await db.all('customers')).map(c => [c.id, c]));
  PS.inV = new Map();
  if (planCtx.vid) { const v = await db.get('visits', planCtx.vid); if (v) for (const r of (await visitRows(v)).doors) PS.inV.set(r.id, r); }
  const by = new Map(); its.filter(i => i.gateId && i.siteId === sid).forEach(i => { if (!by.has(i.gateId)) by.set(i.gateId, []); by.get(i.gateId).push(i); });
  PS.protos = by;
  // Termine an diesem Objekt (für den Schalter „Termin“ oben)
  const [visits, todos] = await Promise.all([db.all('visits'), db.all('aufgaben')]), gByP = new Map(gates.map(g => [g.id, g]));
  PS.visits = visits.filter(v => v.id === planCtx.vid || pairsOf(v).some(p => p.siteId === sid)).map(v => {
    const ts = todos.filter(t => t.visitId === v.id && countsTodo(t, gByP));
    return { v, n: ts.length, d: ts.filter(t => t.done).length, k: dateKey(v.datum) };
  }).sort((a, b) => b.k.localeCompare(a.k));
}
// Etagen-Reiter; ist ein Termin eingeschaltet, zeigt eine Zahl die offenen Türen des Termins auf dieser Etage
function planTabs(st, fid) {
  const open = (x) => !PS || !planCtx.vid ? 0 : PS.gates.filter(g => g.pos?.etageId === x.id && PS.inV.has(g.id) && ['offen', 'arbeit'].includes(pinStatus(g))).length;
  return floorsOf(st).slice().reverse().map(x => { const n = open(x); return `<button class="pv-tab ${x.id === fid ? 'on' : ''} ${x.map ? '' : 'nomap'}" data-act="planGo" data-site="${st.id}" data-id="${x.id}">${esc(x.name)}${n ? ` <span class="pv-tab-n" title="offen im Termin">${n}</span>` : ''}</button>`; }).join('');
}
function drawTabs() { const el = document.getElementById('pvTabs'); if (el && PS) el.innerHTML = planTabs(PS.site, PS.fid); }
// Termin-Schalter: vom Termin aus geöffnet an, vom Objekt aus aus. Eingeschaltet zeigt der Plan, was in diesem Termin
// erledigt ist und was nicht. Die Lage der Türen gehört zum Objekt, der Termin legt nur seinen Stand darüber.
let planVidMem = {};
function planDefaultVid() {
  const mem = planVidMem[PS.sid]; if (mem && PS.visits.some(x => x.v.id === mem)) return mem;
  const tk = dateKey(todayDE()), open = PS.visits.filter(x => x.n > x.d);
  const pick = open.filter(x => x.k >= tk).sort((a, b) => a.k.localeCompare(b.k))[0] || open[0] || PS.visits[0];
  return pick?.v.id || null;
}
const vLabel = (x) => `${x.v.datum || 'ohne Datum'} · ${x.d} von ${x.n} erledigt`;
function drawVbar() {
  const el = document.getElementById('pvVbar'); if (!el || !PS) return;
  el.classList.toggle('hidden', !PS.visits.length); el.closest('.pv')?.classList.toggle('has-vbar', !!PS.visits.length);
  if (!PS.visits.length) { el.innerHTML = ''; return; }
  const on = !!planCtx.vid, cur = PS.visits.find(x => x.v.id === planCtx.vid);
  el.innerHTML = `<button type="button" class="pv-vt ${on ? 'on' : ''}" data-act="pvVisitT" role="switch" aria-checked="${on}" title="${on ? 'Termin ausblenden' : 'Aufgaben eines Termins auf dem Plan zeigen'}"><span class="pv-sw"></span>Termin</button>`
    + (on && cur ? (PS.visits.length > 1
      ? `<select class="pv-vsel" data-pvvisit aria-label="Termin wählen">${PS.visits.map(x => `<option value="${x.v.id}" ${x.v.id === cur.v.id ? 'selected' : ''}>${esc(vLabel(x))}</option>`).join('')}</select>`
      : `<span class="pv-vlbl">${esc(vLabel(cur))}</span>`)
      + `<button type="button" class="pv-vgo" data-act="menuGo" data-href="#/t/${cur.v.id}" title="Liste des Termins">Zum Termin ›</button>`
      + `<span class="pv-leg"><i class="st-offen"></i>offen <i class="st-fertig"></i>✓ erledigt</span>`
      : `<span class="pv-voff">${PS.visits.length === 1 ? '1 Termin an diesem Objekt' : `${PS.visits.length} Termine an diesem Objekt`}</span>`);
}
// Termin ein- oder ausschalten / wechseln, ohne den Ausschnitt des Plans zu verlieren
async function planSetVid(vid) {
  if (!PS) return;
  if (vid) planVidMem[PS.sid] = vid;
  planCtx = vid ? { vid } : {};
  history.replaceState(null, '', `#/plan/${PS.sid}/${PS.fid}${planSuffix()}`);
  lastHash = planHashCur = location.hash; trailVisit(location.hash);
  await planRefresh();
}
async function planRefresh() {
  if (!PS) return;
  const sel = PS.sel;
  await planLoad(PS.sid);
  drawVbar(); drawTabs(); drawPins();
  if (sel && PS.gates.some(g => g.id === sel)) openCard(sel); else closeCard();
}
// Farbsprache: mit Termin nur „offen“ (orange) oder „erledigt“ (alle Aufgaben abgehakt, ausgegraut); Mängel nicht.
// Ohne Termin ist nichts fällig: alle Markierungen neutral.
function pinStatus(g) {
  const it = PS.inV.get(g.id); if (!it) return 'nie';
  return it.todos.length && it.todos.every(t => t.done) ? 'fertig' : 'offen';
}
const PIN_ST = { offen: 'offen', fertig: 'erledigt', nie: '' };
// Markierung: kleiner Punkt am Ort (Tür rund, Tor eckig, Farbe = Status) und die Nummer gleich daneben.
// Die Nummer lässt sich wegziehen (Maus sofort, Finger nach langem Drücken); die Lage bleibt je Tür gespeichert.
function drawPins() {
  const box = document.getElementById('pvPins'); if (!box || !PS) return;
  const hl = planCtx.vid;
  const gs = PS.gates.filter(g => g.pos?.etageId === PS.fid);
  // Ohne Wartungspflicht (und nicht im Termin): grauer, hohler Punkt, sichtbar, aber keine Aufgabe
  const cls = (g) => `k-${gateKind(g)} st-${pinStatus(g)} ${hl ? (PS.inV.has(g.id) ? 'hl' : 'dim') : ''} ${noWp(g) && !PS.inV.has(g.id) ? 'nowp' : ''} ${PS.sel === g.id ? 'sel' : ''}`;
  const tipWp = (g) => noWp(g) && !PS.inV.has(g.id) ? ` · ${L('keine Wartungspflicht', 'no maintenance required')}` : '';
  const tip = (g) => { const u = gateUnit(g); return esc(`${u.noun} ${u.nr || ''} ${u.standort || ''}`.trim() + tipWp(g)); };
  box.innerHTML = `<svg class="pv-lines" id="pvLines">${gs.map(g => `<line class="${cls(g)}" data-gid="${g.id}"/>`).join('')}</svg>`
    + gs.map(g => `<button type="button" class="pv-pin ${cls(g)}" data-gid="${g.id}" title="${tip(g)}" aria-label="${tip(g)}"></button>`).join('')
    + gs.map(g => `<button type="button" class="pv-lbl ${cls(g)}" data-gid="${g.id}" title="${tip(g)}">${pinStatus(g) === 'fertig' ? '✓ ' : ''}${esc(gateUnit(g).nr || '?')}</button>`).join('')
    + (PS.temp ? '<span class="pv-pin temp"></span>' : '');
  box.classList.toggle('has-sel', !!PS.sel && gs.some(g => g.id === PS.sel));
  box.querySelectorAll('.pv-lbl').forEach(el => { el._w = el.offsetWidth; el._h = el.offsetHeight; });
  drawList();
  layoutPins();
}
// Liste: Türen und Tore, die noch nicht auf dem Plan sind, mit Filtern. Jede Etage hat ihre eigenen Filter,
// am Anfang „Etage = diese Etage“. Filter lassen sich nach jeder Eigenschaft der Tür setzen und wieder entfernen.
// Antippen/Anklicken: dann auf dem Plan tippen/klicken, wo sie ist. Am PC auch direkt auf den Plan ziehen.
const planFlt = {};
const pfList = () => planFlt[`${PS.sid}|${PS.fid}`] ||= [{ k: 'etageId', v: PS.fid }];
const pfDefault = (fs) => fs.length === 1 && fs[0].k === 'etageId' && fs[0].v === PS.fid;
// Eigenschaften, nach denen man filtern kann: Art, Etage, Kunde und alle Türfelder (Tür und Tor zusammen, gleiche Felder einmal)
function pfProps() {
  const out = [
    { k: 'kind', label: 'Art', get: (g) => gateKind(g), fmt: (v) => v === 'tuer' ? L('Tür', 'Door') : L('Tor', 'Gate') },
    { k: 'etageId', label: 'Etage', get: (g) => g.etageId || '', fmt: (v) => floorName(PS.site, v) || L('(gelöschte Etage)', '(deleted floor)') },
  ];
  if (new Set(PS.gates.map(g => g.customerId || '')).size > 1) out.push({ k: 'kunde', label: 'Kunde', get: (g) => g.customerId || '', fmt: (v) => PS.custs?.get(v)?.name || v });
  out.push({ k: 'nr', label: 'Nr.', get: (g) => String(gateUnit(g).nr ?? '').trim(), fmt: (v) => v });
  out.push({ k: 'wp', label: 'Wartungspflicht', get: (g) => noWp(g) ? 'nein' : 'ja', fmt: (v) => v === 'nein' ? L('Nein', 'No') : L('Ja', 'Yes') });
  // Tür-Nr. und Tor-Nr. stecken schon in „Nr.“
  const seen = new Set([...out.map(x => x.k), ...Object.values(TEMPLATES).map(t => t.unit.nr)]);
  for (const t of Object.values(TEMPLATES)) for (const [, f] of doorFields(t)) {
    if (seen.has(f.key) || f.type === 'etage') continue; seen.add(f.key);
    out.push({ k: f.key, label: f.label, fmt: (v) => v, get: (g) => { const d = doorFields(TEMPLATES[g.templateId] || TEMPLATE_TORE).find(([, x]) => x.key === f.key); return d ? String(g.data?.[d[0]]?.[f.key] ?? '').trim() : ''; } });
  }
  return out;
}
function drawList() {
  const el = document.getElementById('pvList'); if (!el || !PS) return;
  const fine = FINE.matches, open = settings.get('planList', fine);
  const all = PS.gates.filter(g => !g.pos), fs = pfList(), props = pfProps(), pBy = new Map(props.map(x => [x.k, x]));
  const ok = (g) => fs.every(f => !pBy.has(f.k) || pBy.get(f.k).get(g) === f.v);
  const shown = all.filter(ok);
  // Mit Termin: zuerst die Türen des Termins, die noch nicht auf dem Plan sind
  const tv = planCtx.vid ? shown.filter(g => PS.inV.has(g.id)).sort(byNr) : [], main = shown.filter(g => !tv.includes(g)).sort(byNr);
  el.classList.toggle('open', !!open); el.classList.toggle('fine', fine);
  if (!all.length) { el.innerHTML = ''; el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  // Eingeklappt: nur ein kleiner Knopf, der Plan bleibt frei
  // Kopfzeile: ganz antippbar, klappt die Liste auf und zu (eingeklappt bleibt nur sie stehen)
  const head = `<button type="button" class="pv-list-top" data-act="pvListT" aria-expanded="${!!open}" title="${open ? 'Liste einklappen' : 'Türen, die noch nicht auf dem Plan sind, anzeigen'}"><span class="pv-list-tt">📋 Noch nicht auf dem Plan</span> <b>${shown.length}${shown.length !== all.length ? L(` von ${all.length}`, ` of ${all.length}`) : ''}</b>${!open && tv.length ? ` <span class="pv-list-t">${L(`${tv.length} im Termin`, `${tv.length} in appointment`)}</span>` : ''}<span class="pv-list-car" aria-hidden="true">${open ? '▾' : '▸'}</span></button>`;
  if (!open) { el.innerHTML = head; return; }
  const row = (g) => { const u = gateUnit(g); return `<button type="button" class="pv-list-row ${PS.armed === g.id || PS.sel === g.id ? 'on' : ''}" data-act="pvListOpen" data-id="${g.id}" title="${fine ? 'Anklicken: Angaben zeigen. Zum Setzen direkt auf den Plan ziehen.' : 'Antippen: Angaben zeigen'}"><span class="kind-tag ${gateKind(g)}">${esc(u.noun)}</span> <b>${esc(u.nr || '–')}</b> <span class="muted small">${esc(u.standort || '')}${g.etageId && g.etageId !== PS.fid ? ' · ' + esc(floorName(PS.site, g.etageId)) : ''}</span></button>`; };
  // Filter: gesetzte als Chips (✕ entfernt), „＋ Filter“ wählt erst die Eigenschaft, dann den Wert
  const vtxt = (p, v) => v === '' ? L('leer', 'empty') : p.fmt(v);
  const chips = fs.filter(f => pBy.has(f.k)).map(f => { const p = pBy.get(f.k); return `<button type="button" class="pv-fchip" data-act="pvFltDel" data-k="${esc(f.k)}" title="Filter entfernen"><span>${esc(p.label)}</span>: <b>${esc(vtxt(p, f.v))}</b> <span class="pv-fx" aria-hidden="true">✕</span></button>`; }).join('');
  let add = '<button type="button" class="pv-fadd" data-act="pvFltAdd">＋ Filter</button>';
  if (PS.pfAdd != null) {
    const usable = props.filter(p => all.some(g => p.get(g) !== '') && new Set(all.map(p.get)).size > 1 || fs.some(f => f.k === p.k));
    const p = pBy.get(PS.pfAdd), cnts = new Map();
    if (p) all.forEach(g => { const v = p.get(g); cnts.set(v, (cnts.get(v) || 0) + 1); });
    const vals = [...cnts.keys()].sort((a, b) => (a === '' ? 1 : 0) - (b === '' ? 1 : 0) || String(vtxt(p, a)).localeCompare(String(vtxt(p, b)), 'de', { numeric: true }));
    add = `<select class="pv-fsel" data-pvfk aria-label="Eigenschaft wählen"><option value="">Eigenschaft wählen …</option>${usable.map(x => `<option value="${esc(x.k)}" ${x.k === PS.pfAdd ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select>`
      + (p ? `<select class="pv-fsel" data-pvfv aria-label="Wert wählen"><option value="" disabled selected>Wert wählen …</option>${vals.map(v => `<option value="${esc(v)}">${esc(vtxt(p, v))} (${cnts.get(v)})</option>`).join('')}</select>` : '')
      + '<button type="button" class="pv-fadd" data-act="pvFltAdd" title="Abbrechen" aria-label="Abbrechen">✕</button>';
  }
  const none = pfDefault(fs) ? 'Alle Türen dieser Etage sind gesetzt.' : 'Keine Tür passt zu den Filtern.';
  el.innerHTML = `${head}
    <div class="pv-flt">${chips}${add}</div>
    <div class="pv-list-b">${tv.length ? `<p class="pv-list-sub">Im Termin, nicht auf dem Plan</p>${tv.map(row).join('')}${main.length ? '<p class="pv-list-sub">Weitere</p>' : ''}` : ''}${main.map(row).join('') || (tv.length ? '' : `<p class="pv-list-none">${none}</p>`)}</div>`;
}
let listD = null, listWired = false;
function listDrag() {
  const el = document.getElementById('pvList'); if (!el) return;
  el.addEventListener('pointerdown', (e) => {
    const r = e.target.closest('.pv-list-row'); if (!r || e.pointerType !== 'mouse' || e.button) return;
    listD = { id: r.dataset.id, x: e.clientX, y: e.clientY, ghost: null, row: r };
  });
  if (listWired) return; listWired = true;
  window.addEventListener('pointermove', (e) => {
    const d = listD;
    if (!d) return;
    if (!d.ghost && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) {
      const g = PS?.gates.find(q => q.id === d.id); if (!g) { listD = null; return; }
      d.ghost = document.createElement('div'); d.ghost.className = `pv-ghost k-${gateKind(g)}`; d.ghost.textContent = gateUnit(g).nr || '?';
      document.body.appendChild(d.ghost);
    }
    if (d.ghost) d.ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
  });
  window.addEventListener('pointerup', (e) => {
    if (!listD) return; const was = listD; listD = null;
    if (!was.ghost) return;
    was.ghost.remove();
    was.row.dataset.noclick = '1'; setTimeout(() => delete was.row.dataset.noclick, 50);
    const st = document.getElementById('pvStage')?.getBoundingClientRect(); if (!st || !PS || !planCtl) return;
    if (e.clientX < st.left || e.clientX > st.right || e.clientY < st.top || e.clientY > st.bottom || document.elementFromPoint(e.clientX, e.clientY)?.closest('.pv-list')) return;
    const [x, y] = planCtl.toImage(e.clientX - st.left, e.clientY - st.top);
    if (x < 0 || y < 0 || x > PS.w || y > PS.h) return;
    const g = PS.gates.find(q => q.id === was.id); if (!g) return;
    PS.armed = null; setPlaceHint();
    savePos(g, { etageId: PS.fid, x, y }).then(() => { drawPins(); buzz(); openCard(g.id); });
  });
}
function layoutPins() {
  if (!PS || !planCtl) return;
  const box = document.getElementById('pvPins'); if (!box) return;
  const W = box.clientWidth, H = box.clientHeight;
  const pt = {};
  box.querySelectorAll('.pv-pin').forEach(el => {
    const g = el.dataset.gid ? PS.gates.find(x => x.id === el.dataset.gid) : null, p = g ? g.pos : PS.temp;
    if (!p) return;
    const [x, y] = planCtl.toScreen(p.x, p.y);
    el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    if (g) pt[g.id] = [x, y];
  });
  // Nummern stehen neben ihrem Punkt. Wer eine Nummer verschoben hat, dem bleibt sie dort (gate.pos.lbx/lby =
  // eigene Stelle auf dem Plan in Bildpixeln, unabhängig vom Punkt; dreht und zoomt mit). Ohne eigene Lage: rechts, links, oben
  // oder unten neben dem Punkt, wo gerade Platz ist. Eine kurze Linie nur, wenn die Nummer etwas weiter weg liegt.
  const lbls = [...box.querySelectorAll('.pv-lbl')];
  const M = 4, NEAR = 9, taken = Object.values(pt).map(([x, y]) => ({ l: x - 6, r: x + 6, t: y - 6, b: y + 6 }));
  const hit = (r) => taken.some(o => r.l < o.r + 2 && r.r > o.l - 2 && r.t < o.b + 2 && r.b > o.t - 2);
  const rect = (cx, cy, w, h) => ({ l: cx - w / 2, r: cx + w / 2, t: cy - h / 2, b: cy + h / 2 });
  const clampC = (c, w, h) => [Math.max(w / 2 + M, Math.min(W - w / 2 - M, c[0])), Math.max(h / 2 + M, Math.min(H - h / 2 - M, c[1]))];
  const lines = {};
  box.querySelectorAll('#pvLines line').forEach(l => { lines[l.dataset.gid] = l; l.style.display = 'none'; });
  const items = [];
  for (const el of lbls) {
    const q = pt[el.dataset.gid];
    if (!q || q[0] < 0 || q[1] < 0 || q[0] > W || q[1] > H) { el.style.display = 'none'; continue; }
    el.style.display = '';
    const g = PS.gates.find(x => x.id === el.dataset.gid);
    items.push({ el, q, g, w: el._w || 40, h: el._h || 24, own: lblAt(g?.pos) });
  }
  // Zuerst die selbst gelegten Nummern (die stehen fest), dann die übrigen um sie herum
  items.sort((a, b) => (b.own ? 1 : 0) - (a.own ? 1 : 0));
  for (const a of items) {
    const { q, w, h } = a; let c;
    if (a.own) {
      const s = planCtl.toScreen(...a.own);
      let dx = s[0] - q[0], dy = s[1] - q[1];
      // Weit herausgezoomt rückt die Nummer an den Punkt heran, deckt ihn aber nicht zu
      const len = Math.hypot(dx, dy), need = len ? Math.min(Math.abs(dx) > 1e-6 ? (w / 2) / Math.abs(dx / len) : 1e9, Math.abs(dy) > 1e-6 ? (h / 2) / Math.abs(dy / len) : 1e9) + 5 : 0;
      if (!len) { dx = w / 2 + 5; dy = 0; } else if (len < need) { dx *= need / len; dy *= need / len; }
      c = clampC([q[0] + dx, q[1] + dy], w, h);
    } else {
      const cand = [[NEAR + w / 2, 0], [-NEAR - w / 2, 0], [0, -NEAR - h / 2], [0, NEAR + h / 2],
        [NEAR + w / 2, -NEAR - h / 2 + 4], [-NEAR - w / 2, -NEAR - h / 2 + 4], [NEAR + w / 2, NEAR + h / 2 - 4], [-NEAR - w / 2, NEAR + h / 2 - 4]]
        .map(([dx, dy]) => clampC([q[0] + dx, q[1] + dy], w, h));
      c = cand.find(k => !hit(rect(k[0], k[1], w, h))) || cand[0];
    }
    const r = rect(c[0], c[1], w, h); taken.push(r);
    a.el._c = c;
    a.el.style.transform = `translate(${Math.round(r.l)}px, ${Math.round(r.t)}px)`;
    // Linie vom Punkt zum nächsten Rand der Nummer, nur wenn dazwischen Platz ist
    const ex = Math.max(r.l, Math.min(r.r, q[0])), ey = Math.max(r.t, Math.min(r.b, q[1]));
    const ln = lines[a.el.dataset.gid];
    if (ln && Math.hypot(ex - q[0], ey - q[1]) > 14) {
      ln.style.display = ''; ln.setAttribute('x1', q[0]); ln.setAttribute('y1', q[1]); ln.setAttribute('x2', ex); ln.setAttribute('y2', ey);
    }
  }
  if (PS.find && PS.temp) { const [x, y] = planCtl.toScreen(PS.temp.x, PS.temp.y); posFind(x, y); }
}
function posFind(x, y) {
  const el = document.getElementById('pvFind'); if (!el || !FINE.matches) return;
  const st = document.getElementById('pvStage').getBoundingClientRect();
  el.style.left = `${Math.max(8, Math.min(st.width - el.offsetWidth - 8, x + 18))}px`;
  el.style.top = `${Math.max(8, Math.min(st.height - el.offsetHeight - 8, y - 20))}px`;
}
// Eigene Stelle der Nummer auf dem Plan (Bildpixel) oder null. lx/ly: frühere Form (Abstand zum Punkt, nur v129/v130).
const lblAt = (p) => Number.isFinite(p?.lbx) && Number.isFinite(p?.lby) ? [p.lbx, p.lby] : Number.isFinite(p?.lx) && Number.isFinite(p?.ly) ? [p.x + p.lx, p.y + p.ly] : null;
// Frühere Form in die feste Stelle umrechnen, damit die Nummer liegen bleibt, wenn der Punkt wandert
const lblFix = (p) => { const a = lblAt(p); if (!p || !a) return p; const { lx, ly, ...q } = p; return { ...q, lbx: a[0], lby: a[1] }; };
async function savePos(g, pos) {
  // Tür auf derselben Etage neu gesetzt: ihre Nummer bleibt, wo sie war
  const keep = pos && g.pos?.etageId === pos.etageId ? lblAt(g.pos) : null;
  if (keep && !lblAt(pos)) pos = { ...pos, lbx: keep[0], lby: keep[1] };
  const st = await db.get('sites', g.siteId);
  if (pos && g.etageId !== pos.etageId) {
    const from = floorName(st, g.etageId);
    if (from) logDoor(g, [{ field: 'Etage', from, to: floorName(st, pos.etageId) }], 'auf dem Plan gesetzt');
    g.etageId = pos.etageId;
  }
  if (pos) g.pos = pos; else delete g.pos;
  await saveGate(g);
}
// Tippen / Klicken auf eine leere Stelle des Plans
// Maus: einfacher Klick schließt nur (Suche, Karte); gesetzt wird per Doppelklick (dbl).
// Finger: im Platzier-Modus (📍) setzt jeder Tipp.
function planTap(sx, sy, ptype, dbl = false) {
  if (!PS) return;
  if (PS.ovEdit) { if (PS.ovEdit.pick) ovPickTap(sx, sy); return; }
  if (document.getElementById('pvSrch') && !dbl) return closeSrch();
  if (PS.find && !dbl) return closeFind();
  if (PS.find) closeFind();
  // Eine Zeichnung angetippt (nicht beim Setzen einer Tür): Zeichenmodus an, Werkzeug „Auswählen“, sie ist gewählt.
  // Türen gehen vor: deren Punkte und Nummern fangen das Antippen selbst ab.
  if (!dbl && !PS.armed && !PS.place && MK) {
    const m = MK.hitAt(sx, sy);
    if (m) { if (PS.sel) { closeCard(); drawPins(); } mkMode(true); mkSet('tool', 'select'); MK.select(m); return; }
  }
  if (PS.sel) { PS.sel = null; closeCard(); drawPins(); if (!PS.armed && !dbl) return; }
  if (ptype === 'mouse' && !dbl && !PS.armed) return;
  const touchPlace = ptype !== 'mouse' && !PS.place && !PS.armed;
  if (touchPlace) return;
  const [x, y] = planCtl.toImage(sx, sy);
  if (x < 0 || y < 0 || x > PS.w || y > PS.h) return;
  if (PS.armed) {
    const g = PS.gates.find(q => q.id === PS.armed); PS.armed = null; setPlaceHint();
    if (g) return savePos(g, { etageId: PS.fid, x, y }).then(() => { drawPins(); buzz(); openCard(g.id); });
  }
  PS.temp = { x, y }; drawPins(); openFind(sx, sy);
}
function setPlaceHint() {
  const h = document.getElementById('pvPlaceHint'); if (!h) return;
  const g = PS.armed && PS.gates.find(q => q.id === PS.armed);
  h.textContent = g ? L(`${FINE.matches ? 'Klicken' : 'Tippen'}, wo ${gateUnit(g).noun} ${gateUnit(g).nr || ''} ist`, `${FINE.matches ? 'Click' : 'Tap'} where ${lc(gateUnit(g).noun)} ${gateUnit(g).nr || ''} is`) : PS.place ? 'Auf den Plan tippen, wo eine Tür oder ein Tor ist' : '';
  h.classList.toggle('hidden', !h.textContent);
  document.querySelector('[data-act=pvPlace]')?.classList.toggle('on', !!PS.place);
  drawList();
}
// Suchfeld zum Zuordnen: Tür-Nr. / Tor-Nr. eintippen, vorhandene wählen oder neu anlegen
function openFind(sx, sy) {
  closeSrch();
  PS.find = true; PS.fq = ''; PS.fAll = false;
  const stage = document.getElementById('pvStage');
  stage.insertAdjacentHTML('beforeend', `<div class="pv-ui pv-find ${FINE.matches ? 'fine' : 'touch'}" id="pvFind">
    <div class="pv-find-h"><input class="field" id="pvFindIn" placeholder="Tür-Nr. / Tor-Nr. suchen oder neu" autocomplete="off" enterkeyhint="go"><button class="pv-find-x" data-act="pvFindX" aria-label="Abbrechen">✕</button></div>
    <div class="pv-find-list" id="pvFindList"></div></div>`);
  drawFind();
  posFind(sx, sy);
  setTimeout(() => document.getElementById('pvFindIn')?.focus(), 30);
}
function closeFind() { PS.find = false; PS.temp = null; PS.fIdx = 0; document.getElementById('pvFind')?.remove(); drawPins(); }
// Vorschläge: zuerst nur Türen dieser Etage, die noch nicht auf dem Plan sind.
// Alles andere (ohne Etage, andere Etagen, schon gesetzt) liegt eingeklappt unter „Andere Türen“.
const planMain = (g) => !g.pos && g.etageId === PS.fid;
function findHits(q) {
  const nq = normNr(q), t = normTxt(q);
  const sc = (g) => {
    if (!q) return 1;
    const u = gateUnit(g), n = normNr(u.nr);
    if (n && nq) { if (n === nq) return 10; if (n.startsWith(nq)) return 6; if (n.includes(nq)) return 4; }
    return normTxt(u.standort).includes(t) ? 2 : 0;
  };
  const rank = (gs) => gs.map(g => [g, sc(g)]).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1] || byNr(a[0], b[0])).slice(0, 40).map(([g]) => g);
  const oRank = (g) => g.pos?.etageId === PS.fid ? 3 : !g.etageId ? 1 : 2; // ohne Etage zuerst, schon hier gesetzte zuletzt
  return { main: rank(PS.gates.filter(planMain)), other: rank(PS.gates.filter(g => !planMain(g))).sort((a, b) => q ? 0 : oRank(a) - oRank(b)) };
}
const gateWhere = (g) => g.pos ? (g.pos.etageId === PS.fid ? 'schon hier auf dem Plan' : L(`auf dem Plan ${floorName(PS.site, g.pos.etageId) || ''}`, `on the plan ${floorName(PS.site, g.pos.etageId) || ''}`)) : g.etageId ? floorName(PS.site, g.etageId) : 'ohne Etage';
function drawFind() {
  const box = document.getElementById('pvFindList'); if (!box) return;
  const q = PS.fq.trim(), H = findHits(q), exact = [...H.main, ...H.other].some(g => normNr(gateUnit(g).nr) === normNr(q));
  const fname = floorName(PS.site, PS.fid) || 'diese Etage';
  // Treffer nur bei den anderen? Dann gleich aufklappen
  const open = PS.fAll || (q && !H.main.length && H.other.length > 0);
  PS.fItems = [...H.main.map(g => ({ g })), ...(q && !exact ? [{ make: 'tuer' }, { make: 'tor' }] : []), ...(open ? H.other.map(g => ({ g, o: 1 })) : [])];
  PS.fIdx = Math.min(PS.fIdx || 0, Math.max(0, PS.fItems.length - 1));
  const row = (it, i) => {
    if (it.make) return `<button class="pv-find-row new ${i === PS.fIdx ? 'on' : ''}" data-act="pvFindPick" data-i="${i}">＋ ${L(`${it.make === 'tuer' ? 'Neue Tür' : 'Neues Tor'} „${esc(q)}“ anlegen`, `Create new ${it.make === 'tuer' ? 'door' : 'gate'} “${esc(q)}”`)}</button>`;
    const g = it.g, u = gateUnit(g);
    return `<button class="pv-find-row ${i === PS.fIdx ? 'on' : ''}" data-act="pvFindPick" data-i="${i}"><span class="kind-tag ${gateKind(g)}">${esc(u.noun)}</span> <b>${esc(u.nr || '–')}</b> <span class="muted">${esc(u.standort || '')}</span>${it.o ? ` <span class="muted small">· ${esc(gateWhere(g))}</span>` : ''}</button>`;
  };
  const rows = PS.fItems.map((it, i) => [it, i]);
  const mainH = rows.filter(([it]) => !it.o).map(([it, i]) => row(it, i)).join('');
  const otherH = rows.filter(([it]) => it.o).map(([it, i]) => row(it, i)).join('');
  box.innerHTML = (mainH || `<p class="muted small pv-find-empty">${q ? L(`Auf ${esc(fname)} passt keine Tür.`, `No door on ${esc(fname)} matches.`) : L(`Auf ${esc(fname)} ist jede Tür schon gesetzt. Nummer eintippen, um eine neue anzulegen.`, `Every door on ${esc(fname)} is already placed. Type a number to create a new one.`)}</p>`)
    + (H.other.length ? `<button class="pv-find-row scope" data-act="pvFindAll">${open ? '▾' : '▸'} ${L('Andere Türen', 'Other doors')} <span class="muted small">(${H.other.length})</span></button>${open ? otherH : ''}` : '');
  box.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
}
async function findPick(i) {
  const it = PS.fItems?.[i]; if (!it || !PS.temp) return;
  const pos = { etageId: PS.fid, x: PS.temp.x, y: PS.temp.y };
  let g = it.g;
  if (it.make) {
    const t = BY_KIND[it.make], q = PS.fq.trim();
    let cid = null;
    if (planCtx.vid) { const v = ensurePairs(await db.get('visits', planCtx.vid)); cid = v?.pairs.find(p => p.siteId === PS.sid)?.customerId || null; }
    if (!cid) { const ks = kundenAt(PS.site, PS.gates); cid = PS.site.customerId || ks[0] || null; }
    g = { id: uid(), siteId: PS.sid, customerId: cid, templateId: t.id, data: { [t.unit.group]: { [t.unit.nr]: q } }, etageId: PS.fid };
    PS.gates.push(g);
  }
  await savePos(g, pos);
  PS.find = false; PS.temp = null; document.getElementById('pvFind')?.remove();
  buzz(); drawPins(); openCard(g.id);
  if (it.make) snack(L(`${it.make === 'tuer' ? 'Tür' : 'Tor'} ${PS.fq.trim()} angelegt. Die übrigen Angaben später auf der Seite ${it.make === 'tuer' ? 'der Tür' : 'des Tors'} eintragen.`, `${it.make === 'tuer' ? 'Door' : 'Gate'} ${PS.fq.trim()} created. Enter the other details later on the ${it.make === 'tuer' ? 'door' : 'gate'} page.`));
}
// Karte zu einer Markierung
function openCard(gid) {
  closeCard();
  const g = PS.gates.find(x => x.id === gid); if (!g) return;
  PS.sel = gid; drawPins();
  const u = gateUnit(g), s = pinStatus(g), it = PS.inV.get(gid);
  const open = !it && (PS.protos.get(gid) || []).find(i => dateKey(i.datum) === dateKey(todayDE()));
  // Aufgaben dieser Tür im Termin, wie in der Liste des Termins: abhaken nur mit dem Häkchen, nicht mit der Markierung
  const [pc, pl] = it ? protoLabel(it.proto) : [];
  const doorHtml = it?.group ? `<div class="vt-sub pv-todo pv-door"><span class="vt-txt"><b>${L(`${u.noun} fertig`, `${T(u.noun)} done`)}</b> <span class="muted small">${L(`${it.todos.filter(t => t.done).length} von ${it.todos.length} Aufgaben abgehakt`, `${it.todos.filter(t => t.done).length} of ${it.todos.length} tasks ticked`)}</span>${whenTag(it.doorDone, it.doorDoneAt)}</span>${doorCb(it, u, planCtx.vid)}</div>` : '';
  const todoHtml = it ? `<div class="pv-todos">${doorHtml}${it.todos.map(t => `<div class="vt-sub pv-todo"><span class="vt-txt ${t.done ? 'done' : ''}"><b>${TYPEN[t.typ]}</b>${t.text ? ': ' + esc(t.text) : ''}${t === it.wartung ? ` <span class="pill ${pc}">${esc(pl)}</span>` : ''}${whenTag(t.done, t.doneAt)}</span>${cbBtn(t.done, 'todoTick', `data-id="${t.id}"`, L(`${TYPEN[t.typ]} erledigt`, `${T(TYPEN[t.typ])} done`), t.doneAt)}</div>`).join('')}
    ${(g.todos || []).filter(t => !t.done).map(t => `<div class="vt-sub pin pv-todo"><span class="vt-txt">📌 ${t.label ? `<b>${esc(t.label)}</b>: ` : ''}${esc(t.text)}</span>${cbBtn(false, 'pinTick', `data-gid="${gid}" data-id="${t.id}"`, 'Zu prüfen erledigt')}</div>`).join('')}</div>` : '';
  document.getElementById('pvStage').insertAdjacentHTML('beforeend', `<div class="pv-ui pv-card" id="pvCard">
    <div class="pv-card-h"><span class="kind-tag ${gateKind(g)}">${esc(u.noun)}</span> <b>${esc(u.nr || 'ohne Nr.')}</b> <span class="pv-st st-${s}">${esc(PIN_ST[s])}</span>${noWp(g) ? ' ' + wpPill(g) : ''}${g.pos ? '' : ' <span class="muted small">noch nicht auf dem Plan</span>'}
      <button class="pv-find-x" data-act="pvCardX" aria-label="Schließen">✕</button></div>
    <div class="muted small">${esc([u.standort || 'ohne Standort', u.typ].filter(Boolean).join(' · '))}${planCtx.vid ? (it ? L(' · in diesem Termin', ' · in this appointment') : L(' · nicht in diesem Termin', ' · not in this appointment')) : ''}</div>
    ${todoHtml}
    <div class="pv-card-acts">
      ${open ? `<button class="pv-cb primary" data-act="pvOpenItem" data-id="${open.id}">▶ Heutige Prüfung</button>` : ''}
      ${planCtx.vid && !it ? `<button class="pv-cb primary" data-act="pvAddToVisit" data-id="${gid}">＋ Zum Termin</button>` : ''}
      <a class="pv-cb lk" href="#/d/${gid}" ${DESK ? 'target="_blank"' : `data-act="menuGo" data-href="#/d/${gid}"`}>🚪 ${L(`${esc(u.noun)} öffnen`, `Open ${esc(lc(u.noun))}`)}</a>
      ${!g.pos ? `<button class="pv-cb primary" data-act="pvMove" data-id="${gid}" title="${FINE.matches ? 'Dann auf den Plan klicken, wo sie ist' : 'Dann auf dem Plan tippen, wo sie ist'}">📍 Auf dem Plan setzen</button>`
        : `${FINE.matches ? '' : `<button class="pv-cb" data-act="pvMove" data-id="${gid}">↔ Verschieben</button>`}
      <button class="pv-cb" data-act="pvUnpin" data-id="${gid}" title="Vom Plan entfernen ( Entf )">✕ Vom Plan entfernen</button>`}
    </div></div>`);
}
function closeCard() { document.getElementById('pvCard')?.remove(); if (PS) PS.sel = null; }
// ---------- Tür auf dem Plan suchen (🔍 oben) ----------
// Gleiche Suche wie in der Türenliste (Nr., Standort, Typ, Hersteller, Etage …), nur über die Türen dieses Objekts.
// Auswahl: liegt die Tür auf diesem Plan, fährt die Ansicht hin und hebt sie hervor; auf einer anderen Etage erst
// dorthin wechseln; noch nicht gesetzt: ihre Karte öffnen (dort „Auf dem Plan setzen“). Die Eingabe bleibt beim Wechsel.
let planSq = '', planSqSid = null, planFlashNext = null;
const srchPlaced = (g) => !!(g.pos && floorsOf(PS.site).some(f => f.id === g.pos.etageId && f.map));
function srchHits(q) {
  if (!q.trim()) return [];
  const R = { sById: new Map([[PS.sid, PS.site]]), cById: PS.custs || new Map() };
  // Zuerst die Türen dieser Etage (hier gesetzt, oder noch nicht gesetzt, aber dieser Etage zugeordnet), dann die übrigen
  return PS.gates.map(g => [g, doorScore(g, q, R)]).filter(([, sc]) => sc > 0)
    .sort((a, b) => srchOther(a[0]) - srchOther(b[0]) || b[1] - a[1] || byNr(a[0], b[0])).slice(0, 50).map(([g]) => g);
}
const srchOther = (g) => (srchPlaced(g) ? g.pos.etageId : g.etageId) === PS.fid ? 0 : 1;
function openSrch() {
  if (!PS || !planCtl) return;
  if (document.getElementById('pvSrch')) return document.getElementById('pvSrchIn')?.select();
  if (PS.draw) mkMode(false);
  if (PS.ovEdit) ovEditEnd(false);
  if (PS.find) closeFind();
  PS.armed = null; PS.place = false; setPlaceHint();
  PS.sIdx = 0;
  document.getElementById('pvStage').insertAdjacentHTML('beforeend', `<div class="pv-ui pv-find pv-srch ${FINE.matches ? 'fine' : 'touch'}" id="pvSrch" role="search">
    <div class="pv-find-h"><input class="field" type="search" id="pvSrchIn" value="${esc(planSq)}" placeholder="Tür suchen: Nr., Standort, Typ …" autocomplete="off" enterkeyhint="search" aria-label="Tür suchen"><button class="pv-find-x" data-act="pvSrchX" aria-label="Suche schließen">✕</button></div>
    <div class="pv-find-list" id="pvSrchList"></div></div>`);
  document.querySelector('[data-act=pvSrch]')?.classList.add('on');
  drawSrch();
  setTimeout(() => { const i = document.getElementById('pvSrchIn'); i?.focus(); i?.select(); }, 30);
}
function closeSrch() { document.getElementById('pvSrch')?.remove(); document.querySelector('[data-act=pvSrch]')?.classList.remove('on'); }
function drawSrch() {
  const box = document.getElementById('pvSrchList'); if (!box || !PS) return;
  const q = planSq.trim(), hits = srchHits(q);
  PS.sHits = hits; PS.sIdx = Math.min(PS.sIdx || 0, Math.max(0, hits.length - 1));
  if (!q) { box.innerHTML = ''; box.classList.add('hidden'); return; }
  box.classList.remove('hidden');
  const where = (g) => srchPlaced(g) ? (g.pos.etageId === PS.fid ? L('auf diesem Plan', 'on this plan') : `📍 ${floorName(PS.site, g.pos.etageId)}`)
    : [floorName(PS.site, g.etageId), L('nicht auf dem Plan', 'not on the plan')].filter(Boolean).join(' · ');
  const first = hits.findIndex(g => srchOther(g));
  box.innerHTML = hits.map((g, i) => { const u = gateUnit(g); return `${i === first ? `<p class="pv-srch-sub ${i ? '' : 'top'}">${i ? 'Von anderen Etagen' : L(`Auf ${esc(floorName(PS.site, PS.fid) || 'dieser Etage')} nichts gefunden. Von anderen Etagen:`, `Nothing found on ${esc(floorName(PS.site, PS.fid) || 'this floor')}. From other floors:`)}</p>` : ''}<button class="pv-find-row ${i === PS.sIdx ? 'on' : ''}" data-act="pvSrchPick" data-id="${g.id}"><span class="kind-tag ${gateKind(g)}">${esc(u.noun)}</span> <b>${esc(u.nr || '–')}</b> <span class="muted">${esc(u.standort || '')}</span><br><span class="muted small">${esc([u.typ, where(g)].filter(Boolean).join(' · '))}</span></button>`; }).join('')
    || '<p class="muted small pv-find-empty">Keine Tür und kein Tor passt zur Suche.</p>';
  box.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
}
function srchPick(gid) {
  const g = PS?.gates.find(x => x.id === gid); if (!g) return;
  closeSrch(); document.activeElement?.blur?.();
  if (srchPlaced(g) && g.pos.etageId !== PS.fid) {
    planFlashNext = g.id;
    return location.replace(`#/plan/${PS.sid}/${g.pos.etageId}/g/${g.id}${planCtx.vid ? `/t/${planCtx.vid}` : ''}`);
  }
  if (srchPlaced(g)) { planCtl?.focus(g.pos.x, g.pos.y, 2.5, true); openCard(g.id); return pinFlash(g.id); }
  openCard(g.id);
}
// Gefundene Tür kurz pulsieren lassen
function pinFlash(gid) {
  const els = document.querySelectorAll(`#pvPins [data-gid="${gid}"]`);
  els.forEach(el => { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); });
  setTimeout(() => document.querySelectorAll(`#pvPins .flash[data-gid="${gid}"]`).forEach(el => el.classList.remove('flash')), 2600);
}
// Markierung ziehen: Maus sofort, Finger nach langem Drücken.
// Am Punkt zieht man nur die Tür, an der Nummer nur die Nummer; beide liegen unabhängig voneinander.
function pinPointers(box) {
  let d = null, lastLblTap = null;
  box.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.pv-pin[data-gid], .pv-lbl[data-gid]'); if (!el) return;
    if (e.pointerType === 'mouse' && e.button) return;
    e.stopPropagation(); el.setPointerCapture(e.pointerId);
    d = { el, gid: el.dataset.gid, x: e.clientX, y: e.clientY, drag: false, mouse: e.pointerType === 'mouse', lbl: el.classList.contains('pv-lbl') };
    // Abstand Zeiger ↔ Spitze (bzw. Mitte der Nummer) merken, damit beim Ziehen nichts springt
    const g0 = PS.gates.find(q => q.id === d.gid), st0 = document.getElementById('pvStage').getBoundingClientRect();
    if (g0?.pos) { const [tx, ty] = d.lbl && el._c ? el._c : planCtl.toScreen(g0.pos.x, g0.pos.y); d.ox = e.clientX - st0.left - tx; d.oy = e.clientY - st0.top - ty; }
    if (!d.mouse) d.timer = setTimeout(() => { if (d) { d.drag = true; el.classList.add('drag'); buzz(); } }, 380);
  });
  box.addEventListener('pointermove', (e) => {
    if (!d) return;
    const dist = Math.hypot(e.clientX - d.x, e.clientY - d.y);
    if (!d.drag && d.mouse && dist > 4) { d.drag = true; d.el.classList.add('drag'); }
    if (!d.drag) { if (dist > 10) clearTimeout(d.timer); return; }
    const st = document.getElementById('pvStage').getBoundingClientRect();
    const [x, y] = planCtl.toImage(e.clientX - st.left - (d.ox || 0), e.clientY - st.top - (d.oy || 0));
    const g = PS.gates.find(q => q.id === d.gid); if (!g?.pos) return;
    if (d.lbl) g.pos = { ...lblFix(g.pos), lbx: Math.round(x * 10) / 10, lby: Math.round(y * 10) / 10 };
    else g.pos = { ...lblFix(g.pos), x: Math.max(0, Math.min(PS.w, x)), y: Math.max(0, Math.min(PS.h, y)) };
    layoutPins();
  });
  const end = (e) => {
    if (!d) return; clearTimeout(d.timer);
    const g = PS.gates.find(q => q.id === d.gid), was = d;
    d = null; was.el.classList.remove('drag');
    if (was.drag && g) return savePos(g, g.pos).then(() => buzz());
    if (e.type === 'pointerup' && Math.hypot(e.clientX - was.x, e.clientY - was.y) < 10) {
      if (PS.find) closeFind();
      // Doppelklick / Doppeltippen auf die Nummer: Seite der Tür öffnen
      const now = Date.now(), lt = lastLblTap; lastLblTap = was.lbl ? { gid: was.gid, t: now, x: e.clientX, y: e.clientY } : null;
      if (was.lbl && lt && lt.gid === was.gid && now - lt.t < 400 && Math.hypot(e.clientX - lt.x, e.clientY - lt.y) < 24) { lastLblTap = null; closeCard(); return openDoorFromPlan(was.gid); }
      if (PS.sel === was.gid) { closeCard(); drawPins(); } else openCard(was.gid);
    }
  };
  box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
}
// Vom Termin aus: Plan mit den Türen dieses Termins hervorgehoben
async function planFromVisit() {
  const v = ensurePairs(visit); if (!v) return;
  const items = (await visitRows(v)).doors, gates = await db.all('gates');
  const pairs = v.filter && v.filter !== 'all' ? v.pairs.filter(p => p.id === v.filter) : v.pairs;
  for (const p of pairs) {
    const st = await db.get('sites', p.siteId), maps = floorsOf(st).filter(f => f.map); if (!maps.length) continue;
    const ids = new Set(items.map(r => r.id));
    const cnt = (f) => gates.filter(g => ids.has(g.id) && (g.pos?.etageId === f.id || g.etageId === f.id)).length;
    const f = maps.slice().sort((a, b) => cnt(b) - cnt(a))[0];
    return (location.hash = `#/plan/${st.id}/${f.id}/t/${v.id}`);
  }
  snack('Für dieses Objekt gibt es noch keinen Etagenplan. Auf der Seite des Objekts unter „Etagen und Pläne“ hinzufügen.');
}
async function visitHasPlan(v) { for (const p of pairsOf(v)) { const st = p.siteId && await db.get('sites', p.siteId); if (floorsOf(st).some(f => f.map)) return true; } return false; }
async function planAddToVisit(gid) {
  const v = ensurePairs(await db.get('visits', planCtx.vid)), g = PS.gates.find(x => x.id === gid); if (!v || !g) return;
  const p = v.pairs.find(x => x.siteId === g.siteId && x.customerId === g.customerId) || v.pairs.find(x => x.siteId === g.siteId) || v.pairs[0];
  visit = v;
  try { await addGateToVisit(g.id, gateKind(g), p); } finally { visit = null; }
  await planLoad(PS.sid); drawPins(); openCard(gid);
  snack(L(`${gateUnit(g).noun} ${gateUnit(g).nr || ''} ist jetzt im Termin.`, `${T(gateUnit(g).noun)} ${gateUnit(g).nr || ''} is now in the appointment.`));
}

async function planUpload(input) {
  const [sid, fid] = input.dataset.planup.split(':'), file = input.files?.[0];
  input.value = '';
  if (!file) return;
  if (isPdfFile(file)) return pdfPick(sid, fid, file);
  closeJump();
  snack('Plan wird gespeichert …');
  let img;
  try { img = await preparePlanImage(file); } catch { return snack('Dieses Bild lässt sich nicht öffnen. Bitte ein JPG oder PNG wählen.'); }
  const ph = { id: uid(), blob: img.blob, planSite: sid, planEtage: fid };
  await db.put('photos', ph);
  await flChain; await ckChain;
  await planSetMap(sid, fid, { photoId: ph.id, w: img.w, h: img.h, name: file.name || '' });
  document.getElementById('snack').classList.remove('show');
  const h = `#/plan/${sid}/${fid}`;
  if (location.hash === h) return route();
  location.hash = h;
}
async function planRemove(sid, fid) {
  const st = await db.get('sites', sid), f = st?.etagen?.find(x => x.id === fid); if (!f?.map) return;
  const old = f.map; delete f.map; await db.put('sites', st);
  await planGc(st, [old.photoId, old.pdfId, ...(old.overlays || []).map(o => o.id)]);
  closeJump(); route();
}
// Gespeichertes Bild / PDF löschen, sobald keine Etage des Objekts mehr darauf zeigt
const planUses = (st, id) => floorsOf(st).some(f => f.map && (f.map.photoId === id || f.map.pdfId === id || (f.map.overlays || []).some(o => o.id === id)));
async function planGc(st, ids) { for (const id of ids) if (id && !planUses(st, id)) { closePdf(id); await db.del('photos', id); } }
// Neue Quelle (Bild, PDF-Seite, Ausschnitt) für eine Etage. Gesetzte Türen wandern mit:
// gleicher PDF-Seite, anderer Ausschnitt: um den Versatz verschoben; andere Quelle: im Verhältnis der Größe.
async function planSetMap(sid, fid, map) {
  await flChain; await ckChain;
  const st = await db.get('sites', sid), f = st?.etagen?.find(x => x.id === fid); if (!f) return;
  const old = f.map;
  const same = old?.pdfId && old.pdfId === map.pdfId && old.page === map.page;
  // Zeichnungen wandern mit wie die Türen
  if (old?.marks?.length) { const oc = old.crop || { x: 0, y: 0 }, nc = map.crop || { x: 0, y: 0 }, kx = map.w / old.w, ky = map.h / old.h;
    map.marks = same ? moveMarks(old.marks, (x, y) => [x + (oc.x - nc.x) * PDF_U, y + (oc.y - nc.y) * PDF_U]) : moveMarks(old.marks, (x, y) => [x * kx, y * ky], Math.sqrt(kx * ky)); }
  // Scans ebenso (bei anderer Quelle bleibt die Lage nur ungefähr; dann neu ausrichten)
  if (old?.overlays?.length) { const oc = old.crop || { x: 0, y: 0 }, nc = map.crop || { x: 0, y: 0 }, kx = map.w / old.w, ky = map.h / old.h;
    map.overlays = old.overlays.map(o => same ? { ...o, x: o.x + (oc.x - nc.x) * PDF_U, y: o.y + (oc.y - nc.y) * PDF_U } : { ...o, x: o.x * kx, y: o.y * ky, s: o.s * Math.sqrt(kx * ky) }); }
  else delete map.overlays;
  f.map = map; await db.put('sites', st);
  if (!old) return settings.set('planRot:' + fid, 0);
  if (!same) settings.set('planRot:' + fid, 0);
  const oc = old.crop || { x: 0, y: 0 }, nc = map.crop || { x: 0, y: 0 };
  for (const g of (await db.all('gates')).filter(g => g.siteId === sid && g.pos?.etageId === fid)) {
    if (same) { g.pos.x += (oc.x - nc.x) * PDF_U; g.pos.y += (oc.y - nc.y) * PDF_U; }
    else { g.pos.x *= map.w / old.w; g.pos.y *= map.h / old.h; }
    await db.put('gates', g);
  }
  await planGc(st, [old.photoId, old.pdfId]);
}

// ---------- PDF: Seiten den Etagen zuordnen ----------
let pdfSel = null;
async function pdfPick(sid, fid, file, pdfId) {
  const st = await db.get('sites', sid); if (!st) return;
  const rec = pdfId ? await db.get('photos', pdfId) : { id: uid(), blob: file, planSite: sid, pdf: true, name: file.name || 'Grundrisse.pdf' };
  if (!rec?.blob) return snack('Diese PDF ist nicht mehr auf dem Gerät.');
  snack('PDF wird geöffnet …');
  let doc;
  try { doc = await openPdf(rec.id, rec.blob); } catch { return snack('Diese PDF lässt sich nicht öffnen.'); }
  document.getElementById('snack').classList.remove('show');
  const n = doc.numPages;
  pdfSel = { sid, fid, rec, isNew: !pdfId, doc, n, pages: {} };
  // Nur eine Seite: gleich übernehmen
  if (n === 1) { pdfSel.pages[1] = fid; return pdfApply(); }
  const fl = floorsOf(st), cur = fl.find(f => f.id === fid);
  const opts = (pg) => `<option value="">– nicht verwenden –</option>${fl.slice().reverse().map(f => `<option value="${f.id}">${esc(f.name)}${f.map ? (f.map.pdfId === rec.id && f.map.page === pg ? ' (diese Seite)' : ' (hat schon einen Plan)') : ''}</option>`).join('')}<option value="new:">＋ Neue Etage …</option>`;
  const sheet = document.getElementById('sheet');
  sheet.innerHTML = `<div class="sheet-inner pdf-pick"><div class="sheet-grab"></div>
    <h2 class="sheet-h">Seiten den Etagen zuordnen</h2>
    <p class="muted small">${esc(rec.name)} · ${L(`${n} Seiten. ${cur ? `Die Seite für <b>${esc(cur.name)}</b> antippen.` : ''} Weitere Seiten lassen sich gleich anderen Etagen zuordnen. Erkannte Etagen sind schon gewählt.`, `${n} pages. ${cur ? `Tap the page for <b>${esc(cur.name)}</b>.` : ''} Further pages can be assigned to other floors right away. Recognised floors are already selected.`)}</p>
    <div class="pdf-pages">${Array.from({ length: n }, (_, i) => i + 1).map(pg => `<div class="pdf-pg" data-n="${pg}">
      <button class="pdf-th" data-act="pdfTap" data-n="${pg}" aria-label="${L(`Seite ${pg} für ${esc(cur?.name || '')}`, `Page ${pg} for ${esc(cur?.name || '')}`)}"><span class="muted small">${L('Seite', 'Page')} ${pg}</span></button>
      <label class="pdf-lb"><span class="muted small">${L('Seite', 'Page')} ${pg}</span><select class="field sm" data-pdfpg="${pg}">${opts(pg)}</select></label></div>`).join('')}</div>
    <div class="pdf-act"><button class="big-btn primary" data-act="pdfApply">Übernehmen</button><button class="big-btn" data-act="pdfCancel">Abbrechen</button></div>
  </div>`;
  sheet.classList.add('show');
  // Seiten, die schon Etagen dieses Objekts zeigen, vorauswählen; sonst Etage aus den Türnummern erraten
  const sel = (pg) => sheet.querySelector(`select[data-pdfpg="${pg}"]`);
  const me = pdfSel;
  for (let pg = 1; pg <= n; pg++) {
    if (pdfSel !== me) return;
    const has = fl.find(f => f.map?.pdfId === rec.id && f.map.page === pg);
    const name = await guessFloor(doc, pg), s0 = sel(pg); if (!s0) return;
    if (name) {
      const rk = floorRank(name), hit = rk != null && fl.find(f => floorRank(f.name) === rk);
      if (!hit) s0.insertAdjacentHTML('beforeend', `<option value="new:${esc(name)}">＋ ${L(`Neue Etage „${esc(name)}“`, `New floor “${esc(name)}”`)}</option>`);
      s0.closest('.pdf-pg').querySelector('.pdf-lb span').textContent = L(`Seite ${pg} · erkannt: ${name}`, `Page ${pg} · recognised: ${name}`);
      if (!has && hit && (!hit.map || hit.id === fid) && !Object.values(pdfSel.pages).includes(hit.id)) pdfSet(pg, hit.id);
    }
    if (has) pdfSet(pg, has.id);
  }
  for (let pg = 1; pg <= n; pg++) {
    if (pdfSel !== me) return;
    try { const c = await renderThumb(doc, pg, 420); const th = sheet.querySelector(`.pdf-th[data-n="${pg}"]`); if (th && pdfSel === me) th.replaceChildren(c); } catch { }
  }
}
// Eine Etage gehört zu höchstens einer Seite
function pdfSet(pg, v) {
  if (!pdfSel) return;
  const sheet = document.getElementById('sheet');
  if (v && !v.startsWith('new:')) for (const [k, x] of Object.entries(pdfSel.pages)) if (x === v && +k !== +pg) { delete pdfSel.pages[k]; const o = sheet.querySelector(`select[data-pdfpg="${k}"]`); if (o) o.value = ''; }
  if (v) pdfSel.pages[pg] = v; else delete pdfSel.pages[pg];
  const s0 = sheet.querySelector(`select[data-pdfpg="${pg}"]`); if (s0 && s0.value !== v) s0.value = v;
  sheet.querySelectorAll('.pdf-pg').forEach(el => el.classList.toggle('on', !!pdfSel.pages[el.dataset.n]));
}
async function pdfApply() {
  const S = pdfSel; if (!S) return;
  const list = Object.entries(S.pages).filter(([, v]) => v);
  if (!list.length) return snack('Noch keine Seite einer Etage zugeordnet.');
  pdfSel = null; closeJump(); snack('Plan wird gespeichert …');
  await flChain; await ckChain;
  const st = await db.get('sites', S.sid); if (!st) return;
  // Neue Etagen anlegen
  const ids = {};
  for (const [pg, v] of list) if (v.startsWith('new:')) { const f = addFloor(st, v.slice(4) || L(`Seite ${pg}`, `Page ${pg}`)); if (f) ids[pg] = f.id; } else ids[pg] = v;
  await db.put('sites', st);
  if (S.isNew) await db.put('photos', S.rec);
  for (const [pg, fid] of Object.entries(ids)) {
    const sz = await pageSize(S.doc, +pg);
    await planSetMap(S.sid, fid, { pdfId: S.rec.id, page: +pg, pages: S.n, pw: sz.w, ph: sz.h, w: sz.w * PDF_U, h: sz.h * PDF_U, name: S.rec.name });
  }
  document.getElementById('snack').classList.remove('show');
  const go = ids[Object.keys(ids).find(k => ids[k] === S.fid)] || Object.values(ids)[0];
  const h = `#/plan/${S.sid}/${go}${location.hash.startsWith('#/plan/') ? planSuffix() : ''}`;
  if (location.hash === h) return route();
  location.hash = h;
}
function pdfCancel() { const S = pdfSel; pdfSel = null; if (S?.isNew) closePdf(S.rec.id); closeJump(); }

// ---------- Ausschnitt einer PDF-Seite (z. B. nur ein Flügel) ----------
function pvCropStart() {
  closeJump();
  const stage = document.getElementById('pvStage'); if (!stage || !planCtl || !PS) return;
  document.getElementById('pvCrop')?.remove();
  stage.insertAdjacentHTML('beforeend', `<div class="pv-ui pv-crop" id="pvCrop"><div class="pv-crop-r" hidden></div>
    <div class="pv-crop-bar"><span>${L(`${FINE.matches ? 'Mit der Maus ein Rechteck' : 'Mit dem Finger ein Rechteck'} um den Bereich ziehen, der als Plan gezeigt werden soll.`, `${FINE.matches ? 'With the mouse, drag' : 'With your finger, drag'} a rectangle around the area to show as the plan.`)}</span><button class="pv-b wide" data-act="pvCropCancel">Abbrechen</button></div></div>`);
  const box = document.getElementById('pvCrop'), r = box.querySelector('.pv-crop-r');
  let a = null;
  const loc = (e) => { const b = stage.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  const show = (p, q) => { Object.assign(r.style, { left: Math.min(p[0], q[0]) + 'px', top: Math.min(p[1], q[1]) + 'px', width: Math.abs(q[0] - p[0]) + 'px', height: Math.abs(q[1] - p[1]) + 'px' }); r.hidden = false; };
  box.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; a = loc(e); try { box.setPointerCapture(e.pointerId); } catch { } e.preventDefault(); });
  box.addEventListener('pointermove', (e) => { if (a) show(a, loc(e)); });
  box.addEventListener('pointerup', async (e) => {
    if (!a) return; const b = loc(e), p = a; a = null;
    if (Math.abs(b[0] - p[0]) < 24 || Math.abs(b[1] - p[1]) < 24) { r.hidden = true; return; }
    const cs = [[p[0], p[1]], [b[0], p[1]], [p[0], b[1]], [b[0], b[1]]].map(([x, y]) => planCtl.toImage(x, y));
    const x0 = Math.max(0, Math.min(...cs.map(c => c[0]))), x1 = Math.min(PS.w, Math.max(...cs.map(c => c[0])));
    const y0 = Math.max(0, Math.min(...cs.map(c => c[1]))), y1 = Math.min(PS.h, Math.max(...cs.map(c => c[1])));
    if (x1 - x0 < 20 || y1 - y0 < 20) { r.hidden = true; return snack('Das Rechteck liegt nicht auf dem Plan.'); }
    await pvCropSet({ x0, y0, x1, y1 });
  });
}
async function pvCropSet(rc) {
  const { sid, fid } = PS, st = await db.get('sites', sid), f = st?.etagen?.find(x => x.id === fid); if (!f?.map?.pdfId) return;
  const m = f.map, oc = m.crop || { x: 0, y: 0, w: m.pw || m.w / PDF_U, h: m.ph || m.h / PDF_U };
  const crop = rc ? { x: oc.x + rc.x0 / PDF_U, y: oc.y + rc.y0 / PDF_U, w: (rc.x1 - rc.x0) / PDF_U, h: (rc.y1 - rc.y0) / PDF_U } : null;
  const full = { w: m.pw || oc.w, h: m.ph || oc.h }, c = crop || { x: 0, y: 0, ...full };
  const map = { ...m, w: c.w * PDF_U, h: c.h * PDF_U }; if (crop) map.crop = crop; else delete map.crop;
  planMem = null; planRestore = null;
  await planSetMap(sid, fid, map);
  route();
}
async function planMenu(sid, fid, confirm = false, ovDel = null) {
  const st = await db.get('sites', sid), m = st?.etagen?.find(x => x.id === fid)?.map;
  const sheet = document.getElementById('sheet');
  sheet.innerHTML = `<div class="sheet-inner">
    <div class="sheet-grab"></div>
    <h2 class="sheet-h">Plan dieser Etage</h2>
    ${m?.pdfId ? `<p class="muted small">📄 ${esc(m.name || 'PDF')} · ${L(`Seite ${m.page}${m.pages > 1 ? ` von ${m.pages}` : ''}${m.crop ? ' · Ausschnitt' : ''}`, `Page ${m.page}${m.pages > 1 ? ` of ${m.pages}` : ''}${m.crop ? ' · section' : ''}`)}</p>
      ${m.pages > 1 ? `<button class="big-btn" data-act="pdfPick" data-site="${sid}" data-id="${fid}" data-pdf="${m.pdfId}">📄 Seiten dieser PDF zuordnen</button>` : ''}
      <button class="big-btn" data-act="pvCrop">✂ Ausschnitt wählen (z. B. nur ein Flügel)</button>
      ${m.crop ? `<button class="big-btn" data-act="pvCropAll">⤢ Wieder ganze Seite zeigen</button>` : ''}` : ''}
    ${st ? pdfPickBtns(st, fid).replace(new RegExp(`<button[^>]*data-pdf="${m?.pdfId}"[^>]*>.*?</button>`), '') : ''}
    ${FINE.matches ? planUpBtn(sid, fid, '🖼 Anderes Bild oder andere PDF wählen', 'big-btn') : `${planUpBtn(sid, fid, '📷 Neues Foto aufnehmen', 'big-btn', true)}${planUpBtn(sid, fid, '🖼 Anderes Bild oder andere PDF wählen', 'big-btn')}`}
    ${confirm ? `<p class="muted">Der Plan wird von diesem Gerät gelöscht. Die Etage und ihre Türen bleiben.</p><button class="big-btn danger solid" data-act="planDel" data-site="${sid}" data-id="${fid}">🗑 Plan endgültig entfernen</button>`
      : `<button class="big-btn danger-row" data-act="planDelAsk" data-site="${sid}" data-id="${fid}">🗑 Plan entfernen</button>`}
    <h3 class="sheet-sub">🗂 Scans über dem Plan</h3>
    <p class="muted small">Zum Beispiel ein ausgedruckter Plan mit Notizen. Er liegt über diesem Plan, lässt sich ein- und ausschalten und ersetzt ihn nicht.</p>
    ${(m?.overlays || []).map(o => `<div class="ov-row"><span class="ov-nm">${esc(o.name)}</span><button class="big-btn" data-act="ovEdit" data-id="${o.id}">✎ Ausrichten</button>${ovDel === o.id
      ? `<button class="big-btn danger solid" data-act="ovDel" data-site="${sid}" data-id="${fid}" data-ov="${o.id}">🗑 Wirklich entfernen</button>`
      : `<button class="big-btn danger-row" data-act="ovDelAsk" data-site="${sid}" data-id="${fid}" data-ov="${o.id}" aria-label="Scan entfernen" title="Scan entfernen">🗑</button>`}</div>`).join('')}
    ${FINE.matches ? ovUpBtn(sid, fid, '🗂 Scan hinzufügen (Bild oder PDF)') : `${ovUpBtn(sid, fid, '📷 Scan abfotografieren', true)}${ovUpBtn(sid, fid, '🗂 Scan hinzufügen (Bild oder PDF)')}`}
    <button class="big-btn" data-act="cancelDel">Abbrechen</button>
  </div>`;
  sheet.classList.add('show');
}
function planKeys() {
  const K = [['Ziehen', 'Plan verschieben'], ['Mausrad', 'zoomen (an der Mausposition)'], ['Touchpad: zwei Finger wischen', 'Plan verschieben'], ['Touchpad: zwei Finger zusammenziehen', 'zoomen'], ['Umschalt + Rad', 'drehen'], ['Rechte Maustaste ziehen', 'drehen'], ['Doppelklick', 'Tür oder Tor hier setzen'], ['Punkt ziehen', 'Tür verschieben'], ['Nummer ziehen', 'Nummer woanders hinlegen (bleibt gespeichert)'], ['Doppelklick auf Nummer', 'Seite der Tür öffnen'], ['Umschalt + Doppelklick', 'weiter weg'], ['Strg + F oder /', 'Tür suchen'],
    ['✏️ Zeichnen: Ziehen', 'zeichnen'], ['✏️ Zeichnen: Leertaste oder mittlere Maustaste + Ziehen', 'Plan verschieben'], ['Strg + Z', 'letzte Zeichnung rückgängig'], ['Entf', 'ausgewählte Zeichnung löschen'], ['Esc', 'Zeichnen beenden'],
    ['🗂 Scan ausrichten: Ziehen', 'Scan verschieben'], ['🗂 Scan ausrichten: Mausrad', 'Größe des Scans'], ['🗂 Scan ausrichten: Umschalt + Rad', 'Scan drehen']];
  const sheet = document.getElementById('sheet');
  sheet.innerHTML = `<div class="sheet-inner keys"><div class="sheet-grab"></div><h2 class="sheet-h">Plan: Maus</h2>
    <table class="keys-t">${K.map(([k, d]) => `<tr><td>${esc(k)}</td><td>${esc(d)}</td></tr>`).join('')}</table>
    <button class="big-btn" data-act="cancelDel">Schließen</button></div>`;
  sheet.classList.add('show');
}
window.addEventListener('keydown', (e) => {
  // Zeichnen: Strg + Z (Mac: ⌘ Z) nimmt den letzten Strich zurück
  if (planCur && PS?.draw && MK?.selected && (e.key === 'Delete' || e.key === 'Backspace') && !/INPUT|TEXTAREA/.test(e.target.tagName)) { e.preventDefault(); return MK.remove(); } // i18n-ok (Tastennamen)
  if (planCur && PS?.draw && MK && (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !/INPUT|TEXTAREA/.test(e.target.tagName)) { e.preventDefault(); return MK.undo(); }
  // Strg + F (Mac: ⌘ F) oder /: Tür auf dem Plan suchen
  if (planCur && PS && planCtl && !e.altKey && ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' || e.key === '/' && !e.ctrlKey && !e.metaKey && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) && !document.getElementById('sheet').classList.contains('show')) { e.preventDefault(); return openSrch(); }
  if (!planCur || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  if (t.id === 'pvSrchIn' && PS) {
    const n = PS.sHits?.length || 0;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); PS.sIdx = (PS.sIdx + (e.key === 'ArrowDown' ? 1 : -1) + n) % Math.max(n, 1); return drawSrch(); }
    if (e.key === 'Enter') { e.preventDefault(); const g = PS.sHits?.[PS.sIdx || 0]; return g && srchPick(g.id); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); return closeSrch(); }
    return;
  }
  if (t.id === 'pvFindIn' && PS) {
    const n = PS.fItems?.length || 0;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); PS.fIdx = (PS.fIdx + (e.key === 'ArrowDown' ? 1 : -1) + n) % Math.max(n, 1); return drawFind(); }
    if (e.key === 'Enter') { e.preventDefault(); return findPick(PS.fIdx || 0); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); return closeFind(); }
    return;
  }
  if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') return;
  if (document.getElementById('sheet').classList.contains('show')) return;
  // Nur Esc: Suche, Auswahl oder Platzieren abbrechen (keine weiteren Tastenkürzel)
  if (e.key !== 'Escape') return;
  if (document.getElementById('pvSrch')) closeSrch();
  else if (PS?.find) closeFind();
  else if (PS?.draw && MK?.selected) MK.deselect();
  else if (PS?.draw) mkMode(false);
  else if (PS?.sel) { closeCard(); drawPins(); }
  else if (PS?.armed || PS?.place) { PS.armed = null; PS.place = false; setPlaceHint(); }
  else return;
  e.preventDefault(); e.stopImmediatePropagation();
}, true);

// ---------- Druckansicht (wie das Papierformular) ----------
async function renderPrint(ids, backHash, { nowp = null } = {}) {
  let pages = '';
  for (const id of ids) {
    const rec = await db.get('inspections', id);
    if (rec) pages += await paperHTML(rec);
  }
  const withNoWp = nowp?.rows.length && settings.get('printNoWp', true);
  if (withNoWp) pages += printNoWp(nowp.rows, { datum: nowp.datum });
  const opt = nowp?.rows.length ? `<label class="print-opt"><input type="checkbox" data-pnowp ${withNoWp ? 'checked' : ''}> ${L(`Liste „nicht wartungspflichtig“ anhängen (${nowp.rows.length})`, `Append “not subject to maintenance” list (${nowp.rows.length})`)}</label>` : '';
  return printPage(pages, ids, backHash, opt);
}
// Türen ohne Wartungspflicht für den Ausdruck eines Termins: die im Termin und die übrigen der Kunden an seinen Objekten
async function noWpOfVisit(v, rows, pairId) {
  const pairs = v.pairs.filter(p => !pairId || p.id === pairId), gates = await db.all('gates');
  const inV = new Set(rows.map(r => r.id));
  const list = gates.filter(g => noWp(g) && (inV.has(g.id) || pairs.some(p => g.siteId === p.siteId && (!g.customerId || g.customerId === p.customerId)))).sort(byNr);
  const sites = new Map((await db.all('sites')).map(s => [s.id, s]));
  return { datum: v.datum || '', rows: list.map(g => { const u = gateUnit(g), st = sites.get(g.siteId); return { art: gateKind(g) === 'tuer' ? 'Tür' : 'Tor', nr: u.nr || '', standort: u.standort || '', etage: floorName(st, g.etageId) || '', objekt: sname(st) || '', grund: g.wpGrund || '' }; }) }; // i18n-ok (gedrucktes Formular)
}
// Das Protokoll als Papierformular (HTML). Druck und Ansicht am PC nutzen dasselbe.
async function paperHTML(rec) {
  {
    const t = TEMPLATES[rec.templateId];
    const photos = [];
    for (const it of t.sections.flatMap(s => s.items)) {
      const a = rec.answers[it.id];
      if (a?.s !== 'b') continue;
      for (const pid of a.photos || []) {
        const ph = await db.get('photos', pid);
        if (!ph) continue;
        if (!photoUrls.has(pid)) photoUrls.set(pid, URL.createObjectURL(ph.blob));
        photos.push({ url: photoUrls.get(pid), caption: `${it.label}${a.note ? ': ' + a.note : ''}` });
      }
    }
    return (PRINTERS[rec.templateId] || printTore)(rec, t, photos);
  }
}
function printPage(pages, ids, backHash, opt = '') {
  $app.innerHTML = `
    <div class="print-bar">
      <button class="pb-back" data-act="printBack" data-href="${esc(backHash)}">‹ Zurück</button>
      <button class="pb-print" data-act="doPrint" ${pages ? '' : 'disabled'}>🖨 Drucken / PDF</button>
      ${xBtn('pb-x')}
    </div>
    ${opt}<p class="print-hint">${L(`${ids.length > 1 ? `${ids.length} Protokolle. ` : ''}Vorschau im Format A4. Zum Speichern als PDF im Druckmenü „Als PDF sichern“ bzw. „Teilen“ wählen.`, `${ids.length > 1 ? `${ids.length} reports. ` : ''}A4 preview. To save as PDF, choose “Save as PDF” or “Share” in the print menu. The form itself stays in German.`)}</p>
    <div class="print-stage"><div class="print-scale">${pages || '<p class="empty">Noch kein Protokoll.</p>'}</div></div>`;
  fitPrint();
  window.scrollTo(0, 0);
}
function fitPrint() {
  if (viewMode) return fitPaper();
  const sc = document.querySelector('.print-scale');
  if (!sc) return;
  sc.style.transform = '';
  const pg = sc.querySelector('.ppage');
  if (!pg) return;
  const pageW = pg.offsetWidth;
  const k = Math.min(1, (document.documentElement.clientWidth - 16) / pageW);
  sc.style.transform = `scale(${k})`;
  sc.style.width = pageW + 'px';
  sc.style.marginLeft = Math.max(8, (document.documentElement.clientWidth - pageW * k) / 2) + 'px';
  sc.parentElement.style.height = sc.offsetHeight * k + 30 + 'px';
}
window.addEventListener('resize', fitPrint);
window.addEventListener('beforeprint', () => { const sc = document.querySelector('.print-scale'); if (sc) sc.style.transform = 'none'; });
window.addEventListener('afterprint', fitPrint);

// ---------- Abschnittswahl (Bottom Sheet) ----------
function openJump() {
  const sheet = document.getElementById('sheet');
  const labels = { done: '✓', defect: '✗', open: '', off: '–' };
  sheet.innerHTML = `<div class="sheet-inner">
    <div class="sheet-grab"></div>
    ${Array.from({ length: stepCount() }, (_, i) => {
      const s = stepStatus(i);
      let count = '';
      if (i > 0 && i < stepCount() - 1) {
        const items = tpl.sections[i - 1].items;
        count = stepOff(i) ? 'aus' : `${items.filter(it => insp.answers[it.id]?.s).length}/${items.length}`;
      }
      return `<button class="list-row ${i === step ? 'cur' : ''} ${s === 'off' ? 'off' : ''}" data-act="goto" data-step="${i}">
        <span><span class="dot st-${s}">${labels[s] ?? ''}</span>${esc(stepTitle(i))}</span><span class="muted small">${count}</span></button>`;
    }).join('')}
    ${standBox()}
  </div>`;
  sheet.classList.add('show');
}
function closeJump() { document.getElementById('sheet').classList.remove('show'); }

// ---------- Ereignisse ----------
document.addEventListener('click', async (e) => {
  const sheet = document.getElementById('sheet');
  if (e.target === sheet) return closeJump();
  const gp = e.target.closest('[data-gpop]');
  if (gp) { e.preventDefault(); return openGuidePop(gp.dataset.gpop); }
  if (e.target.closest('.gpop-more')) closeJump();
  const vimg = e.target.closest('img[data-vzoom]');
  if (vimg) return openZoom(vimg);
  const zimg = e.target.closest('.gdoc img[data-zoom]');
  if (zimg) return openZoom(zimg);
  if (e.target.closest('.col-rs')) return; // Ziehgriff am Spaltenrand sortiert nicht
  // Auswahlkästchen: ein Label schaltet sein Kästchen selbst um (nicht zusätzlich von Hand, sonst hebt es sich auf)
  if (e.target.closest('.sel-in, .sel-cb, td.cb')) { if (e.target.matches('td.cb')) { const i = e.target.querySelector('input'); if (i) { i.checked = !i.checked; i.dispatchEvent(new Event('input', { bubbles: true })); } } return; }
  const b = e.target.closest('[data-act]');
  if (!b) return;
  // Ein Link mit eigener Aktion (Tür, Protokoll …): normaler Klick macht die Aktion, der Link selbst ist für „In neuem Tab öffnen“
  { const ln = e.target.closest('a[href]'); if (ln && (ln === b || ln.classList.contains('row-lk'))) e.preventDefault(); }
  const act = b.dataset.act;
  switch (act) {
    case 'new': return openKindPicker();
    case 'newKind': closeJump(); return newInspection();
    case 'open': return (location.hash = `#/p/${b.dataset.id}`);
    case 'fromGate': return fromGate(b.dataset.id);
    case 'theme': { const t = settings.get('theme', 'auto'); settings.set('theme', THEMES[(THEMES.indexOf(t) + 1) % THEMES.length]); applyLook(); return route(); }
    case 'size': { settings.set('size', settings.get('size', 'normal') === 'normal' ? 'gross' : 'normal'); return applyLook(); }
    case 'viewEdit': return (location.hash = `#/p/${insp.id}/0`);
    case 'viewShow': await saveNow(); return (location.hash = `#/p/${insp.id}/v`);
    case 'home': await saveNow(); if (protoFrom) return (location.hash = protoFrom); return (location.hash = insp?.vorlage ? '#/vorlagen' : ctxVid() ? `#/t/${ctxVid()}` : insp?.gateId ? `#/d/${insp.gateId}` : '#/');
    case 'jump': return openJump();
    case 'goto': closeJump(); return go(+b.dataset.step);
    case 'prev': return go(stepBy(-1));
    case 'next': window.scrollTo(0, 0); return go(stepBy(1));
    case 'checkNext': if (!isOn(step)) toggleMarked(step); saveNow(); window.scrollTo(0, 0); return go(stepBy(1, true));
    case 'inoteOpen': { openINotes.add(b.dataset.key); const [st, id] = b.dataset.key.split(':'); const d = document.createElement('div'); d.innerHTML = noteSection(st, id, ''); b.replaceWith(d.firstElementChild); return document.querySelector(`textarea[data-inote="${b.dataset.key}"]`)?.focus(); }
    case 'kundeDone': await inoteChain; await ckChain; await flChain; closeJump(); if (insp) { await loadCtxNotes(); return renderStepKeepScroll(); } return route();
    case 'etQuick': { const i = document.getElementById('etName'); if (i) i.value = b.dataset.v; return; }
    case 'etSave': return etSave(b.dataset.site, b.dataset.gid, document.getElementById('etName')?.value || '', b.dataset.h);
    case 'etCancel': closeJump(); return;
    case 'flAdd': return flUpdate(b.dataset.site, (st) => addFloor(st, b.dataset.v));
    case 'flAddAsk': { const name = (document.querySelector('.fl-new')?.value) || ''; if (name) return flUpdate(b.dataset.site, (st) => addFloor(st, name));
      const box = b.closest('.chips'); box.insertAdjacentHTML('afterend', `<div class="fl-row"><input class="field sm fl-new" placeholder="Name der Etage" autocomplete="off"><button class="mini-x" data-act="flAddAsk" data-site="${b.dataset.site}">＋</button></div>`); box.nextElementSibling.querySelector('input').focus(); return; }
    case 'flMove': return flUpdate(b.dataset.site, (st) => { const fl = floorsOf(st); const i = fl.findIndex(f => f.id === b.dataset.id), j = i + (+b.dataset.d); if (j < 0 || j >= fl.length) return; [fl[i], fl[j]] = [fl[j], fl[i]]; fl.forEach((f, k) => { f.order = k; }); st.etagen = fl; });
    case 'flDel': return flUpdate(b.dataset.site, (st) => { const f = floorsOf(st).find(x => x.id === b.dataset.id); st.etagen = floorsOf(st).filter(x => x.id !== b.dataset.id); [f?.map?.photoId || f?.map?.pdfId, ...(f?.map?.overlays || []).map(o => o.id)].forEach(id => { if (id && !planUses(st, id)) { closePdf(id); db.del('photos', id); } }); });
    case 'pvVisitT': return planSetVid(planCtx.vid ? null : planDefaultVid());
    case 'planGo': closeJump(); return location.hash.startsWith('#/plan/') ? location.replace(`#/plan/${b.dataset.site}/${b.dataset.id}${planSuffix()}`) : (location.hash = `#/plan/${b.dataset.site}/${b.dataset.id}`);
    case 'pvPlace': if (!PS) return; PS.place = !PS.place; PS.armed = null; if (!PS.place && PS.find) closeFind(); return setPlaceHint();
    case 'pvFindX': return closeFind();
    case 'pvSrch': return document.getElementById('pvSrch') ? closeSrch() : openSrch();
    case 'pvSrchX': return closeSrch();
    case 'pvSrchPick': return srchPick(b.dataset.id);
    case 'pvFltAdd': PS.pfAdd = PS.pfAdd == null ? '' : null; drawList(); layoutPins(); if (PS.pfAdd != null) document.querySelector('#pvList [data-pvfk]')?.focus(); return;
    case 'pvFltDel': { const fs = pfList(); fs.splice(fs.findIndex(f => f.k === b.dataset.k), 1); drawList(); return layoutPins(); }
    case 'pvListT': settings.set('planList', !settings.get('planList', FINE.matches)); drawList(); return layoutPins();
    case 'pvFindAll': PS.fAll = !PS.fAll; PS.fIdx = 0; drawFind(); return document.getElementById('pvFindIn')?.focus();
    case 'pvFindPick': return findPick(+b.dataset.i);
    case 'pvCardX': closeCard(); return drawPins();
    case 'pvOpenItem': { const i = await db.get('inspections', b.dataset.id); return i && openItem(i); }
    case 'pvAddToVisit': return planAddToVisit(b.dataset.id);
    case 'pvMove': PS.armed = b.dataset.id; PS.place = false; closeCard(); if (!FINE.matches) settings.set('planList', false); drawPins(); return setPlaceHint();
    // Zeile der Liste „Noch nicht auf dem Plan“: Angaben der Tür zeigen wie beim Antippen einer Nummer; Setzen geht im Kärtchen
    case 'pvListOpen': { if (!PS || b.dataset.noclick) return; const id = b.dataset.id; PS.armed = null; PS.place = false; if (PS.find) closeFind(); setPlaceHint();
      if (PS.sel === id) { closeCard(); drawPins(); return; } return openCard(id); }
    case 'pvUnpin': { const g = PS?.gates.find(x => x.id === b.dataset.id); if (!g) return; await savePos(g, null); closeCard(); drawPins(); return snack(L(`${gateUnit(g).noun} ${gateUnit(g).nr || ''} vom Plan genommen.`, `${T(gateUnit(g).noun)} ${gateUnit(g).nr || ''} removed from the plan.`)); }
    case 'planOpenVisit': return planFromVisit();
    case 'planFor': { const g = await db.get('gates', b.dataset.id); const st = g && await db.get('sites', g.siteId); const fl = floorsOf(st); const f = fl.find(x => x.id === g?.pos?.etageId) || fl.find(x => x.id === g?.etageId && x.map) || fl.find(x => x.map); if (!f) return; const tv = location.hash.match(/^#\/t\/([^/]+)/)?.[1] || (location.hash.startsWith('#/plan/') && planCtx.vid); return (location.hash = `#/plan/${g.siteId}/${f.id}/g/${g.id}${tv ? `/t/${tv}` : ''}`); }
    case 'planMenu': return planMenu(b.dataset.site, b.dataset.id);
    case 'pdfPick': closeJump(); return pdfPick(b.dataset.site, b.dataset.id, null, b.dataset.pdf);
    case 'pdfTap': return pdfSel && pdfSet(b.dataset.n, pdfSel.pages[b.dataset.n] === pdfSel.fid ? '' : pdfSel.fid);
    case 'pdfApply': return pdfApply();
    case 'pdfCancel': return pdfCancel();
    case 'pvCrop': return pvCropStart();
    case 'pvCropAll': closeJump(); return pvCropSet(null);
    case 'pvCropCancel': return document.getElementById('pvCrop')?.remove();
    case 'planAdd': return planAdd(b.dataset.site, b.dataset.id);
    case 'planDelAsk': return planMenu(b.dataset.site, b.dataset.id, true);
    case 'planDel': return planRemove(b.dataset.site, b.dataset.id);
    case 'pvZoom': return +b.dataset.d > 0 ? planCtl?.zoomIn() : planCtl?.zoomOut();
    case 'pvRot': return planCtl?.rotate(+b.dataset.d);
    case 'pvNorth': return planCtl?.setRot(0);
    case 'pvFit': return planCtl?.fit();
    case 'mkOn': return mkMode(!PS?.draw);
    case 'mkOff': return mkMode(false);
    case 'ovT': return ovShow(PS?.ov ? null : (planOvMem[PS?.fid]?.id && PS.ovs.some(o => o.id === planOvMem[PS.fid].id) ? planOvMem[PS.fid].id : PS?.ovs[0]?.id));
    case 'ovEdit': closeJump(); return ovEditMode(b.dataset.id);
    case 'ovEditEnd': return ovEditEnd(b.dataset.save === '1');
    case 'ovMove': if (PS?.ovEdit) { PS.ovEdit.move = b.dataset.m; drawOvEdit(); } return;
    case 'ovPick': return ovPick(b.dataset.on === '1');
    case 'ovR90': return ovR90();
    case 'ovDelAsk': return planMenu(b.dataset.site, b.dataset.id, false, b.dataset.ov);
    case 'ovDel': return ovRemove(b.dataset.site, b.dataset.id, b.dataset.ov);
    case 'mkTool': return mkSet('tool', b.dataset.t);
    case 'mkInk': return mkSet('ink', b.dataset.c);
    case 'mkW': return mkSet('wi', +b.dataset.i);
    case 'mkUndo': return MK?.undo();
    case 'mkDel': return MK?.remove();
    case 'mkTxtOk': return mkTextOk();
    case 'mkTxtX': return mkTextClose();
    case 'mkTxtEdit': return MK?.selected?.t === 'text' && mkTextOpen(null, MK.selected.txt);
    case 'pvKeys': return planKeys();
    case 'learnPick': return learnPick(b);
    case 'grpOpen': openGrps.add(`${insp.id}:${b.dataset.g}`); return renderStepKeepScroll();
    case 'grpFold': openGrps.delete(`${insp.id}:${b.dataset.g}`); return renderStepKeepScroll();
    case 'doorUnlock': return doorUnlock(b.dataset.h);
    case 'doorReset': return doorReset(b.dataset.h);
    case 'doorResetGrp': return doorResetGrp(b.dataset.g);
    case 'doorPush': return doorPush(b.dataset.h);
    case 'doorPushAll': return doorPush(null);
    case 'takeDoor': return takeDoor();
    case 'doorTakeProto': return doorTakeProto(b.dataset.id, b.dataset.gid);
    case 'todoAdd': return todoAddSheet(b.dataset.ref, b.dataset.label, b.dataset.gid || null);
    case 'todoSave': return todoSave(b);
    case 'todoDone': return todoSetDone(b.dataset.id, true);
    case 'todoUndone': return todoSetDone(b.dataset.id, false);
    case 'todoDel': return todoDel(b.dataset.id);
    case 'secToggle': return secToggle(+b.dataset.step);
    case 'secCheck': { const i = +b.dataset.step; toggleMarked(i); buzz(15); saveNow(); return refreshChrome(); }
    case 'set': return setAnswer(b.dataset.id, b.dataset.v);
    case 'linkGate': return linkGate(b.dataset.id);
    case 'toDupWarn': { const w = document.getElementById('dupWarn'); window.scrollTo({ top: w.getBoundingClientRect().top + scrollY - 70, behavior: 'smooth' }); return; }
    case 'clearSearch': { const f = b.dataset.for; if (f === 'homeSearch') { homeQuery = ''; await renderHome(); } else if (f === 'regSearch') { setRegQ(''); await rerenderDL(); } else if (f === 'kSearch') { kQuery = ''; await renderKunden(); } else if (f === 'oSearch') { oQuery = ''; await renderObjekte(); } else { setVisitQ(''); await renderVisit(); } return document.getElementById(b.dataset.for)?.focus(); }
    case 'sortBy': return setSort(b.dataset.k);
    case 'sortDir': { const s = getSort(); settings.set('visitSort', { k: s.k, d: -s.d }); return renderVisit(); }
    case 'clearSec': if (b.dataset.step) step = +b.dataset.step; return clearSection(step);
    case 'colSet': if (b.dataset.step) step = +b.dataset.step; return colSet(step, b.dataset.v);
    case 'asLast': if (b.dataset.step) step = +b.dataset.step; return bulk(tpl.sections[step - 1], 'last');
    case 'delPhoto': {
      const a = insp.answers[b.dataset.id];
      a.photos = (a.photos || []).filter(x => x !== b.dataset.pid);
      db.del('photos', b.dataset.pid);
      saveNow(); return rerenderRow(b.dataset.id);
    }
    case 'undo': { const f = undoState; undoState = null; clearTimeout(undoTimer); return f?.(); }
    case 'fill': {
      const [g, k] = b.dataset.h.split('.');
      (insp.header[g] ||= {})[k] = b.dataset.v;
      document.querySelector(`input[data-h="${b.dataset.h}"]`).value = b.dataset.v;
      buzz(); return saveNow();
    }
    case 'hchoice': {
      const [g, k] = b.dataset.h.split('.');
      const grp = insp.header[g] ||= {};
      grp[k] = grp[k] === b.dataset.v ? '' : b.dataset.v;
      buzz(); saveNow(); return renderStepKeepScroll();
    }
    case 'xchoice': {
      const a = insp.answers[b.dataset.id] ||= {};
      a.x = a.x === b.dataset.v ? undefined : b.dataset.v;
      rerenderRow(b.dataset.id); buzz(); return saveNow();
    }
    case 'extra': {
      const it = allItems().find(x => x.id === b.dataset.id);
      const a = insp.answers[it.id] ||= {};
      if (it.extra.type === 'multi') {
        const set = new Set(a.x || []); set.has(b.dataset.v) ? set.delete(b.dataset.v) : set.add(b.dataset.v); a.x = [...set];
      } else a.x = a.x === b.dataset.v ? undefined : b.dataset.v;
      document.getElementById('r-' + it.id).outerHTML = rowHTML(it);
      buzz(); return saveNow();
    }
    case 'defectOpen': case 'defectClose': {
      const id = b.dataset.id;
      if (b.dataset.act === 'defectOpen') openDefects.add(id); else openDefects.delete(id);
      rerenderRow(id);
      if (b.dataset.act === 'defectOpen') document.querySelector(`textarea[data-note="${id}"]`)?.focus();
      return;
    }
    case 'noteOpen': {
      openNotes.add(b.dataset.id);
      const row = document.getElementById('r-' + b.dataset.id);
      const it = allItems().find(x => x.id === b.dataset.id);
      if (row && it) { row.outerHTML = rowHTML(it); document.querySelector(`input[data-note="${b.dataset.id}"]`)?.focus(); }
      return;
    }
    case 'chipNote': {
      const a = insp.answers[b.dataset.id];
      a.note = a.note ? `${a.note.replace(/[\s,]+$/, '')}, ${b.dataset.v}` : b.dataset.v;
      document.querySelector(`textarea[data-note="${b.dataset.id}"]`).value = a.note;
      buzz(); return saveNow();
    }
    case 'remark': insp.remarks = b.dataset.v; saveNow(); return insp.vorlage ? renderStepKeepScroll() : renderFinish();
    case 'takePrevRemarks': insp.remarks = (insp.remarks?.trimEnd() ? insp.remarks.trimEnd() + '\n' : '') + (insp.prevRemarks || '').trim(); saveNow(); return renderFinish();
    case 'takePrevNotes': { const n = takePrevNotes(); saveNow(); renderFinish(); return snack(L(`${n} ${n === 1 ? 'Notiz' : 'Notizen'} vom letzten Mal übernommen.`, `${cnt(n, 'Notiz', 'Notizen')} taken over from last time.`)); }
    case 'notePrev': { takePrevNotes([b.dataset.id]); buzz(15); saveNow(); return renderStepKeepScroll(); }
    case 'addRemark': insp.remarks = (insp.remarks?.trimEnd() ? insp.remarks.trimEnd() + '\n' : '') + b.dataset.v; saveNow(); return renderFinish();
    case 'sigClear': {
      insp.sig[b.dataset.who].img = null; await saveNow(); if (b.dataset.who === 'an') rememberTech(); return renderFinish();
    }
    case 'useSig': insp.sig.an.img = settings.get('techSig', null); saveNow(); rememberTech(); return renderFinish();
    case 'protoDone': return protoDone();
    case 'sigToggle': return sigToggle();
    case 'copyAll': return copyAllFromLast();
    case 'vlApply': return presetApply(b.dataset.id);
    case 'vlApplySel': { const el = document.getElementById('vlPick'); if (!el) return; vlPick = el.value; return presetApply(el.value); }
    case 'vlUndo': return protoUndo();
    case 'vlUpdateSel': { const el = document.getElementById('vlPick'); if (!el) return; vlPick = el.value; return presetUpdate(el.value); }
    case 'protoClear': return protoClear();
    case 'vlSaveAsk': return presetSaveAsk(b.dataset.id);
    case 'vlSave': return presetSave(b.dataset.id);
    case 'vlNew': return presetNew(b.dataset.kind);
    case 'vlCreate': return presetCreate(b.dataset.id);
    case 'vlRenameAsk': return presetRenameAsk(b.dataset.id);
    case 'vlRename': return presetRename(b.dataset.id);
    case 'vlDup': return presetDup(b.dataset.id);
    case 'vlDel': return presetDel(b.dataset.id);
    case 'newVisit': { const v = await newVisit(); return (location.hash = `#/t/${v.id}/edit`); }
    case 'rowOpen': return rowOpen(b.dataset.id);
    case 'vOpenWartung': closeJump(); return vOpenWartung(b.dataset.id);
    case 'todoTick': {
      // Sofort zeigen, dann speichern und neu zeichnen
      const on = !b.classList.contains('on');
      document.querySelectorAll(`.vt-cb[data-act="todoTick"][data-id="${b.dataset.id}"]`).forEach(x => { x.classList.toggle('on', on); x.setAttribute('aria-checked', on); x.textContent = on ? '✓' : ''; });
      b.closest('.vt-sub')?.querySelector('.vt-txt')?.classList.toggle('done', on);
      await todoTick(b.dataset.id, on); if (/^#\/t\//.test(location.hash)) return rerenderVisitKeep(); if (PS && /^#\/plan\//.test(location.hash)) return planRefresh(); return;
    }
    case 'doorTick': {
      const on = !b.classList.contains('on');
      b.classList.toggle('on', on); b.setAttribute('aria-checked', on); b.textContent = on ? '✓' : '';
      await doorTick(b.dataset.vid, b.dataset.id, on); if (/^#\/t\//.test(location.hash)) return rerenderVisitKeep(); if (PS && /^#\/plan\//.test(location.hash)) return planRefresh(); return;
    }
    case 'vtFold': { vtOpen.set(b.dataset.id, b.getAttribute('aria-expanded') !== 'true'); return rerenderVisitKeep(); }
    case 'pinTick': { if (b.classList.contains('on')) return; b.classList.add('on'); b.textContent = '✓'; return todoSetDone(b.dataset.id, true, b.dataset.gid); }
    case 'todoEdit': { closeJump(); const t = await db.get('aufgaben', b.dataset.id); return t && todoSheet(t.visitId, { id: t.id }); }
    case 'vTodoNew': { closeJump(); if (visit) await saveVisit(); return todoSheet(b.dataset.id || visit?.id); }
    case 'vAddTodo': closeJump(); return visit && todoSheet(visit.id, { gid: b.dataset.id });
    case 'tsSave': return tsSave(b);
    case 'tsTyp': { const g = b.parentElement; g.dataset.v = b.dataset.v; g.querySelectorAll('.chip').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); }); return; }
    case 'vAddWartung': { closeJump(); const g = await db.get('gates', b.dataset.id); if (!g || !visit) return; await addTodo(visit, { typ: 'wartung', gateId: g.id, pairId: pairForTodo(visit, { pairId: null }, g)?.id }); return rerenderVisitKeep(); }
    case 'vNewProto': { closeJump(); if (!visit) return; await saveVisit(); const rec = await newProtoFor(b.dataset.id, visit); return (location.hash = `#/p/${rec.id}/1`); }
    case 'dupInVisit': { closeJump(); if (visit) setCtx(b.dataset.id, visit.id); return duplicateItem(b.dataset.id); }
    case 'openVisit': if (visit) await saveVisit(); return (location.hash = `#/t/${b.dataset.id}`);
    case 'editVisit': return (location.hash = `#/t/${visit.id}/edit`);
    case 'toHome': return (location.hash = '#/');
    case 'navBack': { // ‹ im Termin: den Weg zurück, aber die eigene „Termin vorbereiten“-Seite überspringen
      closeJump(); if (visit && /^#\/t\//.test(location.hash)) await saveVisit();
      const cur = hParts(location.hash)[1]; let i = trail.length - 2;
      while (i >= 0 && hParts(trail[i].h)[0] === 't' && hParts(trail[i].h)[1] === cur) i--;
      if (i >= 0 && i < trail.length - 2) { trail = [...trail.slice(0, i + 1), trail[trail.length - 1]]; try { sessionStorage.setItem('trail', JSON.stringify(trail)); } catch {} }
      return (location.hash = i >= 0 ? trail[i].h : '#/');
    }
    case 'navClose': return navClose();
    case 'openItem': return openItem(await db.get('inspections', b.dataset.id));
    case 'editItem': await saveVisit(); return (location.hash = `#/p/${b.dataset.id}/0`);
    case 'menu': return openMenu(b.dataset.for, b.dataset.id);
    case 'setStand': return setStand(b.dataset.id, b.dataset.st);
    case 'sendVisit': return sendVisit(b.dataset.id);
    case 'backupAll': return backupAll(b.dataset.then);
    case 'wipeAsk': closeJump(); return wipeAsk();
    case 'wipeGo': return wipeGo();
    case 'confirmRestore': return confirmRestore();
    case 'cancelRestore': pendingRestore = null; return closeJump();
    case 'confirmReceive': return confirmReceive();
    case 'cancelReceive': pendingReceive = null; closeJump(); return snack(L('Abgelehnt. Auf diesem Gerät hat sich nichts geändert.', 'Rejected. Nothing changed on this device.'));
    case 'guideClose': { const r = guideReturn; guideReturn = null; if (r && !isGuide(r.hash)) { pendingY = r.y; return (location.hash = r.hash || '#/'); } return (location.hash = '#/'); }
    case 'guideToc': return openGuideToc(sheet);
    case 'zoomClose': return closeZoom();
    case 'guidePop': return openGuidePop(b.dataset.href);
    case 'inoteDel': {
      const key = b.dataset.key; saveINote(key, ''); openINotes.delete(key);
      const [st, id] = key.split(':'); const d = document.createElement('div'); d.innerHTML = noteSection(st, id, '');
      return b.closest('.inote-card').replaceWith(d.firstElementChild);
    }
    case 'lang': { const y = scrollY; if (insp) await saveNow(); setLang(LANG === 'en' ? 'de' : 'en'); await route(); return window.scrollTo(0, y); }
    case 'menuGo': { closeJump(); return (location.hash = b.dataset.href); }
    case 'askDel': {
      // Aufgabe einer Tür löschen: ihre Liste ist gerade offen (sonst sähe man die Aufgabe nicht) und bleibt es,
      // auch wenn danach nur noch eine Wartung übrig ist (die sonst von selbst zugeklappt wäre)
      if (b.dataset.kind === 'todo') { const t = await db.get('aufgaben', b.dataset.id); if (t?.gateId && !vtOpen.has(t.gateId)) vtOpen.set(t.gateId, true); }
      if (b.dataset.quick) { const p = await deletePlan(b.dataset.kind || 'inspection', b.dataset.id); await runDelete(p); const y = scrollY; await rerenderAfterDelete(p); return window.scrollTo(0, y); }
      return askDelete(b.dataset.kind, b.dataset.id);
    }
    case 'confirmDel': { closeJump(); const p = pendingDelete; pendingDelete = null; await runDelete(p); buzz([20, 40, 20]); await rerenderAfterDelete(p); return setTimeout(() => snack('Gelöscht.'), 250); }
    case 'cancelDel': pendingDelete = null; mg = null; pendingConv = null; return closeJump();
    case 'fileDel': return askFileDel(b.dataset.key, b.dataset.id);
    case 'fileDelYes': closeJump(); return delFile(b.dataset.key, b.dataset.id);
    case 'mergeSite': return openMerge('site', b.dataset.id);
    case 'mergeCustomer': return openMerge('customer', b.dataset.id);
    case 'mgPick': return mgPick(b.dataset.id);
    case 'mgBack': return mg && openMerge(mg.kind, mg.a);
    case 'mgKeep': { if (!mg) return; const was = mg.keep; mg.keep = b.dataset.v; mg.diffs.forEach(f => { if (mg.picks[f.key] === was) mg.picks[f.key] = mg.keep; }); return drawMergeSheet(); }
    case 'mgField': if (!mg) return; mg.picks[b.dataset.k] = b.dataset.v; return drawMergeSheet();
    case 'mgGo': return mg && mgGo();
    case 'pickSite': return pickSite(b.dataset.id);
    case 'pickCustomer': return pickCustomer(b.dataset.id);
    case 'addKnownGate': {
      await saveVisit();
      const g = await db.get('gates', b.dataset.id); if (!g) return;
      let p = editPair(visit);
      // Tür eines anderen Kunden an diesem Objekt: in das passende Paar, sonst ein neues Paar anlegen
      if (g.customerId && g.customerId !== p.customerId) {
        p = visit.pairs.find(x => x.siteId === g.siteId && x.customerId === g.customerId);
        if (!p) {
          const c = await db.get('customers', g.customerId) || {}, st = await db.get('sites', g.siteId) || {};
          p = { id: uid(), customerId: g.customerId, siteId: g.siteId, kunde: strip(c), objekt: strip(st), kPicked: c.name || '' };
          visit.pairs.push(p); await saveVisit();
          setTimeout(() => snack(`${L('Neues Paar im Termin', 'New pair in the appointment')}: ${pairLabel(p)}`), 200);
        }
      }
      await addGateToVisit(g.id, undefined, p); buzz(); return renderVisitEdit();
    }
    case 'filterPair': { ensurePairs(visit); visit.filter = b.dataset.id; if (b.dataset.id !== 'all') { visit.lastPair = visit.editPair = b.dataset.id; } await saveVisit(); return renderVisit(); }
    case 'pairEntOpen': await saveVisit(); return (location.hash = b.dataset.href);
    case 'pairEntDel': return pairEntDel(b.dataset.g);
    case 'pairEntNew': return pairEntNew(b.dataset.g, b.dataset.q);
    case 'editPairSel': { await saveVisit(); visit.editPair = visit.filter = visit.lastPair = b.dataset.id; await saveVisit(); return renderVisitEdit(); }
    case 'addPair': {
      closeJump();
      if (!visit || visit.id !== (b.dataset.id || visit.id)) visit = await db.get('visits', b.dataset.id);
      if (!visit) return;
      ensurePairs(visit); await saveVisit();
      const p = { id: uid(), customerId: uid(), siteId: uid(), kunde: {}, objekt: {} };
      visit.pairs.push(p); visit.editPair = visit.filter = visit.lastPair = p.id;
      await saveVisit();
      if (!/\/edit$/.test(location.hash)) { location.hash = `#/t/${visit.id}/edit`; return; }
      await renderVisitEdit(); document.querySelector('input[data-suggest="objekt"]')?.focus(); return;
    }
    case 'addNewGateIn': { closeJump(); const p = pairById(visit, b.dataset.pair); visit.lastPair = p.id; await saveVisit(); const r = await addGateToVisit(null, b.dataset.kind || 'tor', p); focusNr = true; return (location.hash = `#/d/${r.id}`); }
    case 'addAllKnown': {
      await saveVisit();
      await addDoorsOfPair(visit, editPair(visit));
      buzz(); return renderVisitEdit();
    }
    case 'addNewGate': {
      ensurePairs(visit); await saveVisit();
      const p = pairForNew(visit, /\/edit$/.test(location.hash));
      if (!p) return askPairFor(b.dataset.kind || 'tor');
      const r = await addGateToVisit(null, b.dataset.kind || 'tor', p); focusNr = true; return (location.hash = `#/d/${r.id}`);
    }
    case 'openSite': closeJump(); return (location.hash = `#/o/${b.dataset.id}`);
    case 'kundeDoors': settings.set('doorFilter', { ...DF0, kunde: b.dataset.id, group: 'objekt' }); return (location.hash = '#/tueren');
    case 'newKunde': { const c = { id: uid(), name: '' }; await db.put('customers', c); return (location.hash = `#/k/${c.id}`); }
    case 'newSiteFor': { const st = { id: uid(), customerId: b.dataset.id || null, ...(b.dataset.id ? { kundenIds: [b.dataset.id] } : {}) }; await db.put('sites', st); return (location.hash = `#/o/${st.id}`); }
    case 'siteKundeAdd': await ckChain; curSite = await db.get('sites', b.dataset.id); return openKundePicker('site');
    case 'siteKundeDel': {
      await ckChain; const st = await db.get('sites', doorScope); if (!st) return;
      st.kundenIds = (st.kundenIds || []).filter(k => k !== b.dataset.id);
      if (st.customerId === b.dataset.id) st.customerId = st.kundenIds[0] || null;
      await db.put('sites', st); return renderObjekt(st.id);
    }
    case 'openDoor': closeJump(); return (location.hash = `#/d/${b.dataset.id}`);
    case 'siteVisit': return siteVisitAsk(b.dataset.id);
    case 'siteVisitGo': closeJump(); return siteVisitGo(b.dataset.site, b.dataset.id);
    case 'newDoorAsk': return newDoorAsk(b.dataset.kind);
    case 'newDoorGo': return newDoorGo(b.dataset.kind);
    case 'editSite': return editSite(b.dataset.id);
    case 'fltReset': setDF({ ...DF0, group: getDF().group }); selDoors = new Set(); return rerenderDL();
    case 'visitForGate': await flushReg(); return newVisitForGate(b.dataset.id);
    case 'signAllAsk': if (visit) await saveVisit(); return signAllAsk(b.dataset.id);
    case 'signAll': return signAll(b.dataset.id);
    case 'moveDoorsAsk': await flushReg(); return openKundePicker('doors', b.dataset.id ? [b.dataset.id] : [...selDoors]);
    case 'selClear': selSet().clear(); document.querySelectorAll('input[data-sel], input[data-seli]').forEach(x => { x.checked = false; }); return updSelBar();
    case 'selAll': return selAllToggle(true);
    case 'selMode': selMode = !selMode; if (!selMode) selItems = new Set(); return renderVisit();
    case 'bulkOpen': await flushReg(); return bulkOpen();
    case 'bulkTodo': return bulkTodoSheet();
    case 'btTyp': { const g = b.parentElement; g.dataset.v = b.dataset.v; g.querySelectorAll('.chip').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); }); return btUpd(); }
    case 'btSave': return btSave();
    case 'bulkDel': await flushReg(); return selDoors.size ? askDelete('gates', [...selDoors]) : null;
    case 'xiKind': if (XI && XI.kind !== b.dataset.v) { XI.kind = b.dataset.v; XI.choice = {}; xiApplyMem(); } return xiRedraw();
    case 'xiMark': { const r = +b.dataset.r; if (e.shiftKey && XI.last != null) { const vis = xiVisRows(), i = vis.indexOf(XI.last), j = vis.indexOf(r); if (i >= 0 && j >= 0) vis.slice(Math.min(i, j), Math.max(i, j) + 1).forEach(x => XI.mark.add(x)); } else XI.mark.has(r) ? XI.mark.delete(r) : XI.mark.add(r); XI.last = r; return xiRedraw(); }
    case 'xiDelRows': XI.mark.forEach(r => XI.delR.add(r)); XI.mark = new Set(); XI.last = null; return xiRedraw();
    case 'xiDelCol': XI.delC.add(+b.dataset.c); delete XI.map[b.dataset.c]; return xiRedraw();
    case 'xiRestore': XI.delR = new Set(); XI.delC = new Set(); return xiRedraw();
    case 'xiStep': XI.step = +b.dataset.v; window.scrollTo(0, 0); return renderImport(XI.sid);
    case 'xiChoice': XI.choice[b.dataset.r] = b.dataset.v; return xiRedraw();
    case 'xiChoiceAll': { const B = await xiBuild(); B.rows.filter(x => x.g).forEach(x => { XI.choice[x.r] = b.dataset.v; }); return xiRedraw(); }
    case 'xiGo': b.disabled = true; return xiGo();
    case 'beField': return bulkField(b.dataset.k);
    case 'beBack': return bulkDraw();
    case 'bePick': { const x = document.getElementById('beVal'); if (x) { x.value = b.dataset.v; x.focus(); } document.querySelectorAll('.be-opt').forEach(c => c.classList.toggle('on', c === b)); return; }
    case 'beApply': return bulkApply(document.getElementById('beVal')?.value ?? document.querySelector('.be-opt.on')?.dataset.v ?? null);
    case 'beClear': return bulkApply('');
    case 'beWp': document.querySelectorAll('.be-opt').forEach(c => c.classList.toggle('on', c === b)); return document.getElementById('beWpG')?.classList.toggle('hidden', b.dataset.v !== 'nein');
    case 'beWpG': { const x = document.getElementById('beWpGrund'); if (x) x.value = b.dataset.v; return; }
    case 'beApplyWp': return bulkApply(document.querySelector('.be-opt.on')?.dataset.v ?? null);
    case 'beKunde': { const ids = BE.gids; closeJump(); return openKundePicker('doors', ids); }
    case 'kpPick': return kpApply(b.dataset.id);
    case 'kpNew': { const name = document.getElementById('kpSearch')?.value.trim(); if (!name) return; const c = { id: uid(), name }; await db.put('customers', c); return kpApply(c.id); }
    case 'editKunde': return editKunde(b.dataset.id);
    case 'grpToggle': {
      const k = 'h.' + b.dataset.g, on = insp.secOn?.[k] !== false;
      insp.secOn = { ...(insp.secOn || defaultSecOn(tpl)), [k]: !on };
      buzz(15); await saveNow(); syncSecOn(); return renderStepKeepScroll();
    }
    case 'gdToggle': {
      const k = 'h.' + b.dataset.g;
      curDoor.secOn = { ...(curDoor.secOn || {}), [k]: curDoor.secOn?.[k] === false };
      buzz(15); await saveGate(curDoor); const y = scrollY; await renderDoor(curDoor.id); return window.scrollTo(0, y);
    }
    case 'wpSet': { buzz(15); const y = scrollY; const g = curDoor?.id === b.dataset.id ? curDoor : await db.get('gates', b.dataset.id); await wpChange(b.dataset.id, b.dataset.v === 'ja', g?.wpGrund); return window.scrollTo(0, y); }
    case 'wpGrund': { const y = scrollY; await wpChange(b.dataset.id, false, b.dataset.v); return window.scrollTo(0, y); }
    case 'gdchoice': {
      const [g, k] = b.dataset.h.split('.'), grp = (curDoor.data ||= {})[g] ||= {};
      grp[k] = grp[k] === b.dataset.v ? '' : b.dataset.v;
      buzz(); await logDoorEdit(b.dataset.h); const y = scrollY; await renderDoor(curDoor.id); return window.scrollTo(0, y);
    }
    case 'printVisit': return (location.hash = `#/druck-t/${visit.id}${visit.pairs?.length > 1 && visit.filter !== 'all' ? '/' + visit.filter : ''}`);
    case 'nextInVisit': return nextInVisit();
    case 'print': await saveNow(); return (location.hash = `#/druck/${insp.id}`);
    case 'printBack': return (location.hash = b.dataset.href || '#/');
    case 'doPrint': return window.print();
    case 'dupGate': { closeJump(); return duplicateGate(b.dataset.id); }
    case 'convertAsk': return askConvert(b.dataset.id);
    case 'convGo': return convertGo();
    case 'duplicate': { closeJump(); if (insp) await saveNow(); return duplicateItem(b.dataset.id); }
  }
});

document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'homeSearch') { homeQuery = t.value; return rerenderKeepFocus(t.id, renderHome); }
  if (t.id === 'visitSearch') { setVisitQ(t.value); return rerenderKeepFocus(t.id, renderVisit); }
  if (t.id === 'regSearch') { setRegQ(t.value); return rerenderKeepFocus(t.id, rerenderDL); }
  if (t.id === 'kSearch') { kQuery = t.value; return rerenderKeepFocus(t.id, renderKunden); }
  if (t.id === 'oSearch') { oQuery = t.value; return rerenderKeepFocus(t.id, renderObjekte); }
  if (t.id === 'kpSearch') return drawKp(t.value);
  if (t.id === 'mgSearch') return drawMg(t.value);
  if (t.id === 'pvFindIn' && PS) { PS.fq = t.value; PS.fIdx = 0; return drawFind(); }
  if (t.id === 'pvSrchIn' && PS) { planSq = t.value; PS.sIdx = 0; return drawSrch(); }
  if (t.dataset.inote) return saveINote(t.dataset.inote, t.value);
  if (t.dataset.filenote) return saveFileNote(t.dataset.filenote, t.value);
  if (t.dataset.flname) { const [sid, fid] = t.dataset.flname.split(':'), val = t.value; flChain = flChain.then(async () => { const st = await db.get('sites', sid); const f = st?.etagen?.find(x => x.id === fid); if (f && val.trim()) { f.name = val.trim(); await db.put('sites', st); } }); return; }
  if (t.dataset.sel || t.dataset.seli) return selPick(t);
  if (t.dataset.selall) return selAllToggle(t.checked);
  if ((t.dataset.os === 'name' || t.dataset.os === 'strasse' || t.dataset.ck === 'name') && document.getElementById('scrT')) { const f = t.closest('.grid'); const v = t.dataset.ck ? t.value : (f.querySelector('[data-os="name"]')?.value || f.querySelector('[data-os="strasse"]')?.value); document.getElementById('scrT').textContent = v || (t.dataset.ck ? 'Neuer Kunde' : 'Neues Objekt'); }
  if (t.dataset.os) { const id = t.dataset.sid, k = t.dataset.os, val = t.value; ckChain = ckChain.then(async () => { const x = await db.get('sites', id); if (x) { x[k] = val; await db.put('sites', x); if (STAMM.objekt.includes(k)) await stammToProtos({ siteId: id }); } }); return; }
  if (t.id === 'ndSite') document.getElementById('ndSiteNew').classList.toggle('hidden', !!t.value);
  if (t.id === 'ndKunde') document.getElementById('ndKundeNew').classList.toggle('hidden', !!t.value);
  if (t.dataset.gd && curDoor) { const [g, k] = t.dataset.gd.split('.'); ((curDoor.data ||= {})[g] ||= {})[k] = t.value; clearTimeout(doorTimer); doorTimer = setTimeout(() => { doorTimer = null; saveGate(curDoor); }, 400); return; }
  if (t.dataset.ck) { const id = t.dataset.cid, k = t.dataset.ck, val = t.value; ckChain = ckChain.then(async () => { const c = await db.get('customers', id); if (c) { c[k] = val; await db.put('customers', c); if (STAMM.kunde.includes(k)) await stammToProtos({ customerId: id }); } }); return; }
  if (!insp && visit && t.dataset.vh) { const [g, k] = t.dataset.vh.split('.'); const P = editPair(ensurePairs(visit)); (P[g] ||= {})[k] = t.value; if (g === 'kunde' && k === 'name') kunTyped.add(P.id); refreshPairChip(); return saveVisitSoon(); }
  if (!insp && visit && t.dataset.vf) { if (t.dataset.vf === 'datum' && visitDatum0 == null) visitDatum0 = visit.datum || ''; visit[t.dataset.vf] = t.value; return saveVisitSoon(); }
  if (!insp) return;
  if (t.dataset.h) {
    const [g, k] = t.dataset.h.split('.'); (insp.header[g] ||= {})[k] = t.value;
    if (g === tpl.unit.group && k === tpl.unit.nr) { clearTimeout(dupTimer); dupTimer = setTimeout(checkDupes, 350); }
    updChgNote(g, k);
    { // Titel oben (und am PC links) mitführen, die Seite wird nicht neu aufgebaut
      const u = unitOf(insp), bt = document.querySelector('.bar .bar-title .t-main'), nt = document.querySelector('.dn-title .dn-h');
      if (bt) bt.innerHTML = unitHead(u);
      if (nt) nt.innerHTML = unitHead(u);
    }
    return saveSoon();
  }
  if (t.dataset.vlname && insp.vorlage) {
    insp.name = t.value;
    const bt = document.querySelector('.bar .bar-title .t-main'), nt = document.querySelector('.dn-title .dn-h');
    for (const el of [bt, nt]) if (el) el.innerHTML = `<b class="${insp.name ? 'notr' : ''}">${esc(insp.name || 'Vorlage ohne Namen')}</b>`;
    return saveSoon();
  }
  if (t.dataset.note) { (insp.answers[t.dataset.note] ||= {}).note = t.value; return saveSoon(); }
  if (t.dataset.x) { (insp.answers[t.dataset.x] ||= {}).x = t.value; return saveSoon(); }
  if (t.dataset.f) {
    insp[t.dataset.f] = t.type === 'checkbox' ? t.checked : t.value;
    if (t.dataset.f === 'datum') document.querySelectorAll('input[data-f="datum"]').forEach(x => { if (x !== t) x.value = t.value; }); // Datum steht oben und im Abschluss
    return saveSoon();
  }
  if (t.dataset.sigName) { insp.sig[t.dataset.sigName].name = t.value; if (t.dataset.sigName === 'an') rememberTech(); return saveSoon(); }
  if (t.id === 'rememberSig') return rememberTech();
  if ('sigAbsent' in t.dataset) { insp.sig.ag.absent = t.checked; saveNow(); return renderFinish(); }
  if ('sigPaper' in t.dataset) {
    insp.sig.ag.paper = t.checked; if (t.checked) insp.sig.ag.absent = false;
    return (async () => { await saveNow(); renderFinish(); })();
  }
});
let ckChain = Promise.resolve();
document.addEventListener('change', (e) => {
  if (e.target.matches?.('select[data-pvvisit]')) return planSetVid(e.target.value);
  if (e.target.matches?.('select[data-pvov]')) return ovShow(e.target.value);
  if (e.target.matches?.('select[data-pvfk]') && PS) { PS.pfAdd = e.target.value; drawList(); return document.querySelector('#pvList [data-pvfv]')?.focus(); }
  if (e.target.matches?.('select[data-pvfv]') && PS) {
    const fs = pfList(), k = PS.pfAdd, i = fs.findIndex(f => f.k === k);
    if (i >= 0) fs[i].v = e.target.value; else fs.push({ k, v: e.target.value });
    PS.pfAdd = null; drawList(); return layoutPins();
  }
  if (e.target.dataset?.gd) logDoorEdit(e.target.dataset.gd);
  if (e.target.matches?.('input[data-pnowp]')) { settings.set('printNoWp', e.target.checked); return route(); }
  if (e.target.dataset?.wpgrund) { const y = scrollY; wpChange(e.target.dataset.wpgrund, false, e.target.value).then(() => window.scrollTo(0, y)); }
  // Kurzschreibweise (z. B. 010324) erst ausschreiben, dann „letztes Mal“ und Termin-Datum nachziehen
  if (e.target.matches?.('input[data-date]')) dateFix(e.target);
  if (!insp && visit && e.target.dataset?.vf === 'datum') saveVisit().then(syncVisitDatum);
  if (insp && e.target.dataset?.f === 'datum') onInspDatum();
  if (insp && e.target.dataset?.hsel) {
    const [g, k] = e.target.dataset.hsel.split('.'), v = e.target.value;
    if (v === '__new') { e.target.value = insp.header[g]?.[k] || ''; return askNewEtage(insp.siteId, '', e.target.dataset.hsel); }
    (insp.header[g] ||= {})[k] = v; buzz(); saveNow(); return renderStepKeepScroll();
  }
  if (e.target.dataset?.etage) {
    const gid = e.target.dataset.etage, v = e.target.value;
    if (v === '__new') { e.target.value = (insp ? ctxEtage : curDoor?.etageId) || ''; const sid = insp ? insp.siteId : curDoor?.siteId; return askNewEtage(sid, gid); }
    return setDoorEtage(gid, v).then(() => { buzz(); if (!insp) { const y = scrollY; renderDoor(gid).then(() => window.scrollTo(0, y)); } });
  }
  if (e.target.dataset?.xlsx) { const f = e.target.files[0]; e.target.value = ''; return xiOpen(e.target.dataset.xlsx, f); }
  if (XI && e.target.dataset?.xicol !== undefined) { const c = e.target.dataset.xicol; XI.map[c] = e.target.value; if (!e.target.value) delete XI.map[c]; xiRemember(c, e.target.value); return xiRedraw(); }
  if (XI && e.target.dataset?.xi) {
    const k = e.target.dataset.xi;
    if (k === 'sheet') { XI.si = +e.target.value; xiReset(); }
    if (k === 'kunde') XI.kunde = e.target.value;
    if (k === 'head') { XI.head = e.target.checked; xiApplyMem(); }
    return xiRedraw();
  }
  if (e.target.dataset?.flt !== undefined) { const F = getDF(); F[e.target.dataset.flt] = e.target.value; if (e.target.dataset.flt === 'site') { F.kunde = ''; F.etage = ''; } setDF(F); selDoors = new Set(); return rerenderDL(); }
  if (e.target.id === 'ndSite' || e.target.id === 'ndKunde') e.target.dispatchEvent(new Event('input', { bubbles: true }));
  if (e.target.dataset?.vcol) { const k = e.target.dataset.vcol, h = getVColsHidden().filter(x => x !== k); if (!e.target.checked) h.push(k); settings.set('visitColsHidden', h); vColPickOpen = true; return renderVisit(); }
  if (e.target.dataset?.vgroup !== undefined) { settings.set('visitGroup', e.target.value); return renderVisit(); }
  if (e.target.dataset?.sortSel !== undefined) { settings.set('visitSort', { k: e.target.value, d: 1 }); return renderVisit(); }
  if (e.target.dataset?.planup) return planUpload(e.target);
  if (e.target.dataset?.ovup) return ovUpload(e.target);
  if (e.target.dataset?.pdfpg) return pdfSet(e.target.dataset.pdfpg, e.target.value);
  const f = e.target.dataset?.photoFor;
  if (f && e.target.files?.[0]) { addPhoto(f, e.target.files[0]); e.target.value = ''; return; }
  if (e.target.type === 'checkbox') e.target.dispatchEvent(new Event('input', { bubbles: true })); });

// Esc schließt offene Fenster (Bild, Blatt, Handbuch). Sonst keine eigenen Tastenkürzel.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  const typing = t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable;
  if (closeZoom()) { e.preventDefault(); return; }
  if (document.getElementById('sheet').classList.contains('show')) { e.preventDefault(); return closeJump(); }
  if (!typing && isGuide(location.hash)) { e.preventDefault(); return document.querySelector('[data-act=guideClose]')?.click(); }
});

// Enter springt ins nächste Feld (schnelles Tippen mit Handschuh)
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
  e.preventDefault();
  const inputs = [...document.querySelectorAll('main input.field')];
  const i = inputs.indexOf(e.target);
  if (inputs[i + 1]) inputs[i + 1].focus(); else e.target.blur();
});

// ---------- Sprache von überall umschalten ----------
// Jede Kopfzeile bekommt den DE/EN-Knopf (am PC hat die linke Leiste ihn schon, außer beim Plan im Vollbild).
function addLangBtns() {
  const sel = DESK ? 'header.pv-top' : 'header.bar, header.pv-top';
  document.querySelectorAll(sel).forEach(h => {
    if (h.querySelector('[data-act=lang]')) return;
    const b = document.createElement('button');
    b.className = h.matches('.pv-top') ? 'pv-b lang-btn' : 'icon-btn lang-btn';
    b.dataset.act = 'lang'; b.setAttribute('aria-label', 'Sprache'); b.title = 'Sprache / Language';
    b.textContent = LANG === 'en' ? 'DE' : 'EN';
    const more = [...h.children].reverse().find(x => /⋯/.test(x.textContent || ''));
    more ? h.insertBefore(b, more) : h.appendChild(b);
  });
}
new MutationObserver(addLangBtns).observe($app, { childList: true, subtree: true });

// ---------- Laptop / PC: eigene Oberfläche ----------
// Links eine feste Leiste (Termine bzw. Abschnitte der Prüfung), rechts Werkzeugleiste + dichte Tabellen.
const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
const progBar = (a, b) => `<span class="dk-prog"><span style="width:${pct(a, b)}%"></span></span>`;
const hasDefects = (i) => Object.values(i.answers || {}).some(a => a.s === 'b');
const defectCount = (i) => Object.values(i.answers || {}).filter(a => a.s === 'b').length;

async function renderNav() {
  const nav = document.getElementById('dknav');
  const h = location.hash;
  if (insp && tpl && /^#\/p\//.test(h)) {
    const u = unitOf(insp);
    if (viewMode) { nav.innerHTML = `<button class="dn-back" data-act="menuGo" data-href="${esc(viewBack)}">‹ Zurück</button><div class="dn-title"><span class="dn-h">${unitHead(u)}</span><span>${esc(u.noun)} · ${esc(inspTitle(insp))}</span></div><button class="tb-btn primary dn-edit" data-act="viewEdit">✎ Bearbeiten</button><div class="dn-foot"><a class="tb-btn sm" href="#/handbuch">📖 Handbuch</a><button class="tb-btn sm" data-act="lang">${LANG === 'en' ? 'DE' : 'EN'}</button></div>`; return; }
    nav.innerHTML = `
      <button class="dn-back" data-act="home">‹ ${/^#\/plan\//.test(protoFrom) ? 'Zum Plan' : /^#\/t\//.test(protoFrom) || (!protoFrom && ctxVid()) ? 'Zum Termin' : protoFrom || insp.gateId ? 'Zurück' : 'Übersicht'}</button>
      <div class="dn-title">${insp.vorlage ? `<span class="dn-h"><b>${esc(insp.name || 'Vorlage ohne Namen')}</b></span><span>${esc(L(`Vorlage · ${kindNoun(insp.templateId)}`, `Preset · ${T(kindNoun(insp.templateId))}`))}</span>` : `<span class="dn-h">${unitHead(u)}</span><span>${esc(u.noun)} · ${esc(inspTitle(insp))}</span>`}</div>
      ${sideSteps()}
      <div class="dn-foot"><a class="tb-btn sm" href="#/handbuch" title="Feldhandbuch">📖 Handbuch</a><button class="tb-btn sm" data-act="lang" title="Sprache">${LANG === 'en' ? 'DE' : 'EN'}</button></div>`;
    return;
  }
  const { infos: info } = await visitInfos();
  const isDone = (x) => x.n && x.d === x.n;
  const open = info.filter(x => !isDone(x)).sort((a, b) => dateKey(a.v.datum).localeCompare(dateKey(b.v.datum)));
  const done = info.filter(isDone).sort((a, b) => dateKey(b.v.datum).localeCompare(dateKey(a.v.datum))).slice(0, 12);
  const curV = (h.match(/^#\/t\/([^/]+)/) || [])[1];
  const vrow = ({ v, n, d }) => `<a class="dn-v ${v.id === curV ? 'on' : ''}" href="#/t/${v.id}">
      <span class="dn-t">${esc(visitTitle(v))}</span>
      <span class="dn-s">${esc(v.datum || '')}${visitKunden(v) ? ' · ' + esc(visitKunden(v)) : ''}</span>
      <span class="dn-n">${d}/${n}</span></a>`;
  const home = !h || h === '#/' || h === '#';
  nav.innerHTML = `
    <div class="dn-brand"><img src="icon.svg" alt=""> Prüfprotokolle</div>
    <a class="dn-item ${home ? 'on' : ''}" href="#/">▤ Termine</a>
    <a class="dn-item ${/^#\/k(\/|$)/.test(h) ? 'on' : ''}" href="#/k">👤 Kunden</a>
    <a class="dn-item ${/^#\/o(\/|$)/.test(h) ? 'on' : ''}" href="#/o">🏢 Objekte</a>
    <a class="dn-item ${/^#\/(tueren|d\/)/.test(h) ? 'on' : ''}" href="#/tueren">🚪 Türen und Tore</a>
    <a class="dn-item ${/^#\/vorlagen/.test(h) ? 'on' : ''}" href="#/vorlagen">📋 Vorlagen</a>
    <div class="dn-h"><span>Offene Termine</span><button class="dn-add" data-act="newVisit" title="Neuer Termin">＋</button></div>
    ${open.map(vrow).join('') || '<p class="dn-empty">Keine offenen Termine</p>'}
    ${done.length ? `<div class="dn-h"><span>Erledigt</span></div>${done.map(vrow).join('')}` : ''}
    <div class="dn-foot">
      <a class="tb-btn sm ${isGuide(h) ? 'on' : ''}" href="#/handbuch" title="Feldhandbuch">📖 Handbuch</a>
      <button class="tb-btn sm" data-act="lang" title="Sprache">${LANG === 'en' ? 'DE' : 'EN'}</button>
      <button class="tb-btn sm" data-act="theme" title="Darstellung">${{ auto: '<small>Auto</small>', hell: '☀︎', sonne: '◐', dunkel: '☾' }[settings.get('theme', 'auto')]}</button>
      <button class="tb-btn sm" data-act="size" title="Schriftgröße">A<small>A</small></button>
    </div>`;
}

function renderHomeDesk({ open, done, single, resume, all, visits }) {
  const sr = homeQuery.trim() ? searchResults(all, visits, homeQuery) : null;
  const vtr = ({ v, n, d, def: m, tore, tueren }) => {
    const today = dateKey(v.datum) === dateKey(todayDE());
    return `<tr class="dt-click" data-act="openVisit" data-id="${v.id}">
      <td class="nw">${today ? '<b class="today">Heute</b>' : esc(v.datum || '–')}</td>
      <td><b>${esc(visitTitle(v))}</b></td>
      <td>${esc(visitKunden(v))}</td>
      <td class="num">${tore || ''}</td>
      <td class="num">${tueren || ''}</td>
      <td class="nw">${progBar(d, n)} <span class="muted">${d}/${n}</span></td>
      <td class="num">${m ? `${m}` : ''}</td>
      <td class="acts"><button class="ib" data-act="sendVisit" data-id="${v.id}" title="Termin senden">📤</button><button class="ib" data-act="menu" data-for="visit" data-id="${v.id}" title="Mehr">⋯</button></td></tr>`;
  };
  const head = `<thead><tr><th>Datum</th><th>Objekt</th><th>Kunde</th><th class="num">Tore</th><th class="num">Türen</th><th>Fortschritt</th><th class="num">Mängel</th><th class="acts"></th></tr></thead>`;
  $app.innerHTML = `
    <header class="bar dk-tb">
      <div class="bar-title">Übersicht</div>
      <button class="tb-btn primary" data-act="newVisit">＋ Neuer Termin</button>
      <label class="tb-btn">⇅ Termin empfangen<input type="file" accept=".json,application/json" data-import hidden></label>
      <button class="tb-btn${backupDue(all.length + visits.length > 0) ? ' due' : ''}" data-act="backupAll" title="${esc(backupLast())}">💾 Alles sichern</button>
      ${all.length ? searchBox('homeSearch', homeQuery, 'Tür suchen: Tür-Nr., Standort, Objekt …') : ''}
    </header>
    <main class="dk-page">
      ${sr ? `<section class="dk-panel"><h2>Treffer <span class="muted">${sr.hits.length}</span></h2>${sr.hits.length ? `<table class="dt">
        <thead><tr><th>Nr.</th><th>Tor / Tür</th><th>Standort / Lage</th><th>Typ</th><th>Objekt</th><th>Kunde</th><th>Termin</th><th>Status</th></tr></thead><tbody>
        ${sr.hits.map(i => { const u = unitOf(i), v = sr.vOf(i), [cls, label] = itemState(i); return `<tr class="dt-click" data-act="open" data-id="${i.id}">
          <td><b>${esc(u.nr || '')}</b></td><td><span class="kind-tag ${kindOf(i)}">${esc(u.noun)}</span></td><td><b>${esc(u.standort || '–')}</b></td><td>${esc(u.typ || '')}</td>
          <td>${esc(inspTitle(i))}</td><td>${esc(i.header?.kunde?.name || '')}</td><td class="nw">${esc(v?.datum || i.datum || '')}</td>
          <td><span class="pill ${cls === 'maengel' ? 'red' : cls === 'fertig' ? 'green' : cls === 'arbeit' ? 'attn' : ''}">${esc(label)}</span></td></tr>`; }).join('')}</tbody></table>` : '<p class="dk-empty">Nichts gefunden.</p>'}</section>` : `
      ${resume ? `<button class="dk-resume" data-act="open" data-id="${resume.id}"><span class="eyebrow">Weitermachen</span> <b>${esc(unitOf(resume).standort || inspTitle(resume))}</b> <span class="muted">${esc(inspTitle(resume))}</span> <span class="link-ish">Öffnen ›</span></button>` : ''}
      <section class="dk-panel">
        <h2>Offene Termine <span class="muted">${open.length}</span></h2>
        ${open.length ? `<table class="dt">${head}<tbody>${open.map(vtr).join('')}</tbody></table>` : '<p class="dk-empty">Keine offenen Termine. Mit „＋ Neuer Termin“ anlegen oder eine Datei vom Handy empfangen (auch per Ziehen ins Fenster).</p>'}
      </section>
      ${done.length ? `<section class="dk-panel"><h2>Erledigt <span class="muted">${done.length}</span></h2><table class="dt">${head}<tbody>${done.slice(0, 50).map(vtr).join('')}</tbody></table></section>` : ''}
      ${single.length ? `<section class="dk-panel"><h2>Einzelne Prüfungen <span class="muted">${single.length}</span></h2><table class="dt">
        <thead><tr><th>Datum</th><th>Art</th><th>Standort</th><th>Objekt</th><th>Status</th><th class="acts"></th></tr></thead><tbody>
        ${single.slice(0, 50).map(i => { const u = unitOf(i); const m = defectCount(i); return `<tr class="dt-click" data-act="open" data-id="${i.id}">
          <td class="nw">${esc(i.datum || '')}</td><td>${esc(u.noun)}</td><td><b>${esc(u.standort || '–')}</b></td><td>${esc(inspTitle(i))}</td>
          <td>${protoPill(i)}</td>
          <td class="acts"><button class="ib" data-act="menu" data-for="item" data-id="${i.id}" title="Mehr">⋯</button></td></tr>`; }).join('')}
        </tbody></table></section>` : ''}
      ${backupCard(all.length + visits.length > 0)}`}
    </main>`;
}

async function renderVisitDesk() {
  const seq = ++visitSeq;
  const v = ensurePairs(visit), V = await visitView(v), { doors, loose, one, multi, showAll } = V;
  const colW = settings.get('colW2', {}) || {};
  const dups = dupSet(V.R.doors), q = visitQuery.trim(), C = await groupCtx();
  const sorted = (list) => { const r = sortItems(q ? list.filter(i => matchScore(i, q) > 0) : list, v); return q ? r.sort((a, b) => matchScore(b[0], q) - matchScore(a[0], q)) : r; };
  const tr = (r, n) => {
    const hasWcb = cols.some(([k]) => k === 'wartung'); // ✓-Spalte sichtbar: dort klappt der Zähler die Aufgaben auf
    const [cls] = rowState(r), [pc, pl] = protoLabel(r.proto), w = r.wartung;
    const u = unitOf(r), h = r.header || {}, g = h.tor || h.grund || {};
    const m = r.proto ? defectCount(r.proto) : 0;
    const pins = (r.gate.todos || []).filter(t => !t.done);
    const subs = pins.map(t => pinLine(r.id, t)).join(''), G = r.group;
    const td = {
      nr0: () => `<td class="num muted">${n}</td>`,
      kind: () => `<td><span class="kind-tag ${TEMPLATES[r.templateId]?.kind}">${esc(u.noun)}</span></td>`,
      standort: () => `<td><b>${esc(u.standort || '–')}</b>${G && !hasWcb ? ` ${foldBtn(r)}` : ''}${G ? whenTag(r.doorDone, r.doorDoneAt) : r.todos.length === 1 ? whenTag(r.todos[0].done, r.todos[0].doneAt) : ''}${dups.has(r.id) ? ' ' + dupPill : ''}${noWp(r.gate) ? ' ' + wpPill(r.gate) : ''}</td>`,
      nr: () => `<td>${esc(u.nr || '')}</td>`,
      typ: () => `<td>${esc(u.typ || '')}</td>`,
      hersteller: () => `<td>${esc(g.hersteller || '')}</td>`,
      bj: () => `<td class="num">${esc(g.bj || '')}</td>`,
      pair: () => `<td class="muted">${esc(pairLabel(pairById(v, r.pairId) || {}))}</td>`,
      status: () => `<td>${w && !(G && tasksOpen(r)) ? `<span class="pill ${pc}">${esc(pl)}</span>` : G ? '' : '<span class="muted">–</span>'}</td>`,
      wartung: () => `<td class="wcb">${G ? doorCb(r, u, v.id, true) : w ? cbBtn(w.done, 'todoTick', `data-id="${w.id}"`, L(`Wartung ${u.standort || u.noun} erledigt`, `Maintenance ${u.standort || lc(u.noun)} done`), w.doneAt) : ''}</td>`,
      maengel: () => `<td class="num">${m ? `${m}` : ''}</td>`,
      weitere: () => `<td class="vt-subs">${subs}</td>`,
    };
    return `<tr class="dt-click st-${cls}" data-act="rowOpen" data-id="${r.id}" data-link="#/d/${r.id}">
      <td class="cb"><input type="checkbox" class="sel-in" data-seli="${r.id}" ${selItems.has(r.id) ? 'checked' : ''} aria-label="Auswählen"></td>
      ${cols.map(([k]) => td[k]()).join('')}
      <td class="acts">${onPlan(r.gate, C.sById.get(r.siteId)) ? pinBtnRow(r.id) : ''}${r.proto ? `<button class="ib" data-act="menuGo" data-href="#/druck/${r.proto.id}" title="Neuestes Protokoll drucken / PDF">🖨</button>` : ''}<button class="ib" data-act="vAddTodo" data-id="${r.id}" title="${L(`Reparatur oder andere Aufgabe für ${u.noun === 'Tor' ? 'dieses Tor' : 'diese ' + esc(u.noun)}`, `Repair or other task for this ${esc(lc(u.noun))}`)}">＋</button><button class="ib" data-act="menu" data-for="vdoor" data-id="${r.id}" title="Mehr">⋯</button></td></tr>${subRows(r, cls)}`;
  };
  // Aufgaben einer Tür als eingerückte Zeilen unter ihr: Häkchen in der ✓-Spalte (rechts fest), sonst am Ende des Texts.
  // Nur eine Wartung: keine Unterzeile (ihr Häkchen steht in der Zeile der Tür).
  const subRows = (r, cls) => {
    const list = r.group ? (tasksOpen(r) ? [r.wartung, ...r.others].filter(Boolean) : []) : r.others;
    if (!list.length) return '';
    const hasW = cols.some(([k]) => k === 'wartung'), span = cols.length - (hasW ? 1 : 0);
    const [pc, pl] = protoLabel(r.proto);
    const row = (inner, cb, acts, attrs, last) => `<tr class="dt-click vsub st-${cls} ${last ? 'last' : ''}" ${attrs}><td class="cb"></td><td colspan="${span}"><span class="vt-tree-t">${inner}${hasW ? '' : cb}</span></td>${hasW ? `<td class="wcb">${cb}</td>` : ''}<td class="acts">${acts}</td></tr>`;
    // Jede Aufgabe: 🗑 zum Löschen (mit Nachfrage) direkt in der rechts festen Spalte, dann ⋯
    const more = (t) => `<button class="ib del" data-act="askDel" data-kind="todo" data-id="${t.id}" title="Aufgabe löschen" aria-label="Aufgabe löschen">🗑</button><button class="ib" data-act="menu" data-for="todo" data-id="${t.id}" title="Mehr">⋯</button>`;
    const out = list.map((t, i) => {
      const last = i === list.length - 1, ck = cbBtn(t.done, 'todoTick', `data-id="${t.id}"`, L(`${TYPEN[t.typ]} erledigt`, `${T(TYPEN[t.typ])} done`), t.doneAt);
      return t === r.wartung
        ? row(`<span class="vt-txt ${t.done ? 'done' : ''}"><b>${TYPEN.wartung}</b></span> <span class="pill ${pc}">${esc(pl)}</span>${whenTag(t.done, t.doneAt)}${wartGo(r, v)}`, ck, `${r.proto ? `<button class="ib" data-act="menuGo" data-href="#/druck/${r.proto.id}" title="Neuestes Protokoll drucken / PDF">🖨</button>` : ''}${more(t)}`, `data-act="vOpenWartung" data-id="${r.id}" data-link="${wartHref(r, v)}"`, last)
        : row(`<span class="vt-txt ${t.done ? 'done' : ''}"><b>${TYPEN[t.typ]}</b>${t.text ? ': ' + esc(t.text) : ''}</span>${whenTag(t.done, t.doneAt)}`, ck, more(t), `data-act="todoEdit" data-id="${t.id}"`, last);
    }).join('');
    return out;
  };
  const hidden = getVColsHidden();
  const cols0 = VCOLS.filter(([k]) => (k !== 'pair' || showAll) && !hidden.includes(k));
  // ✓ der Wartung steht ganz rechts neben den Knöpfen: beide bleiben beim seitlichen Schieben stehen
  const cols = [...cols0.filter(([k]) => k !== 'wartung'), ...cols0.filter(([k]) => k === 'wartung')];
  const wSum = Object.entries(colW).filter(([k]) => k === 'acts' || cols.some(([c]) => c === k)).reduce((a, [, b]) => a + b, 0) + 34;
  const nC = cols.length + 2;
  const html = `
    <header class="bar dk-tb">
      <button class="tb-btn icon" data-act="navBack" title="Zurück">‹</button>
      <div class="bar-title"><span class="t">${esc(visitTitle(v))}</span><span class="sub">${esc(v.datum || '')}${visitKunden(v) ? ' · ' + esc(visitKunden(v)) : ''}</span></div>
      <button class="tb-btn" data-act="editVisit">✎ Termin bearbeiten</button>
      <span class="tb-sep"></span>
      <button class="tb-btn primary" data-act="addNewGate" data-kind="tor">＋ Tor</button>
      <button class="tb-btn primary" data-act="addNewGate" data-kind="tuer">＋ Tür</button>
      <button class="tb-btn" data-act="vTodoNew" data-id="${v.id}">＋ Aufgabe</button>
      <span class="tb-sep"></span>
      ${await visitHasPlan(v) ? '<button class="tb-btn" data-act="planOpenVisit">🗺 Plan</button>' : ''}
      <button class="tb-btn" data-act="sendVisit" data-id="${v.id}">📤 Senden</button>
      ${V.protos ? `<button class="tb-btn" data-act="printVisit">🖨 ${V.protos === 1 ? 'Drucken' : `${V.protos} Protokolle drucken`}</button>` : ''}
      <button class="tb-btn icon" data-act="menu" data-for="visit" data-id="${v.id}" title="Mehr">⋯</button>
      ${xBtn('tb-btn icon')}
    </header>
    <main class="dk-page">
      ${extrasSection('visits', v)}
      ${multi ? pairChips(v, V.R.doors) : ''}
      <div class="dk-sum">
        ${one ? `<span>${esc([one.kunde?.name, [one.objekt?.name, one.objekt?.strasse, one.objekt?.plzOrt].filter(Boolean).join(', ')].filter(Boolean).join(' · '))}</span>` : `<span>${v.pairs.length} Paare aus Kunde und Objekt</span>`}
        ${doors.length > 1 ? searchBox('visitSearch', visitQuery, 'Suchen: Tür-Nr., Standort …') : ''}
        ${doors.length > 1 ? `<label class="vg-lbl muted">${L('Gruppieren', 'Group')} ${vGroupSel('field sm')}</label>` : ''}
        ${doors.length ? vColPick(showAll) : ''}
        <span class="dk-sum-r">${V.kinds ? `<span class="muted">${V.kinds}</span> · ` : ''}${progBar(V.done, V.n)} <b>${V.done} von ${V.n} erledigt</b>${V.def ? ` · ${V.def} mit Mängeln` : ''}</span>
      </div>
      <section class="dk-panel">
        ${doors.length ? `<table class="dt dt-items ${Object.keys(colW).length ? 'fixed' : ''}" ${Object.keys(colW).length ? `style="width:${wSum}px"` : ''}>
          <thead><tr><th class="cb" data-k="cb"><input type="checkbox" class="sel-in" data-selall="1" title="Alle auswählen" aria-label="Alle auswählen"></th>${cols.map(([k, t, c]) => { const s = getSort(); const on = s.k === k, can = SORTS.some(([x]) => x === k); return `<th class="${can ? 'sortable' : ''} ${c || ''} ${on ? 'on' : ''}" data-k="${k}" ${can ? 'data-act="sortBy"' : ''} ${colW[k] ? `style="width:${colW[k]}px"` : ''} ${can ? `title="${L(`Nach ${t === '#' ? 'Reihenfolge' : t} sortieren`, `Sort by ${T(t === '#' ? 'Reihenfolge' : t)}`)}" aria-sort="${on ? (s.d === 1 ? 'ascending' : 'descending') : 'none'}"` : ''}>${t}<span class="sort-ind">${on ? (s.d === 1 ? ' ▲' : ' ▼') : ''}</span><span class="col-rs" data-col="${k}" title="Ziehen: Breite ändern · Doppelklick: alle Breiten zurücksetzen"></span></th>`; }).join('')}<th class="acts" data-k="acts"></th></tr></thead>
          <tbody>${q ? (sorted(doors).map(([r, n]) => tr(r, n)).join('') || `<tr><td colspan="${nC}" class="muted">Keine Tür und kein Tor passt zur Suche.</td></tr>`)
            : groupVisit(sorted(doors), getVGroup(), C).map(g => (g.h ? `<tr class="dt-group vg-h lvl${g.lvl}"><td colspan="${nC}"><b>${esc(g.h)}</b> <span class="muted">${g.n}</span></td></tr>` : '') + g.rows.map(([r, n]) => tr(r, n)).join('')).join('')}</tbody></table>`
          : (loose.length ? '' : '<p class="dk-empty">Noch keine Aufgaben. Oben mit „＋ Tor“ oder „＋ Tür“ hinzufügen, oder unter „✎ Termin bearbeiten“ Kunde und Objekt wählen: dann kommen alle bekannten Türen als Wartung dazu.</p>')}
      </section>
      ${loose.length && !q ? `<section class="dk-panel"><h3 class="dk-h">Allgemein <span class="muted">${loose.length}</span></h3><div class="vt-item loose">${loose.map(todoLine).join('')}</div></section>` : ''}
    </main>
    ${selBar()}`;
  if (seq !== visitSeq) return; // inzwischen neu gezeichnet: nicht mit älterem Stand überschreiben
  $app.innerHTML = html;
  pinActs($app.querySelector('.dt-items'));
}
// Knöpfe rechts: die Spalte nie schmaler als ihre Knöpfe (sonst wird ⋯ abgeschnitten),
// und das ✓ links daneben klebt genau neben ihr (--acts-w = Breite der Knopf-Spalte)
function pinActs(t) {
  const th = t?.querySelector('th[data-k="acts"]');
  if (!th) return;
  fitActs(t);
  const set = () => t.style.setProperty('--acts-w', th.getBoundingClientRect().width + 'px');
  set();
  if (window.ResizeObserver) new ResizeObserver(set).observe(th);
}

// Prüfzeile als Tabellenzeile: Text | o.B. B. n.v. | Notiz. Bei B. klappt darunter die Mangelbeschreibung auf.
function rowDesk(it) {
  const a = insp.answers[it.id] || {};
  if (it.noStatus) {
    const input = it.choice
      ? `<div class="chips opt">${it.choice.map(o => `<button class="chip ${a.x === o ? 'on' : ''}" data-act="xchoice" data-id="${it.id}" data-v="${esc(o)}">${esc(o)}</button>`).join('')}</div>`
      : `<input class="field sm" data-x="${it.id}" value="${esc(a.x)}" ${it.inputmode ? `inputmode="${it.inputmode}"` : ''} autocomplete="off">`;
    return `<div class="row drow info" id="r-${it.id}"><div class="dc-lbl">${esc(it.label)}${pinBtn('i:' + it.id, it.label)}</div><div class="dc-in">${input}</div></div>`;
  }
  const s = a.s, p = insp.prev?.[it.id] || {}, ex = it.extra;
  let extra = '';
  if (ex?.type === 'single' || ex?.type === 'multi') {
    const sel = ex.type === 'multi' ? (a.x || []) : [a.x];
    extra = `<span class="chips opt">${ex.options.map(o => `<button class="chip ${sel.includes(o) ? 'on' : ''}" data-act="extra" data-id="${it.id}" data-v="${esc(o)}">${esc(o)}</button>`).join('')}</span>`;
  } else if (ex?.type === 'text') {
    extra = `<input class="field xs" data-x="${it.id}" value="${esc(a.x)}" placeholder="${esc(ex.placeholder || '')}" autocomplete="off">`;
  }
  const ghost = (v) => !s && p.s === v ? 'ghost' : '';
  const states = (tpl.states || ['ok', 'b']).map(v => { const [cls, icon, txt] = STATE_BTN[v];
    return `<button class="${cls} ${s === v ? 'on' : ''} ${ghost(v)}" data-act="set" data-id="${it.id}" data-v="${v}" title="${ghost(v) ? 'letztes Mal ' : ''}${txt}">${icon} ${txt}</button>`; }).join('');
  const dOpen = s === 'b' && openDefects.has(it.id);
  const defect = dOpen ? `
    <div class="dc-defect">
      <textarea class="field" rows="2" data-note="${it.id}" placeholder="Mangel beschreiben, steht auf dem Ausdruck neben der Zeile">${esc(a.note)}</textarea>
      <div class="dc-defect-tools"><span class="chips">${tpl.defectChips.map(c => `<button class="chip" data-act="chipNote" data-id="${it.id}" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</span>
      <span><label class="tb-btn sm">📷 Foto<input type="file" accept="image/*" data-photo-for="${it.id}" hidden></label> <button class="tb-btn sm" data-act="defectClose" data-id="${it.id}">▴ zuklappen</button></span></div>
      ${thumbsHTML(a.photos, it.id, true)}
    </div>` : '';
  return `<div class="row drow ${s || ''} ${!s && p.s ? 'has-prev' : ''} ${p.s === 'b' ? 'was-b' : ''}" id="r-${it.id}">
    <div class="dc-lbl">${esc(it.label)}${guideLink(it)}${pinBtn('i:' + it.id, it.label)}${extra ? ` ${extra}` : ''}
      ${p.s === 'b' ? `<div class="dc-prev">Letztes Mal B.${insp.prevDatum ? ` (${esc(insp.prevDatum)})` : ''}${p.note ? ': ' + esc(p.note) : ''}</div>` : ''}</div>
    <div class="dc-st seg2 n${(tpl.states || ['ok', 'b']).length}" role="group">${states}</div>
    <div class="dc-note">${dOpen ? '<span class="muted small">siehe unten</span>' : `<input class="field xs" data-note="${it.id}" value="${esc(a.note)}" placeholder="${s === 'b' ? 'Mangel beschreiben' : p.note ? 'letztes Mal: ' + esc(p.note) : 'Notiz'}" autocomplete="off">${p.note && !a.note ? `<button class="tb-btn sm" data-act="notePrev" data-id="${it.id}" title="${L('Notiz vom letzten Mal übernehmen', 'Take over note from last time')}: ${esc(p.note)}">↺</button>` : ''}${s === 'b' ? `<button class="tb-btn sm dc-more" data-act="defectOpen" data-id="${it.id}" title="Vorschläge und Foto">📷${a.photos?.length ? ' ' + a.photos.length : ''} ▾</button>` : ''}`}</div>
    ${defect}
  </div>`;
}

// ---------- Datensicherung: alles in eine Datei, und wieder einspielen ----------
const BACKUP_DAYS = 7; // danach erinnert die Übersicht ans Sichern
const fmtDay = (iso) => { const d = new Date(iso); return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`; };
const daysSince = (iso) => Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
function backupLast() {
  const last = settings.get('lastBackup', null);
  if (!last) return 'Noch nie gesichert.';
  const n = daysSince(last);
  return L(`Letzte Sicherung: ${fmtDay(last)} (${n === 0 ? 'heute' : n === 1 ? 'gestern' : `vor ${n} Tagen`}).`, `Last backup: ${fmtDay(last)} (${n === 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`}).`);
}
const backupDue = (hasData) => { const last = settings.get('lastBackup', null); return hasData && (!last || daysSince(last) >= BACKUP_DAYS); };
function backupCard(hasData) {
  if (!hasData) return `<section class="${DESK ? 'dk-panel' : 'card'} backup-card">
    <h2>💾 Datensicherung</h2>
    <p class="muted small">Neues Gerät? Eine Sicherung von einem anderen Gerät hier einspielen, dann ist alles wieder da.</p>
    <div class="backup-btns"><label class="${DESK ? 'tb-btn' : 'big-btn'}">↺ Sicherung einspielen<input type="file" accept=".json,application/json" data-import hidden></label></div>
  </section>`;
  const due = backupDue(true);
  return `<section class="${DESK ? 'dk-panel' : 'card'} backup-card${due ? ' due' : ''}">
    <h2>💾 Datensicherung</h2>
    <p class="${due ? 'attn-t' : 'muted'} small"><span>${esc(backupLast())}</span>${due ? ' <span>Bitte regelmäßig sichern: die Daten liegen nur auf diesem Gerät.</span>' : ''}</p>
    <p class="muted small">Eine Datei mit allem: Kunden, Objekte, Türen und Tore, Termine, Protokolle, Vorlagen, Fotos und Etagenpläne. Am besten in iCloud, Google Drive, OneDrive oder per Mail an sich selbst ablegen.</p>
    <div class="backup-btns">
      <button class="${DESK ? 'tb-btn primary' : 'big-btn primary'}" data-act="backupAll">💾 Alles sichern</button>
      <label class="${DESK ? 'tb-btn' : 'big-btn'}">↺ Sicherung einspielen<input type="file" accept=".json,application/json" data-import hidden></label>
    </div>
    <div class="backup-wipe"><button class="${DESK ? 'tb-btn danger' : 'big-btn danger-row'}" data-act="wipeAsk">🗑 Alle Daten auf diesem Gerät löschen</button></div>
  </section>`;
}
// then: nach dem Sichern zur Nachfrage zurück, aus der heraus gesichert wurde ('wipe' / 'restore')
async function backupAll(then) {
  closeJump();
  if (insp) await saveNow();
  if (visit) await saveVisit();
  snack('Sicherung wird erstellt …');
  try {
    const { blob, counts } = await exportAll();
    const r = await sendFile(blob, backupFileName());
    if (r === 'cancelled') return snack('Sicherung abgebrochen, nichts gespeichert.');
    settings.set('lastBackup', new Date().toISOString());
    const mb = blob.size < 1048576 ? `${Math.max(1, Math.round(blob.size / 1024))} KB` : `${(blob.size / 1048576).toFixed(blob.size < 10485760 ? 1 : 0).replace('.', ',')} MB`;
    if (then === 'wipe') await wipeAsk();
    else if (then === 'restore' && pendingRestore) await askRestore(pendingRestore.data, true);
    snack(L(`Gesichert: ${counts.visits} Termine, ${counts.gates} Türen und Tore, ${counts.inspections} Protokolle, ${counts.photos} Fotos, Pläne und Dateien (${mb}).`, `Backed up: ${counts.visits} appointments, ${counts.gates} doors and gates, ${counts.inspections} reports, ${counts.photos} photos, plans and files (${mb}).`));
    if (/^#\/?$/.test(location.hash) || !location.hash) route();
  } catch (e) { snack(L('Sichern ging nicht: ', 'Backup failed: ') + e.message); }
}
let pendingRestore = null; // { data, pv, clean }
const STORE_ROWS = [['customers', 'Kunden'], ['sites', 'Objekte'], ['gates', 'Türen und Tore'], ['visits', 'Termine'], ['inspections', 'Protokolle'], ['vorlagen', 'Vorlagen'], ['photos', 'Fotos, Pläne und Dateien']];
const WIPE_WORD = () => L('LÖSCHEN', 'DELETE');
// Starke Bestätigung: das Wort eintippen, erst dann wird der rote Knopf frei
const wipeConfirm = (act, label) => `<label class="wipe-word"><span>${L(`Zum Bestätigen <b>${WIPE_WORD()}</b> eingeben:`, `Type <b>${WIPE_WORD()}</b> to confirm:`)}</span>
      <input type="text" data-wipeword autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done"></label>
    <button class="big-btn danger solid" data-act="${act}" disabled>${label}</button>`;
async function askRestore(data, clean = false) {
  const pv = await previewRestore(data);
  pendingRestore = { data, pv, clean };
  const rows = STORE_ROWS;
  const changes = rows.reduce((n, [k]) => n + pv[k].add + pv[k].upd, 0);
  const here = Object.values(pv).reduce((n, x) => n + x.here, 0), lost = Object.values(pv).reduce((n, x) => n + x.lost, 0);
  const inFile = Object.values(pv).reduce((n, x) => n + x.total, 0);
  if (!here) pendingRestore.clean = clean = false; // Gerät ist leer: nichts zu löschen
  const mode = (v, on, title, note) => `<label class="restore-mode${on ? ' on' : ''}"><input type="radio" name="rmode" value="${v}" data-rmode${on ? ' checked' : ''}><span><b>${title}</b><span class="muted small">${note}</span></span></label>`;
  const sheet = document.getElementById('sheet');
  sheet.innerHTML = `<div class="sheet-inner">
    <div class="sheet-grab"></div>
    <h2 class="sheet-h">Sicherung einspielen?</h2>
    <p class="muted small">${L('Sicherung vom', 'Backup of')} ${esc(data.exportedAt ? fmtDay(data.exportedAt) : '?')}</p>
    ${here ? `<div class="restore-modes">
      ${mode('merge', !clean, 'Dazuholen', 'Es wird nichts gelöscht. Was auf diesem Gerät neuer ist, bleibt so, wie es ist.')}
      ${mode('clean', clean, 'Sauber einspielen', 'Erst alles auf diesem Gerät löschen, danach ist genau der Stand der Sicherung da.')}
    </div>` : ''}
    ${clean ? `<table class="restore-tbl"><thead><tr><th></th><th class="num">hier</th><th class="num">in der Datei</th><th class="num">nur hier</th></tr></thead><tbody>
      ${rows.map(([k, label]) => `<tr><td>${label}</td><td class="num">${pv[k].here}</td><td class="num">${pv[k].total}</td><td class="num${pv[k].lost ? ' attn-t' : ''}">${pv[k].lost || ''}</td></tr>`).join('')}
    </tbody></table>
    ${lost ? `<p class="attn-t small">${L(`${lost} ${lost === 1 ? 'Datensatz gibt' : 'Datensätze gibt'} es nur auf diesem Gerät, nicht in der Sicherung. ${lost === 1 ? 'Er geht' : 'Sie gehen'} verloren.`, `${lost} record${lost === 1 ? ' exists' : 's exist'} only on this device, not in the backup. ${lost === 1 ? 'It is' : 'They are'} lost.`)}</p>
    <button class="big-btn primary" data-act="backupAll" data-then="restore">💾 Erst dieses Gerät sichern</button>
    ${wipeConfirm('confirmRestore', `🗑 ${L(`Alles löschen und ${inFile} Datensätze einspielen`, `Delete everything and restore ${inFile} records`)}`)}`
    : `<p class="muted small">Auf diesem Gerät gibt es nichts, was nicht auch in der Sicherung ist.</p>
    <button class="big-btn danger solid" data-act="confirmRestore">🗑 ${L(`Alles löschen und ${inFile} Datensätze einspielen`, `Delete everything and restore ${inFile} records`)}</button>`}`
    : `<table class="restore-tbl"><thead><tr><th></th><th class="num">in der Datei</th><th class="num">neu</th><th class="num">neuer</th></tr></thead><tbody>
      ${rows.map(([k, label]) => `<tr><td>${label}</td><td class="num">${pv[k].total}</td><td class="num">${pv[k].add || ''}</td><td class="num">${pv[k].upd || ''}</td></tr>`).join('')}
    </tbody></table>
    ${here ? '' : '<p class="muted small">Es wird nichts gelöscht. Was auf diesem Gerät neuer ist, bleibt so, wie es ist.</p>'}
    ${changes ? `<button class="big-btn primary" data-act="confirmRestore">↺ ${L(`Einspielen (${changes} Datensätze)`, `Restore (${changes} records)`)}</button>` : '<p><b>Alles schon aktuell, nichts einzuspielen.</b></p>'}`}
    <button class="big-btn" data-act="cancelRestore">${changes || clean ? 'Abbrechen' : 'Schließen'}</button>
  </div>`;
  sheet.classList.add('show');
}
async function confirmRestore() {
  const p = pendingRestore; pendingRestore = null;
  if (!p) return closeJump();
  const { data, clean } = p;
  if (clean && p.pv && Object.values(p.pv).some(x => x.lost) && !wipeWordOk()) return;
  closeJump();
  snack('Sicherung wird eingespielt …');
  try {
    if (clean) {
      stopEditing();
      await wipeLocal();
      const r = await restoreAll(data);
      await migrateSigned(); await migrateKopie(); await migrateTodos(); await migrateStamm(); await migrateDoorDone();
      return reloadWith(L(`Sauber eingespielt: ${r.added} Datensätze. Alles andere wurde gelöscht.`, `Clean restore done: ${r.added} records. Everything else was deleted.`));
    }
    const mm = await mergeMemory();
    const r = await restoreAll(data);
    await reconcileMerges(mm);
    await migrateSigned(); await migrateKopie(); await migrateTodos(); await migrateStamm(); await migrateDoorDone();
    insp = null; tpl = null; visit = null;
    buzz([20, 40, 20]);
    if (location.hash === '#/' || !location.hash) await route(); else location.hash = '#/';
    setTimeout(() => snack(L(`Eingespielt: ${r.added} neu, ${r.updated} aktualisiert.${r.keptLocal ? ` ${r.keptLocal} × war hier neuer und bleibt.` : ''}`, `Restored: ${r.added} new, ${r.updated} updated.${r.keptLocal ? ` ${r.keptLocal} × was newer here and was kept.` : ''}`)), 300);
  } catch (e) { snack(L('Einspielen ging nicht: ', 'Restore failed: ') + e.message); }
}

// ---------- Alles auf diesem Gerät löschen (Neuanfang) ----------
const wipeWordOk = () => { const v = (document.querySelector('#sheet input[data-wipeword]')?.value || '').trim().toUpperCase(); return v === 'LÖSCHEN' || v === 'LOESCHEN' || v === 'DELETE'; }; // i18n-ok: Eingabe wird in beiden Sprachen angenommen
// Offene Bearbeitung vergessen, damit nach dem Löschen nichts Altes zurückgeschrieben wird
function stopEditing() {
  clearTimeout(saveTimer); saveTimer = null; clearTimeout(visitTimer); visitTimer = null;
  insp = null; tpl = null; visit = null;
}
// Neu laden (frischer Stand, nichts Altes mehr im Speicher), danach die Meldung zeigen
function reloadWith(msg) {
  try { sessionStorage.clear(); if (msg) sessionStorage.setItem('afterWipe', msg); } catch {}
  buzz([20, 40, 20]);
  history.replaceState(null, '', location.pathname + location.search + '#/');
  location.reload();
}
// Ein anderer Tab hat alles gelöscht: hier nichts mehr speichern, frisch laden
function dropAndReload() { stopEditing(); reloadWith(''); }
async function wipeAsk() {
  if (insp) await saveNow();
  if (visit) await saveVisit();
  const c = await localCounts();
  const total = Object.values(c).reduce((a, b) => a + b, 0);
  const sheet = document.getElementById('sheet');
  sheet.innerHTML = `<div class="sheet-inner">
    <div class="sheet-grab"></div>
    <h2 class="sheet-h">Alle Daten auf diesem Gerät löschen?</h2>
    <p class="muted small">Für einen Neuanfang: danach ist die App leer wie beim ersten Öffnen. Sprache und Darstellung bleiben eingestellt.</p>
    <table class="restore-tbl"><tbody>
      ${STORE_ROWS.map(([k, label]) => `<tr><td>${label}</td><td class="num">${c[k]}</td></tr>`).join('')}
    </tbody></table>
    <p class="muted small">Name und Unterschrift des Prüfers werden auch gelöscht.</p>
    <p class="${backupDue(true) ? 'attn-t' : 'muted'} small"><span>${esc(backupLast())}</span> <span>Ohne Sicherung lässt sich das nicht rückgängig machen.</span></p>
    ${total ? '<button class="big-btn primary" data-act="backupAll" data-then="wipe">💾 Erst alles sichern</button>' : ''}
    ${wipeConfirm('wipeGo', '🗑 Alles endgültig löschen')}
    <button class="big-btn" data-act="cancelDel">Abbrechen</button>
  </div>`;
  sheet.classList.add('show');
}
async function wipeGo() {
  if (!wipeWordOk()) return;
  closeJump();
  try {
    stopEditing();
    await wipeLocal();
    reloadWith(L('Alle Daten auf diesem Gerät wurden gelöscht.', 'All data on this device was deleted.'));
  } catch (e) { snack(L('Löschen ging nicht: ', 'Deleting failed: ') + e.message); }
}
document.addEventListener('input', (e) => {
  if (!e.target.matches?.('#sheet input[data-wipeword]')) return;
  const btn = e.target.closest('.sheet-inner')?.querySelector('button[data-act="wipeGo"], button[data-act="confirmRestore"]');
  if (btn) btn.disabled = !wipeWordOk();
});
document.addEventListener('change', (e) => {
  if (e.target.matches?.('#sheet input[data-rmode]') && pendingRestore) askRestore(pendingRestore.data, e.target.value === 'clean');
});

// ---------- Termin senden / empfangen ----------
async function sendVisit(id) {
  closeJump();
  if (visit?.id === id) await saveVisit();
  try {
    const data = await exportVisit(id);
    const r = await sendFile(data, fileName(visitTitle(data.visit), data.visit.datum));
    if (r === 'downloaded') snack('Datei gespeichert. Per Mail, WhatsApp oder AirDrop an das andere Gerät schicken und dort „Termin empfangen“ tippen.');
    else if (r === 'shared') snack('Gesendet. Auf dem anderen Gerät „Termin empfangen“ tippen.');
  } catch (e) { snack(L('Senden ging nicht: ', 'Sending failed: ') + e.message); }
}
async function receiveFile(file) {
  if (!file) return;
  try {
    if (insp) await saveNow();
    if (visit) await saveVisit();
    // Vollständige Sicherung? Dann erst zeigen, was drinsteckt, und nachfragen
    if (file.size > 0) {
      let data = null;
      try { const head = await file.slice(0, 200).text(); if (head.includes('"hotz-pruefprotokoll-sicherung"')) data = JSON.parse(await file.text()); } catch { throw new Error('Die Sicherungsdatei ist beschädigt oder unvollständig.'); }
      if (data) { if (!isBackup(data)) throw new Error('Die Sicherungsdatei ist beschädigt oder unvollständig.'); return askRestore(data); }
    }
    const data = await readFile(file);
    const pv = await previewData(data);
    // Erst zeigen, was sich ändert (Konflikte zuerst), dann übernehmen oder ablehnen
    if (!pv.items.some(x => x.kind !== 'keep') && !pv.photosNew) {
      const keep = pv.items.length;
      return snack(keep ? L('Nichts übernommen: hier ist schon der neuere Stand.', 'Nothing received: this device already has the newer version.') : L('Nichts Neues, alles schon aktuell.', 'Nothing new, everything is up to date.'));
    }
    return askReceive(data, pv);
  } catch (e) { snack(e.message); }
}
async function applyReceive(data, choices) {
  const mm = await mergeMemory();
  const r = await importData(data, choices);
  await reconcileMerges(mm);
  await migrateSigned(); await migrateKopie(); await migrateTodos(); await migrateStamm(); await migrateDoorDone();
  insp = null; tpl = null;
  const parts = [];
  if (r.isNew) parts.push(L('Neuer Termin übernommen.', 'New appointment received.'));
  else if (r.added + r.updated) parts.push(L(`Termin aktualisiert (${r.added + r.updated} Änderungen).`, `Appointment updated (${r.added + r.updated} changes).`));
  else parts.push(r.keptLocal ? L('Nichts überschrieben: hier ist schon der neuere Stand.', 'Nothing overwritten: this device already has the newer version.') : L('Nichts Neues, alles schon aktuell.', 'Nothing new, everything is up to date.'));
  if (r.keptLocal && (r.isNew || r.added + r.updated)) parts.push(L(`${r.keptLocal} × war hier neuer und bleibt.`, `${r.keptLocal} × was newer here and was kept.`));
  buzz();
  if (location.hash === `#/t/${r.visitId}`) await route(); else location.hash = `#/t/${r.visitId}`;
  setTimeout(() => snack(parts.join(' ')), 300);
}

// Vorschau beim Empfangen: was kommt dazu, was wird überschrieben, wo wurde auf beiden Geräten geändert
let pendingReceive = null;
const SYNC_STORES = { visits: ['Termin', 'Termine'], customers: ['Kunde', 'Kunden'], sites: ['Objekt', 'Objekte'], gates: ['Tür oder Tor', 'Türen und Tore'], inspections: ['Protokoll', 'Protokolle'], aufgaben: ['Aufgabe', 'Aufgaben'] };
const fmtStamp = (iso) => { const d = iso && new Date(iso); return d && !isNaN(d) ? `${fmtDay(iso)} ${d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}` : '?'; };
function syncLabel(it, data, gById) {
  const r = it.incoming, gl = (g) => { if (!g) return ''; const u = gateUnit(g); return `${T(u.noun)} ${u.nr || ''}${u.standort ? ` · ${u.standort}` : ''}`.trim(); };
  switch (it.store) {
    case 'visits': return `${T('Termin')} ${r.datum || ''}`.trim();
    case 'customers': return r.name || T('Kunde');
    case 'sites': return [r.name, r.strasse].filter(Boolean).join(', ') || T('Objekt');
    case 'gates': return gl(r);
    case 'inspections': return L(`Protokoll ${r.datum || ''} · ${gl(gById.get(r.gateId))}`, `Report ${r.datum || ''} · ${gl(gById.get(r.gateId))}`);
    case 'aufgaben': return [T(TYPEN[r.typ] || 'Aufgabe'), gl(gById.get(r.gateId)) || r.text].filter(Boolean).join(' · ');
  }
  return r.id;
}
// Was sich ändert, in Worten (nur für Türen und Protokolle genauer)
function syncWhat(it) {
  const a = it.local, b = it.incoming; if (!a) return '';
  const diff = (x, y) => JSON.stringify(x ?? null) !== JSON.stringify(y ?? null);
  if (it.store === 'gates') {
    const out = [];
    for (const [gid, f] of doorFields(TEMPLATES[b.templateId] || TEMPLATE_TORE)) if (diff(gateVal(a, gid, f.key) || '', gateVal(b, gid, f.key) || '')) out.push(T(f.label));
    if (diff(a.keineWartung, b.keineWartung) || diff(a.wpGrund, b.wpGrund)) out.push(T('Wartungspflicht'));
    if (diff(a.pos, b.pos)) out.push(L('Position auf dem Plan', 'Position on the plan'));
    if (diff(a.todos, b.todos)) out.push('📌 ' + T('Zu prüfen'));
    return [...new Set(out)].join(', ');
  }
  if (it.store === 'inspections') {
    const ks = new Set([...Object.keys(a.answers || {}), ...Object.keys(b.answers || {})]);
    const n = [...ks].filter(k => diff(a.answers?.[k], b.answers?.[k])).length;
    return n ? L(`${n} ${n === 1 ? 'Prüfpunkt' : 'Prüfpunkte'} anders`, `${n} check item${n === 1 ? '' : 's'} differ`) : '';
  }
  return '';
}
async function askReceive(data, pv) {
  const gById = new Map((await db.all('gates')).map(g => [g.id, g]));
  for (const g of data.gates || []) gById.set(g.id, g);
  pendingReceive = { data, pv };
  const by = (k) => pv.items.filter(x => x.kind === k);
  const conf = by('conflict'), upd = by('update'), add = by('new'), keep = by('keep');
  const row = (it) => { const w = syncWhat(it); return `<li><span>${esc(syncLabel(it, data, gById))}</span>${w ? `<span class="muted small">${esc(w)}</span>` : ''}</li>`; };
  const counts = (list) => Object.entries(SYNC_STORES).map(([st, [one, many]]) => { const n = list.filter(x => x.store === st).length; return n ? cnt(n, one, many) : ''; }).filter(Boolean);
  const opt = (it, v, on, title, at) => `<label class="restore-mode${on ? ' on' : ''}"><input type="radio" name="sc-${it.incoming.id}" value="${v}" data-sconf="${it.incoming.id}"${on ? ' checked' : ''}><span><b>${title}</b><span class="muted small">${L('geändert', 'changed')} ${esc(fmtStamp(at))}</span></span></label>`;
  const newAdd = [...counts(add), ...(pv.photosNew ? [cnt(pv.photosNew, 'Foto, Plan oder Datei', 'Fotos, Pläne und Dateien')] : [])];
  const sheet = document.getElementById('sheet');
  sheet.innerHTML = `<div class="sheet-inner">
    <div class="sheet-grab"></div>
    <h2 class="sheet-h">Termin empfangen?</h2>
    ${pv.isNew ? '<p class="small">Diesen Termin gibt es auf diesem Gerät noch nicht.</p>' : ''}
    <p class="muted small">${L('Gesendet am', 'Sent on')} ${esc(fmtStamp(data.exportedAt))}</p>
    ${conf.length ? `<div class="sync-conf">
      <h3 class="attn-t">⚠ ${L(`Auf beiden Geräten geändert (${conf.length})`, `Changed on both devices (${conf.length})`)}</h3>
      <p class="muted small">Seit dem letzten Austausch wurde das hier und auf dem anderen Gerät geändert. Wähle je Eintrag, welche Fassung bleibt. Die andere geht verloren.</p>
      ${conf.map(it => { const w = syncWhat(it), inc = it.incNewer; return `<div class="sync-conf-item">
        <div><b>${esc(syncLabel(it, data, gById))}</b>${w ? ` <span class="muted small">${esc(w)}</span>` : ''}</div>
        <div class="restore-modes">${opt(it, 'local', !inc, 'Meine Fassung behalten', it.local.updatedAt)}${opt(it, 'incoming', inc, 'Empfangene Fassung nehmen', it.incoming.updatedAt)}</div>
      </div>`; }).join('')}
    </div>` : ''}
    ${upd.length ? `<h3 class="sync-h">${L(`Wird überschrieben (${upd.length})`, `Will be overwritten (${upd.length})`)}</h3>
      <p class="muted small">Auf dem anderen Gerät neuer, hier seit dem letzten Austausch nicht geändert.</p>
      <ul class="sync-list">${upd.map(row).join('')}</ul>` : ''}
    ${newAdd.length ? `<h3 class="sync-h">Kommt dazu</h3><p class="small">${esc(newAdd.join(', '))}</p>` : ''}
    ${keep.length ? `<p class="muted small">${L(`${keep.length} × ist hier neuer und bleibt.`, `${keep.length} × is newer here and is kept.`)}</p>` : ''}
    <button class="big-btn primary" data-act="confirmReceive">⬇ Übernehmen</button>
    <button class="big-btn" data-act="cancelReceive">✕ Ablehnen</button>
  </div>`;
  sheet.classList.add('show');
}
async function confirmReceive() {
  const p = pendingReceive; pendingReceive = null;
  closeJump();
  if (!p) return;
  const choices = {};
  for (const it of p.pv.items.filter(x => x.kind === 'conflict')) {
    const el = p.sheetChoice?.[it.incoming.id];
    choices[it.incoming.id] = el || (it.incNewer ? 'incoming' : 'local');
  }
  try { await applyReceive(p.data, choices); } catch (e) { snack(e.message); }
}
document.addEventListener('change', (e) => {
  const el = e.target.closest?.('#sheet input[data-sconf]'); if (!el || !pendingReceive) return;
  (pendingReceive.sheetChoice ||= {})[el.dataset.sconf] = el.value;
  el.closest('.restore-modes')?.querySelectorAll('.restore-mode').forEach(l => l.classList.toggle('on', l.contains(el)));
});

document.addEventListener('change', (e) => {
  if (e.target.matches?.('input[data-import]')) { receiveFile(e.target.files[0]); e.target.value = ''; }
  if (e.target.matches?.('input[data-fileadd]')) { const fl = [...(e.target.files || [])]; e.target.value = ''; addFiles(e.target.dataset.fileadd, fl); }
});
// Laptop: Datei einfach ins Fenster ziehen
document.addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault(); });
document.addEventListener('drop', (e) => {
  const f = e.dataTransfer?.files?.[0];
  if (f && /\.json$/i.test(f.name) && e.dataTransfer.files.length === 1) { e.preventDefault(); receiveFile(f); return; }
  const key = f && fileDropKey();
  if (key) { e.preventDefault(); addFiles(key, e.dataTransfer.files); }
});
// Installierte App am Laptop (Chrome/Edge): Datei per Doppelklick öffnen
if ('launchQueue' in window) {
  window.launchQueue.setConsumer(async (p) => { for (const h of p.files || []) receiveFile(await h.getFile()); });
}

// Versionsnummer klein und grau in der Ecke. Quelle ist allein VERSION in sw.js:
// erst den laufenden Service Worker fragen (geht auch offline), sonst sw.js lesen.
async function showVersion() {
  let v = null;
  const sw = 'serviceWorker' in navigator && navigator.serviceWorker.controller;
  if (sw) {
    v = await new Promise(res => {
      const ch = new MessageChannel();
      ch.port1.onmessage = e => res(e.data);
      sw.postMessage('version', [ch.port2]);
      setTimeout(() => res(null), 1500);
    });
  }
  if (!v) {
    try { v = ((await (await fetch('./sw.js', { cache: 'no-cache' })).text()).match(/VERSION\s*=\s*'([^']+)'/) || [])[1]; } catch (e) {}
  }
  if (!v) return;
  let el = document.getElementById('appver');
  if (!el) { el = document.createElement('div'); el.id = 'appver'; el.setAttribute('aria-hidden', 'true'); document.body.appendChild(el); }
  el.textContent = v;
}

// ---------- Start ----------
(async function start() {
  requestPersistence();
  startI18n();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    // Neue Version sofort übernehmen: nach Wechsel des Service Workers einmal neu laden.
    // Schutz gegen Endlos-Schleife: höchstens ein automatisches Neuladen pro Minute. Liefert der
    // Server sw.js mal alt, mal neu (z. B. kurz nach einem Update), würde sonst jedes Laden einen
    // „neuen“ Service Worker finden und wieder neu laden. Die neue Version kommt dann beim nächsten Öffnen.
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloaded) return;
      let last = 0;
      try { last = +sessionStorage.getItem('swReloadAt') || 0; } catch (e) {}
      if (Date.now() - last < 60e3) return;
      reloaded = true;
      try { sessionStorage.setItem('swReloadAt', String(Date.now())); } catch (e) {}
      location.reload();
    });
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => {});
  }
  showVersion();
  try { await migrateSigned(); await migrateKopie(); await migrateTodos(); await migrateStamm(); await migrateDoorDone(); } catch (e) { console.warn('Umstellung', e); }
  try { const m = sessionStorage.getItem('afterWipe'); if (m) { sessionStorage.removeItem('afterWipe'); setTimeout(() => snack(m), 500); } } catch {}
  try { const n = await migrateRestoreLost(); if (n) setTimeout(() => snack(L(`${n} verlorene Angaben an Türen/Toren wiederhergestellt (siehe „Änderungen“ der Tür).`, `${n} lost values restored on doors/gates (see the door's “Changes”).`)), 800); } catch (e) { console.warn('Reparatur', e); }
  // Nach Unterbrechung direkt dort weitermachen, wo man war (innerhalb von 12 Stunden)
  const last = settings.get('last', null);
  if ((!location.hash || location.hash === '#/') && last && Date.now() - last.at < 12 * 3600e3) {
    location.hash = `#/p/${last.id}/${last.step}`;
  } else route();
})();

// ---------- Spaltenbreiten der Tor-/Türliste (Desktop): am rechten Rand des Spaltenkopfs ziehen ----------
document.addEventListener('pointerdown', (e) => {
  const h = e.target.closest('.dt-items .col-rs');
  if (!h) return;
  e.preventDefault();
  const table = h.closest('table'), th = h.closest('th');
  const ths = [...table.querySelectorAll('thead th')];
  // Beim ersten Ziehen die jetzigen Breiten festhalten, damit sich nur die gezogene Spalte ändert
  if (!table.classList.contains('fixed')) { ths.forEach(t => { if (t.dataset.k !== 'acts' && t.dataset.k !== 'cb') t.style.width = t.getBoundingClientRect().width + 'px'; }); table.style.width = table.getBoundingClientRect().width + 'px'; table.classList.add('fixed'); }
  const x0 = e.clientX, w0 = th.getBoundingClientRect().width, t0 = table.getBoundingClientRect().width;
  document.body.classList.add('col-resizing');
  const move = (ev) => { const w = Math.max(32, Math.round(w0 + ev.clientX - x0)); th.style.width = w + 'px'; table.style.width = (t0 - w0 + w) + 'px'; fitActs(table); };
  const up = () => {
    document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up);
    document.body.classList.remove('col-resizing');
    const w = {}; ths.forEach(t => { if (t.dataset.k && t.dataset.k !== 'cb') w[t.dataset.k] = Math.round(t.getBoundingClientRect().width); });
    w.acts = Math.min(w.acts || 0, ACTS_W(table)); // die Knopf-Spalte füllt nur den Rest, ihre Breite zählt nicht mit
    settings.set('colW2', w);
  };
  document.addEventListener('pointermove', move); document.addEventListener('pointerup', up);
});
// Platz, den die Knöpfe einer Zeile brauchen (die Spalte selbst wird nie schmaler als das)
// Feste Spaltenbreiten: die Knopf-Spalte bekommt genau den Platz ihrer Knöpfe, die Tabelle ist die Summe aller Spalten
// (ist sie schmaler als die Karte, verteilt der Browser den Rest; ist sie breiter, scrollt sie seitlich)
function fitActs(t) {
  const th = t?.querySelector('th[data-k="acts"]');
  if (!th || !t.classList.contains('fixed')) return;
  th.style.width = Math.ceil(ACTS_W(t)) + 'px';
  t.style.width = [...t.querySelectorAll('thead th')].reduce((a, h) => a + (parseFloat(h.style.width) || h.getBoundingClientRect().width), 0) + 'px';
}
function ACTS_W(table) { return Math.max(60, ...[...table.querySelectorAll('td.acts')].map(td => [...td.children].reduce((a, b) => a + b.getBoundingClientRect().width, 0) + 12)); }
document.addEventListener('dblclick', (e) => {
  if (!e.target.closest('.dt-items .col-rs')) return;
  settings.set('colW2', {}); renderVisit();
});
