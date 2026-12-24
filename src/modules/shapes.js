// SHAPES MODULE: GeoGebra-style constructions.
// Points, segments, polygons, circles, sectors and angles store their points as slots, so an object built
// by clicking an existing point stays attached to it. Every primitive carries a `part` so sides, vertices,
// labels and angle marks can be selected and styled individually.
import { registerType, registerModule } from '../core/registry.js';
import { add, sub, mul, norm, polar, angDeg, signedArea, dist, norm360, dirDeg, mid, fmtNum } from '../core/geom.js';
import {
  strokeDefaults, fillDefaults, textDefaults, S, F, T, slot, slotHandle, shiftSlot, STYLE_DEFAULTS, mapSlot, mapAngle, FONT_OPTIONS,
  labelPrim, angleMarker, tickMarks, parallelMarks, sideLabel, midArrow, labelOffset, LABEL_POS, MARK_OPTIONS, fontCm,
} from './common.js';
import { layoutLabel } from '../core/mathjax.js';

const at = (a) => a?.at ?? [0, 0];
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const POINT_STYLES = [['dot', '●'], ['open', '○'], ['cross', '×'], ['none', 'None']];
const COUNT = (label, key) => ({ key, label, type: 'stepper', min: 0, max: 3 });

/** Next unused capital letter for point labels. */
export function nextLetter(ctx) {
  const used = new Set();
  for (const o of ctx?.objects || []) {
    if (o.type === 'point' && o.label) used.add(o.label);
    if (o.type === 'polygon') o.vertices.forEach((v) => used.add(v.label));
  }
  return [...LETTERS].find((l) => !used.has(l)) || '';
}

function pointMarker(p, style, size, color, part) {
  if (style === 'dot' || style === 'open') return [{ k: 'dot', p, r: size, color, open: style === 'open', part }];
  if (style === 'cross') {
    const s = size * 0.045;
    return [{ k: 'path', pts: [[p[0] - s, p[1] - s], [p[0] + s, p[1] + s]], color, lw: 0.8, part, fixedDash: true },
      { k: 'path', pts: [[p[0] - s, p[1] + s], [p[0] + s, p[1] - s]], color, lw: 0.8, part, fixedDash: true }];
  }
  return [];
}

// ------------------------------------------------------------------ POINT (free or midpoint)
registerType({
  type: 'point', label: 'Point',
  defaults: (a) => ({ x: at(a)[0], y: at(a)[1], mid: a?.mid ?? null, label: a?.label ?? 'P', labelPos: 'above right', style: 'dot', size: 2, color: STYLE_DEFAULTS.line, ...textDefaults }),
  fields: [
    { key: 'label', label: 'Label', type: 'text' },
    { key: 'style', label: 'Marker', type: 'segmented', options: POINT_STYLES },
    { key: 'size', label: 'Marker size', type: 'slider', min: 0.5, max: 5, step: 0.25 },
    { key: 'on', label: 'Stuck to the line / graph (drag it along)', type: 'toggle', show: (o) => !!o.on },
    { type: 'row', label: 'Position', show: (o) => !o.mid && !o.on, fields: [{ key: 'x', label: 'x', type: 'number', step: 0.1 }, { key: 'y', label: 'y', type: 'number', step: 0.1 }] },
  ],
  pos: (o, ctx) => (o.mid ? mid(ctx.pt(o.mid[0]), ctx.pt(o.mid[1])) : o.on ? ctx.pt(o) : [o.x, o.y]),
  points(o, ctx) { return { p: this.pos(o, ctx) }; },
  slotPathOf: (part, o) => (part === 'p' && !o.mid ? '' : null),
  render(o, ctx) {
    const p = this.pos(o, ctx);
    // the label first, so a label box never covers the point
    return [
      labelPrim(p, o.label, o.labelPos, T(o), 0.12, 'label'),
      ...pointMarker(p, o.style, o.size, o.color, 'point'),
      { k: 'hit', p, r: 0.12, part: 'point' },
    ];
  },
  partName: (o, part) => (part === 'label' ? `Label ${o.label}` : `Point ${o.label}`),
  partFields: (o, part) => (part === 'point'
    ? [{ key: 'style', label: 'Marker', type: 'segmented', options: POINT_STYLES }, { key: 'size', label: 'Size', type: 'slider', min: 0.5, max: 5, step: 0.25 }]
    : []),
  textKey: (o, part) => (part === 'label' ? 'label' : null),
  handles: (o) => (o.mid ? [] : [{ p: [o.x, o.y], slotPath: '' }]),
  translate: (o, dx, dy) => { if (!o.mid) { o.x += dx; o.y += dy; } },
  transform: (o, T) => { if (!o.mid) mapSlot(o, T); },
});

// ------------------------------------------------------------------ SEGMENT / VECTOR
export const END_STYLES = [['none', '—'], ['arrow', '➤'], ['dot', '●'], ['open', '○'], ['bar', '┃']];
/** Arrow heads, dots or bars at the ends of a line a→b. Returns { arrow, prims } */
export function lineEnds(a, b, start, end, color, lw, parts = ['end1', 'end2']) {
  const prims = [];
  const arrow = start === 'arrow' && end === 'arrow' ? 'both' : end === 'arrow' ? 'end' : start === 'arrow' ? 'start' : 'none';
  const d = norm(sub(b, a)), n = [-d[1], d[0]];
  [[a, start, parts[0]], [b, end, parts[1]]].forEach(([p, st, part]) => {
    if (st === 'dot' || st === 'open') prims.push({ k: 'dot', p, r: 2.2, color, open: st === 'open', part });
    if (st === 'bar') prims.push({ k: 'path', pts: [add(p, mul(n, 0.14)), add(p, mul(n, -0.14))], color, lw, part, fixedDash: true });
  });
  return { arrow, prims };
}

registerType({
  type: 'segment', label: 'Line segment',
  defaults: (a) => ({
    p1: slot(at(a)[0] - 2, at(a)[1]), p2: slot(at(a)[0] + 2, at(a)[1]),
    startStyle: a?.startStyle ?? 'none', endStyle: a?.endStyle ?? 'none', midArrow: !!a?.midArrow, extend: 0, label: a?.label ?? '', labelSide: 'left', ticks: 0, parallels: 0,
    label1: '', label2: '', ...strokeDefaults, ...textDefaults,
  }),
  migrate(o) {
    if (o.arrow && o.arrow !== 'none') {
      if (o.arrow === 'end' || o.arrow === 'both') o.endStyle = 'arrow';
      if (o.arrow === 'start' || o.arrow === 'both') o.startStyle = 'arrow';
    }
    if (o.endDots) { if (!o.startStyle || o.startStyle === 'none') o.startStyle = 'dot'; if (!o.endStyle || o.endStyle === 'none') o.endStyle = 'dot'; }
    delete o.arrow; delete o.endDots;
    o.startStyle ??= 'none'; o.endStyle ??= 'none';
  },
  fields: [
    { type: 'row', label: 'Ends', fields: [{ key: 'startStyle', label: 'Start', type: 'segmented', options: END_STYLES }, { key: 'endStyle', label: 'End', type: 'segmented', options: END_STYLES }] },
    { key: 'label', label: 'Length label', type: 'text' },
    { key: 'midArrow', label: 'Arrow in the middle (vector)', type: 'toggle' },
    COUNT('Equal-length ticks', 'ticks'), COUNT('Parallel arrows', 'parallels'),
    { key: 'extend', label: 'Extend past ends (cm)', type: 'slider', min: 0, max: 3, step: 0.1 },
    { type: 'row', label: 'End labels', fields: [{ key: 'label1', label: 'Start', type: 'text' }, { key: 'label2', label: 'End', type: 'text' }] },
  ],
  ends: (o, ctx) => [ctx.pt(o.p1), ctx.pt(o.p2)],
  points(o, ctx) { const [a, b] = this.ends(o, ctx); return { p1: a, p2: b }; },
  lines(o, ctx) { return { line: this.ends(o, ctx) }; },
  slotPathOf: (part) => ({ p1: 'p1', p2: 'p2' }[part] ?? null),
  partSlots: (o, part) => (part === 'line' ? ['p1', 'p2'] : part === 'end1' ? ['p1'] : part === 'end2' ? ['p2'] : null),
  render(o, ctx) {
    const [a, b] = this.ends(o, ctx);
    const d = norm(sub(b, a));
    const A = sub(a, mul(d, o.extend || 0)), B = add(b, mul(d, o.extend || 0));
    const st = S(o);
    const ends = lineEnds(A, B, o.startStyle, o.endStyle, o.color, o.lw);
    const out = [{ k: 'path', pts: [A, B], ...st, arrow: ends.arrow, arrowable: true, part: 'line' }, ...ends.prims];
    if (o.midArrow) out.push(midArrow(a, b, st, 'line'));
    out.push(...tickMarks(a, b, o.ticks, st, 0.12, 'line'), ...parallelMarks(a, b, o.parallels, st, 0.12, 'line'));
    out.push({ k: 'hit', p: A, r: 0.1, part: 'end1' }, { k: 'hit', p: B, r: 0.1, part: 'end2' });
    out.push(sideLabel(a, b, o.label, o.labelSide === 'right' ? -1 : 1, T(o), 0.12, 'label'));
    if (o.label1) out.push({ k: 'text', p: labelOffset(A, mul(d, -1), o.label1, o.fontSize, o.startStyle === 'arrow' ? 0.2 : 0.12), text: o.label1, ...T(o), part: 'label1' });
    if (o.label2) out.push({ k: 'text', p: labelOffset(B, d, o.label2, o.fontSize, o.endStyle === 'arrow' ? 0.2 : 0.12), text: o.label2, ...T(o), part: 'label2' });
    return out;
  },
  partName: (o, part) => ({ line: 'Line', label: 'Length label', end1: 'Start', end2: 'End', label1: 'Start label', label2: 'End label' }[part] || part),
  partFields: (o, part) => ({
    line: [{ type: 'row', label: 'Ends', fields: [{ key: 'startStyle', label: 'Start', type: 'segmented', options: END_STYLES }, { key: 'endStyle', label: 'End', type: 'segmented', options: END_STYLES }] },
      { key: 'midArrow', label: 'Arrow in the middle (vector)', type: 'toggle' }, COUNT('Equal-length ticks', 'ticks'), COUNT('Parallel arrows', 'parallels'), { key: 'label', label: 'Length label', type: 'text' }],
    end1: [{ key: 'startStyle', label: 'Start style', type: 'segmented', options: END_STYLES }, { key: 'label1', label: 'Label', type: 'text' }],
    end2: [{ key: 'endStyle', label: 'End style', type: 'segmented', options: END_STYLES }, { key: 'label2', label: 'Label', type: 'text' }],
  }[part] || []),
  textKey: (o, part) => ({ label: 'label', label1: 'label1', label2: 'label2' }[part] ?? null),
  handles: (o, ctx) => [slotHandle(o, 'p1', ctx), slotHandle(o, 'p2', ctx)],
  translate: (o, dx, dy) => { shiftSlot(o.p1, dx, dy); shiftSlot(o.p2, dx, dy); },
  transform: (o, T) => { mapSlot(o.p1, T); mapSlot(o.p2, T); },
});

