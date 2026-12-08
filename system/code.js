/*
  Code restyler engine
  --------------------
  Taken from the Code screenshot restyler. It redraws code read from an editor screenshot
  (by system/ocr.js) in a clean dark theme on a canvas (drawPanel).

  The code is kept as markup, one line per editor line:
    [-text-] removed, crossed out   [=text=] removed, highlighted   [-=text=-] removed, crossed out and highlighted
    [+text+] added   [~text~] ghost text   [|] cursor   [->|] Tab arrow
    [--] / [++] at the start of a line: the whole line is removed / added
    @@suggest ... @@end: a suggestion box for the line above it
    @start N, @lang X: optional first lines

  The generator decides the colors, the size and where each panel goes (values.json, "code").
*/
(function () {
/* ---------- colour maths ---------- */
const rgb = h => [1,3,5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const hex = a => '#' + a.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
const mix = (a, b, t) => { const A = rgb(a), B = rgb(b); return hex(A.map((v, i) => v * (1 - t) + B[i] * t)); };
const lum = h => { const [r, g, b] = rgb(h).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const memo = new Map();
const ensure = (fg, bg, t) => { const k = fg + bg + t; if (memo.has(k)) return memo.get(k); let out = fg;
  if (cr(fg, bg) < t) { const pole = cr('#FFFFFF', bg) > cr('#000000', bg) ? '#FFFFFF' : '#000000'; out = pole;
    for (let i = 1; i <= 20; i++) { const m = mix(fg, pole, i / 20); if (cr(m, bg) >= t) { out = m; break; } } }
  memo.set(k, out); return out; };
const faded = (c, bg) => { for (let t = 0.5; t <= 1.001; t += 0.05) { const m = mix(bg, c, t); if (cr(m, bg) >= 4.6) return m; } return ensure(c, bg, 4.6); };

const BASE = {dark:true, kw:'#8B8B92', label:'#A3A3A9', text:'#E4E4E0', name:'#FFFFFF', nameW:600, call:'#D2D2CC', str:'#C9C1B0', num:'#C9C1B0', self:'#8B8B92', punct:'#8E8E92', comment:'#8E8E92', gutter:'#808083', shadow:'rgba(0,0,0,0.45)'};
/* c: {s, r, addText, names}; base: {win, border}. Each piece of removed text says itself whether it's crossed out, highlighted or both */
function palette(c, base) {
  const b = Object.assign({}, BASE, base), w = b.win, P = Object.assign({}, b);
  P.lineHL = mix(w, b.text, 0.045); P.insCard = mix(w, c.s, 0.10); P.insStrong = mix(w, c.s, 0.26);
  P.insBand = mix(w, c.s, 0.06); P.insBorder = ensure(c.s, w, 3); P.delBand = mix(w, c.r, 0.08); P.delStrong = mix(w, c.r, 0.24);
  P.delLine = mix(w, c.r, 0.12); P.delLineBorder = mix(w, c.r, 0.42); P.insLine = mix(w, c.s, 0.12); P.insLineBorder = P.insBorder;
  P.ghost = faded(c.s, P.lineHL); P.mark = c.s; P.addText = c.addText !== false; P.delText = ensure(c.r, P.delStrong, 4.6);
  if (c.names) P.name = ensure(c.s, w, 4.6);
  return P;
}

/* ---------- markup parsing and syntax colouring ---------- */
const RE = /\[--\]|\[\+\+\]|\[->\|\]|\[-=([\s\S]*?)=-\]|\[=([\s\S]*?)=\]|\[-([\s\S]*?)-\]|\[\+([\s\S]*?)\+\]|\[~([\s\S]*?)~\]|\[\|\]/g;
function inline(raw) { const segs = []; let last = 0, m; RE.lastIndex = 0;
  while ((m = RE.exec(raw))) { if (m.index > last) segs.push({t: raw.slice(last, m.index), k: 'code'});
    segs.push(m[0] === '[--]' ? {t: '', k: 'ldel'} : m[0] === '[++]' ? {t: '', k: 'ladd'} : m[0] === '[->|]' ? {t: '', k: 'tab'} : m[1] !== undefined ? {t: m[1], k: 'delhl'} : m[2] !== undefined ? {t: m[2], k: 'hl'} : m[3] !== undefined ? {t: m[3], k: 'del'} : m[4] !== undefined ? {t: m[4], k: 'ins'} : m[5] !== undefined ? {t: m[5], k: 'ghost'} : {t: '', k: 'cursor'});
    last = RE.lastIndex; }
  if (last < raw.length) segs.push({t: raw.slice(last), k: 'code'});
  return segs; }
function parse(src) {
  let start = 1, lang = 'python', box = null, m; const rows = [];
  for (const raw of src.replace(/\r/g, '').replace(/\t/g, '    ').split('\n')) {
    if (!rows.length && (m = /^@start\s+(\d+)\s*$/.exec(raw))) { start = +m[1]; continue; }
    if (!rows.length && (m = /^@lang\s+(\S+)\s*$/.exec(raw))) { lang = m[1].toLowerCase(); continue; }
    if (/^@@suggest\s*$/.test(raw)) { if (rows.length) { box = []; rows[rows.length - 1].box = box; } continue; }
    if (/^@@end\s*$/.test(raw)) { box = null; continue; }
    if (box) box.push(inline(raw)); else rows.push({segs: inline(raw)});
  }
  return {start, lang, rows};
}
const W_ = s => new Set(s.split(' '));
const KW = {
  py: W_('False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield'),
  js: W_('as async await break case catch class const continue debugger default delete do else enum export extends finally for from function if implements import in instanceof interface let new of private protected public readonly return static super switch throw try type typeof var void while with yield'),
  other: W_('if else elif for while do return class struct enum interface fn func function def let var const val import from package use pub impl mut match switch case break continue new try catch finally throw public private protected static void async await yield in module namespace using extends trait where loop defer go select')
};
const CONSTS = W_('True False None true false null undefined nil NaN Infinity'), SELF = W_('self this cls'), DEFS = W_('class def function fn func interface struct enum trait type');
function langInfo(l) {
  const py = /^(py|python)/.test(l), js = /^(js|javascript|ts|typescript|tsx|jsx)$/.test(l);
  const hash = py || /^(ruby|rb|bash|sh|shell|zsh|yaml|yml|toml|r|perl|elixir|powershell|dockerfile|makefile)$/.test(l);
  const dash = /^(sql|lua|haskell)$/.test(l);
  return {py, kw: py ? KW.py : js ? KW.js : KW.other, line: hash ? '#' : dash ? '--' : '//', block: !hash && !dash};
}
function tokenize(src, L) {
  const out = []; let i = 0, prev = '';
  while (i < src.length) {
    const c = src[i], rest = src.slice(i); let m;
    if (c === ' ') { let j = i; while (src[j] === ' ') j++; out.push({s: src.slice(i, j), k: 'plain'}); i = j; continue; }
    if (rest.startsWith(L.line)) { out.push({s: rest, k: 'comment'}); break; }
    if (L.block && rest.startsWith('/*')) { const e = src.indexOf('*/', i + 2), j = e < 0 ? src.length : e + 2; out.push({s: src.slice(i, j), k: 'comment'}); i = j; continue; }
    if ((m = /^([rRbBfFuU]{0,2})(["'`])/.exec(rest)) && (m[1] === '' || L.py)) {
      const q = m[2], tri = rest.startsWith(q + q + q, m[1].length); let j = i + m[1].length + (tri ? 3 : 1);
      while (j < src.length) { if (src[j] === '\\') { j += 2; continue; } if (tri ? src.startsWith(q + q + q, j) : src[j] === q) { j += tri ? 3 : 1; break; } j++; }
      const str = src.slice(i, Math.min(j, src.length));
      if (/f/i.test(m[1])) fstr(str, L, out); else out.push({s: str, k: 'str'});
      prev = 'str'; i += str.length; continue;
    }
    if ((m = /^(0[xXbBoO][0-9a-fA-F_]+|[0-9][0-9_]*(\.[0-9_]*)?([eE][+-]?[0-9]+)?)/.exec(rest))) { out.push({s: m[0], k: 'num'}); prev = 'num'; i += m[0].length; continue; }
    if ((m = /^@?[A-Za-z_$][A-Za-z0-9_$]*/.exec(rest))) {
      const w = m[0], nx = src.slice(i + w.length).trimStart()[0];
      const k = w[0] === '@' ? 'call' : CONSTS.has(w) ? 'num' : L.kw.has(w) ? 'kw' : SELF.has(w) ? 'self' : DEFS.has(prev) ? 'name' : nx === '(' ? 'call' : 'plain';
      out.push({s: w, k}); prev = w; i += w.length; continue;
    }
    out.push({s: c, k: 'punct'}); prev = c; i++;
  }
  return out;
}
function fstr(str, L, out) {
  let buf = '', i = 0;
  while (i < str.length) {
    if (str[i] === '{' && str[i + 1] !== '{') { const e = str.indexOf('}', i); if (e < 0) { buf += str.slice(i); break; }
      if (buf) out.push({s: buf, k: 'str'}); buf = ''; out.push({s: '{', k: 'punct'});
      tokenize(str.slice(i + 1, e), L).forEach(t => out.push(t)); out.push({s: '}', k: 'punct'}); i = e + 1; }
    else { buf += str[i]; i++; }
  }
  if (buf) out.push({s: buf, k: 'str'});
}
function styleLine(segs, L) {
  const ranges = [], cursors = []; let pos = 0;
  for (const s of segs) { if (s.k === 'tab' || s.k === 'ldel' || s.k === 'ladd') continue; if (s.k === 'cursor') { cursors.push(pos); continue; } ranges.push({a: pos, b: pos + s.t.length, d: s.k}); pos += s.t.length; }
  const full = segs.map(s => s.t).join(''), pieces = []; let tp = 0;
  for (const t of tokenize(full, L)) { const ta = tp, tb = tp + t.s.length; tp = tb;
    for (const r of ranges) { const a = Math.max(ta, r.a), b = Math.min(tb, r.b); if (a < b) pieces.push({s: full.slice(a, b), k: t.k, d: r.d, col: a}); } }
  return {pieces, cursors, len: full.length, decos: ranges.filter(r => (HL.has(r.d) || r.d === 'ins') && r.b > r.a), indent: full.length - full.trimStart().length};
}

/* ---------- markup back to text, and edits that keep the highlights ---------- */
/* removed text: crossed out (del), highlighted (hl) or both (delhl) */
const TEXT = new Set(['code', 'del', 'hl', 'delhl', 'ins', 'ghost']), STRUCK = new Set(['del', 'delhl']), HL = new Set(['hl', 'delhl']), REMOVED = new Set(['del', 'hl', 'delhl']);
const segText = s => s.k === 'code' ? s.t : s.k === 'del' ? `[-${s.t}-]` : s.k === 'hl' ? `[=${s.t}=]` : s.k === 'delhl' ? `[-=${s.t}=-]` : s.k === 'ins' ? `[+${s.t}+]` : s.k === 'ghost' ? `[~${s.t}~]` : s.k === 'cursor' ? '[|]' : s.k === 'tab' ? '[->|]' : s.k === 'ldel' ? '[--]' : s.k === 'ladd' ? '[++]' : '';
function serialize(p) {
  const out = ['@start ' + p.start, '@lang ' + p.lang];
  for (const r of p.rows) { out.push(r.segs.map(segText).join('')); if (r.box && r.box.length) out.push('@@suggest', ...r.box.map(b => b.map(segText).join('')), '@@end'); }
  return out.join('\n');
}
const plain = segs => segs.filter(s => TEXT.has(s.k)).map(s => s.t).join('');
function explode(segs) { const chars = [], marks = [];
  for (const s of segs) { if (TEXT.has(s.k)) for (let i = 0; i < s.t.length; i++) chars.push({ch: s.t[i], k: s.k}); else marks.push({k: s.k, at: chars.length}); }
  return {chars, marks}; }
function implode(e) { const out = []; let mi = 0;
  const marks = e.marks.slice().sort((a, b) => a.at - b.at || (a.k === 'ldel' || a.k === 'ladd' ? -1 : 0));
  for (let i = 0; i <= e.chars.length; i++) {
    while (mi < marks.length && marks[mi].at === i) out.push({t: '', k: marks[mi++].k});
    if (i === e.chars.length) break;
    const c = e.chars[i], last = out[out.length - 1];
    if (last && last.k === c.k) last.t += c.ch; else out.push({t: c.ch, k: c.k});
  }
  while (mi < marks.length) out.push({t: '', k: marks[mi++].k});
  return out; }
/* replace the text between a and b with ins; new text takes the highlight of the character before it */
function spliceSegs(segs, a, b, ins) {
  const e = explode(segs), kind = a > 0 && e.chars[a - 1] ? e.chars[a - 1].k : e.chars[b] ? e.chars[b].k : 'code', d = ins.length - (b - a);
  e.chars.splice(a, b - a, ...ins.split('').map(ch => ({ch, k: kind})));
  e.marks = e.marks.filter(m => m.k !== 'cursor' || m.at <= a || m.at >= b).map(m => m.at >= b && b > a ? Object.assign({}, m, {at: m.at + d}) : m.at > a ? Object.assign({}, m, {at: m.at >= b ? m.at + d : a}) : m);
  return implode(e); }
/* split a line in two; a whole-line removed or added mark goes with both halves */
function splitSegs(segs, at) {
  const e = explode(segs), line = e.marks.filter(m => m.k === 'ldel' || m.k === 'ladd');
  const left = {chars: e.chars.slice(0, at), marks: e.marks.filter(m => m.at <= at)};
  const right = {chars: e.chars.slice(at), marks: line.map(m => ({k: m.k, at: 0})).concat(e.marks.filter(m => (m.k === 'cursor' || m.k === 'tab') && m.at > at).map(m => ({k: m.k, at: m.at - at})))};
  return [implode(left), implode(right)]; }
/* the text toolbar for selected code: Strikethrough, Highlight and Accent color toggles, and Clear formatting.
   Spaces at either end of the range (such as the indent) are left as they are.
   formatIn says whether all the text between a and b is crossed out, highlighted, or in the accent color (added code);
   a whole line marked removed counts as highlighted, and one marked added as accent-colored.
   setFormat turns one of them on or off for that text ('clear' takes everything off). Removed (crossed out or
   highlighted) and added (accent color) don't mix: turning one on takes the other off. Text with none is plain code */
function trimRange(chars, a, b) { a = Math.max(0, Math.min(a, chars.length)); b = Math.max(a, Math.min(b, chars.length));
  while (a < b && /\s/.test(chars[a].ch)) a++; while (b > a && /\s/.test(chars[b - 1].ch)) b--; return [a, b]; }
const wholeLine = (chars, a, b) => { const t = chars.map(c => c.ch).join(''); return a <= t.length - t.trimStart().length && b >= t.trimEnd().length; };
function formatIn(segs, a, b) {
  const e = explode(segs), [x, y] = trimRange(e.chars, a, b); if (x >= y) return null;
  const whole = wholeLine(e.chars, x, y), line = k => whole && e.marks.some(m => m.k === k), cs = e.chars.slice(x, y);
  return { strike: cs.every(c => STRUCK.has(c.k)), hl: line('ldel') || cs.every(c => HL.has(c.k)), accent: line('ladd') || cs.every(c => c.k === 'ins'), any: cs.some(c => c.k !== 'code') || line('ldel') || line('ladd') }; }
function setFormat(segs, a, b, what, on) {
  const e = explode(segs), [x, y] = trimRange(e.chars, a, b);
  for (let i = x; i < y; i++) { const k = e.chars[i].k;
    if (what === 'clear') { e.chars[i].k = 'code'; continue; }
    if (what === 'accent') { e.chars[i].k = on ? 'ins' : k === 'ins' ? 'code' : k; continue; }
    const st = what === 'strike' ? on : STRUCK.has(k), hl = what === 'hl' ? on : HL.has(k);
    e.chars[i].k = st && hl ? 'delhl' : st ? 'del' : hl ? 'hl' : REMOVED.has(k) ? 'code' : k; }
  /* across a whole line: turning the highlight off takes away its removed block, the accent off its added block, and
     turning either kind on takes away the other kind's block */
  if (x < y && wholeLine(e.chars, x, y)) {
    const drop = what === 'clear' ? ['ldel', 'ladd'] : what === 'accent' ? (on ? ['ldel'] : ['ladd']) : (on ? ['ladd'] : what === 'hl' ? ['ldel'] : []);
    e.marks = e.marks.filter(m => !drop.includes(m.k)); }
  return implode(e); }
function joinSegs(a, b) {
  const ea = explode(a), eb = explode(b), n = ea.chars.length;
  return implode({chars: ea.chars.concat(eb.chars), marks: ea.marks.concat(eb.marks.filter(m => m.k === 'cursor').map(m => ({k: m.k, at: m.at + n})))}); }

function model(p, P, box) {
  const L = langInfo(p.lang), vis = [], boxes = []; let num = p.start;
  p.rows.forEach((r, ri) => {
    const has = k => r.segs.some(s => s.k === k), ln = styleLine(r.segs, L), group = has('ldel') ? 'del' : has('ladd') ? 'add' : null;
    /* no line gets a fill of its own: removed text is crossed out and added text colored instead
       (whole removed or added lines keep their red or green block) */
    const band = null;
    /* the Tab arrow in the gutter: on a line with VS Code's next edit marker, or with a suggestion box */
    const mark = !!(r.box && r.box.length) || has('tab');
    vis.push({n: group === 'add' ? null : num++, L: ln, band, group, bg: group === 'del' ? P.delLine : group === 'add' ? P.insLine : undefined, active: !!band || mark || !!group, mark, src: {r: ri}});
    if (r.box && r.box.length) {
      const bl = r.box.map(s => styleLine(s, L)), bw = Math.max(...bl.map(x => x.len));
      if (box === 'below') { const row = vis.length; bl.forEach((x, k) => vis.push({n: null, L: x, band: null, active: true, off: ln.indent + 1.25, bg: P.insCard, src: {r: ri, b: k}})); boxes.push({below: true, row, n: bl.length, col: ln.indent, w: bw, src: ri}); }
      else boxes.push({below: false, row: vis.length - 1, n: bl.length, lines: bl, w: bw, src: ri});
    }
  });
  for (const b of boxes) if (!b.below) { let mx = 0; for (let k = b.row; k < Math.min(vis.length, b.row + b.n); k++) mx = Math.max(mx, vis[k].L.len); b.col = mx + 2; }
  let cols = 1, rows = vis.length;
  for (const v of vis) cols = Math.max(cols, (v.off || 0) + v.L.len);
  for (const b of boxes) { cols = Math.max(cols, b.col + b.w + 2.5); if (!b.below) rows = Math.max(rows, b.row + b.n); }
  return {vis, boxes, cols, rows, digits: String(Math.max(p.start, num - 1)).length};
}


/* ---------- drawing ---------- */
const ratios = {};
function monoRatio(font) { if (ratios[font]) return ratios[font]; const c = document.createElement('canvas').getContext('2d');
  c.font = `400 100px "${font}", monospace`; const r = c.measureText('0').width / 100;
  if (document.fonts.check(`400 16px "${font}"`)) ratios[font] = r; return r || 0.6; }
function rr(x, X, Y, w, h, r) { x.beginPath(); if (x.roundRect) x.roundRect(X, Y, w, h, r); else x.rect(X, Y, w, h); }
const TOK = {kw: 'kw', name: 'name', call: 'call', str: 'str', num: 'num', self: 'self', punct: 'punct', comment: 'comment', plain: 'text'};
function drawLine(x, ln, X0, y, o, bg) {
  const {fs, lh, cw, P, font} = o, mid = y + lh / 2, rad = 3 * fs / 15;
  for (const d of ln.decos) { if (d.d === 'ins' && P.addText) continue; x.fillStyle = HL.has(d.d) ? P.delStrong : P.insStrong; const hh = Math.min(lh * 0.74, fs * 1.3); rr(x, X0 + d.a * cw - 1, mid - hh / 2, (d.b - d.a) * cw + 2, hh, rad); x.fill(); }
  for (const p of ln.pieces) {
    const px = X0 + p.col * cw, base = HL.has(p.d) ? P.delStrong : p.d === 'ins' ? (P.addText ? bg : P.insStrong) : bg;
    let col = P[TOK[p.k]] || P.text, ital = p.k === 'self' || p.k === 'comment', wt = p.k === 'name' ? P.nameW : 400;
    if (p.d === 'ghost') { col = P.ghost; ital = true; wt = 400; }
    if (STRUCK.has(p.d)) col = P.delText;
    if (p.d === 'ins' && P.addText) col = P.insBorder;
    x.font = `${ital ? 'italic ' : ''}${wt} ${fs}px "${font}", monospace`; x.fillStyle = ensure(col, base, 4.5); x.fillText(p.s, px, mid);
    if (STRUCK.has(p.d)) x.fillRect(px, mid - fs * 0.04, p.s.length * cw, Math.max(1, fs * 0.08));
  }
  x.fillStyle = P.text; for (const c of ln.cursors) { const ch = Math.min(lh * 0.66, fs * 1.15); x.fillRect(X0 + c * cw - fs * 0.05, mid - ch / 2, Math.max(1.5, fs * 0.12), ch); }
}
function tabIcon(x, X, mid, fs, col) { const s = fs * 0.95, t = mid - s / 2; x.save(); x.strokeStyle = col; x.lineWidth = Math.max(1, fs * 0.11); x.lineCap = x.lineJoin = 'round';
  x.beginPath(); x.moveTo(X + s * 0.08, mid); x.lineTo(X + s * 0.68, mid); x.moveTo(X + s * 0.42, t + s * 0.24); x.lineTo(X + s * 0.68, mid); x.lineTo(X + s * 0.42, t + s * 0.76); x.moveTo(X + s * 0.9, t + s * 0.18); x.lineTo(X + s * 0.9, t + s * 0.82); x.stroke(); x.restore(); }
function drawPanel(x, m, X, Y, w, h, o) {
  const {fs, lh, cw, padY, digits, P, font} = o;
  x.save(); rr(x, X, Y, w, h, Math.min(16 * fs / 15, 24)); x.fillStyle = P.win; x.fill(); if (P.border) { x.lineWidth = 1; x.strokeStyle = P.border; x.stroke(); } x.clip();
  const numR = X + fs * 1.2 + digits * cw, mkX = o.lineNums ? numR + fs * 0.5 : X + fs * 1.2, codeX = (o.lineNums || o.anyMark) ? mkX + fs * 1.95 : X + fs * 1.6, rowY = i => Y + padY + i * lh;
  m.vis.forEach((v, i) => { if (v.band) { x.fillStyle = v.band; x.fillRect(X, rowY(i), w, lh); } });
  for (let i = 0; i < m.vis.length;) {
    const g = m.vis[i].group; let j = i + 1; if (!g) { i++; continue; }
    while (j < m.vis.length && m.vis[j].group === g) j++;
    const gx = codeX - 0.6 * cw, gw = X + w - fs * 0.9 - gx;
    rr(x, gx, rowY(i) + 1, gw, (j - i) * lh - 2, 6 * fs / 15); x.fillStyle = g === 'del' ? P.delLine : P.insLine; x.fill();
    x.lineWidth = g === 'del' ? 1 : Math.max(1, fs * 0.09); x.strokeStyle = g === 'del' ? P.delLineBorder : P.insLineBorder; x.stroke(); i = j;
  }
  for (const b of m.boxes) if (b.below) { rr(x, codeX + b.col * cw, rowY(b.row), (b.w + 2.5) * cw, b.n * lh, 8 * fs / 15); x.fillStyle = P.insCard; x.fill(); x.strokeStyle = P.insBorder; x.lineWidth = Math.max(1, fs * 0.09); x.stroke(); }
  x.textBaseline = 'middle';
  m.vis.forEach((v, i) => {
    const y = rowY(i), mid = y + lh / 2; x.globalAlpha = o.dim && !v.active ? 0.32 : 1;
    if (o.lineNums && v.n != null) { x.font = `400 ${fs}px "${font}", monospace`; x.textAlign = 'right'; x.fillStyle = ensure(v.active ? P.text : P.gutter, v.band || P.win, 4.5); x.fillText(String(v.n), numR, mid); x.textAlign = 'left'; }
    if (v.mark) tabIcon(x, mkX, mid, fs, v.band ? ensure(P.mark, v.band, 3) : P.insBorder);
    drawLine(x, v.L, codeX + (v.off || 0) * cw, y, o, v.bg || v.band || P.win); x.globalAlpha = 1;
  });
  for (const b of m.boxes) if (!b.below) {
    const bx = codeX + b.col * cw, by = rowY(b.row) - 1, bw = (b.w + 2.5) * cw, bh = b.n * lh + 2;
    x.save(); x.shadowColor = P.shadow; x.shadowBlur = 36 * fs / 15; x.shadowOffsetY = 14 * fs / 15; rr(x, bx, by, bw, bh, 8 * fs / 15); x.fillStyle = P.insCard; x.fill(); x.restore();
    rr(x, bx, by, bw, bh, 8 * fs / 15); x.strokeStyle = P.insBorder; x.lineWidth = Math.max(1, fs * 0.09); x.stroke();
    b.lines.forEach((ln, k) => drawLine(x, ln, bx + 1.25 * cw, by + 1 + k * lh, o, P.insCard));
  }
  x.restore();
}

/* where the code sits inside a panel, for the editor laid over it */
function panelGeom(m, X, Y, o) {
  const {fs, lh, cw, padY, digits} = o;
  const numR = X + fs * 1.2 + digits * cw, mkX = o.lineNums ? numR + fs * 0.5 : X + fs * 1.2, codeX = (o.lineNums || o.anyMark) ? mkX + fs * 1.95 : X + fs * 1.6;
  return {codeX, markX: mkX, top: Y + padY, boxes: m.boxes.filter(b => !b.below).map(b => ({src: b.src, x: codeX + b.col * cw + 1.25 * cw, top: Y + padY + b.row * lh, n: b.n, w: (b.w + 2.5) * cw}))};
}

window.CodeRestyler = {parse, serialize, plain, spliceSegs, splitSegs, joinSegs, formatIn, setFormat, REMOVED, palette, model, monoRatio, drawPanel, panelGeom, forgetRatios: () => { for (const f in ratios) delete ratios[f]; }};
})();
