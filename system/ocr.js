/*
  On-device code reader
  ---------------------
  Reads the code in a screenshot inside the browser with Tesseract.js. Nothing is sent anywhere:
  the reader (from cdn.jsdelivr.net) and the English text model (system/ocr/eng-traineddata.json,
  the model file packed as base64 text) are downloaded once per visit and run on the person's own
  computer.

  prepare()     turns the screenshot into dark text on white, enlarged so small code reads better,
                and keeps its colours for reading highlights.
  findBoxes()   finds suggestion boxes floating over the code; they are read on their own.
  layoutRows()  rebuilds the lines from where each word sits: indentation, blank lines, the line
                numbers in the gutter, and underscores the reader tends to drop.
  decorate()    reads the highlights from the colours: removed and added lines and text,
                crossed-out text, ghost text and the text cursor.
  read()        does all of it, and returns code the restyler (system/code.js) can draw.
*/
(function () {
const READER = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js', MODEL = 'system/ocr/eng-traineddata.json';

/* ---------- the picture ---------- */
/* small text is enlarged; very large screenshots are brought down to keep reading quick */
function scaled(src, w, h) {
  const s = w < 2400 ? Math.min(4, Math.max(1, Math.round(2400 / w))) : Math.max(0.5, Math.min(1, 4000 / w)), W = Math.round(w * s), H = Math.round(h * s);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, W, H);
  return { rgb: x.getImageData(0, 0, W, H).data, W, H, s };
}
/* anything that differs from its background becomes ink, whatever its colour or theme. The
   background is the most common colour of each small block, so highlighted lines, side panels
   and selections each count against their own background. Any flat stretch of one colour at
   least 16 pixels wide that continues several rows up or down is background too, wherever it
   is: so the edges where a highlighted line or word begins never turn into ink. Letters,
   underscores, crossed-out strokes and the cursor are too thin to count. */
function inkify(d, W, H, scale) {
  /* flat: the same colour across a small square around the pixel, and in a stretch at least 16
     pixels wide. Letters, underscores, strike lines and the cursor are too thin for that, even
     where a stroke crosses a letter. */
  const N = W * H, same = (p, q) => Math.abs(d[p] - d[q]) <= 10 && Math.abs(d[p + 1] - d[q + 1]) <= 10 && Math.abs(d[p + 2] - d[q + 2]) <= 10;
  const up = new Uint8Array(N), dn = new Uint8Array(N), lf = new Uint8Array(N), rt = new Uint8Array(N), flat = new Uint8Array(N);
  for (let i = 0; i < N; i++) up[i] = i >= W && same(i * 4, (i - W) * 4) ? Math.min(255, up[i - W] + 1) : 1;
  for (let i = N - 1; i >= 0; i--) dn[i] = i + W < N && same(i * 4, (i + W) * 4) ? Math.min(255, dn[i + W] + 1) : 1;
  for (let y = 0; y < H; y++) {
    const o = y * W;
    for (let k = 0; k < W; k++) lf[o + k] = k > 0 && same((o + k) * 4, (o + k - 1) * 4) ? Math.min(255, lf[o + k - 1] + 1) : 1;
    for (let k = W - 1; k >= 0; k--) rt[o + k] = k < W - 1 && same((o + k) * 4, (o + k + 1) * 4) ? Math.min(255, rt[o + k + 1] + 1) : 1;
  }
  const R = 4, vok = i => up[i] > R && dn[i] > R, hok = i => lf[i] > R && rt[i] > R;
  for (let y = R; y < H - R; y++) for (let k = R; k < W - R; k++) {
    const i = y * W + k;
    if (lf[i] + rt[i] - 1 >= 16 && vok(i) && hok(i) && vok(i - R) && vok(i + R) && hok(i - R * W) && hok(i + R * W)) flat[i] = 1;
  }
  /* each block's background: its most common colour among its flat pixels (letters, however
     dense, and thin strokes such as a strike line never count) */
  const BW = 96, BH = 24, bx = Math.ceil(W / BW), by = Math.ceil(H / BH), bgc = new Int32Array(bx * by).fill(-1);
  const count = new Uint16Array(4096), seen = [], all = new Uint32Array(4096);
  for (let j = 0; j < by; j++) for (let i = 0; i < bx; i++) {
    let best = 0, bk = -1;
    for (let y = j * BH; y < Math.min(H, j * BH + BH); y++) for (let k = i * BW; k < Math.min(W, i * BW + BW); k++) {
      if (!flat[y * W + k]) continue;
      const p = (y * W + k) * 4, q = (d[p] >> 4) << 8 | (d[p + 1] >> 4) << 4 | (d[p + 2] >> 4);
      if (!count[q]) seen.push(q);
      all[q]++;
      if (++count[q] > best) { best = count[q]; bk = q; }
    }
    for (const q of seen) count[q] = 0; seen.length = 0;
    bgc[j * bx + i] = bk;
  }
  /* a block with no flat background of its own (the middle of a line of text) borrows it from
     the nearest block above or below, then beside it, then the picture's own */
  let g = 0; for (let q = 1; q < 4096; q++) if (all[q] > all[g]) g = q;
  if (!all[g]) { const p = 0; g = (d[p] >> 4) << 8 | (d[p + 1] >> 4) << 4 | (d[p + 2] >> 4); }
  const own = bgc.slice();
  for (let j = 0; j < by; j++) for (let i = 0; i < bx; i++) {
    if (own[j * bx + i] >= 0) continue;
    let v = -1;
    for (let r = 1; r <= 3 && v < 0; r++) for (const [jj, ii] of [[j - r, i], [j + r, i], [j, i - r], [j, i + r]]) if (jj >= 0 && jj < by && ii >= 0 && ii < bx && own[jj * bx + ii] >= 0) { v = own[jj * bx + ii]; break; }
    bgc[j * bx + i] = v >= 0 ? v : g;
  }
  /* each pixel is measured against whichever is closest: its block's colour, or the nearest flat
     background to its left or right on the same row (so a narrow gap inside a highlight is still
     background) */
  const gray = new Uint8ClampedArray(W * H), left = new Int32Array(W), REACH = 64;
  for (let y = 0; y < H; y++) {
    const row = Math.floor(y / BH) * bx, base = y * W; let last = -1;
    for (let k = 0; k < W; k++) { if (flat[base + k]) last = k; left[k] = last; }
    let next = -1;
    for (let k = W - 1; k >= 0; k--) {
      const i = base + k, p = i * 4;
      if (flat[i]) { next = k; gray[i] = 255; continue; }
      const q = bgc[row + Math.floor(k / BW)];
      let diff = Math.max(Math.abs(d[p] - ((q >> 8) * 16 + 8)), Math.abs(d[p + 1] - (((q >> 4) & 15) * 16 + 8)), Math.abs(d[p + 2] - ((q & 15) * 16 + 8)));
      for (const o of [left[k], next]) if (o >= 0 && Math.abs(o - k) <= REACH) {
        const r = (base + o) * 4; diff = Math.min(diff, Math.max(Math.abs(d[p] - d[r]), Math.abs(d[p + 1] - d[r + 1]), Math.abs(d[p + 2] - d[r + 2])));
      }
      for (const dy of [-6, 6, -10, 10]) {   /* near the top or bottom edge of a highlighted line */
        const yy = y + dy; if (yy < 0 || yy >= H || !flat[yy * W + k]) continue;
        const r = (yy * W + k) * 4; diff = Math.min(diff, Math.max(Math.abs(d[p] - d[r]), Math.abs(d[p + 1] - d[r + 1]), Math.abs(d[p + 2] - d[r + 2])));
      }
      gray[i] = 255 - Math.min(255, diff * 2.5);
    }
  }
  /* crossed-out text: a thin straight stroke at least two letters long, with letters above and
     below it. It is remembered, then wiped from the reading copy so the letters read cleanly. */
  const inkAt = (k, y) => gray[y * W + k] < 110;
  /* the letter size, from the height of the bands of rows that have ink in them */
  const bands = []; let run = 0;
  for (let y = 0; y <= H; y++) {
    let n = 0; if (y < H) for (let k = 0; k < W; k += 2) if (gray[y * W + k] < 128 && ++n >= 3) break;
    if (n >= 3) run++; else { if (run >= 4) bands.push(run); run = 0; }
  }
  bands.sort((a, b) => a - b);
  /* (the middle of the taller half: thin rules and scraps make short bands too) */
  const tall = bands.slice(bands.length >> 1), hT = tall.length ? tall[tall.length >> 1] : 24 * (scale || 1);
  /* the edges of a highlight patch: faint straight upright lines, longer than the faint edge of
     any letter stroke, between two different background colours. Wipe them so they don't read as | or [ */
  {
    const LEN = Math.max(12, Math.round(hT * 0.7)), faint = v => v < 235 && v >= 115;
    for (let k = 1; k < W - 1; k++) {
      let y0 = -1;
      for (let y = 0; y <= H; y++) {
        const i = y * W + k;
        if (y < H && faint(gray[i]) && gray[i - 1] >= 100 && gray[i + 1] >= 100) { if (y0 < 0) y0 = y; continue; }
        if (y0 >= 0 && y - y0 >= LEN && k >= 5 && k < W - 5) {
          /* only where the colour behind changes across it (the text cursor has the same colour both sides) */
          let n = 0, m = 0;
          for (let yy = y0; yy < y; yy += 2) {
            const l = (yy * W + k - 5) * 4, r = (yy * W + k + 5) * 4;
            if (gray[yy * W + k - 5] < 200 || gray[yy * W + k + 5] < 200) continue;
            m++; if (Math.max(Math.abs(d[l] - d[r]), Math.abs(d[l + 1] - d[r + 1]), Math.abs(d[l + 2] - d[r + 2])) >= 10) n++;
          }
          if (m && n >= m * 0.5) for (let yy = y0; yy < y; yy++) gray[yy * W + k] = 255;
        }
        y0 = -1;
      }
    }
  }
  const MIN = Math.max(24, Math.round(hT * 0.9)), THICK = Math.max(5, Math.round(hT * 0.2)), strikes = [];
  let open = [];
  const close = r => {
    if (r.y1 - r.y0 + 1 > THICK || r.x1 - r.x0 > W * 0.6) return;
    /* above and below it: ink from at least two separate letters (a letter's own bar, or two
       letters that touch, has only one) */
    const gap = Math.max(3, Math.round(2 * (scale || 1)));
    const look = y => { if (y < 0 || y >= H) return { f: 0, n: 0 }; let n = 0, parts = 0, on = false; for (let k = r.x0; k < r.x1; k++) { const i = inkAt(k, y); if (i) { n++; if (!on) parts++; } on = i; } return { f: n / (r.x1 - r.x0), n: parts }; };
    const best = ys => ys.map(look).reduce((a, b) => (b.f > a.f ? b : a));
    const up = best([r.y0 - gap - 1, r.y0 - gap - 3]), dn = best([r.y1 + gap + 1, r.y1 + gap + 3]);
    if (up.f >= 0.2 && dn.f >= 0.2 && up.n >= 2 && dn.n >= 2) strikes.push(r);
  };
  for (let y = 0; y < H; y++) {
    const runs = []; let k = 0;
    while (k < W) { if (!inkAt(k, y)) { k++; continue; } let e = k + 1; while (e < W && inkAt(e, y)) e++; if (e - k >= MIN) runs.push({ x0: k, x1: e }); k = e; }
    const next = [];
    for (const r of runs) {
      const o = open.find(o => Math.abs(o.x0 - r.x0) <= 4 && Math.abs(o.x1 - r.x1) <= 4);
      if (o) { o.y1 = y; o.x0 = Math.min(o.x0, r.x0); o.x1 = Math.max(o.x1, r.x1); next.push(o); open.splice(open.indexOf(o), 1); }
      else next.push({ x0: r.x0, x1: r.x1, y0: y, y1: y });
    }
    open.forEach(close); open = next;
  }
  open.forEach(close);
  /* wipe each stroke, but carry letter strokes that cross it straight through */
  for (const r of strikes) {
    const ya = Math.max(0, r.y0 - 2), yb = Math.min(H - 1, r.y1 + 2);
    for (let k = r.x0; k < r.x1; k++) {
      const a = gray[Math.max(0, ya - 1) * W + k], b = gray[Math.min(H - 1, yb + 1) * W + k], v = a < 128 && b < 128 ? Math.max(a, b) : 255;
      for (let y = ya; y <= yb; y++) gray[y * W + k] = v;
    }
  }
  /* the text cursor: an upright stroke a pixel or two wide, taller than any letter or bracket,
     with nothing joined to its ends (the side of a box has its top and bottom joined on).
     Remembered, then wiped so the letters next to it read cleanly. */
  const bars = [];
  {
    const LO = Math.round(hT * 1.25), HI = Math.round(hT * 1.9), maxW = Math.max(2, Math.round(hT * 0.1)), segs = [];
    for (let k = 0; k < W; k++) {
      let y0 = -1, sum = 0;
      for (let y = 0; y <= H; y++) {
        const v = y < H ? gray[y * W + k] : 255;
        if (v < 100) { if (y0 < 0) { y0 = y; sum = 0; } sum += v; continue; }
        if (y0 >= 0 && y - y0 >= LO && y - y0 <= HI) segs.push({ x0: k, x1: k, y0, y1: y - 1, dark: sum / (y - y0) });
        y0 = -1;
      }
    }
    const groups = [];
    for (const g of segs) {
      const o = groups.find(o => o.x1 === g.x0 - 1 && Math.abs(o.y0 - g.y0) <= 3 && Math.abs(o.y1 - g.y1) <= 3);
      if (o) { o.x1 = g.x0; o.dark = Math.min(o.dark, g.dark); } else groups.push(Object.assign({}, g));
    }
    const ink = (k, y) => k >= 0 && k < W && y >= 0 && y < H && gray[y * W + k] < 128;
    for (const b of groups) {
      /* (the cursor is drawn at full strength; indent guides and margin marks are dimmer) */
      if (b.x1 - b.x0 + 1 > maxW || b.dark > 25) continue;
      const reach = Math.max(3, Math.round(hT * 0.3));
      let joined = false;
      for (const ys of [[b.y0, b.y0 + 1, b.y0 + 2], [b.y1 - 2, b.y1 - 1, b.y1]]) {
        const side = dir => ys.some(y => { let n = 0; for (let d = 2; d <= reach; d++) if (ink(dir < 0 ? b.x0 - d : b.x1 + d, y)) n++; return n > (reach - 1) * 0.6; });
        /* a line running off to one side only is the corner of a box (a line crossing it both ways is the edge of the current line) */
        if (side(-1) !== side(1)) joined = true;
      }
      if (joined) continue;
      bars.push({ x: (b.x0 + b.x1) / 2, y0: b.y0, y1: b.y1, dark: b.dark });
      for (let y = b.y0; y <= b.y1; y++) for (let k = b.x0 - 1; k <= b.x1 + 1; k++) if (k >= 0 && k < W && (k >= b.x0 && k <= b.x1 || gray[y * W + k] >= 100)) gray[y * W + k] = 255;
    }
  }
  gray.strikes = strikes; gray.hT = hT; gray.bars = bars;
  return gray;
}
function grayCanvas(gray, W, H) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), id = x.createImageData(W, H), d = id.data;
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) { d[p] = d[p + 1] = d[p + 2] = gray[i]; d[p + 3] = 255; }
  x.putImageData(id, 0, 0); return c;
}
/* the most common colour in a rectangle (sampled), as [r, g, b] */
function modeColor(rgb, W, x0, y0, x1, y1, step) {
  const m = new Map(); step = step || 1; let best = null;
  for (let y = Math.max(0, y0 | 0); y < y1; y += step) for (let x = Math.max(0, x0 | 0); x < Math.min(W, x1); x += step) {
    const p = (y * W + x) * 4, k = (rgb[p] >> 3) << 10 | (rgb[p + 1] >> 3) << 5 | (rgb[p + 2] >> 3);
    let e = m.get(k); if (!e) m.set(k, e = { n: 0, r: 0, g: 0, b: 0 });
    e.n++; e.r += rgb[p]; e.g += rgb[p + 1]; e.b += rgb[p + 2];
    if (!best || e.n > best.n) best = e;
  }
  return best ? [best.r / best.n, best.g / best.n, best.b / best.n] : [0, 0, 0];
}
function prepare(src, w, h) {
  const { rgb, W, H, s } = scaled(src, w, h), gray = inkify(rgb, W, H, s);
  return { canvas: grayCanvas(gray, W, H), gray, rgb, W, H, scale: s, strikes: gray.strikes || [], bars: gray.bars || [], hT: gray.hT, bg: modeColor(rgb, W, 0, 0, W, H, Math.max(1, Math.floor(Math.sqrt(W * H / 60000)))) };
}
/* a part of the picture (inside a suggestion box) as a picture of its own */
function crop(P, x0, y0, x1, y1) {
  x0 = Math.max(0, Math.round(x0)); y0 = Math.max(0, Math.round(y0)); x1 = Math.min(P.W, Math.round(x1)); y1 = Math.min(P.H, Math.round(y1));
  const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0), m = Math.round((P.hT || 24) * 0.6), W = w + 2 * m, H = h + 2 * m, rgb = new Uint8ClampedArray(W * H * 4);
  const own = { rgb: P.rgb, W: P.W }, bg = modeColor(P.rgb, P.W, x0, y0, x1, y1, 1);
  for (let i = 0; i < W * H; i++) { rgb[i * 4] = bg[0]; rgb[i * 4 + 1] = bg[1]; rgb[i * 4 + 2] = bg[2]; rgb[i * 4 + 3] = 255; }
  for (let y = 0; y < h; y++) rgb.set(own.rgb.subarray(((y + y0) * own.W + x0) * 4, ((y + y0) * own.W + x1) * 4), ((y + m) * W + m) * 4);
  const gray = inkify(rgb, W, H, P.scale);
  return { canvas: grayCanvas(gray, W, H), gray, rgb, W, H, scale: P.scale, strikes: gray.strikes || [], bars: gray.bars || [], hT: P.hT, bg, ox: x0 - m, oy: y0 - m };
}
/* cover a part of the reading copy, so the reader skips it */
function blank(P, x0, y0, x1, y1) {
  x0 = Math.max(0, Math.round(x0)); y0 = Math.max(0, Math.round(y0)); x1 = Math.min(P.W, Math.round(x1)); y1 = Math.min(P.H, Math.round(y1));
  for (let y = y0; y < y1; y++) P.gray.fill(255, y * P.W + x0, y * P.W + x1);
  const x = P.canvas.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(x0, y0, x1 - x0, y1 - y0);
}

