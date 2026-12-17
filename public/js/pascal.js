// Pascal's triangle renderer: rows, optional modulus, and colouring by residue.

const MAX_ROWS = 512;
const MAX_MOD = 64;
const MAX_CATEGORICAL_MOD = 9; // 8 distinct hues for residues 1..8, plus a neutral for 0
const MAX_CELL = 44; // px
const MIN_LABEL_CELL = 18; // px: below this, numbers aren't drawn

// Colours. The categorical hues are applied in this fixed order (residue 1 is
// always blue, residue 2 always orange, ...). Residue 0 is a neutral grey so
// the pattern of non-zero entries stands out.
const THEMES = {
  light: {
    zero: '#e9ebee',
    ink: '#191919',
    cat: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
    darkInkOn: new Set(['#f2a600']), // fills that need dark text instead of white
    seq: ['#cce3fd', '#9dc8f7', '#6aabf1', '#338ced', '#2370cd', '#1757ac', '#0e3d7e'],
    hover: '#191919',
  },
  dark: {
    zero: '#262c34',
    ink: '#e6edf3',
    cat: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
    darkInkOn: new Set(),
    // In dark mode low values sit close to the background and high values are bright
    seq: ['#0e3d7e', '#1757ac', '#2370cd', '#338ced', '#6aabf1', '#9dc8f7', '#cce3fd'],
    hover: '#ffffff',
  },
};

const $ = (id) => document.getElementById(id);
const els = {
  rows: $('rows'),
  rowsNum: $('rows-num'),
  modOn: $('mod-on'),
  mod: $('mod'),
  quick: document.querySelectorAll('[data-mod]'),
  color: $('color-mode'),
  residueOption: document.querySelector('#color-mode option[value="residue"]'),
  nums: $('show-nums'),
  numsHint: $('nums-hint'),
  legend: $('legend'),
  stats: $('stats'),
  wrap: $('triangle-wrap'),
  canvas: $('triangle'),
  hover: $('cell-hover'),
  tip: $('tooltip'),
};
const ctx = els.canvas.getContext('2d');
const darkQuery = matchMedia('(prefers-color-scheme: dark)');

const clampInt = (v, lo, hi, fallback) => {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};

// ---- State (mirrored into the URL so a view can be bookmarked/shared) -------

const params = new URLSearchParams(location.search);
const state = {
  rows: clampInt(params.get('rows'), 1, MAX_ROWS, 16),
  mod: clampInt(params.get('mod'), 0, MAX_MOD, 2), // 0 = no modulus
  color: ['residue', 'divisible', 'shade'].includes(params.get('color')) ? params.get('color') : 'residue',
  nums: params.get('nums') !== '0',
  isolate: null, // legend key currently isolated, or null
};
let lastMod = state.mod >= 2 ? state.mod : 2;
if (state.mod === 1) state.mod = 0;

// ---- Maths --------------------------------------------------------------------

/** Rows of C(n,k) as floats (fine up to row 1029) used for shading when no modulus. */
function floatRows(rows) {
  const out = [Float64Array.of(1)];
  for (let n = 1; n < rows; n++) {
    const prev = out[n - 1];
    const row = new Float64Array(n + 1);
    row[0] = row[n] = 1;
    for (let k = 1; k < n; k++) row[k] = prev[k - 1] + prev[k];
    out.push(row);
  }
  return out;
}

/** Rows of C(n,k) mod m, built with the addition rule so they never overflow. */
function residueRows(rows, m) {
  const out = [Int32Array.of(1 % m)];
  for (let n = 1; n < rows; n++) {
    const prev = out[n - 1];
    const row = new Int32Array(n + 1);
    row[0] = row[n] = 1 % m;
    for (let k = 1; k < n; k++) row[k] = (prev[k - 1] + prev[k]) % m;
    out.push(row);
  }
  return out;
}

/** Exact C(n,k) as a BigInt. */
function binom(n, k) {
  k = Math.min(k, n - k);
  let r = 1n;
  for (let i = 1; i <= k; i++) r = (r * BigInt(n - k + i)) / BigInt(i);
  return r;
}

