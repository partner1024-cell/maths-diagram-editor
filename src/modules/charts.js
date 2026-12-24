// CHARTS & STATISTICS MODULE: bar charts (single / dual / composite), histograms (unequal widths),
// pie charts, box plots, scatter graphs (with line of best fit), line graphs / cumulative frequency / frequency polygons.
import { registerType, registerModule, TYPES } from '../core/registry.js';
import { niceAxis, niceStep, parseNums, parseList, parsePairs, fmtNum, catmullRom, polar, dirDeg } from '../core/geom.js';
import { textFields, strokeDefaults, textDefaults, T, labelOffset, PALETTE, posFields, fontCm, STYLE_DEFAULTS, angleMarker, fitUnits, cmPerStep, axisEndFields, axisArrow, addChartTitle } from './common.js';
import { polar as polarPt, angDeg, sub as vsub, norm360, norm } from '../core/geom.js';
import { labelWidthEm } from '../core/text.js';

const at = (a) => a?.at ?? [0, 0];
const num = (v) => (v === '' || v == null || !isFinite(+v) ? null : +v);

/** Parse "Name: 1,2,3" lines (name optional). */
function parseSeries(str) {
  return String(str || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l, i) => {
    const m = /^([^:]*):(.*)$/.exec(l);
    return m ? { name: m[1].trim(), vals: parseNums(m[2]) } : { name: `Series ${i + 1}`, vals: parseNums(l) };
  });
}
const numLabel = (v) => (v < 0 ? `$${fmtNum(v, 4)}$` : fmtNum(v, 4));

const axisFields = (prefix = '') => [
  { type: 'heading', label: `${prefix}Axes (blank = automatic)` },
  { type: 'row', label: 'x-axis', fields: [{ key: 'xmin', label: 'Min', type: 'text' }, { key: 'xmax', label: 'Max', type: 'text' }, { key: 'xstep', label: 'Step', type: 'text' }] },
  { type: 'row', label: 'y-axis', fields: [{ key: 'ymin', label: 'Min', type: 'text' }, { key: 'ymax', label: 'Max', type: 'text' }, { key: 'ystep', label: 'Step', type: 'text' }] },
  { key: 'xLabel', label: 'x-axis title', type: 'text' },
  { key: 'yLabel', label: 'y-axis title', type: 'text' },
  { key: 'grid', label: 'Grid', type: 'segmented', options: [['none', 'None'], ['major', 'Lines'], ['minor', 'Graph paper']] },
{ key: 'minorDivX', label: 'Vertical minor lines: divisions across each step', type: 'slider', min: 2, max: 10, step: 1, fallback: 5, value: (o) => o.minorDivX ?? o.minorDiv ?? 5, show: (o) => o.grid === 'minor' },
    { key: 'minorDivY', label: 'Horizontal minor lines: divisions up each step', type: 'slider', min: 2, max: 10, step: 1, fallback: 5, value: (o) => o.minorDivY ?? o.minorDiv ?? 5, show: (o) => o.grid === 'minor' },
  ...axisEndFields(),
];
const sizeFields = () => [
  ...posFields('x', 'y', 'Bottom-left corner'),
  { type: 'row', label: 'Size (cm)', fields: [{ key: 'width', label: 'Width', type: 'number', step: 0.5, min: 1 }, { key: 'height', label: 'Height', type: 'number', step: 0.5, min: 1 }] },
];

function range(min, max, step, auto, zero = true) {
  const a = niceAxis(auto[0], auto[1], 6, zero);
  const lo = num(min) ?? a.min, hi = num(max) ?? a.max;
  const st = num(step) ?? (num(min) != null || num(max) != null ? niceStep(hi - lo, 6) : a.step);
  return { min: lo, max: hi > lo ? hi : lo + 1, step: st > 0 ? st : 1 };
}

const ticksOf = (r) => { const t = []; if ((r.max - r.min) / r.step > 200) return t; for (let i = Math.ceil(r.min / r.step - 1e-9); i * r.step <= r.max + 1e-9; i++) t.push(+(i * r.step).toFixed(10)); return t; };

/** Draw a boxed cartesian frame for a chart. xr may be null (category axis). */
function cartesian(o, xr, yr, out, { xTicks = true } = {}) {
  const W = o.width, H = o.height;
  const toW = (x, y) => [o.x + (xr ? ((x - xr.min) / (xr.max - xr.min)) * W : x), o.y + ((y - yr.min) / (yr.max - yr.min)) * H];
  const grid = { color: o.gridColour ?? '#c8c8c8', lw: 0.4 };
  const t = T(o);
  if (o.grid === 'minor') {
    const minor = (r, k) => ticksOf({ ...r, step: r.step / Math.max(2, o[k] ?? o.minorDiv ?? 5) });
    minor(yr, 'minorDivY').forEach((v) => out.push({ k: 'path', pts: [[o.x, toW(0, v)[1]], [o.x + W, toW(0, v)[1]]], ...grid, lw: 0.2, part: 'minorgrid' }));
    if (xr) minor(xr, 'minorDivX').forEach((v) => out.push({ k: 'path', pts: [toW(v, yr.min), toW(v, yr.max)], ...grid, lw: 0.2, part: 'minorgrid' }));
  }
  if (o.grid === 'minor' || o.grid === 'major') {
    ticksOf(yr).forEach((v) => out.push({ k: 'path', pts: [[o.x, toW(0, v)[1]], [o.x + W, toW(0, v)[1]]], ...grid, lw: 0.5, part: 'grid' }));
    if (xr) ticksOf(xr).forEach((v) => out.push({ k: 'path', pts: [toW(v, yr.min), toW(v, yr.max)], ...grid, lw: 0.5, part: 'grid' }));
  }
  const st = { color: o.axisColour ?? '#000000', lw: 0.8 };
  out.unshift({ k: 'hit', pts: [[o.x, o.y], [o.x + W, o.y], [o.x + W, o.y + H], [o.x, o.y + H]], closed: true, area: true, part: 'area' });
  // axis ends: an arrow runs a little past the end of the scale, "none" stops exactly at it
  const e1 = o.axisEnd === 'arrow' ? 0.35 : 0, e0 = o.axisStart === 'arrow' ? 0.35 : 0, arr = axisArrow(o.axisStart, o.axisEnd);
  out.push({ k: 'path', pts: [[o.x - e0, o.y], [o.x + W + e1, o.y]], ...st, arrow: arr, arrowable: true, part: 'axes' });
  out.push({ k: 'path', pts: [[o.x, o.y - e0], [o.x, o.y + H + e1]], ...st, arrow: arr, arrowable: true, part: 'axes' });
  let maxW = 0;
  ticksOf(yr).forEach((v) => {
    const p = [o.x, toW(0, v)[1]];
    out.push({ k: 'path', pts: [[p[0] - 0.1, p[1]], p], ...st, lw: 0.6, part: 'axes' });
    const lab = numLabel(v); maxW = Math.max(maxW, labelWidthEm(lab));
    out.push({ k: 'text', p: [p[0] - 0.15, p[1]], text: lab, anchor: 'east', ...t, part: 'ynums' });
  });
  if (xr && xTicks) ticksOf(xr).forEach((v) => {
    const p = toW(v, yr.min);
    out.push({ k: 'path', pts: [p, [p[0], p[1] - 0.1]], ...st, lw: 0.6, part: 'axes' });
    out.push({ k: 'text', p: [p[0], p[1] - 0.15], text: numLabel(v), anchor: 'north', ...t, part: 'xnums' });
  });
  const fs = fontCm(o.fontSize);
  if (o.yLabel) out.push({ k: 'text', p: [o.x - 0.25 - maxW * fs - 0.1, o.y + H / 2], text: o.yLabel, anchor: 'south', rotate: 90, ...t, part: 'ytitle' });
  if (o.xLabel) out.push({ k: 'text', p: [o.x + W / 2, o.y - 0.25 - fs * 1.2], text: o.xLabel, anchor: 'north', ...t, part: 'xtitle' });
  return toW;
}

// colours that should follow the current default line colour (e.g. white in night mode)
const outlineDefault = (key = 'outline') => ({ [key]: STYLE_DEFAULTS.line });
const chartDefaults = (a, extra) => ({ axisColour: STYLE_DEFAULTS.line, gridColour: STYLE_DEFAULTS.grid, x: at(a)[0] - 4, y: at(a)[1] - 3, width: 8, height: 6, xmin: '', xmax: '', xstep: '', ymin: '', ymax: '', ystep: '', grid: 'major', ...textDefaults, fontSize: 'small', ...extra });
const sizeHandle = (o) => ({ p: [o.x + o.width, o.y + o.height], set: (o2, [x, y]) => { o2.width = Math.max(1, x - o2.x); o2.height = Math.max(1, y - o2.y); } });
/**
 * Corner handles for a chart frame. Dragging a corner changes the axis ranges in that direction and keeps
 * the scale (cm per unit), just like coordinate axes. A category axis (xr = null) just gets wider or narrower.
 */
