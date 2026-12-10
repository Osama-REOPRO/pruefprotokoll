// Zeichnen auf dem Etagenplan: Stift, Pfeil und Zeichen (✕, ○, ✓, ⚠, ?) in wählbarer Farbe und Stärke, Radierer, Rückgängig.
// Gespeichert in Bildpixeln in etage.map.marks. Gezeichnet als SVG in der Welt des Plans: zoomt und dreht also mit.
// Stärke und Größe gelten so, wie man es beim Zeichnen auf dem Bildschirm sieht (in Bildpixel umgerechnet).
//
// Ein Eintrag (mark):
//   { t: 'pen',   c, w, p: [x0, y0, x1, y1, …] }          Freihand
//   { t: 'arrow', c, w, s, p: [x1, y1, x2, y2] }           Pfeil (s = Länge der Spitze)
//   { t: 'x' | 'o' | 'ok' | 'warn' | 'q', c, w, s, x, y, a }    Zeichen (s = Größe, a = Drehung in Grad, damit es beim Setzen aufrecht steht)
//                                                        'o' = Kreis: tippen = Standardgröße, von der Mitte aus ziehen = Größe
//   { t: 'rect', c, w, p: [4 Ecken] }                    Rechteck, von Ecke zu Ecke gezogen (4 Ecken, damit es sich drehen lässt)
//   { t: 'text', c, b, s, x, y, a, txt }                 Text, mehrzeilig (s = Schriftgröße, b = 0/1/2 normal/fett/sehr fett, x/y = Mitte)

export const INKS = ['red', 'blue', 'green', 'pink', 'black'];
export const WIDTHS = [2, 4, 8]; // Bildschirmpixel beim Zeichnen: dünn, mittel, dick
export const STAMPS = ['x', 'o', 'ok', 'warn', 'q'];
const WEIGHTS = [400, 700, 900];
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// Ungefähre Größe eines Textes (Breite, Höhe) – reicht für Auswahl und Treffer
const textBox = (m) => { const ls = String(m.txt || '').split('\n'); return [Math.max(1, ...ls.map(l => l.length)) * m.s * (m.b ? 0.62 : 0.56), ls.length * m.s * 1.2]; };
const NS = 'http://www.w3.org/2000/svg';
const R = (n) => Math.round(n * 10) / 10;

function penD(p) {
  if (p.length <= 2) return `M${p[0]} ${p[1]}l0.01 0`;
  let d = `M${p[0]} ${p[1]}`;
  for (let i = 2; i < p.length - 2; i += 2) d += `Q${p[i]} ${p[i + 1]} ${R((p[i] + p[i + 2]) / 2)} ${R((p[i + 1] + p[i + 3]) / 2)}`;
  return d + `L${p[p.length - 2]} ${p[p.length - 1]}`;
}