// ------------------------------------------------------------------ POLYGON
function presetVertices(preset, n) {
  switch (preset) {
    case 'right': return [[0, 0], [4, 0], [0, 3]];
    case 'isosceles': return [[0, 0], [4, 0], [2, 3.5]];
    case 'rectangle': return [[0, 0], [5, 0], [5, 3], [0, 3]];
    case 'square': return [[0, 0], [3, 0], [3, 3], [0, 3]];
    case 'parallelogram': return [[0, 0], [4, 0], [5.2, 2.5], [1.2, 2.5]];
    case 'trapezium': return [[0, 0], [5.5, 0], [4, 2.5], [1.2, 2.5]];
    case 'kite': return [[0, 0], [1.5, 2.2], [0, 3.2], [-1.5, 2.2]];
    case 'rhombus': return [[0, 0], [3, 0], [4.8, 2.4], [1.8, 2.4]];
    case 'regular': return Array.from({ length: n }, (_, i) => polar([0, 0], 2, -90 - 180 / n + (360 * i) / n));
    case 'lshape': return [[0, 0], [6, 0], [6, 2], [2.5, 2], [2.5, 4.5], [0, 4.5]];
    default: return [[0, 0], [4.5, 0], [1.6, 3]];
  }
}
export const vertex = (p, i, extra = {}) => ({ x: p[0], y: p[1], label: LETTERS[i] ?? '', mark: 'none', angleLabel: '', side: '', ticks: 0, arrows: 0, ...extra });
const vName = (o, i) => o.vertices[i]?.label || `${i + 1}`;

registerType({
  type: 'polygon', label: 'Polygon',
  defaults(a) {
    if (a?.vertices) return { vertices: a.vertices, closed: a.closed ?? true, showDots: false, showLabels: true, markRadius: 0.5, ...strokeDefaults, ...fillDefaults(null, 0), ...textDefaults };
    const pts = presetVertices(a?.preset, a?.n ?? 6);
    const c = pts.reduce((s, p) => add(s, p), [0, 0]).map((v) => v / pts.length);
    const shift = sub(at(a), c);
    const vertices = pts.map((p, i) => vertex(add(p, [Math.round(shift[0] * 2) / 2, Math.round(shift[1] * 2) / 2]), i));
    const pr = a?.preset;
    if (pr === 'right') vertices[0].mark = 'right';
    if (pr === 'rectangle' || pr === 'square') vertices.forEach((v) => { v.mark = 'right'; });
    if (pr === 'parallelogram') { vertices[0].arrows = 1; vertices[2].arrows = 1; vertices[1].arrows = 2; vertices[3].arrows = 2; }
    if (pr === 'trapezium') { vertices[0].arrows = 1; vertices[2].arrows = 1; }
    if (pr === 'kite') { vertices[0].ticks = 1; vertices[3].ticks = 1; vertices[1].ticks = 2; vertices[2].ticks = 2; }
    if (pr === 'isosceles') { vertices[1].ticks = 1; vertices[2].ticks = 1; vertices[0].mark = 'arc'; vertices[1].mark = 'arc'; }
    if (pr === 'rhombus' || pr === 'regular' || pr === 'square') vertices.forEach((v) => { v.ticks = 1; });
    return { vertices, closed: true, showDots: false, showLabels: true, markRadius: 0.5, ...strokeDefaults, ...fillDefaults(null, 0), ...textDefaults };
  },
  fields: [
    { key: 'closed', label: 'Closed shape', type: 'toggle' },
    { type: 'heading', label: 'Show on every corner / side (each can still be set separately)' },
    { key: 'showLabels', label: 'Vertex labels (A, B, C …)', type: 'toggle' },
    { key: 'sideLabels', label: 'Side lengths', type: 'segmented', options: [['none', 'Hide all'], ['typed', 'As typed'], ['all', 'Show all (measured)']], fallback: 'typed', help: '"Show all" writes the measured length (in cm) on any side without its own label.' },
    { key: 'angleMode', label: 'Angles', type: 'segmented', options: [['none', 'Hide all'], ['typed', 'As set'], ['all', 'Mark all (measured)']], fallback: 'typed', help: '"Mark all" adds an arc and the size of every angle that has no mark or label of its own.' },
    { key: 'showMarks', label: 'Equal-length ticks and parallel arrows', type: 'toggle', fallback: true },
    { key: 'showDots', label: 'Dots at vertices', type: 'toggle' },
    { key: 'dotSize', label: 'Dot size', type: 'slider', min: 0.5, max: 5, step: 0.25, fallback: 2, show: (o) => o.showDots || o.vertices.some((v) => v.dot) },
    { type: 'heading', label: 'Angles' },
    { key: 'markRadius', label: 'Angle arc size', type: 'slider', min: 0.2, max: 1.5, step: 0.05 },
    { key: 'angleLabelGap', label: 'Angle label distance', type: 'slider', min: 0, max: 1.5, step: 0.05, fallback: 0.12 },
  ],
  pts: (o, ctx) => o.vertices.map((v) => ctx.pt(v)),
  points(o, ctx) { return Object.fromEntries(this.pts(o, ctx).map((p, i) => [`v${i}`, p])); },
  lines(o, ctx) {
    const pts = this.pts(o, ctx), n = pts.length, out = {};
    for (let i = 0; i < (o.closed ? n : n - 1); i++) out[`side${i}`] = [pts[i], pts[(i + 1) % n]];
    return out;
  },
  slotPathOf: (part) => (/^v\d+$/.test(part) ? `vertices.${part.slice(1)}` : null),
  render(o, ctx) {
    const pts = this.pts(o, ctx);
    const n = pts.length, out = [];
    if (n < 2) return out;
    const st = S(o), t = T(o);
    if (o.closed && n > 2) out.push({ k: 'path', pts, closed: true, color: 'none', ...F(o), fillable: true, part: 'fill' }, { k: 'hit', pts, closed: true, area: true, part: 'fill' });
    const ccw = signedArea(pts) >= 0;
    const sides = o.closed ? n : n - 1;
    for (let i = 0; i < sides; i++) {
      const a = pts[i], b = pts[(i + 1) % n], V = o.vertices[i];
      out.push({ k: 'path', pts: [a, b], ...st, arrowable: true, part: `side${i}` });
      if (o.showMarks !== false) out.push(...tickMarks(a, b, V.ticks, st, 0.12, `side${i}`), ...parallelMarks(a, b, V.arrows, st, 0.12, `side${i}`));
      const sideMode = o.sideLabels ?? (o.showSideLabels === false ? 'none' : 'typed');
      const sideText = V.side || (sideMode === 'all' ? `${fmtNum(dist(a, b), 2)} cm` : '');
      if (sideMode !== 'none') out.push(sideLabel(a, b, sideText, ccw ? -1 : 1, t, 0.12, `sl${i}`));
    }
    for (let i = 0; i < n; i++) {
      const v = pts[i], V = o.vertices[i];
      const hasPrev = o.closed || i > 0, hasNext = o.closed || i < n - 1;
      const prev = pts[(i - 1 + n) % n], next = pts[(i + 1) % n];
      let a0, a1;
      if (hasPrev && hasNext) {
        const an = angDeg(sub(next, v)), ap = angDeg(sub(prev, v));
        [a0, a1] = ccw ? [an, ap] : [ap, an];
        const angMode = o.angleMode ?? (o.showAngles === false ? 'none' : 'typed');
        const size = norm360(a1 - a0), auto = angMode === 'all' && (!V.mark || V.mark === 'none') && !V.angleLabel;
        const mark = auto ? (Math.abs(size - 90) < 0.05 ? 'right' : 'arc') : V.mark;
        const angLabel = V.angleLabel || (angMode === 'all' && !(Math.abs(size - 90) < 0.05 && auto) ? `$${fmtNum(size, 1)}^\\circ$` : '');
        if (angMode !== 'none') out.push(...angleMarker(v, a0, a1, { mark, r: V.r ?? o.markRadius, label: angLabel, labelGap: V.gap ?? o.angleLabelGap ?? 0.12, stroke: st, text: t, fill: o.fill, shade: V.shade ? { fill: o.angleShade || STYLE_DEFAULTS.fill, fillOpacity: 0.45 } : null, part: `ang${i}`, labelPart: `al${i}` }));
      }
      if (o.showLabels && V.label) {
        const dir = hasPrev && hasNext ? dirDeg(a0 + norm360(a1 - a0) / 2 + 180) : norm(sub(v, hasNext ? next : prev));
        out.push({ k: 'text', p: labelOffset(v, dir, V.label, t.size, 0.12 + ((t.bg || t.border) ? 0.13 : 0)), text: V.label, ...t, part: `vl${i}`, away: norm(dir) });
      }
      if (V.dot ?? o.showDots) out.push({ k: 'dot', p: v, r: o.dotSize ?? 2, color: o.color, part: `v${i}` });
      out.push({ k: 'hit', p: v, r: 0.12, part: `v${i}` });
    }
    return out;
  },
  partName(o, part) {
    const m = /^([a-z]+)(\d+)$/.exec(part);
    if (!m) return part === 'fill' ? 'Inside (fill)' : part;
    const i = +m[2], n = o.vertices.length;
    const side = `${vName(o, i)}${vName(o, (i + 1) % n)}`;
    return { side: `Side ${side}`, sl: `Label on side ${side}`, v: `Vertex ${vName(o, i)}`, vl: `Label ${vName(o, i)}`, ang: `Angle at ${vName(o, i)}`, al: `Angle label at ${vName(o, i)}` }[m[1]] || part;
  },
  partFields(o, part) {
    const m = /^([a-z]+)(\d+)$/.exec(part);
    if (!m) return [];
    const p = `vertices.${m[2]}.`;
    switch (m[1]) {
      case 'side': return [{ key: `${p}side`, label: 'Length label', type: 'text' }, COUNT('Equal-length ticks', `${p}ticks`), COUNT('Parallel arrows', `${p}arrows`)];
      case 'v': return [{ key: `${p}label`, label: 'Label', type: 'text' }, { key: `${p}dot`, label: 'Show dot', type: 'toggle' },
        { key: `${p}mark`, label: 'Angle mark', type: 'segmented', options: MARK_SEG }, { key: `${p}shade`, label: 'Shade the angle', type: 'toggle' }, { key: `${p}angleLabel`, label: 'Angle label', type: 'text' }];
      case 'ang': return [{ key: `${p}mark`, label: 'Mark', type: 'segmented', options: MARK_SEG }, { key: `${p}shade`, label: 'Shade the angle', type: 'toggle' }, { key: `${p}r`, label: 'Arc size', type: 'slider', min: 0.2, max: 1.5, step: 0.05, fallback: o.markRadius },
        { key: `${p}gap`, label: 'Label distance', type: 'slider', min: 0, max: 1.5, step: 0.05, fallback: o.angleLabelGap ?? 0.12 }, { key: `${p}angleLabel`, label: 'Angle label', type: 'text' }];
      default: return [];
    }
  },
  textKey(o, part) {
    const m = /^([a-z]+)(\d+)$/.exec(part);
    if (!m) return null;
    return { sl: `vertices.${m[2]}.side`, vl: `vertices.${m[2]}.label`, al: `vertices.${m[2]}.angleLabel` }[m[1]] ?? null;
  },
  handles: (o, ctx) => o.vertices.map((v, i) => slotHandle(o, `vertices.${i}`, ctx)),
  // dragging a selected side moves its two end points; dragging a vertex moves the vertex
  partSlots(o, part) {
    const m = /^(side|v)(\d+)$/.exec(part);
    if (!m) return null;
    const i = +m[2], n = o.vertices.length;
    return m[1] === 'v' ? [`vertices.${i}`] : [`vertices.${i}`, `vertices.${(i + 1) % n}`];
  },
  translate: (o, dx, dy) => o.vertices.forEach((v) => shiftSlot(v, dx, dy)),
  transform: (o, T) => o.vertices.forEach((v) => mapSlot(v, T)),
});
export const MARK_SEG = [['none', 'None'], ['arc', '◜'], ['arc2', '◜◜'], ['arc3', '◜◜◜'], ['right', '∟'], ['fill', '◔']];