function cornerHandles(o, xr, yr) {
  const W = o.width, H = o.height;
  const fit = (v, st, shift) => (shift ? Math.round(v * 100) / 100 : Math.round(v / st) * st);
  const corner = (xs, ys) => ({
    p: [o.x + (xs === 'max' ? W : 0), o.y + (ys === 'max' ? H : 0)], free: true,
    set: (o2, p, m) => {
      if (xr) {
        const ux = W / (xr.max - xr.min), v0 = fit(xr.min + (p[0] - o.x) / ux, xr.step, m?.shift);
        if (xs === 'min') { const v = Math.min(v0, xr.max - xr.step); o2.x = +(o.x + (v - xr.min) * ux).toFixed(4); o2.width = +((xr.max - v) * ux).toFixed(4); o2.xmin = String(v); o2.xmax = String(xr.max); }
        else { const v = Math.max(v0, xr.min + xr.step); o2.width = +((v - xr.min) * ux).toFixed(4); o2.xmax = String(v); o2.xmin = String(xr.min); }
        o2.xstep = String(xr.step);
      } else if (xs === 'max') o2.width = Math.max(1, Math.round((p[0] - o.x) * 2) / 2);
      else { const nx = Math.min(Math.round(p[0] * 2) / 2, o.x + W - 1); o2.width = +(o.x + W - nx).toFixed(4); o2.x = nx; }
      const uy = H / (yr.max - yr.min), w0 = fit(yr.min + (p[1] - o.y) / uy, yr.step, m?.shift);
      if (ys === 'min') { const v = Math.min(w0, yr.max - yr.step); o2.y = +(o.y + (v - yr.min) * uy).toFixed(4); o2.height = +((yr.max - v) * uy).toFixed(4); o2.ymin = String(v); o2.ymax = String(yr.max); }
      else { const v = Math.max(w0, yr.min + yr.step); o2.height = +((v - yr.min) * uy).toFixed(4); o2.ymax = String(v); o2.ymin = String(yr.min); }
      o2.ystep = String(yr.step);
    },
  });
  return [corner('min', 'min'), corner('max', 'min'), corner('min', 'max'), corner('max', 'max')];
}
const fin = (v) => (v === null || v === '' || v === undefined || !isFinite(+v) ? null : +v);
/** Rounding unit for values dragged on the canvas: whole numbers when the data are whole numbers. */
function dragUnit(values, range) {
  const allInt = values.filter((v) => v != null).every((v) => Number.isInteger(+v));
  const u = niceStep(range, 40);
  return allInt && range >= 4 ? Math.max(1, Math.round(u)) : u;
}
const snapTo = (v, u) => +(Math.round(v / u) * u).toFixed(6);

// ------------------------------------------------------------------ BAR CHART
function barMigrate(o) {
  if (!o.rows) {
    const cats = parseList(o.categories ?? ''), series = parseSeries(o.data ?? '');
    const n = Math.max(cats.length, ...series.map((x) => x.vals.length), 1);
    const hide = new Set(parseNums(o.hide).map((v) => v - 1));
    o.series = series.length ? series.map((x) => x.name) : ['Series 1'];
    o.rows = Array.from({ length: n }, (_, i) => ({ label: cats[i] ?? '', values: o.series.map((_, k) => fin(series[k]?.vals[i])), hide: hide.has(i) }));
  }
  delete o.categories; delete o.data; delete o.hide;
}
function barFrame(o) {
  const n = Math.max(o.rows.length, 1), k = o.series.length;
  const stacked = o.mode === 'stacked' && k > 1;
  let maxV = 0;
  o.rows.forEach((r) => { const v = r.values.map((x) => +x || 0); maxV = Math.max(maxV, stacked ? v.reduce((a, b) => a + b, 0) : Math.max(...v)); });
  const yr = range(o.ymin, o.ymax, o.ystep, [0, maxV || 1]);
  const slot = o.width / n, gw = slot * o.barWidth;
  const Y = (v) => o.y + ((v - yr.min) / (yr.max - yr.min)) * o.height;
  const bars = [];
  o.rows.forEach((r, i) => {
    const x0 = o.x + slot * i + (slot - gw) / 2;
    let base = 0;
    o.series.forEach((_, s) => {
      const v = fin(r.values[s]);
      if (v == null) return;
      let bx0, bx1, y0, y1;
      if (stacked) { bx0 = x0; bx1 = x0 + gw; y0 = base; y1 = base + v; base += v; } else { const bw = gw / k; bx0 = x0 + bw * s; bx1 = bx0 + bw; y0 = 0; y1 = v; }
      bars.push({ i, s, bx0, bx1, y0, y1, Y0: Y(Math.max(yr.min, y0)), Y1: Y(Math.min(yr.max, y1)) });
    });
  });
  return { yr, slot, bars, stacked, Y };
}
registerType({
  type: 'barchart', label: 'Bar chart',
  defaults: (a) => chartDefaults(a, {
    series: ['Series 1'], rows: [1, 2, 3, 4].map((i) => ({ label: `Category ${i}`, values: [[4, 7, 3, 5][i - 1]], hide: false })),
    mode: 'grouped', barWidth: 0.6, xLabel: 'x-axis title', yLabel: 'y-axis title', legend: true,
    colour1: '#4e79a7', colour2: '#f28e2b', colour3: '#59a14f', colour4: '#e15759', ...outlineDefault(),
  }),
  migrate: barMigrate,
  fields: (o) => [
    {
      type: 'table', key: 'rows', label: 'Data', addLabel: '+ Add category', newRow: (x) => ({ label: `Category ${x.rows.length + 1}`, values: x.series.map(() => 0), hide: false }),
      columns: [{ key: 'label', label: 'Category', type: 'text' }, ...o.series.map((_, s) => ({ key: `values.${s}`, label: `Series ${s + 1}`, head: `series.${s}`, type: 'number' })), ...(o.series.length === 1 ? [{ key: 'colour', label: 'Colour', type: 'colour' }] : []), { key: 'hide', label: 'Blank', type: 'check', title: 'Leave this bar for pupils to draw' }],
      addCol: (x) => { x.series.push(`Series ${x.series.length + 1}`); x.rows.forEach((r) => r.values.push(0)); },
      removeCol: (x, s) => { if (x.series.length > 1) { x.series.splice(s, 1); x.rows.forEach((r) => r.values.splice(s, 1)); } },
      addColLabel: '+ Add series', min: 1,
    },
    { key: 'mode', label: 'Several series shown as', type: 'segmented', options: [['grouped', 'Dual / grouped'], ['stacked', 'Composite']], show: (x) => x.series.length > 1 },
    { key: 'barWidth', label: 'Bar width', type: 'slider', min: 0.1, max: 1, step: 0.05 },
    { key: 'legend', label: 'Show key', type: 'toggle', show: (x) => x.series.length > 1 },
    { type: 'row', label: 'Series colours', fields: [1, 2, 3, 4].slice(0, Math.max(1, o.series.length)).map((i) => ({ key: `colour${i}`, label: `${i}`, type: 'color' })) },
    { key: 'outline', label: 'Bar outline', type: 'color' },
    ...axisFields().filter((f) => f.label !== 'x-axis'),
  ],
  render(o) {
    const out = [], t = T(o);
    const F = barFrame(o);
    cartesian(o, null, F.yr, out);
    F.bars.forEach((b) => {
      if (o.rows[b.i].hide) return;
      // a category's own colour (single series), otherwise the series colour
      const own = o.series.length === 1 ? o.rows[b.i].colour : null;
      const col = own || o[`colour${b.s + 1}`] || PALETTE[b.s % PALETTE.length];
      out.push({ k: 'path', pts: [[b.bx0, b.Y0], [b.bx1, b.Y0], [b.bx1, b.Y1], [b.bx0, b.Y1]], closed: true, color: o.outline, lw: 0.6, fill: col, fillOpacity: 1, part: `bar${b.s}-${b.i}` });
    });
    o.rows.forEach((r, i) => { if (r.label) out.push({ k: 'text', p: [o.x + F.slot * (i + 0.5), o.y - 0.12], text: r.label, anchor: 'north', ...t, part: `cat${i}` }); });
    if (o.legend && o.series.length > 1) {
      o.series.forEach((name, k) => {
        const y = o.y + o.height - 0.1 - k * 0.5, x = o.x + o.width + 0.4;
        out.push({ k: 'path', pts: [[x, y - 0.3], [x + 0.3, y - 0.3], [x + 0.3, y], [x, y]], closed: true, color: o.outline, lw: 0.6, fill: o[`colour${k + 1}`] || PALETTE[k], fillOpacity: 1, part: 'legend' });
        out.push({ k: 'text', p: [x + 0.45, y - 0.15], text: name, anchor: 'west', ...t, part: 'legend' });
      });
    }
    return out;
  },
  // drag the top of any bar to change its value
  handles(o) {
    const F = barFrame(o);
    const unit = dragUnit(o.rows.flatMap((r) => r.values), F.yr.max - F.yr.min);
    return [...cornerHandles(o, null, F.yr), ...F.bars.filter((b) => !o.rows[b.i].hide).map((b) => ({
      p: [(b.bx0 + b.bx1) / 2, b.Y1], free: true, data: true,
      set: (o2, [, y]) => { const v = F.yr.min + ((y - o.y) / o.height) * (F.yr.max - F.yr.min) - (F.stacked ? b.y0 : 0); o2.rows[b.i].values[b.s] = Math.max(0, snapTo(v, unit)); },
    }))];
  },
});

