// NUMBER & PROBABILITY MODULE: number lines with inequalities, Venn diagrams (2 or 3 sets, shading),
// probability tree diagrams (with blanks for pupils to fill in).
import { registerType, MODULES, TYPES } from '../core/registry.js';
import { parseList, fmtNum, sub, norm, perp, mul, add } from '../core/geom.js';
import { strokeFields, textFields, posFields, strokeDefaults, textDefaults, S, T, labelOffset, axisEndFields, axisArrow, addChartTitle } from './common.js';

const at = (a) => a?.at ?? [0, 0];
const numLabel = (v) => (v < 0 ? `$${fmtNum(v, 4)}$` : fmtNum(v, 4));

// ------------------------------------------------------------------ NUMBER LINE
const CIRCLE = [['open', '○ open'], ['closed', '● closed']];
const val = (v) => (v === '' || v == null || !isFinite(+v) ? null : +v);
function nlMigrate(o) {
  if (!o.ineqs) {
    o.ineqs = (o.left !== '' && o.left != null) || (o.right !== '' && o.right != null)
      ? [{ left: o.left ?? '', leftType: o.leftType || 'open', right: o.right ?? '', rightType: o.rightType || 'closed', height: o.ineqHeight ?? 0.45, colour: o.ineqColour || '#e02424' }]
      : [];
  }
  delete o.left; delete o.right; delete o.leftType; delete o.rightType; delete o.ineqHeight; delete o.ineqColour;
}
registerType({
  type: 'numberline', label: 'Number line',
  defaults: (a) => ({
    x: Math.round(at(a)[0]) - 5, y: Math.round(at(a)[1]), length: 10, min: -5, max: 5, step: 1, labelEvery: 1, minorDiv: 1, arrows: true, ineqs: [],
    ...strokeDefaults, ...textDefaults, fontSize: 'small',
  }),
  migrate: nlMigrate,
  fields: [
    {
      type: 'table', key: 'ineqs', label: 'Inequalities (leave a value blank for an arrow to infinity)', addLabel: '+ Add inequality', min: 0,
      newRow: (x) => ({ left: String(x.min + (x.max - x.min) * 0.3), leftType: 'open', right: '', rightType: 'closed', height: 0.45 + 0.35 * x.ineqs.length, colour: '#e02424' }),
      columns: [{ key: 'left', label: 'From', type: 'text' }, { key: 'leftType', label: 'Circle', type: 'select', options: CIRCLE }, { key: 'right', label: 'To', type: 'text' }, { key: 'rightType', label: 'Circle', type: 'select', options: CIRCLE }, { key: 'drop', label: 'Line down', type: 'check', title: 'Draw a line down from each circle to the number line', invertNull: true }, { key: 'colour', label: 'Colour', type: 'colour' }],
    },
    { type: 'row', label: 'Scale', fields: [{ key: 'min', label: 'Min', type: 'number' }, { key: 'max', label: 'Max', type: 'number' }, { key: 'step', label: 'Step', type: 'number', min: 0 }] },
    { key: 'labelEvery', label: 'Number every n ticks (0 = none)', type: 'stepper', min: 0, max: 10 },
    { key: 'minorDiv', label: 'Minor ticks per step', type: 'stepper', min: 1, max: 10 },
    ...axisEndFields('axisStart', 'axisEnd', 'arrow', 'arrow'),
  ],
  frame(o) {
    const u = o.length / ((o.max - o.min) || 1), fb = o.arrows === false ? 'none' : 'arrow';
    const s0 = o.axisStart ?? fb, s1 = o.axisEnd ?? fb;
    return { u, X: (v) => o.x + (v - o.min) * u, V: (x) => o.min + (x - o.x) / u, ext0: s0 === 'arrow' ? 0.4 : 0, ext: s1 === 'arrow' ? 0.4 : 0, arrow: axisArrow(s0, s1) };
  },
  render(o) {
    const out = [], t = T(o), st = S(o), { X, ext, ext0, arrow } = this.frame(o);
    out.push({ k: 'path', pts: [[o.x - ext0, o.y], [o.x + o.length + ext, o.y]], ...st, arrow, arrowable: true, part: 'line' });
    const nT = Math.round((o.max - o.min) / o.step);
    if (o.step > 0 && nT <= 200) {
      for (let i = 0; i <= nT * o.minorDiv; i++) {
        const v = o.min + (i * o.step) / o.minorDiv, major = i % o.minorDiv === 0, h = major ? 0.15 : 0.08;
        out.push({ k: 'path', pts: [[X(v), o.y - h], [X(v), o.y + h]], ...st, dash: 'solid', lw: o.lw * 0.8, part: 'ticks' });
        if (major && o.labelEvery > 0 && (i / o.minorDiv) % o.labelEvery === 0) out.push({ k: 'text', p: [X(v), o.y - 0.22], text: numLabel(+v.toFixed(10)), anchor: 'north', ...t, part: 'nums' });
      }
    }
    o.ineqs.forEach((q, n) => {
      const L = val(q.left), R = val(q.right);
      if (L == null && R == null) return;
      const h = o.y + (q.height ?? 0.45), ic = { color: q.colour || '#e02424', lw: 1.2, part: `ineq${n}` };
      const xL = L != null ? X(L) : o.x - ext0, xR = R != null ? X(R) : o.x + o.length + ext, r = 0.09;
      out.push({ k: 'path', pts: [[L != null ? xL + r : xL, h], [R != null ? xR - r : xR, h]], ...ic, arrow: L == null ? 'start' : R == null ? 'end' : 'none' });
      const drop = q.drop !== false;
      if (L != null) { if (drop) out.push({ k: 'path', pts: [[xL, o.y], [xL, h - r]], ...ic, lw: 0.6 }); out.push({ k: 'dot', p: [xL, h], r: 2.6, color: ic.color, open: q.leftType === 'open', part: ic.part }); }
      if (R != null) { if (drop) out.push({ k: 'path', pts: [[xR, o.y], [xR, h - r]], ...ic, lw: 0.6 }); out.push({ k: 'dot', p: [xR, h], r: 2.6, color: ic.color, open: q.rightType === 'open', part: ic.part }); }
    });
    return out;
  },
  // ends of the line change its range; each inequality's ends can be dragged sideways (value) and up/down (height)
  handles(o) {
    const F = this.frame(o), fine = o.step / Math.max(1, o.minorDiv);
    const fit = (v, m) => (m?.shift ? Math.round(v * 100) / 100 : Math.round(v / fine) * fine);
    const hs = [
      { p: [o.x, o.y], free: true, set: (o2, p, m) => { const v = Math.min(Math.round(F.V(p[0]) / o.step) * o.step, o.max - o.step); o2.x = +(o.x + (v - o.min) * F.u).toFixed(4); o2.length = +((o.max - v) * F.u).toFixed(4); o2.min = +v.toFixed(6); } },
      { p: [o.x + o.length, o.y], free: true, set: (o2, p) => { const v = Math.max(Math.round(F.V(p[0]) / o.step) * o.step, o.min + o.step); o2.length = +((v - o.min) * F.u).toFixed(4); o2.max = +v.toFixed(6); } },
    ];
    o.ineqs.forEach((q, n) => {
      const h = o.y + (q.height ?? 0.45);
      const height = (p, m) => Math.max(0.25, m?.shift ? Math.round((p[1] - o.y) * 100) / 100 : Math.round((p[1] - o.y) * 20) / 20);
      [['left', o.x - F.ext0], ['right', o.x + o.length + F.ext]].forEach(([side, xInf]) => {
        const v = val(q[side]);
        hs.push({ p: [v != null ? F.X(v) : xInf, h], free: true, data: true, set: (o2, p, m) => { o2.ineqs[n].height = height(p, m); if (v != null) o2.ineqs[n][side] = String(+fit(F.V(p[0]), m).toFixed(6)); } });
      });
    });
    return hs;
  },
});

