/*
  GIF encoder: an animated GIF from canvas frames, in the browser, with no library
  --------------------------------------------------------------------------------
  Made for the Newsletter's looping background, which changes only where glyphs sparkle. So:

  - One palette for the whole GIF: up to 255 colors picked from sample frames (median cut), plus one
    transparent color. No dithering, so still areas stay exactly still from frame to frame.
  - Each frame after the first sends only the pixels that changed, inside the smallest rectangle around
    them; the rest is transparent and the previous frame shows through. That keeps a loop small.
  - It loops forever (the NETSCAPE2.0 extension), and each frame has its own delay in hundredths of a
    second, so 12 fps alternates 8 and 9 to average 8.33.

  Use: const gif = GifEncoder.create(width, height);
       gif.palette([rgba, rgba, ...]);        // sample frames (Uint8ClampedArray from getImageData)
       gif.frame(rgba, delayCs);              // once per frame, in order
       const parts = gif.finish();            // an array of Uint8Arrays: new Blob(parts, { type: 'image/gif' })
*/
(function () {
  const TRANSPARENT = 255;

  /* ---------- palette: median cut over sampled pixels ---------- */
  function medianCut(samples, max) {
    /* samples: Uint8Array of r,g,b triples. Boxes split on their widest channel at the median, biggest boxes first */
    const count = samples.length / 3, idx = new Uint32Array(count); for (let i = 0; i < count; i++) idx[i] = i;
    const box = (lo, hi) => {
      let r0 = 255, r1 = 0, g0 = 255, g1 = 0, b0 = 255, b1 = 0;
      for (let i = lo; i < hi; i++) { const j = idx[i] * 3, r = samples[j], g = samples[j + 1], b = samples[j + 2];
        if (r < r0) r0 = r; if (r > r1) r1 = r; if (g < g0) g0 = g; if (g > g1) g1 = g; if (b < b0) b0 = b; if (b > b1) b1 = b; }
      const dr = r1 - r0, dg = g1 - g0, db = b1 - b0, ch = dr >= dg && dr >= db ? 0 : dg >= db ? 1 : 2;
      return { lo, hi, ch, span: Math.max(dr, dg, db), score: Math.max(dr, dg, db) * Math.sqrt(hi - lo) };
    };
    const boxes = [box(0, count)];
    while (boxes.length < max) {
      let best = -1, bs = 0; for (let i = 0; i < boxes.length; i++) if (boxes[i].span > 0 && boxes[i].hi - boxes[i].lo > 1 && boxes[i].score > bs) { bs = boxes[i].score; best = i; }
      if (best < 0) break;
      const b = boxes[best], ch = b.ch, part = Array.from(idx.subarray(b.lo, b.hi)).sort((x, y) => samples[x * 3 + ch] - samples[y * 3 + ch]);
      idx.set(part, b.lo); const mid = b.lo + (part.length >> 1);
      boxes.splice(best, 1, box(b.lo, mid), box(mid, b.hi));
    }
    return boxes.map(b => { let r = 0, g = 0, bl = 0; for (let i = b.lo; i < b.hi; i++) { const j = idx[i] * 3; r += samples[j]; g += samples[j + 1]; bl += samples[j + 2]; }
      const n = b.hi - b.lo; return [Math.round(r / n), Math.round(g / n), Math.round(bl / n)]; });
  }

  /* ---------- LZW, as GIF wants it: variable code size, sub-blocks of up to 255 bytes ---------- */
  const trie = new Int16Array(4096 * 256);   /* trie[code * 256 + index] = the code for that string plus one more index (0: none yet) */
  function lzw(indices, minCode) {
    const out = new Uint8Array(Math.ceil(indices.length * 1.6) + 1024); let p = 0;
    out[p++] = minCode; let block = p++;
    const clear = 1 << minCode, eoi = clear + 1; let next = eoi + 1, size = minCode + 1, cur = 0, shift = 0;
    const flush = () => { while (shift >= 8) { out[p++] = cur & 255; cur >>>= 8; shift -= 8; if (p === block + 256) { out[block] = 255; block = p++; } } };
    const emit = c => { cur |= c << shift; shift += size; flush(); };
    trie.fill(0); emit(clear);
    let prefix = indices[0];
    for (let i = 1; i < indices.length; i++) {
      const k = indices[i], slot = prefix * 256 + k, code = trie[slot];
      if (code) { prefix = code; continue; }
      emit(prefix);
      if (next === 4096) { emit(clear); next = eoi + 1; size = minCode + 1; trie.fill(0); }
      else { if (next >= (1 << size)) size++; trie[slot] = next++; }
      prefix = k;
    }
    emit(prefix); emit(eoi);
    if (shift > 0) { out[p++] = cur & 255; if (p === block + 256) { out[block] = 255; block = p++; } }
    if (p === block + 1) out[block] = 0; else { out[block] = p - block - 1; out[p++] = 0; }
    return out.subarray(0, p);
  }

  function create(width, height) {
    const parts = [], prev = new Uint8Array(width * height), map = new Int16Array(1 << 18).fill(-1);
    let pal = null, flat = null, frames = 0;
    const u16 = v => [v & 255, (v >> 8) & 255];
    /* header and logical screen: a 256-color global table */
    const head = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61, ...u16(width), ...u16(height), 0xF7, 0, 0];
    const nearest = (r, g, b) => {
      const key = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2); let c = map[key]; if (c >= 0) return c;
      let best = 0, bd = 1e9; for (let i = 0; i < pal.length; i++) { const dr = r - flat[i * 3], dg = g - flat[i * 3 + 1], db = b - flat[i * 3 + 2], d = dr * dr * 2 + dg * dg * 4 + db * db * 3; if (d < bd) { bd = d; best = i; } }
      map[key] = best; return best;
    };
    return {
      palette(samples) {
        /* every 3rd pixel of each sample frame */
        const step = 3, per = Math.ceil((width * height) / step), s = new Uint8Array(per * 3 * samples.length); let q = 0;
        for (const rgba of samples) for (let i = 0; i < width * height; i += step) { const j = i * 4; s[q++] = rgba[j]; s[q++] = rgba[j + 1]; s[q++] = rgba[j + 2]; }
        pal = medianCut(s.subarray(0, q), 255); flat = new Uint8Array(256 * 3); pal.forEach((c, i) => flat.set(c, i * 3));
        parts.push(new Uint8Array(head), flat,
          /* loop forever */
          new Uint8Array([0x21, 0xFF, 0x0B, ...'NETSCAPE2.0'.split('').map(c => c.charCodeAt(0)), 0x03, 0x01, 0, 0, 0]));
      },
      frame(rgba, delayCs) {
        if (!pal) this.palette([rgba]);
        const n = width * height, ix = new Uint8Array(n); let x0 = width, y0 = height, x1 = -1, y1 = -1;
        for (let i = 0; i < n; i++) {
          const j = i * 4, c = nearest(rgba[j], rgba[j + 1], rgba[j + 2]);
          if (frames > 0 && c === prev[i]) { ix[i] = TRANSPARENT; continue; }
          ix[i] = c; prev[i] = c;
          if (frames > 0) { const x = i % width, y = (i / width) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        }
        if (frames === 0) { x0 = 0; y0 = 0; x1 = width - 1; y1 = height - 1; }
        if (x1 < 0) { x0 = y0 = x1 = y1 = 0; }   /* (nothing changed: a 1-pixel frame keeps the timing) */
        const w = x1 - x0 + 1, h = y1 - y0 + 1, sub = new Uint8Array(w * h);
        for (let y = 0; y < h; y++) sub.set(ix.subarray((y0 + y) * width + x0, (y0 + y) * width + x0 + w), y * w);
        const d = Math.max(2, Math.round(delayCs));
        /* graphic control: keep the previous frame, transparent index 255 (from the second frame on) */
        parts.push(new Uint8Array([0x21, 0xF9, 0x04, frames > 0 ? 0x05 : 0x04, ...u16(d), TRANSPARENT, 0]),
          new Uint8Array([0x2C, ...u16(x0), ...u16(y0), ...u16(w), ...u16(h), 0]), lzw(sub, 8).slice());
        frames++;
      },
      finish() { parts.push(new Uint8Array([0x3B])); return parts; },
    };
  }

  window.GifEncoder = { create };
})();