// ------------------------------------------------------------------ CIRCLE (with circle-theorem features)
function parseCirclePoints(o, c, r) {
  const pts = {};
  String(o.points || '').split(/[\n;]/).map((l) => l.trim()).filter(Boolean).forEach((l) => {
    const m = /^(\S+)\s+(-?[\d.]+)/.exec(l);
    if (m) pts[m[1]] = { angle: +m[2], p: polar(c, r, +m[2]) };
  });
  return pts;
}
function resolvePair(tok, pts) {
  tok = tok.trim();
  if (!tok) return null;
  if (tok.includes('-')) return tok.split('-').map((s) => s.trim());
  const names = Object.keys(pts).concat(['O']).sort((a, b) => b.length - a.length);
  for (const a of names) if (tok.startsWith(a)) { const rest = tok.slice(a.length); if (names.includes(rest)) return [a, rest]; }
  return null;
}

registerType({
  type: 'circle', label: 'Circle',
  defaults: (a) => ({
    c: slot(at(a)[0], at(a)[1]), r: a?.r ?? 2, through: null, centreDot: true, centreLabel: a?.centreLabel ?? 'O',
    radiusLine: false, radiusAngle: 30, radiusLabel: '', diameterLine: false, diameterLabel: '',
    points: a?.points ?? '', chords: a?.chords ?? '', tangents: '', tangentLength: 2, pointDots: true,
    ...strokeDefaults, ...fillDefaults(null, 0), ...textDefaults,
  }),
  fields: [
    { key: 'r', label: 'Radius (cm)', type: 'number', step: 0.1, min: 0.05, show: (o) => !o.through },
    { key: 'centreDot', label: 'Dot at centre', type: 'toggle' },
    { key: 'centreLabel', label: 'Centre label', type: 'text' },
    { key: 'radiusLine', label: 'Show radius', type: 'toggle' },
    { key: 'diameterLine', label: 'Show diameter', type: 'toggle' },
    { key: 'radiusAngle', label: 'Radius / diameter direction (°)', type: 'slider', min: 0, max: 360, step: 5, show: (o) => o.radiusLine || o.diameterLine },
    { key: 'radiusLabel', label: 'Radius label', type: 'text', show: (o) => o.radiusLine || o.diameterLine },
    { key: 'diameterLabel', label: 'Diameter label', type: 'text', show: (o) => o.diameterLine },
    { type: 'heading', label: 'Circle theorems' },
    { key: 'points', label: 'Points on the circle – one per line: name, angle (e.g. "A 120")', type: 'textarea', rows: 3, help: 'Drag the points round the circle on the canvas.' },
    { key: 'chords', label: 'Chords / radii (e.g. AB, BC, OA)', type: 'text', help: 'O is the centre.' },
    { key: 'tangents', label: 'Tangents at (e.g. A, C)', type: 'text' },
    { key: 'tangentLength', label: 'Tangent length', type: 'slider', min: 0.5, max: 5, step: 0.1, show: (o) => !!o.tangents },
    { key: 'pointDots', label: 'Dots at points', type: 'toggle' },
  ],
  geo(o, ctx) { const c = ctx.pt(o.c); const r = o.through ? Math.max(0.05, dist(c, ctx.pt(o.through))) : o.r; return { c, r }; },
  points(o, ctx) {
    const { c, r } = this.geo(o, ctx);
    const out = { c };
    Object.entries(parseCirclePoints(o, c, r)).forEach(([k, v]) => { out[`pt:${k}`] = v.p; });
    return out;
  },
  lines(o, ctx) {
    const { c, r } = this.geo(o, ctx), out = {};
    const pts = parseCirclePoints(o, c, r);
    const all = { ...Object.fromEntries(Object.entries(pts).map(([k, v]) => [k, v.p])), O: c };
    String(o.chords || '').split(/[,\s]+/).forEach((tok) => { const pr = resolvePair(tok, pts); if (pr && all[pr[0]] && all[pr[1]]) out[`chord:${pr.join('')}`] = [all[pr[0]], all[pr[1]]]; });
    if (o.radiusLine) out.radius = [c, polar(c, r, o.radiusAngle)];
    return out;
  },
  slotPathOf: (part) => (part === 'c' ? 'c' : null),
  render(o, ctx) {
    const { c, r } = this.geo(o, ctx), out = [], st = S(o), t = T(o);
    out.push({ k: 'ellipse', c, rx: r, ry: r, ...st, ...F(o), fillable: true, part: 'circle' });
    const pts = parseCirclePoints(o, c, r);
    Object.entries(this.lines(o, ctx)).forEach(([k, l]) => { if (k.startsWith('chord:')) out.push({ k: 'path', pts: l, ...st, dash: 'solid', arrowable: true, part: k }); });
    String(o.tangents || '').split(/[,\s]+/).filter(Boolean).forEach((name) => {
      const P = pts[name.trim()];
      if (!P) return;
      const d = dirDeg(P.angle + 90);
      out.push({ k: 'path', pts: [add(P.p, mul(d, -o.tangentLength)), add(P.p, mul(d, o.tangentLength))], ...st, dash: 'solid', arrowable: true, part: `tan:${name}` });
    });
    if (o.radiusLine || o.diameterLine) {
      const e = polar(c, r, o.radiusAngle);
      if (o.diameterLine) {
        const s = polar(c, r, o.radiusAngle + 180);
        out.push({ k: 'path', pts: [s, e], ...st, dash: 'solid', arrowable: true, part: 'diameter' });
        out.push(sideLabel(s, c, o.diameterLabel, 1, t, 0.12, 'dlabel'));
      } else out.push({ k: 'path', pts: [c, e], ...st, dash: 'solid', arrowable: true, part: 'radius' });
      out.push(sideLabel(c, e, o.radiusLabel, 1, t, 0.12, 'rlabel'));
    }
    if (o.centreDot) out.push({ k: 'dot', p: c, r: 1.5, color: o.color, part: 'centre' });
    out.push({ k: 'hit', p: c, r: 0.12, part: 'centre' });
    if (o.centreLabel) out.push({ k: 'text', p: labelOffset(c, dirDeg(o.radiusLine || o.diameterLine ? o.radiusAngle + 210 : 225), o.centreLabel, t.size, 0.12), text: o.centreLabel, ...t, part: 'clabel' });
    Object.entries(pts).forEach(([name, P]) => {
      if (o.pointDots) out.push({ k: 'dot', p: P.p, r: 1.5, color: o.color, part: `pt:${name}` });
      out.push({ k: 'hit', p: P.p, r: 0.12, part: `pt:${name}` });
      out.push({ k: 'text', p: labelOffset(P.p, dirDeg(P.angle), name, t.size, 0.12), text: name, ...t, part: `ptl:${name}` });
    });
    return out;
  },
  partName(o, part) {
    const [k, n] = part.split(':');
    return { circle: 'Circle', centre: 'Centre', clabel: 'Centre label', radius: 'Radius', rlabel: 'Radius label', diameter: 'Diameter', dlabel: 'Diameter label', pt: `Point ${n}`, ptl: `Label ${n}`, chord: `Chord ${n}`, tan: `Tangent at ${n}` }[k] || part;
  },
  partFields(o, part) {
    if (part === 'circle') return [{ key: 'r', label: 'Radius (cm)', type: 'number', step: 0.1, show: () => !o.through }, { key: 'radiusLine', label: 'Show radius', type: 'toggle' }, { key: 'diameterLine', label: 'Show diameter', type: 'toggle' }];
    if (part === 'centre') return [{ key: 'centreDot', label: 'Show dot', type: 'toggle' }, { key: 'centreLabel', label: 'Label', type: 'text' }];
    if (part === 'radius' || part === 'diameter') return [{ key: 'radiusAngle', label: 'Direction (°)', type: 'slider', min: 0, max: 360, step: 5 }, { key: part === 'radius' ? 'radiusLabel' : 'diameterLabel', label: 'Label', type: 'text' }];
    if (part.startsWith('tan:')) return [{ key: 'tangentLength', label: 'Length', type: 'slider', min: 0.5, max: 5, step: 0.1 }];
    return [];
  },
  textKey: (o, part) => ({ clabel: 'centreLabel', rlabel: 'radiusLabel', dlabel: 'diameterLabel' }[part] ?? null),
  handles(o, ctx) {
    const { c, r } = this.geo(o, ctx);
    const hs = [slotHandle(o, 'c', ctx)];
    if (o.through) hs.push(slotHandle(o, 'through', ctx));
    else hs.push({ p: polar(c, r, 0), set: (o2, p) => { o2.r = Math.max(0.1, Math.round(dist(p, c) * 100) / 100); } });
    Object.entries(parseCirclePoints(o, c, r)).forEach(([name, P]) => hs.push({
      p: P.p,
      free: true,
      set: (o2, p) => {
        const a = Math.round(norm360(angDeg(sub(p, c))));
        o2.points = String(o2.points).split('\n').map((l) => (l.trim().split(/\s+/)[0] === name ? `${name} ${a}` : l)).join('\n');
      },
    }));
    return hs;
  },
  translate: (o, dx, dy) => { shiftSlot(o.c, dx, dy); shiftSlot(o.through, dx, dy); },
  transform(o, T) {
    mapSlot(o.c, T); mapSlot(o.through, T);
    if (T.sx != null) { const k = Math.sqrt(Math.abs(T.sx * T.sy)); o.r = Math.round(o.r * k * 1000) / 1000; o.tangentLength = Math.round((o.tangentLength || 2) * k * 100) / 100; }
    o.points = String(o.points || '').split('\n').map((l) => { const m = /^(\S+)\s+(-?[\d.]+)(.*)$/.exec(l.trim()); return m ? `${m[1]} ${Math.round(norm360(mapAngle(+m[2], T)))}${m[3]}` : l; }).join('\n');
    o.radiusAngle = Math.round(norm360(mapAngle(o.radiusAngle, T)));
  },
});

