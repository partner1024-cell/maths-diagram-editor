// GRAPHING MODULE: coordinate axes + objects that live on them (functions, points, asymptotes,
// shaded areas, polygons/line graphs). Child objects store coordinates in graph units and an axesId.
import { registerType, registerModule, TYPES } from '../core/registry.js';
import { tryCompile } from '../core/mathexpr.js';
import { graphFrame } from '../core/scene.js';
import { fmtNum, parsePairs, catmullRom, parseList, sub, norm, add, mul, dist } from '../core/geom.js';
import {
  strokeFields, fillFields, textFields, posFields, strokeDefaults, fillDefaults, textDefaults, S, F, T, labelPrim, LABEL_POS, labelOffset, STYLE_DEFAULTS, fitUnits, AXIS_ENDS, axisArrow,
  slot, slotHandle, shiftSlot, mapSlot,
} from './common.js';
import { lineEnds, END_STYLES } from './shapes.js';

const at = (a) => a?.at ?? [0, 0];

function piLabel(t) {
  for (const den of [1, 2, 3, 4, 6, 12]) {
    const num = Math.round(t * den);
    if (Math.abs(t * den - num) < 1e-6) {
      if (num === 0) return '0';
      const sign = num < 0 ? '-' : '', a = Math.abs(num);
      const top = `${a === 1 ? '' : a}\\pi`;
      return den === 1 ? `$${sign}${top}$` : `$${sign}\\frac{${top}}{${den}}$`;
    }
  }
  return fmtNum(t * Math.PI, 2);
}

// negative numbers are typeset in maths mode so they get a proper minus sign
const numLabel = (v, deg = false) => (v < 0 ? `$${fmtNum(v, 4)}${deg ? '^\\circ' : ''}$` : `${fmtNum(v, 4)}${deg ? '°' : ''}`);

function ticks(min, max, step) {
  const out = [];
  if (!(step > 0) || (max - min) / step > 400) return out;
  for (let i = Math.ceil(min / step - 1e-9); i * step <= max + 1e-9; i++) out.push(+(i * step).toFixed(10));
  return out;
}

// ------------------------------------------------------------------ AXES
/** "1 cm on the page = … units" for one axis (worked out from the size; typing a value resizes that axis). */
const AX_SCALE = (ax) => ({
  key: `${ax}Scale`, label: `${ax} units`, type: 'number', step: 'any',
  value: (o) => { const k = ax === 'x' && o.xPi ? Math.PI : 1; const v = ((ax === 'x' ? o.xmax - o.xmin : o.ymax - o.ymin) * k) / (ax === 'x' ? o.width : o.height); return +v.toFixed(4); },
});
registerType({
  type: 'axes', label: 'Axes', dataFirst: true, optionsTitle: 'Axes',
  defaults: (a) => ({
    x: at(a)[0] - 4, y: at(a)[1] - 4, width: 8, height: 8,
    xmin: -5, xmax: 5, ymin: -5, ymax: 5, xstep: 1, ystep: 1, xLabelEvery: 1, yLabelEvery: 1,
    xPi: false, xDeg: false, grid: 'major', minorDiv: 5, showNumbers: true, arrows: true,
    xLabel: '$x$', yLabel: '$y$', originLabel: 'O', axisPos: 'zero', snapStep: 0.5,
    gridColor: STYLE_DEFAULTS.grid, color: STYLE_DEFAULTS.line, lw: 0.8, fontSize: 'small', textColor: STYLE_DEFAULTS.text,
  }),
  fields: [
    { type: 'heading', label: 'Ranges' },
    { type: 'row', label: 'x-axis', fields: [{ key: 'xmin', label: 'Min', type: 'number' }, { key: 'xmax', label: 'Max', type: 'number' }, { key: 'xstep', label: 'Step', type: 'number', min: 0 }] },
    { type: 'row', label: 'y-axis', fields: [{ key: 'ymin', label: 'Min', type: 'number' }, { key: 'ymax', label: 'Max', type: 'number' }, { key: 'ystep', label: 'Step', type: 'number', min: 0 }] },
    { type: 'row', label: 'Scale: 1 cm on the page =', fields: [AX_SCALE('x'), AX_SCALE('y')] },
    { key: 'keepScale', label: 'Keep the scale when a range changes (the axes grow or shrink)', type: 'toggle', fallback: true },
    { type: 'row', label: 'Axis labels', fields: [{ key: 'xLabel', label: 'x', type: 'text' }, { key: 'yLabel', label: 'y', type: 'text' }] },
    { type: 'row', label: 'Number every n ticks', fields: [{ key: 'xLabelEvery', label: 'x', type: 'number', min: 1, step: 1 }, { key: 'yLabelEvery', label: 'y', type: 'number', min: 1, step: 1 }] },
    { key: 'xPi', label: 'x-axis in multiples of π (min/max/step in π)', type: 'checkbox' },
    { key: 'xDeg', label: 'Show ° on x-axis numbers', type: 'checkbox' },
    { type: 'heading', label: 'Position and size' },
    ...posFields('x', 'y', 'Bottom-left corner (cm)'),
    { type: 'row', label: 'Size (cm)', fields: [{ key: 'width', label: 'Width', type: 'number', step: 0.5, min: 1 }, { key: 'height', label: 'Height', type: 'number', step: 0.5, min: 1 }] },
    { type: 'heading', label: 'Appearance' },
    { key: 'grid', label: 'Grid', type: 'select', options: [['none', 'None'], ['major', 'Major lines'], ['minor', 'Major + minor (graph paper)']] },
{ key: 'minorDivX', label: 'Vertical minor lines: divisions across each square', type: 'slider', min: 2, max: 10, step: 1, fallback: 5, value: (o) => o.minorDivX ?? o.minorDiv ?? 5, show: (o) => o.grid === 'minor' },
    { key: 'minorDivY', label: 'Horizontal minor lines: divisions up each square', type: 'slider', min: 2, max: 10, step: 1, fallback: 5, value: (o) => o.minorDivY ?? o.minorDiv ?? 5, show: (o) => o.grid === 'minor' },
    { key: 'gridColor', label: 'Grid colour', type: 'color' },
    { key: 'axisPos', label: 'Axes cross at', type: 'select', options: [['zero', 'Origin (0, 0)'], ['edge', 'Bottom-left (boxed)']] },
    { key: 'showNumbers', label: 'Show numbers', type: 'checkbox' },
    { type: 'row', label: 'Axis ends', fields: [{ key: 'axisStart', label: 'Start', type: 'select', options: AXIS_ENDS, fallback: 'none' }, { key: 'axisEnd', label: 'End', type: 'select', options: AXIS_ENDS, fallback: 'arrow' }] },
    { key: 'originLabel', label: 'Origin label', type: 'text' },
    { key: 'snapStep', label: 'Snap objects to (units)', type: 'number', step: 0.1, min: 0 },
    { key: 'color', label: 'Axis colour', type: 'color' },
    { key: 'lw', label: 'Axis thickness (pt)', type: 'number', step: 0.1 },
    ...textFields(),
  ],
  // new axes: one step = whole centimetres, origin on a dot, roughly centred where it was placed
  unitSize(o) {
    const cx = o.x + o.width / 2, cy = o.y + o.height / 2;
    fitUnits(o, { min: o.xmin, max: o.xmax, step: o.xstep }, { min: o.ymin, max: o.ymax, step: o.ystep });
    o.x = Math.round(cx - o.width / 2); o.y = Math.round(cy - o.height / 2);
    // put the origin (or the first tick) exactly on a dot
    const ux = o.width / (o.xmax - o.xmin), uy = o.height / (o.ymax - o.ymin);
    const ox = o.x - o.xmin * ux, oy = o.y - o.ymin * uy;
    o.x = +(o.x + Math.round(ox) - ox).toFixed(4); o.y = +(o.y + Math.round(oy) - oy).toFixed(4);
  },
  // typing a new range keeps the size of one unit (and keeps the origin where it was), so the axes stay on the dot grid
  onSet(n, path, old) {
    // scale typed in: 1 cm on the page = s units on that axis (the origin stays where it is)
    if (path === 'xScale' || path === 'yScale') {
      const sc = +n[path]; delete n[path];
      if (!(sc > 0)) return;
      const X = path === 'xScale', k = X && n.xPi ? Math.PI : 1;
      const [mn, mx, len, pos] = X ? ['xmin', 'xmax', 'width', 'x'] : ['ymin', 'ymax', 'height', 'y'];
      const zero = old[pos] - old[mn] * k * (old[len] / ((old[mx] - old[mn]) * k || 1)); // where 0 is on the page
      n[len] = +(((n[mx] - n[mn]) * k) / sc).toFixed(4);
      n[pos] = +(zero + (n[mn] * k) / sc).toFixed(4);
      return;
    }
    if (n.keepScale === false || !/^[xy](min|max)$/.test(path)) return;
    const ax = path[0], k = n.xPi ? Math.PI : 1;
    const [mn, mx, len, pos] = ax === 'x' ? ['xmin', 'xmax', 'width', 'x'] : ['ymin', 'ymax', 'height', 'y'];
    let s0 = old[len] / (((old[mx] - old[mn]) * (ax === 'x' ? k : 1)) || 1);
    if (!(s0 > 0) || !isFinite(s0)) s0 = 1;
    if (!(n[mx] > n[mn])) return;
    n[len] = +((n[mx] - n[mn]) * (ax === 'x' ? k : 1) * s0).toFixed(4);
    n[pos] = +(old[pos] + (n[mn] - old[mn]) * (ax === 'x' ? k : 1) * s0).toFixed(4);
  },
  render(o, ctx) {
    const G = ctx.frameOf(o), out = [];
    const kx = G.k, t = T(o);
    const xt = ticks(o.xmin, o.xmax, o.xstep), yt = ticks(o.ymin, o.ymax, o.ystep);
    const grid = { color: o.gridColor, lw: 0.4 };
    const mdx = Math.max(1, o.minorDivX ?? o.minorDiv ?? 5), mdy = Math.max(1, o.minorDivY ?? o.minorDiv ?? 5);
    if (o.grid === 'minor' && (mdx > 1 || mdy > 1)) {
      const mx = mdx > 1 ? ticks(o.xmin, o.xmax, o.xstep / mdx) : [], my = mdy > 1 ? ticks(o.ymin, o.ymax, o.ystep / mdy) : [];
      mx.forEach((v) => out.push({ k: 'path', pts: [G.toW(v * kx, G.Y0), G.toW(v * kx, G.Y1)], ...grid, lw: 0.2, part: 'minorgrid' }));
      my.forEach((v) => out.push({ k: 'path', pts: [G.toW(G.X0, v), G.toW(G.X1, v)], ...grid, lw: 0.2, part: 'minorgrid' }));
    }
    if (o.grid !== 'none') {
      xt.forEach((v) => out.push({ k: 'path', pts: [G.toW(v * kx, G.Y0), G.toW(v * kx, G.Y1)], ...grid, lw: o.grid === 'minor' ? 0.5 : 0.4, part: 'grid' }));
      yt.forEach((v) => out.push({ k: 'path', pts: [G.toW(G.X0, v), G.toW(G.X1, v)], ...grid, lw: o.grid === 'minor' ? 0.5 : 0.4, part: 'grid' }));
    }
    const edge = o.axisPos === 'edge';
    const ax0 = !edge && G.Y0 <= 0 && G.Y1 >= 0 ? 0 : G.Y0; // y value where x-axis sits
    const ay0 = !edge && G.X0 <= 0 && G.X1 >= 0 ? 0 : G.X0; // x value where y-axis sits
    const st = { color: o.color, lw: o.lw };
    // axis ends: an arrow runs a little past the last value; "none" stops exactly at it
    const endA = o.axisEnd ?? (o.arrows === false ? 'none' : 'arrow'), startA = o.axisStart ?? 'none';
    const ext = endA === 'arrow' ? 0.35 : 0, ext0 = startA === 'arrow' ? 0.35 : 0;
    const xa = [G.toW(G.X0, ax0), G.toW(G.X1, ax0)]; xa[1] = [xa[1][0] + ext, xa[1][1]]; xa[0] = [xa[0][0] - ext0, xa[0][1]];
    const ya = [G.toW(ay0, G.Y0), G.toW(ay0, G.Y1)]; ya[1] = [ya[1][0], ya[1][1] + ext]; ya[0] = [ya[0][0], ya[0][1] - ext0];
    out.push({ k: 'path', pts: xa, ...st, arrow: axisArrow(startA, endA), arrowable: true, part: 'xaxis' });
    out.push({ k: 'path', pts: ya, ...st, arrow: axisArrow(startA, endA), arrowable: true, part: 'yaxis' });
    const tk = 0.08;
    const crossesAtOrigin = ax0 === 0 && ay0 === 0;
    xt.forEach((v, i) => {
      const p = G.toW(v * kx, ax0);
      out.push({ k: 'path', pts: [[p[0], p[1] - tk], [p[0], p[1] + tk]], ...st, lw: o.lw * 0.75, part: 'xaxis', fixedDash: true });
      const idx = Math.round(v / o.xstep);
      if (o.showNumbers && idx % Math.max(1, o.xLabelEvery) === 0 && !(crossesAtOrigin && Math.abs(v) < 1e-9)) {
        const lab = o.xPi ? piLabel(v) : numLabel(v, o.xDeg);
        out.push({ k: 'text', p: [p[0], p[1] - tk - 0.06], text: lab, anchor: 'north', ...t, part: 'xnums' });
      }
      void i;
    });
    yt.forEach((v) => {
      const p = G.toW(ay0, v);
      out.push({ k: 'path', pts: [[p[0] - tk, p[1]], [p[0] + tk, p[1]]], ...st, lw: o.lw * 0.75, part: 'yaxis', fixedDash: true });
      const idx = Math.round(v / o.ystep);
      if (o.showNumbers && idx % Math.max(1, o.yLabelEvery) === 0 && !(crossesAtOrigin && Math.abs(v) < 1e-9)) {
        out.push({ k: 'text', p: [p[0] - tk - 0.06, p[1]], text: numLabel(v), anchor: 'east', ...t, part: 'ynums' });
      }
    });
    if (crossesAtOrigin && o.originLabel) out.push({ k: 'text', p: G.toW(0, 0).map((v, i) => v - (i ? 0.14 : 0.14)), text: o.originLabel, anchor: 'north east', ...t, part: 'origin' });
    const lt = { ...t, size: o.fontSize === 'small' ? 'normalsize' : o.fontSize };
    if (o.xLabel) out.push({ k: 'text', p: [xa[1][0] + 0.12, xa[1][1]], text: o.xLabel, anchor: 'west', ...lt, part: 'xlabel' });
    if (o.yLabel) out.push({ k: 'text', p: [ya[1][0], ya[1][1] + 0.12], text: o.yLabel, anchor: 'south', ...lt, part: 'ylabel' });
    out.unshift({ k: 'hit', pts: [G.toW(G.X0, G.Y0), G.toW(G.X1, G.Y0), G.toW(G.X1, G.Y1), G.toW(G.X0, G.Y1)], closed: true, area: true, part: 'area' });
    return out;
  },
  // clicking an axis line selects it straight away and shows handles at both ends:
  // dragging them changes that axis's range (the scale stays the same, so the axes grow or shrink)
  directParts: ['xaxis', 'yaxis'],
  handles(o, ctx, part) {
    const G = graphFrame(o), r = (v) => +v.toFixed(6);
    if (part === 'xaxis' || part === 'yaxis') {
      const X = part === 'xaxis';
      const k = X ? G.k : 1, s = X ? G.sx : G.sy;
      const lo = X ? 'xmin' : 'ymin', hi = X ? 'xmax' : 'ymax', st = (X ? o.xstep : o.ystep) || 1;
      const edge = o.axisPos === 'edge';
      const ax0 = !edge && G.Y0 <= 0 && G.Y1 >= 0 ? 0 : G.Y0, ay0 = !edge && G.X0 <= 0 && G.X1 >= 0 ? 0 : G.X0;
      const valAt = (w) => (X ? (G.X0 + (w[0] - o.x) / s) / k : G.Y0 + (w[1] - o.y) / s);
      const snapV = (v) => Math.round(v / st) * st;
      const pos = (v) => (X ? G.toW(v * k, ax0) : G.toW(ay0, v));
      return [
        { p: pos(o[lo]), free: true, data: true, set: (o2, w) => {
          const v = Math.min(o[hi] - st, snapV(valAt(w)));
          o2[lo] = r(v);
          if (X) { o2.x = o.x + (v - o.xmin) * k * s; o2.width = (o.xmax - v) * k * s; } else { o2.y = o.y + (v - o.ymin) * s; o2.height = (o.ymax - v) * s; }
        } },
        { p: pos(o[hi]), free: true, data: true, set: (o2, w) => {
          const v = Math.max(o[lo] + st, snapV(valAt(w)));
          o2[hi] = r(v);
          if (X) o2.width = (v - o.xmin) * k * s; else o2.height = (v - o.ymin) * s;
        } },
      ];
    }
    return [{ p: [o.x + o.width, o.y + o.height], set: (o2, [x, y]) => { o2.width = Math.max(1, x - o2.x); o2.height = Math.max(1, y - o2.y); } }];
  },
});