// ------------------------------------------------------------------ HISTOGRAM
function histMigrate(o) {
  if (!o.classes) {
    const b = parseNums(o.boundaries ?? ''), f = parseNums(o.frequencies ?? '');
    const hide = new Set(parseNums(o.hide).map((v) => v - 1));
    o.classes = b.slice(0, -1).map((lo, i) => ({ lo, hi: b[i + 1], f: fin(f[i]), hide: hide.has(i) }));
  }
  delete o.boundaries; delete o.frequencies; delete o.hide;
}
function histFrame(o) {
  const cl = o.classes.filter((c) => fin(c.lo) != null && fin(c.hi) != null && c.hi > c.lo);
  const fd = (c) => (o.inputMode === 'density' ? +c.f : +c.f / (c.hi - c.lo));
  const lo = Math.min(...cl.map((c) => c.lo), 0), hi = Math.max(...cl.map((c) => c.hi), 1);
  const xr = range(o.xmin, o.xmax, o.xstep, [lo, hi], false);
  if (num(o.xmin) == null && cl.length) xr.min = Math.min(xr.min, cl[0].lo);
  const yr = range(o.ymin, o.ymax, o.ystep, [0, Math.max(...cl.map(fd).filter(isFinite), 0.1)]);
  const toW = (x, y) => [o.x + ((x - xr.min) / (xr.max - xr.min)) * o.width, o.y + ((y - yr.min) / (yr.max - yr.min)) * o.height];
  return { cl, fd, xr, yr, toW };
}
registerType({
  type: 'histogram', label: 'Histogram',
  defaults: (a) => chartDefaults(a, {
    classes: [[0, 10, 5], [10, 20, 10], [20, 30, 15], [30, 40, 5]].map(([lo, hi, f]) => ({ lo, hi, f, hide: false })), inputMode: 'frequency', grid: 'minor',
    xLabel: 'x-axis title', yLabel: 'Frequency density', fill: '#9ecae1', showFD: false, ...outlineDefault('barOutline'),
  }),
  migrate: histMigrate,
  fields: (o) => [
    {
      type: 'table', key: 'classes', label: 'Classes', addLabel: '+ Add class', min: 1,
      newRow: (x) => { const last = x.classes[x.classes.length - 1]; const w = last ? last.hi - last.lo : 10; return { lo: last ? last.hi : 0, hi: (last ? last.hi : 0) + w, f: 0, hide: false }; },
      columns: [{ key: 'lo', label: 'From', type: 'number' }, { key: 'hi', label: 'To', type: 'number' }, { key: 'f', label: o.inputMode === 'density' ? 'Freq. density' : 'Frequency', type: 'number' }, { key: 'colour', label: 'Colour', type: 'colour' }, { key: 'hide', label: 'Blank', type: 'check' }],
    },
    { key: 'inputMode', label: 'The numbers entered are', type: 'segmented', options: [['frequency', 'Frequencies'], ['density', 'Frequency densities']] },
    { key: 'showFD', label: 'Write the frequency on each bar', type: 'toggle' },
    { key: 'fill', label: 'Bar colour', type: 'color' },
    ...axisFields(),
  ],
  render(o) {
    const out = [], F = histFrame(o);
    cartesian(o, F.xr, F.yr, out);
    F.cl.forEach((c, i) => {
      const d = F.fd(c);
      if (!isFinite(d) || c.hide) return;
      const p0 = F.toW(c.lo, 0), p1 = F.toW(c.hi, Math.min(d, F.yr.max));
      out.push({ k: 'path', pts: [p0, [p1[0], p0[1]], p1, [p0[0], p1[1]]], closed: true, color: o.barOutline ?? '#000000', lw: 0.8, fill: c.colour || o.fill, fillOpacity: 1, part: `bar${i}` });
      if (o.showFD) out.push({ k: 'text', p: [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2], text: fmtNum(o.inputMode === 'density' ? d * (c.hi - c.lo) : c.f), ...T(o), part: `freq${i}` });
    });
    return out;
  },
  handles(o) {
    const F = histFrame(o);
    const unit = dragUnit(o.classes.map((c) => c.f), Math.max(...o.classes.map((c) => +c.f || 0), 1));
    // the right-hand edge of each bar: drag sideways to change the class width (the next class starts there too)
    const widthHandles = F.cl.map((c) => {
      const k = o.classes.indexOf(c);
      return {
        p: F.toW(c.hi, Math.min(F.fd(c), F.yr.max) / 2), free: true, data: true,
        set: (o2, [x], m) => {
          const st = m?.shift ? F.xr.step / 20 : F.xr.step / 4;
          const v = Math.round((F.xr.min + ((x - o.x) / o.width) * (F.xr.max - F.xr.min)) / st) * st;
          const next = o2.classes[k + 1], contiguous = next && +next.lo === +c.hi;
          const maxV = contiguous && fin(next.hi) != null ? +next.hi - st : Infinity;
          const nv = +Math.max(+c.lo + st, Math.min(maxV, v)).toFixed(6);
          o2.classes[k].hi = nv;
          if (contiguous) o2.classes[k + 1].lo = nv;
        },
      };
    });
    return [...cornerHandles(o, F.xr, F.yr), ...widthHandles, ...F.cl.map((c, i) => (c.hide ? null : {
      p: F.toW((c.lo + c.hi) / 2, Math.min(F.fd(c), F.yr.max)), free: true, data: true,
      set: (o2, [, y]) => { const d = F.yr.min + ((y - o.y) / o.height) * (F.yr.max - F.yr.min); const v = o.inputMode === 'density' ? d : d * (c.hi - c.lo); o2.classes[o.classes.indexOf(c)].f = Math.max(0, snapTo(v, unit)); },
    })).filter(Boolean)];
  },
});

// ------------------------------------------------------------------ PIE CHART
function pieMigrate(o) {
  if (!o.slices) {
    const labels = parseList(o.labels ?? ''), vals = parseNums(o.values ?? ''), cols = parseList(o.colours ?? '');
    const hide = new Set(parseNums(o.hide).map((v) => v - 1));
    const n = Math.max(labels.length, vals.length);
    o.slices = Array.from({ length: n }, (_, i) => ({ label: labels[i] ?? '', value: fin(vals[i]) ?? 0, colour: cols[i] || PALETTE[i % PALETTE.length], hide: hide.has(i) }));
  }
  delete o.labels; delete o.values; delete o.colours; delete o.hide;
}
registerType({
  type: 'piechart', label: 'Pie chart',
  defaults: (a) => ({
    x: at(a)[0], y: at(a)[1], r: 2.5, slices: [1, 2, 3, 4].map((i) => ({ label: `Category ${i}`, value: 1, colour: PALETTE[i - 1], hide: false })),
    startAngle: 90, clockwise: true, labelPlace: 'outside', showAngles: false, showPercent: false, mono: false, ...strokeDefaults, ...textDefaults, fontSize: 'small',
  }),
  migrate: pieMigrate,
  fields: [
    {
      type: 'table', key: 'slices', label: 'Data', addLabel: '+ Add sector', min: 1,
      newRow: (x) => ({ label: `Category ${x.slices.length + 1}`, value: 1, colour: PALETTE[x.slices.length % PALETTE.length], hide: false }),
      columns: [{ key: 'label', label: 'Label', type: 'text' }, { key: 'value', label: 'Value', type: 'number' }, { key: 'colour', label: 'Colour', type: 'colour' }, { key: 'hide', label: 'Blank', type: 'check', title: 'Leave this sector for pupils to draw' }],
    },
    { key: 'r', label: 'Radius (cm)', type: 'number', step: 0.1, min: 0.5 },
    { key: 'startAngle', label: 'Start angle (90 = top)', type: 'number', step: 15 },
    { key: 'clockwise', label: 'Clockwise', type: 'toggle' },
    { key: 'labelPlace', label: 'Labels', type: 'segmented', options: [['outside', 'Outside'], ['inside', 'Inside'], ['none', 'None']] },
    { key: 'showAngles', label: 'Mark the angles at the centre', type: 'toggle' },
    { key: 'angleR', label: 'Angle arc size', type: 'slider', min: 0.2, max: 2, step: 0.05, fallback: 0.45, show: (o) => o.showAngles },
    { key: 'angleLabelGap', label: 'Angle label distance', type: 'slider', min: 0, max: 1.5, step: 0.05, fallback: 0.12, show: (o) => o.showAngles },
    { key: 'showPercent', label: 'Show percentages', type: 'toggle' },
    { key: 'mono', label: 'Black & white (exam style)', type: 'toggle' },
  ],
  render(o) {
    const out = [], c = [o.x, o.y], t = T(o), dir = o.clockwise ? -1 : 1;
    const total = o.slices.reduce((a, s) => a + (+s.value || 0), 0) || 1;
    let a = o.startAngle;
    o.slices.forEach((sl, i) => {
      const v = +sl.value || 0, sweep = (v / total) * 360 * dir, a1 = a + sweep, m = a + sweep / 2;
      if (!sl.hide && v > 0) {
        const fill = o.mono ? '#ffffff' : sl.colour || PALETTE[i % PALETTE.length];
        out.push({ k: 'arc', c, rx: o.r, a0: a, a1, pie: true, color: o.color, lw: o.lw, fill: fill === 'none' ? null : fill, fillOpacity: 1, fillable: true, part: `sector${i}` });
        let text = o.labelPlace === 'none' ? '' : sl.label || '';
        if (o.showPercent) text = text ? `${text} (${fmtNum((v / total) * 100, 1)}%)` : `${fmtNum((v / total) * 100, 1)}%`;
        if (text) out.push({ k: 'text', p: o.labelPlace === 'inside' ? polar(c, o.r * 0.62, m) : labelOffset(polar(c, o.r, m), dirDeg(m), text, o.fontSize, 0.15), text, ...t, part: `plabel${i}` });
        // angles are marked at the centre like any other angle
        if (o.showAngles) {
          const [s0, s1] = dir > 0 ? [a, a1] : [a1, a];
          out.push(...angleMarker(c, s0, s1, { mark: 'arc', r: o.angleR ?? 0.45, label: `$${fmtNum(Math.abs(sweep), 1)}^\\circ$`, labelGap: o.angleLabelGap ?? 0.12, stroke: { color: o.color, lw: o.lw * 0.8 }, text: { ...t }, part: `pangle${i}`, labelPart: `palabel${i}` }));
        }
      }
      a = a1;
    });
    if (o.slices.some((s) => s.hide)) out.push({ k: 'ellipse', c, rx: o.r, ry: o.r, color: o.color, lw: o.lw, part: 'outline' });
    out.push({ k: 'dot', p: c, r: 0.8, color: o.color, part: 'centre' });
    return out;
  },
  // drag the points on the circumference: the first turns the whole pie, the others move the boundary between two sectors
  handles(o) {
    const c = [o.x, o.y], dir = o.clockwise ? -1 : 1;
    const total = o.slices.reduce((a, s) => a + (+s.value || 0), 0) || 1;
    const hs = [{ p: [o.x + o.r * Math.SQRT1_2, o.y - o.r * Math.SQRT1_2], set: (o2, [x, y]) => { o2.r = Math.max(0.5, Math.round(Math.hypot(x - o.x, y - o.y) * 10) / 10); } }];
    const snapA = (deg, m) => (m?.shift || !m?.angleSnap ? deg : Math.round(deg / m.angleSnap) * m.angleSnap);
    const angleAt = (p) => angDeg(vsub(p, c));
    // boundary k sits at the start of sector k
    let acc = 0;
    o.slices.forEach((sl, k) => {
      const at = o.startAngle + (acc / total) * 360 * dir;
      if (k === 0) {
        hs.push({ p: polarPt(c, o.r, at), free: true, data: true, set: (o2, p, m) => { o2.startAngle = Math.round(norm360(snapA(angleAt(p), m))); } });
      } else {
        const prev = o.slices[k - 1], prevStart = o.startAngle + ((acc - (+prev.value || 0)) / total) * 360 * dir;
        const pairDeg = (((+prev.value || 0) + (+sl.value || 0)) / total) * 360;
        hs.push({
          p: polarPt(c, o.r, at), free: true, data: true,
          set: (o2, p, m) => {
            // angle of the dragged point measured from the start of the previous sector, in the pie's direction
            let d = norm360((angleAt(p) - prevStart) * dir);
            if (d > pairDeg + (360 - pairDeg) / 2) d = 0; // dragged past the start: clamp
            d = Math.max(0, Math.min(pairDeg, snapA(d, m)));
            const pairVal = (+prev.value || 0) + (+sl.value || 0);
            const vPrev = +((d / pairDeg) * pairVal).toFixed(2);
            o2.slices[k - 1].value = vPrev; o2.slices[k].value = +(pairVal - vPrev).toFixed(2);
          },
        });
      }
      acc += +sl.value || 0;
    });
    return hs;
  },
});