// ------------------------------------------------------------------ ARC / SECTOR / SEGMENT
registerType({
  type: 'arc', label: 'Sector / arc',
  defaults: (a) => ({
    c: slot(at(a)[0], at(a)[1] - 1), r: 3, start: 30, end: 110, mode: 'sector', angleMark: 'arc', angleLabel: '', angleMarkR: 0.6,
    arcLabel: '', radiusLabel: '', centreLabel: '', ...strokeDefaults, ...fillDefaults(null, 0.35), ...textDefaults,
  }),
  fields: [
    { key: 'mode', label: 'Type', type: 'segmented', options: [['sector', 'Sector'], ['arc', 'Arc'], ['segment', 'Segment']] },
    { key: 'r', label: 'Radius (cm)', type: 'number', step: 0.1, min: 0.1 },
    { type: 'row', label: 'Angles (°)', fields: [{ key: 'start', label: 'Start', type: 'number', step: 5 }, { key: 'end', label: 'End', type: 'number', step: 5 }] },
    { key: 'angleMark', label: 'Angle mark at centre', type: 'segmented', options: MARK_SEG, show: (o) => o.mode === 'sector' },
    { key: 'angleLabel', label: 'Angle label', type: 'text', show: (o) => o.mode === 'sector' },
    { key: 'angleLabelGap', label: 'Angle label distance', type: 'slider', min: 0, max: 1.5, step: 0.05, fallback: 0.12, show: (o) => o.mode === 'sector' },
    { key: 'arcLabel', label: 'Arc label', type: 'text' },
    { key: 'radiusLabel', label: 'Radius label', type: 'text' },
    { key: 'centreLabel', label: 'Centre label', type: 'text' },
  ],
  geo(o, ctx) { const c = ctx.pt(o.c); const a0 = o.start, a1 = o.start + (norm360(o.end - o.start) || 360); return { c, a0, a1 }; },
  points(o, ctx) { const { c, a0, a1 } = this.geo(o, ctx); return { c, s: polar(c, o.r, a0), e: polar(c, o.r, a1) }; },
  lines(o, ctx) { const { c, a0, a1 } = this.geo(o, ctx); return o.mode === 'sector' ? { r1: [c, polar(c, o.r, a0)], r2: [c, polar(c, o.r, a1)] } : {}; },
  slotPathOf: (part) => (part === 'c' ? 'c' : null),
  render(o, ctx) {
    const { c, a0, a1 } = this.geo(o, ctx), st = S(o), t = T(o), out = [];
    const s = polar(c, o.r, a0);
    if (o.mode === 'sector') out.push({ k: 'arc', c, rx: o.r, a0, a1, pie: true, ...st, ...F(o), fillable: true, part: 'arc' });
    else if (o.mode === 'segment') {
      const pts = Array.from({ length: 41 }, (_, i) => polar(c, o.r, a0 + ((a1 - a0) * i) / 40));
      out.push({ k: 'path', pts, closed: true, ...st, ...F(o), fillable: true, part: 'arc' });
    } else out.push({ k: 'arc', c, rx: o.r, a0, a1, ...st, part: 'arc' });
    if (o.mode === 'sector') out.push(...angleMarker(c, a0, a1, { mark: o.angleMark, r: o.angleMarkR, label: o.angleLabel, labelGap: o.angleLabelGap ?? 0.12, stroke: st, text: t, fill: o.fill, part: 'mark', labelPart: 'alabel' }));
    if (o.arcLabel) out.push({ k: 'text', p: labelOffset(polar(c, o.r, (a0 + a1) / 2), dirDeg((a0 + a1) / 2), o.arcLabel, t.size), text: o.arcLabel, ...t, part: 'arclabel' });
    out.push(sideLabel(c, s, o.radiusLabel, -1, t, 0.12, 'rlabel'));
    if (o.centreLabel) out.push({ k: 'text', p: labelOffset(c, dirDeg((a0 + a1) / 2 + 180), o.centreLabel, t.size), text: o.centreLabel, ...t, part: 'clabel' });
    out.push({ k: 'hit', p: c, r: 0.12, part: 'centre' });
    return out;
  },
  partName: (o, part) => ({ arc: o.mode === 'sector' ? 'Sector' : 'Arc', mark: 'Angle mark', alabel: 'Angle label', arclabel: 'Arc label', rlabel: 'Radius label', clabel: 'Centre label', centre: 'Centre' }[part] || part),
  partFields: (o, part) => ({
    mark: [{ key: 'angleMark', label: 'Mark', type: 'segmented', options: MARK_SEG }, { key: 'angleMarkR', label: 'Arc size', type: 'slider', min: 0.2, max: 2, step: 0.05 }, { key: 'angleLabelGap', label: 'Label distance', type: 'slider', min: 0, max: 1.5, step: 0.05, fallback: 0.12 }, { key: 'angleLabel', label: 'Label', type: 'text' }],
    arc: [{ key: 'mode', label: 'Type', type: 'segmented', options: [['sector', 'Sector'], ['arc', 'Arc'], ['segment', 'Segment']] }, { key: 'arcLabel', label: 'Arc label', type: 'text' }],
    centre: [{ key: 'centreLabel', label: 'Label', type: 'text' }],
  }[part] || []),
  textKey: (o, part) => ({ alabel: 'angleLabel', arclabel: 'arcLabel', rlabel: 'radiusLabel', clabel: 'centreLabel' }[part] ?? null),
  handles(o, ctx) {
    const { c } = this.geo(o, ctx);
    return [
      slotHandle(o, 'c', ctx),
      { p: polar(c, o.r, o.start), set: (o2, p) => { o2.start = Math.round(angDeg(sub(p, c))); o2.r = Math.max(0.1, Math.round(dist(p, c) * 100) / 100); } },
      { p: polar(c, o.r, o.end), set: (o2, p) => { o2.end = Math.round(angDeg(sub(p, c))); o2.r = Math.max(0.1, Math.round(dist(p, c) * 100) / 100); } },
    ];
  },
  translate: (o, dx, dy) => shiftSlot(o.c, dx, dy),
  transform(o, T) {
    mapSlot(o.c, T);
    if (T.sx != null) { o.r = Math.round(o.r * Math.sqrt(Math.abs(T.sx * T.sy)) * 1000) / 1000; o.start = Math.round(norm360(mapAngle(o.start, T))); o.end = Math.round(norm360(mapAngle(o.end, T))); return; }
    if (T.rot != null) { o.start = Math.round(norm360(o.start + T.rot)); o.end = Math.round(norm360(o.end + T.rot)); } else { const s0 = o.start; o.start = Math.round(norm360(mapAngle(o.end, T))); o.end = Math.round(norm360(mapAngle(s0, T))); }
  },
});