// ------------------------------------------------------------------ VENN DIAGRAM
const REGIONS2 = [['A', 'A only'], ['B', 'B only'], ['AB', 'A ∩ B'], ['out', 'Outside']];
const REGIONS3 = [['A', 'A only'], ['B', 'B only'], ['C', 'C only'], ['AB', 'A ∩ B only'], ['AC', 'A ∩ C only'], ['BC', 'B ∩ C only'], ['ABC', 'A ∩ B ∩ C'], ['out', 'Outside']];

function vennGeometry(o) {
  const r = o.r, c = [o.x, o.y];
  if (o.sets === 3) {
    const d = r * 0.62;
    return { circles: { A: [c[0] - d * 0.87, c[1] + d * 0.5], B: [c[0] + d * 0.87, c[1] + d * 0.5], C: [c[0], c[1] - d] }, box: [c[0] - r * 2.1, c[1] - r * 2.0, c[0] + r * 2.1, c[1] + r * 1.75] };
  }
  const d = r * 0.6;
  return { circles: { A: [c[0] - d, c[1]], B: [c[0] + d, c[1]] }, box: [c[0] - r * 2.3, c[1] - r * 1.35, c[0] + r * 2.3, c[1] + r * 1.35] };
}

registerType({
  type: 'venn', label: 'Venn diagram', dataFirst: true, optionsTitle: 'Venn diagram',
  defaults: (a) => ({
    x: at(a)[0], y: at(a)[1], r: 1.6, sets: a?.sets ?? 2, nameA: 'A', nameB: 'B', nameC: 'C', universe: 'ξ', showBox: true,
    vA: '', vB: '', vC: '', vAB: '', vAC: '', vBC: '', vABC: '', vout: '', fills: {}, shadeColour: '#9ecae1', ...strokeDefaults, ...textDefaults,
  }),
  fields: (o) => [
    { type: 'heading', label: 'Fill regions' },
    { type: 'button', icon: '🪣', label: 'Paint bucket', note: 'Click a region to fill it, click again to clear', run: (x, ed) => ed.togglePaint(x.id, x.shadeColour), toggleOn: (x, ed) => ed.paint?.id === x.id },
    { key: 'shadeColour', label: 'Colour', type: 'color', none: false },
    { key: 'shadeOpacity', label: 'Opacity', type: 'slider', min: 0.05, max: 1, step: 0.05, fallback: 1 },
    { type: 'button', label: 'Clear all fills', action: (x) => { x.fills = {}; } },
    { type: 'heading', label: 'Venn diagram' },
    ...posFields('x', 'y', 'Centre'),
    { key: 'sets', label: 'Number of sets', type: 'select', options: [[2, '2 sets'], [3, '3 sets']], numeric: true },
    { key: 'r', label: 'Circle radius (cm)', type: 'number', step: 0.1, min: 0.3 },
    { type: 'row', label: 'Set names', fields: [{ key: 'nameA', label: 'A', type: 'text' }, { key: 'nameB', label: 'B', type: 'text' }, ...(o.sets === 3 ? [{ key: 'nameC', label: 'C', type: 'text' }] : [])] },
    { key: 'showBox', label: 'Universal set box', type: 'checkbox' },
    { key: 'universe', label: 'Universal set label', type: 'text' },
    { type: 'heading', label: 'Region contents (numbers, elements or blank)' },
    ...(o.sets === 3 ? REGIONS3 : REGIONS2).map(([k, l]) => ({ key: `v${k}`, label: l, type: 'text' })),
    ...strokeFields(), ...textFields(),
  ],
  render(o) {
    const out = [], { circles, box } = vennGeometry(o), t = T(o), st = S(o);
    const names = o.sets === 3 ? ['A', 'B', 'C'] : ['A', 'B'];
    // filled regions: region = inside the named sets, outside the others (each with its own colour)
    for (const [reg, colour] of Object.entries(o.fills || {})) {
      const incl = reg === 'out' ? [] : reg.split('');
      if (!incl.every((n) => names.includes(n))) continue;
      const excl = names.filter((n) => !incl.includes(n));
      out.push({ k: 'region', box, incl: incl.map((n) => ({ c: circles[n], r: o.r })), excl: excl.map((n) => ({ c: circles[n], r: o.r })), fill: colour, fillOpacity: o.shadeOpacity ?? 1, part: 'shading' });
    }
    if (o.showBox) {
      out.push({ k: 'path', pts: [[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]]], closed: true, ...st, part: 'box' });
      if (o.universe) out.push({ k: 'text', p: [box[0] + 0.15, box[3] - 0.12], text: o.universe, anchor: 'north west', ...t, part: 'universe' });
    }
    names.forEach((n) => out.push({ k: 'ellipse', c: circles[n], rx: o.r, ry: o.r, ...st, part: `set${n}` }));
    out.unshift({ k: 'hit', pts: [[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]]], closed: true, area: true, part: 'box' });
    // set labels outside circles
    const c0 = [o.x, o.y];
    names.forEach((n) => {
      const cc = circles[n], dir = o.sets === 3 ? norm(sub(cc, c0)) : [n === 'A' ? -0.6 : 0.6, 0.8];
      const nm = o[`name${n}`];
      if (nm) out.push({ k: 'text', p: labelOffset(add(cc, mul(norm(dir), o.r)), norm(dir), nm, o.fontSize, 0.1), text: nm, ...t, part: `name${n}` });
    });
    // region values
    const C = circles, r = o.r;
    const pos = o.sets === 3 ? {
      A: add(C.A, mul(norm(sub(C.A, c0)), r * 0.45)), B: add(C.B, mul(norm(sub(C.B, c0)), r * 0.45)), C: add(C.C, mul(norm(sub(C.C, c0)), r * 0.45)),
      AB: add(c0, mul(norm(add(sub(C.A, c0), sub(C.B, c0))), r * 0.72)), AC: add(c0, mul(norm(add(sub(C.A, c0), sub(C.C, c0))), r * 0.72)),
      BC: add(c0, mul(norm(add(sub(C.B, c0), sub(C.C, c0))), r * 0.72)), ABC: c0, out: [box[2] - 0.4, box[1] + 0.3],
    } : { A: [C.A[0] - r * 0.45, C.A[1]], B: [C.B[0] + r * 0.45, C.B[1]], AB: c0, out: [box[2] - 0.4, box[1] + 0.3] };
    Object.entries(pos).forEach(([k, p]) => { const v = o[`v${k}`]; if (v) out.push({ k: 'text', p, text: v, ...t, part: `v${k}` }); });
    void perp;
    return out;
  },
  handles: (o) => [{ p: [vennGeometry(o).circles.B[0] + o.r, o.y], set: (o2, [x]) => { o2.r = Math.max(0.3, (x - o2.x) / (o2.sets === 3 ? 1.54 : 1.6)); } }],
  // old diagrams: a list of shaded regions in one colour → a colour for each region
  migrate(o) { if (!o.fills || (o.shade?.length && !Object.keys(o.fills).length)) { o.fills = Object.fromEntries((o.shade || []).map((r) => [r, o.shadeColour || '#9ecae1'])); } delete o.shade; },
  /** Which region a point is in: 'A', 'AB', 'ABC', 'out' … (null outside the box) */
  regionAt(o, [x, y]) {
    const { circles, box } = vennGeometry(o);
    if (o.showBox && (x < box[0] || x > box[2] || y < box[1] || y > box[3])) return null;
    const inside = Object.keys(circles).filter((n) => Math.hypot(x - circles[n][0], y - circles[n][1]) <= o.r);
    return inside.length ? inside.join('') : 'out';
  },
});

