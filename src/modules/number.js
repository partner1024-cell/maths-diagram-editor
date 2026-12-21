// NUMBER & PROBABILITY MODULE: number lines with inequalities, Venn diagrams (2 or 3 sets, shading),
// probability tree diagrams (with blanks for pupils to fill in).
import { registerType, registerModule, TYPES } from '../core/registry.js';
import { parseList, fmtNum, sub, norm, perp, mul, add } from '../core/geom.js';
import { strokeFields, textFields, posFields, strokeDefaults, textDefaults, S, T, labelOffset } from './common.js';

const at = (a) => a?.at ?? [0, 0];
const numLabel = (v) => (v < 0 ? `$${fmtNum(v, 4)}$` : fmtNum(v, 4));

// ------------------------------------------------------------------ NUMBER LINE
registerType({
  type: 'numberline', label: 'Number line',
  defaults: (a) => ({
    x: at(a)[0] - 4, y: at(a)[1], length: 8, min: -5, max: 5, step: 1, labelEvery: 1, minorDiv: 1, arrows: true,
    left: a?.left ?? '', leftType: 'open', right: a?.right ?? '', rightType: 'closed', ineqColour: '#c0392b', ineqHeight: 0.45,
    ...strokeDefaults, ...textDefaults, fontSize: 'small',
  }),
  fields: [
    ...posFields('x', 'y', 'Left end'),
    { key: 'length', label: 'Length (cm)', type: 'number', step: 0.5, min: 1 },
    { type: 'row', label: 'Scale', fields: [{ key: 'min', label: 'Min', type: 'number' }, { key: 'max', label: 'Max', type: 'number' }, { key: 'step', label: 'Step', type: 'number', min: 0 }] },
    { key: 'labelEvery', label: 'Number every n ticks (0 = none)', type: 'number', min: 0, step: 1 },
    { key: 'minorDiv', label: 'Minor ticks per step', type: 'number', min: 1, step: 1 },
    { key: 'arrows', label: 'Arrow heads', type: 'checkbox' },
    { type: 'heading', label: 'Inequality (leave a value blank for an arrow to infinity; both blank = none)' },
    { type: 'row', label: 'Left end', fields: [{ key: 'left', label: 'Value', type: 'text' }, { key: 'leftType', label: 'Circle', type: 'select', options: [['open', 'Open (<)'], ['closed', 'Closed (≤)']] }] },
    { type: 'row', label: 'Right end', fields: [{ key: 'right', label: 'Value', type: 'text' }, { key: 'rightType', label: 'Circle', type: 'select', options: [['open', 'Open (<)'], ['closed', 'Closed (≤)']] }] },
    { key: 'ineqColour', label: 'Inequality colour', type: 'color' },
    { key: 'ineqHeight', label: 'Height above line (cm)', type: 'number', step: 0.05 },
    ...strokeFields(), ...textFields(),
  ],
  render(o) {
    const out = [], t = T(o), st = S(o);
    const X = (v) => o.x + ((v - o.min) / ((o.max - o.min) || 1)) * o.length;
    const ext = o.arrows ? 0.4 : 0;
    out.push({ k: 'path', pts: [[o.x - ext, o.y], [o.x + o.length + ext, o.y]], ...st, arrow: o.arrows ? 'both' : 'none', arrowable: true, part: 'line' });
    const nT = Math.round((o.max - o.min) / o.step);
    if (o.step > 0 && nT <= 200) {
      for (let i = 0; i <= nT * o.minorDiv; i++) {
        const v = o.min + (i * o.step) / o.minorDiv, major = i % o.minorDiv === 0, h = major ? 0.15 : 0.08;
        out.push({ k: 'path', pts: [[X(v), o.y - h], [X(v), o.y + h]], ...st, dash: 'solid', lw: o.lw * 0.8, part: 'ticks' });
        if (major && o.labelEvery > 0 && (i / o.minorDiv) % o.labelEvery === 0) out.push({ k: 'text', p: [X(v), o.y - 0.22], text: numLabel(+v.toFixed(10)), anchor: 'north', ...t, part: 'nums' });
      }
    }
    const L = o.left === '' ? null : +o.left, R = o.right === '' ? null : +o.right;
    if (L != null || R != null) {
      const h = o.y + o.ineqHeight, ic = { color: o.ineqColour, lw: 1.2, part: 'ineq' };
      const xL = L != null ? X(L) : o.x - ext, xR = R != null ? X(R) : o.x + o.length + ext;
      const r = 0.09;
      out.push({ k: 'path', pts: [[L != null ? xL + r : xL, h], [R != null ? xR - r : xR, h]], ...ic, arrow: L == null ? 'start' : R == null ? 'end' : 'none' });
      if (L != null) { out.push({ k: 'path', pts: [[xL, o.y], [xL, h - r]], ...ic, lw: 0.6 }); out.push({ k: 'dot', p: [xL, h], r: 2.6, color: o.ineqColour, open: o.leftType === 'open', part: 'ineq' }); }
      if (R != null) { out.push({ k: 'path', pts: [[xR, o.y], [xR, h - r]], ...ic, lw: 0.6 }); out.push({ k: 'dot', p: [xR, h], r: 2.6, color: o.ineqColour, open: o.rightType === 'open', part: 'ineq' }); }
    }
    return out;
  },
  handles: (o) => [{ p: [o.x + o.length, o.y], set: (o2, [x]) => { o2.length = Math.max(1, x - o2.x); } }],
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
  type: 'venn', label: 'Venn diagram',
  defaults: (a) => ({
    x: at(a)[0], y: at(a)[1], r: 1.6, sets: a?.sets ?? 2, nameA: 'A', nameB: 'B', nameC: 'C', universe: 'ξ', showBox: true,
    vA: '', vB: '', vC: '', vAB: '', vAC: '', vBC: '', vABC: '', vout: '', shade: [], shadeColour: '#9ecae1', ...strokeDefaults, ...textDefaults,
  }),
  fields: (o) => [
    ...posFields('x', 'y', 'Centre'),
    { key: 'sets', label: 'Number of sets', type: 'select', options: [[2, '2 sets'], [3, '3 sets']], numeric: true },
    { key: 'r', label: 'Circle radius (cm)', type: 'number', step: 0.1, min: 0.3 },
    { type: 'row', label: 'Set names', fields: [{ key: 'nameA', label: 'A', type: 'text' }, { key: 'nameB', label: 'B', type: 'text' }, ...(o.sets === 3 ? [{ key: 'nameC', label: 'C', type: 'text' }] : [])] },
    { key: 'showBox', label: 'Universal set box', type: 'checkbox' },
    { key: 'universe', label: 'Universal set label', type: 'text' },
    { type: 'heading', label: 'Region contents (numbers, elements or blank)' },
    ...(o.sets === 3 ? REGIONS3 : REGIONS2).map(([k, l]) => ({ key: `v${k}`, label: l, type: 'text' })),
    { type: 'heading', label: 'Shading' },
    { key: 'shade', label: 'Shade regions', type: 'multicheck', options: o.sets === 3 ? REGIONS3 : REGIONS2 },
    { key: 'shadeColour', label: 'Shade colour', type: 'color' },
    ...strokeFields(), ...textFields(),
  ],
  render(o) {
    const out = [], { circles, box } = vennGeometry(o), t = T(o), st = S(o);
    const names = o.sets === 3 ? ['A', 'B', 'C'] : ['A', 'B'];
    // shading: region = inside the named sets, outside the others
    for (const reg of o.shade || []) {
      const incl = reg === 'out' ? [] : reg.split('');
      if (!incl.every((n) => names.includes(n))) continue;
      const excl = names.filter((n) => !incl.includes(n));
      out.push({ k: 'region', box, incl: incl.map((n) => ({ c: circles[n], r: o.r })), excl: excl.map((n) => ({ c: circles[n], r: o.r })), fill: o.shadeColour, fillOpacity: 1, part: 'shading' });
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
});

// ------------------------------------------------------------------ TREE DIAGRAM
registerType({
  type: 'tree', label: 'Tree diagram',
  defaults: (a) => ({
    x: at(a)[0] - 4, y: at(a)[1], stages: 2, branch: 2.8, spread: 2.6,
    outcomes1: 'Outcome 1, Outcome 2', probs1: '', outcomes2: 'Outcome 1, Outcome 2', probs2: '',
    outcomes3: 'Red, Blue', probs3: '', showResults: false, labelsAbove: true, ...strokeDefaults, ...textDefaults, fontSize: 'small', lw: 0.6,
  }),
  fields: (o) => [
    ...posFields('x', 'y', 'Start point'),
    { key: 'stages', label: 'Stages', type: 'select', options: [[1, '1'], [2, '2'], [3, '3']], numeric: true },
    { type: 'row', label: 'Size (cm)', fields: [{ key: 'branch', label: 'Branch length', type: 'number', step: 0.1 }, { key: 'spread', label: 'Height', type: 'number', step: 0.1 }] },
    { type: 'heading', label: 'Stage 1' },
    { key: 'outcomes1', label: 'Outcomes (comma separated)', type: 'text' },
    { key: 'probs1', label: 'Probabilities (blank = gap for pupils)', type: 'text' },
    ...(o.stages >= 2 ? [{ type: 'heading', label: 'Stage 2' }, { key: 'outcomes2', label: 'Outcomes', type: 'text' },
      { key: 'probs2', label: 'Probabilities – one line per stage-1 branch (or one line used for all)', type: 'textarea', rows: 3 }] : []),
    ...(o.stages >= 3 ? [{ type: 'heading', label: 'Stage 3' }, { key: 'outcomes3', label: 'Outcomes', type: 'text' },
      { key: 'probs3', label: 'Probabilities – one line per stage-2 branch (or one for all)', type: 'textarea', rows: 3 }] : []),
    { key: 'showResults', label: 'Show combined outcomes column', type: 'checkbox' },
    ...strokeFields('Branches'), ...textFields(),
  ],
  render(o) {
    const out = [], t = T(o), st = S(o);
    const stages = [1, 2, 3].slice(0, o.stages).map((s) => ({
      outcomes: parseList(o[`outcomes${s}`]).filter(Boolean),
      probs: String(o[`probs${s}`] || '').split('\n').map((l) => parseList(l)),
    }));
    if (!stages[0].outcomes.length) return out;
    const leaves = stages.reduce((n, s) => n * Math.max(1, s.outcomes.length), 1);
    const H = o.spread * Math.max(1, leaves / 2);
    const gap = 0.9; // horizontal room for outcome labels
    const draw = (start, s, i0, prefix, idx, top, bottom) => {
      if (s >= stages.length) {
        if (o.showResults) out.push({ k: 'text', p: [start[0] + 0.9, start[1]], text: prefix.join(', '), anchor: 'west', ...t, part: 'results' });
        return;
      }
      const st0 = stages[s], k = st0.outcomes.length;
      const probs = st0.probs[Math.min(idx, st0.probs.length - 1)] || [];
      const h = (bottom - top) / k;
      st0.outcomes.forEach((name, j) => {
        const end = [start[0] + (s === 0 ? 0 : gap) + o.branch, top + h * (j + 0.5)];
        const from = s === 0 ? start : [start[0] + gap, start[1]];
        const id = `${s}-${idx * k + j}`;
        out.push({ k: 'path', pts: [from, end], ...st, arrowable: true, part: `br${id}` });
        out.push({ k: 'text', p: [end[0] + 0.1, end[1]], text: name, anchor: 'west', ...t, part: `out${id}` });
        const d = norm(sub(end, from)), n = perp(d), m = mul(add(from, end), 0.5);
        const side = end[1] >= from[1] ? 1 : -1;
        const pr = probs[j];
        if (pr) out.push({ k: 'text', p: labelOffset(m, mul(n, side * (d[0] > 0 ? 1 : -1)), pr, o.fontSize, 0.1), text: pr, ...t, part: `pr${id}` });
        draw(end, s + 1, i0, [...prefix, name], idx * k + j, top + h * j, top + h * (j + 1));
      });
    };
    draw([o.x, o.y], 0, 0, [], 0, o.y + H / 2, o.y - H / 2);
    return out;
  },
  handles: (o) => [{ p: [o.x + o.branch, o.y], set: (o2, [x]) => { o2.branch = Math.max(0.5, x - o2.x); } }],
});

registerModule({
  id: 'number', name: 'Number & Probability', icon: '🎲',
  tools: [
    {
      label: 'Number line', icon: '↔', steps: ['place', 'place'], hint: ['Click the left end of the number line', 'Click the right end'],
      make: ([a, b], api) => { const L = Math.abs(b.w[0] - a.w[0]); return L >= 1 ? api.create('numberline', { x: Math.min(a.w[0], b.w[0]), y: a.w[1], length: L, left: '', right: '' }) : null; },
    },
    {
      label: 'Venn diagram (2 sets)', icon: '⚭', steps: ['place', 'place'], hint: ['Click one corner of the universal set box', 'Click the opposite corner'],
      make: ([a, b], api) => { const w = Math.abs(b.w[0] - a.w[0]); return w >= 2 ? api.create('venn', { x: (a.w[0] + b.w[0]) / 2, y: (a.w[1] + b.w[1]) / 2, r: Math.round((w / 4.6) * 10) / 10, sets: 2 }) : null; },
    },
    {
      label: 'Venn diagram (3 sets)', icon: '⛬', steps: ['place', 'place'], hint: ['Click one corner of the universal set box', 'Click the opposite corner'],
      make: ([a, b], api) => { const w = Math.abs(b.w[0] - a.w[0]); return w >= 2 ? api.create('venn', { x: (a.w[0] + b.w[0]) / 2, y: (a.w[1] + b.w[1]) / 2, r: Math.round((w / 4.2) * 10) / 10, sets: 3 }) : null; },
    },
    { label: 'Tree diagram', icon: '⋔', steps: ['place'], hint: ['Click where the tree starts'], make: ([a], api) => api.create('tree', { x: a.w[0], y: a.w[1] }) },
  ],
  templates: [
    { name: 'Inequality −2 < x ≤ 3', build: () => [{ type: 'numberline', props: { left: '-2', right: '3' } }] },
    { name: 'Inequality x ≥ 1', build: () => [{ type: 'numberline', props: { left: '1', leftType: 'closed', right: '' } }] },
    { name: 'Blank number line', build: () => [{ type: 'numberline', props: { left: '', right: '' } }] },
    { name: 'Decimal number line', build: () => [{ type: 'numberline', props: { min: 0, max: 1, step: 0.1, labelEvery: 1, left: '', right: '', length: 10 } }] },
    { name: 'Venn diagram (2 sets)', build: () => [{ type: 'venn', props: { vA: '12', vB: '9', vAB: '5', vout: '4' } }] },
    { name: 'Venn – shade A ∩ B′', build: () => [{ type: 'venn', props: { shade: ['A'] } }] },
    { name: 'Venn diagram (3 sets)', build: () => [{ type: 'venn', props: { sets: 3, r: 1.6 } }] },
    { name: 'Tree diagram (without replacement)', build: () => [{ type: 'tree', props: { outcomes1: 'Red, Blue', probs1: '$\\frac{3}{7}$, $\\frac{4}{7}$', outcomes2: 'Red, Blue', probs2: '$\\frac{2}{6}$, $\\frac{4}{6}$\n$\\frac{3}{6}$, $\\frac{3}{6}$' } }] },
    { name: 'Tree diagram (blanks)', build: () => [{ type: 'tree', props: { probs1: '0.3, ', probs2: '0.6, \n, ', outcomes1: 'Pass, Fail', outcomes2: 'Pass, Fail' } }] },
    { name: 'Tree diagram (3 coins)', build: () => [{ type: 'tree', props: { stages: 3, outcomes1: 'H, T', outcomes2: 'H, T', outcomes3: 'H, T', probs1: '$\\frac{1}{2}$, $\\frac{1}{2}$', probs2: '$\\frac{1}{2}$, $\\frac{1}{2}$', probs3: '$\\frac{1}{2}$, $\\frac{1}{2}$', branch: 2.2, spread: 1.2, showResults: true } }] },
  ],
});

// ------------------------------------------------------------------ parts
Object.assign(TYPES.numberline, {
  partName: (o, p) => ({ line: 'Line', ticks: 'Tick marks', nums: 'Numbers', ineq: 'Inequality' }[p] || p),
  partFields: (o, p) => (p === 'ineq' ? [{ type: 'row', label: 'Left end', fields: [{ key: 'left', label: 'Value', type: 'text' }, { key: 'leftType', label: 'Circle', type: 'select', options: [['open', 'Open'], ['closed', 'Closed']] }] },
    { type: 'row', label: 'Right end', fields: [{ key: 'right', label: 'Value', type: 'text' }, { key: 'rightType', label: 'Circle', type: 'select', options: [['open', 'Open'], ['closed', 'Closed']] }] }] : []),
});
Object.assign(TYPES.venn, {
  partName: (o, p) => ({ box: 'Universal set box', universe: 'ξ label', shading: 'Shading' }[p] || (p.startsWith('set') ? `Set ${o[`name${p.slice(3)}`] || p.slice(3)}` : p.startsWith('name') ? `Set name ${p.slice(4)}` : `Region ${p.slice(1)}`)),
  textKey: (o, p) => (p === 'universe' ? 'universe' : p.startsWith('name') ? p : /^v/.test(p) ? p : null),
});
Object.assign(TYPES.tree, {
  partName: (o, p) => (p.startsWith('br') ? 'Branch' : p.startsWith('pr') ? 'Probability' : p.startsWith('out') ? 'Outcome' : 'Results'),
});