// ------------------------------------------------------------------ BOX PLOT
const BOX_KEYS = ['min', 'q1', 'med', 'q3', 'max'];
function boxMigrate(o) {
  if (!o.boxes) o.boxes = parseSeries(o.data ?? '').map((d, i) => ({ name: /^Series/.test(d.name) ? `Box plot ${i + 1}` : d.name, ...Object.fromEntries(BOX_KEYS.map((k, j) => [k, fin(d.vals[j])])) }));
  delete o.data;
}
function boxFrame(o) {
  const X = (v) => o.x + ((v - o.axisMin) / ((o.axisMax - o.axisMin) || 1)) * o.width;
  // each box can be moved up or down (yPos = cm above the scale); otherwise they are stacked automatically
  const yc = (i) => (fin(o.boxes[i]?.yPos) != null ? o.y + +o.boxes[i].yPos : o.y + 0.5 + o.gap / 2 + (o.boxes.length - 1 - i) * (o.boxHeight + o.gap) + o.boxHeight / 2);
  const top = Math.max(o.y + 0.5 + o.boxes.length * (o.boxHeight + o.gap), ...o.boxes.map((_, i) => yc(i) + o.boxHeight / 2 + 0.3));
  return { X, yc, top };
}
registerType({
  type: 'boxplot', label: 'Box plot',
  defaults: (a) => ({
    x: at(a)[0] - 4, y: at(a)[1] - 1.5, width: 8, boxes: [{ name: 'Box plot 1', min: 1, q1: 3, med: 5, q3: 7, max: 9 }], axisMin: 0, axisMax: 10, axisStep: 1,
    boxHeight: 0.8, gap: 0.6, grid: 'none', gridColour: STYLE_DEFAULTS.grid, axisLabel: 'Axis title', fill: '#ffffff', fillOpacity: 0, ...strokeDefaults, ...textDefaults, fontSize: 'small', ...outlineDefault('axisColour'),
  }),
  migrate: boxMigrate,
  fields: [
    {
      type: 'table', key: 'boxes', label: 'Box plots', addLabel: '+ Add box plot', min: 1,
      newRow: (x) => ({ ...(x.boxes[x.boxes.length - 1] || { min: 1, q1: 3, med: 5, q3: 7, max: 9 }), name: `Box plot ${x.boxes.length + 1}` }),
      columns: [{ key: 'name', label: 'Name', type: 'text' }, { key: 'min', label: 'Lowest', type: 'number' }, { key: 'q1', label: 'LQ', type: 'number' }, { key: 'med', label: 'Median', type: 'number' }, { key: 'q3', label: 'UQ', type: 'number' }, { key: 'max', label: 'Highest', type: 'number' }, { key: 'fill', label: 'Colour', type: 'colour' }],
    },
    { type: 'row', label: 'Scale', fields: [{ key: 'axisMin', label: 'Min', type: 'number' }, { key: 'axisMax', label: 'Max', type: 'number' }, { key: 'axisStep', label: 'Step', type: 'number', min: 0 }] },
    { key: 'axisLabel', label: 'Scale title', type: 'text' },
    ...axisEndFields(),
    { key: 'grid', label: 'Grid', type: 'segmented', options: [['none', 'None'], ['major', 'Lines'], ['minor', 'Graph paper']] },
    { key: 'minorDiv', label: 'Minor lines: divisions per step', type: 'slider', min: 2, max: 10, step: 1, fallback: 5, show: (o) => o.grid === 'minor' },
    { type: 'row', label: 'Box size (cm)', fields: [{ key: 'boxHeight', label: 'Height', type: 'number', step: 0.1 }, { key: 'gap', label: 'Gap', type: 'number', step: 0.1 }] },
  ],
  render(o) {
    const out = [], t = T(o), { X, yc, top } = boxFrame(o);
    const xr = { min: o.axisMin, max: o.axisMax, step: o.axisStep };
    if (o.grid !== 'none') {
      if (o.grid === 'minor') ticksOf({ ...xr, step: xr.step / Math.max(2, o.minorDivX ?? o.minorDiv ?? 5) }).forEach((v) => out.push({ k: 'path', pts: [[X(v), o.y], [X(v), top]], color: o.gridColour ?? '#c8c8c8', lw: 0.2, part: 'minorgrid' }));
      ticksOf(xr).forEach((v) => out.push({ k: 'path', pts: [[X(v), o.y], [X(v), top]], color: o.gridColour ?? '#c8c8c8', lw: 0.5, part: 'grid' }));
    }
    const axc = o.axisColour ?? '#000000';
    const e1 = o.axisEnd === 'arrow' ? 0.35 : 0, e0 = o.axisStart === 'arrow' ? 0.35 : 0;
    out.push({ k: 'path', pts: [[o.x - e0, o.y], [o.x + o.width + e1, o.y]], color: axc, lw: 0.8, arrow: axisArrow(o.axisStart, o.axisEnd), arrowable: true, part: 'axis' });
    ticksOf(xr).forEach((v) => {
      out.push({ k: 'path', pts: [[X(v), o.y], [X(v), o.y - 0.1]], color: axc, lw: 0.6, part: 'axis' });
      out.push({ k: 'text', p: [X(v), o.y - 0.15], text: numLabel(v), anchor: 'north', ...t, part: 'nums' });
    });
    if (o.axisLabel) out.push({ k: 'text', p: [o.x + o.width / 2, o.y - 0.25 - fontCm(o.fontSize) * 1.2], text: o.axisLabel, anchor: 'north', ...t, part: 'title' });
    o.boxes.forEach((d, i) => {
      const [mn, q1, md, q3, mx] = BOX_KEYS.map((k) => fin(d[k]));
      if (![mn, q1, md, q3, mx].every((v) => v != null)) return;
      const y = yc(i), h = o.boxHeight / 2, st = { color: o.color, lw: o.lw, part: `box${i}` };
      out.push({ k: 'path', pts: [[X(q1), y - h], [X(q3), y - h], [X(q3), y + h], [X(q1), y + h]], closed: true, ...st, fill: d.fill || o.fill, fillOpacity: d.fill ? (o.fillOpacity > 0 ? o.fillOpacity : 0.7) : o.fillOpacity, fillable: true });
      out.push({ k: 'path', pts: [[X(md), y - h], [X(md), y + h]], ...st });
      out.push({ k: 'path', pts: [[X(mn), y], [X(q1), y]], ...st }, { k: 'path', pts: [[X(q3), y], [X(mx), y]], ...st });
      out.push({ k: 'path', pts: [[X(mn), y - h * 0.6], [X(mn), y + h * 0.6]], ...st }, { k: 'path', pts: [[X(mx), y - h * 0.6], [X(mx), y + h * 0.6]], ...st });
      if (d.name) out.push({ k: 'text', p: [o.x - 0.2, y], text: d.name, anchor: 'east', ...t, part: `name${i}` });
    });
    return out;
  },
  // drag any of the five values along the scale
  handles(o) {
    const { X, yc } = boxFrame(o);
    const unit = dragUnit(o.boxes.flatMap((b) => BOX_KEYS.map((k) => b[k])), o.axisMax - o.axisMin);
    // ends of the scale: drag to change its range (the scale stays the same size per unit)
    const ux = o.width / (o.axisMax - o.axisMin), fit = (v, m) => (m?.shift ? Math.round(v * 100) / 100 : Math.round(v / o.axisStep) * o.axisStep);
    const hs = [
      { p: [o.x, o.y], free: true, set: (o2, p, m) => { const v = Math.min(fit(o.axisMin + (p[0] - o.x) / ux, m), o.axisMax - o.axisStep); o2.x = +(o.x + (v - o.axisMin) * ux).toFixed(4); o2.width = +((o.axisMax - v) * ux).toFixed(4); o2.axisMin = v; } },
      { p: [o.x + o.width, o.y], free: true, set: (o2, p, m) => { const v = Math.max(fit(o.axisMin + (p[0] - o.x) / ux, m), o.axisMin + o.axisStep); o2.width = +((v - o.axisMin) * ux).toFixed(4); o2.axisMax = v; } },
    ];
    // move each box plot up or down
    o.boxes.forEach((b, i) => {
      if (fin(b.max) == null) return;
      hs.push({ p: [X(b.max) + 0.45, yc(i)], free: true, set: (o2, p, m) => { o2.boxes[i].yPos = Math.max(0.3, m?.shift ? Math.round((p[1] - o.y) * 100) / 100 : Math.round((p[1] - o.y) * 4) / 4); } });
    });
    o.boxes.forEach((b, i) => BOX_KEYS.forEach((k, j) => {
      if (fin(b[k]) == null) return;
      hs.push({
        p: [X(b[k]), yc(i) + (j === 2 ? o.boxHeight / 2 : 0)], free: true, data: true,
        set: (o2, [x]) => {
          let v = snapTo(o.axisMin + ((x - o.x) / o.width) * (o.axisMax - o.axisMin), unit);
          const lo = j > 0 ? fin(b[BOX_KEYS[j - 1]]) : -Infinity, hi = j < 4 ? fin(b[BOX_KEYS[j + 1]]) : Infinity;
          v = Math.max(lo ?? -Infinity, Math.min(hi ?? Infinity, v));
          o2.boxes[i][k] = v;
        },
      });
    }));
    return hs;
  },
});