// ------------------------------------------------------------------ helpers for children
const axesField = { key: 'axesId', label: 'Attached to axes', type: 'axes' };

/** Sample y=f(x) on [a,b] and return polylines (graph units) clipped to [Y0,Y1]. */
export function sampleFunction(f, a, b, Y0, Y1, n = 400) {
  const lines = [];
  let cur = [];
  const inside = (y) => isFinite(y) && y >= Y0 - 1e-9 && y <= Y1 + 1e-9;
  const clampY = (y) => (y > Y1 ? Y1 : y < Y0 ? Y0 : y);
  const edge = (xIn, xOut) => {
    // bisection for the point where the curve leaves the window
    for (let i = 0; i < 40; i++) { const m = (xIn + xOut) / 2; if (inside(f(m))) xIn = m; else xOut = m; }
    const y = f(xOut);
    return [xIn, isFinite(y) ? clampY(y) : clampY(f(xIn))];
  };
  let px = a, py = f(a);
  if (inside(py)) cur.push([px, py]);
  for (let i = 1; i <= n; i++) {
    const x = a + ((b - a) * i) / n, y = f(x);
    const pin = inside(py), qin = inside(y);
    if (pin && qin) cur.push([x, y]);
    else if (pin && !qin) { cur.push(edge(px, x)); lines.push(cur); cur = []; }
    else if (!pin && qin) { const e = edge(x, px); cur = [e, [x, y]]; }
    px = x; py = y;
  }
  if (cur.length > 1) lines.push(cur);
  return lines.filter((l) => l.length > 1);
}

function childDefaults(a, extra) { return { axesId: a?.axesId ?? null, ...extra }; }

// ------------------------------------------------------------------ FUNCTION
registerType({
  type: 'function', label: 'Function graph', space: 'graph',
  defaults: (a) => childDefaults(a, {
    expr: a?.expr ?? 'x^2 - 2x - 3', from: '', to: '', degrees: !!a?.degrees, samples: 400,
    label: a?.label ?? '', labelX: '', labelPos: 'right', ...strokeDefaults, color: '#e02424', lw: 1.2, ...textDefaults,
  }),
  fields: [
    axesField,
    { key: 'expr', label: 'y =', type: 'text', help: 'e.g. 2x+1, x^2-4, sin(x), 3cos(2x), e^x, 1/x, sqrt(x), |x|' },
    { key: 'degrees', label: 'Trig functions use degrees', type: 'checkbox' },
    { type: 'row', label: 'Domain (blank = whole axis)', fields: [{ key: 'from', label: 'From', type: 'text' }, { key: 'to', label: 'To', type: 'text' }] },
    { key: 'label', label: 'Label (e.g. $y = x^2$)', type: 'text' },
    { key: 'labelX', label: 'Label at x = (blank = end)', type: 'text' },
    ...strokeFields('Curve'), ...textFields(),
  ],
  render(o, ctx) {
    const G = ctx.frameOf(o); if (!G) return [];
    const f = tryCompile(o.expr, { degrees: o.degrees }); if (!f) return [];
    const a = o.from !== '' && isFinite(+o.from) ? Math.max(G.X0, +o.from) : G.X0;
    const b = o.to !== '' && isFinite(+o.to) ? Math.min(G.X1, +o.to) : G.X1;
    if (!(b > a)) return [];
    const lines = sampleFunction(f, a, b, G.Y0, G.Y1, o.samples || 400);
    const out = lines.map((l) => ({ k: 'path', pts: l.map(([x, y]) => G.toW(x, y)), ...S(o), part: 'curve' }));
    if (o.label) {
      let lp;
      if (o.labelX !== '' && isFinite(+o.labelX)) { const y = f(+o.labelX); if (isFinite(y)) lp = G.toW(+o.labelX, Math.min(G.Y1, Math.max(G.Y0, y))); }
      if (!lp && lines.length) { const last = lines[lines.length - 1]; lp = G.toW(...last[last.length - 1]); }
      if (lp) { const l = labelPrim(lp, o.label, o.labelPos, { ...T(o), color: o.textColor === '#000000' ? o.color : o.textColor }, 0.12, 'label'); if (l) out.push(l); }
    }
    return out;
  },
  handles: () => [],
  translate: null,
});