// ------------------------------------------------------------------ ANGLE (three points, or two lines)
function lineIntersect([a, b], [c, d]) {
  const r = sub(b, a), s = sub(d, c), den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den;
  return add(a, mul(r, t));
}
registerType({
  type: 'angle', label: 'Angle',
  defaults: (a) => ({
    a: slot(at(a)[0] + 2, at(a)[1] - 1), v: slot(at(a)[0] - 1, at(a)[1] - 1), b: slot(at(a)[0] + 0.5, at(a)[1] + 1.5),
    l1: null, l2: null, which: 0, armA: true, armB: true, reflex: false, mark: 'arc', r: 0.6, labelGap: 0.12, size: null, label: '$x$', ...strokeDefaults, ...fillDefaults(null, 0), ...textDefaults,
  }),
  migrate(o) { if (o.drawArms !== undefined) { o.armA = o.armB = !!o.drawArms; delete o.drawArms; } },
  fields: (o) => [
    { key: 'size', label: 'Angle (°)', type: 'number', step: 1, show: (x) => x.size != null },
    { key: 'mark', label: 'Mark', type: 'segmented', options: MARK_SEG },
    { key: 'fillOpacity', label: 'Shading (0 = none)', type: 'slider', min: 0, max: 1, step: 0.05 },
    { key: 'r', label: 'Arc size', type: 'slider', min: 0.2, max: 2, step: 0.05 },
    { key: 'labelGap', label: 'Label distance from the arc', type: 'slider', min: 0, max: 1.5, step: 0.05, fallback: 0.12 },
    { key: 'label', label: 'Label', type: 'text' },
    ...(o.l1 ? [{ type: 'button', label: 'Mark the next angle ↻', action: (x) => { x.which = ((x.which || 0) + 1) % 4; } }]
      : [{ key: 'reflex', label: 'Mark the reflex angle', type: 'toggle' }, { key: 'armA', label: 'Draw arm 1', type: 'toggle' }, { key: 'armB', label: 'Draw arm 2', type: 'toggle' }]),
  ],
  geo(o, ctx) {
    if (o.l1 && o.l2) {
      const L1 = ctx.line(o.l1), L2 = ctx.line(o.l2);
      if (!L1 || !L2) return null;
      const v = lineIntersect(L1, L2);
      if (!v) return null;
      const far = (L) => (dist(L[0], v) > dist(L[1], v) ? L[0] : L[1]);
      let d1 = angDeg(sub(far(L1), v)), d2 = angDeg(sub(far(L2), v));
      if (norm360(d2 - d1) > 180) [d1, d2] = [d2, d1];
      // which: 0..3 cycles round the four angles at the intersection
      const k = o.which || 0;
      const sweep = norm360(d2 - d1);
      const starts = [d1, d2, d1 + 180, d2 + 180], ends = [d2, d1 + 180, d2 + 180, d1 + 360];
      void sweep;
      return { v, a0: starts[k], a1: ends[k] };
    }
    const v = ctx.pt(o.v), A = ctx.pt(o.a);
    // an angle of a fixed size: the second arm is the first turned anticlockwise by `size`
    const B = o.size != null ? polar(v, dist(v, A), angDeg(sub(A, v)) + +o.size) : ctx.pt(o.b);
    if (o.size != null) {
      const a0f = angDeg(sub(A, v));
      return o.reflex ? { v, a0: a0f + +o.size, a1: a0f + 360, A, B } : { v, a0: a0f, a1: a0f + +o.size, A, B };
    }
    let a0 = angDeg(sub(A, v)), a1 = angDeg(sub(B, v));
    if (norm360(a1 - a0) > 180) [a0, a1] = [a1, a0];
    if (o.reflex) [a0, a1] = [a1, a0];
    return { v, a0, a1, A, B };
  },
  isBroken: (o, ctx) => !!o.l1 && (!ctx.line(o.l1) || !ctx.line(o.l2)),
  points(o, ctx) { const g = this.geo(o, ctx); return g ? { vertex: g.v } : {}; },
  render(o, ctx) {
    const g = this.geo(o, ctx); if (!g) return [];
    const out = [];
    if (!o.l1) {
      const A = g.A, B = g.B;
      if (o.armA) out.push({ k: 'path', pts: [g.v, A], ...S(o), arrowable: true, part: 'arms' });
      if (o.armB) out.push({ k: 'path', pts: [g.v, B], ...S(o), arrowable: true, part: 'arms' });
    }
    out.push(...angleMarker(g.v, g.a0, g.a1, { mark: o.mark, r: o.r, label: o.label, labelGap: o.labelGap ?? 0.12, stroke: S(o), text: T(o), fill: o.fill, shade: { fill: o.fill, fillOpacity: o.fillOpacity }, part: 'mark', labelPart: 'label' }));
    return out;
  },
  partName: (o, part) => ({ mark: 'Angle mark', label: 'Angle label', arms: 'Arms' }[part] || part),
  partFields(o, part) { return part === 'mark' ? this.fields(o).filter((f) => f.key !== 'label') : []; },
  textKey: (o, part) => (part === 'label' ? 'label' : null),
  handles: (o, ctx) => (o.l1 ? [] : o.size != null ? [slotHandle(o, 'v', ctx), slotHandle(o, 'a', ctx)] : [slotHandle(o, 'v', ctx), slotHandle(o, 'a', ctx), slotHandle(o, 'b', ctx)]),
  translate: (o, dx, dy) => { if (!o.l1) ['a', 'v', 'b'].forEach((k) => shiftSlot(o[k], dx, dy)); },
  transform: (o, T) => { if (!o.l1) ['a', 'v', 'b'].forEach((k) => mapSlot(o[k], T)); if (T.mirror != null && !o.l1) [o.a, o.b] = [o.b, o.a]; },
});

/** Is there already a line along the ray from v towards p? (then an angle needs no arm drawn there) */
export function lineAlong(ctx, v, p) {
  const dvp = sub(p, v), L = Math.hypot(...dvp);
  if (L < 1e-6) return true;
  const u = [dvp[0] / L, dvp[1] / L];
  for (const o of ctx.objects) {
    for (const [a, b] of Object.values(ctx.linesOf(o))) {
      // both ends must lie on the infinite line through v in direction u
      const off = (q) => Math.abs((q[0] - v[0]) * u[1] - (q[1] - v[1]) * u[0]);
      if (off(a) > 0.03 || off(b) > 0.03) continue;
      const ta = (a[0] - v[0]) * u[0] + (a[1] - v[1]) * u[1], tb = (b[0] - v[0]) * u[0] + (b[1] - v[1]) * u[1];
      if (Math.min(ta, tb) <= 0.03 && Math.max(ta, tb) >= 0.2) return true;
    }
  }
  return false;
}

// ------------------------------------------------------------------ PARALLEL / PERPENDICULAR LINE (follows the line it was made from)
registerType({
  type: 'parline', label: 'Parallel line',
  defaults: (a) => ({
    line: a?.line ?? null, through: slot(at(a)[0], at(a)[1]), kind: a?.kind ?? 'parallel', length: null, anchor: 'centre',
    rightAngle: true, parallels: 0, label: '', labelSide: 'left', startStyle: 'none', endStyle: 'none', ...strokeDefaults, ...textDefaults,
  }),
  fields: (o) => [
    { key: 'kind', label: 'Line', type: 'segmented', options: [['parallel', '∥ Parallel'], ['perpendicular', '⊥ Perpendicular']] },
    { key: 'anchor', label: 'The point you clicked is', type: 'segmented', options: [['centre', 'The middle'], ['start', 'The start']] },
    { key: 'length', label: 'Length (cm, blank = same as the original)', type: 'number', step: 0.5 },
    { type: 'row', label: 'Ends', fields: [{ key: 'startStyle', label: 'Start', type: 'segmented', options: END_STYLES }, { key: 'endStyle', label: 'End', type: 'segmented', options: END_STYLES }] },
    { key: 'parallels', label: 'Parallel arrows', type: 'stepper', min: 0, max: 3 },
    ...(o.kind === 'perpendicular' ? [{ key: 'rightAngle', label: 'Right-angle mark where the lines meet', type: 'toggle' }] : []),
    { key: 'label', label: 'Label', type: 'text' },
  ],
  geo(o, ctx) {
    const L = ctx.line(o.line);
    if (!L) return null;
    let d = norm(sub(L[1], L[0]));
    if (o.kind === 'perpendicular') d = [-d[1], d[0]];
    const len = o.length > 0 ? +o.length : dist(L[0], L[1]);
    const P = ctx.pt(o.through);
    // dragged ends (s1, s2 = distances from the clicked point along the line) win over length / anchor
    if (o.s1 != null && o.s2 != null) { const a = add(P, mul(d, +o.s1)), b = add(P, mul(d, +o.s2)); return { L, d, P, a, b, len: Math.abs(o.s2 - o.s1) || 0.01 }; }
    const a = o.anchor === 'start' ? P : sub(P, mul(d, len / 2)), b = add(a, mul(d, len));
    return { L, d, P, a, b, len };
  },
  isBroken: (o, ctx) => !ctx.line(o.line),
  points(o, ctx) { const g = this.geo(o, ctx); return g ? { p1: g.a, p2: g.b, through: g.P } : {}; },
  lines(o, ctx) { const g = this.geo(o, ctx); return g ? { line: [g.a, g.b] } : {}; },
  slotPathOf: (part) => (part === 'through' ? 'through' : null),
  render(o, ctx) {
    const g = this.geo(o, ctx);
    if (!g) return [];
    const st = S(o), out = [];
    const ends = lineEnds(g.a, g.b, o.startStyle, o.endStyle, o.color, o.lw);
    out.push({ k: 'path', pts: [g.a, g.b], ...st, arrow: ends.arrow, arrowable: true, part: 'line' }, ...ends.prims);
    out.push(...parallelMarks(g.a, g.b, o.parallels, st, 0.12, 'line'));
    out.push(sideLabel(g.a, g.b, o.label, o.labelSide === 'right' ? -1 : 1, T(o), 0.12, 'label'));
    if (o.kind === 'perpendicular' && o.rightAngle) {
      // right-angle mark where the two lines cross (if they actually meet)
      const [p, q] = g.L, r = sub(q, p), den = r[0] * g.d[1] - r[1] * g.d[0];
      if (Math.abs(den) > 1e-9) {
        const t = ((g.a[0] - p[0]) * g.d[1] - (g.a[1] - p[1]) * g.d[0]) / den;
        const foot = add(p, mul(r, t));
        const u = ((foot[0] - g.a[0]) * g.d[0] + (foot[1] - g.a[1]) * g.d[1]) / g.len;
        if (t > -0.01 && t < 1.01 && u > -0.01 && u < 1.01) {
          const away = (x, y) => (dist(foot, x) > dist(foot, y) ? norm(sub(x, foot)) : norm(sub(y, foot)));
          const u1 = away(p, q), u2 = away(g.a, g.b), s0 = 0.22;
          out.push({ k: 'path', pts: [add(foot, mul(u1, s0)), add(add(foot, mul(u1, s0)), mul(u2, s0)), add(foot, mul(u2, s0))], ...st, dash: 'solid', fixedDash: true, part: 'rightangle' });
        }
      }
    }
    out.push({ k: 'hit', p: g.P, r: 0.1, part: 'through' });
    return out;
  },
  partName: (o, p) => ({ line: 'Line', label: 'Label', rightangle: 'Right-angle mark', through: 'Point it passes through' }[p] || p),
  textKey: (o, p) => (p === 'label' ? 'label' : null),
  handles(o, ctx) {
    const g = this.geo(o, ctx);
    if (!g) return [];
    // each end can be dragged along the line (snaps to ½ cm; Shift = any length)
    const sOf = (q) => (q[0] - g.P[0]) * g.d[0] + (q[1] - g.P[1]) * g.d[1];
    const end = (which) => ({
      p: which === 1 ? g.a : g.b, free: true, data: true,
      set: (o2, p, m) => {
        let s = sOf(p);
        s = m?.shift ? Math.round(s * 100) / 100 : Math.round(s * 2) / 2;
        const s1 = o2.s1 ?? sOf(g.a), s2 = o2.s2 ?? sOf(g.b);
        if (which === 1) { o2.s1 = Math.min(s, s2 - 0.25); o2.s2 = s2; } else { o2.s2 = Math.max(s, s1 + 0.25); o2.s1 = s1; }
        o2.length = Math.round((o2.s2 - o2.s1) * 100) / 100;
      },
    });
    return [slotHandle(o, 'through', ctx), end(1), end(2)];
  },
  // typing a length or choosing where the point sits puts the ends back to match
  onSet(n, path) { if (path === 'length' || path === 'anchor') { n.s1 = null; n.s2 = null; } },
  translate: (o, dx, dy) => shiftSlot(o.through, dx, dy),
  transform: (o, T0) => mapSlot(o.through, T0),
});