/* ---------- colours ---------- */
const px = (P, x, y) => { const p = (Math.min(P.H - 1, Math.max(0, y)) * P.W + Math.min(P.W - 1, Math.max(0, x))) * 4; return [P.rgb[p], P.rgb[p + 1], P.rgb[p + 2]]; };
const dist = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
/* what a colour laid over another says: red or pink is removed text, green or teal is added text,
   gray is the current-line highlight, strong blue is a selection */
function tint(c, ref) {
  const d = [c[0] - ref[0], c[1] - ref[1], c[2] - ref[2]], m = Math.max(...d.map(Math.abs));
  if (m < 9) return 'none';
  const avg = (d[0] + d[1] + d[2]) / 3, e = d.map(v => v - avg), spread = Math.max(...e) - Math.min(...e);
  if (spread < 14) return 'neutral';
  if (e[0] >= e[1] && e[0] >= e[2] && e[0] - Math.max(e[1], e[2]) > 14 && e[1] < 12) return 'del';
  if (e[2] > e[1] + 15 && e[2] > e[0]) return 'sel';
  if (e[1] >= e[0] - 4 && e[1] >= e[2] - 6) return 'ins';
  return 'other';
}

/* the faint tint of a whole stretch of a line (the next edit widget's removed and added lines
   are only lightly tinted): a little redder or greener than the editor */
function weakTint(c, ref) {
  const d = [c[0] - ref[0], c[1] - ref[1], c[2] - ref[2]];
  if (Math.max(...d.map(Math.abs)) < 9) return 'none';
  if (d[0] > 0 && d[0] - Math.max(d[1], d[2]) >= 6) return 'del';
  if (d[1] > 0 && d[1] - d[0] >= 3 && d[1] - d[2] >= 8) return 'ins';
  return 'neutral';
}
/* ---------- suggestion boxes ----------
   A box floating over the code (a next edit suggestion, a popup) has a thin border all round.
   Find thin straight lines of one colour, pair a top with a bottom of the same width, and keep
   the pairs whose sides are there too. */