// ------------------------------------------------------------------ SCATTER / LINE GRAPH
function xyMigrate(o) {
  if (!o.pts) o.pts = parsePairs(o.points ?? '').map(([x, y]) => ({ x, y }));
  delete o.points;
}
function xyFrame(o) {
  const P = o.pts.filter((p) => fin(p.x) != null && fin(p.y) != null);
  const xs = P.map((p) => +p.x), ys = P.map((p) => +p.y);
  const xr = range(o.xmin, o.xmax, o.xstep, xs.length ? [Math.min(...xs), Math.max(...xs)] : [0, 10], !!o.fromZero);
  const yr = range(o.ymin, o.ymax, o.ystep, ys.length ? [Math.min(...ys), Math.max(...ys)] : [0, 10], !!o.fromZero);
  const toW = (x, y) => [o.x + ((x - xr.min) / (xr.max - xr.min)) * o.width, o.y + ((y - yr.min) / (yr.max - yr.min)) * o.height];
  return { P, xs, ys, xr, yr, toW };
}
function xyRender(o, line) {
  const out = [], F = xyFrame(o);
  cartesian(o, F.xr, F.yr, out);
  const W = F.P.map((p) => F.toW(+p.x, +p.y));
  const st = { color: o.color, lw: o.lw, dash: o.dash, part: 'line' };
  if (line && W.length > 1) out.push({ k: 'path', pts: o.smooth ? catmullRom(W, 16) : W, ...st, arrowable: true });
  if (!line && o.bestFit && F.P.length > 1) {
    const { xs, ys, xr, yr } = F, n = xs.length, mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n;
    const sxy = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0), sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
    const m = sxx ? sxy / sxx : 0, c = my - m * mx;
    let x0 = xr.min, x1 = xr.max;
    const yAt = (x) => m * x + c, xAt = (y) => (y - c) / m;
    if (m) { const xa = xAt(yr.min), xb = xAt(yr.max); x0 = Math.max(x0, Math.min(xa, xb)); x1 = Math.min(x1, Math.max(xa, xb)); }
    if (x1 > x0) out.push({ k: 'path', pts: [F.toW(x0, yAt(x0)), F.toW(x1, yAt(x1))], color: o.fitColour, lw: 1, dash: 'dashed', part: 'fit' });
  }
  if (o.marker !== 'none') {
    W.forEach((p) => {
      if (o.marker === 'cross') {
        const s = 0.08;
        out.push({ k: 'path', pts: [[p[0] - s, p[1] - s], [p[0] + s, p[1] + s]], color: o.markerColour, lw: 0.8, part: 'markers' }, { k: 'path', pts: [[p[0] - s, p[1] + s], [p[0] + s, p[1] - s]], color: o.markerColour, lw: 0.8, part: 'markers' });
      } else out.push({ k: 'dot', p, r: 1.8, color: o.markerColour, part: 'markers' });
    });
  }
  return out;
}
/** Each plotted point can be joined to with the line tool etc. (pt0, pt1 …) */
function xyPoints(o) {
  const F = xyFrame(o), out = {};
  o.pts.forEach((p, i) => { if (fin(p.x) != null && fin(p.y) != null) out[`pt${i}`] = F.toW(+p.x, +p.y); });
  return out;
}
function xyHandles(o) {
  const F = xyFrame(o);
  const ux = dragUnit(F.xs, F.xr.max - F.xr.min), uy = dragUnit(F.ys, F.yr.max - F.yr.min);
  return [...cornerHandles(o, F.xr, F.yr), ...o.pts.map((p, i) => (fin(p.x) == null || fin(p.y) == null ? null : {
    p: F.toW(+p.x, +p.y), free: true, data: true,
    set: (o2, [x, y]) => {
      o2.pts[i].x = snapTo(F.xr.min + ((x - o.x) / o.width) * (F.xr.max - F.xr.min), ux);
      o2.pts[i].y = snapTo(F.yr.min + ((y - o.y) / o.height) * (F.yr.max - F.yr.min), uy);
    },
  })).filter(Boolean)];
}
const pointsTable = {
  type: 'table', key: 'pts', label: 'Points', addLabel: '+ Add point', min: 1,
  newRow: (x) => { const l = x.pts[x.pts.length - 1]; return l ? { x: (+l.x || 0) + 1, y: +l.y || 0 } : { x: 0, y: 0 }; },
  columns: [{ key: 'x', label: 'x', type: 'number' }, { key: 'y', label: 'y', type: 'number' }],
};
const xyFields = (line) => [
  pointsTable,
  ...(line ? [{ key: 'smooth', label: 'Smooth curve (e.g. cumulative frequency)', type: 'toggle' }] : [{ key: 'bestFit', label: 'Line of best fit', type: 'toggle' }, { key: 'fitColour', label: 'Best-fit colour', type: 'color', show: (o) => o.bestFit }]),
  { key: 'marker', label: 'Markers', type: 'segmented', options: [['cross', '×'], ['dot', '●'], ['none', 'None']] },
  { key: 'markerColour', label: 'Marker colour', type: 'color' },
  ...(line ? [{ key: 'lw', label: 'Line thickness (pt)', type: 'slider', min: 0.2, max: 3, step: 0.1 }] : []),
  { key: 'fromZero', label: 'Axes start at 0 (when automatic)', type: 'toggle' },
  ...axisFields(),
];

registerType({
  type: 'scatter', label: 'Scatter graph',
  defaults: (a) => chartDefaults(a, {
    pts: [[1, 2], [2, 3], [3, 5], [4, 4], [5, 6], [6, 7], [7, 7], [8, 9]].map(([x, y]) => ({ x, y })), bestFit: false, fitColour: '#c0392b', marker: 'cross', ...outlineDefault('markerColour'), fromZero: true,
    xLabel: 'x-axis title', yLabel: 'y-axis title', xmin: '0', ymin: '0',
  }),
  migrate: xyMigrate,
  fields: xyFields(false),
  render: (o) => xyRender(o, false),
  handles: xyHandles,
  points: xyPoints,
});

registerType({
  type: 'linegraph', label: 'Line graph',
  defaults: (a) => chartDefaults(a, {
    pts: [[0, 0], [1, 2], [2, 3], [3, 5], [4, 6]].map(([x, y]) => ({ x, y })), smooth: false, marker: 'cross', ...outlineDefault('markerColour'), fromZero: true,
    color: '#1f5fbf', lw: 1, dash: 'solid', grid: 'major', xLabel: 'x-axis title', yLabel: 'y-axis title',
  }),
  migrate: xyMigrate,
  fields: xyFields(true),
  render: (o) => xyRender(o, true),
  handles: xyHandles,
  points: xyPoints,
});