export function markSvg(m) {
  const cls = `mk mk-${INKS.includes(m.c) ? m.c : 'red'}`, sw = `stroke-width="${m.w}"`;
  if (m.t === 'pen') return `<path class="${cls}" ${sw} d="${penD(m.p)}"/>`;
  if (m.t === 'rect') { const p = m.p; return `<path class="${cls}" ${sw} d="M${p[0]} ${p[1]}L${p[2]} ${p[3]}L${p[4]} ${p[5]}L${p[6]} ${p[7]}Z"/>`; }
  if (m.t === 'text') {
    const ls = String(m.txt || '').split('\n'), n = ls.length;
    const tf = m.a ? ` transform="rotate(${m.a} ${m.x} ${m.y})"` : '';
    return `<text class="mkt mkf-${INKS.includes(m.c) ? m.c : 'red'}" x="${m.x}" y="${m.y}" font-size="${m.s}" font-weight="${WEIGHTS[m.b || 0]}" stroke-width="${R(m.s * 0.14)}" text-anchor="middle"${tf}>`
      + ls.map((l, i) => `<tspan x="${m.x}" dy="${i ? '1.2em' : R(-(n - 1) * 0.6 + 0.35) + 'em'}">${esc(l) || ' '}</tspan>`).join('') + '</text>';
  }
  if (m.t === 'arrow') {
    const [x1, y1, x2, y2] = m.p, a = Math.atan2(y2 - y1, x2 - x1), hl = Math.min(m.s, Math.hypot(x2 - x1, y2 - y1) * 0.6), da = 0.5;
    const h1 = [R(x2 - hl * Math.cos(a - da)), R(y2 - hl * Math.sin(a - da))], h2 = [R(x2 - hl * Math.cos(a + da)), R(y2 - hl * Math.sin(a + da))];
    return `<path class="${cls}" ${sw} d="M${x1} ${y1}L${x2} ${y2}M${h1[0]} ${h1[1]}L${x2} ${y2}L${h2[0]} ${h2[1]}"/>`;
  }
  const { x, y } = m, r = m.s / 2, tf = m.a ? ` transform="rotate(${m.a} ${x} ${y})"` : '';
  const P = (d) => `<path class="${cls}" ${sw}${tf} d="${d}"/>`;
  if (m.t === 'x') return P(`M${R(x - r)} ${R(y - r)}L${R(x + r)} ${R(y + r)}M${R(x + r)} ${R(y - r)}L${R(x - r)} ${R(y + r)}`);
  if (m.t === 'o') return `<circle class="${cls}" ${sw} cx="${x}" cy="${y}" r="${R(r)}"/>`;
  if (m.t === 'ok') return P(`M${R(x - r)} ${R(y)}L${R(x - r / 3)} ${R(y + r * 0.66)}L${R(x + r)} ${R(y - r * 0.66)}`);
  if (m.t === 'warn') return P(`M${x} ${R(y - r)}L${R(x + r * 1.1)} ${R(y + r * 0.85)}L${R(x - r * 1.1)} ${R(y + r * 0.85)}Z`
    + `M${x} ${R(y - r * 0.35)}L${x} ${R(y + r * 0.3)}M${x} ${R(y + r * 0.58)}L${x} ${R(y + r * 0.6)}`);
  if (m.t === 'q') return P(`M${R(x - r * 0.5)} ${R(y - r * 0.4)}Q${R(x - r * 0.5)} ${R(y - r)} ${x} ${R(y - r)}Q${R(x + r * 0.55)} ${R(y - r)} ${R(x + r * 0.55)} ${R(y - r * 0.45)}`
    + `Q${R(x + r * 0.55)} ${R(y - r * 0.05)} ${x} ${R(y + r * 0.15)}L${x} ${R(y + r * 0.4)}M${x} ${R(y + r * 0.8)}L${x} ${R(y + r * 0.82)}`);
  return '';
}

// Abstand Punkt – Strecke
const dSeg = (px, py, x1, y1, x2, y2) => {
  const dx = x2 - x1, dy = y2 - y1, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l)) : 0;
  return Math.hypot(px - x1 - t * dx, py - y1 - t * dy);
};
function hits(m, x, y, tol) {
  const t = tol + (m.w || 0) / 2;
  if (m.t === 'text') {
    const a = -(m.a || 0) * Math.PI / 180, dx = x - m.x, dy = y - m.y, [bw, bh] = textBox(m);
    return Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) <= bw / 2 + tol && Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) <= bh / 2 + tol;
  }
  if (m.p) {
    const p = m.t === 'rect' ? [...m.p, m.p[0], m.p[1]] : m.p;
    if (p.length <= 2) return Math.hypot(x - p[0], y - p[1]) <= t;
    for (let i = 0; i + 3 < p.length; i += 2) if (dSeg(x, y, p[i], p[i + 1], p[i + 2], p[i + 3]) <= t) return true;
    return false;
  }
  // Kreis: nur der Rand (sonst wäre alles darin nicht mehr antippbar); andere Zeichen: die ganze Fläche
  if (m.t === 'o') return Math.abs(Math.hypot(x - m.x, y - m.y) - m.s / 2) <= t;
  return Math.hypot(x - m.x, y - m.y) <= m.s / 2 + t;
}

// Gesetzte Zeichnungen mitnehmen, wenn der Plan ersetzt wird: f(x, y) -> [x, y], k = Faktor für Größen
export function moveMarks(marks, f, k = 1) {
  return (marks || []).map(m => {
    const n = { ...m }; if (m.w) n.w = R(m.w * k);
    if (m.s) n.s = R(m.s * k);
    if (m.p) { n.p = []; for (let i = 0; i < m.p.length; i += 2) n.p.push(...f(m.p[i], m.p[i + 1]).map(R)); }
    if (m.x != null) [n.x, n.y] = f(m.x, m.y).map(R);
    return n;
  });
}