// ------------------------------------------------------------------ POINT ON GRAPH
registerType({
  type: 'gpoint', label: 'Point (on axes)', space: 'graph',
  defaults: (a) => childDefaults(a, { x: a?.x ?? 1, y: a?.y ?? 2, onFn: a?.onFn ?? null, label: a?.label ?? 'A', showCoords: false, coordLabel: false, dropLines: false, labelPos: 'above right', style: 'dot', size: 2, color: STYLE_DEFAULTS.line, ...textDefaults }),
  fields: [
    axesField, ...posFields('x', 'y', 'Coordinates'),
    { key: 'onFn', label: 'Stuck to the graph (drag it along the curve)', type: 'toggle', show: (o) => !!o.onFn },
    { key: 'label', label: 'Label', type: 'text' },
    { key: 'coordLabel', label: 'Add coordinates to label', type: 'checkbox' },
    { key: 'dropLines', label: 'Dashed lines to axes', type: 'checkbox' },
    { key: 'style', label: 'Marker', type: 'select', options: [['dot', 'Dot'], ['open', 'Open circle'], ['cross', 'Cross']] },
    { key: 'size', label: 'Marker size (pt)', type: 'number', step: 0.5 },
    { key: 'color', label: 'Colour', type: 'color' },
    ...textFields(),
  ],
  render(o, ctx) {
    const G = ctx.frameOf(o); if (!G) return [];
    const ax = ctx.byId.get(o.axesId);
    o = { ...o, y: gpY(o, ctx) };
    const p = G.toW(o.x, o.y), out = [];
    if (o.dropLines) {
      const ax0 = ax.axisPos !== 'edge' && G.Y0 <= 0 && G.Y1 >= 0 ? 0 : G.Y0, ay0 = ax.axisPos !== 'edge' && G.X0 <= 0 && G.X1 >= 0 ? 0 : G.X0;
      out.push({ k: 'path', pts: [G.toW(o.x, ax0), p, G.toW(ay0, o.y)], color: o.color, lw: 0.6, dash: 'dashed', part: 'drop' });
    }
    if (o.style === 'cross') {
      const s = o.size * 0.045;
      out.push({ k: 'path', pts: [[p[0] - s, p[1] - s], [p[0] + s, p[1] + s]], color: o.color, lw: 0.8, part: 'point' }, { k: 'path', pts: [[p[0] - s, p[1] + s], [p[0] + s, p[1] - s]], color: o.color, lw: 0.8, part: 'point' });
    } else out.push({ k: 'dot', p, r: o.size, color: o.color, open: o.style === 'open', part: 'point' });
    out.push({ k: 'hit', p, r: 0.12, part: 'point' });
    const text = o.coordLabel ? `${o.label ? `${o.label} ` : ''}(${fmtNum(o.x)}, ${fmtNum(o.y)})` : o.label;
    const l = labelPrim(p, text, o.labelPos, T(o)); if (l) out.unshift(l); // under the point, so a label box never hides it
    return out;
  },
  handles: (o, ctx) => {
    const F = curveOf(o, ctx), G = ctx?.frameOf(o);
    // stuck to a graph: slides smoothly along the curve (x follows the pointer, y comes from the graph)
    if (F && G) {
      return [{
        p: [o.x, gpY(o, ctx)], free: true,
        set: (o2, p) => {
          const x = Math.min(F.X1 ?? G.X1, Math.max(F.X0 ?? G.X0, p[0]));
          const y = F.f(x);
          if (!isFinite(y)) return;
          o2.x = Math.round(x * 1000) / 1000; o2.y = Math.round(y * 1000) / 1000;
        },
      }];
    }
    return [{ p: [o.x, o.y], set: (o2, [x, y]) => { o2.x = x; o2.y = y; } }];
  },
  onSet(n, path) { if (path === 'y') n.onFn = null; },
});
// a point stuck to a graph takes its y from the graph
function curveOf(o, ctx) {
  const fn = o.onFn && ctx?.byId.get(o.onFn);
  return fn && fn.id !== o.id ? TYPES[fn.type]?.curveFrame?.(fn, ctx) || null : null;
}
function gpY(o, ctx) {
  const F = curveOf(o, ctx);
  const y = F ? F.f(+o.x) : NaN;
  return isFinite(y) ? Math.round(y * 1e6) / 1e6 : o.y;
}

// ------------------------------------------------------------------ VERTICAL / HORIZONTAL LINE
registerType({
  type: 'refline', label: 'Vertical / horizontal line', space: 'graph',
  defaults: (a) => childDefaults(a, { orient: a?.orient ?? 'vertical', value: a?.value ?? 2, label: a?.label ?? '$x = 2$', ...strokeDefaults, dash: 'dashed', color: '#c0392b', ...textDefaults }),
  fields: [
    axesField,
    { key: 'orient', label: 'Direction', type: 'select', options: [['vertical', 'Vertical (x = a)'], ['horizontal', 'Horizontal (y = b)']] },
    { key: 'value', label: 'Value', type: 'number', step: 0.5 },
    { key: 'label', label: 'Label', type: 'text' },
    ...strokeFields(), ...textFields(),
  ],
  render(o, ctx) {
    const G = ctx.frameOf(o); if (!G) return [];
    const v = o.orient === 'vertical';
    const pts = v ? [G.toW(o.value, G.Y0), G.toW(o.value, G.Y1)] : [G.toW(G.X0, o.value), G.toW(G.X1, o.value)];
    const out = [{ k: 'path', pts, ...S(o), arrowable: true, part: 'line' }];
    if (o.label) out.push({ part: 'label', k: 'text', p: v ? [pts[1][0] + 0.08, pts[1][1] - 0.05] : [pts[1][0] - 0.05, pts[1][1] + 0.08], anchor: v ? 'north west' : 'south east', text: o.label, ...T(o), color: o.textColor === '#000000' ? o.color : o.textColor });
    return out;
  },
  handles: (o, ctx) => {
    const G = ctx.frameOf(o); if (!G) return [];
    return [{ p: o.orient === 'vertical' ? [o.value, (G.Y0 + G.Y1) / 2] : [(G.X0 + G.X1) / 2, o.value], set: (o2, [x, y]) => { o2.value = o2.orient === 'vertical' ? x : y; } }];
  },
  translate: null,
});

// ------------------------------------------------------------------ SHADED AREA
registerType({
  type: 'area', label: 'Shaded area', space: 'graph',
  defaults: (a) => childDefaults(a, { upper: a?.upper ?? 'x^2-2x-3', lower: a?.lower ?? '0', from: a?.from ?? -1, to: a?.to ?? 3, degrees: false, edges: true, label: a?.label ?? '', ...fillDefaults('#f5a623', 0.4), color: '#000000', lw: 0.6, dash: 'solid', ...textDefaults }),
  fields: [
    axesField,
    { key: 'upper', label: 'Curve 1: y =', type: 'text' },
    { key: 'lower', label: 'Curve 2: y = (0 for the x-axis)', type: 'text' },
    { type: 'row', label: 'Between x =', fields: [{ key: 'from', label: 'From', type: 'number', step: 0.5 }, { key: 'to', label: 'To', type: 'number', step: 0.5 }] },
    { key: 'degrees', label: 'Trig in degrees', type: 'checkbox' },
    { key: 'edges', label: 'Draw vertical edges', type: 'checkbox' },
    { key: 'label', label: 'Label (e.g. R)', type: 'text' },
    ...fillFields(), ...strokeFields('Edges'), ...textFields(),
  ],
  render(o, ctx) {
    const G = ctx.frameOf(o); if (!G) return [];
    const f = tryCompile(o.upper, { degrees: o.degrees }), g = tryCompile(o.lower || '0', { degrees: o.degrees });
    if (!f || !g) return [];
    const a = Math.max(G.X0, Math.min(o.from, o.to)), b = Math.min(G.X1, Math.max(o.from, o.to));
    const n = 200, cl = (y) => Math.max(G.Y0, Math.min(G.Y1, isFinite(y) ? y : 0));
    const top = [], bot = [];
    for (let i = 0; i <= n; i++) { const x = a + ((b - a) * i) / n; top.push(G.toW(x, cl(f(x)))); bot.push(G.toW(x, cl(g(x)))); }
    const out = [{ k: 'path', pts: [...top, ...bot.reverse()], closed: true, color: 'none', fill: o.fill, fillOpacity: o.fillOpacity, fillable: true, part: 'fill' }];
    if (o.edges) {
      out.push({ k: 'path', pts: [G.toW(a, cl(g(a))), G.toW(a, cl(f(a)))], ...S(o), part: 'edges' });
      out.push({ k: 'path', pts: [G.toW(b, cl(g(b))), G.toW(b, cl(f(b)))], ...S(o), part: 'edges' });
    }
    if (o.label) { const m = (a + b) / 2; out.push({ k: 'text', p: G.toW(m, (cl(f(m)) + cl(g(m))) / 2), text: o.label, ...T(o), part: 'label' }); }
    return out;
  },
  handles: (o) => [
    { p: [o.from, 0], set: (o2, [x]) => { o2.from = x; } },
    { p: [o.to, 0], set: (o2, [x]) => { o2.to = x; } },
  ],
  translate: null,
});