function findBoxes(P) {
  const { W, H, bg } = P, minW = Math.max(16, Math.round((P.hT || 40) * 0.35)), found = [];
  const same = (a, b) => dist(a, b) <= 12;
  const lines = [];
  for (let y = 6; y < H - 6; y++) {
    let x = 0;
    while (x < W) {
      const c = px(P, x, y);
      if (dist(c, bg) <= 14) { x++; continue; }
      let e = x + 1; while (e < W && same(px(P, e, y), c)) e++;
      if (e - x >= minW) {
        let thin = 0, n = 0;
        for (let k = 0; k < 9; k++) { const xx = Math.round(x + (e - x) * (k + 0.5) / 9); n++; if (!same(px(P, xx, y - 5), c) && !same(px(P, xx, y + 5), c)) thin++; }
        if (thin >= 7) {
          const last = lines[lines.length - 1];
          if (last && last.y2 === y - 1 && Math.abs(last.x1 - x) <= 3 && Math.abs(last.x2 - e) <= 3 && same(last.c, c)) last.y2 = y;
          else lines.push({ y1: y, y2: y, x1: x, x2: e, c });
        }
      }
      x = e;
    }
  }
  const side = (x, y1, y2, c) => { let ok = 0, n = 0; for (let y = y1; y < y2; y += 2) { n++; for (let dx = -3; dx <= 3; dx++) if (same(px(P, x + dx, y), c)) { ok++; break; } } return n && ok / n >= 0.85; };
  for (const t of lines) for (const b of lines) {
    if (b.y1 - t.y2 < 16 || Math.abs(t.x1 - b.x1) > 14 || Math.abs(t.x2 - b.x2) > 14 || !same(t.c, b.c)) continue;
    const x1 = Math.min(t.x1, b.x1), x2 = Math.max(t.x2, b.x2), r = Math.min(14, Math.floor((b.y1 - t.y2) / 3));
    if (x2 - x1 > W * 0.92 || x1 < W * 0.02) continue;
    if (!side(x1, t.y2 + r, b.y1 - r, t.c) || !side(x2 - 1, t.y2 + r, b.y1 - r, t.c)) continue;
    /* the soft edge of a filled highlight is a blend of the colours either side of it, not a border */
    const xm = Math.round((x1 + x2) / 2), inside = px(P, xm, t.y2 + 4), outside = px(P, xm, t.y1 - 4);
    if ([0.15, 0.3, 0.45, 0.6, 0.75, 0.9].some(k => dist(t.c, outside.map((v, i) => v + (inside[i] - v) * k)) <= 14)) continue;
    found.push({ x1, y1: t.y1, x2, y2: b.y2, t: t.y2 - t.y1 + 1, c: t.c });
  }
  found.sort((a, b) => (a.x2 - a.x1) * (a.y2 - a.y1) - (b.x2 - b.x1) * (b.y2 - b.y1));
  const keep = [];
  for (const f of found) if (!keep.some(k => f.x1 < k.x2 && f.x2 > k.x1 && f.y1 < k.y2 && f.y2 > k.y1)) keep.push(f);
  return keep;
}

/* What each box is. VS Code draws several kinds:
   outline      a thin outline round one bracket (matching brackets): wiped, the bracket stays.
   diff         the next edit widget round a red line and a green line: wiped, its lines are code.
   replacement  a small box under a red word ("↳ &&"): the new text for that word. Read on its own
                and attached to the line with the red word.
   inline       a small box in a line with text either side: inserted text. Wiped; its colour marks it.
   suggest      a box of several lines floating beside the code: a suggestion box. */
function classifyBoxes(P, boxes) {
  const hT = P.hT || 40;
  for (const b of boxes) {
    const w = b.x2 - b.x1, h = b.y2 - b.y1;
    /* shorter than a line: only a filled square (a colour swatch) counts; the bowl of a P doesn't */
    if (h < hT * 0.75) {
      const fill = modeColor(P.rgb, P.W, b.x1 + b.t + 1, b.y1 + b.t + 1, b.x2 - b.t - 1, b.y2 - b.t - 1, 1);
      b.kind = Math.abs(w - h) < hT * 0.25 && dist(fill, P.bg) > 30 ? 'swatch' : 'none'; continue;
    }
    if (w < hT * 1.2 && h < hT * 2.2) {
      /* a small filled square is a colour swatch: wiped whole */
      const fill = modeColor(P.rgb, P.W, b.x1 + b.t + 1, b.y1 + b.t + 1, b.x2 - b.t - 1, b.y2 - b.t - 1, 1);
      b.kind = Math.abs(w - h) < hT * 0.25 && w < hT * 0.8 && dist(fill, P.bg) > 30 ? 'swatch' : 'outline'; continue;
    }
    /* the colours of the rows inside */
    const kinds = new Set();
    for (let y = b.y1 + b.t + 3; y < b.y2 - b.t - 3; y += Math.max(1, Math.round(hT / 6))) {
      const c = modeColor(P.rgb, P.W, b.x1 + b.t + 2, y, b.x2 - b.t - 2, y + 1, 1), k = tint(c, P.bg);
      if (k === 'del' || k === 'ins') kinds.add(k);
    }
    if (kinds.has('del') && kinds.has('ins') && h > hT * 1.6) { b.kind = 'diff'; continue; }
    if (h < hT * 2.2) {
      /* a red word just above and to the left: this box replaces it */
      let n = 0, sy = 0;
      for (let y = Math.max(0, Math.round(b.y1 - hT * 1.7)); y < b.y1; y += 2) for (let x = Math.max(0, Math.round(b.x1 - hT * 3)); x < Math.min(P.W, Math.round(b.x2 + hT)); x += 2) {
        const c = px(P, x, y); if (dist(c, P.bg) > 20 && tint(c, P.bg) === 'del' && Math.max(...c) - Math.min(...c) < 140) { n++; sy += y; }
      }
      if (n >= 12) { b.kind = 'replacement'; b.anchorY = sy / n; continue; }
      b.kind = 'inline'; continue;
    }
    b.kind = w >= hT * 3 ? 'suggest' : 'none';   /* a suggestion box is wide enough for code */
  }
  return boxes.filter(b => b.kind !== 'none');
}
/* VS Code's blue badges: the Tab badge in the gutter (the restyler's Tab arrow) and blue buttons
   such as Accept and Discard. Found as rectangles of bright blue; wiped from the reading copy. */
/* colour swatches drawn in front of a colour value: small solid squares of one colour, about
   as tall as a small letter. No letter is a solid square. (Found in the colours, since the
   middle of a big enough swatch counts as background in the ink.) */
function findSquares(P) {
  const { W, H, rgb, bg } = P, hT = P.hT || 40, lo = Math.max(5, Math.round(hT * 0.45)), hi = Math.round(hT * 1.0), out = [];
  if (!rgb || !bg) return out;
  const far = i => { const p = i * 4; return Math.max(Math.abs(rgb[p] - bg[0]), Math.abs(rgb[p + 1] - bg[1]), Math.abs(rgb[p + 2] - bg[2])) > 40; };
  const seen = new Uint8Array(W * H), stack = new Int32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    if (seen[i] || !far(i)) continue;
    /* grow one colour from here */
    const c0 = rgb[i * 4], c1 = rgb[i * 4 + 1], c2 = rgb[i * 4 + 2];
    const like = j => { const p = j * 4; return Math.abs(rgb[p] - c0) <= 24 && Math.abs(rgb[p + 1] - c1) <= 24 && Math.abs(rgb[p + 2] - c2) <= 24; }, grow = j => !seen[j] && far(j) && like(j);
    /* (only from the middle of a patch of that colour, not from its blurred edge) */
    const near = j => { const p = j * 4; return j >= 0 && j < W * H && Math.abs(rgb[p] - c0) <= 8 && Math.abs(rgb[p + 1] - c1) <= 8 && Math.abs(rgb[p + 2] - c2) <= 8; };
    if (!(near(i - 3) && near(i + 3) && near(i - 3 * W) && near(i + 3 * W))) continue;
    let n = 0, sp = 0, x0 = W, x1 = 0, y0 = H, y1 = 0;
    seen[i] = 1; stack[sp++] = i;
    while (sp) {
      const j = stack[--sp], x = j % W, y = (j - x) / W; n++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && grow(j - 1)) { seen[j - 1] = 1; stack[sp++] = j - 1; }
      if (x < W - 1 && grow(j + 1)) { seen[j + 1] = 1; stack[sp++] = j + 1; }
      if (y > 0 && grow(j - W)) { seen[j - W] = 1; stack[sp++] = j - W; }
      if (y < H - 1 && grow(j + W)) { seen[j + W] = 1; stack[sp++] = j + W; }
    }
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    if (w >= lo && w <= hi && h >= lo && h <= hi && Math.abs(w - h) <= Math.max(3, Math.max(w, h) * 0.25) && n >= w * h * 0.85) out.push({ x1: x0, y1: y0, x2: x1 + 1, y2: y1 + 1 });
  }
  return out;
}
function findBadges(P) {
  const { W, H } = P, hT = P.hT || 40, minRun = Math.max(10, Math.round(hT * 0.5)), gap = Math.round(hT * 1.1), rects = [];
  const blue = i => { const r = P.rgb[i * 4], g = P.rgb[i * 4 + 1], b = P.rgb[i * 4 + 2]; return b >= 150 && b - r >= 90 && b - g >= 40; };
  let open = [];
  for (let y = 0; y < H; y++) {
    const runs = []; let x = 0;
    while (x < W) {
      if (!blue(y * W + x)) { x++; continue; }
      let e = x + 1; while (e < W && blue(y * W + e)) e++;
      if (e - x >= minRun) { const last = runs[runs.length - 1]; if (last && x - last[1] <= gap) last[1] = e; else runs.push([x, e]); }
      x = e;
    }
    const next = [];
    for (const [a, e] of runs) {
      const o = open.find(o => Math.min(o.x2, e) - Math.max(o.x1, a) > (e - a) * 0.4);
      if (o) { o.x1 = Math.min(o.x1, a); o.x2 = Math.max(o.x2, e); o.y2 = y; next.push(o); open.splice(open.indexOf(o), 1); }
      else next.push({ x1: a, x2: e, y1: y, y2: y });
    }
    for (const o of open) rects.push(o);
    open = next;
  }
  rects.push(...open);
  return rects.filter(r => r.y2 - r.y1 >= hT * 0.45 && r.x2 - r.x1 >= hT * 0.8).map(r => Object.assign(r, { tab: r.x1 < W * 0.12 && r.x2 < W * 0.25 && r.y2 - r.y1 < hT * 1.8 }));
}
/* small green patches one line tall: a replacement box under a red word ("↳ &&", "↳ const"),
   often with only a faint outline. A green line right under a red line of the same width is a
   removed and added pair instead, and stays code. */
