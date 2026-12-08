/*
  Textures
  --------
  All four are the real textures, from their sketches (Processing, and the Light grid web
  sketch for Codicons).
  Each texture is a function that paints onto the canvas after the background
  color and before the image container and headline.

    draw(ctx, { width, height, tint, seed, scale, p })

    width, height  canvas size in px (1920 x 1080 for Blog)
    tint           texture color for the current background (values.json)
    seed           a number; a new seed gives a slightly different pattern
    scale          width / 1920, so patterns keep their size on other formats
    p              the texture's own settings from values.json (spacing, size...)

  These are stand-ins that imitate the look of the real textures.
  To use the real ones, replace a function body with the original texture
  code and keep the same signature. Nothing else needs to change.
*/
(function () {
  function hash(x, y, seed) {
    const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
    return s - Math.floor(s);
  }
  function smooth(t) { return t * t * (3 - 2 * t); }
  function noise(x, y, seed) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = smooth(x - xi), yf = smooth(y - yi);
    const a = hash(xi, yi, seed), b = hash(xi + 1, yi, seed);
    const c = hash(xi, yi + 1, seed), d = hash(xi + 1, yi + 1, seed);
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  }
  function fbm(x, y, seed) {
    return 0.65 * noise(x, y, seed) + 0.35 * noise(x * 2.3, y * 2.3, seed + 9.1);
  }

  /* a seeded random number generator, so the same seed always gives the same arrangement */
  function rng(seed) {
    let a = (Math.floor(seed) * 2654435761) >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* Dots: the "Random Dot Grid" sketch. Same-size square dots on a regular grid, with a share of
     the tiles left empty at random. Spacing, size, how many are left out, the opacity and the blend
     mode come from values.json (o.p), at 1920 px wide. */
  function dots(ctx, o) {
    const p = o.p || {}, step = (p.spacing || 16) * o.scale, size = Math.max(1, Math.round((p.size || 4) * o.scale)), skip = p.skip ?? 0.25;
    const rand = rng(o.seed);
    ctx.fillStyle = o.tint; ctx.globalAlpha = p.opacity ?? 1;
    /* a blend mode, named as in Figma and CSS (soft-light, overlay, screen...) */
    if (p.blend) ctx.globalCompositeOperation = p.blend;
    for (let x = step / 2; x < o.width; x += step) {
      for (let y = step / 2; y < o.height; y += step) {
        if (rand() < skip) continue;   /* this tile stays empty */
        ctx.fillRect(Math.round(x - size / 2), Math.round(y - size / 2), size, size);
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }

  /* Processing's noise(): value noise on a grid of random numbers, eased with a cosine, two
     octaves with the second at 0.4 of the first (noiseDetail(2, 0.4)) */
  function pnoise(x, y, seed, octaves, falloff) {
    let r = 0, amp = 0.5;
    const ease = t => 0.5 * (1 - Math.cos(t * Math.PI));
    for (let i = 0; i < octaves; i++) {
      const xi = Math.floor(x), yi = Math.floor(y), xf = ease(x - xi), yf = ease(y - yi);
      const a = hash(xi, yi, seed), b = hash(xi + 1, yi, seed), c = hash(xi, yi + 1, seed), d = hash(xi + 1, yi + 1, seed);
      r += amp * (a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf);
      amp *= falloff; x *= 2; y *= 2;
    }
    return r;
  }

  /* Pixels (id light-grid): the QUANTUM sketch, one still frame (time 0) of its breathing square grid. A smooth
     noise field decides where the bright patches sit, per-square grain breaks it up, and squares
     caught mid-breath get the sketch's motion blur. The sketch's colours (dark to bright blue on
     near-black) become white squares on a transparent background: how bright a square was becomes
     how opaque it is. Spacing and sizes are the sketch's pixels at 1920 px wide, times p.scale, so
     the grid keeps its proportions at any size. Settings come from values.json (o.p). */
  function lightGrid(ctx, o) {
    const p = o.p || {}, k = o.scale * (p.scale ?? 1);
    const SP = (p.spacing || 21) * k, MIN = (p.minSize || 4) * k, MAX = (p.maxSize || 8) * k, span = MAX - MIN;
    const PATCH = p.patchScale || 0.035, DARK = p.dark ?? 0.14, LIGHT = p.light ?? 0.62, GRAIN = p.grain ?? 0.6;
    const PULSE = p.pulse ?? 0.55, SNAP = p.snap ?? 3, TWINKLE = p.twinkle ?? 0.5, WAVE = p.waveScale || 0.035;
    const SHUTTER = p.shutter ?? 0.08, N = p.samples || 10, LOW = p.lowAlpha ?? 0.08;
    const rand = rng(o.seed), cols = Math.floor(o.width / SP), rows = Math.floor(o.height / SP);
    if (cols < 1 || rows < 1) return;
    const ox = (o.width - (cols - 1) * SP) / 2, oy = (o.height - (rows - 1) * SP) / 2;
    /* lay out the grid */
    const cells = []; let lo = Infinity, hi = -Infinity;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const d = { x: ox + c * SP, y: oy + r * SP, n: pnoise(c * PATCH, r * PATCH, o.seed, 2, 0.4), grain: rand() };
      d.cycles = rand() < 0.6 ? 1 : 2;   /* whole numbers keep the sketch's loop seamless */
      d.phase = pnoise(c * WAVE + 50, r * WAVE + 50, o.seed + 7, 2, 0.4) * 2 + rand() * TWINKLE;
      lo = Math.min(lo, d.n); hi = Math.max(hi, d.n); cells.push(d);
    }
    const clamp = v => Math.max(0, Math.min(1, v));
    for (const d of cells) { const f = hi > lo ? (d.n - lo) / (hi - lo) : 0.5; d.level = clamp((DARK + (LIGHT - DARK) * f) * (1 + GRAIN * (2 * d.grain - 1))); }
    const levelAt = (d, t) => {
      const u = 0.5 + 0.5 * Math.sin(2 * Math.PI * (d.cycles * t + d.phase)), a = Math.pow(u, SNAP), b = Math.pow(1 - u, SNAP);
      return clamp(d.level * (1 + PULSE * (2 * a / (a + b) - 1)));
    };
    /* the squares go on a layer of their own, which is then laid on the background at the
       texture's opacity and blend mode */
    const L = document.createElement('canvas'); L.width = o.width; L.height = o.height;
    const x = L.getContext('2d'); x.fillStyle = p.color || '#FFFFFF'; x.globalCompositeOperation = 'lighter';
    const t = 0, sm = new Array(N);
    for (const d of cells) {
      let sum = 0;
      for (let i = 0; i < N; i++) { sm[i] = levelAt(d, t + SHUTTER * ((i + 0.5) / N - 0.5)); sum += sm[i]; }
      sm.sort((a, b) => a - b);
      const alpha = LOW + (1 - LOW) * (sum / N);   /* the sketch's colour, as opacity */
      if ((sm[N - 1] - sm[0]) * span < 0.25 * k) {
        const sz = MIN + sm[N >> 1] * span; x.globalAlpha = alpha; x.fillRect(d.x - sz / 2, d.y - sz / 2, sz, sz);
      } else {
        /* motion blur: every sampled size at a tenth of the opacity, added up, so each pixel is as
           opaque as the share of the shutter the square spent over it */
        x.globalAlpha = alpha / N;
        for (let i = 0; i < N; i++) { const sz = MIN + sm[i] * span; x.fillRect(d.x - sz / 2, d.y - sz / 2, sz, sz); }
      }
    }
    ctx.save(); ctx.globalAlpha = p.opacity ?? 1; if (p.blend) ctx.globalCompositeOperation = p.blend;
    ctx.drawImage(L, 0, 0); ctx.restore();
  }

  /* Processing's noise() in three dimensions: value noise eased with a cosine, several octaves */
  function hash3(x, y, z, seed) {
    const s = Math.sin(x * 127.1 + y * 311.7 + z * 191.3 + seed * 74.7) * 43758.5453;
    return s - Math.floor(s);
  }
  function pnoise3(x, y, z, seed, octaves, falloff) {
    let r = 0, amp = 0.5;
    const ease = t => 0.5 * (1 - Math.cos(t * Math.PI)), lerp = (a, b, t) => a + (b - a) * t;
    for (let i = 0; i < octaves; i++) {
      const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = ease(x - xi), yf = ease(y - yi), zf = ease(z - zi);
      const plane = zz => lerp(lerp(hash3(xi, yi, zz, seed), hash3(xi + 1, yi, zz, seed), xf), lerp(hash3(xi, yi + 1, zz, seed), hash3(xi + 1, yi + 1, zz, seed), xf), yf);
      r += amp * lerp(plane(zi), plane(zi + 1), zf);
      amp *= falloff; x *= 2; y *= 2; z *= 2;
    }
    return r;
  }

  /* Wave: the horizontal-streak noise grid sketch, one still frame. Each cell of the grid gets a
     square whose size comes from noise stretched sideways (small x scale, larger y scale), which
     makes the long horizontal streaks; each row is shifted by its own amount, as the sketch's rows
     drift at different speeds. White squares on a transparent background, laid on at the texture's
     opacity and blend mode. Settings come from values.json (o.p), at 1920 px wide. */
  function wave(ctx, o) {
    const p = o.p || {}, k = o.scale * (p.scale ?? 1), CELL = (p.cell || 22) * k;
    const XS = p.xScale ?? 0.035, YS = p.yScale ?? 0.22, LO = p.lo ?? 0.3, HI = p.hi ?? 0.7, SIZES = p.sizes || [1, 2, 3, 4];
    const SCROLL = p.scrollSpeed ?? 0.02, EVOLVE = p.evolveSpeed ?? 0.01, ROWVAR = p.rowSpeedVariation ?? 0.5, t = p.frame ?? 1;
    const cols = Math.floor(o.width / CELL), rows = Math.floor(o.height / CELL), seed = o.seed % 100000;
    if (cols < 1 || rows < 1) return;
    const L = document.createElement('canvas'); L.width = o.width; L.height = o.height;
    const x = L.getContext('2d'); x.fillStyle = p.color || '#FFFFFF';
    for (let gy = 0; gy < rows; gy++) {
      /* each row has its own speed, so bands slide past each other */
      const rowFactor = 1 + ROWVAR * (pnoise3(gy * 0.15, 999, 0, seed, 4, 0.5) - 0.5) * 2, xShift = t * SCROLL * rowFactor;
      for (let gx = 0; gx < cols; gx++) {
        let n = pnoise3(gx * XS + xShift, gy * YS, t * EVOLVE, seed, 4, 0.5);
        n = Math.max(0, Math.min(1, (n - LO) / (HI - LO)));
        const sz = SIZES[Math.min(Math.floor(n * SIZES.length), SIZES.length - 1)] * k, off = Math.floor((CELL - sz) / 2);
        x.fillRect(Math.round(gx * CELL + off), Math.round(gy * CELL + off), Math.max(1, Math.round(sz)), Math.max(1, Math.round(sz)));
      }
    }
    ctx.save(); ctx.globalAlpha = p.opacity ?? 1; if (p.blend) ctx.globalCompositeOperation = p.blend;
    ctx.drawImage(L, 0, 0); ctx.restore();
  }

  /* Codicons: the Light grid web sketch in its Codicons style. A grid of small dots (VS Code's
     circle-small-filled icon) where a light sweeps across; behind its leading edge the dots turn into
     VS Code icons, brighter light showing icons with more ink, and right at the edge they scramble.
     The texture holds the sweep still at one moment (p.sweepPosition, 0 to 1, like the sketch's
     Sweep position slider). Icons are white on a transparent layer, laid on at the texture's
     opacity and blend mode. Settings come from values.json (o.p), at 1920 px wide.
     Icons: VS Code Codicons (github.com/microsoft/vscode-codicons), CC BY 4.0. */
  const ICON_FONT = 'codicon-texture';
  /* the resting dot first, then the lit icons (re-ordered dimmest to brightest once the font is in) */
  let icons = [0xeb8a, 0xeacc, 0xea60, 0xeac4, 0xeb0f, 0xea85, 0xec6f, 0xea68, 0xec10, 0xea6d, 0xeaf0, 0xeae6, 0xea86, 0xec1e, 0xec29, 0xea71].map(c => String.fromCharCode(c));
  let iconsReady = false, iconsLoading = null;
  function loadIcons(url) {
    if (iconsLoading) return;
    iconsLoading = new FontFace(ICON_FONT, `url("${url}")`).load().then(f => {
      document.fonts.add(f);
      /* sort the lit icons by how much ink they have, measured from the font itself */
      const n = 32, c = document.createElement('canvas'); c.width = c.height = n;
      const x = c.getContext('2d', { willReadFrequently: true }); x.font = `${n}px "${ICON_FONT}"`; x.textAlign = 'center'; x.textBaseline = 'middle';
      const ink = ch => { x.clearRect(0, 0, n, n); x.fillText(ch, n / 2, n / 2); const a = x.getImageData(0, 0, n, n).data; let s = 0; for (let i = 3; i < a.length; i += 4) s += a[i]; return s; };
      const [rest, ...lit] = icons;
      icons = [rest, ...lit.map(ch => [ink(ch), ch]).sort((p, q) => p[0] - q[0]).map(e => e[1])];
      iconsReady = true;
      window.dispatchEvent(new Event('brandtextures:ready'));   /* the tool redraws */
    }).catch(() => {});
  }
  const DIRECTIONS = { 'tl-br': [1, 1], 'tr-bl': [-1, 1], 'l-r': [1, 0], 'r-l': [-1, 0] };
  function noise3(x, y, z, seed) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), f = t => t * t * (3 - 2 * t), L = (a, b, t) => a + (b - a) * t;
    const xf = f(x - xi), yf = f(y - yi), zf = f(z - zi), c = (dx, dy, dz) => hash3(xi + dx, yi + dy, zi + dz, seed);
    return L(L(L(c(0, 0, 0), c(1, 0, 0), xf), L(c(0, 1, 0), c(1, 1, 0), xf), yf), L(L(c(0, 0, 1), c(1, 0, 1), xf), L(c(0, 1, 1), c(1, 1, 1), xf), yf), zf);
  }
  function codicon(ctx, o) {
    const p = o.p || {};
    if (!iconsReady) { loadIcons(p.font || 'assets/fonts/codicon.ttf'); return; }
    const k = o.scale * (p.scale ?? 1), CELL = (p.cell ?? 6) * k, PITCH = CELL + (p.gap ?? 8) * k;
    const LEVELS = p.levels ?? 16, BASE = p.base ?? 0.5, VARIATION = 1 - (p.evenness ?? 1), CREST = p.crest ?? 1, EDGE = p.lightEdge ?? 0.17;
    const SWEEP = p.sweepDur ?? 3.5, STAY = p.stay ?? 1.6, SOFT = p.fadeSoft ?? 0.18, [dx, dy] = DIRECTIONS[p.direction] || DIRECTIONS['tl-br'];
    const W = o.width, H = o.height, cols = Math.ceil(W / PITCH) + 1, rows = Math.ceil(H / PITCH) + 1, rand = rng(o.seed), seed = o.seed % 100000;
    const clamp01 = t => t < 0 ? 0 : t > 1 ? 1 : t, smooth = t => { t = clamp01(t); return t * t * (3 - 2 * t); };
    /* the moment of the sweep: the light front, and the fade front `stay` seconds behind it */
    const travel = 1 + EDGE + SOFT, front = s => -EDGE + travel * clamp01(s / SWEEP), t = (p.sweepPosition ?? 0.5) * (STAY + SWEEP);
    const Lf = front(t), Ff = front(t - STAY) + EDGE - SOFT;
    const lo = Math.min(0, W * dx) + Math.min(0, H * dy), hi = Math.max(0, W * dx) + Math.max(0, H * dy);
    /* each brightness step as opacity: the sketch's glyph ramp, from the background to the light colour */
    const glyphBase = Math.min(0.6, BASE * 2.2), alphaOf = l => Math.pow(glyphBase + (1 - glyphBase) * (l / LEVELS), 0.75);
    const n = icons.length, spread = Math.max(1, Math.round(n / 8)), tick = Math.floor(t * 18);
    /* behind the VS Code wordmark (o.quiet) the icons fade, so the wordmark stays easy to read. The faded area is a soft
       pill around the word, not a box: icons over the word keep p.quiet.opacity of their opacity, and from the pill's
       edge outward that eases over p.quiet.spread px to p.quiet.edgeOpacity, then back to full over p.quiet.feather px */
    const Q = p.quiet || {}, qIn = Q.opacity ?? 1, qOut = Q.edgeOpacity ?? 1, qM = (Q.margin ?? 0) * k, qS = Math.max(1, (Q.spread ?? 1) * k), qF = Math.max(1, (Q.feather ?? 1) * k);
    const quietAt = (cx, cy) => { if ((qIn >= 1 && qOut >= 1) || !o.quiet) return 1; let f = 1;
      for (const r of o.quiet) {
        /* distance to a pill around the word: a line along its middle, as long as the word minus its height, widened by half its height plus the margin */
        const rad = r.h / 2 + qM, my = r.y + r.h / 2, x0 = r.x + r.h / 2, x1 = r.x + r.w - r.h / 2;
        const d = Math.max(0, Math.hypot(cx - Math.min(x1, Math.max(x0, cx)), cy - my) - rad);
        const v = d <= qS ? qIn + (qOut - qIn) * smooth(d / qS) : qOut + (1 - qOut) * smooth((d - qS) / qF);
        f = Math.min(f, v); }
      return f; };
    const L = document.createElement('canvas'); L.width = W; L.height = H;
    const x = L.getContext('2d'); x.fillStyle = p.color || '#FFFFFF'; x.font = `${Math.max(1, Math.round(CELL))}px "${ICON_FONT}"`; x.textAlign = 'center'; x.textBaseline = 'middle';
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const key = j * cols + i, sp = rand(), cx = i * PITCH + PITCH / 2, cy = j * PITCH + PITCH / 2;
      /* where this cell sits along the sweep, with a little jitter so the edge looks like single lights */
      const d = ((cx * dx + cy * dy) - lo) / (hi - lo) + (sp - 0.5) * 0.03;
      const lit = smooth((Lf - d) / EDGE) * (1 - smooth((Ff - d) / SOFT + 1));
      let lvl = 0, g = 0;
      if (lit > 0) {
        const cloud = clamp01((0.6 * noise3(i / cols * 5.5, j / rows * 5.5 * H / W + 0.3, t * 0.08, seed) + 0.3 * noise3(i / cols * 11.55, j / rows * 11.55 * H / W, t * 0.136, seed + 1) + 0.1 * noise3(i / cols * 23.65, j / rows * 23.65 * H / W, t * 0.184, seed + 2) - 0.25) / 0.4);
        const cloudF = 1 - VARIATION * (1 - cloud), spF = 1 - (0.12 + 0.7 * VARIATION) * (1 - sp), shimmer = 0.88 + 0.12 * Math.sin(t * 1.7 + sp * 40);
        const edge = Math.exp(-Math.pow((Lf - d) / (EDGE * 1.6), 2));
        const val = 0.72 * cloudF * spF * shimmer + CREST * edge * (0.5 + sp);
        lvl = Math.round(clamp01(val * lit) * LEVELS);
        if (lvl > 0) {
          /* brighter light, an icon with more ink; nudged a step or two up or down for texture */
          g = Math.min(n - 1, Math.max(1, Math.round(lvl / LEVELS * (n - 1)) + Math.round((sp * 2 - 1) * spread)));
          if (edge > 0.55) g = 1 + (((Math.imul(key ^ Math.imul(tick + 1 + seed, 0x9e3779b1), 0x85ebca6b) >>> 13) % (n - 1)) + (n - 1)) % (n - 1);   /* scrambling at the edge */
        }
      }
      x.globalAlpha = alphaOf(lvl) * quietAt(cx, cy); x.fillText(icons[lvl > 0 ? g : 0], cx, cy);
    }
    ctx.save(); ctx.globalAlpha = p.opacity ?? 1; if (p.blend) ctx.globalCompositeOperation = p.blend;
    ctx.drawImage(L, 0, 0); ctx.restore();
  }

  window.BrandTextures = {
    'dots': dots,
    'light-grid': lightGrid,
    'wave': wave,
    'codicon': codicon
  };
})();