// ------------------------------------------------------------------ REGION BETWEEN GRAPHS
// The region enclosed by chosen graphs / lines (functions, tangents, parallel lines, x = a, y = b, the axes),
// worked out live, so it follows when a graph changes. With a range it shades between two graphs from a to b
// (x values, or y values).
function regionBounds(o, ctx) {
  const funcs = [], cuts = [];
  for (const b of o.bounds || []) {
    const t = ctx.byId.get(b.id);
    if (!t) continue;
    if (t.type === 'axes') {
      if (t.id !== o.axesId) continue;
      if (b.axis === 'x') funcs.push({ id: `${t.id}:x`, f: () => 0 }); else cuts.push({ id: `${t.id}:y`, x: 0 });
    } else if (t.type === 'refline') {
      if (t.axesId !== o.axesId) continue;
      if (t.orient === 'vertical') cuts.push({ id: t.id, x: +t.value }); else funcs.push({ id: t.id, f: () => +t.value });
    } else {
      if ((t.axesId ?? t.parentId) !== o.axesId) continue;
      const F = TYPES[t.type]?.curveFrame?.(t, ctx);
      if (F) funcs.push({ id: t.id, f: F.f, X0: F.X0, X1: F.X1 });
    }
  }
  return { funcs, cuts };
}
/** Keep the part of a polygon on one side of a line: inside(p) and the crossing point of an edge. */
function clipPoly(poly, inside, cross) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], ia = inside(a), ib = inside(b);
    if (ia) out.push(a);
    if (ia !== ib) out.push(cross(a, b));
  }
  return out;
}
const clipX = (poly, x0, keepRight) => clipPoly(poly, (p) => (keepRight ? p[0] >= x0 : p[0] <= x0), (a, b) => [x0, a[1] + ((b[1] - a[1]) * (x0 - a[0])) / (b[0] - a[0])]);
const clipY = (poly, y0, keepUp) => clipPoly(poly, (p) => (keepUp ? p[1] >= y0 : p[1] <= y0), (a, b) => [a[0] + ((b[0] - a[0]) * (y0 - a[1])) / (b[1] - a[1]), y0]);
function regionPolys(o, ctx) {
  const G = ctx.frameOf(o);
  if (!G) return [];
  const { funcs, cuts } = regionBounds(o, ctx);
  if (funcs.length < 2 && !(funcs.length === 1 && cuts.length)) return [];
  const X0 = G.X0, X1 = G.X1;
  // sample points: an even spread plus every crossing of two graphs (so the faces close exactly there)
  const xs = [];
  const N = 900;
  for (let i = 0; i <= N; i++) xs.push(X0 + ((X1 - X0) * i) / N);
  for (let i = 0; i < funcs.length; i++) for (let j = i + 1; j < funcs.length; j++) {
    const h = (x) => funcs[i].f(x) - funcs[j].f(x);
    let xa = X0, ha = h(xa);
    for (let k = 1; k <= 600; k++) {
      const xb = X0 + ((X1 - X0) * k) / 600, hb = h(xb);
      if (isFinite(ha) && isFinite(hb) && (ha === 0 || ha * hb < 0) && Math.abs(hb - ha) < 4 * (G.Y1 - G.Y0)) {
        let a = xa, b = xb;
        for (let it = 0; it < 60; it++) { const m = (a + b) / 2; if (h(a) * h(m) <= 0) b = m; else a = m; }
        xs.push((a + b) / 2);
      }
      xa = xb; ha = hb;
    }
  }
  const cutXs = [...new Set(cuts.map((c) => c.x))].filter((x) => x > X0 && x < X1).sort((a, b) => a - b);
  xs.push(...cutXs);
  xs.sort((a, b) => a - b);
  const pieces = [];
  let lo = { x: X0, cut: null };
  for (const cx of [...cutXs, X1]) {
    const hi = cx === X1 && !cutXs.includes(X1) ? { x: X1, cut: null } : { x: cx, cut: cuts.find((c) => c.x === cx) };
    pieces.push([lo, hi]);
    lo = hi;
  }
  const rows = (x) => {
    const v = funcs.map((fn) => ({ id: fn.id, y: fn.f(x) })).filter((r) => isFinite(r.y));
    return v.length === funcs.length ? v.sort((a, b) => a.y - b.y) : null;
  };
  const faces = [];
  const eps = 1e-9 * (1 + G.Y1 - G.Y0);
  for (const [a, b] of pieces) {
    const px = xs.filter((x) => x >= a.x - 1e-12 && x <= b.x + 1e-12);
    if (px.length < 2) continue;
    const R = px.map((x) => ({ x, r: rows(x) }));
    for (let j = 0; j < funcs.length - 1; j++) {
      let cur = null;
      const close = (endBounded, endId) => {
        if (cur && cur.lowPts.length > 1) { cur.rightB = endBounded; if (endId) cur.ids.add(endId); faces.push(cur); }
        cur = null;
      };
      R.forEach(({ x, r }, k) => {
        const h = r ? r[j + 1].y - r[j].y : 0;
        if (r && h > eps) {
          if (!cur) {
            const atStart = k === 0;
            cur = { lowPts: [], upPts: [], ids: new Set(), leftB: atStart ? !!a.cut : true };
            if (atStart && a.cut) cur.ids.add(a.cut.id);
            // the crossing point just before
            if (!atStart && R[k - 1].r) { const rr = R[k - 1].r; cur.lowPts.push([R[k - 1].x, rr[j].y]); cur.upPts.push([R[k - 1].x, rr[j + 1].y]); }
          }
          cur.lowPts.push([x, r[j].y]); cur.upPts.push([x, r[j + 1].y]);
          cur.ids.add(r[j].id); cur.ids.add(r[j + 1].id);
        } else if (cur) {
          if (r) { cur.lowPts.push([x, r[j].y]); cur.upPts.push([x, r[j + 1].y]); }
          close(!!r, null);
        }
      });
      if (cur) close(!!b.cut, b.cut?.id);
    }
  }
  const poly = (fc) => [...fc.lowPts, ...fc.upPts.slice().reverse()];
  let polys;
  const closed = faces.filter((fc) => fc.leftB && fc.rightB);
  if (o.range) {
    // shade between the graphs, from a to b – the part they enclose if they do, otherwise the strip between them
    const lo2 = Math.min(+o.range.a, +o.range.b), hi2 = Math.max(+o.range.a, +o.range.b);
    const cut = (list) => list.map((fc) => {
      let p = poly(fc);
      if (o.range.axis === 'y') { p = clipY(p, lo2, true); p = clipY(p, hi2, false); } else { p = clipX(p, lo2, true); p = clipX(p, hi2, false); }
      return p;
    }).filter((p) => p.length > 2);
    polys = cut(closed);
    if (!polys.length) polys = cut(faces);
  } else {
    // the enclosed region(s): closed on both sides, between the outermost x = a lines if there are two or more,
    // and touching as many of the chosen lines as possible
    let cand = closed;
    if (cutXs.length >= 2) {
      const c0 = cutXs[0], c1 = cutXs[cutXs.length - 1];
      cand = closed.filter((fc) => fc.lowPts[0][0] >= c0 - 1e-9 && fc.lowPts[fc.lowPts.length - 1][0] <= c1 + 1e-9);
    }
    const best = Math.max(0, ...cand.map((fc) => fc.ids.size));
    polys = cand.filter((fc) => fc.ids.size === best).map(poly);
  }
  // keep inside the axes
  return polys.map((p) => clipY(clipY(clipX(clipX(p, X0, true), X1, false), G.Y0, true), G.Y1, false)).filter((p) => p.length > 2);
}
registerType({
  type: 'gregion', label: 'Region between graphs', space: 'graph',
  defaults: (a) => childDefaults(a, { bounds: a?.bounds ?? [], range: a?.range ?? null, label: '', edges: false, ...fillDefaults('#f5a623', 0.4), color: '#000000', lw: 0.6, dash: 'solid', ...textDefaults }),
  fields: (o) => [
    { type: 'help', label: o.range ? 'Shaded between the two graphs you clicked. Drag the handles on the axis to change where it starts and ends.' : 'The region enclosed by the graphs and lines you clicked. It updates if you change a graph.' },
    ...(o.range ? [{ type: 'row', label: o.range.axis === 'y' ? 'Between y =' : 'Between x =', fields: [{ key: 'range.a', label: 'From', type: 'number', step: 0.5 }, { key: 'range.b', label: 'To', type: 'number', step: 0.5 }] }] : []),
    { key: 'edges', label: 'Outline the region', type: 'toggle' },
    { key: 'label', label: 'Label (e.g. R)', type: 'text' },
    ...fillFields(), ...strokeFields('Outline'), ...textFields(),
  ],
  isBroken: (o, ctx) => { const { funcs, cuts } = regionBounds(o, ctx); return funcs.length + cuts.length < 2; },
  render(o, ctx) {
    const G = ctx.frameOf(o); if (!G) return [];
    const polys = regionPolys(o, ctx);
    const out = polys.map((p) => ({ k: 'path', pts: p.map((q) => G.toW(q[0], q[1])), closed: true, color: o.edges ? o.color : 'none', lw: o.lw, dash: o.dash, fill: o.fill, fillOpacity: o.fillOpacity, fillable: true, part: 'fill' }));
    if (o.label && polys.length) {
      const p = polys[0], c = p.reduce((s, q) => [s[0] + q[0] / p.length, s[1] + q[1] / p.length], [0, 0]);
      out.push({ k: 'text', p: G.toW(c[0], c[1]), text: o.label, ...T(o), part: 'label' });
    }
    return out;
  },
  partName: (o, p) => ({ fill: 'Shaded region', label: 'Label' }[p] || p),
  textKey: (o, p) => (p === 'label' ? 'label' : null),
  handles: (o) => (!o.range ? [] : o.range.axis === 'y'
    ? [{ p: [0, +o.range.a], set: (o2, [, y]) => { o2.range.a = y; } }, { p: [0, +o.range.b], set: (o2, [, y]) => { o2.range.b = y; } }]
    : [{ p: [+o.range.a, 0], set: (o2, [x]) => { o2.range.a = x; } }, { p: [+o.range.b, 0], set: (o2, [x]) => { o2.range.b = x; } }]),
  translate: null,
});
const refOf = (p) => ({ id: p.ref.id, ...(p.ref.axis ? { axis: p.ref.axis } : {}) });

// ------------------------------------------------------------------ POLYGON / LINE GRAPH ON AXES
registerType({
  type: 'gpoly', label: 'Shape / line on axes', space: 'graph',
  defaults: (a) => childDefaults(a, { points: a?.points ?? '1,1; 4,1; 1,3', closed: a?.closed ?? true, smooth: false, dots: false, labels: a?.labels ?? 'A', labelText: a?.labelText ?? '', ...strokeDefaults, ...fillDefaults('#9ecae1', a?.fillOpacity ?? 0.5), ...textDefaults }),
  fields: [
    axesField,
    { key: 'points', label: 'Points ("x,y; x,y; ...")', type: 'textarea', rows: 3 },
    { key: 'closed', label: 'Closed shape', type: 'checkbox' },
    { key: 'smooth', label: 'Smooth curve through points', type: 'checkbox' },
    { key: 'dots', label: 'Dots at points', type: 'checkbox' },
    { key: 'labels', label: 'Vertex labels (comma separated)', type: 'text' },
    { key: 'labelText', label: 'Shape label (centre)', type: 'text' },
    ...strokeFields(), ...fillFields(), ...textFields(),
  ],
  render(o, ctx) {
    const G = ctx.frameOf(o); if (!G) return [];
    const gp = parsePairs(o.points); if (gp.length < 2) return [];
    let pts = gp.map(([x, y]) => G.toW(x, y));
    const draw = o.smooth && !o.closed ? catmullRom(pts, 16) : pts;
    const out = [{ k: 'path', pts: draw, closed: o.closed, ...S(o), ...(o.closed ? F(o) : {}), fillable: o.closed, arrowable: !o.closed, part: 'shape' }];
    if (o.closed) out.push({ k: 'hit', pts, closed: true, area: true, part: 'shape' });
    if (o.dots) pts.forEach((p, i) => out.push({ k: 'dot', p, color: o.color, r: 1.6, part: `pt${i}` }));
    pts.forEach((p, i) => out.push({ k: 'hit', p, r: 0.12, part: `pt${i}` }));
    const labs = parseList(o.labels);
    const c = pts.reduce((s, p) => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length], [0, 0]);
    pts.forEach((p, i) => { if (labs[i]) out.push({ k: 'text', p: labelOffset(p, norm(sub(p, c)), labs[i], o.fontSize), text: labs[i], ...T(o), part: `vl${i}` }); });
    if (o.labelText) out.push({ k: 'text', p: c, text: o.labelText, ...T(o), part: 'label' });
    return out;
  },
  handles: (o) => parsePairs(o.points).map((p, i) => ({
    p, set: (o2, [x, y]) => { const ps = parsePairs(o2.points); ps[i] = [x, y]; o2.points = ps.map((q) => `${fmtNum(q[0])},${fmtNum(q[1])}`).join('; '); },
  })),
  translate: (o, dx, dy) => { o.points = parsePairs(o.points).map((q) => `${fmtNum(q[0] + dx)},${fmtNum(q[1] + dy)}`).join('; '); },
});