function findGreenBoxes(P) {
  const { W, H, bg } = P, hT = P.hT || 40, minRun = Math.round(hT * 0.5), gap = Math.round(hT * 1.2), rects = [];
  const green = (x, y) => { const c = px(P, x, y); return dist(c, bg) >= 12 && tint(c, bg) === 'ins'; };
  const open = [];
  for (let y = 0; y < H; y++) {
    const runs = []; let x = 0;
    while (x < W) {
      if (!green(x, y)) { x++; continue; }
      let e = x + 1; while (e < W && green(e, y)) e++;
      if (e - x >= minRun) { const last = runs[runs.length - 1]; if (last && x - last[1] <= gap) last[1] = e; else runs.push([x, e]); }
      x = e;
    }
    /* (rows of text inside the patch break it up: a patch stays open across them) */
    for (const [a, e] of runs) {
      const o = open.find(o => Math.min(o.x2, e) - Math.max(o.x1, a) > Math.min(e - a, o.x2 - o.x1) * 0.5);
      if (o) { o.x1 = Math.min(o.x1, a); o.x2 = Math.max(o.x2, e); o.y2 = y; o.seen = y; }
      else open.push({ x1: a, x2: e, y1: y, y2: y, seen: y });
    }
    for (const o of open.filter(o => y - o.seen > hT * 0.9)) { rects.push(o); open.splice(open.indexOf(o), 1); }
  }
  rects.push(...open);
  const out = [];
  for (const r of rects) {
    const h = r.y2 - r.y1, w = r.x2 - r.x1;
    if (h < hT * 0.45 || h > hT * 1.7 || w < hT * 0.6 || w > W * 0.5) continue;
    let f = 0, fn = 0;
    for (let y = r.y1; y <= r.y2; y += 2) for (let x = r.x1; x < r.x2; x += 2) { fn++; if (green(x, y)) f++; }
    if (f < fn * 0.5) continue;
    /* the same row either side must be plain: a green patch inside a highlighted line is
       highlighted text, not a box */
    let side = 0;
    for (const y of [r.y1 + 3, r.y2 - 3]) for (let x = Math.round(r.x1 - hT * 6); x < r.x2 + hT * 6; x += 3) {
      if (x < 0 || x >= W || (x > r.x1 - hT * 1.5 && x < r.x2 + hT * 0.5)) continue;
      const c = px(P, x, y); if (dist(c, bg) > 18 && /^(del|ins)$/.test(tint(c, bg))) side++;
    }
    if (side >= 8) continue;
    /* a red highlight just above: columns red for most of a line's height (red letters aren't) */
    let n = 0, sy = 0, rx1 = 1e9, rx2 = -1;
    const ya = Math.max(0, Math.round(r.y1 - hT * 1.6)), yb = r.y1 - 1;
    for (let x = Math.max(0, Math.round(r.x1 - hT * 3)); x < Math.min(W, Math.round(r.x2 + hT)); x += 2) {
      let run = 0, best = 0, end = 0;
      for (let y = ya; y < yb; y++) { const c = px(P, x, y); if (dist(c, bg) > 18 && tint(c, bg) === 'del') { run++; if (run > best) { best = run; end = y; } } else run = 0; }
      if (best >= hT * 0.85) { n++; sy += end - best / 2; rx1 = Math.min(rx1, x); rx2 = Math.max(rx2, x); }
    }
    if (n < 4) continue;
    if (rx2 - rx1 >= w * 0.7 && Math.abs(rx1 - r.x1) < hT * 0.4) continue;   /* a removed and added pair: both start where the line does */
    out.push({ x1: r.x1, y1: r.y1, x2: r.x2, y2: r.y2, t: 1, kind: 'replacement', anchorY: sy / n });
  }
  return out;
}
/* wipe a rectangle's outline (or the whole of it) from the reading copy */
function wipeOutline(P, b, pad) {
  const t = (b.t || 1) + (pad || 2);
  blank(P, b.x1 - 2, b.y1 - 2, b.x2 + 2, b.y1 + t);
  blank(P, b.x1 - 2, b.y2 - t, b.x2 + 2, b.y2 + 2);
  blank(P, b.x1 - 2, b.y1 - 2, b.x1 + t, b.y2 + 2);
  blank(P, b.x2 - t, b.y1 - 2, b.x2 + 2, b.y2 + 2);
}