// Exact values, cached for the small triangles where numbers are drawn in cells
let exactCache = [];
function exactRows(rows) {
  if (exactCache.length >= rows) return exactCache;
  const out = exactCache.length ? exactCache : [[1n]];
  for (let n = out.length; n < rows; n++) {
    const prev = out[n - 1];
    const row = new Array(n + 1);
    row[0] = row[n] = 1n;
    for (let k = 1; k < n; k++) row[k] = prev[k - 1] + prev[k];
    out.push(row);
  }
  exactCache = out;
  return out;
}

// ---- Colour helpers -------------------------------------------------------------

const hexToRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgbToHex = (rgb) => '#' + rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('');

/** Interpolate along a sequential ramp, t in [0, 1]. */
function rampColor(ramp, t) {
  const x = Math.min(1, Math.max(0, t)) * (ramp.length - 1);
  const i = Math.min(ramp.length - 2, Math.floor(x));
  const a = hexToRgb(ramp[i]);
  const b = hexToRgb(ramp[i + 1]);
  const f = x - i;
  return rgbToHex(a.map((c, j) => c + (b[j] - c) * f));
}

/** White or near-black text, whichever reads better on the fill. */
function inkFor(fill, theme) {
  if (fill === theme.zero) return theme.ink;
  if (theme.darkInkOn.has(fill)) return '#0b0b0b';
  const [r, g, b] = hexToRgb(fill).map((c) => {
    c /= 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.4 ? '#0b0b0b' : '#ffffff';
}

// ---- Model: what colour and legend key every cell gets -----------------------------

function effectiveColorMode() {
  if (!state.mod) return 'value';
  if (state.color === 'residue' && state.mod > MAX_CATEGORICAL_MOD) return 'shade';
  return state.color;
}

/** Build the legend entries and a function mapping a residue to {key, fill}. */
function buildScheme(theme, mode, m) {
  if (mode === 'value') return { entries: [], classify: null };

  const shadeFor = (r) => (m === 2 ? theme.seq[4] : rampColor(theme.seq, 0.15 + 0.85 * ((r - 1) / (m - 2))));
  const entries = [{ key: 0, label: '≡ 0', fill: theme.zero }];

  if (mode === 'divisible') {
    entries[0].label = `divisible by ${m}`;
    entries.push({ key: 'nz', label: `not divisible by ${m}`, fill: theme.cat[0] });
    return { entries, classify: (r) => (r === 0 ? entries[0] : entries[1]) };
  }

  for (let r = 1; r < m; r++) {
    entries.push({ key: r, label: `≡ ${r}`, fill: mode === 'residue' ? theme.cat[r - 1] : shadeFor(r) });
  }
  return { entries, classify: (r) => entries[r] };
}

// ---- Rendering -------------------------------------------------------------------

let model = null; // last computed data, reused for hover lookups
let layout = null; // { s, W }

function compute() {
  const theme = darkQuery.matches ? THEMES.dark : THEMES.light;
  const mode = effectiveColorMode();
  const m = state.mod;
  const scheme = buildScheme(theme, mode, m);
  const res = m ? residueRows(state.rows, m) : null;
  const vals = m ? null : floatRows(state.rows);

  const counts = new Map(scheme.entries.map((e) => [e.key, 0]));
  if (res) for (const row of res) for (const r of row) {
    const key = scheme.classify(r).key;
    counts.set(key, counts.get(key) + 1);
  }

  // Largest entry is the middle of the last row; used to scale the log shading
  const maxLog = vals ? Math.log(vals[state.rows - 1][(state.rows - 1) >> 1]) || 1 : 1;

  model = { theme, mode, m, scheme, res, vals, maxLog, counts, total: (state.rows * (state.rows + 1)) / 2 };
}

function cellFill(n, k) {
  const { theme, mode, scheme, res, vals, maxLog } = model;
  if (mode === 'value') {
    return rampColor(theme.seq, 0.1 + 0.9 * (Math.log(vals[n][k]) / maxLog));
  }
  const entry = scheme.classify(res[n][k]);
  if (state.isolate !== null && entry.key !== state.isolate) return theme.zero;
  return entry.fill;
}

function draw() {
  if (!model) compute();
  const { rows } = state;
  const avail = els.wrap.clientWidth;
  const s = Math.max(1, Math.min(MAX_CELL, avail / rows));
  const W = Math.max(avail, s * rows);
  const H = Math.ceil(s * rows);
  const dpr = window.devicePixelRatio || 1;

  els.canvas.style.width = `${W}px`;
  els.canvas.style.height = `${H}px`;
  els.canvas.width = Math.round(W * dpr);
  els.canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);

  const gap = s >= 12 ? 2 : s >= 5 ? 1 : 0;
  const radius = s >= 16 ? 4 : s >= 8 ? 2 : 0;
  const canRound = radius > 0 && typeof ctx.roundRect === 'function';
  const labels = state.nums && s >= MIN_LABEL_CELL;
  const exact = labels ? exactRows(rows) : null;

  if (labels) {
    ctx.font = `600 ${Math.min(14, Math.floor(s * 0.4))}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
  }

  for (let n = 0; n < rows; n++) {
    const x0 = (W - (n + 1) * s) / 2;
    const y = n * s;
    for (let k = 0; k <= n; k++) {
      const x = x0 + k * s;
      const fill = cellFill(n, k);
      ctx.fillStyle = fill;
      if (canRound) {
        ctx.beginPath();
        ctx.roundRect(x + gap / 2, y + gap / 2, s - gap, s - gap, radius);
        ctx.fill();
      } else {
        ctx.fillRect(x + gap / 2, y + gap / 2, s - gap, s - gap);
      }

      if (labels) {
        const text = model.m ? String(model.res[n][k]) : exact[n][k].toString();
        if (ctx.measureText(text).width <= s - gap - 4) {
          ctx.fillStyle = inkFor(fill, model.theme);
          ctx.fillText(text, x + s / 2, y + s / 2 + 0.5);
        }
      }
    }
  }

  layout = { s, W };
  els.numsHint.textContent = state.nums && s < MIN_LABEL_CELL ? '(too many rows to fit numbers)' : '';
}

function renderLegend() {
  const { mode, m, scheme, counts, total, theme } = model;
  els.legend.replaceChildren();

  if (mode === 'value') {
    const bar = document.createElement('div');
    bar.className = 'legend-ramp';
    bar.innerHTML = `<span>small</span><i style="background:linear-gradient(90deg, ${theme.seq.join(',')})"></i><span>large (log scale)</span>`;
    els.legend.append(bar);
    els.stats.textContent = `${state.rows} rows · ${total.toLocaleString()} entries · no modulus`;
    return;
  }

  for (const e of scheme.entries) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip';
    btn.setAttribute('aria-pressed', String(state.isolate === e.key));
    if (state.isolate !== null && state.isolate !== e.key) btn.classList.add('dim');
    btn.title = 'Click to show only these cells';
    btn.innerHTML = `<i style="background:${e.fill}"></i><span></span><small>${counts.get(e.key).toLocaleString()}</small>`;
    btn.querySelector('span').textContent = e.label;
    btn.addEventListener('click', () => {
      state.isolate = state.isolate === e.key ? null : e.key;
      renderLegend();
      draw();
    });
    els.legend.append(btn);
  }

  const zeros = counts.get(0);
  const pct = ((zeros / total) * 100).toFixed(1);
  let note = '';
  if (state.color === 'residue' && m > MAX_CATEGORICAL_MOD) note = ` · mod > ${MAX_CATEGORICAL_MOD} uses shading`;
  els.stats.textContent =
    `${state.rows} rows · ${total.toLocaleString()} entries · ${zeros.toLocaleString()} (${pct}%) divisible by ${m}${note}` +
    ' · click a legend entry to show only those cells';
}

function syncControls() {
  els.rows.value = els.rowsNum.value = state.rows;
  els.modOn.checked = state.mod > 0;
  els.mod.disabled = !state.mod;
  els.mod.value = state.mod || lastMod;
  els.color.disabled = !state.mod;
  els.color.value = state.color;
  els.residueOption.disabled = state.mod > MAX_CATEGORICAL_MOD;
  els.nums.checked = state.nums;
  for (const b of els.quick) {
    b.disabled = !state.mod;
    b.setAttribute('aria-pressed', String(Number(b.dataset.mod) === state.mod));
  }
}

function syncUrl() {
  const q = new URLSearchParams({ rows: state.rows, mod: state.mod, color: state.color, nums: state.nums ? 1 : 0 });
  history.replaceState(null, '', `${location.pathname}?${q}`);
}

let frame = 0;
function update({ recompute = true } = {}) {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    if (recompute) {
      state.isolate = null;
      compute();
    }
    syncControls();
    syncUrl();
    renderLegend();
    draw();
    hideHover();
  });
}

// ---- Hover tooltip -----------------------------------------------------------------

function hideHover() {
  els.hover.hidden = true;
  els.tip.hidden = true;
}

function formatBig(v) {
  const s = v.toString();
  if (s.length <= 24) return BigInt(s).toLocaleString();
  return `${s.slice(0, 6)}… (${s.length} digits)`;
}

els.canvas.addEventListener('mousemove', (ev) => {
  if (!layout) return;
  const { s, W } = layout;
  const n = Math.floor(ev.offsetY / s);
  if (n < 0 || n >= state.rows) return hideHover();
  const x0 = (W - (n + 1) * s) / 2;
  const k = Math.floor((ev.offsetX - x0) / s);
  if (k < 0 || k > n) return hideHover();

  // Outline the hovered cell (at least 6px so it's visible on tiny cells)
  const size = Math.max(s, 6);
  Object.assign(els.hover.style, {
    left: `${x0 + k * s + s / 2 - size / 2}px`,
    top: `${n * s + s / 2 - size / 2}px`,
    width: `${size}px`,
    height: `${size}px`,
    borderColor: model.theme.hover,
  });
  els.hover.hidden = false;

  const lines = [`<strong>Row ${n}, k = ${k}</strong>`, `C(${n}, ${k}) = ${formatBig(binom(n, k))}`];
  if (model.m) lines.push(`≡ ${model.res[n][k]} (mod ${model.m})`);
  els.tip.innerHTML = lines.join('<br>');
  els.tip.hidden = false;

  // Keep the tooltip inside the visible area of the wrapper
  const tipW = els.tip.offsetWidth;
  const left = Math.min(ev.offsetX + 14, els.wrap.scrollLeft + els.wrap.clientWidth - tipW - 4);
  els.tip.style.left = `${Math.max(4, left)}px`;
  els.tip.style.top = `${ev.offsetY + 16}px`;
});
els.canvas.addEventListener('mouseleave', hideHover);

// ---- Wiring --------------------------------------------------------------------

const setRows = (v) => {
  state.rows = clampInt(v, 1, MAX_ROWS, state.rows);
  update();
};
els.rows.addEventListener('input', () => setRows(els.rows.value));
els.rowsNum.addEventListener('change', () => setRows(els.rowsNum.value));

const setMod = (v) => {
  state.mod = clampInt(v, 2, MAX_MOD, lastMod);
  lastMod = state.mod;
  update();
};
els.mod.addEventListener('change', () => setMod(els.mod.value));
for (const b of els.quick) b.addEventListener('click', () => setMod(b.dataset.mod));

els.modOn.addEventListener('change', () => {
  state.mod = els.modOn.checked ? lastMod : 0;
  update();
});

els.color.addEventListener('change', () => {
  state.color = els.color.value;
  update();
});

els.nums.addEventListener('change', () => {
  state.nums = els.nums.checked;
  update({ recompute: false });
});

darkQuery.addEventListener('change', () => update());
new ResizeObserver(() => update({ recompute: false })).observe(els.wrap);

update();