// ------------------------------------------------------------------ AXIS (a single number-line style axis between two points)
registerType({
  type: 'axis', label: 'Axis',
  defaults: (a) => ({
    p1: slot(at(a)[0], at(a)[1]), p2: slot(at(a)[0] + 6, at(a)[1]), start: 0, step: 1, spacing: 1, subTicks: 0, numberEvery: 1,
    showNumbers: true, showZero: true, endStyle: 'arrow', title: a?.title ?? '$x$', numberSide: 'auto',
    ...strokeDefaults, ...textDefaults, fontSize: 'small',
  }),
  fields: [
    { key: 'startStyle', label: 'Start', type: 'segmented', options: END_STYLES, fallback: 'none' },
    { key: 'endStyle', label: 'End', type: 'segmented', options: END_STYLES },
    { type: 'row', label: 'Scale', fields: [{ key: 'start', label: 'Start value', type: 'number' }, { key: 'step', label: 'Value per tick', type: 'number', min: 0 }, { key: 'spacing', label: 'Tick gap (cm)', type: 'number', step: 0.1, min: 0.1 }] },
    { key: 'subTicks', label: 'Sub-ticks between numbers', type: 'stepper', min: 0, max: 10 },
    { key: 'showNumbers', label: 'Show numbers', type: 'toggle' },
    { key: 'showZero', label: 'Show the first number', type: 'toggle', show: (o) => o.showNumbers },
    { key: 'numberEvery', label: 'Number every n ticks', type: 'stepper', min: 1, max: 10, show: (o) => o.showNumbers },
    { key: 'numberSide', label: 'Numbers on', type: 'segmented', options: [['auto', 'Auto'], ['left', 'Left side'], ['right', 'Right side']] },
  ],
  geo(o, ctx) {
    const a = ctx.pt(o.p1), b = ctx.pt(o.p2), L = dist(a, b), d = L ? [(b[0] - a[0]) / L, (b[1] - a[1]) / L] : [1, 0];
    const nl = [-d[1], d[0]];
    // numbers go below a horizontal-ish axis and to the left of a vertical-ish one
    let s = Math.abs(d[0]) >= Math.abs(d[1]) ? (nl[1] < 0 ? 1 : -1) : (nl[0] < 0 ? 1 : -1);
    if (o.numberSide === 'left') s = 1; else if (o.numberSide === 'right') s = -1;
    return { a, b, L, d, n: mul(nl, s) };
  },
  points(o, ctx) {
    const { a, b, L, d } = this.geo(o, ctx), out = { p1: a, p2: b };
    for (let k = 1; k * o.spacing <= L + 1e-9 && k < 200; k++) out[`tick${k}`] = add(a, mul(d, k * o.spacing));
    return out;
  },
  lines(o, ctx) { const g = this.geo(o, ctx); return { line: [g.a, g.b] }; },
  slotPathOf: (part) => ({ p1: 'p1', p2: 'p2' }[part] ?? null),
  partSlots: (o, part) => (part === 'line' ? ['p1', 'p2'] : null),
  render(o, ctx) {
    const { a, b, L, d, n } = this.geo(o, ctx), out = [], st = S(o), t = T(o);
    // a start arrow runs a little back past 0
    const a0 = o.startStyle === 'arrow' ? sub(a, mul(norm(sub(b, a)), 0.4)) : a;
    const ends = lineEnds(a0, b, o.startStyle || 'none', o.endStyle, o.color, o.lw);
    out.push({ k: 'path', pts: [a0, b], ...st, arrow: ends.arrow, arrowable: true, part: 'line' }, ...ends.prims);
    const room = o.endStyle === 'arrow' ? 0.3 : 0;
    const sp = Math.max(0.05, o.spacing), sub = Math.max(0, Math.round(o.subTicks || 0));
    for (let k = 0; k * sp <= L - room + 1e-9 && k < 400; k++) {
      const p = add(a, mul(d, k * sp));
      out.push({ k: 'path', pts: [add(p, mul(n, 0.12)), add(p, mul(n, -0.12))], ...st, dash: 'solid', fixedDash: true, part: 'ticks' });
      if (sub) for (let j = 1; j <= sub; j++) {
        const q = add(p, mul(d, (j * sp) / (sub + 1)));
        if ((k + j / (sub + 1)) * sp <= L - room) out.push({ k: 'path', pts: [add(q, mul(n, 0.06)), add(q, mul(n, -0.06))], ...st, lw: o.lw * 0.7, dash: 'solid', fixedDash: true, part: 'subticks' });
      }
      if (o.showNumbers && k % Math.max(1, o.numberEvery) === 0 && (k > 0 || o.showZero)) {
        const v = +(o.start + k * o.step).toFixed(10);
        const lab = v < 0 ? `$${fmtNum(v, 4)}$` : fmtNum(v, 4);
        out.push({ k: 'text', p: labelOffset(add(p, mul(n, 0.12)), n, lab, o.fontSize, 0.06), text: lab, ...t, part: 'numbers' });
      }
    }
    // title at the arrow end: under a horizontal axis, beside a vertical one
    if (o.title) out.push({ k: 'text', p: labelOffset(add(b, mul(n, 0.12)), n, o.title, 'normalsize', 0.1), text: o.title, ...t, size: 'normalsize', part: 'title' });
    return out;
  },
  partName: (o, p) => ({ line: 'Axis line', ticks: 'Tick marks', subticks: 'Sub-ticks', numbers: 'Numbers', title: 'Title' }[p] || p),
  textKey: (o, p) => (p === 'title' ? 'title' : null),
  partFields: (o, p) => (p === 'ticks' || p === 'subticks' ? [{ key: 'subTicks', label: 'Sub-ticks', type: 'stepper', min: 0, max: 10 }, { key: 'spacing', label: 'Tick gap (cm)', type: 'number', step: 0.1 }] : p === 'numbers' ? [{ type: 'row', label: 'Scale', fields: [{ key: 'start', label: 'Start', type: 'number' }, { key: 'step', label: 'Per tick', type: 'number' }] }, { key: 'numberEvery', label: 'Every n ticks', type: 'stepper', min: 1, max: 10 }] : p === 'line' ? [{ key: 'endStyle', label: 'End', type: 'segmented', options: END_STYLES }] : []),
  handles: (o, ctx) => [slotHandle(o, 'p1', ctx), slotHandle(o, 'p2', ctx)],
  translate: (o, dx, dy) => { shiftSlot(o.p1, dx, dy); shiftSlot(o.p2, dx, dy); },
  transform: (o, T) => { mapSlot(o.p1, T); mapSlot(o.p2, T); },
});

// ------------------------------------------------------------------ FUNCTION WITHOUT AXES
registerType({
  type: 'curve', label: 'Function (no axes)',
  defaults: (a) => ({
    o: slot(at(a)[0], at(a)[1]), expr: a?.expr ?? 'x^2', degrees: false, from: -2, to: 2, ymin: -5, ymax: 5, xscale: 1, yscale: 1,
    label: '', labelPos: 'right', showOrigin: false, ...strokeDefaults, color: '#e02424', lw: 1.2, ...textDefaults,
  }),
  fields: [
    { key: 'expr', label: 'y =', type: 'text', help: 'e.g. 2x+1, x^2-4, sin(x), e^x, 1/x' },
    { key: 'degrees', label: 'Trig functions use degrees', type: 'toggle' },
    { type: 'row', label: 'x from … to', fields: [{ key: 'from', label: 'From', type: 'number' }, { key: 'to', label: 'To', type: 'number' }] },
    { type: 'row', label: 'Cut off y outside', fields: [{ key: 'ymin', label: 'Min y', type: 'number' }, { key: 'ymax', label: 'Max y', type: 'number' }] },
    { type: 'row', label: 'Scale (cm per unit)', fields: [{ key: 'xscale', label: 'x', type: 'number', step: 0.1 }, { key: 'yscale', label: 'y', type: 'number', step: 0.1 }] },
    { key: 'showOrigin', label: 'Show the origin point', type: 'toggle' },
  ],
  frame(o, ctx) { const c = ctx.pt(o.o); return { c, toW: (x, y) => [c[0] + x * o.xscale, c[1] + y * o.yscale] }; },
  curveFrame(o, ctx) {
    const c = ctx.pt(o.o), f = tryCompile(o.expr, { degrees: o.degrees });
    if (!f) return null;
    return { f, toW: (x, y) => [c[0] + x * o.xscale, c[1] + y * o.yscale], fromW: (wx, wy) => [(wx - c[0]) / o.xscale, (wy - c[1]) / o.yscale], X0: +o.from, X1: +o.to, AX0: +o.from, AX1: +o.to, Y0: +o.ymin, Y1: +o.ymax, snap: 0.1, sx: o.xscale, sy: o.yscale };
  },
  points(o, ctx) { return { origin: this.frame(o, ctx).c }; },
  slotPathOf: (part) => (part === 'origin' ? 'o' : null),
  render(o, ctx) {
    const { c, toW } = this.frame(o, ctx);
    const f = tryCompile(o.expr, { degrees: o.degrees });
    if (!f || !(o.to > o.from)) return [];
    const lines = sampleFunction(f, o.from, o.to, o.ymin, o.ymax, 400);
    const out = lines.map((l) => ({ k: 'path', pts: l.map(([x, y]) => toW(x, y)), ...S(o), arrowable: true, part: 'curve' }));
    if (o.showOrigin) out.push({ k: 'dot', p: c, r: 1.5, color: o.color, part: 'origin' });
    out.push({ k: 'hit', p: c, r: 0.1, part: 'origin' });
    if (o.label && lines.length) { const last = lines[lines.length - 1]; const l = labelPrim(toW(...last[last.length - 1]), o.label, o.labelPos, T(o), 0.12, 'label'); if (l) out.push(l); }
    return out;
  },
  partName: (o, p) => ({ curve: 'Curve', label: 'Label', origin: 'Origin' }[p] || p),
  textKey: (o, p) => (p === 'label' ? 'label' : null),
  handles(o, ctx) {
    const { toW } = this.frame(o, ctx);
    const fy = (x) => { const f = tryCompile(o.expr, { degrees: o.degrees }); const y = f ? f(x) : 0; return isFinite(y) ? Math.max(o.ymin, Math.min(o.ymax, y)) : 0; };
    return [slotHandle(o, 'o', ctx),
      { p: toW(o.from, fy(o.from)), set: (o2, p) => { o2.from = Math.min(o2.to - 0.1, Math.round(((p[0] - ctx.pt(o2.o)[0]) / o2.xscale) * 10) / 10); } },
      { p: toW(o.to, fy(o.to)), set: (o2, p) => { o2.to = Math.max(o2.from + 0.1, Math.round(((p[0] - ctx.pt(o2.o)[0]) / o2.xscale) * 10) / 10); } },
      // top and bottom cut-off: drag up or down to change the y range
      { p: toW((+o.from + +o.to) / 2, o.ymax), set: (o2, p) => { o2.ymax = Math.max(+o2.ymin + 0.1, Math.round(((p[1] - ctx.pt(o2.o)[1]) / o2.yscale) * 10) / 10); } },
      { p: toW((+o.from + +o.to) / 2, o.ymin), set: (o2, p) => { o2.ymin = Math.min(+o2.ymax - 0.1, Math.round(((p[1] - ctx.pt(o2.o)[1]) / o2.yscale) * 10) / 10); } }];
  },
  translate: (o, dx, dy) => shiftSlot(o.o, dx, dy),
});