/* ---------- words back into lines ---------- */
const median = a => { if (!a.length) return 0; const b = [...a].sort((p, q) => p - q), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
function words(tsv) {
  const out = [];
  for (const line of tsv.split('\n')) {
    const c = line.split('\t');
    if (c.length < 12 || c[0] !== '5') continue;
    const t = c.slice(11).join('\t').trim();
    if (!t) continue;
    out.push({ key: c[2] + '.' + c[3] + '.' + c[4], x: +c[6], y: +c[7], w: +c[8], h: +c[9], conf: +c[10], t });
  }
  return out;
}
/* underscores: flat runs of ink just under the baseline, between x0 and x1. Each run is
   { x: its left edge, n: how many underscores in a row it is }. */
function underscoreRuns(P, x0, x1, base, fh, cw) {
  if (!P || !P.gray || x1 - x0 < cw * 0.5) return [];
  const a = Math.max(0, Math.floor(x0)), b = Math.min(P.W, Math.ceil(x1));
  const y0 = Math.max(0, Math.round(base + Math.max(2, fh * 0.06))), y1 = Math.min(P.H - 1, Math.round(base + fh * 0.45));
  /* ink is measured against the row's own background, so highlighted lines work too */
  const hist = new Uint32Array(32);
  for (let y = y0; y <= y1; y += 2) for (let x = a; x < b; x += 2) hist[P.gray[y * P.W + x] >> 3]++;
  let mode = 31; for (let i = 0; i < 32; i++) if (hist[i] > hist[mode]) mode = i;
  const cut = Math.min(140, mode * 8 + 4 - 70), ink = (x, y) => P.gray[y * P.W + x] < cut;
  /* the stroke is read on the one row under the text with the longest flat runs */
  let best = null, bestLen = 0;
  for (let y = y0; y <= y1; y++) {
    const segs = []; let run = 0, len = 0;
    for (let x = a; x <= b; x++) {
      if (x < b && ink(x, y)) { run++; continue; }
      if (run >= cw * 0.7) { segs.push({ x: x - run, e: x }); len += run; }
      run = 0;
    }
    if (len > bestLen) { bestLen = len; best = segs; best.y = y; }
  }
  if (!best) return [];
  /* underscores side by side can leave a hairline gap: join them */
  const runs = [];
  for (const g of best) { const last = runs[runs.length - 1]; if (last && g.x - last.e < cw * 0.4) last.e = g.e; else runs.push({ x: g.x, e: g.e }); }
  /* the edge of a highlighted line is a long rule, not an underscore */
  const rowY = best.y;
  const long = r => { let l = r.x, e = r.e; while (l > 0 && ink(l - 1, rowY)) l--; while (e < P.W && ink(e, rowY)) e++; return (e - l) - (r.e - r.x) > cw * 1.5; };
  /* an underscore has nothing drawn above it; the bottom of a g or y does */
  const yt = Math.max(0, Math.round(base - fh * 0.45)), yb = Math.round(base - Math.max(2, fh * 0.1));
  return runs.filter(r => !long(r)).filter(r => {
    const l = Math.round(r.x + (r.e - r.x) * 0.2), m = Math.round(r.e - (r.e - r.x) * 0.2); let n = 0, all = 0;
    for (let y = yt; y <= yb; y++) for (let x = l; x < m; x++) { all++; if (ink(x, y)) n++; }
    return !all || n / all < 0.06;
  }).map(r => ({ x: r.x, n: Math.max(1, Math.floor((r.e - r.x) / cw + 0.35)) }));   /* a bracket can touch the end of the stroke */
}
/* blank columns at least most of a character wide inside a word: a space the reader missed */
function blankGaps(P, x0, x1, y0, y1, cw, shear) {
  if (!P || !P.gray) return [];
  const a = Math.max(0, Math.floor(x0)), b = Math.min(P.W, Math.ceil(x1)), t = Math.max(0, Math.floor(y0)), e = Math.min(P.H - 1, Math.ceil(y1)), ym = (t + e) / 2;
  const out = []; let run = 0;
  for (let x = a; x <= b; x++) {
    let blank = x < b;
    if (blank) for (let y = t; y <= e; y++) { const xx = Math.round(x + (ym - y) * (shear || 0)); if (xx >= 0 && xx < P.W && P.gray[y * P.W + xx] < 140) { blank = false; break; } }
    if (blank) { run++; continue; }
    if (run >= cw * 0.85 && x - run > a && x < b) out.push({ x: x - run, w: run });
    run = 0;
  }
  return out.sort((p, q) => q.w - p.w);
}
function layoutRows(tsv, P, cwHint) {
  const ws = words(tsv);
  if (!ws.length) return null;
  /* one entry per line the reader found, top to bottom */
  const byKey = new Map();
  for (const w of ws) { if (!byKey.has(w.key)) byKey.set(w.key, []); byKey.get(w.key).push(w); }
  let lines = [...byKey.values()].map(l => { l.sort((a, b) => a.x - b.x); const top = Math.min(...l.map(w => w.y)), bot = Math.max(...l.map(w => w.y + w.h)); return { words: l, mid: (top + bot) / 2 }; });
  lines.sort((a, b) => a.mid - b.mid);
  /* character width: the slope of word width against word length, taken as the middle of the
     slopes between pairs of words, so odd boxes and the space around glyphs don't skew it */
  const sure = ws.filter(w => w.conf >= 60 && w.t.length >= 2 && w.t.length <= 40).slice(0, 240), slopes = [];
  for (let i = 0; i < sure.length; i++) for (let j = i + 1; j < sure.length; j++) {
    const dn = sure[i].t.length - sure[j].t.length; if (Math.abs(dn) >= 3) slopes.push((sure[i].w - sure[j].w) / dn);
  }
  let cw = slopes.length >= 10 ? median(slopes) : 0;
  if (cwHint && (slopes.length < 30 || !(cw > 2))) cw = cwHint;   /* a few words (a suggestion box): the code's own width */
  if (!(cw > 2)) cw = median(ws.filter(w => w.t.length >= 3).map(w => w.w / (w.t.length - 0.25))) || median(ws.map(w => w.w / w.t.length)) || 10;
  const fh = median(ws.map(w => w.h)) || cw * 1.6;
  /* the line pitch, from the most common gap between neighbouring lines */
  const gaps = lines.slice(1).map((l, i) => l.mid - lines[i].mid).filter(g => g > fh * 0.6);
  const g0 = gaps.length ? [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length * 0.25)] : fh * 1.6;
  const pitch = median(gaps.filter(g => g >= g0 * 0.75 && g <= g0 * 1.3)) || g0;
  /* each found line lands on an editor row; lines on the same row (side panels) join up */
  /* (the grid is set by the line most others fall in step with, not the first one found: that can
     be a tab bar or a title, off the grid) */
  let anchor = lines[0], fit = -1;
  for (const a of lines) { const n = lines.filter(l => { const f = (l.mid - a.mid) / pitch; return Math.abs(f - Math.round(f)) < 0.2; }).length; if (n > fit) { fit = n; anchor = a; } }
  const first = Math.min(...lines.map(l => Math.round((l.mid - anchor.mid) / pitch)));
  const mid0 = anchor.mid + first * pitch, rows = new Map();
  for (const l of lines) { const r = Math.max(0, Math.round((l.mid - mid0) / pitch)); if (!rows.has(r)) rows.set(r, []); rows.get(r).push(...l.words); }
  for (const r of rows.values()) r.sort((a, b) => a.x - b.x);
  const last = Math.max(...rows.keys());
  /* line numbers: a number at the start of most rows, right-aligned in a column */
  const lead = [...rows.entries()].map(([r, l]) => ({ r, w: l[0] })).filter(o => /^\d{1,5}$/.test(o.w.t));
  const right = median(lead.map(o => o.w.x + o.w.w));
  /* a number read together with the code next to it ("11}") is split back in two */
  if (lead.length >= 2) for (const l of rows.values()) {
    const w = l[0], m = w && /^(\d{1,5})(\D\S*)$/.exec(w.t);
    if (!m) continue;
    if (w.x > right - cw * 0.3) continue;   /* it must start in the gutter */
    const restW = Math.max(cw * 0.5, (m[2].length - 0.25) * cw);
    l.splice(0, 1, Object.assign({}, w, { t: m[1], w: right - w.x }), Object.assign({}, w, { t: m[2], x: w.x + w.w - restW, w: restW }));
    lead.push({ r: [...rows.entries()].find(([, v]) => v === l)[0], w: l[0] });
  }
  const gut = lead.filter(o => Math.abs(o.w.x + o.w.w - right) <= cw * 1.5);
  /* (a number misread as letters still counts when it sits in the gutter column) */
  /* a gutter: numbers down most rows, or a few that count up with the rows (lines of a
     suggestion several lines long have none) */
  const rising = gut.length >= 2 && gut.slice(1).every((o, i) => +o.w.t - +gut[i].w.t > 0 && +o.w.t - +gut[i].w.t <= (o.r - gut[i].r) + 1);
  const gutter = gut.length >= Math.max(2, rows.size * 0.5) || (rising && gut.length >= Math.max(2, rows.size * 0.15)), nums = new Map();
  if (gutter) for (const [r, l] of rows) {
    /* everything that starts in the gutter column: a number, or a number misread (it can come in pieces) */
    while (l.length) {
      const w = l[0], digits = /^\d{1,5}$/.test(w.t);
      if (!(w.x < right - cw * 0.3 && w.t.length <= 5 && (digits || w.x + w.w <= right + cw * 0.6))) break;
      if (digits || !nums.has(r)) nums.set(r, digits ? +w.t : null);
      l.shift();
    }
  }
  /* where the code starts: the leftmost column that several rows share */
  /* where the code starts: the leftmost word that is real text, not a mark in the gutter */
  const real = w => w.conf >= 50 && (w.t.length >= 2 || /[A-Za-z0-9]/.test(w.t));
  const firsts = [...rows.values()].filter(l => l.length).map(l => l.find(real) || l[0]);
  const lefts = firsts.map(w => w.x).sort((a, b) => a - b);
  const x0 = lefts.length ? lefts[0] : 0;
  /* the baseline of a row: the bottom of words with no descenders; rows without such words
     use the usual distance between the top of a row and its baseline */
  const onBase = w => /[A-Za-z0-9]/.test(w.t) && /^[A-Za-z0-9.:'"!?=+*<>#%&-]+$/.test(w.t) && !/[gjpqy]/.test(w.t);
  /* (the lower middle value: a box that takes in a dropped underscore reaches lower than the rest) */
  const lowMid = a => { const b = [...a].sort((p, q) => p - q); return b[(b.length - 1) >> 1]; };
  const drops = [...rows.values()].map(l => { const c = l.filter(onBase); return c.length ? lowMid(c.map(w => w.y + w.h)) - Math.min(...l.map(w => w.y)) : null; }).filter(v => v != null);
  const drop = median(drops) || fh;
  const baseOf = l => { const c = l.filter(onBase); return c.length ? lowMid(c.map(w => w.y + w.h)) : Math.min(...l.map(w => w.y)) + drop; };
  /* rebuild each row in its columns */
  const out = [];
  for (let r = 0; r <= last; r++) {
    let l = (rows.get(r) || []).filter(w => w.x + w.w > x0 - cw * 0.3);   /* gutter marks left of the code are dropped */
    /* an icon at the start of a line (a light bulb, a sparkle) read as a mark */
    if (l.length > 1 && l[0].t.length === 1 && !/[A-Za-z0-9}\])>({\[<#\/*@"'`.\-+!&|=;:,$_~]/.test(l[0].t) && l[1].x - (l[0].x + l[0].w) > cw * 1.2) l = l.slice(1);
    /* a lone unsure mark far from the rest (the edge of a highlight, a scrollbar) is dropped */
    l = l.filter((w, k) => !(k > 0 && k === l.length - 1 && w.x - (l[k - 1].x + l[k - 1].w) > cw * 6 && ((w.t.length === 1 && (w.conf < 50 || /[|!l1I]/.test(w.t))) || (w.t.length <= 3 && w.conf < 40))));
    if (!l.length) { out.push({ text: '', xs: [], r }); continue; }
    /* text far apart on one row (a side panel next to the code) can sit on a different baseline */
    const bases = new Map(); let seg = [];
    const close = () => { const b = baseOf(seg); for (const v of seg) bases.set(v, b); seg = []; };
    l.forEach((w, k) => { if (k && w.x - (l[k - 1].x + l[k - 1].w) > cw * 4) close(); seg.push(w); }); close();
    /* boxes can overlap the next word; trim them */
    for (let k = 0; k < l.length - 1; k++) if (l[k].x + l[k].w > l[k + 1].x) l[k].w = Math.max(cw * 0.5, l[k + 1].x - l[k].x);
    /* the reader often drops underscores: put back the ones drawn in or right next to each word */
    const used = []; let prevEnd = -1e9;
    const parts = l.map((w, k) => {
      const lo = Math.max(prevEnd, w.x - cw * 1.2), hi = Math.min(k < l.length - 1 ? l[k + 1].x : 1e9, w.x + w.w + cw * 1.2);
      const base = bases.get(w), runs = underscoreRuns(P, lo, hi, base, fh, cw).filter(r => r.x + r.n * cw >= w.x - cw * 0.5 && r.x <= w.x + w.w + cw * 0.5 && r.x >= prevEnd - cw * 0.3);
      used.push(...runs);
      let t = w.t; const groups = [...t.matchAll(/_+/g)];
      if (runs.length && runs.length === groups.length) {
        let o = '', i = 0; groups.forEach((g, j) => { o += t.slice(i, g.index) + '_'.repeat(runs[j].n); i = g.index + g[0].length; }); t = o + t.slice(i);
      } else if (runs.length > groups.length) {
        for (const r of [...runs].reverse()) {
          const i = Math.round((r.x - w.x) / cw);
          if (i <= 0) { if (!t.startsWith('_')) t = '_'.repeat(r.n) + t; }
          else if (i >= t.length) { if (!t.endsWith('_')) t += '_'.repeat(r.n); }
          else if (!t.slice(Math.max(0, i - 1), i + 2).includes('_')) t = t.slice(0, i) + '_'.repeat(r.n) + t.slice(i);
        }
      }
      /* one l read as two ("modeLl"), when the word is too long for its width */
      if (t.length > Math.round((w.w + cw * 0.25) / cw) && /lL|Ll|Il|lI/.test(t)) t = t.replace(/lL|Ll|Il|lI/, 'l');
      /* "||" read as one or two thin letters */
      if (/^[|Il1!]{1,2}$/.test(t) && Math.round((w.w + cw * 0.25) / cw) === 2) t = '||';
      /* one bracket read as two characters ("4}"): keep the bracket */
      if (w.w < cw * 1.3 && t.length === 2 && /[\])}]$/.test(t)) t = t[1];
      else if (w.w < cw * 1.3 && t.length === 2 && /^[\[({]/.test(t)) t = t[0];
      /* two words read as one ("thrownew"): put the space back where the gap is */
      const cells = Math.round((w.w + cw * 0.25) / cw);
      if (cells > t.length && !runs.length) {
        let gaps = blankGaps(P, w.x, w.x + w.w, w.y, w.y + w.h, cw);
        if (!gaps.length) gaps = blankGaps(P, w.x, w.x + w.w, w.y, w.y + w.h, cw, 0.2);   /* italic letters lean */
        gaps = gaps.slice(0, cells - t.length).sort((p, q) => q.x - p.x);
        for (const g of gaps) { const i = Math.round((g.x + g.w / 2 - w.x) / cw - 0.5); if (i > 0 && i < t.length && t[i] !== ' ' && t[i - 1] !== ' ') t = t.slice(0, i) + ' ' + t.slice(i); }
      }
      const x = Math.min(w.x, ...runs.map(r => r.x)), end = Math.max(w.x + w.w, ...runs.map(r => r.x + r.n * cw));
      prevEnd = end;
      return { t, x, end, base };
    });
    let s = '', endX = x0, prev = null; const xs = [];
    for (const q of parts) {
      if (!s) { const n = Math.max(0, Math.round((q.x - x0) / cw)); s = ' '.repeat(n); for (let i = 0; i < n; i++) xs.push(x0 + (i + 0.5) * cw); }   /* indentation */
      else {
        /* spaces between words: from where each word starts on the character grid, checked against the gap */
        const gapPx = q.x - endX;
        const sw = ((P && P.swatches) || []).filter(b => b.x1 >= endX - cw * 0.5 && b.x2 <= q.x + cw * 0.5 && b.y2 > q.base - fh && b.y1 < q.base).reduce((a, b) => a + (b.x2 - b.x1) * 1.2, 0);
        let n = Math.max(sw ? 1 : 0, Math.round((q.x - prev.x - sw) / cw - prev.t.length));
        if (gapPx < cw * 0.3) n = 0; else if (!n && gapPx > cw * 1.3) n = 1;
        const gap = Array(n).fill(' ');
        for (const r of underscoreRuns(P, endX, q.x, q.base, fh, cw)) if (!used.some(u => r.x < u.x + u.n * cw && r.x + r.n * cw > u.x)) {
          const j = Math.max(0, Math.min(n - 1, Math.round((r.x - endX - cw * 0.15) / cw)));
          for (let k = j; k < Math.min(n, j + r.n); k++) gap[k] = '_';
        }
        s += gap.join(''); for (let k = 0; k < n; k++) xs.push(endX + (k + 0.5) * (q.x - endX) / n);
      }
      /* where each character sits, so colours can be read under it */
      const step = Math.min(cw * 1.2, Math.max(cw * 0.8, (q.end - q.x) / Math.max(0.75, q.t.length - 0.25)));
      for (let i = 0; i < q.t.length; i++) xs.push(q.x + (i + 0.5) * step);
      s += q.t; endX = q.end; prev = q;
    }
    const text = fixCode(s.replace(/\s+$/, ''));
    out.push({ text, xs: xs.slice(0, text.length), r });
  }
  for (const o of out) { o.num = nums.has(o.r) ? nums.get(o.r) : undefined; o.yc = mid0 + o.r * pitch; }
  return { rows: out, cw, fh, pitch, x0, gutter, numRight: gutter ? right : null };
}
/* ---------- highlights ----------
   For each row: the colour behind it (a red or green band marks a removed or added line), the
   colour behind each character (a stronger patch marks removed or added text), a stroke through
   the middle of the letters (crossed-out text), and faded gray letters at the end of a line
   (ghost text, often right after the text cursor). */
function decorate(L, P, opts) {
  const { cw, pitch } = L, half = pitch / 2, boxes = (opts && opts.boxes) || [];
  const rows = L.rows.map(o => ({ kinds: Array(o.text.length).fill('code'), line: null, cursor: null, struck: false }));
  const modeOf = (cols, need) => { let best = null, bn = 0; for (const a of cols) { if (!a) continue; const n = cols.filter(b => b && dist(a, b) <= 6).length; if (n > bn) { bn = n; best = a; } } return bn >= (need || 1) ? best : null; };
  /* the colour behind each column of a row, read just inside its top and bottom edges (most of
     six readings must agree, so a tall letter reaching the edge doesn't count) */
  const backOf = o => {
    const ys = [-0.9, -0.78, -0.66, -0.54, 0.54, 0.66, 0.78, 0.9].map(f => Math.round(o.yc + half * f));
    return x => modeOf(ys.map(y => px(P, x, y)), 3);
  };
  /* how strongly each character stands out from what is behind it, and in what colour */
  const inkOf = (o, i, back) => {
    const x0 = Math.round(o.xs[i] - cw * 0.32), x1 = Math.round(o.xs[i] + cw * 0.32), y0 = Math.round(o.yc - half * 0.62), y1 = Math.round(o.yc + half * 0.62);
    const ds = [];
    for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) { const c = px(P, x, y); ds.push([dist(c, back), c]); }
    ds.sort((a, b) => b[0] - a[0]);
    const top = ds.slice(0, Math.max(3, Math.floor(ds.length * 0.08)));
    const c = [0, 1, 2].map(k => top.reduce((a, d) => a + d[1][k], 0) / top.length);
    return { contrast: top[Math.floor(top.length / 2)][0], c };
  };
  /* the cursor bars found while preparing the picture, on a row between xa and xb (the most
     contrasting first) */
  const barNear = (o, xa, xb) => (P.bars || []).filter(b => b.x >= xa && b.x <= xb && (b.y0 + b.y1) / 2 > o.yc - half && (b.y0 + b.y1) / 2 < o.yc + half).sort((p, q) => p.dark - q.dark)[0];
  /* a row with no line number is an added line, unless the numbers around it leave room for it
     (its number was there but not read) */
  const unread = ri => {
    let a = ri - 1, b = ri + 1;
    while (a >= 0 && typeof L.rows[a].num !== 'number') a--;
    while (b < L.rows.length && typeof L.rows[b].num !== 'number') b++;
    return a >= 0 && b < L.rows.length && L.rows[b].num - L.rows[a].num - 1 >= b - a - 1;
  };
  const all = [];
  L.rows.forEach((o, ri) => {
    const R = rows[ri], back = backOf(o);
    /* the row's own colour: from the empty part after the text, or else from behind the text
       itself (the next edit widget colours only the part of a line it covers) */
    let a = o.text ? Math.round(o.xs[o.text.length - 1] + cw * 2) : Math.round(L.x0), e = (P.panel ? P.panel.x2 : P.W) - 4;
    for (const b of [...boxes, ...(P.badges || [])]) if (o.yc > b.y1 - half && o.yc < b.y2 + half && b.x1 > a) e = Math.min(e, b.x1 - 4);
    if (e - a < cw * 3) { a = Math.round(L.x0); }
    const cols = []; for (let x = a; x < e; x += Math.max(1, Math.round(cw / 3))) cols.push(back(x));
    let band = (cols.length && modeOf(cols)) || P.bg;
    const covered = x => [...boxes, ...(P.swatches || [])].some(b => x > b.x1 - cw * 0.3 && x < b.x2 + cw * 0.3 && o.yc + half * 0.5 > b.y1 && o.yc - half * 0.5 < b.y2) ||
      (P.badges || []).some(b => x > b.x1 && x < b.x2 && o.yc > b.y1 - half && o.yc < b.y2 + half);
    const cell = o.xs.map(x => { if (covered(x)) return null; const c = []; for (let k = -2; k <= 2; k++) c.push(back(Math.round(x + k * cw * 0.17))); return modeOf(c, 3); });
    const lead = o.text.length - o.text.trimStart().length, inText = cell.slice(lead).filter(Boolean);
    const under = modeOf(inText);
    let bandK = tint(band, P.bg);
    if (under && inText.filter(c => dist(c, under) <= 6).length >= inText.length * 0.5 && /^(none|neutral)$/.test(bandK) && /^(del|ins)$/.test(weakTint(under, P.bg))) { band = under; bandK = weakTint(under, P.bg); }
    R.band = bandK; R.bandC = band;
    /* each character: the colour behind it (a stronger patch is highlighted text), and its ink */
    o.text.split('').forEach((ch, i) => {
      const k = cell[i] ? tint(cell[i], band) : 'none';
      if (k === 'del') R.kinds[i] = 'hl';
      else if (k === 'ins') R.kinds[i] = 'ins';
      if (ch !== ' ') { const ink = inkOf(o, i, cell[i] || band); all.push(ink.contrast); (R.ink = R.ink || [])[i] = ink; }
    });
    /* one plain character inside a highlight belongs to it; a highlight one character long that
       is part of a word is a speck, not a highlight */
    for (let i = 1; i < R.kinds.length - 1; i++) if (R.kinds[i] === 'code' && o.text[i] !== ' ' && R.kinds[i - 1] !== 'code' && R.kinds[i - 1] === R.kinds[i + 1]) R.kinds[i] = R.kinds[i - 1];
    for (let i = 0; i < R.kinds.length; i++) if (R.kinds[i] !== 'code' && R.kinds[i - 1] !== R.kinds[i] && R.kinds[i + 1] !== R.kinds[i] && ((/\w/.test(o.text[i - 1] || '') && R.kinds[i - 1] === 'code') || (/\w/.test(o.text[i + 1] || '') && R.kinds[i + 1] === 'code'))) R.kinds[i] = 'code';
    if (bandK === 'del') R.line = 'ldel';
    else if (bandK === 'ins') {
      if (!L.gutter || (o.num === undefined && !unread(ri))) R.line = 'ladd';
      else if (!R.kinds.some(k => k === 'ins')) R.kinds = R.kinds.map((k, i) => o.text[i] === ' ' && (i === 0 || o.text.slice(0, i).trim() === '') ? k : 'ins');
    }
    /* crossed out: the strokes found while preparing the picture */
    for (const k of P.strikes || []) {
      const ym = (k.y0 + k.y1) / 2;
      if (ym < o.yc - half || ym > o.yc + half) continue;
      const idx = o.xs.map((v, i) => i).filter(i => o.xs[i] > k.x0 - cw * 0.2 && o.xs[i] < k.x1 + cw * 0.2);
      if (idx.length) { for (const i of idx) R.kinds[i] = R.kinds[i] === 'hl' || R.kinds[i] === 'delhl' ? 'delhl' : 'del'; R.struck = true; }
    }
  });
  /* ghost text: faded gray letters that run to the end of a line. A whole line of it counts when
     the ghost text carries on from the line before or into the line after (a suggestion of
     several lines). The comparison is with the brighter text, since ghost text can be most of it. */
  const sorted = all.slice().sort((a, b) => a - b), ref = sorted[Math.floor(sorted.length * 0.75)] || 1;
  /* (or gray with no colour of its own, and well short of full contrast with the background:
     that holds even when most of the picture is ghost text) */
  const gray = c => Math.max(...c) - Math.min(...c) < 16, span = Math.max(...P.bg.map(v => Math.max(v, 255 - v)));
  const trail = L.rows.map((o, ri) => {
    const R = rows[ri]; if (!R.ink || !o.text.trim()) return null;
    const isGhost = i => { const g = R.ink[i]; return g && (g.contrast < ref * 0.62 || (gray(g.c) && g.contrast < span * 0.45)) && tint(g.c, P.bg) !== 'del' && tint(g.c, P.bg) !== 'ins' && R.kinds[i] === 'code'; };
    const chars = [...o.text].map((ch, i) => i).filter(i => o.text[i] !== ' ');
    let k = chars.length;
    while (k > 0 && isGhost(chars[k - 1])) k--;
    if (chars.length - k < 1 || (chars.length - k < 2 && k > 0)) return null;
    const from = chars[k];
    if (/^(\/\/|#|\/\*|--)/.test(o.text.slice(from))) return null;
    return { from, whole: k === 0 };
  });
  const near = (ri, d) => { for (let j = ri + d; j >= 0 && j < L.rows.length; j += d) if (L.rows[j].text.trim()) return j; return -1; };
  L.rows.forEach((o, ri) => {
    const t = trail[ri]; if (!t) return;
    const R = rows[ri], p = near(ri, -1), n = near(ri, 1);
    if (t.whole && !(p >= 0 && rows[p].ghostEnd) && !(n >= 0 && trail[n] && trail[n].whole)) return;
    const from = t.from;
    for (let i = from; i < o.text.length; i++) R.kinds[i] = 'ghost';
    R.ghostEnd = true;
    /* the text cursor: a tall thin bar just before the ghost text (the reader may have read it as a letter) */
    if (P.gray && !t.whole) {
      const xb = o.xs[from] - cw * 0.5, bb = barNear(o, xb - cw * 0.6, xb + cw * 0.35);
      for (let x = Math.round(xb - cw * 0.6); x <= Math.round(xb + cw * 0.35); x++) {
        let run = 0, best = 0;
        if (bb) { if (x < bb.x) continue; best = pitch; }
        else for (let y = Math.round(o.yc - half); y <= Math.round(o.yc + half); y++) { if (P.gray[y * P.W + x] < 120) { run++; best = Math.max(best, run); } else run = 0; }
        if (best >= pitch * 0.62) {
          R.cursor = from;
          const j = from - 1;
          if (j >= 0 && /[|lI1!i\[\]]/.test(o.text[j]) && Math.abs(o.xs[j] - x) < cw * 0.6) { o.text = o.text.slice(0, j) + o.text.slice(j + 1); o.xs.splice(j, 1); R.kinds.splice(j, 1); R.cursor = j; }
          /* a space the reader lost next to the cursor */
          const c = R.cursor;
          if (c > 0 && o.text[c - 1] !== ' ' && o.xs[c] - o.xs[c - 1] >= cw * 1.6) {
            o.text = o.text.slice(0, c) + ' ' + o.text.slice(c); o.xs.splice(c, 0, (o.xs[c - 1] + o.xs[c]) / 2); R.kinds.splice(c, 0, 'code'); R.cursor = c + 1;
          }
          break;
        }
      }
    }
  });
  /* the cursor at the end of the line a suggestion of several lines follows */
  L.rows.forEach((o, ri) => {
    const R = rows[ri], n = near(ri, 1);
    if (!P.gray || R.ghostEnd || !o.text.trim() || n < 0 || !rows[n].ghostEnd || !(trail[n] && trail[n].whole)) return;
    let end = o.text.length;
    if (/[|lI1]$/.test(o.text) && end > 1) {   /* the reader read the cursor as a letter */
      const x = o.xs[end - 1]; let run = 0, best = 0;
      for (let y = Math.round(o.yc - half); y <= Math.round(o.yc + half); y++) { if (P.gray[y * P.W + Math.round(x)] < 120) { run++; best = Math.max(best, run); } else run = 0; }
      if (best >= pitch * 0.62) { o.text = o.text.slice(0, -1); o.xs.pop(); R.kinds.pop(); R.cursor = end - 1; return; }
    }
    const xa = Math.round(o.xs[end - 1] + cw * 0.3), xb = Math.round(o.xs[end - 1] + cw * 1.4);
    if (barNear(o, xa, xb)) { R.cursor = end; return; }
    for (let x = xa; x <= xb; x++) {
      let run = 0, best = 0;
      for (let y = Math.round(o.yc - half); y <= Math.round(o.yc + half); y++) { if (P.gray[y * P.W + x] < 120) { run++; best = Math.max(best, run); } else run = 0; }
      if (best >= pitch * 0.62) { R.cursor = end; break; }
    }
  });
  /* the Tab arrow: VS Code's next edit marker, a filled badge in the gutter left of where the code
     starts (blue, or another colour in some themes). It goes on the one line its middle lines up
     with. */
  const marks = (P.badges || []).filter(b => b.x1 < L.x0 - cw * 0.2 && b.y2 - b.y1 < pitch * 1.6).map(b => (b.y1 + b.y2) / 2);
  if (!marks.length) {
    const xa = Math.round(L.numRight != null ? L.numRight + cw * 0.25 : L.x0 - cw * 3), xb = Math.round(L.x0 - cw * 0.35);
    if (xb - xa >= cw * 0.8) L.rows.forEach((o, ri) => {
      const band = rows[ri].bandC || P.bg, y0 = Math.round(o.yc - half * 0.7), y1 = Math.round(o.yc + half * 0.7);
      let n = 0, run = 0, best = 0;
      for (let x = Math.max(0, xa); x <= xb; x++) {
        let col = 0;
        for (let y = y0; y <= y1; y++) { const c = px(P, x, y); if (dist(c, P.bg) >= 28 && dist(c, band) >= 28) col++; }
        n += col; if (col >= (y1 - y0 + 1) * 0.5) { run++; best = Math.max(best, run); } else run = 0;
      }
      if (n >= (xb - xa + 1) * (y1 - y0 + 1) * 0.3 && best >= cw * 0.8) marks.push(o.yc);
    });
  }
  for (const yc of marks) {
    let best = -1;
    L.rows.forEach((o, ri) => { if (best < 0 || Math.abs(o.yc - yc) < Math.abs(L.rows[best].yc - yc)) best = ri; });
    if (best >= 0 && Math.abs(L.rows[best].yc - yc) < pitch * 0.6) rows[best].tab = true;
  }
  /* a thin bar the full height of the line, read as a letter: at the end of a line it is the text
     cursor; at the start, a mark in the margin */
  const tallBar = (o, x) => {
    if (!P.gray) return false;
    if (barNear(o, x - cw * 0.45, x + cw * 0.45)) return true;
    for (let xx = Math.round(x - cw * 0.45); xx <= Math.round(x + cw * 0.45); xx++) {
      if (xx < 0 || xx >= P.W) continue;
      let run = 0, best = 0;
      for (let y = Math.max(0, Math.round(o.yc - pitch * 0.8)); y <= Math.min(P.H - 1, Math.round(o.yc + pitch * 0.8)); y++) { if (P.gray[y * P.W + xx] < 120) { run++; best = Math.max(best, run); } else run = 0; }
      if (best >= pitch * 0.88) return true;
    }
    return false;
  };
  L.rows.forEach((o, ri) => {
    const R = rows[ri];
    if (R.cursor == null && o.text.length > 1) {
      const j = o.text.length - 1;
      if (/[|lI1!\]]/.test(o.text[j]) && !/[A-Za-z0-9_]/.test(o.text[j - 1]) && R.kinds[j] !== 'ghost' && tallBar(o, o.xs[j])) {
        o.text = o.text.slice(0, j).replace(/\s+$/, ''); o.xs.length = o.text.length; R.kinds.length = o.text.length; R.cursor = o.text.length;
      }
    }
    /* a cursor bar wiped before reading, anywhere along the text */
    if (R.cursor == null && o.text.trim()) {
      const b = barNear(o, o.xs[0] - cw, o.xs[o.text.length - 1] + cw * 1.5);
      if (b) { let i = o.xs.findIndex(x => x > b.x); if (i < 0) i = o.text.length; R.cursor = i; }
    }
    const j0 = o.text.length - o.text.trimStart().length;
    if (j0 < o.text.length - 1 && /[|lI1!\[]/.test(o.text[j0]) && o.text[j0 + 1] === ' ' && tallBar(o, o.xs[j0])) {
      o.text = o.text.slice(0, j0) + ' ' + o.text.slice(j0 + 1);
      if (R.cursor != null && R.cursor <= j0) R.cursor = null;
    }
  });
  return rows;
}
/* rows, highlights and boxes into the restyler's code: { start, lang, rows: [{ segs, box }] } */
function segsOf(o, R) {
  const segs = [];
  if (R.line) segs.push({ t: '', k: R.line });
  if (R.tab) segs.push({ t: '', k: 'tab' });
  const kinds = R.kinds.slice(), text = o.text;
  for (let i = 0; i <= text.length; i++) {
    if (R.cursor === i) segs.push({ t: '', k: 'cursor' });
    if (i === text.length) break;
    const k = kinds[i] === 'code' || kinds[i] === undefined ? 'code' : kinds[i], last = segs[segs.length - 1];
    if (last && last.k === k && k !== 'cursor') last.t += text[i]; else segs.push({ t: text[i], k });
  }
  /* spaces at either end of a highlight belong to the code around it */
  const out = [];
  for (const g of segs) {
    const styled = ['del', 'hl', 'delhl', 'ins'].includes(g.k);
    if (styled && g.t.trim()) {
      const lead = g.t.match(/^ */)[0], trail = g.t.match(/ *$/)[0];
      if (lead) out.push({ t: lead, k: 'code' });
      out.push({ t: g.t.slice(lead.length, g.t.length - trail.length), k: g.k });
      if (trail) out.push({ t: trail, k: 'code' });
    } else if (styled) out.push({ t: g.t, k: 'code' });
    else out.push(g);
  }
  const merged = [];
  for (const g of out) { const last = merged[merged.length - 1]; if (last && last.k === g.k && g.k === 'code') last.t += g.t; else if (g.t || g.k !== 'code') merged.push(g); }
  return merged;
}
/* a word read once, one confusable letter away from a name the code uses at least twice, is that
   name ("namc" next to "name"). Same length, so highlights stay where they are. */
const CONFUSE = ['ce', 'ao', 'ae', 'il1I|', 'O0', 'S5', 'B8', 'Z2', 'gq', 'uv', 'hb', 'nr', 'tf'];
function snapNames(lists) {
  const count = new Map(), re = /[A-Za-z_][A-Za-z0-9_]{2,}/g, segs = lists.flat().filter(g => g.t);
  for (const g of segs) for (const m of g.t.matchAll(re)) count.set(m[0], (count.get(m[0]) || 0) + 1);
  const known = [...count.entries()].filter(([, n]) => n >= 2).map(([w]) => w);
  const near = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { if (++d > 1 || !CONFUSE.some(g => g.includes(a[i]) && g.includes(b[i]))) return false; } return d === 1; };
  for (const g of segs) g.t = g.t.replace(re, w => { if (count.get(w) > 1) return w; const k = known.find(c => near(w, c)); return k || w; });
}
function assemble(L, D, boxes) {
  if (!L) return { start: 1, lang: 'plain', rows: [] };
  const rows = L.rows.map((o, i) => ({ segs: segsOf(o, D[i]), num: o.num, line: D[i].line, text: o.text, struck: D[i].struck, tab: !!D[i].tab }));
  for (const b of boxes || []) {
    if (!b.L || !b.L.rows.some(o => o.text)) continue;
    const first = b.L.rows.find(o => o.text), y = b.anchorY != null ? b.anchorY : b.oy + first.yc, ri = Math.max(0, Math.min(rows.length - 1, Math.round((y - L.rows[0].yc) / L.pitch)));
    const lines = b.L.rows.map((o, i) => segsOf(o, b.D[i]));
    while (lines.length && !lines[lines.length - 1].length) lines.pop();
    while (lines.length && !lines[0].length) lines.shift();
    rows[ri].box = lines;
    if (b.D.some(R => R.struck)) rows[ri].struck = true;
  }
  snapNames([...rows.map(r => r.segs), ...rows.filter(r => r.box).flatMap(r => r.box)]);
  /* tabs and breadcrumbs above the code: everything before the first numbered line */
  /* (a line with the Tab arrow is code even when its number is hidden behind the arrow's badge) */
  if (L.gutter) { const f = rows.findIndex(r => typeof r.num === 'number' || r.tab); if (f > 0) rows.splice(0, f); }
  const empty = r => !r.text && !r.box && !r.line;
  while (rows.length && empty(rows[rows.length - 1])) rows.pop();
  while (rows.length && empty(rows[0])) rows.shift();
  /* the space every line starts with (the gap between the line numbers and the code, or a tab
     bar further left) is not indentation */
  const lead = segs => { let n = 0; for (const g of segs) { const m = g.t.match(/^ */)[0].length; n += m; if (m < g.t.length) return n; } return Infinity; };
  const cut = Math.min(...rows.map(r => lead(r.segs)));
  if (cut > 0 && cut < Infinity) for (const r of rows) {
    let n = cut;
    for (const g of r.segs) { if (!n) break; const m = Math.min(n, g.t.match(/^ */)[0].length); g.t = g.t.slice(m); n -= m; if (g.t) break; }
    r.segs = r.segs.filter(g => g.t || g.k !== 'code');
  }
  /* the first line number: from the gutter, counting every row but added ones */
  let start = 1;
  if (L.gutter) {
    const votes = new Map(); let seen = 0;
    for (const r of rows) { if (typeof r.num === 'number') { const k = r.num - seen; votes.set(k, (votes.get(k) || 0) + 1); } if (r.line !== 'ladd') seen++; }
    if (votes.size) start = Math.max(1, [...votes.entries()].sort((a, b) => b[1] - a[1])[0][0]);
  }
  return { start, lang: guessLang(rows.map(r => r.text).join('\n')), rows: rows.map(r => r.box ? { segs: r.segs, box: r.box } : { segs: r.segs }), strike: rows.some(r => r.struck) };
}
/* ---------- side panels ----------
   A screenshot of the whole window has panels side by side (the chat, the file tree). Their edge
   runs the full height of the picture, with a different background on each side. */
function findDividers(P) {
  const { W, H, rgb } = P, o = Math.max(3, Math.round(3 * (P.scale || 1))), out = [];
  if (!rgb || H < 40) return out;
  const at = (x, y) => (y * W + x) * 4, differ = (p, q) => Math.max(Math.abs(rgb[p] - rgb[q]), Math.abs(rgb[p + 1] - rgb[q + 1]), Math.abs(rgb[p + 2] - rgb[q + 2])) >= 6;
  for (let x = Math.round(W * 0.05); x < Math.round(W * 0.95); x++) {
    let n = 0, m = 0;
    for (let y = 0; y < H; y += 2) { m++; if (differ(at(x - o, y), at(x + o, y))) n++; }
    if (n < m * 0.9) continue;
    /* the background either side: the most common colour of a strip */
    const l = modeColor(rgb, W, Math.max(0, x - o * 12), 0, x - o * 2, H, 2), r = modeColor(rgb, W, x + o * 2, 0, Math.min(W, x + o * 12), H, 2);
    if (!l || !r || Math.max(...[0, 1, 2].map(k => Math.abs(l[k] - r[k]))) < 4) continue;
    if (out.length && x - out[out.length - 1] < o * 4) continue;
    out.push(x);
  }
  return out;
}
/* the panel with the line numbers is the code; words and boxes in the others are left out */
function codePanel(P, tsv) {
  const cuts = findDividers(P);
  if (!cuts.length) return null;
  const edges = [0, ...cuts, P.W], ws = words(tsv);
  const pan = edges.slice(1).map((x2, i) => ({ x1: edges[i], x2, n: 0 }));
  for (const p of pan) {
    const first = new Map();
    for (const w of ws) { const c = w.x + w.w / 2; if (c > p.x1 && c < p.x2 && (!first.has(w.key) || w.x < first.get(w.key).x)) first.set(w.key, w); }
    p.n = [...first.values()].filter(w => /^\d{1,5}$/.test(w.t)).length;
  }
  const best = pan.reduce((a, b) => (b.n > a.n ? b : a));
  return best.n >= 3 ? best : null;
}
/* the whole reading: boxes first (read on their own), then the code around them */
async function analyze(src, w, h, recognize) {
  const P = prepare(src, w, h), hT = P.hT || 40;
  P.badges = findBadges(P);
  /* (with the border round each swatch) */
  const mg = Math.round(Math.max(3, hT * 0.18));
  P.swatches = findSquares(P).map(r => ({ x1: r.x1 - mg, y1: r.y1 - mg, x2: r.x2 + mg, y2: r.y2 + mg }));
  for (const r of P.swatches) blank(P, r.x1, r.y1, r.x2, r.y2);
  /* (a swatch's edge is not a crossed-out stroke) */
  P.strikes = P.strikes.filter(k => !P.swatches.some(b => k.x0 < b.x2 && k.x1 > b.x1 && k.y0 < b.y2 + 4 && k.y1 > b.y1 - 4));
  for (const r of P.badges) blank(P, r.x1 - 3, r.y1 - 3, r.x2 + 3, r.y2 + 3);
  const all = classifyBoxes(P, findBoxes(P));
  for (const g of findGreenBoxes(P)) {
    const k = all.findIndex(b => b.x1 < g.x2 && b.x2 > g.x1 && b.y1 < g.y2 && b.y2 > g.y1);
    if (k >= 0 && all[k].kind !== 'outline') all[k] = Object.assign(all[k], { kind: 'replacement', anchorY: g.anchorY }); else all.push(g);
  }
  let boxes = all.filter(b => b.kind === 'replacement' || b.kind === 'suggest');
  for (const b of all) if (b.kind === 'outline' || b.kind === 'diff' || b.kind === 'inline') wipeOutline(P, b); else if (b.kind === 'swatch') { blank(P, b.x1 - 5, b.y1 - 5, b.x2 + 5, b.y2 + 5); P.swatches.push(b); }
  for (const b of boxes) {
    if (b.kind === 'replacement') blank(P, b.x1 - hT * 1.4, b.y1, b.x2 + 4, b.y2);   /* with the ↳ arrow before it */
    else blank(P, b.x1 - 8, b.y1 - 8, b.x2 + 8, b.y2 + 8);
  }
  let tsv = await recognize(P.canvas);
  const pan = codePanel(P, tsv);
  if (pan) {
    const inside = (x1, x2) => (x1 + x2) / 2 > pan.x1 && (x1 + x2) / 2 < pan.x2;
    tsv = tsv.split('\n').filter(line => { const c = line.split('\t'); return c[0] !== '5' || c.length < 12 || inside(+c[6], +c[6] + +c[8]); }).join('\n');
    boxes = boxes.filter(b => inside(b.x1, b.x2));
    P.badges = P.badges.filter(b => inside(b.x1, b.x2));
    P.panel = pan;
  }
  const L = layoutRows(tsv, P);
  for (const b of boxes) {
    const B = crop(P, b.x1 + b.t + 1, b.y1 + b.t + 1, b.x2 - b.t - 1, b.y2 - b.t - 1);
    b.ox = B.ox; b.oy = B.oy; b.L = layoutRows(await recognize(B.canvas), B, L && L.cw);
    b.D = b.L ? decorate(b.L, B) : [];
    /* a replacement box on a green fill: all of its text is the new text */
    if (b.kind === 'replacement' && b.L && tint(B.bg, P.bg) === 'ins') b.D.forEach((R, i) => { R.kinds = R.kinds.map((k, j) => (b.L.rows[i].text[j] === ' ' ? k : 'ins')); });
  }
  return assemble(L, L ? decorate(L, P, { boxes }) : [], boxes.filter(b => b.L));
}
/* one picture, already read: kept for tests and simple use */
function fromTSV(tsv, P) { const L = layoutRows(tsv, P); return assemble(L, L ? decorate(L, P) : [], []); }
/* characters a code screenshot can't have, or that the reader confuses, put right */
function fixCode(t) {
  t = t.replace(/[\u201C\u201D\u201E\u00AB\u00BB]/g, '"').replace(/[\u2018\u2019\u201A]/g, "'")
    .replace(/[\u2014\u2013]/g, '-').replace(/\u2026/g, '...')
    .replace(/(^|[=(,[\s+\-*/<>:])[OQ](?=$|[;,)\]\s])/g, '$10')
    .replace(/(^|[^\w])[@®©](?=\.\d)/g, '$10').replace(/(\d)[@®©](?=\W|$)/g, '$10')
    .replace(/((?:color|background|border|fill|stroke|outline|shadow)[\w-]*:\s*)4([0-9a-fA-F]{3}|[0-9a-fA-F]{6})(?=[;\s]|$)/g, '$1#$2').replace(/(\d) x (?=\d)/g, '$1 * ').replace(/([*+\-\/%<>,(])"(?=\d)/g, (m, c, i, str) => ((str.match(/"/g) || []).length % 2 ? c + ' ' : m)).replace(/~(?=\$\{)/g, '`').replace(/\u00B7/g, ' ');
  /* a closing backtick read as > or ~ (a template string left open) */
  if ((t.match(/`/g) || []).length % 2) t = t.replace(/[>~](?=[;,)]?\s*$)/, '`');
  return t;
}
function guessLang(src) {
  const py = (src.match(/^\s*(def |class |import |from \S+ import|elif |except|print\()|:\s*$/gm) || []).length;
  const js = (src.match(/\b(const|let|var|function|export|interface|=>)\b|;\s*$/gm) || []).length;
  if (!py && !js) return 'plain';
  if (py >= js) return 'python';
  return /:\s*(string|number|boolean|void|any|[A-Z]\w*)\b|\binterface\b|\btype\s+\w+\s*=/.test(src) ? 'typescript' : 'javascript';
}

/* ---------- the reader ---------- */
let worker = null, queue = Promise.resolve(), progress = null;
const loadScript = src => new Promise((res, rej) => {
  const s = document.createElement('script'); s.src = src; s.async = true;
  s.onload = res; s.onerror = () => { s.remove(); rej({ code: 'load_failed' }); };
  document.head.appendChild(s);
});
/* the model ships as base64 text of the gzipped file; unpacked here (the reader can also unpack it) */
async function loadModel() {
  const r = await fetch(MODEL).catch(() => null);
  if (!r || !r.ok) throw { code: 'load_failed' };
  const j = await r.json(), bin = atob(j.data), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  if (j.compression === 'gzip' && typeof DecompressionStream === 'function') {
    try { return new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); } catch (e) { /* fall through */ }
  }
  return u;
}
/* Tesseract.js 5.1.1 loads a model handed over as { code, data } correctly, but then starts the
   reader with the data in place of the code as the language name, so it never starts and never
   says why. The start message is corrected on its way to the reader. */
function fixStartMessage() {
  const Native = window.Worker;
  function Patched(url, opts) {
    const w = new Native(url, opts), post = w.postMessage.bind(w);
    w.postMessage = (msg, ...rest) => {
      if (msg && msg.action === 'initialize' && msg.payload && Array.isArray(msg.payload.langs))
        msg = Object.assign({}, msg, { payload: Object.assign({}, msg.payload, { langs: msg.payload.langs.map(l => typeof l === 'string' ? l : l.code).join('+') }) });
      return post(msg, ...rest);
    };
    return w;
  }
  Patched.prototype = Native.prototype;
  window.Worker = Patched;
  return () => { if (window.Worker === Patched) window.Worker = Native; };
}
/* nothing may wait forever: a step that takes too long fails with a clear message */
const limits = { start: 90000, read: 180000 };
const within = (p, ms) => new Promise((res, rej) => { const t = setTimeout(() => rej({ code: 'timeout' }), ms); p.then(v => { clearTimeout(t); res(v); }, e => { clearTimeout(t); rej(e); }); });
function getWorker() {
  if (!worker) {
    worker = within((async () => {
      const [data] = await Promise.all([loadModel(), window.Tesseract ? null : loadScript(READER)]);
      if (!window.Tesseract) throw { code: 'load_failed' };
      const restore = fixStartMessage();
      let made;
      try { made = window.Tesseract.createWorker([{ code: 'eng', data }], 1, { cacheMethod: 'none', logger: m => { if (progress) progress(m); }, errorHandler: () => {} }); }
      finally { setTimeout(restore, 3000); }
      made.then(restore, restore);
      const w = await made.catch(e => { throw { code: 'start_failed', detail: String(e) }; });
      await w.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
      return w;
    })(), limits.start);
    worker.catch(() => { worker = null; });   /* a failed start can be tried again */
  }
  return worker;
}
/* one read at a time, so progress goes to the right image. A signal can cancel a read: waiting for the
   reader to load stops (it keeps loading for next time), and reading in progress stops the reader itself. */
function read(src, w, h, onProgress, signal) {
  const job = queue.then(async () => {
    const cancelled = () => ({ code: 'cancelled' });
    if (signal && signal.aborted) throw cancelled();
    let onAbort = null;
    const aborted = new Promise((_, rej) => { onAbort = () => rej(cancelled()); if (signal) signal.addEventListener('abort', onAbort, { once: true }); });
    aborted.catch(() => {});
    const unlessCancelled = p => signal ? Promise.race([p, aborted]) : p;
    progress = onProgress || null;
    try {
      const wk = await unlessCancelled(getWorker().catch(e => { throw (e && e.code) ? e : { code: 'load_failed' }; }));
      const recognize = async canvas => {
        try { const { data } = await unlessCancelled(within(wk.recognize(canvas, {}, { text: true, tsv: true, blocks: false, hocr: false }), limits.read)); return (data && data.tsv) || ''; }
        catch (e) {
          /* a read that ran out of time, or was cancelled, leaves the reader busy: stop it, and start a new one next time */
          if (e && (e.code === 'timeout' || e.code === 'cancelled')) { worker = null; try { wk.terminate(); } catch (x) { /* already gone */ } }
          throw (e && e.code) ? e : { code: 'failed' };
        }
      };
      return await unlessCancelled(analyze(src, w, h, recognize));
    } finally { progress = null; if (signal && onAbort) signal.removeEventListener('abort', onAbort); }
  });
  queue = job.catch(() => {});
  return job;
}

window.CodeOCR = { read, analyze, prepare, fromTSV, findBoxes, findGreenBoxes, findBadges, findSquares, classifyBoxes, limits };
})();
