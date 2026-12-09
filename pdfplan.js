// Etagenpläne aus PDF: eine Seite (oder ein Ausschnitt davon) wird zum Plan einer Etage.
// Die PDF bleibt als Vektordaten gespeichert und wird bei jedem Zoom neu und scharf gezeichnet.
//
// Planeinheiten: U Einheiten pro PDF-Punkt, gemessen ab der linken oberen Ecke des Ausschnitts.
// etage.map = { pdfId, page, pages, crop: { x, y, w, h } (PDF-Punkte, optional), w, h, name }
// Die PDF selbst liegt einmal pro Objekt im Speicher "photos": { id, blob, planSite, pdf: true, name }.

export const PDF_U = 2;
const BASE = new URL('./vendor/pdfjs/', import.meta.url).href;
let lib = null;
const pdfjs = () => lib ||= import('./vendor/pdfjs/pdf.min.mjs').then(m => { m.GlobalWorkerOptions.workerSrc = BASE + 'pdf.worker.min.mjs'; return m; });

export const isPdfFile = (f) => f && (f.type === 'application/pdf' || /\.pdf$/i.test(f.name || ''));

// Geöffnete Dokumente bleiben offen, solange die App läuft (Etagenwechsel geht dann sofort)
const docs = new Map();
export function openPdf(id, blob) {
  if (!docs.has(id)) {
    const p = (async () => {
      const m = await pdfjs();
      const data = new Uint8Array(await blob.arrayBuffer());
      return m.getDocument({ data, standardFontDataUrl: BASE + 'standard_fonts/', isEvalSupported: false, verbosity: 0 }).promise;
    })();
    p.catch(() => docs.delete(id));
    docs.set(id, p);
  }
  return docs.get(id);
}
export function closePdf(id) { const p = docs.get(id); docs.delete(id); p?.then(d => d.destroy()).catch(() => {}); }

// Größe einer Seite in PDF-Punkten (so wie sie angezeigt wird, mit der Drehung aus der PDF)
export async function pageSize(doc, n) { const vp = (await doc.getPage(n)).getViewport({ scale: 1 }); return { w: vp.width, h: vp.height }; }

// Kleines Vorschaubild einer Seite (für die Auswahl beim Hochladen)
export async function renderThumb(doc, n, px = 360) {
  const page = await doc.getPage(n), vp1 = page.getViewport({ scale: 1 });
  const k = px / Math.max(vp1.width, vp1.height), vp = page.getViewport({ scale: k });
  const c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
  await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
  return c;
}

// Etage aus dem Text der Seite erraten: Türnummern wie „UG2-01“, „EG0-03“, „OG1-12“
export async function guessFloor(doc, n) {
  try {
    const t = (await (await doc.getPage(n)).getTextContent()).items.map(x => x.str).join(' ');
    const c = {};
    for (const m of t.matchAll(/\b(UG|KG|EG|OG|DG)\s?(\d?)\s?-\s?\d{1,3}\b/g)) { const k = m[1] + (m[2] || ''); c[k] = (c[k] || 0) + 1; }
    const best = Object.entries(c).sort((a, b) => b[1] - a[1])[0];
    if (!best || best[1] < 2) return null;
    const [, g, d] = best[0].match(/^(UG|KG|EG|OG|DG)(\d?)$/);
    if (g === 'EG') return 'EG';
    if (g === 'DG') return 'DG';
    if (g === 'OG') return `${d || 1}. OG`; // i18n-ok: Geschoss-Kürzel
    return d && d !== '1' ? `${d}. UG` : 'UG';
  } catch { return null; }
}

const cropOf = (map, size) => map.crop || { x: 0, y: 0, w: size.w, h: size.h };