// ------------------------------------------------------------------ TANGENT / NORMAL to a graph
function tangentGeo(o, ctx) {
  const fn = ctx.byId.get(o.fnId);
  const F = fn && TYPES[fn.type]?.curveFrame?.(fn, ctx);
  if (!F) return null;
  const pt = o.pointId ? ctx.byId.get(o.pointId) : null;
  const x0 = pt ? pt.x : +o.x;
  const y0 = F.f(x0);
  if (!isFinite(y0)) return { F, x0, y0, bad: true };
  const h = 1e-5 * (1 + Math.abs(x0));
  const m = (F.f(x0 + h) - F.f(x0 - h)) / (2 * h);
  const slope = o.kind === 'normal' ? (Math.abs(m) < 1e-12 ? Infinity : -1 / m) : m;
  return { F, x0, y0, m, slope };
}
const r2 = (v) => { const r = Math.round(v * 100) / 100; return Object.is(r, -0) ? 0 : r; };
registerType({
  type: 'tangent', label: 'Tangent',
  defaults: (a) => ({
    fnId: a?.fnId ?? null, pointId: a?.pointId ?? null, x: a?.x ?? 1, kind: a?.kind ?? 'tangent', extent: 'full', length: 4,
    showPoint: true, showEq: false, label: '', labelPos: 'above right', ...strokeDefaults, color: '#1c64f2', lw: 1, ...textDefaults,
  }),
  fields: (o) => [
    { key: 'kind', label: 'Line', type: 'segmented', options: [['tangent', 'Tangent'], ['normal', 'Normal']] },
    ...(o.pointId ? [] : [{ key: 'x', label: 'At x =', type: 'number', step: 0.1 }]),
    { key: 'extent', label: 'Length', type: 'segmented', options: [['full', 'Across the graph'], ['segment', 'Short line']] },
    { key: 'length', label: 'Short line length (cm)', type: 'slider', min: 0.5, max: 12, step: 0.5, show: (x) => x.extent === 'segment' },
    { key: 'showPoint', label: 'Dot where it touches', type: 'toggle' },
    { key: 'showEq', label: 'Label with its equation', type: 'toggle' },
  ],
  translate: null,
  isBroken: (o, ctx) => { const fn = ctx.byId.get(o.fnId); return !fn || (o.pointId && !ctx.byId.get(o.pointId)); },
  ends(o, ctx) {
    const g = tangentGeo(o, ctx);
    if (!g || g.bad) return null;
    const { F, x0, y0, slope } = g;
    const P = F.toW(x0, y0);
    if (o.extent === 'segment') {
      const dir = !isFinite(slope) ? [0, 1] : norm(sub(F.toW(x0 + 1, y0 + slope), P));
      return { g, P, pts: [[[P[0] - dir[0] * o.length / 2, P[1] - dir[1] * o.length / 2], [P[0] + dir[0] * o.length / 2, P[1] + dir[1] * o.length / 2]]] };
    }
    if (!isFinite(slope)) return { g, P, pts: [[F.toW(x0, F.Y0), F.toW(x0, F.Y1)]] };
    const lines = sampleFunction((x) => y0 + slope * (x - x0), F.AX0, F.AX1, F.Y0, F.Y1, 8);
    return { g, P, pts: lines.map((l) => [F.toW(...l[0]), F.toW(...l[l.length - 1])]) };
  },
  points(o, ctx) { const e = this.ends(o, ctx); return e ? { p: e.P } : {}; },
  lines(o, ctx) { const e = this.ends(o, ctx); return e?.pts[0] ? { line: e.pts[0] } : {}; },
  render(o, ctx) {
    const e = this.ends(o, ctx);
    if (!e) return [];
    const out = e.pts.map((pts) => ({ k: 'path', pts, ...S(o), arrowable: true, part: 'line' }));
    if (o.showPoint) out.push({ k: 'dot', p: e.P, r: 1.8, color: o.color, part: 'point' });
    out.push({ k: 'hit', p: e.P, r: 0.12, part: 'point' });
    let text = o.label;
    if (o.showEq) {
      const { x0, y0, slope } = e.g;
      if (!isFinite(slope)) text = `$x = ${r2(x0)}$`;
      else {
        const c = r2(y0 - slope * x0), m = r2(slope);
        const mx = m === 0 ? '' : m === 1 ? 'x' : m === -1 ? '-x' : `${m}x`;
        text = `$y = ${mx}${c === 0 ? (mx ? '' : '0') : `${mx ? (c > 0 ? ' + ' : ' - ') : (c < 0 ? '-' : '')}${Math.abs(c)}`}$`;
      }
    }
    if (text && e.pts.length) { const end = e.pts[e.pts.length - 1][1]; const l = labelPrim(end, text, o.labelPos, T(o), 0.12, 'label'); if (l) out.push(l); }
    return out;
  },
  partName: (o, p) => ({ line: o.kind === 'normal' ? 'Normal' : 'Tangent', point: 'Point of contact', label: 'Label' }[p] || p),
  textKey: (o, p) => (p === 'label' && !o.showEq ? 'label' : null),
  handles(o, ctx) {
    if (o.pointId) return [];
    const g = tangentGeo(o, ctx);
    if (!g || g.bad) return [];
    return [{
      p: g.F.toW(g.x0, g.y0), free: true, data: true,
      set: (o2, p, m) => {
        const st = m?.shift ? 0.01 : g.F.snap || 0.1;
        let x = Math.round(g.F.fromW(p[0], p[1])[0] / st) * st;
        x = Math.max(g.F.X0, Math.min(g.F.X1, x));
        o2.x = +x.toFixed(6);
      },
    }];
  },
});

// ------------------------------------------------------------------ PARALLEL / PERPENDICULAR LINE (graphs)
// A full straight line through a chosen point, parallel or perpendicular to a graph line
// (a straight-line graph, a tangent, or the gradient of any curve where you clicked it).
function gparGeo(o, ctx) {
  const src = ctx.byId.get(o.fnId);
  const F = src && src.id !== o.id && TYPES[src.type]?.curveFrame?.(src, ctx);
  if (!F) return null;
  const x0 = +o.x, y0 = F.f(x0);
  if (!isFinite(y0)) return null;
  const h = 1e-5 * (1 + Math.abs(x0));
  const m = (F.f(x0 + h) - F.f(x0 - h)) / (2 * h);
  const slope = o.kind === 'perpendicular' ? (Math.abs(m) < 1e-12 ? Infinity : -1 / m) : m;
  return { F, slope, px: +o.px, py: +o.py };
}
const lineEq = (px, py, slope) => {
  if (!isFinite(slope)) return `$x = ${r2(px)}$`;
  const c = r2(py - slope * px), m = r2(slope);
  const mx = m === 0 ? '' : m === 1 ? 'x' : m === -1 ? '-x' : `${m}x`;
  return `$y = ${mx}${c === 0 ? (mx ? '' : '0') : `${mx ? (c > 0 ? ' + ' : ' - ') : (c < 0 ? '-' : '')}${Math.abs(c)}`}$`;
};
registerType({
  type: 'gparline', label: 'Parallel line (graph)',
  defaults: (a) => ({
    fnId: a?.fnId ?? null, x: a?.x ?? 0, px: a?.px ?? 0, py: a?.py ?? 0, kind: a?.kind ?? 'parallel', extent: 'full', s1: -2, s2: 2, showPoint: true, showEq: false, label: '', labelPos: 'above right',
    ...strokeDefaults, color: '#1c64f2', lw: 1, ...textDefaults,
  }),
  fields: [
    { key: 'kind', label: 'Line', type: 'segmented', options: [['parallel', '∥ Parallel'], ['perpendicular', '⊥ Perpendicular']] },
    { type: 'row', label: 'Passes through', fields: [{ key: 'px', label: 'x', type: 'number', step: 0.5 }, { key: 'py', label: 'y', type: 'number', step: 0.5 }] },
    { key: 'extent', label: 'Length', type: 'segmented', options: [['full', 'Across the graph'], ['segment', 'Set by its handles']] },
    { key: 'showPoint', label: 'Dot at that point', type: 'toggle' },
    { key: 'showEq', label: 'Label with its equation', type: 'toggle' },
  ],
  translate: null,
  isBroken: (o, ctx) => !gparGeo(o, ctx),
  curveFrame(o, ctx) {
    const g = gparGeo(o, ctx);
    if (!g || !isFinite(g.slope)) return null;
    return { ...g.F, f: (x) => g.py + g.slope * (x - g.px), X0: g.F.AX0, X1: g.F.AX1 };
  },
  ends(o, ctx) {
    const g = gparGeo(o, ctx);
    if (!g) return null;
    const { F, slope, px, py } = g, P = F.toW(px, py);
    const dir = !isFinite(slope) ? [0, 1] : norm(sub(F.toW(px + 1, py + slope), P));
    // a set length: s1, s2 are distances (cm) from the point along the line
    if (o.extent === 'segment') return { g, P, dir, pts: [[[P[0] + dir[0] * o.s1, P[1] + dir[1] * o.s1], [P[0] + dir[0] * o.s2, P[1] + dir[1] * o.s2]]] };
    if (!isFinite(slope)) return { g, P, dir, pts: [[F.toW(px, F.Y0), F.toW(px, F.Y1)]] };
    const lines = sampleFunction((x) => py + slope * (x - px), F.AX0, F.AX1, F.Y0, F.Y1, 8);
    return { g, P, dir, pts: lines.map((l) => [F.toW(...l[0]), F.toW(...l[l.length - 1])]) };
  },
  points(o, ctx) { const e = this.ends(o, ctx); return e ? { p: e.P } : {}; },
  lines(o, ctx) { const e = this.ends(o, ctx); return e?.pts[0] ? { line: e.pts[0] } : {}; },
  render(o, ctx) {
    const e = this.ends(o, ctx);
    if (!e) return [];
    const out = e.pts.map((pts) => ({ k: 'path', pts, ...S(o), arrowable: true, part: 'line' }));
    if (o.showPoint) out.push({ k: 'dot', p: e.P, r: 1.8, color: o.color, part: 'point' });
    out.push({ k: 'hit', p: e.P, r: 0.12, part: 'point' });
    const text = o.showEq ? lineEq(e.g.px, e.g.py, e.g.slope) : o.label;
    if (text && e.pts.length) { const end = e.pts[e.pts.length - 1][1]; const l = labelPrim(end, text, o.labelPos, T(o), 0.12, 'label'); if (l) out.push(l); }
    return out;
  },
  partName: (o, p) => ({ line: o.kind === 'perpendicular' ? 'Perpendicular line' : 'Parallel line', point: 'Point it passes through', label: 'Label' }[p] || p),
  textKey: (o, p) => (p === 'label' && !o.showEq ? 'label' : null),
  // drag the point the line passes through
  handles(o, ctx) {
    const g = gparGeo(o, ctx);
    if (!g) return [];
    const e = this.ends(o, ctx);
    const out = [{
      p: g.F.toW(g.px, g.py), free: true, data: true,
      set: (o2, p, m) => {
        const st = m?.shift ? 0.01 : g.F.snap || 0.5, q = g.F.fromW(p[0], p[1]);
        o2.px = +(Math.round(q[0] / st) * st).toFixed(6); o2.py = +(Math.round(q[1] / st) * st).toFixed(6);
      },
    }];
    // drag either end to set the line's length (½ cm steps; Shift = any length)
    if (e?.pts.length) {
      const P = e.P, sOf = (q) => (q[0] - P[0]) * e.dir[0] + (q[1] - P[1]) * e.dir[1];
      const first = e.pts[0][0], last = e.pts[e.pts.length - 1][1];
      const a0 = Math.min(sOf(first), sOf(last)), b0 = Math.max(sOf(first), sOf(last));
      [[a0, 1], [b0, 2]].forEach(([s0, which]) => out.push({
        p: [P[0] + e.dir[0] * s0, P[1] + e.dir[1] * s0], free: true, data: true,
        set: (o2, p, m) => {
          let s = sOf(p);
          s = m?.shift ? Math.round(s * 100) / 100 : Math.round(s * 2) / 2;
          if (o2.extent !== 'segment') { o2.extent = 'segment'; o2.s1 = Math.round(a0 * 100) / 100; o2.s2 = Math.round(b0 * 100) / 100; }
          if (which === 1) o2.s1 = Math.min(s, o2.s2 - 0.25); else o2.s2 = Math.max(s, o2.s1 + 0.25);
        },
      }));
    }
    return out;
  },
});
// tangents can be picked as graph lines too (for parallel / perpendicular lines and further tangents)
TYPES.tangent.curveFrame = (o, ctx) => {
  const g = tangentGeo(o, ctx);
  if (!g || g.bad || !isFinite(g.slope)) return null;
  return { ...g.F, f: (x) => g.y0 + g.slope * (x - g.x0), X0: g.F.AX0, X1: g.F.AX1 };
};
const gparTool = (kind) => ({
  label: kind === 'parallel' ? 'Parallel line' : 'Perpendicular line', icon: kind === 'parallel' ? '∥' : '⊥', steps: ['curve', 'pt'],
  hint: [`Click the graph line to be ${kind} to`, 'Click the point the new line goes through'],
  make: ([c, p], api) => {
    const src = c?.fnId && api.ctx.byId.get(c.fnId);
    const F = src && TYPES[src.type].curveFrame(src, api.ctx);
    if (!F || !p) return null;
    const st = F.snap || 0.5, q = F.fromW(p.w[0], p.w[1]);
    const px = p.snapped ? +q[0].toFixed(4) : +(Math.round(q[0] / st) * st).toFixed(6), py = p.snapped ? +q[1].toFixed(4) : +(Math.round(q[1] / st) * st).toFixed(6);
    return api.create('gparline', { fnId: c.fnId, x: c.x ?? 0, px, py, kind, parentId: src.axesId ?? src.parentId ?? null });
  },
});