// ------------------------------------------------------------------ TEXT
registerType({
  type: 'text', label: 'Text',
  defaults: (a) => ({ x: at(a)[0], y: at(a)[1], text: a?.text ?? 'Text', anchor: 'center', rotate: 0, bold: false, italic: false, font: '', bg: 'none', border: 'none', wrap: false, width: null, align: 'center', ...textDefaults }),
  fields: [
    { key: 'text', label: 'Text (use $...$ for maths, e.g. $x^2$)', type: 'textarea', rows: 2 },
    { key: 'wrap', label: 'Wrap the text at a fixed width (drag the handle on its right edge)', type: 'toggle' },
    { key: 'width', label: 'Width (cm)', type: 'number', step: 0.5, min: 0.5, show: (o) => o.wrap },
    { key: 'align', label: 'Line alignment', type: 'segmented', options: [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']], fallback: 'center', show: (o) => o.wrap || String(o.text).includes('\n') },
    { key: 'rotate', label: 'Rotate (°)', type: 'slider', min: -180, max: 180, step: 5 },
  ],
  render: (o) => [{ k: 'text', p: [o.x, o.y], text: o.text, anchor: o.anchor, rotate: o.rotate, bold: o.bold, ...T(o), width: o.wrap ? o.width : undefined, align: o.align, part: 'text' }],
  partName: () => 'Text',
  textKey: () => 'text',
  // right-hand edge: drag to set the width – the text wraps to fit (it stays centred on its position)
  handles: (o) => {
    const fs = fontCm(o.fontSize);
    const w = o.wrap && o.width ? o.width : layoutLabel(o.text, { bold: o.bold, italic: o.italic, font: o.font }, null).W * fs;
    return [{ p: [o.x + w / 2 + 0.05, o.y], set: (o2, p) => { o2.wrap = true; o2.width = Math.max(0.5, Math.round((p[0] - o.x - 0.05) * 2 * 10) / 10); } }];
  },
  onSet(n, path) { if (path === 'wrap' && n.wrap && !n.width) n.width = Math.max(2, Math.round(layoutLabel(n.text, {}, null).W * fontCm(n.fontSize) * 2) / 2); },
  transform: (o, T) => { mapSlot(o, T); if (T.rot != null) o.rotate = Math.round(((o.rotate || 0) + T.rot + 540) % 360 - 180); },
});

// ------------------------------------------------------------------ NORTH LINE (bearings)
registerType({
  type: 'north', label: 'North line',
  defaults: (a) => ({ x: at(a)[0], y: at(a)[1], length: 2, label: 'N', point: '', bearingTo: '', bearingLabel: '', ...strokeDefaults, ...textDefaults }),
  fields: [
    { key: 'length', label: 'Length (cm)', type: 'slider', min: 0.5, max: 5, step: 0.1 },
    { key: 'label', label: 'Label', type: 'text' },
    { key: 'point', label: 'Point label', type: 'text' },
    { key: 'bearingTo', label: 'Mark a bearing of (°)', type: 'text' },
    { key: 'bearingLabel', label: 'Bearing label', type: 'text' },
  ],
  points: (o) => ({ p: [o.x, o.y] }),
  slotPathOf: (part) => (part === 'p' ? '' : null),
  render(o) {
    const p = [o.x, o.y], top = [o.x, o.y + o.length], out = [];
    out.push({ k: 'path', pts: [p, top], ...S(o), arrow: 'end', arrowable: true, part: 'line' });
    if (o.label) out.push({ k: 'text', p: labelOffset(top, [0, 1], o.label, o.fontSize), text: o.label, ...T(o), part: 'nlabel' });
    out.push({ k: 'dot', p, r: 1.5, color: o.color, part: 'point' });
    if (o.point) out.push({ k: 'text', p: labelOffset(p, [-0.7, -0.7], o.point, o.fontSize), text: o.point, ...T(o), part: 'plabel' });
    const b = parseFloat(o.bearingTo);
    if (isFinite(b)) {
      out.push({ k: 'arc', c: p, rx: o.length * 0.3, a0: 90, a1: 90 - b, ...S(o), dash: 'solid', part: 'bearing' });
      if (o.bearingLabel) out.push({ k: 'text', p: labelOffset(polar(p, o.length * 0.3 + 0.1, 90 - b / 2), dirDeg(90 - b / 2), o.bearingLabel, o.fontSize), text: o.bearingLabel, ...T(o), part: 'blabel' });
    }
    return out;
  },
  partName: (o, part) => ({ line: 'North line', nlabel: 'N label', point: 'Point', plabel: 'Point label', bearing: 'Bearing arc', blabel: 'Bearing label' }[part] || part),
  textKey: (o, part) => ({ nlabel: 'label', plabel: 'point', blabel: 'bearingLabel' }[part] ?? null),
  handles: (o) => [{ p: [o.x, o.y], slotPath: '' }, { p: [o.x, o.y + o.length], set: (o2, [, y]) => { o2.length = Math.max(0.3, y - o2.y); } }],
});

// ------------------------------------------------------------------ SQUARED / DOTTED PAPER
registerType({
  type: 'grid', label: 'Grid',
  defaults: (a) => ({ x: at(a)[0] - 4, y: at(a)[1] - 3, cols: 8, rows: 6, cell: 1, style: 'squares', minorDiv: 0, color: STYLE_DEFAULTS.grid, lw: 0.4, dash: 'solid' }),
  fields: [
    { key: 'style', label: 'Style', type: 'segmented', options: [['squares', 'Squares'], ['graph', 'Graph paper'], ['dots', 'Dots'], ['isometric', 'Isometric']] },
{ key: 'minorDivX', label: 'Vertical minor lines: divisions across each square', type: 'slider', min: 2, max: 10, step: 1, fallback: 5, value: (o) => o.minorDivX ?? o.minorDiv ?? 5, show: (o) => o.style === 'graph' },
    { key: 'minorDivY', label: 'Horizontal minor lines: divisions up each square', type: 'slider', min: 2, max: 10, step: 1, fallback: 5, value: (o) => o.minorDivY ?? o.minorDiv ?? 5, show: (o) => o.style === 'graph' },
    { type: 'row', label: 'Size', fields: [{ key: 'cols', label: 'Columns', type: 'number', min: 1, step: 1 }, { key: 'rows', label: 'Rows', type: 'number', min: 1, step: 1 }] },
    { key: 'cell', label: 'Square size (cm)', type: 'number', step: 0.1, min: 0.1 },
  ],
  render(o) {
    const out = [], W = o.cols * o.cell, H = o.rows * o.cell;
    out.push({ k: 'hit', pts: [[o.x, o.y], [o.x + W, o.y], [o.x + W, o.y + H], [o.x, o.y + H]], closed: true, area: true, part: 'grid' });
    if (o.style === 'dots') {
      for (let i = 0; i <= o.cols; i++) for (let j = 0; j <= o.rows; j++) out.push({ k: 'dot', p: [o.x + i * o.cell, o.y + j * o.cell], r: 1, color: o.color, part: 'grid' });
      return out;
    }
    if (o.style === 'isometric') {
      const h = o.cell * Math.sqrt(3) / 2;
      for (let j = 0; j * h <= H + 1e-9; j++) for (let i = 0; i <= o.cols; i++) {
        const xx = o.x + i * o.cell + (j % 2 ? o.cell / 2 : 0);
        if (xx <= o.x + W + 1e-9) out.push({ k: 'dot', p: [xx, o.y + j * h], r: 1, color: o.color, part: 'grid' });
      }
      return out;
    }
    if (o.style === 'graph') {
      const mx = Math.max(2, o.minorDivX ?? o.minorDiv ?? 5), my = Math.max(2, o.minorDivY ?? o.minorDiv ?? 5), cx = o.cell / mx, cy = o.cell / my;
      for (let i = 0; i <= o.cols * mx; i++) if (i % mx) out.push({ k: 'path', pts: [[o.x + i * cx, o.y], [o.x + i * cx, o.y + H]], ...S(o), lw: o.lw * 0.5, part: 'minor' });
      for (let j = 0; j <= o.rows * my; j++) if (j % my) out.push({ k: 'path', pts: [[o.x, o.y + j * cy], [o.x + W, o.y + j * cy]], ...S(o), lw: o.lw * 0.5, part: 'minor' });
    }
    for (let i = 0; i <= o.cols; i++) out.push({ k: 'path', pts: [[o.x + i * o.cell, o.y], [o.x + i * o.cell, o.y + H]], ...S(o), part: 'grid' });
    for (let j = 0; j <= o.rows; j++) out.push({ k: 'path', pts: [[o.x, o.y + j * o.cell], [o.x + W, o.y + j * o.cell]], ...S(o), part: 'grid' });
    return out;
  },
  partName: (o, p) => ({ grid: 'Grid lines', minor: 'Minor lines' }[p] || p),
  // drag any corner to add or remove whole squares on that side
  handles(o) {
    const W = o.cols * o.cell, H = o.rows * o.cell, c = o.cell;
    const corner = (xs, ys) => ({
      p: [o.x + (xs ? W : 0), o.y + (ys ? H : 0)], free: true,
      set: (o2, p) => {
        if (xs) o2.cols = Math.max(1, Math.round((p[0] - o.x) / c));
        else { const k = Math.min(o.cols - 1, Math.round((p[0] - o.x) / c)); o2.x = +(o.x + k * c).toFixed(4); o2.cols = o.cols - k; }
        if (ys) o2.rows = Math.max(1, Math.round((p[1] - o.y) / c));
        else { const k = Math.min(o.rows - 1, Math.round((p[1] - o.y) / c)); o2.y = +(o.y + k * c).toFixed(4); o2.rows = o.rows - k; }
      },
    });
    return [corner(0, 0), corner(1, 0), corner(0, 1), corner(1, 1)];
  },
});

// ------------------------------------------------------------------ TOOLS (click to construct)
// pick kinds: 'pt' snaps to existing points (and attaches), 'place' is a free grid point,
// 'ptline' accepts a point or a line. `make(picks, api)` returns the new object(s).
const s2 = (pk) => pk.slot;
const free = (pk) => slot(pk.w[0], pk.w[1]);

const TOOLS = [
  {
    label: 'Point', icon: '•', steps: ['ptg'], hint: ['Click to place a point – on a set of axes it snaps to the grid, graphs and where they cross (hold Shift to place it freely)'],
    // on a set of axes the point belongs to the graph (graph coordinates); elsewhere it is a free point
    make: ([a], api) => (a.kind === 'g' ? api.create('gpoint', { axesId: a.axesId, x: a.g[0], y: a.g[1], onFn: a.onFn || null, label: api.nextLetter() }) : api.create('point', { x: a.w[0], y: a.w[1], ...(a.slot?.on ? { on: a.slot.on } : {}), label: api.nextLetter() })),
  },
  {
    label: 'Midpoint', icon: '⊷', steps: ['pt', 'pt'], hint: ['Click the first point', 'Click the second point'],
    make: ([a, b], api) => api.create('point', { x: 0, y: 0, mid: [s2(a), s2(b)], label: 'M' }),
  },
  {
    label: 'Segment', icon: '╱', steps: ['pt', 'pt'], hint: ['Click the first end point', 'Click the second end point'],
    make: ([a, b], api) => api.create('segment', { p1: s2(a), p2: s2(b) }),
  },
  {
    label: 'Vector', icon: '↗', steps: ['pt', 'pt'], hint: ['Click the start of the vector', 'Click the end of the vector'],
    make: ([a, b], api) => api.create('segment', { p1: s2(a), p2: s2(b), midArrow: true, label: '$\\mathbf{a}$' }),
  },
  {
    label: 'Arrow', icon: '→', steps: ['pt', 'pt'], hint: ['Click the start', 'Click the end (arrow head)'],
    make: ([a, b], api) => api.create('segment', { p1: s2(a), p2: s2(b), endStyle: 'arrow' }),
  },
  {
    label: 'Parallel line', icon: '∥', steps: ['line', 'pt'], hint: ['Click the line (or side) to be parallel to', 'Click where the new line goes'],
    make: ([l, p], api) => (l?.ref && p ? api.create('parline', { line: l.ref, through: p.slot, kind: 'parallel' }) : null),
  },
  {
    label: 'Perpendicular line', icon: '⊥', steps: ['line', 'pt'], hint: ['Click the line (or side) to be perpendicular to', 'Click where the new line goes'],
    make: ([l, p], api) => (l?.ref && p ? api.create('parline', { line: l.ref, through: p.slot, kind: 'perpendicular' }) : null),
  },
  {
    label: 'Polygon', icon: '⬠', steps: 'poly', hint: ['Click the first vertex', 'Click the next vertex – click the first vertex again (or press Enter) to finish'],
    make: (picks, api) => api.create('polygon', {}, { vertices: picks.map((p, i) => ({ ...vertex(p.w, i), ...(p.slot.ref ? { ref: p.slot.ref } : {}) })) }),
  },
  {
    label: 'Rectangle', icon: '▭', steps: ['place', 'place'], hint: ['Click one corner', 'Click the opposite corner'],
    make: ([a, b], api) => {
      const [x0, y0] = a.w, [x1, y1] = b.w;
      if (x0 === x1 || y0 === y1) return null;
      const pts = [[Math.min(x0, x1), Math.min(y0, y1)], [Math.max(x0, x1), Math.min(y0, y1)], [Math.max(x0, x1), Math.max(y0, y1)], [Math.min(x0, x1), Math.max(y0, y1)]];
      return api.create('polygon', {}, { vertices: pts.map((p, i) => vertex(p, i, { mark: 'right' })) });
    },
  },
  {
    label: 'Regular polygon', icon: '⬡', steps: ['pt', 'pt'], hint: ['Click the first vertex', 'Click the second vertex'],
    ask: { key: 'n', question: 'Number of sides?', default: 6, min: 3, max: 20 },
    make: ([a, b], api, ans) => {
      const n = Math.max(3, Math.min(20, Math.round(ans?.n ?? 6)));
      const A = a.w, B = b.w;
      if (dist(A, B) < 1e-6) return null;
      const pts = [A, B];
      const ext = 360 / n;
      for (let i = 2; i < n; i++) {
        const p = pts[i - 1], q = pts[i - 2];
        pts.push(add(p, mul(dirDeg(angDeg(sub(p, q)) + ext), dist(A, B))));
      }
      return api.create('polygon', {}, { vertices: pts.map((p, i) => ({ ...vertex(p, i, { ticks: 1 }), ...(i < 2 && [a, b][i].slot.ref ? { ref: [a, b][i].slot.ref } : {}) })) });
    },
  },
  {
    label: 'Circle', icon: '◯', steps: ['pt', 'pt'], hint: ['Click the centre', 'Click a point on the circle'],
    make: ([a, b], api) => {
      const r = Math.round(dist(a.w, b.w) * 100) / 100;
      if (r <= 0) return null;
      return api.create('circle', { c: s2(a), r, through: b.slot.ref ? s2(b) : null, centreLabel: '' });
    },
  },
  {
    label: 'Sector / arc', icon: '◔', steps: ['pt', 'place', 'place'], hint: ['Click the centre', 'Click the start of the arc (sets the radius)', 'Click the end of the arc (anticlockwise)'],
    make: ([c, s, e], api) => {
      const r = Math.round(dist(c.w, s.w) * 100) / 100;
      if (r <= 0) return null;
      return api.create('arc', { c: s2(c), r, start: Math.round(angDeg(sub(s.w, c.w))), end: Math.round(angDeg(sub((e ?? s).w, c.w))) });
    },
  },
  {
    label: 'Angle', icon: '∠', steps: 'angle',
    hint: (picks) => (!picks.length ? 'Click three points (point, vertex, point) – or click two lines (e.g. two sides that meet)'
      : picks[0].kind === 'line' ? 'Click the second line' : picks.length === 1 ? 'Click the vertex of the angle' : 'Click the third point'),
    make: (picks, api) => {
      if (picks[0].kind === 'line') return api.create('angle', { l1: picks[0].ref, l2: picks[1].ref, drawArms: false });
      const [a, v, b] = picks;
      // only draw an arm where there isn't already a line
      return api.create('angle', { a: s2(a), v: s2(v), b: s2(b), armA: !lineAlong(api.ctx, v.w, a.w), armB: !lineAlong(api.ctx, v.w, b.w) });
    },
  },
  {
    label: 'Angle of given size', icon: '∡', steps: ['pt', 'pt'], hint: ['Click the vertex of the angle', 'Click a point on the first arm'],
    ask: { key: 'deg', question: 'Size of the angle in degrees (measured anticlockwise)?', default: 60 },
    make: ([v, a], api, ans) => {
      const deg = Number(ans?.deg ?? 60);
      if (!isFinite(deg) || dist(v.w, a.w) < 1e-6) return null;
      return api.create('angle', { v: s2(v), a: s2(a), b: slot(0, 0), size: deg, label: `$${deg}^\\circ$`, armA: !lineAlong(api.ctx, v.w, a.w), armB: true });
    },
  },
  {
    label: 'Text', icon: 'T', steps: ['place'], hint: ['Click where the text should go'],
    make: ([a], api) => api.create('text', { x: a.w[0], y: a.w[1] }),
  },
  {
    label: 'North line', icon: '⇡', steps: ['place'], hint: ['Click the point the north line starts from'],
    make: ([a], api) => api.create('north', { x: a.w[0], y: a.w[1] }),
  },
  {
    label: 'Grid', icon: '▦', steps: ['place', 'place'], hint: ['Click one corner', 'Click the opposite corner'],
    make: ([a, b], api) => {
      const cols = Math.round(Math.abs(b.w[0] - a.w[0])), rows = Math.round(Math.abs(b.w[1] - a.w[1]));
      if (!cols || !rows) return null;
      return api.create('grid', { x: Math.min(a.w[0], b.w[0]), y: Math.min(a.w[1], b.w[1]), cols, rows });
    },
  },
];

const preset = (label, icon, args) => ({ label, icon, steps: ['place'], hint: [`Click where the ${label.toLowerCase()} should go`], make: ([a], api) => api.create('polygon', {}, { ...args, at: a.w }) });

// ------------------------------------------------------------------ TEMPLATES
const poly = (pts, extra = {}, vextra = []) => ({ type: 'polygon', props: { vertices: pts.map((p, i) => vertex(p, i, vextra[i] || {})), ...extra } });
// circle theorem helpers: a circle (ref 'c', centre O, radius 2.5) and angles between its points
const CIRC = (points, chords, extra = {}) => ({ type: 'circle', ref: 'c', props: { c: slot(0, 0), r: 2.5, points, chords, centreLabel: 'O', ...extra } });
const CP = (part) => ({ x: 0, y: 0, ref: { id: '@c', part } });
const ANG = (a, v, b, label, extra = {}) => ({ type: 'angle', props: { a: CP(`pt:${a}`), v: CP(v === 'O' ? 'c' : `pt:${v}`), b: CP(`pt:${b}`), label, armA: false, armB: false, ...extra } });
const seg = (a, b, extra = {}) => ({ type: 'segment', props: { p1: slot(...a), p2: slot(...b), ...extra } });

// Basic: everything you construct by clicking (points, lines, angles, text, grid ...)
registerModule({ id: 'basic', name: 'Basic', icon: '·', tools: TOOLS, templates: [] });

registerModule({
  id: 'shapes', name: 'Shapes', icon: '△',
  tools: [],
  presets: [
    preset('Triangle', '△', {}), preset('Right-angled triangle', '◺', { preset: 'right' }), preset('Isosceles triangle', '⏶', { preset: 'isosceles' }),
    preset('Rectangle', '▭', { preset: 'rectangle' }), preset('Square', '□', { preset: 'square' }), preset('Parallelogram', '▱', { preset: 'parallelogram' }),
    preset('Trapezium', '⏢', { preset: 'trapezium' }), preset('Kite', '◇', { preset: 'kite' }), preset('Rhombus', '⬦', { preset: 'rhombus' }),
    preset('Pentagon', '⬠', { preset: 'regular', n: 5 }), preset('Hexagon', '⬡', { preset: 'regular', n: 6 }), preset('Octagon', '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M8.3 3h7.4L21 8.3v7.4L15.7 21H8.3L3 15.7V8.3z"/></svg>', { preset: 'regular', n: 8 }),
    preset('L-shape', '⅃', { preset: 'lshape' }),
    { ...TOOLS.find((t) => t.label === 'Regular polygon'), label: 'Regular polygon (any sides)' },
  ],
  templates: [
    { name: 'Pythagoras', build: () => [poly([[0, 0], [4, 0], [0, 3]], {}, [{ mark: 'right', side: '8 cm' }, { side: '$x$' }, { side: '6 cm' }])] },
    { name: 'Trigonometry (SOHCAHTOA)', build: () => [poly([[0, 0], [5, 0], [5, 3]], {}, [{ mark: 'arc', angleLabel: '$35^\\circ$' }, { mark: 'right', side: '$x$' }, { side: '12 cm' }])] },
    { name: 'Sine / cosine rule', build: () => [poly([[0, 0], [6, 0], [2, 3.5]], {}, [{ mark: 'arc', angleLabel: '$48^\\circ$', side: '9.2 cm' }, { mark: 'arc2', angleLabel: '$62^\\circ$', side: '$x$' }, { side: '7.5 cm' }])] },
    { name: 'Isosceles triangle', build: () => [poly([[0, 0], [4, 0], [2, 4]], {}, [{ mark: 'arc', angleLabel: '$x$' }, { mark: 'arc', angleLabel: '$x$', ticks: 1 }, { mark: 'arc', angleLabel: '$40^\\circ$', ticks: 1 }])] },
    {
      name: 'Parallel lines & transversal', build: () => [
        { ...seg([-3, 0], [3, 0], { parallels: 1 }), ref: 'l1' },
        { ...seg([-3, 2.5], [3, 2.5], { parallels: 1 }), ref: 'l2' },
        { ...seg([-1.6, -1], [1.6, 3.5]), ref: 't' },
        { type: 'angle', props: { l1: { id: '@l1', part: 'line' }, l2: { id: '@t', part: 'line' }, which: 0, label: '$55^\\circ$' } },
        { type: 'angle', props: { l1: { id: '@l2', part: 'line' }, l2: { id: '@t', part: 'line' }, which: 2, label: '$x$' } },
      ],
    },
    // ---- GCSE circle theorems (points on the circle can be dragged round it)
    {
      name: 'Circle theorem: angle at the centre', build: () => [
        CIRC('A 210\nB 330\nC 100', 'AC, BC, OA, OB'),
        ANG('A', 'O', 'B', '$2x$', { r: 0.5 }), ANG('A', 'C', 'B', '$x$', { r: 0.7 }),
      ],
    },
    {
      name: 'Circle theorem: angle in a semicircle', build: () => [
        CIRC('A 180\nB 0\nC 65', 'AB, AC, BC'),
        ANG('B', 'C', 'A', '', { mark: 'right', r: 0.35 }),
      ],
    },
    {
      name: 'Circle theorem: angles in the same segment', build: () => [
        CIRC('A 205\nB 335\nC 60\nD 125', 'AC, BC, AD, BD'),
        ANG('A', 'C', 'B', '$x$', { r: 0.7 }), ANG('A', 'D', 'B', '$x$', { r: 0.7 }),
      ],
    },
    {
      name: 'Circle theorem: cyclic quadrilateral', build: () => [
        CIRC('A 200\nB 320\nC 40\nD 130', 'AB, BC, CD, DA'),
        ANG('B', 'A', 'D', '$x$', { r: 0.55 }), ANG('D', 'C', 'B', '$180^\\circ - x$', { r: 0.55 }),
      ],
    },
    {
      name: 'Circle theorem: tangent and radius', build: () => [
        CIRC('T 90', 'OT', { tangents: 'T', tangentLength: 2.5 }),
        { type: 'angle', props: { a: CP('c'), v: CP('pt:T'), b: { x: 2, y: 2.5 }, label: '', mark: 'right', r: 0.35, armA: false, armB: false } },
      ],
    },
    {
      name: 'Circle theorem: two tangents from a point', build: () => [
        CIRC('A 60\nB 300', 'OA, OB'),
        { type: 'segment', props: { p1: CP('pt:A'), p2: { x: 5, y: 0 }, ticks: 1 } },
        { type: 'segment', props: { p1: CP('pt:B'), p2: { x: 5, y: 0 }, ticks: 1 } },
        { type: 'point', props: { x: 5, y: 0, label: 'P', labelPos: 'right' } },
        { type: 'angle', props: { a: CP('c'), v: CP('pt:A'), b: { x: 5, y: 0 }, label: '', mark: 'right', r: 0.3, armA: false, armB: false } },
        { type: 'angle', props: { a: { x: 5, y: 0 }, v: CP('pt:B'), b: CP('c'), label: '', mark: 'right', r: 0.3, armA: false, armB: false } },
      ],
    },
    {
      name: 'Circle theorem: perpendicular bisects a chord', build: () => [
        CIRC('A 210\nB 330', ''),
        { type: 'segment', props: { p1: CP('pt:A'), p2: { x: 0, y: -1.25 }, ticks: 1 } },
        { type: 'segment', props: { p1: { x: 0, y: -1.25 }, p2: CP('pt:B'), ticks: 1 } },
        { type: 'segment', props: { p1: CP('c'), p2: { x: 0, y: -1.25 } } },
        { type: 'point', props: { x: 0, y: -1.25, label: 'M', labelPos: 'below', size: 0 } },
        { type: 'angle', props: { a: CP('c'), v: { x: 0, y: -1.25 }, b: CP('pt:B'), label: '', mark: 'right', r: 0.3, armA: false, armB: false } },
      ],
    },
    {
      name: 'Circle theorem: alternate segment', build: () => [
        CIRC('A 270\nB 30\nC 150', 'AB, BC, CA', { tangents: 'A', tangentLength: 3 }),
        { type: 'angle', props: { a: { x: 3, y: -2.5 }, v: CP('pt:A'), b: CP('pt:B'), label: '$x$', r: 0.6, armA: false, armB: false } },
        ANG('A', 'C', 'B', '$x$', { r: 0.6 }),
      ],
    },
    { name: 'Sector (arc length)', build: () => [{ type: 'arc', props: { c: slot(0, 0), r: 4, start: 20, end: 95, angleLabel: '$75^\\circ$', radiusLabel: '8 cm', centreLabel: 'O', fillOpacity: 0.3 } }] },
    { name: 'Compound area', build: () => [poly([[0, 0], [6, 0], [6, 2], [2.5, 2], [2.5, 4.5], [0, 4.5]], { fillOpacity: 0.2, showLabels: false }, [{ side: '12 cm', mark: 'right' }, { side: '4 cm', mark: 'right' }, { side: '', mark: 'right' }, { side: '' }, { side: '', mark: 'right' }, { side: '9 cm', mark: 'right' }])] },
    { name: 'Trapezium area', build: () => [poly([[0, 0], [6, 0], [4.5, 3], [1.2, 3]], { showLabels: false, fillOpacity: 0.2 }, [{ side: '14 cm', arrows: 1 }, {}, { side: '8 cm', arrows: 1 }, {}]), seg([1.2, 3], [1.2, 0], { dash: 'dashed', label: '5 cm' })] },
    {
      name: 'Bearings', build: () => [
        { type: 'north', ref: 'A', props: { x: 0, y: 0, point: 'A', bearingTo: '65', bearingLabel: '$65^\\circ$' } },
        { type: 'north', ref: 'B', props: { x: 4.53, y: 2.11, point: 'B' } },
        { type: 'segment', props: { p1: { x: 0, y: 0, ref: { id: '@A', part: 'p' } }, p2: { x: 4.53, y: 2.11, ref: { id: '@B', part: 'p' } }, label: '12 km' } },
      ],
    },
    { name: 'Regular hexagon', build: () => [{ type: 'polygon', args: { preset: 'regular', n: 6 }, props: {} }] },
    {
      name: 'Similar triangles', build: () => [
        poly([[0, 0], [3, 0], [1, 2]], {}, [{ side: '6 cm', mark: 'arc' }, { side: '', mark: 'arc2' }, { side: '4 cm' }]),
        poly([[4.5, 0], [9, 0], [6, 3]], {}, [{ side: '$x$', mark: 'arc', label: 'D' }, { side: '', mark: 'arc2', label: 'E' }, { side: '', label: 'F' }]),
      ],
    },
    {
      name: 'Vectors', build: () => [
        { type: 'grid', props: { x: -1, y: -1, cols: 8, rows: 5 } },
        seg([0, 0], [3, 2], { midArrow: true, label: '$\\mathbf{a}$', startStyle: 'dot', endStyle: 'dot', label1: 'O', label2: 'A' }),
        seg([3, 2], [6, 0], { midArrow: true, label: '$\\mathbf{b}$', startStyle: 'dot', endStyle: 'dot', label2: 'B' }),
      ],
    },
  ],
});

void LETTERS; void free;

// ------------------------------------------------------------------ GROUP
// A group draws nothing itself: the objects inside it move, turn and resize together.
registerType({
  type: 'group', label: 'Group',
  defaults: () => ({ name: 'Group' }),
  fields: [{ type: 'help', label: 'Everything in this group moves, turns and resizes together. Use the group button in the top bar to ungroup it, or open the selection pane to edit one object inside.' }],
  render: () => [],
  translate: () => {},
  transform: () => {},
});