// ------------------------------------------------------------------ FREQUENCY TREE
// GCSE frequency tree: a total box splits into groups, and each group splits again. A blank cell = an empty box.
const blankStr = (v) => (v == null ? '' : String(v).trim());
function ftreeLayout(o) {
  const n1 = Math.max(1, o.first.length), n2 = Math.max(1, o.second.length), N = n1 * n2;
  const bw = o.boxW, x1 = o.x + bw + o.len, x2 = x1 + bw + o.len;
  const leafY = (i, j) => o.y + ((N - 1) / 2 - (i * n2 + j)) * o.leafGap;
  const y1 = (i) => (leafY(i, 0) + leafY(i, n2 - 1)) / 2;
  return { n1, n2, N, x1, x2, leafY, y1 };
}
registerType({
  type: 'freqtree', label: 'Frequency tree',
  defaults: (a) => ({
    x: at(a)[0] - 3.5, y: at(a)[1], total: '100',
    first: [{ name: 'Group A', value: '' }, { name: 'Group B', value: '' }],
    second: [{ name: 'Yes', v: ['', ''] }, { name: 'No', v: ['', ''] }],
    boxW: 1.2, boxH: 0.65, len: 2.4, leafGap: 1.1, nameSecond: 'all', fill: '#ffffff', fillOpacity: 0,
    ...strokeDefaults, ...textDefaults, fontSize: 'small', lw: 0.6,
  }),
  migrate(o) {
    o.first ??= []; o.second ??= [];
    o.second.forEach((r) => { r.v = Array.from({ length: o.first.length }, (_, i) => r.v?.[i] ?? ''); });
  },
  fields: (o) => [
    { key: 'total', label: 'Total (blank = empty box)', type: 'text' },
    {
      type: 'table', key: 'first', label: 'First split', addLabel: '+ Add group', min: 1,
      newRow: (x) => { x.second.forEach((r) => r.v.push('')); return { name: `Group ${String.fromCharCode(65 + x.first.length)}`, value: '' }; },
      columns: [{ key: 'name', label: 'Branch label', type: 'text' }, { key: 'value', label: 'Number', type: 'text' }],
    },
    {
      type: 'table', key: 'second', label: 'Second split', addLabel: '+ Add outcome', min: 1,
      newRow: (x) => ({ name: `Outcome ${x.second.length + 1}`, v: x.first.map(() => '') }),
      columns: [{ key: 'name', label: 'Branch label', type: 'text' }, ...o.first.map((g, i) => ({ key: `v.${i}`, label: `${g.name || `Group ${i + 1}`}`, type: 'text' }))],
    },
    { type: 'button', label: 'Fill in the totals from the last column', action: (x) => {
      const nums = x.second.map((r) => r.v.map((v) => (blankStr(v) === '' || !isFinite(+v) ? null : +v)));
      x.first.forEach((g, i) => { const col = nums.map((r) => r[i]); if (col.every((v) => v != null)) g.value = String(col.reduce((a, b) => a + b, 0)); });
      const f = x.first.map((g) => (blankStr(g.value) === '' || !isFinite(+g.value) ? null : +g.value));
      if (f.every((v) => v != null)) x.total = String(f.reduce((a, b) => a + b, 0));
    } },
    { key: 'nameSecond', label: 'Second-split labels', type: 'segmented', options: [['all', 'On every branch'], ['first', 'Top group only'], ['none', 'None']] },
    { type: 'row', label: 'Boxes (cm)', fields: [{ key: 'boxW', label: 'Width', type: 'number', step: 0.1, min: 0.4 }, { key: 'boxH', label: 'Height', type: 'number', step: 0.05, min: 0.3 }] },
    { type: 'row', label: 'Spacing (cm)', fields: [{ key: 'len', label: 'Branch length', type: 'number', step: 0.1, min: 0.3 }, { key: 'leafGap', label: 'Vertical gap', type: 'number', step: 0.05, min: 0.5 }] },
    { key: 'fill', label: 'Box fill', type: 'color' },
    { key: 'fillOpacity', label: 'Box fill opacity (0 = none)', type: 'range', min: 0, max: 1, step: 0.05 },
  ],
  help: 'Leave a number blank to give pupils an empty box to fill in.',
  render(o) {
    const out = [], t = T(o), st = { color: o.color, lw: o.lw, dash: o.dash }, L = ftreeLayout(o), bw = o.boxW, bh = o.boxH;
    const box = (c, val, part, vpart) => {
      out.push({ k: 'path', pts: [[c[0] - bw / 2, c[1] - bh / 2], [c[0] + bw / 2, c[1] - bh / 2], [c[0] + bw / 2, c[1] + bh / 2], [c[0] - bw / 2, c[1] + bh / 2]], closed: true, ...st, fill: o.fill, fillOpacity: o.fillOpacity, fillable: true, part });
      if (blankStr(val) !== '') out.push({ k: 'text', p: c, text: String(val), ...t, part: vpart });
    };
    const branch = (a, b, name, part, npart) => {
      const from = [a[0] + bw / 2, a[1]], to = [b[0] - bw / 2, b[1]];
      out.push({ k: 'path', pts: [from, to], ...st, arrowable: true, part });
      if (!name) return;
      const d = norm(vsub(to, from)), n = [-d[1], d[0]], m = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
      const side = to[1] < from[1] - 1e-6 ? -1 : 1; // label sits on the outside of the branch
      out.push({ k: 'text', p: labelOffset(m, [n[0] * side, n[1] * side], name, o.fontSize, 0.08), text: name, ...t, part: npart });
    };
    const root = [o.x, o.y];
    box(root, o.total, 'box0', 'val0');
    o.first.forEach((g, i) => {
      const c1 = [L.x1, L.y1(i)];
      branch(root, c1, g.name, `br${i}`, `nm${i}`);
      box(c1, g.value, `box${i + 1}`, `val${i + 1}`);
      o.second.forEach((r, j) => {
        const c2 = [L.x2, L.leafY(i, j)];
        const showName = o.nameSecond === 'all' || (o.nameSecond === 'first' && i === 0);
        branch(c1, c2, showName ? r.name : '', `br${i}-${j}`, `nm${i}-${j}`);
        box(c2, r.v?.[i], `box${i + 1}-${j}`, `val${i + 1}-${j}`);
      });
    });
    return out;
  },
  handles(o) {
    const L = ftreeLayout(o), hs = [];
    // first group's box: across = branch length, up/down = vertical spacing
    const k = (L.N - 1) / 2 - (L.n2 - 1) / 2;
    hs.push({ p: [L.x1, L.y1(0)], free: true, data: true, set: (o2, p, m) => {
      const r = m?.shift ? 100 : 10;
      o2.len = Math.max(0.3, Math.round((p[0] - o.x - o.boxW) * r) / r);
      if (k > 0.01) o2.leafGap = Math.max(0.5, Math.round(((p[1] - o.y) / k) * (m?.shift ? 100 : 20)) / (m?.shift ? 100 : 20));
    } });
    // corner of the total box: box size
    hs.push({ p: [o.x + o.boxW / 2, o.y + o.boxH / 2], free: true, set: (o2, p) => {
      o2.boxW = Math.max(0.4, Math.round((p[0] - o.x) * 2 * 20) / 20); o2.boxH = Math.max(0.3, Math.round((p[1] - o.y) * 2 * 20) / 20);
    } });
    return hs;
  },
});

