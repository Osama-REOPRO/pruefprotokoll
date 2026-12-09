// Kleiner JS-Tokenizer für tools/check-i18n.mjs: liefert alle String- und Template-Literale
// (statische Teile, Zeilennummer) und ob das Literal direkt ein Argument eines Aufrufs von L(…) ist.
export function strings(src) {
  const out = []; let i = 0, line = 1; let prev = '';// last significant token char/kind
  const n = src.length;
  const regexOk = () => prev === '' || /[(,=:[!&|?{};+\-*%<>~^]$/.test(prev) || /^(return|typeof|case|do|else|in|of|new|delete|void|throw|yield|await)$/.test(prev);
  function readTpl(inLNow) { // at char after `
    const parts = []; let cur = ''; out.push({ kind: 'tpl', parts, line, inL: inLNow });
    while (i < n) {
      const c = src[i];
      if (c === '\\') { cur += src.slice(i, i + 2); if (src[i+1] === '\n') line++; i += 2; continue; }
      if (c === '`') { i++; parts.push(cur); return; }
      if (c === '$' && src[i + 1] === '{') { parts.push(cur); cur = ''; i += 2; readCode(true, inLNow); continue; }
      if (c === '\n') line++;
      cur += c; i++;
    }
  }
  function readCode(inExpr, inherit = false) {
    let depth = 0; const calls = [];
    const inL = () => (calls.length ? calls[calls.length - 1] === 'L' : inherit);
    while (i < n) {
      const c = src[i];
      if (c === '\n') { line++; i++; continue; }
      if (/\s/.test(c)) { i++; continue; }
      if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
      if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); line += (src.slice(i, e).match(/\n/g) || []).length; i = e + 2; continue; }
      if (c === '"' || c === "'") {
        const q = c, sl = line; let s = ''; i++;
        while (i < n && src[i] !== q) { if (src[i] === '\\') { s += src.slice(i, i + 2); i += 2; continue; } s += src[i++]; }
        i++; out.push({ kind: 'str', parts: [s], line: sl, inL: inL(), callee: calls[calls.length - 1] || '' }); prev = 'str'; continue;
      }
      if (c === '`') { i++; readTpl(inL()); prev = 'str'; continue; }
      if (c === '/' && regexOk()) {
        i++; let cls = false;
        while (i < n) { const d = src[i]; if (d === '\\') { i += 2; continue; } if (d === '[') cls = true; else if (d === ']') cls = false; else if (d === '/' && !cls) break; else if (d === '\n') break; i++; }
        i++; while (/[a-z]/i.test(src[i])) i++; prev = 'regex'; continue;
      }
      if (inExpr) { if (c === '{') depth++; if (c === '}') { if (depth === 0) { i++; prev = '}'; return; } depth--; } }
      if (/[A-Za-z_$0-9]/.test(c)) { let w = ''; while (i < n && /[A-Za-z_$0-9]/.test(src[i])) w += src[i++]; prev = w; continue; }
      if (c === '(') calls.push(/^[A-Za-z_$][\w$]*$/.test(prev) ? prev : '');
      if (c === ')') calls.pop();
      prev = c; i++;
    }
  }
  readCode(false);
  return out;
}