// ------------------------------------------------------------------ TREE DIAGRAM
const fracOf = (t) => { const m = /^\s*(-?\d+)\s*\/\s*(\d+)\s*$/.exec(String(t ?? '')); return m ? `$\\frac{${m[1]}}{${m[2]}}$` : t; };
function treeMigrate(o) {
  if (!o.stages || !Array.isArray(o.stages)) {
    const n = +o.stages || 2, st = [];
    for (let s = 1; s <= n; s++) {
      const names = parseList(o[`outcomes${s}`] ?? '').filter(Boolean);
      const probLines = String(o[`probs${s}`] ?? '').split('\n').map((l) => parseList(l));
      const paths = st.reduce((k, x) => k * Math.max(1, x.rows.length), 1);
      st.push({ rows: names.map((name, j) => ({ name, p: Array.from({ length: paths }, (_, i) => (probLines[Math.min(i, probLines.length - 1)] || [])[j] ?? '') })) });
    }
    o.stages = st.length ? st : [{ rows: [{ name: 'Outcome 1', p: [''] }, { name: 'Outcome 2', p: [''] }] }];
    if (o.branch) o.lens = o.stages.map(() => o.branch);
  }
  for (let s = 1; s <= 3; s++) { delete o[`outcomes${s}`]; delete o[`probs${s}`]; }
  delete o.branch; delete o.spread;
  o.lens ??= []; o.gaps ??= []; o.spreads ??= [];
}
/** Labels for the paths leading into a stage, e.g. ['Red', 'Blue'] or ['Red, Red', 'Red, Blue', ...] */
function treePaths(o, s) {
  let paths = [''];
  for (let t = 0; t < s; t++) paths = paths.flatMap((p) => o.stages[t].rows.map((r) => (p ? `${p}, ${r.name}` : r.name)));
  return paths;
}
function treeLayout(o) {
  const ks = o.stages.map((st) => Math.max(1, st.rows.length));
  const lens = ks.map((_, s) => +(o.lens[s] ?? 2.8));
  const gaps = ks.map((_, s) => (s === 0 ? 0 : +(o.gaps[s] ?? 0.9)));
  const spreads = ks.map((_, s) => +(o.spreads[s] ?? Math.max(1.1, 1.1 * ks.slice(s + 1).reduce((a, b) => a * b, 1))));
  return { ks, lens, gaps, spreads };
}
registerType({
  type: 'tree', label: 'Tree diagram',
  defaults: (a) => ({
    x: at(a)[0] - 4, y: at(a)[1], stages: [
      { rows: [{ name: 'Outcome 1', p: [''] }, { name: 'Outcome 2', p: [''] }] },
      { rows: [{ name: 'Outcome 1', p: ['', ''] }, { name: 'Outcome 2', p: ['', ''] }] },
    ],
    lens: [], gaps: [], spreads: [], showResults: false, ...strokeDefaults, ...textDefaults, fontSize: 'small', lw: 0.6,
  }),
  migrate: treeMigrate,
  fields: (o) => [
    ...o.stages.map((st, s) => {
      const paths = treePaths(o, s);
      return {
        type: 'table', key: `stages.${s}.rows`, label: `Stage ${s + 1}`, addLabel: '+ Add outcome', min: 1,
        newRow: () => ({ name: `Outcome ${st.rows.length + 1}`, p: paths.map(() => '') }),
        columns: [{ key: 'name', label: 'Outcome', type: 'text' }, ...paths.map((pa, i) => ({ key: `p.${i}`, label: s === 0 ? 'Probability' : `P(… after ${pa})`, type: 'text' }))],
      };
    }),
    { type: 'button', label: '+ Add a stage', action: (x) => { if (x.stages.length < 3) { const last = x.stages[x.stages.length - 1]; const paths = treePaths(x, x.stages.length).length; x.stages.push({ rows: last.rows.map((r) => ({ name: r.name, p: Array(paths).fill('') })) }); } } },
    { type: 'button', label: '− Remove the last stage', action: (x) => { if (x.stages.length > 1) x.stages.pop(); } },
    { key: 'showResults', label: 'Show the combined outcomes at the end', type: 'toggle' },
    { type: 'button', label: 'Reset the spacing', action: (x) => { x.lens = []; x.gaps = []; x.spreads = []; } },
  ],
  help: 'Type probabilities like 3/7 – they become fractions automatically.',
  render(o) {
    const out = [], t = T(o), st = S(o), L = treeLayout(o);
    const draw = (start, s, prefix, pathIndex) => {
      if (s >= o.stages.length) {
        if (o.showResults) out.push({ k: 'text', p: [start[0] + 0.9, start[1]], text: prefix.join(', '), anchor: 'west', ...t, part: 'results' });
        return;
      }
      const rows = o.stages[s].rows, k = rows.length;
      const from = [start[0] + L.gaps[s], start[1]];
      rows.forEach((row, j) => {
        const end = [from[0] + L.lens[s], start[1] + ((k - 1) / 2 - j) * L.spreads[s]];
        const id = `${s}-${pathIndex * k + j}`;
        out.push({ k: 'path', pts: [from, end], ...st, arrowable: true, part: `br${id}` });
        out.push({ k: 'text', p: [end[0] + 0.1, end[1]], text: row.name, anchor: 'west', ...t, part: `out${id}` });
        const d = norm(sub(end, from)), n = perp(d), m = mul(add(from, end), 0.5);
        const side = end[1] >= from[1] ? 1 : -1;
        const pr = fracOf(row.p?.[pathIndex]);
        if (pr) out.push({ k: 'text', p: labelOffset(m, mul(n, side * (d[0] > 0 ? 1 : -1)), pr, o.fontSize, 0.1), text: pr, ...t, part: `pr${id}` });
        draw([end[0] + 0.55 + 0.12 * String(row.name).length * 0.5, end[1]], s + 1, [...prefix, row.name], pathIndex * k + j);
      });
    };
    draw([o.x, o.y], 0, [], 0);
    return out;
  },
  // per stage: the top branch's end sets the branch length and how far the branches fan out (symmetrically);
  // the start of each later stage sets the gap after the previous outcomes
  handles(o) {
    const L = treeLayout(o), hs = [];
    let start = [o.x, o.y];
    o.stages.forEach((stg, s) => {
      const k = stg.rows.length, from = [start[0] + L.gaps[s], start[1]];
      const end = [from[0] + L.lens[s], start[1] + ((k - 1) / 2) * L.spreads[s]];
      const s0 = start;
      if (s > 0) hs.push({ p: from, free: true, set: (o2, p) => { o2.gaps[s] = Math.max(0.2, Math.round((p[0] - s0[0]) * 10) / 10); } });
      hs.push({
        p: end, free: true, data: true,
        set: (o2, p) => {
          o2.lens[s] = Math.max(0.5, Math.round((p[0] - from[0]) * 10) / 10);
          if (k > 1) o2.spreads[s] = Math.max(0.3, Math.round(((2 * (p[1] - s0[1])) / (k - 1)) * 20) / 20);
        },
      });
      const top = stg.rows[0];
      start = [end[0] + 0.55 + 0.12 * String(top?.name ?? '').length * 0.5, end[1]];
    });
    return hs;
  },
});

