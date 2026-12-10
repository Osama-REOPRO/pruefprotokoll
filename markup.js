// Zeichnen auf dem Etagenplan: Stift, Pfeil und Zeichen (✕, ○, ✓, ⚠, ?) in wählbarer Farbe und Stärke, Radierer, Rückgängig.
// Gespeichert in Bildpixeln in etage.map.marks. Gezeichnet als SVG in der Welt des Plans: zoomt und dreht also mit.
// Stärke und Größe gelten so, wie man es beim Zeichnen auf dem Bildschirm sieht (in Bildpixel umgerechnet).
//
// Ein Eintrag (mark):
//   { t: 'pen',   c, w, p: [x0, y0, x1, y1, …] }          Freihand
//   { t: 'arrow', c, w, s, p: [x1, y1, x2, y2] }           Pfeil (s = Länge der Spitze)
//   { t: 'x' | 'o' | 'ok' | 'warn' | 'q', c, w, s, x, y, a }    Zeichen (s = Größe, a = Drehung in Grad, damit es beim Setzen aufrecht steht)

export const INKS = ['red', 'blue', 'green', 'pink', 'black'];
export const WIDTHS = [2, 4, 8]; // Bildschirmpixel beim Zeichnen: dünn, mittel, dick
export const STAMPS = ['x', 'o', 'ok', 'warn', 'q'];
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
  const t = tol + m.w / 2;
  if (m.t === 'pen' || m.t === 'arrow') {
    const p = m.p;
    if (p.length <= 2) return Math.hypot(x - p[0], y - p[1]) <= t;
    for (let i = 0; i + 3 < p.length; i += 2) if (dSeg(x, y, p[i], p[i + 1], p[i + 2], p[i + 3]) <= t) return true;
    return false;
  }
  return Math.hypot(x - m.x, y - m.y) <= m.s / 2 + t;
}

// Gesetzte Zeichnungen mitnehmen, wenn der Plan ersetzt wird: f(x, y) -> [x, y], k = Faktor für Größen
export function moveMarks(marks, f, k = 1) {
  return (marks || []).map(m => {
    const n = { ...m, w: R(m.w * k) };
    if (m.s) n.s = R(m.s * k);
    if (m.p) { n.p = []; for (let i = 0; i < m.p.length; i += 2) n.p.push(...f(m.p[i], m.p[i + 1]).map(R)); }
    if (m.x != null) [n.x, n.y] = f(m.x, m.y).map(R);
    return n;
  });
}

// world: .pv-world; ctl(): Plansteuerung (view, toImage); onSave(marks); onChange(): Knöpfe neu zeichnen (Rückgängig)
export function mountMarkup(world, { w, h, marks = [], ctl, onSave, onChange }) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'pv-mk'); svg.setAttribute('width', w); svg.setAttribute('height', h); svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.innerHTML = '<g></g><g></g>';
  world.appendChild(svg);
  const [gAll, gLive] = svg.children;
  const list = marks.slice(), undo = [];
  const st = { tool: 'pen', ink: 'red', wi: 1 };
  let cur = null, erased = null, t0 = 0, k = 1;
  const paint = () => { gAll.innerHTML = list.map(markSvg).join(''); };
  const live = () => { gLive.innerHTML = cur ? markSvg(cur) : ''; };
  const changed = () => { onSave?.(list.slice()); onChange?.(); };
  const img = (sx, sy) => ctl().toImage(sx, sy).map(R);
  const eraseAt = (x, y) => {
    for (let i = list.length - 1; i >= 0; i--) if (hits(list[i], x, y, 10 * k)) { erased.push([i, list[i]]); list.splice(i, 1); }
    paint();
  };
  paint();
  return {
    st,
    get canUndo() { return undo.length > 0; },
    get count() { return list.length; },
    start(sx, sy) {
      const v = ctl().view; k = 1 / v.s; t0 = Date.now();
      const [x, y] = img(sx, sy), lw = R(WIDTHS[st.wi] * k), c = st.ink;
      if (st.tool === 'erase') { erased = []; return eraseAt(x, y); }
      if (st.tool === 'pen') cur = { t: 'pen', c, w: lw, p: [x, y] };
      else if (st.tool === 'arrow') cur = { t: 'arrow', c, w: lw, s: R((10 + WIDTHS[st.wi] * 2.5) * k), p: [x, y, x, y] };
      else cur = { t: st.tool, c, w: lw, s: R((20 + WIDTHS[st.wi] * 4) * k), x, y, a: Math.round(-v.r) || 0 };
      live();
    },
    move(sx, sy) {
      const [x, y] = img(sx, sy);
      if (erased) return eraseAt(x, y);
      if (!cur) return;
      if (cur.t === 'pen') { const p = cur.p; if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) < 1.5 * k) return; p.push(x, y); }
      else if (cur.t === 'arrow') { cur.p[2] = x; cur.p[3] = y; }
      else { cur.x = x; cur.y = y; }
      live();
    },
    end() {
      if (erased) { if (erased.length) { undo.push({ del: erased }); changed(); } erased = null; return; }
      const m = cur; cur = null; live();
      if (!m || (m.t === 'arrow' && Math.hypot(m.p[2] - m.p[0], m.p[3] - m.p[1]) < 8 * k)) return;
      list.push(m); undo.push({ add: m }); paint(); changed();
    },
    // Zweiter Finger kam dazu: ein eben erst begonnener Strich war keiner, ein längerer bleibt
    cancel() {
      if (erased || (cur && Date.now() - t0 > 350)) return this.end();
      cur = null; live();
    },
    undo() {
      const op = undo.pop(); if (!op) return;
      if (op.add) { const i = list.lastIndexOf(op.add); if (i >= 0) list.splice(i, 1); }
      if (op.del) for (const [i, m] of op.del.slice().reverse()) list.splice(i, 0, m);
      paint(); changed();
    },
  };
}