// Plan in der Welt zeichnen: sofort eine Vorschau über die ganze Etage, dazu ein scharfes Stück für den
// sichtbaren Bereich, das nach jedem Zoomen / Verschieben neu gezeichnet wird.
// attach(ctl) mit ctl = mountPlan(…) (view, toImage); stage: die Bühne (für die sichtbare Fläche)
export function mountPdfLayer(world, preview, map, doc, stage) {
  const U = PDF_U, W = map.w, H = map.h;
  const touch = !matchMedia('(hover: hover) and (pointer: fine)').matches;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const MAX_SIDE = touch ? 3072 : 4096, MAX_AREA = touch ? 7e6 : 16e6;
  let page = null, crop = null, ctl = null, timer = 0, task = null, seq = 0, sharp = null, dead = false, prevK = 0, shown = false;

  const ready = (async () => {
    page = await doc.getPage(map.page);
    const vp1 = page.getViewport({ scale: 1 });
    crop = cropOf(map, { w: vp1.width, h: vp1.height });
    // Vorschau: lange Seite ~2000 px (Handy etwas weniger), damit der Plan sofort da ist
    const k = Math.min((touch ? 1600 : 2400) / Math.max(W, H), 2);
    prevK = k;
    await draw(preview, k, 0, 0, W, H, false);
    shown = true;
  })();

  // Bereich (x, y, w, h in Planeinheiten) mit k Pixeln pro Planeinheit in die Leinwand c zeichnen
  async function draw(c, k, x, y, w, h, track = true) {
    const vp = page.getViewport({ scale: k * U });
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const t = page.render({
      canvasContext: c.getContext('2d', { alpha: false }), viewport: vp, background: '#fff',
      transform: [1, 0, 0, 1, -(crop.x * U + x) * k, -(crop.y * U + y) * k],
    });
    if (track) task = t;
    try { await t.promise; } finally { if (task === t) task = null; }
  }

  async function sharpen() {
    if (dead || !ctl || !shown) return;
    const b = stage.getBoundingClientRect(), v = ctl.view;
    const cs = [[0, 0], [b.width, 0], [0, b.height], [b.width, b.height]].map(([sx, sy]) => ctl.toImage(sx, sy));
    let x0 = Math.min(...cs.map(p => p[0])), x1 = Math.max(...cs.map(p => p[0]));
    let y0 = Math.min(...cs.map(p => p[1])), y1 = Math.max(...cs.map(p => p[1]));
    // etwas Rand dazu, damit kleines Verschieben nicht gleich neu zeichnen muss
    const mx = (x1 - x0) * 0.12, my = (y1 - y0) * 0.12;
    x0 = Math.max(0, x0 - mx); y0 = Math.max(0, y0 - my); x1 = Math.min(W, x1 + mx); y1 = Math.min(H, y1 + my);
    const w = x1 - x0, h = y1 - y0;
    let k = v.s * dpr;
    // Vorschau reicht schon: kein scharfes Stück nötig
    if (w <= 0 || h <= 0 || k <= prevK * 1.15) { if (sharp) { sharp.remove(); sharp = null; } return; }
    // Bereits passend gezeichnet?
    if (sharp && sharp._k >= k * 0.9 && sharp._k <= k * 1.6 && sharp._x <= x0 + 0.5 && sharp._y <= y0 + 0.5 && sharp._x + sharp._w >= x1 - 0.5 && sharp._y + sharp._h >= y1 - 0.5) return;
    k = Math.min(k, MAX_SIDE / w, MAX_SIDE / h, Math.sqrt(MAX_AREA / (w * h)));
    if (k <= prevK * 1.05) return;
    const my0 = ++seq;
    try { task?.cancel(); } catch { }
    const c = document.createElement('canvas');
    c.className = 'pv-sharp';
    try { await draw(c, k, x0, y0, w, h); } catch { return; }
    if (dead || my0 !== seq) return;
    Object.assign(c.style, { left: x0 + 'px', top: y0 + 'px', width: w + 'px', height: h + 'px' });
    Object.assign(c, { _k: k, _x: x0, _y: y0, _w: w, _h: h });
    world.appendChild(c);
    if (sharp) sharp.remove();
    sharp = c;
  }

  return {
    ready,
    attach(c) { ctl = c; ready.then(() => this.changed()).catch(() => {}); },
    // nach jeder Änderung der Ansicht: kurz warten, dann den sichtbaren Bereich scharf zeichnen
    changed() { clearTimeout(timer); timer = setTimeout(() => { sharpen().catch(() => {}); }, 160); },
    destroy() { dead = true; clearTimeout(timer); try { task?.cancel(); } catch { } sharp?.remove(); try { page?.cleanup(); } catch { } },
  };
}