const NUMBER = ({
  tools: [
    {
      label: 'Number line', icon: '↔', steps: ['place', 'place'], hint: ['Click the left end of the number line', 'Click the right end'],
      make: ([a, b], api) => {
        // 1 unit = 1 cm: the line gets one whole number per centimetre, with 0 in the middle
        const L = Math.round(Math.abs(b.w[0] - a.w[0]));
        if (L < 2) return null;
        const min = -Math.floor(L / 2);
        return api.create('numberline', { x: Math.round(Math.min(a.w[0], b.w[0])), y: Math.round(a.w[1]), length: L, min, max: min + L });
      },
    },
    {
      label: 'Inequality', icon: '⟜', steps: ['place'], hint: ['Click where 0 on the number line should go'],
      make: ([a], api) => api.create('numberline', { x: Math.round(a.w[0]) - 5, y: Math.round(a.w[1]), ineqs: [{ left: '-2', leftType: 'open', right: '3', rightType: 'closed', height: 0.45, colour: '#e02424' }] }),
    },
    {
      label: 'Venn diagram (2 sets)', icon: '⚭', steps: ['place', 'place'], hint: ['Click one corner of the universal set box', 'Click the opposite corner'],
      make: ([a, b], api) => { const w = Math.abs(b.w[0] - a.w[0]); return w >= 2 ? api.create('venn', { x: (a.w[0] + b.w[0]) / 2, y: (a.w[1] + b.w[1]) / 2, r: Math.round((w / 4.6) * 10) / 10, sets: 2 }) : null; },
    },
    {
      label: 'Venn diagram (3 sets)', icon: '⛬', steps: ['place', 'place'], hint: ['Click one corner of the universal set box', 'Click the opposite corner'],
      make: ([a, b], api) => { const w = Math.abs(b.w[0] - a.w[0]); return w >= 2 ? api.create('venn', { x: (a.w[0] + b.w[0]) / 2, y: (a.w[1] + b.w[1]) / 2, r: Math.round((w / 4.2) * 10) / 10, sets: 3 }) : null; },
    },
    { label: 'Tree diagram', icon: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12L10.5 6.5M3 12L10.5 17.5M12.5 6.5L20.5 3.5M12.5 6.5L20.5 9.5M12.5 17.5L20.5 14.5M12.5 17.5L20.5 20.5"/></svg>', steps: ['place'], hint: ['Click where the tree starts'], make: ([a], api) => api.create('tree', { x: a.w[0], y: a.w[1] }) },
  ],
  templates: [
    { name: 'Inequality −2 < x ≤ 3', build: () => [{ type: 'numberline', props: { ineqs: [{ left: '-2', leftType: 'open', right: '3', rightType: 'closed', height: 0.45, colour: '#e02424' }] } }] },
    { name: 'Inequality x ≥ 1', build: () => [{ type: 'numberline', props: { ineqs: [{ left: '1', leftType: 'closed', right: '', rightType: 'closed', height: 0.45, colour: '#e02424' }] } }] },
    { name: 'Two inequalities', build: () => [{ type: 'numberline', props: { ineqs: [{ left: '-3', leftType: 'closed', right: '2', rightType: 'open', height: 0.45, colour: '#e02424' }, { left: '0', leftType: 'open', right: '', rightType: 'closed', height: 0.85, colour: '#1c64f2' }] } }] },
    { name: 'Blank number line', build: () => [{ type: 'numberline', props: {} }] },
    { name: 'Decimal number line', build: () => [{ type: 'numberline', props: { min: 0, max: 1, step: 0.1, labelEvery: 1, length: 10 } }] },
    { name: 'Venn diagram (2 sets)', build: () => [{ type: 'venn', props: { vA: '12', vB: '9', vAB: '5', vout: '4' } }] },
    { name: 'Venn – shade A ∩ B′', build: () => [{ type: 'venn', props: { shade: ['A'] } }] },
    { name: 'Venn diagram (3 sets)', build: () => [{ type: 'venn', props: { sets: 3, r: 1.6 } }] },
    { name: 'Tree diagram (without replacement)', build: () => [{ type: 'tree', props: { stages: 2, outcomes1: 'Red, Blue', probs1: '$\\frac{3}{7}$, $\\frac{4}{7}$', outcomes2: 'Red, Blue', probs2: '$\\frac{2}{6}$, $\\frac{4}{6}$\n$\\frac{3}{6}$, $\\frac{3}{6}$' } }] },
    { name: 'Tree diagram (blanks)', build: () => [{ type: 'tree', props: { stages: 2, probs1: '0.3, ', probs2: '0.6, \n, ', outcomes1: 'Pass, Fail', outcomes2: 'Pass, Fail' } }] },
    { name: 'Tree diagram (3 coins)', build: () => [{ type: 'tree', props: { stages: 3, outcomes1: 'H, T', outcomes2: 'H, T', outcomes3: 'H, T', probs1: '$\\frac{1}{2}$, $\\frac{1}{2}$', probs2: '$\\frac{1}{2}$, $\\frac{1}{2}$', probs3: '$\\frac{1}{2}$, $\\frac{1}{2}$', branch: 2.2, spread: 1.2, showResults: true } }] },
  ],
});

// Venn and tree diagrams can have a title too
for (const t of ['venn', 'tree']) addChartTitle(TYPES[t]);

// number lines and inequalities live in Basic; Venn diagrams and tree diagrams in Charts
{
  const basic = MODULES.find((m) => m.id === 'basic'), charts = MODULES.find((m) => m.id === 'charts');
  const isNL = (label) => /number line|inequalit/i.test(label);
  for (const t of NUMBER.tools) (isNL(t.label) ? basic : charts).tools.push({ ...t, group: isNL(t.label) ? 'Number lines' : 'Probability & sets' });
  for (const t of NUMBER.templates) (isNL(t.name) ? basic : charts).templates.push(t);
}

// new number lines: one step = whole centimetres, so the ticks sit on the canvas dots
TYPES.numberline.unitSize = (o) => {
  const n = Math.max(1, Math.round((o.max - o.min) / o.step));
  let u = 1; while (n * u < 6 && u < 8) u *= 2;
  o.length = +(((o.max - o.min) / o.step) * u).toFixed(4); o.x = Math.round(o.x); o.y = Math.round(o.y);
};
for (const t of ['venn', 'tree']) TYPES[t].unitSize = (o) => { o.x = Math.round(o.x); o.y = Math.round(o.y); };

// ------------------------------------------------------------------ parts
Object.assign(TYPES.numberline, {
  partName: (o, p) => ({ line: 'Line', ticks: 'Tick marks', nums: 'Numbers' }[p] || (p.startsWith('ineq') ? `Inequality ${+p.slice(4) + 1}` : p)),
  partFields: (o, p) => {
    const m = /^ineq(\d+)$/.exec(p);
    if (!m) return [];
    const k = `ineqs.${m[1]}.`;
    return [{ type: 'row', label: 'From', fields: [{ key: `${k}left`, label: 'Value (blank = −∞)', type: 'text' }, { key: `${k}leftType`, label: 'Circle', type: 'select', options: CIRCLE }] },
      { type: 'row', label: 'To', fields: [{ key: `${k}right`, label: 'Value (blank = ∞)', type: 'text' }, { key: `${k}rightType`, label: 'Circle', type: 'select', options: CIRCLE }] }];
  },
});
Object.assign(TYPES.venn, {
  partName: (o, p) => ({ box: 'Universal set box', universe: 'ξ label', shading: 'Shading' }[p] || (p.startsWith('set') ? `Set ${o[`name${p.slice(3)}`] || p.slice(3)}` : p.startsWith('name') ? `Set name ${p.slice(4)}` : `Region ${p.slice(1)}`)),
  textKey: (o, p) => (p === 'universe' ? 'universe' : p.startsWith('name') ? p : /^v/.test(p) ? p : null),
});
Object.assign(TYPES.tree, {
  partName: (o, p) => (p.startsWith('br') ? `Branch ${p.slice(2)}` : p.startsWith('pr') ? `Probability ${p.slice(2)}` : p.startsWith('out') ? `Outcome ${p.slice(3)}` : 'Results'),
});