// ------------------------------------------------------------------ STEM AND LEAF
const STEM_UNITS = [['10', 'Tens (32 → 3 | 2)'], ['1', 'Units (3.2 → 3 | 2)'], ['100', 'Hundreds (320 → 3 | 2)']];
function stemData(o) {
  const unit = +o.stemUnit || 10, lu = unit / 10;
  const split = (str) => parseNums(str ?? '').filter((v) => isFinite(v) && v >= 0).map((v) => { const n = Math.round(v / lu); return [Math.floor(n / 10), n % 10]; });
  const A = split(o.values), B = o.twoSided ? split(o.values2) : [];
  const all = [...A, ...B];
  if (!all.length) return { stems: [], rowsR: [], rowsL: [], lu };
  let lo = Math.min(...all.map((d) => d[0])), hi = Math.max(...all.map((d) => d[0]));
  if (fin(o.stemMin) != null) lo = Math.min(lo, +o.stemMin);
  if (fin(o.stemMax) != null) hi = Math.max(hi, +o.stemMax);
  if (hi - lo > 60) hi = lo + 60;
  const stems = []; for (let s = lo; s <= hi; s++) stems.push(s);
  const rows = (D) => stems.map((s) => { const l = D.filter((d) => d[0] === s).map((d) => d[1]); return o.sorted ? l.sort((a, b) => a - b) : l; });
  return { stems, rowsR: rows(A), rowsL: rows(B), lu, first: A[0] || B[0], firstR: A[0], firstL: B[0] };
}
function stemLayout(o, D) {
  const digits = Math.max(1, ...D.stems.map((s) => String(s).length));
  const stemW = 0.35 + digits * 0.2;
  const xs = o.x, xl = o.x + stemW; // the stem column sits between xs and xl
  const leafX = (k) => xl + 0.3 + k * o.cellW, leafXL = (k) => xs - 0.3 - k * o.cellW;
  const bottom = o.y - D.stems.length * o.rowH;
  const maxR = Math.max(1, ...D.rowsR.map((r) => r.length)), maxL = Math.max(1, ...D.rowsL.map((r) => r.length));
  return { stemW, xs, xl, leafX, leafXL, bottom, maxR, maxL };
}
registerType({
  type: 'stemleaf', label: 'Stem and leaf', dataFirst: true,
  defaults: (a) => ({
    x: at(a)[0] - 1, y: at(a)[1] + 2, values: '12, 15, 18, 21, 23, 23, 27, 29, 31, 34, 34, 36, 38, 40, 42, 45',
    values2: '', twoSided: false, stemUnit: '10', sorted: true, hideLeaves: false, showKey: true, keyText: '', headL: '', headR: '',
    stemMin: '', stemMax: '', cellW: 0.42, rowH: 0.6, ...strokeDefaults, ...textDefaults, lw: 0.6,
  }),
  fields: (o) => [
    { key: 'values', label: o.twoSided ? 'Right-hand data (comma separated)' : 'Data (comma separated)', type: 'textarea' },
    { key: 'twoSided', label: 'Back-to-back (two sets of data)', type: 'toggle' },
    { key: 'values2', label: 'Left-hand data (comma separated)', type: 'textarea', show: (x) => x.twoSided },
    { type: 'row', label: 'Headings', show: (x) => x.twoSided, fields: [{ key: 'headL', label: 'Left', type: 'text' }, { key: 'headR', label: 'Right', type: 'text' }] },
    { key: 'stemUnit', label: 'The stem is the', type: 'select', options: STEM_UNITS },
    { key: 'sorted', label: 'Put the leaves in order', type: 'toggle' },
    { key: 'hideLeaves', label: 'Leave the leaves blank (for pupils)', type: 'toggle' },
    { type: 'row', label: 'Extra stems (blank = fit the data)', fields: [{ key: 'stemMin', label: 'First stem', type: 'text' }, { key: 'stemMax', label: 'Last stem', type: 'text' }] },
    { key: 'showKey', label: 'Show the key', type: 'toggle' },
    { key: 'keyText', label: 'Key (blank = automatic)', type: 'text', show: (x) => x.showKey },
    { type: 'row', label: 'Spacing (cm)', fields: [{ key: 'cellW', label: 'Leaf gap', type: 'number', step: 0.05, min: 0.2 }, { key: 'rowH', label: 'Row height', type: 'number', step: 0.05, min: 0.3 }] },
  ],
  render(o) {
    const out = [], t = T(o), D = stemData(o), L = stemLayout(o, D), st = { color: o.color, lw: o.lw, dash: o.dash };
    if (!D.stems.length) return [{ k: 'text', p: [o.x, o.y], text: 'Enter some data', ...t, part: 'stems' }];
    const rowY = (r) => o.y - (r + 0.5) * o.rowH;
    out.push({ k: 'path', pts: [[L.xl, o.y], [L.xl, L.bottom]], ...st, part: 'line' });
    if (o.twoSided) out.push({ k: 'path', pts: [[L.xs, o.y], [L.xs, L.bottom]], ...st, part: 'line' });
    D.stems.forEach((s, r) => {
      out.push({ k: 'text', p: o.twoSided ? [(L.xs + L.xl) / 2, rowY(r)] : [L.xl - 0.15, rowY(r)], text: String(s), anchor: o.twoSided ? 'center' : 'east', ...t, part: 'stems' });
      if (o.hideLeaves) return;
      D.rowsR[r].forEach((l, k) => out.push({ k: 'text', p: [L.leafX(k), rowY(r)], text: String(l), ...t, part: 'leaves' }));
      if (o.twoSided) D.rowsL[r].forEach((l, k) => out.push({ k: 'text', p: [L.leafXL(k), rowY(r)], text: String(l), ...t, part: 'leavesL' }));
    });
    if (o.twoSided) {
      if (o.headL) out.push({ k: 'text', p: [L.xs - 0.3, o.y + 0.1], text: o.headL, anchor: 'south east', ...t, part: 'headL' });
      if (o.headR) out.push({ k: 'text', p: [L.xl + 0.3, o.y + 0.1], text: o.headR, anchor: 'south west', ...t, part: 'headR' });
    }
    if (o.showKey) {
      let key = o.keyText;
      if (!key && D.first) {
        const val = ([s, l]) => fmtNum((s * 10 + l) * D.lu, 4);
        const R = D.firstR, Lf = D.firstL;
        if (!o.twoSided || !Lf) key = `Key: ${D.first[0]} | ${D.first[1]} means ${val(D.first)}`;
        else key = `Key: ${Lf[1]} | ${Lf[0]} means ${val(Lf)}${o.headL ? ` (${o.headL})` : ''},  ${R ? `${R[0]} | ${R[1]} means ${val(R)}${o.headR ? ` (${o.headR})` : ''}` : ''}`;
      }
      if (key) out.push({ k: 'text', p: [o.twoSided ? L.leafXL(L.maxL - 1) - o.cellW / 2 : L.xs, L.bottom - 0.25], text: key.replace(/\|/g, '$|$').replace(/\$\$\|\$\$/g, '$|$'), anchor: 'north west', ...t, part: 'key' });
    }
    return out;
  },
  // bottom-right corner: leaf gap (across) and row height (down)
  handles(o) {
    const D = stemData(o), L = stemLayout(o, D);
    if (!D.stems.length) return [];
    return [{ p: [L.leafX(L.maxR - 1) + o.cellW / 2, L.bottom], free: true, set: (o2, p, m) => {
      const r = m?.shift ? 100 : 20;
      o2.cellW = Math.max(0.2, Math.round(((p[0] - L.xl - 0.3 + o.cellW / 2) / L.maxR) * r) / r);
      o2.rowH = Math.max(0.3, Math.round(((o.y - p[1]) / D.stems.length) * r) / r);
    } }];
  },
});

// ------------------------------------------------------------------ MODULE
const HIST = { boundaries: '0, 10, 20, 40, 60, 100', frequencies: '8, 14, 22, 12, 6', xLabel: 'Time, $t$ (minutes)' };
const PIE = { labels: 'Bus, Car, Walk, Cycle', values: '12, 8, 6, 4' };
// templates are written with the compact text format and converted by migrate()
const T0 = (type, props) => [{ type, props: { ...props, ...(type === 'barchart' ? { rows: undefined } : {}), ...(type === 'histogram' ? { classes: undefined } : {}), ...(type === 'piechart' ? { slices: undefined } : {}), ...(type === 'boxplot' ? { boxes: undefined } : {}), ...(type === 'scatter' || type === 'linegraph' ? { pts: undefined } : {}) } }];
function frameTool(label, icon, type) {
  return {
    label, icon, steps: ['place', 'place'], hint: ['Click (or drag from) the bottom-left corner of the chart', 'Click the top-right corner'],
    make: ([a, b], api) => {
      const w = Math.abs(b.w[0] - a.w[0]), h = Math.abs(b.w[1] - a.w[1]);
      if (w < 1 || h < 1) return null;
      const o = api.create(type, { x: Math.min(a.w[0], b.w[0]), y: Math.min(a.w[1], b.w[1]), width: w, height: h });
      // keep roughly the size you dragged, but make each step a whole number of centimetres (on the dots)
      const F = { barchart: () => ({ xr: null, yr: barFrame(o).yr }), histogram: () => histFrame(o), scatter: () => xyFrame(o), linegraph: () => xyFrame(o) }[type]?.();
      if (F) fitUnits(o, F.xr, F.yr, { keep: true });
      return o;
    },
  };
}