// ------------------------------------------------------------------ MODULE
const AX = (props = {}) => ({ type: 'axes', ref: 'ax', props: { x: -4, y: -4, ...props } });
const child = (type, props) => ({ type, props: { axesId: '@ax', ...props } });

registerModule({
  id: 'graphing', name: 'Graphing', icon: '📈',
  tools: [
    {
      label: 'Axis', icon: '→', steps: ['pt', 'pt'], hint: ['Click where the axis starts (0)', 'Click where the arrow ends'],
      make: ([a, b], api) => {
        if (dist(a.w, b.w) < 0.5) return null;
        const horiz = Math.abs(b.w[0] - a.w[0]) >= Math.abs(b.w[1] - a.w[1]);
        return api.create('axis', { p1: a.slot, p2: { x: b.w[0], y: b.w[1] }, title: horiz ? '$x$' : '$y$' });
      },
    },
    {
      label: 'Function (no axes)', icon: 'ƒ', steps: ['pt'], hint: ['Click where the origin (0, 0) of the function should be'], focus: 'expr',
      make: ([a], api) => api.create('curve', { o: a.slot }),
    },
    {
      label: 'Coordinate axes', icon: '┼', steps: ['place', 'place'], hint: ['Click (or drag from) one corner of the coordinate grid', 'Click the opposite corner'],
      make: ([a, b], api) => {
        const w = Math.round(Math.abs(b.w[0] - a.w[0])), h = Math.round(Math.abs(b.w[1] - a.w[1]));
        if (w < 1 || h < 1) return null;
        const xmin = -Math.floor(w / 2), ymin = -Math.floor(h / 2);
        return api.create('axes', { x: Math.min(a.w[0], b.w[0]), y: Math.min(a.w[1], b.w[1]), width: w, height: h, xmin, xmax: xmin + w, ymin, ymax: ymin + h });
      },
    },
    {
      label: 'Function y = f(x)', icon: '∿', steps: ['axes'], hint: ['Click on a set of axes (or anywhere to create new axes)'], focus: 'expr',
      make: ([a], api) => api.create('function', { axesId: a.axesId, expr: 'x^2', label: '' }),
    },
    {
      label: 'Tangent', icon: '⟋', steps: ['curve'], hint: ['Click on a graph where the tangent should touch (or on a point on the graph)'],
      make: ([c], api) => (c?.fnId ? api.create('tangent', { fnId: c.fnId, pointId: c.pointId ?? null, x: c.x ?? 0, kind: 'tangent', parentId: api.ctx.byId.get(c.fnId)?.axesId }) : null),
    },
    {
      label: 'Normal', icon: '⊾', steps: ['curve'], hint: ['Click on a graph where the normal should meet it (or on a point on the graph)'],
      make: ([c], api) => (c?.fnId ? api.create('tangent', { fnId: c.fnId, pointId: c.pointId ?? null, x: c.x ?? 0, kind: 'normal', parentId: api.ctx.byId.get(c.fnId)?.axesId }) : null),
    },
    gparTool('parallel'),
    gparTool('perpendicular'),
    {
      label: 'Vertical line x = a', icon: '┆', steps: ['graph'], hint: ['Click on the axes where the line should go'],
      make: ([a], api) => api.create('refline', { axesId: a.axesId, orient: 'vertical', value: a.g[0], label: `$x = ${a.g[0]}$` }),
    },
    {
      label: 'Horizontal line y = b', icon: '┄', steps: ['graph'], hint: ['Click on the axes where the line should go'],
      make: ([a], api) => api.create('refline', { axesId: a.axesId, orient: 'horizontal', value: a.g[1], label: `$y = ${a.g[1]}$` }),
    },
    {
      label: 'Shaded area', icon: '▨', steps: ['graph', 'graph'], hint: ['Click where the shading starts (x)', 'Click where the shading ends (x)'],
      make: ([a, b], api) => {
        const fn = [...api.ctx.objects].reverse().find((o) => o.type === 'function' && o.axesId === a.axesId);
        return api.create('area', { axesId: a.axesId, upper: fn?.expr ?? 'x', lower: '0', degrees: !!fn?.degrees, from: Math.min(a.g[0], b.g[0]), to: Math.max(a.g[0], b.g[0]), label: '' });
      },
    },
    {
      label: 'Enclosed region', icon: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 16.5C8 3.5 16 3.5 19.5 16.5Z" fill="currentColor" fill-opacity=".28" stroke="none"/><path d="M3 21C7 1 17 1 21 21"/><path d="M2 16.5H22"/></svg>', steps: 'glines',
      hint: (picks) => (picks.length < 2 ? 'Click each graph or line around the region (the axes count too)' : 'Click more lines, or press Enter (or click the last one again) to shade the region'),
      make: (picks, api) => {
        const ax = picks.find((p) => p.axesId)?.axesId;
        const bounds = [];
        for (const p of picks) if (p.axesId === ax && !bounds.some((b) => b.id === p.ref.id && b.axis === p.ref.axis)) bounds.push(refOf(p));
        return bounds.length >= 2 ? api.create('gregion', { axesId: ax, bounds }) : null;
      },
    },
    {
      label: 'Shade between graphs', icon: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6.2L8 15.6L16 12.4L16 4.6C13 5.6 11 6 8 6.2Z" fill="currentColor" fill-opacity=".28" stroke="none"/><path d="M2 21L22 11"/><path d="M2 5.5C9 6.5 15 5 22 2.5"/><path d="M8 19V3M16 19V3" stroke-dasharray="2 2"/></svg>', steps: ['gline', 'gline', 'graph', 'graph'],
      hint: ['Click the first graph (or line)', 'Click the second graph', 'Click where the shading starts – on the x-axis (or on the y-axis)', 'Click where it ends'],
      make: ([p, q, a, b], api) => {
        if (!p || !q || p.axesId !== q.axesId) return null;
        if (!a || !b) return api.create('gregion', { axesId: p.axesId, bounds: [refOf(p), refOf(q)] });
        // both ends on the y-axis (x about 0, and further apart up than across): a y range; otherwise x
        const yr = Math.abs(a.g[1] - b.g[1]) > Math.abs(a.g[0] - b.g[0]);
        const range = yr ? { axis: 'y', a: Math.min(a.g[1], b.g[1]), b: Math.max(a.g[1], b.g[1]) } : { axis: 'x', a: Math.min(a.g[0], b.g[0]), b: Math.max(a.g[0], b.g[0]) };
        return api.create('gregion', { axesId: p.axesId, bounds: [refOf(p), refOf(q)], range });
      },
    },
    {
      label: 'Shape on grid', icon: '⊿', steps: 'gpoly', hint: ['Click the first vertex on the axes', 'Click the next vertex – click the first again (or press Enter) to finish'],
      make: (picks, api) => api.create('gpoly', { axesId: picks[0].axesId, points: picks.map((p) => `${p.g[0]},${p.g[1]}`).join('; '), closed: true, labels: '' }),
    },
    {
      label: 'Line graph', icon: '⌇', steps: 'gpoly', open: true, hint: ['Click the first point on the axes', 'Click the next point – press Enter or double-click to finish'],
      make: (picks, api) => api.create('gpoly', { axesId: picks[0].axesId, points: picks.map((p) => `${p.g[0]},${p.g[1]}`).join('; '), closed: false, labels: '', fillOpacity: 0 }),
    },
  ],
  templates: [
    { name: 'Blank axes −5 to 5', build: () => [AX()] },
    { name: 'Quadratic graph', build: () => [AX({ ymin: -5, ymax: 6 }), child('function', { expr: 'x^2-2x-3', label: '$y = x^2 - 2x - 3$', labelX: 4 }), child('gpoint', { x: 1, y: -4, label: 'Turning point', labelPos: 'below right', coordLabel: false })] },
    { name: 'Straight line y = mx + c', build: () => [AX(), child('function', { expr: '2x+1', label: '$y = 2x + 1$', labelX: 1.8, labelPos: 'right' })] },
    { name: 'Simultaneous equations', build: () => [AX(), child('function', { expr: '2x-1', label: '$y = 2x - 1$', labelX: 2.5 }), child('function', { expr: '5-x', label: '$x + y = 5$', color: '#1c64f2', labelX: -2, labelPos: 'above right' }), child('gpoint', { x: 2, y: 3, label: '', dropLines: true })] },
    { name: 'Trig graph (degrees)', build: () => [AX({ x: -5, y: -2, width: 10, height: 4, xmin: 0, xmax: 360, xstep: 90, ymin: -1.5, ymax: 1.5, ystep: 0.5, yLabelEvery: 2, xDeg: true, snapStep: 15 }), child('function', { expr: 'sin(x)', degrees: true, label: '$y = \\sin x$', labelX: 90, labelPos: 'above' })] },
    { name: 'Trig graph (radians)', build: () => [AX({ x: -5, y: -2, width: 10, height: 4, xmin: -2, xmax: 2, xstep: 0.5, ymin: -1.5, ymax: 1.5, ystep: 0.5, yLabelEvery: 2, xPi: true, grid: 'none', snapStep: 0.25 }), child('function', { expr: 'cos(x)', label: '$y = \\cos x$', labelX: 0, labelPos: 'above right' })] },
    { name: 'Area under a curve', build: () => [AX({ xmin: -1, xmax: 5, ymin: -1, ymax: 8, grid: 'none', x: -3, y: -3, width: 7, height: 7 }), child('area', { upper: '-x^2+4x+3', lower: '0', from: 1, to: 3, label: '$R$' }), child('function', { expr: '-x^2+4x+3', label: '$y = 3 + 4x - x^2$', labelX: 4.3, labelPos: 'right' })] },
    { name: 'Cubic graph', build: () => [AX({ ymin: -8, ymax: 8, ystep: 2, grid: 'none' }), child('function', { expr: '(x+2)(x-1)(x-3)', label: '$y = (x+2)(x-1)(x-3)$', labelX: 3.6 })] },
    { name: 'Reciprocal graph + asymptotes', build: () => [AX({ grid: 'none' }), child('function', { expr: '1/(x-1)+2', label: '$y = \\frac{1}{x-1} + 2$', labelX: 3, labelPos: 'above right' }), child('refline', { orient: 'vertical', value: 1, label: '$x = 1$' }), child('refline', { orient: 'horizontal', value: 2, label: '$y = 2$' })] },
    { name: 'Exponential graph', build: () => [AX({ xmin: -3, xmax: 3, ymin: -1, ymax: 10, grid: 'none', x: -3, y: -4, width: 6, height: 8 }), child('function', { expr: 'e^x', label: '$y = e^x$', labelX: 2 }), child('gpoint', { x: 0, y: 1, label: '(0, 1)', labelPos: 'left' })] },
    { name: 'Transformations on a grid', build: () => [AX({ xmin: -6, xmax: 6, ymin: -6, ymax: 6, x: -5, y: -5, width: 10, height: 10, snapStep: 1 }), child('gpoly', { points: '1,1; 4,1; 1,3', labels: '', labelText: 'A' }), child('function', { expr: 'x', label: '$y = x$', labelX: 5, labelPos: 'right', dash: 'dashed', color: '#000000', lw: 0.8 })] },
    { name: 'Distance–time graph', build: () => [AX({ x: -4, y: -3, width: 9, height: 6, xmin: 0, xmax: 60, xstep: 10, ymin: 0, ymax: 30, ystep: 5, grid: 'minor', axisPos: 'edge', xLabel: 'Time (minutes)', yLabel: 'Distance (km)', snapStep: 5, axisEnd: 'none' }), child('gpoly', { points: '0,0; 20,15; 30,15; 50,25', closed: false, labels: '', fillOpacity: 0 })] },
    { name: 'Inequality region', build: () => [AX({ grid: 'none' }), child('area', { upper: '-x+4', lower: '1', from: 0, to: 3, edges: false, label: '$R$', fillOpacity: 0.35 }), child('function', { expr: '-x+4', label: '$x + y = 4$', labelX: -1, labelPos: 'above right' }), child('refline', { orient: 'horizontal', value: 1, label: '$y = 1$', dash: 'solid' }), child('refline', { orient: 'vertical', value: 0, label: '', dash: 'solid', color: '#000000' })] },
    { name: 'Blank graph paper (1st quadrant)', build: () => [AX({ xmin: 0, xmax: 10, ymin: 0, ymax: 10, grid: 'minor', x: -4, y: -4, width: 8, height: 8 })] },
  ],
});

