/*
  ASCII Sparkle: the Newsletter background
  ----------------------------------------
  Ported from the ASCII Sparkle sketch (github.com/hellodragonb8-pixel/ascii-sparkle, up to commit cf4834f,
  "Add depth and contact shadows to ASCII logo"): the VS Code logo
  drawn as a field of small glyphs, lit from the upper right, over a scatter of stars, a shadow grid, a
  faint background grid and film grain.

  The sketch animates; this draws its sparkle as a loop of `loop` frames at 12 a second (AsciiSparkle.FPS)
  that repeats without a seam. Everything comes from the seed, so the same seed and frame always give the same
  picture (on screen, in the PNG, the GIF and a copy), and Shuffle picks a new seed. The grain stays still.

  AsciiSparkle.render(ctx, o) draws one frame into a canvas context. o: { width, height, seed, frame (0 to
  loop - 1), loop, theme ('dark' or 'light'), cell (px at the full size), spacing, sparkle, accent, gray, shadow,
  grid, themeColors }; the
  settings mean the same as the sketch's panel, and come from formats/newsletter.json. A few more place it:
  logoScale, logoX and logoY (the logo's size against the shorter side, and its centre as a fraction of the
  width and height), gridX and gridY (shift the glyph grid, in px), highlight (false: the brightest glyphs
  stay in the ink color instead of turning white), stars (false: no floating rings or squares) and scrim (a darkening from top to bottom, as the
  sketch's card has: [[position 0 to 1, opacity], ...]).
*/
(function () {
  /* ---------- themes (from the sketch) ---------- */
  const THEMES = {
    dark: { bg: '#141313', ink: '#d5e3ed', highlight: '#ffffff', accent: '#006cd3', gray: '#d5e3ed', grain: 'light' },
    light: { bg: '#f1f4f7', ink: '#4d6070', highlight: '#000000', accent: '#006cd3', gray: '#4d6070', grain: 'dark' },
  };
  const ROW_INK = 0, ROW_ACCENT = 1, ROW_GRAY = 2;
  const L = normalize([0.5, 0.6, 0.62]);   /* light from the upper right, slightly in front */
  const STAR_COUNT = 44, GRAIN_TILE = 128, FAR = 1e9, GRID_ALPHA = 0.55;
  const TICK_HZ = 12;   /* the sketch's sparkle re-rolls 12 times a second, deliberately steppy like its 24 fps source video */

  /* ---------- glyphs: the brightness ramp, darkest to brightest (0 = nothing) ---------- */
  const LEVELS = 9;
  const ALPHA = [0, 0.45, 0.5, 0.6, 0.75, 0.9, 0.95, 1, 1];
  const thin = s => Math.max(1, s * 0.07), bold = s => Math.max(1.5, s * 0.13);
  const GLYPHS = [
    null,
    (g, s) => dot(g, s, Math.max(0.05, 0.7 / s)),   /* 1 speck */
    (g, s) => cross(g, s, 0.14, thin(s)),             /* 2 tiny x */
    (g, s) => plus(g, s, 0.2, thin(s)),               /* 3 tiny + */
    (g, s) => checker(g, s),                          /* 4 dither block */
    (g, s) => plus(g, s, 0.4, bold(s)),               /* 5 bold + */
    (g, s) => cross(g, s, 0.34, bold(s)),             /* 6 bold x */
    (g, s) => agent(g, s, Math.max(1, s * 0.085)),    /* 7 VS Code agent icon */
    (g, s) => graph(g, s, Math.max(1, s * 0.085)),    /* 8 graph icon */
  ];
  const RING_GLYPH = LEVELS;   /* the stars, stored after the ramp */
  const EXTRAS = [(g, s) => ring(g, s, 0.32, bold(s))];

  function buildAtlas(cp, colors, spacing, highlight) {
    const all = [...GLYPHS, ...EXTRAS], gs = Math.max(3, Math.round(cp * (1 - spacing))), inset = Math.round((cp - gs) / 2);
    const canvas = document.createElement('canvas'); canvas.width = cp * all.length; canvas.height = cp * colors.length;
    const g = canvas.getContext('2d');
    colors.forEach((color, row) => {
      for (let col = 1; col < all.length; col++) {
        g.save(); g.translate(col * cp + inset, row * cp + inset);
        g.globalAlpha = ALPHA[col] ?? 1;
        g.fillStyle = g.strokeStyle = highlight && row === 0 && col === LEVELS - 1 ? highlight : color;
        all[col](g, gs); g.restore();
      }
    });
    return canvas;
  }
  const AGENT = [[0.48, 0.16], [0.27, 0.16], [0.09, 0.5], [0.27, 0.84], [0.38, 0.84], [0.62, 0.16], [0.73, 0.16], [0.91, 0.5], [0.73, 0.84], [0.52, 0.84]];
  function agent(g, s, lw) {
    const size = s * 0.96, o = (s - size) / 2;
    g.lineWidth = lw; g.lineJoin = 'miter'; g.beginPath();
    AGENT.forEach(([x, y], i) => i ? g.lineTo(o + x * size, o + y * size) : g.moveTo(o + x * size, o + y * size));
    g.stroke();
  }
  function graph(g, s, lw) {
    const r = 0.125 * s, at = (x, y) => [x * s, y * s];
    g.lineWidth = lw; g.lineCap = 'round';
    const ringAt = (x, y) => { const [cx, cy] = at(x, y); g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke(); };
    ringAt(0.28, 0.15); ringAt(0.28, 0.85); ringAt(0.72, 0.33);
    g.beginPath(); g.moveTo(...at(0.28, 0.275)); g.lineTo(...at(0.28, 0.725));
    g.moveTo(...at(0.74, 0.455)); g.quadraticCurveTo(...at(0.72, 0.54), ...at(0.65, 0.59)); g.stroke();
    const dotR = Math.max(0.6, lw * 0.6);
    for (const x of [0.41, 0.53]) { const [cx, cy] = at(x, 0.59); g.beginPath(); g.arc(cx, cy, dotR, 0, Math.PI * 2); g.fill(); }
  }
  function plus(g, s, r, lw) { const c = s / 2, h = s * r; g.lineWidth = lw; g.beginPath(); g.moveTo(c - h, c); g.lineTo(c + h, c); g.moveTo(c, c - h); g.lineTo(c, c + h); g.stroke(); }
  function cross(g, s, r, lw) { const c = s / 2, h = s * r; g.lineWidth = lw; g.beginPath(); g.moveTo(c - h, c - h); g.lineTo(c + h, c + h); g.moveTo(c + h, c - h); g.lineTo(c - h, c + h); g.stroke(); }
  function ring(g, s, r, lw) { g.lineWidth = lw; g.beginPath(); g.arc(s / 2, s / 2, s * r - lw / 2, 0, Math.PI * 2); g.stroke(); }
  function dot(g, s, r) { g.beginPath(); g.arc(s / 2, s / 2, s * r, 0, Math.PI * 2); g.fill(); }
  function checker(g, s) { const n = 4, q = Math.max(1, Math.floor((s * 0.7) / n)), o = Math.floor((s - q * n) / 2);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if ((i + j) % 2 === 0) g.fillRect(o + i * q, o + j * q, q, q); }

  /* ---------- the logo as a 3D shape: the VS Code logo path, rasterized, turned into a signed distance field and extruded ---------- */
  const VSCODE_PATH = 'M30.865 3.448l-6.583-3.167c-0.766-0.37-1.677-0.214-2.276 0.385l-12.609 11.505-5.495-4.167c-0.51-0.391-1.229-0.359-1.703 0.073l-1.76 1.604c-0.583 0.526-0.583 1.443-0.005 1.969l4.766 4.349-4.766 4.349c-0.578 0.526-0.578 1.443 0.005 1.969l1.76 1.604c0.479 0.432 1.193 0.464 1.703 0.073l5.495-4.172 12.615 11.51c0.594 0.599 1.505 0.755 2.271 0.385l6.589-3.172c0.693-0.333 1.13-1.031 1.13-1.802v-21.495c0-0.766-0.443-1.469-1.135-1.802zM24.005 23.266l-9.573-7.266 9.573-7.266z';
  let logo = null;   /* built once: it doesn't depend on any setting */
  const RES = 320, PAD = 0.15, INF = 1e20;
  function extrudedSvg(pathData, [vx, vy, vw, vh], { depth = 0.08, bulge = 0.12, ramp = 0.12, round = 0.02 } = {}) {
    const span = Math.max(vw, vh) * (1 + PAD * 2), pxPerUnit = RES / span, cxView = vx + vw / 2, cyView = vy + vh / 2, unitsPerView = 2 / Math.max(vw, vh);
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = RES;
    const g = canvas.getContext('2d', { willReadFrequently: true });
    g.translate(RES / 2, RES / 2); g.scale(pxPerUnit, pxPerUnit); g.translate(-cxView, -cyView); g.fill(new Path2D(pathData), 'evenodd');
    const alpha = g.getImageData(0, 0, RES, RES).data, n = RES * RES, toInside = new Float64Array(n), toOutside = new Float64Array(n);
    for (let i = 0; i < n; i++) { const inside = alpha[i * 4 + 3] >= 128; toInside[i] = inside ? 0 : INF; toOutside[i] = inside ? INF : 0; }
    edt2d(toInside, RES, RES); edt2d(toOutside, RES, RES);
    const pxToShape = unitsPerView / pxPerUnit, field = new Float32Array(n);
    for (let i = 0; i < n; i++) { const d = Math.sqrt(toInside[i]) - Math.sqrt(toOutside[i]); field[i] = (d > 0 ? d - 0.5 : d + 0.5) * pxToShape; }
    const half = (RES / 2) * pxToShape;
    function sample2d(x, y) {
      const fx = x / pxToShape + RES / 2 - 0.5, fy = -y / pxToShape + RES / 2 - 0.5;
      const cx = Math.min(RES - 1.001, Math.max(0, fx)), cy = Math.min(RES - 1.001, Math.max(0, fy)), ix = cx | 0, iy = cy | 0, tx = cx - ix, ty = cy - iy, i = iy * RES + ix;
      const top = field[i] + (field[i + 1] - field[i]) * tx, bottom = field[i + RES] + (field[i + RES + 1] - field[i + RES]) * tx, d = top + (bottom - top) * ty;
      const ox = Math.max(0, Math.abs(x) - half), oy = Math.max(0, Math.abs(y) - half);
      return d + Math.sqrt(ox * ox + oy * oy);
    }
    const k = 0.6, maxHalf = depth + bulge, extent = (Math.max(vw, vh) / 2) * unitsPerView;
    return {
      rmax: Math.sqrt(2 * extent * extent + maxHalf * maxHalf) + round + 0.02, k, size: extent * 1.05, tilt: 0.12,
      sdf(x, y, z) {
        const d2 = sample2d(x, y), t = Math.min(1, Math.max(0, -d2 / ramp)), halfDepth = depth + bulge * t * (2 - t);
        const wx = d2, wy = Math.abs(z) - halfDepth, ox = Math.max(wx, 0), oy = Math.max(wy, 0);
        return (Math.min(Math.max(wx, wy), 0) + Math.sqrt(ox * ox + oy * oy) - round) * k;
      },
    };
  }
  /* Felzenszwalb & Huttenlocher squared distance transform, on columns then rows */
  function edt2d(grid, w, h) {
    const size = Math.max(w, h), f = new Float64Array(size), d = new Float64Array(size), v = new Int32Array(size), z = new Float64Array(size + 1);
    for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = grid[y * w + x]; edt1d(f, d, v, z, h); for (let y = 0; y < h; y++) grid[y * w + x] = d[y]; }
    for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) f[x] = grid[y * w + x]; edt1d(f, d, v, z, w); for (let x = 0; x < w; x++) grid[y * w + x] = d[x]; }
  }
  function edt1d(f, d, v, z, n) {
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < n; q++) {
      let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) { k--; s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const dq = q - v[k]; d[q] = dq * dq + f[v[k]]; }
  }

  /* ---------- a looping animation ---------- */
  /* The sketch re-rolls each cell's sparkle 12 times a second, at random. Here the re-rolls come from the seed on a
     schedule that repeats every `loop` ticks, so frame loop - 1 flows into frame 0 like any other tick and the
     animation loops without a seam. Everything that doesn't change from frame to frame (the traced logo, the
     glyph atlas, the grain) is worked out once per scene. */
  let scene = null;
  function prepare(o){
    const W = o.width, H = o.height, rand = mulberry32((o.seed >>> 0) || 3);
    /* a format can adjust a theme's colors (bg, ink, accent...) with themeColors: { dark: {...}, light: {...} } */
    const theme = Object.assign({}, THEMES[o.theme] || THEMES.dark, (o.themeColors || {})[o.theme] || {});
    const p = { cell: 24, spacing: 0.25, sparkle: 0.6, accent: 0.5, gray: 0.5, shadow: 0.6, grid: 0.35, loop: 36, ...o };
    if (!logo) logo = Object.assign(extrudedSvg(VSCODE_PATH, [0, 0, 32, 32]), { faceLight, faceOpacity });
    /* the grid: centred as in the sketch, then shifted by gridX / gridY, starting just off the top left edge so it always covers the canvas */
    const cp = Math.max(4, Math.round(p.cell)), c0 = Math.ceil(W / cp), r0 = Math.ceil(H / cp), wrap = v => ((v % cp) + cp) % cp - cp;
    const ox = wrap(Math.floor((W - c0 * cp) / 2) + Math.round(p.gridX || 0)), oy = wrap(Math.floor((H - r0 * cp) / 2) + Math.round(p.gridY || 0));
    const cols = Math.ceil((W - ox) / cp), rows = Math.ceil((H - oy) / cp), n = cols * rows, N = Math.max(1, Math.round(p.loop));
    const atlas = buildAtlas(cp, [theme.ink, theme.accent, theme.gray], p.spacing, p.highlight === false ? null : theme.highlight);
    const stars = Array.from({ length: STAR_COUNT }, () => ({ x: rand(), y: rand(), z: 0.3 + rand() * 0.7, phase: rand() * Math.PI * 2, rate: 0.6 + rand() * 1.8, level: rand() < 0.75 ? RING_GLYPH : 4 }));
    const rnd = new Float32Array(n); for (let i = 0; i < n; i++) rnd[i] = rand();
    /* the schedule: for each cell and tick, its sparkle (jit, in glyph levels) and its tone (ink, or an accent) */
    const jitF = new Float32Array(N * n), toneF = new Uint8Array(N * n), roll = new Float32Array(N);
    const amp = 0.25 + p.sparkle * 1.5, pChange = 0.04 + p.sparkle * 0.45, pAccent = p.accent * 0.03, pGray = p.gray * 0.03;
    for (let i = 0; i < n; i++) {
      /* sparkle: each tick a cell re-rolls with probability pChange and keeps its value until the next re-roll, round the loop */
      let last = (rand() * 2 - 1) * amp, lastAt = -1;
      for (let k = 0; k < N; k++) { if (rand() < pChange) { roll[k] = (rand() * 2 - 1) * amp; lastAt = k; } else roll[k] = NaN; }
      if (lastAt >= 0) last = roll[lastAt];
      for (let k = 0; k < N; k++) { if (roll[k] === roll[k]) last = roll[k]; jitF[k * n + i] = last; }
      /* accents: a cell turns blue or gray for 2 to 8 ticks, wrapping round the loop */
      for (let k = 0; k < N; k++) {
        const r = rand(); if (r >= pAccent + pGray) continue;
        const len = 2 + ((rand() * 7) | 0), row = r < pAccent ? ROW_ACCENT : ROW_GRAY;
        for (let j = 0; j < len && j < N; j++) toneF[((k + j) % N) * n + i] = row;
      }
    }
    /* the logo, traced cell by cell (it doesn't move, so this is done once) */
    /* where the logo sits: logoScale is its size against the shorter side, logoX and logoY its centre as a fraction of the width and height */
    const { sdf, rmax, k: K, size: shapeSize, tilt, faceLight: light, faceOpacity: fade } = logo, m = rotation(p.yaw ?? 0, tilt + (p.pitch ?? 0), 0);
    const scale = (Math.min(W, H) * (p.logoScale ?? 0.36)) / shapeSize, cx = W * (p.logoX ?? 0.5), cy = H * (p.logoY ?? 0.52), r2max = rmax * rmax, dx = -m[6], dy = -m[7], dz = -m[8];
    const hit = new Uint8Array(n), bright = new Float32Array(n), opacity = new Float32Array(n), dist = new Float32Array(n).fill(FAR);
    for (let r = 0; r < rows; r++) {
      const y0 = oy + r * cp, wy = -(y0 + cp / 2 - cy) / scale;
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c, x0 = ox + c * cp, wx = (x0 + cp / 2 - cx) / scale, rr = wx * wx + wy * wy;
        if (rr >= r2max) continue;
        const wz = Math.sqrt(r2max - rr), sx = m[0] * wx + m[3] * wy + m[6] * wz, sy = m[1] * wx + m[4] * wy + m[7] * wz, sz = m[2] * wx + m[5] * wy + m[8] * wz, tMax = 2 * wz;
        let tt = 0, found = false;
        for (let step = 0; step < 48; step++) { const d = sdf(sx + dx * tt, sy + dy * tt, sz + dz * tt); if (d < 0.002) { found = true; break; } tt += d; if (tt > tMax) break; }
        if (!found) continue;
        dist[i] = 0; hit[i] = 1;
        const px = sx + dx * tt, py = sy + dy * tt, pz = sz + dz * tt, e = 0.004;
        const a = sdf(px + e, py - e, pz - e), b = sdf(px - e, py - e, pz + e), g = sdf(px - e, py + e, pz - e), h = sdf(px + e, py + e, pz + e);
        let nx = a - b - g + h, ny = -a - b + g + h, nz = -a + b - g + h; const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= nl; ny /= nl; nz /= nl;
        const aoDist = 0.2, ao = clamp01(sdf(px + nx * aoDist, py + ny * aoDist, pz + nz * aoDist) / (aoDist * K));
        const wnx = m[0] * nx + m[1] * ny + m[2] * nz, wny = m[3] * nx + m[4] * ny + m[5] * nz, wnz = m[6] * nx + m[7] * ny + m[8] * nz;
        /* the surface light, mixed with each band's own tone (the crossing band in front, the tall face brightest) */
        const surfaceLight = Math.pow(Math.max(0, wnx * L[0] + wny * L[1] + wnz * L[2]) * (0.3 + 0.7 * ao), 0.75);
        bright[i] = 0.4 * surfaceLight + 0.6 * light(px, py);
        opacity[i] = fade(px, py);
      }
    }
    if (p.shadow > 0) chamfer(dist, cols, rows);
    /* film grain: light specks on dark, dark specks on light. It stays still, as in the sketch's paused state */
    const grain = grainTile(rand, theme.grain === 'dark');
    return { W, H, p, theme, cp, ox, oy, cols, rows, n, N, atlas, stars, rnd, jitF, toneF, hit, bright, opacity, dist, scale, grain };
  }
  const sceneKey = o => JSON.stringify(Object.assign({}, o, { frame: 0 }));

  /* draws frame o.frame (0 to loop - 1, default 0) */
  function render(ctx, o) {
    const key = sceneKey(o);
    if (!scene || scene.key !== key) { scene = prepare(o); scene.key = key; }
    const { W, H, p, theme, cp, ox, oy, cols, rows, n, N, atlas, stars, rnd, jitF, toneF, hit, bright, opacity, dist, scale, grain } = scene;
    const k = ((Math.round(o.frame || 0) % N) + N) % N, jit = jitF.subarray(k * n, k * n + n), tone = toneF.subarray(k * n, k * n + n);
    const t = k / TICK_HZ;   /* (time in seconds, for the stars and the blinking marks) */

    ctx.save(); ctx.globalAlpha = 1; ctx.fillStyle = theme.bg; ctx.fillRect(0, 0, W, H);
    /* stars: floating rings and dither squares off the grid (stars: false leaves them out; their drift isn't made to loop) */
    if (p.stars !== false) for (const s of stars) {
      const twinkle = 0.5 + 0.5 * Math.sin(t * s.rate + s.phase); if (twinkle < 0.15) continue;
      const x = fract(s.x - t * 0.004 * s.z) * W, y = fract(s.y) * H, size = cp * (0.55 + 0.45 * s.z);
      ctx.globalAlpha = (0.25 + 0.75 * twinkle) * s.z;
      const row = fract(s.phase * 7.31) < p.gray * 0.6 ? ROW_GRAY : ROW_ACCENT;
      ctx.drawImage(atlas, s.level * cp, row * cp, cp, cp, x, y, size, size);
    }
    ctx.globalAlpha = 1;
    /* draw: logo cells, then for empty cells the shadow grid, the background grid or the odd faint mark */
    const cellsPerUnit = scale / cp, nearR = (0.03 + p.shadow * 0.12) * cellsPerUnit, farR = (0.08 + p.shadow * 0.5) * cellsPerUnit, shift = (0.06 + p.shadow * 0.3) * cellsPerUnit;
    const lxy = Math.hypot(L[0], L[1]), shiftC = Math.round((L[0] / lxy) * shift), shiftR = Math.round((-L[1] / lxy) * shift);
    /* the faint marks blink on and off a few times a loop (the sketch's 0.8 steps a second, rounded to fit the loop) */
    const blinks = Math.max(1, Math.round((N / TICK_HZ) * 0.8));
    for (let r = 0; r < rows; r++) {
      const y0 = oy + r * cp;
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c, x0 = ox + c * cp;
        if (hit[i]) {
          /* even the darkest logo cells stay distinct from the background and shadow grids */
          const level = Math.min(LEVELS - 1, Math.max(4, 3 + Math.floor(bright[i] * 5.999 + jit[i])));
          ctx.globalAlpha = opacity[i]; ctx.drawImage(atlas, level * cp, tone[i] * cp, cp, cp, x0, y0, cp, cp); ctx.globalAlpha = 1; continue;
        }
        const accentRow = tone[i] * cp;
        if (p.shadow > 0) {
          const near = 1 - dist[i] / nearR, sc = c + shiftC, sr = r + shiftR;
          const cast = sc >= 0 && sc < cols && sr >= 0 && sr < rows ? 1 - dist[sr * cols + sc] / farR : 0;
          const hh = Math.max(near, cast * 0.9) + jit[i] * 0.12;
          if (hh > 0 && fract(rnd[i] * 7.31) <= hh * 1.8) { ctx.drawImage(atlas, (hh > 0.6 ? 3 : hh > 0.3 ? 2 : 1) * cp, accentRow, cp, cp, x0, y0, cp, cp); continue; }
        }
        if (p.grid > 0 && fract(rnd[i] * 3.97) < p.grid) {
          const v = fract(rnd[i] * 31.7) + jit[i] * 0.15;
          ctx.globalAlpha = GRID_ALPHA; ctx.drawImage(atlas, (v > 0.85 ? 3 : v > 0.6 ? 2 : 1) * cp, accentRow, cp, cp, x0, y0, cp, cp); ctx.globalAlpha = 1; continue;
        }
        const step = Math.floor((k / N) * blinks + rnd[i] * 9) % blinks, blink = fract(rnd[i] * 53.3 + step * 0.618);
        if (blink < 0.0035) { const row = fract(rnd[i] * 17.1) < p.gray * 0.6 ? ROW_GRAY : ROW_ACCENT; ctx.globalAlpha = 0.6; ctx.drawImage(atlas, 2 * cp, row * cp, cp, cp, x0, y0, cp, cp); ctx.globalAlpha = 1; }
      }
    }
    ctx.fillStyle = ctx.createPattern(grain, 'repeat'); ctx.fillRect(0, 0, W, H);
    /* the card's scrim: darker toward the top and bottom (on the light theme, paler) */
    if (Array.isArray(p.scrim) && p.scrim.length) {
      const gr = ctx.createLinearGradient(0, 0, 0, H), rgb = o.theme === 'light' ? '241, 244, 247' : '0, 0, 0';
      for (const [at, a] of p.scrim) gr.addColorStop(Math.max(0, Math.min(1, at)), `rgba(${rgb}, ${a})`);
      ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
  }

  function chamfer(d, cols, rows) {
    const D = Math.SQRT2;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const i = r * cols + c; let v = d[i];
      if (c > 0) v = Math.min(v, d[i - 1] + 1);
      if (r > 0) { v = Math.min(v, d[i - cols] + 1); if (c > 0) v = Math.min(v, d[i - cols - 1] + D); if (c < cols - 1) v = Math.min(v, d[i - cols + 1] + D); }
      d[i] = v; }
    for (let r = rows - 1; r >= 0; r--) for (let c = cols - 1; c >= 0; c--) { const i = r * cols + c; let v = d[i];
      if (c < cols - 1) v = Math.min(v, d[i + 1] + 1);
      if (r < rows - 1) { v = Math.min(v, d[i + cols] + 1); if (c < cols - 1) v = Math.min(v, d[i + cols + 1] + D); if (c > 0) v = Math.min(v, d[i + cols - 1] + D); }
      d[i] = v; }
  }
  function grainTile(rand, dark) {
    const c = document.createElement('canvas'); c.width = c.height = GRAIN_TILE;
    const g = c.getContext('2d'), img = g.createImageData(GRAIN_TILE, GRAIN_TILE);
    for (let i = 0; i < GRAIN_TILE * GRAIN_TILE; i++) { const v = dark ? (rand() * 70) | 0 : (120 + rand() * 135) | 0;
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = rand() < 0.55 ? (rand() * 26) | 0 : 0; }
    g.putImageData(img, 0, 0); return c;
  }
  function rotation(yaw, pitch, roll) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(pitch), sx = Math.sin(pitch), cz = Math.cos(roll), sz = Math.sin(roll);
    return mul([cz, -sz, 0, sz, cz, 0, 0, 0, 1], mul([1, 0, 0, 0, cx, -sx, 0, sx, cx], [cy, 0, sy, 0, 1, 0, -sy, 0, cy]));
  }
  function mul(a, b) { const o = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]; return o; }
  function normalize([x, y, z]) { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; }
  function mulberry32(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v), fract = v => v - Math.floor(v);

  /* ---------- the logo's depth (from the sketch's shapes.js): u and v are the SVG's 32 x 32 coordinates ---------- */
  /* how far a point is outside the descending band, which crosses in front and folds into the tall face at u = 24 */
  function bandDistance(u, v){ const upper = 12.17 + (u - 9.4) * 0.76, lower = 16 + (u - 5.2) * 0.91; return Math.max(upper - v, v - lower); }
  /* the tone of the band at a hit: the front band lighter, a darker contact edge beside it, the tall face brightest */
  function faceLight(x, y){
    const u = (x + 1) * 16, v = (1 - y) * 16, outside = bandDistance(u, v), front = clamp01(0.5 - outside / 0.6), contact = clamp01(1 - outside / 1.8);
    const band = 0.36 + 0.30 * front - 0.12 * contact * (1 - front), face = clamp01((u - 23.4) / 1.2);
    return band + (0.98 - band) * face;
  }
  /* the contact shadow: logo glyphs fade a little where a band passes behind another, and along the fold into the tall face */
  function faceOpacity(x, y){
    const u = (x + 1) * 16, v = (1 - y) * 16, outside = bandDistance(u, v), behind = clamp01(0.5 + outside / 0.6);
    const crossing = behind * Math.exp(-Math.max(0, outside) / 1.4), upright = Math.exp(-(((u - 23.7) / 1.9) ** 2));
    return 1 - 0.32 * clamp01((24 - u) / 0.8) * Math.max(crossing, upright);
  }

  window.AsciiSparkle = { render, THEMES, FPS: TICK_HZ };
})();