registerModule({
  id: 'charts', name: 'Charts', icon: '📊',
  tools: [
    frameTool('Bar chart', '▥', 'barchart'),
    frameTool('Histogram', '▙', 'histogram'),
    {
      label: 'Pie chart', icon: '◕', steps: ['place', 'place'], hint: ['Click the centre of the pie chart', 'Click to set the radius'],
      make: ([c, e], api) => { const r = Math.round(Math.hypot(e.w[0] - c.w[0], e.w[1] - c.w[1]) * 10) / 10; return r > 0.3 ? api.create('piechart', { x: c.w[0], y: c.w[1], r }) : null; },
    },
    {
      label: 'Box plot', icon: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12H7M17 12H22M2 8.5V15.5M22 8.5V15.5M11 7V17"/><rect x="7" y="7" width="10" height="10" rx=".5"/></svg>', steps: ['place', 'place'], hint: ['Click the left end of the scale', 'Click the right end of the scale'],
      make: ([a, b], api) => { const w = Math.abs(b.w[0] - a.w[0]); return w > 1 ? api.create('boxplot', { x: Math.min(a.w[0], b.w[0]), y: a.w[1], width: w }) : null; },
    },
    frameTool('Scatter graph', '⁘', 'scatter'),
    frameTool('Line graph', '⟋', 'linegraph'),
    { label: 'Frequency tree', icon: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="1.5" y="10" width="4.5" height="4" rx=".6"/><rect x="9.5" y="4" width="4.5" height="4" rx=".6"/><rect x="9.5" y="16" width="4.5" height="4" rx=".6"/><rect x="18" y="1.5" width="4.5" height="3" rx=".5"/><rect x="18" y="7.5" width="4.5" height="3" rx=".5"/><rect x="18" y="13.5" width="4.5" height="3" rx=".5"/><rect x="18" y="19.5" width="4.5" height="3" rx=".5"/><path d="M6 12L9.5 6M6 12L9.5 18M14 6L18 3M14 6L18 9M14 18L18 15M14 18L18 21"/></svg>', steps: ['place'], hint: ['Click where the total box goes'], make: ([a], api) => api.create('freqtree', { x: a.w[0], y: a.w[1] }) },
    { label: 'Stem and leaf', icon: '┆', steps: ['place'], hint: ['Click where the top of the stem goes'], make: ([a], api) => api.create('stemleaf', { x: a.w[0], y: a.w[1] }) },
  ],
  templates: [
    { name: 'Bar chart', build: () => T0('barchart', { categories: 'Mon, Tue, Wed, Thu, Fri', data: 'Sales: 12, 18, 9, 15, 21', xLabel: 'Day', yLabel: 'Number of sales' }) },
    { name: 'Dual bar chart', build: () => T0('barchart', { categories: 'Maths, English, Science, Art', data: 'Year 10: 25, 18, 22, 10\nYear 11: 30, 15, 26, 8', xLabel: 'Subject', yLabel: 'Number of students' }) },
    { name: 'Composite bar chart', build: () => T0('barchart', { categories: 'Class A, Class B, Class C', data: 'Walk: 8, 12, 6\nBus: 10, 6, 12\nCar: 7, 9, 10', mode: 'stacked', xLabel: 'Class', yLabel: 'Number of students', barWidth: 0.5 }) },
    { name: 'Histogram (unequal widths)', build: () => T0('histogram', HIST) },
    { name: 'Complete the histogram', build: () => T0('histogram', { ...HIST, hide: '4, 5' }) },
    { name: 'Pie chart', build: () => T0('piechart', PIE) },
    { name: 'Complete the pie chart', build: () => T0('piechart', { ...PIE, mono: true, hide: '3, 4' }) },
    { name: 'Comparative box plots', build: () => T0('boxplot', { data: 'Boys: 12, 18, 24, 30, 42\nGirls: 15, 20, 22, 27, 35', axisMin: 10, axisMax: 45, axisStep: 5, axisLabel: 'Time (seconds)', grid: 'minor' }) },
    { name: 'Scatter graph + best fit', build: () => T0('scatter', { points: '2, 35\n3, 42\n4, 48\n5, 50\n6, 61\n7, 64\n8, 70\n9, 78', xLabel: 'Hours of revision', yLabel: 'Test score (%)', xmin: '', ymin: '', bestFit: true, grid: 'minor' }) },
    { name: 'Cumulative frequency curve', build: () => T0('linegraph', { points: '0, 0\n10, 6\n20, 18\n30, 38\n40, 52\n50, 58\n60, 60', smooth: true, grid: 'minor', xLabel: 'Time (minutes)', yLabel: 'Cumulative frequency' }) },
    { name: 'Frequency polygon', build: () => T0('linegraph', { points: '5, 4\n15, 9\n25, 14\n35, 7\n45, 3', smooth: false, xLabel: 'Mass (g)', yLabel: 'Frequency', ystep: '2' }) },
    { name: 'Blank bar chart', build: () => [{ type: 'barchart', props: {} }] },
    { name: 'Frequency tree', build: () => [{ type: 'freqtree', props: { total: '120', first: [{ name: 'Boys', value: '50' }, { name: 'Girls', value: '70' }], second: [{ name: 'Walk', v: ['18', '31'] }, { name: 'Bus', v: ['32', '39'] }] } }] },
    { name: 'Complete the frequency tree', build: () => [{ type: 'freqtree', props: { total: '80', first: [{ name: 'Passed', value: '' }, { name: 'Failed', value: '24' }], second: [{ name: 'Revised', v: ['41', ''] }, { name: 'Did not revise', v: ['', '19'] }] } }] },
    { name: 'Stem and leaf', build: () => [{ type: 'stemleaf', props: {} }] },
    { name: 'Back-to-back stem and leaf', build: () => [{ type: 'stemleaf', props: { twoSided: true, values: '11, 14, 22, 25, 25, 28, 31, 33, 36, 40', values2: '9, 13, 15, 18, 21, 24, 26, 30, 32, 38', headL: 'Year 7', headR: 'Year 8' } }] },
    { name: 'Time series', build: () => T0('linegraph', { points: '1, 120\n2, 135\n3, 128\n4, 150\n5, 162\n6, 158\n7, 171\n8, 180', smooth: false, fromZero: false, grid: 'major', xLabel: 'Quarter', yLabel: 'Sales (£000)', marker: 'dot' }) },
  ],
});

// ------------------------------------------------------------------ parts
const CHART_PARTS = { area: 'Chart', axes: 'Axes', grid: 'Grid lines', minorgrid: 'Minor grid lines', xnums: 'x-axis numbers', ynums: 'y-axis numbers', xtitle: 'x-axis title', ytitle: 'y-axis title', legend: 'Key', fit: 'Line of best fit', markers: 'Points', line: 'Line', axis: 'Scale', nums: 'Scale numbers', title: 'Scale title', outline: 'Outline', centre: 'Centre' };
const chartName = (o, p) => {
  if (CHART_PARTS[p]) return CHART_PARTS[p];
  let m;
  if ((m = /^bar(\d+)-(\d+)$/.exec(p))) return `Bar: ${o.rows?.[+m[2]]?.label || +m[2] + 1}${o.series?.length > 1 ? ` (${o.series[+m[1]]})` : ''}`;
  if ((m = /^bar(\d+)$/.exec(p))) return `Bar ${+m[1] + 1}`;
  if ((m = /^cat(\d+)$/.exec(p))) return `Category label ${+m[1] + 1}`;
  if ((m = /^sector(\d+)$/.exec(p))) return `Sector: ${o.slices?.[+m[1]]?.label || +m[1] + 1}`;
  if ((m = /^plabel(\d+)$/.exec(p))) return `Label: ${o.slices?.[+m[1]]?.label || +m[1] + 1}`;
  if ((m = /^pangle(\d+)$/.exec(p))) return `Angle: ${o.slices?.[+m[1]]?.label || +m[1] + 1}`;
  if ((m = /^palabel(\d+)$/.exec(p))) return `Angle label: ${o.slices?.[+m[1]]?.label || +m[1] + 1}`;
  if ((m = /^box(\d+)$/.exec(p))) return `Box plot: ${o.boxes?.[+m[1]]?.name || +m[1] + 1}`;
  if ((m = /^name(\d+)$/.exec(p))) return `Name ${+m[1] + 1}`;
  if ((m = /^freq(\d+)$/.exec(p))) return `Frequency ${+m[1] + 1}`;
  return p;
};
const titleKeys = (o, p) => {
  let m;
  if ((m = /^cat(\d+)$/.exec(p))) return `rows.${m[1]}.label`;
  if ((m = /^name(\d+)$/.exec(p))) return `boxes.${m[1]}.name`;
  return { xtitle: 'xLabel', ytitle: 'yLabel', title: 'axisLabel' }[p] ?? null;
};
for (const t of ['barchart', 'histogram', 'piechart', 'boxplot', 'scatter', 'linegraph']) Object.assign(TYPES[t], { partName: chartName, textKey: titleKeys });
// new charts: one axis step = whole centimetres, so the grid lines sit on the canvas dots
TYPES.barchart.unitSize = (o) => { o.width = Math.max(2, Math.round(o.rows.length * 2)); fitUnits(o, null, barFrame(o).yr); };
TYPES.histogram.unitSize = (o) => { const F = histFrame(o); fitUnits(o, F.xr, F.yr); };
TYPES.scatter.unitSize = (o) => { const F = xyFrame(o); fitUnits(o, F.xr, F.yr); };
TYPES.linegraph.unitSize = TYPES.scatter.unitSize;
TYPES.boxplot.unitSize = (o) => { const n = Math.round((o.axisMax - o.axisMin) / o.axisStep); o.width = +(((o.axisMax - o.axisMin) / o.axisStep) * cmPerStep(n)).toFixed(4); o.x = Math.round(o.x); o.y = Math.round(o.y); };
for (const t of ['piechart', 'freqtree', 'stemleaf']) TYPES[t].unitSize = (o) => { o.x = Math.round(o.x); o.y = Math.round(o.y); };

const FT_PARTS = (o, p) => {
  let m;
  if (p === 'box0') return 'Total box';
  if (p === 'val0') return 'Total';
  if ((m = /^box(\d+)$/.exec(p))) return `Box: ${o.first?.[+m[1] - 1]?.name || m[1]}`;
  if ((m = /^val(\d+)$/.exec(p))) return `Number: ${o.first?.[+m[1] - 1]?.name || m[1]}`;
  if ((m = /^box(\d+)-(\d+)$/.exec(p))) return `Box: ${o.first?.[+m[1] - 1]?.name || m[1]}, ${o.second?.[+m[2]]?.name || +m[2] + 1}`;
  if ((m = /^val(\d+)-(\d+)$/.exec(p))) return `Number: ${o.first?.[+m[1] - 1]?.name || m[1]}, ${o.second?.[+m[2]]?.name || +m[2] + 1}`;
  if ((m = /^br(\d+)$/.exec(p))) return `Branch: ${o.first?.[+m[1]]?.name || +m[1] + 1}`;
  if ((m = /^nm(\d+)$/.exec(p))) return `Branch label: ${o.first?.[+m[1]]?.name || +m[1] + 1}`;
  if ((m = /^br(\d+)-(\d+)$/.exec(p))) return `Branch: ${o.first?.[+m[1]]?.name || +m[1] + 1}, ${o.second?.[+m[2]]?.name || +m[2] + 1}`;
  if ((m = /^nm(\d+)-(\d+)$/.exec(p))) return `Branch label: ${o.second?.[+m[2]]?.name || +m[2] + 1}`;
  return p;
};
Object.assign(TYPES.freqtree, {
  partName: FT_PARTS,
  textKey: (o, p) => {
    let m;
    if (p === 'val0') return 'total';
    if ((m = /^val(\d+)$/.exec(p))) return `first.${+m[1] - 1}.value`;
    if ((m = /^val(\d+)-(\d+)$/.exec(p))) return `second.${m[2]}.v.${+m[1] - 1}`;
    if ((m = /^nm(\d+)$/.exec(p))) return `first.${m[1]}.name`;
    if ((m = /^nm(\d+)-(\d+)$/.exec(p))) return `second.${m[2]}.name`;
    return null;
  },
});
Object.assign(TYPES.stemleaf, {
  partName: (o, p) => ({ stems: 'Stems', leaves: o.twoSided ? 'Right-hand leaves' : 'Leaves', leavesL: 'Left-hand leaves', line: 'Lines', key: 'Key', headL: 'Left heading', headR: 'Right heading' }[p] || p),
  textKey: (o, p) => ({ key: 'keyText', headL: 'headL', headR: 'headR' }[p] ?? null),
});

// every chart can have a title above it
for (const t of ['barchart', 'histogram', 'piechart', 'boxplot', 'scatter', 'linegraph', 'stemleaf', 'freqtree']) addChartTitle(TYPES[t]);

// how many axis steps across / up each chart has (used when resizing, so every step stays a whole number of dots)
const nSteps = (r) => (r && r.step > 0 ? Math.max(1, Math.round((r.max - r.min) / r.step)) : null);
TYPES.barchart.stepCounts = (o) => ({ nx: null, ny: nSteps(barFrame(o).yr) });
TYPES.histogram.stepCounts = (o) => { const F = histFrame(o); return { nx: nSteps(F.xr), ny: nSteps(F.yr) }; };
TYPES.scatter.stepCounts = (o) => { const F = xyFrame(o); return { nx: nSteps(F.xr), ny: nSteps(F.yr) }; };
TYPES.linegraph.stepCounts = TYPES.scatter.stepCounts;
TYPES.boxplot.stepCounts = (o) => ({ nx: nSteps({ min: +o.axisMin, max: +o.axisMax, step: +o.axisStep }), ny: null });