// ------------------------------------------------------------------ parts: names, fields and snapping points
// Selecting the x- or y-axis shows handles at both ends: drag them to extend or shrink the range
// (the scale stays the same, so everything already plotted stays where it is).
function axisRangeHandles(o, part, ctx) {
  if (part !== 'xaxis' && part !== 'yaxis') return null;
  const G = ctx.frameOf(o), X = part === 'xaxis';
  const edge = o.axisPos === 'edge';
  const ax0 = !edge && G.Y0 <= 0 && G.Y1 >= 0 ? 0 : G.Y0, ay0 = !edge && G.X0 <= 0 && G.X1 >= 0 ? 0 : G.X0;
  const k = X ? G.k : 1, step = X ? o.xstep : o.ystep;
  const lo = X ? 'xmin' : 'ymin', hi = X ? 'xmax' : 'ymax', pos = X ? 'x' : 'y', size = X ? 'width' : 'height';
  const unitCm = o[size] / (o[hi] - o[lo]); // cm per axis unit
  const toVal = (p) => { const g = G.fromW(p[0], p[1]); return (X ? g[0] : g[1]) / k; };
  const round = (v, shift) => (shift ? Math.round(v * 100) / 100 : Math.round(v / step) * step);
  return [
    { p: X ? G.toW(G.X0, ax0) : G.toW(ay0, G.Y0), free: true, set: (o2, p, m) => {
      const v = Math.min(round(toVal(p), m?.shift), o[hi] - step);
      o2[pos] = +(o[pos] + (v - o[lo]) * unitCm).toFixed(4); o2[size] = +((o[hi] - v) * unitCm).toFixed(4); o2[lo] = +v.toFixed(6);
    } },
    { p: X ? G.toW(G.X1, ax0) : G.toW(ay0, G.Y1), free: true, set: (o2, p, m) => {
      const v = Math.max(round(toVal(p), m?.shift), o[lo] + step);
      o2[size] = +((v - o[lo]) * unitCm).toFixed(4); o2[hi] = +v.toFixed(6);
    } },
  ];
}

/** Drag a corner of the axes to change the x and y ranges in that direction (the scale stays the same). */
function axesCornerHandles(o, ctx) {
  const G = ctx.frameOf(o);
  const ux = o.width / (o.xmax - o.xmin), uy = o.height / (o.ymax - o.ymin);
  const fit = (v, st, shift) => (shift ? Math.round(v * 100) / 100 : Math.round(v / st) * st);
  const corner = (xs, ys) => ({
    p: G.toW(xs === 'min' ? G.X0 : G.X1, ys === 'min' ? G.Y0 : G.Y1), free: true,
    set: (o2, p, m) => {
      const g = G.fromW(p[0], p[1]);
      const vx = fit(g[0] / G.k, o.xstep, m?.shift), vy = fit(g[1], o.ystep, m?.shift);
      if (xs === 'min') { const v = Math.min(vx, o.xmax - o.xstep); o2.x = +(o.x + (v - o.xmin) * ux).toFixed(4); o2.width = +((o.xmax - v) * ux).toFixed(4); o2.xmin = v; }
      else { const v = Math.max(vx, o.xmin + o.xstep); o2.width = +((v - o.xmin) * ux).toFixed(4); o2.xmax = v; }
      if (ys === 'min') { const v = Math.min(vy, o.ymax - o.ystep); o2.y = +(o.y + (v - o.ymin) * uy).toFixed(4); o2.height = +((o.ymax - v) * uy).toFixed(4); o2.ymin = v; }
      else { const v = Math.max(vy, o.ymin + o.ystep); o2.height = +((v - o.ymin) * uy).toFixed(4); o2.ymax = v; }
    },
  });
  return [corner('min', 'min'), corner('max', 'min'), corner('min', 'max'), corner('max', 'max')];
}

Object.assign(TYPES.axes, {
  handles: axesCornerHandles,
  partHandles: axisRangeHandles,
  partName: (o, p) => ({ grid: 'Grid lines', minorgrid: 'Minor grid lines', xaxis: 'x-axis', yaxis: 'y-axis', xnums: 'x-axis numbers', ynums: 'y-axis numbers', xlabel: 'x-axis label', ylabel: 'y-axis label', origin: 'Origin label', area: 'Axes' }[p] || p),
  textKey: (o, p) => ({ xlabel: 'xLabel', ylabel: 'yLabel', origin: 'originLabel' }[p] ?? null),
  partFields: (o, p) => ({
    xaxis: [{ type: 'row', label: 'Range', fields: [{ key: 'xmin', label: 'Min', type: 'number' }, { key: 'xmax', label: 'Max', type: 'number' }, { key: 'xstep', label: 'Step', type: 'number' }] }, { type: 'row', label: 'Scale: 1 cm on the page =', fields: [AX_SCALE('x')] }, { key: 'xLabel', label: 'Label', type: 'text' }],
    yaxis: [{ type: 'row', label: 'Range', fields: [{ key: 'ymin', label: 'Min', type: 'number' }, { key: 'ymax', label: 'Max', type: 'number' }, { key: 'ystep', label: 'Step', type: 'number' }] }, { type: 'row', label: 'Scale: 1 cm on the page =', fields: [AX_SCALE('y')] }, { key: 'yLabel', label: 'Label', type: 'text' }],
    xnums: [{ key: 'xLabelEvery', label: 'Number every n ticks', type: 'stepper', min: 1, max: 10 }, { key: 'xDeg', label: 'Show °', type: 'toggle' }],
    ynums: [{ key: 'yLabelEvery', label: 'Number every n ticks', type: 'stepper', min: 1, max: 10 }],
    grid: [{ key: 'grid', label: 'Grid', type: 'segmented', options: [['none', 'None'], ['major', 'Major'], ['minor', 'Graph paper']] }],
  }[p] || []),
});
const addFn = (axesId) => ({ type: 'button', label: '+ Add a function to these axes', run: (o, ed) => ed.store.add(ed.createObj('function', { axesId, expr: 'x', label: '' })), focus: 'expr' });
const axFields = TYPES.axes.fields;
TYPES.axes.fields = (o) => [...axFields.slice(0, 4), addFn(o.id), ...axFields.slice(4)];
const fnFields = TYPES.function.fields;
TYPES.function.fields = (o) => [...fnFields, addFn(o.axesId)];
Object.assign(TYPES.function, {
  /** Everything tangents need: f, coordinate mapping, x range and y window. */
  curveFrame(o, ctx) {
    const G = ctx.frameOf(o);
    const f = tryCompile(o.expr, { degrees: o.degrees });
    if (!G || !f) return null;
    const ax = ctx.byId.get(o.axesId);
    return { f, toW: G.toW, fromW: G.fromW, X0: o.from !== '' && isFinite(+o.from) ? Math.max(G.X0, +o.from) : G.X0, X1: o.to !== '' && isFinite(+o.to) ? Math.min(G.X1, +o.to) : G.X1, AX0: G.X0, AX1: G.X1, Y0: G.Y0, Y1: G.Y1, snap: ax?.snapStep || 0.5, sx: G.sx, sy: G.sy };
  },
  partName: (o, p) => ({ curve: 'Curve', label: 'Curve label' }[p] || p),
  textKey: (o, p) => (p === 'label' ? 'label' : null),
  partFields: (o, p) => (p === 'curve' ? [{ key: 'expr', label: 'y =', type: 'text' }, { key: 'degrees', label: 'Trig in degrees', type: 'toggle' }] : []),
});
Object.assign(TYPES.gpoint, {
  points(o, ctx) { const G = ctx.frameOf(o); return G ? { p: G.toW(o.x, gpY(o, ctx)) } : {}; },
  partName: (o, p) => ({ point: 'Point', label: 'Label', drop: 'Dashed lines' }[p] || p),
  textKey: (o, p) => (p === 'label' && !o.coordLabel ? 'label' : null),
  partFields: (o, p) => (p === 'point' ? [{ key: 'style', label: 'Marker', type: 'segmented', options: [['dot', '●'], ['open', '○'], ['cross', '×']] }, { key: 'size', label: 'Size', type: 'slider', min: 0.5, max: 5, step: 0.25 }, { key: 'dropLines', label: 'Dashed lines to axes', type: 'toggle' }] : p === 'label' ? [{ key: 'coordLabel', label: 'Show coordinates', type: 'toggle' }] : []),
});
Object.assign(TYPES.refline, {
  partName: (o, p) => ({ line: 'Line', label: 'Label' }[p] || p),
  textKey: (o, p) => (p === 'label' ? 'label' : null),
});
Object.assign(TYPES.area, {
  partName: (o, p) => ({ fill: 'Shaded region', edges: 'Edges', label: 'Label' }[p] || p),
  textKey: (o, p) => (p === 'label' ? 'label' : null),
});
Object.assign(TYPES.gpoly, {
  points(o, ctx) { const G = ctx.frameOf(o); return G ? Object.fromEntries(parsePairs(o.points).map((q, i) => [`pt${i}`, G.toW(q[0], q[1])])) : {}; },
  partName: (o, p) => (p === 'shape' ? 'Shape' : p === 'label' ? 'Label' : p.startsWith('vl') ? `Vertex label ${+p.slice(2) + 1}` : `Point ${+p.slice(2) + 1}`),
  textKey: (o, p) => (p === 'label' ? 'labelText' : null),
});
TYPES.axes.stepCounts = (o) => ({ nx: Math.max(1, Math.round((o.xmax - o.xmin) / o.xstep)) || null, ny: Math.max(1, Math.round((o.ymax - o.ymin) / o.ystep)) || null });