// Mitte und Radius einer Zeichnung (für Auswahl, Verschieben, Größe, Drehung)
function centerOf(m) {
  if (!m.p) return [m.x, m.y];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < m.p.length; i += 2) { x0 = Math.min(x0, m.p[i]); x1 = Math.max(x1, m.p[i]); y0 = Math.min(y0, m.p[i + 1]); y1 = Math.max(y1, m.p[i + 1]); }
  return [(x0 + x1) / 2, (y0 + y1) / 2];
}
function radiusOf(m) {
  if (m.t === 'text') { const [bw, bh] = textBox(m); return Math.hypot(bw, bh) / 2; }
  if (!m.p) return m.s / 2 * (m.t === 'warn' ? 1.15 : 1) + m.w / 2;
  const [cx, cy] = centerOf(m); let r = 0;
  for (let i = 0; i < m.p.length; i += 2) r = Math.max(r, Math.hypot(m.p[i] - cx, m.p[i + 1] - cy));
  return r + m.w / 2;
}
const clone = (m) => JSON.parse(JSON.stringify(m));
const restore = (m, b) => { for (const key of Object.keys(m)) delete m[key]; Object.assign(m, clone(b)); };

// world: .pv-world; ctl(): Plansteuerung (view, toImage); onSave(marks); onChange(): Knöpfe neu zeichnen (Rückgängig, Auswahl)
// Auswahl: eine Zeichnung antippen (Werkzeug „Auswählen“, oder ein eben gesetztes Zeichen ist schon gewählt).
// Gewählt: ziehen = verschieben, runder Griff = Größe und Drehung, Farbe / Stärke wählen = ändern.
// onTextAt(): mit dem Text-Werkzeug auf eine leere Stelle getippt -> Eingabe öffnen, danach addText(txt)
export function mountMarkup(world, { w, h, marks = [], ctl, onSave, onChange, onTextAt }) {
  const svg = document.createElementNS(NS, 'svg');
  // notr: eigener Text bleibt, wie er geschrieben wurde (keine Übersetzung)
  svg.setAttribute('class', 'pv-mk notr'); svg.setAttribute('width', w); svg.setAttribute('height', h); svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.innerHTML = '<g></g><g></g><g></g>';
  world.appendChild(svg);
  const [gAll, gLive, gSel] = svg.children;
  const list = marks.slice(), undo = [];
  const st = { tool: 'pen', ink: 'red', wi: 1 };
  let cur = null, erased = null, t0 = 0, k = 1, sel = null, selAuto = false, drag = null, s0 = null, textAt = null;
  const touch = !matchMedia('(hover: hover) and (pointer: fine)').matches;
  const paint = () => { gAll.innerHTML = list.map(markSvg).join(''); paintSel(); };
  const live = () => { gLive.innerHTML = cur ? markSvg(cur) : ''; };
  const changed = () => { onSave?.(list.slice()); onChange?.(); };
  const view = () => ctl().view;
  const img = (sx, sy) => ctl().toImage(sx, sy).map(R);
  const kNow = () => 1 / view().s;
  // Griff: rechts unten am Auswahlkreis (bei Zeichen dreht er mit)
  const handle = (m) => {
    const [cx, cy] = centerOf(m), kk = kNow(), r = radiusOf(m) + 8 * kk, a = ((m.p ? -view().r : m.a || 0) + 45) * Math.PI / 180;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  };
  function paintSel() {
    if (!sel) { gSel.innerHTML = ''; return; }
    const kk = kNow(), [cx, cy] = centerOf(sel), r = radiusOf(sel) + 8 * kk, [hx, hy] = handle(sel);
    gSel.innerHTML = `<circle class="mk-sel" cx="${cx}" cy="${cy}" r="${r}" stroke-width="${2 * kk}" stroke-dasharray="${6 * kk} ${4 * kk}"/>`
      + `<line class="mk-sel" x1="${cx}" y1="${cy}" x2="${hx}" y2="${hy}" stroke-width="${1.5 * kk}" stroke-dasharray="${3 * kk} ${3 * kk}"/>`
      + `<circle class="mk-hd" cx="${hx}" cy="${hy}" r="${(touch ? 12 : 9) * kk}" stroke-width="${2.5 * kk}"/>`;
  }
  const select = (m, auto = false) => { sel = m || null; selAuto = !!sel && auto; paintSel(); onChange?.(); };
  const topHit = (x, y, tol) => { for (let i = list.length - 1; i >= 0; i--) if (hits(list[i], x, y, tol)) return list[i]; return null; };
  const eraseAt = (x, y) => {
    for (let i = list.length - 1; i >= 0; i--) if (hits(list[i], x, y, 10 * k)) { erased.push([i, list[i]]); if (list[i] === sel) sel = null; list.splice(i, 1); }
    paint();
  };
  // Eine Änderung an der gewählten Zeichnung als ein Schritt (für Rückgängig)
  const edit = (fn) => { if (!sel) return; const before = clone(sel); fn(sel); if (JSON.stringify(before) === JSON.stringify(sel)) return; undo.push({ edit: sel, before }); paint(); changed(); };
  paint();
  return {
    st,
    get canUndo() { return undo.length > 0; },
    get count() { return list.length; },
    get selected() { return sel; },
    get selAuto() { return selAuto; },
    select, deselect: () => select(null),
    // Oberste Zeichnung an einem Bildschirmpunkt (außerhalb des Zeichenmodus antippen = auswählen)
    hitAt(sx, sy) { const [x, y] = img(sx, sy); return topHit(x, y, (touch ? 14 : 6) * kNow()); },
    // Ansicht geändert: Auswahlkreis und Griff bleiben gleich groß auf dem Bildschirm
    viewChanged() { if (sel) paintSel(); },
    restyle(key, v) {
      edit(m => {
        if (key === 'ink') m.c = v;
        if (key === 'wi' && m.t === 'text') { m.b = v; return; }
        if (key === 'wi') { const nw = R(WIDTHS[v] * kNow()); if (m.t === 'arrow') m.s = R(m.s * nw / m.w); m.w = nw; }
      });
    },
    remove() {
      if (!sel) return; const i = list.indexOf(sel); if (i < 0) return;
      undo.push({ del: [[i, sel]] }); list.splice(i, 1); sel = null; paint(); changed();
    },
    start(sx, sy) {
      const v = view(); k = 1 / v.s; t0 = Date.now();
      const [x, y] = img(sx, sy), lw = R(WIDTHS[st.wi] * k), c = st.ink;
      // Gewählte Zeichnung: Griff = Größe/Drehung, die Zeichnung selbst = verschieben
      if (sel && st.tool !== 'erase') {
        const [hx, hy] = handle(sel), [cx, cy] = centerOf(sel);
        if (Math.hypot(x - hx, y - hy) <= (touch ? 24 : 14) * k) { drag = { mode: 'xf', c: [cx, cy], v0: [hx - cx, hy - cy], before: clone(sel) }; return; }
        // Die gewählte Zeichnung selbst antippen: verschieben, und ab jetzt gelten Farbe / Stärke für sie
        if (hits(sel, x, y, (touch ? 16 : 8) * k)) { if (selAuto) { selAuto = false; onChange?.(); } drag = { mode: 'mv', p0: [x, y], before: clone(sel) }; return; }
      }
      // Text-Werkzeug: vorhandenen Text antippen = auswählen, sonst Eingabe an dieser Stelle
      if (st.tool === 'text') {
        const m = topHit(x, y, (touch ? 10 : 4) * k);
        if (m?.t === 'text') { select(m); drag = { mode: 'mv', p0: [x, y], before: clone(m) }; return; }
        if (sel) select(null);
        textAt = { x, y, a: Math.round(-v.r) || 0, s: R((touch ? 18 : 16) * k * (1 + st.wi * 0.35)) }; return;
      }
      if (st.tool === 'select') { const m = topHit(x, y, (touch ? 16 : 8) * k); select(m); if (m) drag = { mode: 'mv', p0: [x, y], before: clone(m) }; return; }
      if (sel) select(null);
      if (st.tool === 'erase') { erased = []; return eraseAt(x, y); }
      if (st.tool === 'pen') cur = { t: 'pen', c, w: lw, p: [x, y] };
      else if (st.tool === 'arrow') cur = { t: 'arrow', c, w: lw, s: R((10 + WIDTHS[st.wi] * 2.5) * k), p: [x, y, x, y] };
      else if (st.tool === 'rect') { s0 = [sx, sy]; cur = { t: 'rect', c, w: lw, p: [x, y, x, y, x, y, x, y] }; }
      else cur = { t: st.tool, c, w: lw, s: R((20 + WIDTHS[st.wi] * 4) * k), x, y, a: Math.round(-v.r) || 0 };
      live();
    },
    move(sx, sy) {
      const [x, y] = img(sx, sy);
      if (drag && sel) {
        const b = drag.before; restore(sel, b);
        if (drag.mode === 'mv') {
          const dx = x - drag.p0[0], dy = y - drag.p0[1];
          if (sel.p) sel.p = sel.p.map((q, i) => R(q + (i % 2 ? dy : dx))); else { sel.x = R(sel.x + dx); sel.y = R(sel.y + dy); }
        } else {
          const [cx, cy] = drag.c, vx = x - cx, vy = y - cy;
          const f = Math.max(0.1, Math.hypot(vx, vy) / Math.max(1e-6, Math.hypot(...drag.v0)));
          const da = Math.atan2(vy, vx) - Math.atan2(drag.v0[1], drag.v0[0]), co = Math.cos(da), si = Math.sin(da);
          if (sel.p) {
            const p = []; for (let i = 0; i < b.p.length; i += 2) { const ux = (b.p[i] - cx) * f, uy = (b.p[i + 1] - cy) * f; p.push(R(cx + ux * co - uy * si), R(cy + ux * si + uy * co)); }
            sel.p = p; if (sel.s) sel.s = R(Math.max(b.s * f, sel.w * 2));
          } else { sel.s = R(Math.max(b.s * f, 6 * k)); sel.a = Math.round(((b.a || 0) + da * 180 / Math.PI) % 360); }
        }
        return paint();
      }
      if (erased) return eraseAt(x, y);
      if (!cur) return;
      if (cur.t === 'pen') { const p = cur.p; if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) < 1.5 * k) return; p.push(x, y); }
      else if (cur.t === 'arrow') { cur.p[2] = x; cur.p[3] = y; }
      // Rechteck: Ecken so, wie sie auf dem Bildschirm liegen (auch bei gedrehtem Plan gerade)
      else if (cur.t === 'rect') cur.p = [[s0[0], s0[1]], [sx, s0[1]], [sx, sy], [s0[0], sy]].flatMap(([a, b]) => img(a, b));
      // Kreis: von der Mitte aus ziehen bestimmt die Größe
      else if (cur.t === 'o') { const d = Math.hypot(x - cur.x, y - cur.y); if (d > 6 * k) cur.s = R(2 * d); }
      else { cur.x = x; cur.y = y; }
      live();
    },
    end() {
      if (drag) { const d = drag; drag = null; if (sel && JSON.stringify(d.before) !== JSON.stringify(sel)) { undo.push({ edit: sel, before: d.before }); changed(); } return; }
      if (erased) { if (erased.length) { undo.push({ del: erased }); changed(); } erased = null; return; }
      const m = cur; cur = null; live();
      if (textAt) { const at = textAt; textAt = null; return onTextAt?.(at); }
      if (!m || (m.t === 'arrow' && Math.hypot(m.p[2] - m.p[0], m.p[3] - m.p[1]) < 8 * k)) return;
      if (m.t === 'rect' && Math.hypot(m.p[4] - m.p[0], m.p[5] - m.p[1]) < 8 * k) return;
      list.push(m); undo.push({ add: m });
      // Ein eben gesetztes Zeichen ist gleich gewählt: sofort verschieben, drehen, größer machen
      if (m.t !== 'pen' && m.t !== 'rect') { sel = m; selAuto = true; }
      paint(); changed();
    },
    // Zweiter Finger kam dazu: ein eben erst begonnener Strich war keiner, ein längerer bleibt
    cancel() {
      if (drag) return this.end();
      textAt = null;
      if (erased || (cur && Date.now() - t0 > 350)) return this.end();
      cur = null; live();
    },
    // Neuer Text an der zuletzt angetippten Stelle (at von onTextAt)
    addText(at, txt) {
      txt = String(txt || '').replace(/\s+$/, ''); if (!txt.trim()) return;
      const m = { t: 'text', c: st.ink, b: st.wi, s: at.s, x: R(at.x), y: R(at.y), a: at.a, txt };
      list.push(m); undo.push({ add: m }); sel = m; selAuto = true; paint(); changed();
    },
    setText(txt) { txt = String(txt || '').replace(/\s+$/, ''); if (sel?.t !== 'text') return; if (!txt.trim()) return this.remove(); edit(m => { m.txt = txt; }); },
    undo() {
      const op = undo.pop(); if (!op) return;
      if (op.add) { const i = list.lastIndexOf(op.add); if (i >= 0) list.splice(i, 1); if (op.add === sel) sel = null; }
      if (op.del) for (const [i, m] of op.del.slice().reverse()) list.splice(i, 0, m);
      if (op.edit) restore(op.edit, op.before);
      paint(); changed();
    },
  };
}
