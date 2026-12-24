import { primsBBox } from '../core/render-svg.js';
// Shared property-field groups and drawing helpers used by all modules.
import { FONT_SIZE_OPTIONS, FONT_SIZES, PT, labelWidthEm, labelHeightEm } from '../core/text.js';
import { add, sub, mul, norm, perp, polar, angDeg, norm360, toRad } from '../core/geom.js';

export const DASH_OPTIONS = [['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted']];
export const ARROW_OPTIONS = [['none', 'None'], ['end', 'At end'], ['start', 'At start'], ['both', 'Both ends']];
export const LABEL_POS = [['above', 'Above'], ['below', 'Below'], ['left', 'Left'], ['right', 'Right'],
  ['above left', 'Above left'], ['above right', 'Above right'], ['below left', 'Below left'], ['below right', 'Below right'], ['center', 'On point']];
export const MARK_OPTIONS = [['none', 'None'], ['arc', 'Arc'], ['arc2', 'Double arc'], ['arc3', 'Triple arc'], ['right', 'Right angle'], ['fill', 'Shaded arc']];
export const PALETTE = ['#4e79a7', '#f28e2b', '#59a14f', '#e15759', '#76b7b2', '#edc948', '#b07aa1', '#ff9da7', '#9c755f', '#bab0ac'];

// ---- field groups ----
export const strokeFields = (label = 'Line') => [
  { type: 'heading', label },
  { key: 'color', label: 'Colour', type: 'color' },
  { key: 'lw', label: 'Thickness (pt)', type: 'number', step: 0.1, min: 0 },
  { key: 'dash', label: 'Style', type: 'select', options: DASH_OPTIONS },
];
export const fillFields = () => [
  { key: 'fill', label: 'Fill colour', type: 'color' },
  { key: 'fillOpacity', label: 'Fill opacity (0 = none)', type: 'range', min: 0, max: 1, step: 0.05 },
];
export const textFields = () => [
  { type: 'heading', label: 'Text' },
  { key: 'fontSize', label: 'Size', type: 'select', options: FONT_SIZE_OPTIONS },
  { key: 'textColor', label: 'Colour', type: 'color' },
];
export const posFields = (x = 'x', y = 'y', label = 'Position') => [
  { type: 'row', label, fields: [{ key: x, label: 'x', type: 'number', step: 0.1 }, { key: y, label: 'y', type: 'number', step: 0.1 }] },
];
// Current defaults for new objects (set from the palette settings by the editor).
export const STYLE_DEFAULTS = { line: '#000000', fill: '#9ecae1', text: '#000000', grid: '#c8c8c8' };
export function setStyleDefaults(d) { Object.assign(STYLE_DEFAULTS, d); }
// getters are evaluated when spread, so new objects pick up the current defaults
export const strokeDefaults = { get color() { return STYLE_DEFAULTS.line; }, lw: 0.8, dash: 'solid' };
export const fillDefaults = (fill = null, fillOpacity = 0) => ({ fill: fill ?? STYLE_DEFAULTS.fill, fillOpacity });
export const textDefaults = { fontSize: 'normalsize', get textColor() { return STYLE_DEFAULTS.text; } };

// ---- slots: points that may be attached to another object's point ----
export const slot = (x, y, ref = null) => (ref ? { x, y, ref } : { x, y });
/** Handle for dragging a slot (the canvas moves the referenced point if the slot is attached). */
export const slotHandle = (o, path, ctx) => {
  const s = path.split('.').reduce((a, k) => a?.[k], o);
  return { p: ctx.pt(s), slotPath: path };
};
export function shiftSlot(s, dx, dy) { if (s && !s.ref) { s.x += dx; s.y += dy; } }

// ---- style extractors ----
export const S = (o) => ({ color: o.color, lw: o.lw, dash: o.dash });
export const F = (o) => (o.fillOpacity > 0 ? { fill: o.fill, fillOpacity: o.fillOpacity } : {});
export const T = (o) => ({ color: o.textColor ?? '#000000', size: o.fontSize ?? 'normalsize', ...(o.font ? { font: o.font } : {}), ...(o.bold ? { bold: true } : {}), ...(o.italic ? { italic: true } : {}), ...(o.underline ? { underline: true } : {}), ...(o.align && o.type !== 'text' ? { align: o.align } : {}), ...(o.pad != null ? { pad: o.pad } : {}), ...(o.borderW != null ? { borderW: o.borderW } : {}), ...(o.bg && o.bg !== 'none' ? { bg: o.bg } : {}), ...(o.border && o.border !== 'none' ? { border: o.border } : {}) });
/** Whole centimetres per axis step, so ticks and grid lines land on the canvas dots (at least ~6 cm long). */
export function cmPerStep(nSteps) { let u = 1; while (nSteps * u < 6 && u < 8) u *= 2; return u; }
/** Size a frame so that each axis step is a whole number of centimetres, with its corner on a dot. */
export function fitUnits(o, xr, yr, { w = 'width', h = 'height', keep = false } = {}) {
  // keep: stay close to the current size (whole cm per step), otherwise use the standard size
  const per = (n, len) => (keep ? Math.max(1, Math.round(len / n)) : cmPerStep(n));
  if (xr) { const n = Math.max(1, Math.round((xr.max - xr.min) / xr.step)); o[w] = +((((xr.max - xr.min) / xr.step) * per(n, o[w]))).toFixed(4); }
  else if (w in o) o[w] = Math.max(1, Math.round(o[w]));
  if (yr) { const n = Math.max(1, Math.round((yr.max - yr.min) / yr.step)); o[h] = +((((yr.max - yr.min) / yr.step) * per(n, o[h]))).toFixed(4); }
  if (typeof o.x === 'number') o.x = Math.round(o.x);
  if (typeof o.y === 'number') o.y = Math.round(o.y);
  // a scale that starts between ticks (e.g. 5 to 45 in steps of 10): shift the frame so every tick is on a dot
  const align = (r, len, pos) => {
    if (!r || typeof o[pos] !== 'number') return;
    const u = o[len] / (r.max - r.min), zero = o[pos] - r.min * u, tick0 = zero + Math.ceil(r.min / r.step - 1e-9) * r.step * u;
    o[pos] = +(o[pos] + Math.round(tick0) - tick0).toFixed(4);
  };
  align(xr, w, 'x'); align(yr, h, 'y');
}
/** Start / end styles for axes: 'none' stops at the last value, 'arrow' runs a little past it with an arrow head. */
export const AXIS_ENDS = [['none', '— None'], ['arrow', '→ Arrow']];
export const axisArrow = (start, end) => (start === 'arrow' ? (end === 'arrow' ? 'both' : 'start') : end === 'arrow' ? 'end' : 'none');
export const axisEndFields = (startKey = 'axisStart', endKey = 'axisEnd', fbStart = 'none', fbEnd = 'none') => [
  { type: 'row', label: 'Axis ends', fields: [{ key: startKey, label: 'Start', type: 'select', options: AXIS_ENDS, fallback: fbStart }, { key: endKey, label: 'End', type: 'select', options: AXIS_ENDS, fallback: fbEnd }] },
];
/**
 * Give a chart type a title that can be switched on and off: it sits centred above the chart,
 * bold by default (the bold is part of the text, so it can be changed in the text box).
 */
export function addChartTitle(def) {
  const { render, fields, defaults, textKey, partName } = def;
  def.defaults = (a) => ({ ...defaults(a), showTitle: false, title: '\\textbf{Chart title}' });
  def.render = function (o, ctx) {
    const out = render.call(this, o, ctx);
    if (!o.showTitle) return out;
    const [x0, , x1, y1] = primsBBox(out);
    if (!isFinite(x0)) return out;
    out.push({ k: 'text', p: [(x0 + x1) / 2, y1 + 0.5], anchor: 'south', text: o.title ?? '\\textbf{Chart title}', ...T(o), size: o.titleSize || 'large', part: 'charttitle' });
    return out;
  };
  def.fields = (o) => [
    { key: 'showTitle', label: 'Title', type: 'toggle' },
    { key: 'title', label: 'Title text', type: 'text', show: (x) => x.showTitle },
    { key: 'titleSize', label: 'Title size', type: 'select', options: FONT_SIZE_OPTIONS, fallback: 'large', show: (x) => x.showTitle },
    ...(typeof fields === 'function' ? fields(o) : fields || []),
  ];
  def.textKey = (o, p) => (p === 'charttitle' ? 'title' : textKey?.(o, p) ?? null);
  def.partName = (o, p) => (p === 'charttitle' ? 'Title' : partName ? partName(o, p) : p);
}
export const FONT_OPTIONS = [['serif', 'Serif'], ['sans', 'Sans'], ['mono', 'Typewriter']];

export const fontCm = (size) => (FONT_SIZES[size] ?? 10) * PT;

/** Point at which to centre a label so it sits clear of `p`, in direction `dir` (unit vector). */
export function labelOffset(p, dir, text, size = 'normalsize', gap = 0.12) {
  const fs = fontCm(size);
  const w = labelWidthEm(text) * fs, h = labelHeightEm(text) * fs;
  const d = norm(dir);
  const off = gap + Math.abs(d[0]) * w / 2 + Math.abs(d[1]) * h / 2;
  return add(p, mul(d, off));
}

const POS_DIR = {
  above: [0, 1], below: [0, -1], left: [-1, 0], right: [1, 0],
  'above left': [-0.71, 0.71], 'above right': [0.71, 0.71], 'below left': [-0.71, -0.71], 'below right': [0.71, -0.71],
};
/** Extra distance for a label drawn in a box (background or outline), in cm. */
export const BOX_PAD = 0.13;
export function labelPrim(p, text, pos, t, gap = 0.12, part = 'label') {
  if (!text) return null;
  if (pos === 'center' || !POS_DIR[pos]) return { k: 'text', p, text, ...t, part };
  // a label in a box sits a little further out so the box doesn't cover the point
  const boxed = (t.bg && t.bg !== 'none') || (t.border && t.border !== 'none');
  return { k: 'text', p: labelOffset(p, POS_DIR[pos], text, t.size, gap + (boxed ? BOX_PAD : 0)), text, ...t, part, away: norm(POS_DIR[pos]) };
}

/**
 * Angle marker at vertex v sweeping anticlockwise from direction a0 to a1 (degrees).
 * opts: { mark, r, label, stroke, text, fill }
 */
export function angleMarker(v, a0, a1, opts) {
  const prims = [];
  const sweep = norm360(a1 - a0) || 360;
  const r = opts.r ?? 0.5;
  const st = { ...opts.stroke, dash: 'solid', part: opts.part, fixedDash: true };
  const mark = opts.mark;
  // optional shading of the whole angle, like a small sector
  if (opts.shade && (opts.shade.fillOpacity ?? 0) > 0 && opts.shade.fill && opts.shade.fill !== 'none') {
    prims.push({ k: 'arc', c: v, rx: r, a0, a1: a0 + sweep, pie: true, color: 'none', fill: opts.shade.fill, fillOpacity: opts.shade.fillOpacity, fillable: true, part: opts.part });
  }
  if ((mark && mark !== 'none') || opts.shade) prims.push({ k: 'hit', p: polar(v, r * 0.8, a0 + sweep / 2), r: 0.15, part: opts.part });
  if (mark === 'right') {
    const s = r * 0.7;
    const u1 = [Math.cos(toRad(a0)), Math.sin(toRad(a0))], u2 = [Math.cos(toRad(a0 + sweep)), Math.sin(toRad(a0 + sweep))];
    prims.push({ k: 'path', pts: [add(v, mul(u1, s)), add(add(v, mul(u1, s)), mul(u2, s)), add(v, mul(u2, s))], ...st });
  } else if (mark === 'fill') {
    prims.push({ k: 'arc', c: v, rx: r, a0, a1: a0 + sweep, pie: true, ...st, fill: opts.fill || '#9ecae1', fillOpacity: 0.6 });
  } else if (mark && mark !== 'none') {
    const count = mark === 'arc3' ? 3 : mark === 'arc2' ? 2 : 1;
    for (let i = 0; i < count; i++) prims.push({ k: 'arc', c: v, rx: r - i * 0.08, a0, a1: a0 + sweep, ...st });
  }
  if (opts.label) {
    const midA = a0 + sweep / 2;
    const dist = (mark === 'right' ? r * 0.7 : r) + (opts.labelGap ?? 0.12);
    // small angles: push the label further out so it does not collide with the arms
    const extra = sweep < 40 ? (40 - sweep) / 40 * 0.35 : 0;
    const base = polar(v, dist + extra, midA);
    const pos = labelOffset(base, [Math.cos(toRad(midA)), Math.sin(toRad(midA))], opts.label, opts.text.size, 0);
    prims.push({ k: 'text', p: pos, text: opts.label, ...opts.text, part: opts.labelPart });
  }
  return prims;
}

/** Equal-length tick marks across segment a-b. */
export function tickMarks(a, b, count, stroke, size = 0.12, part) {
  if (!count) return [];
  const d = norm(sub(b, a)), n = perp(d), m = mul(add(a, b), 0.5);
  const gap = 0.07, prims = [];
  for (let i = 0; i < count; i++) {
    const c = add(m, mul(d, (i - (count - 1) / 2) * gap));
    prims.push({ k: 'path', pts: [add(c, mul(n, size)), add(c, mul(n, -size))], ...stroke, dash: 'solid', fixedDash: true, part });
  }
  return prims;
}

/** Parallel-line chevrons on segment a-b. */
export function parallelMarks(a, b, count, stroke, size = 0.12, part) {
  if (!count) return [];
  // parallel sides must have arrows pointing the same way: always point rightwards (or up)
  if (b[0] < a[0] - 1e-9 || (Math.abs(b[0] - a[0]) < 1e-9 && b[1] < a[1])) [a, b] = [b, a];
  const d = norm(sub(b, a)), n = perp(d), m = mul(add(a, b), 0.5);
  const gap = 0.1, prims = [];
  for (let i = 0; i < count; i++) {
    const tip = add(m, mul(d, (i - (count - 1) / 2) * gap + size / 2));
    prims.push({ k: 'path', pts: [add(sub(tip, mul(d, size)), mul(n, size * 0.8)), tip, add(sub(tip, mul(d, size)), mul(n, -size * 0.8))], ...stroke, dash: 'solid', fixedDash: true, part });
  }
  return prims;
}

/** Label beside segment a-b on side `side` (+1 left of a→b, -1 right). */
export function sideLabel(a, b, text, side, t, gap = 0.12, part) {
  if (!text) return null;
  const d = norm(sub(b, a)), n = mul(perp(d), side);
  const boxed = (t.bg && t.bg !== 'none') || (t.border && t.border !== 'none');
  return { k: 'text', p: labelOffset(mul(add(a, b), 0.5), n, text, t.size, gap + (boxed ? BOX_PAD : 0)), text, ...t, part, away: n };
}

/** Arrow in the middle of a segment (vectors). */
export function midArrow(a, b, stroke, part) {
  const d = norm(sub(b, a)), n = perp(d), m = add(mul(add(a, b), 0.5), mul(d, 0.12));
  const s = 0.16;
  return { k: 'path', pts: [add(sub(m, mul(d, s)), mul(n, s * 0.6)), m, add(sub(m, mul(d, s)), mul(n, -s * 0.6))], ...stroke, dash: 'solid', fixedDash: true, part };
}

export const angleBetween = (v, p) => angDeg(sub(p, v));

/** Parse a colour list "red, #ff0000" with palette fallback. */
export function seriesColour(o, i) {
  return o[`colour${i + 1}`] || PALETTE[i % PALETTE.length];
}

// ---- rotate / flip ----
// A transform is { f: point => point, rot?: degrees } (rotation) or { f, mirror: degrees } (reflection in a line at that angle).
export function rotateAbout(c, deg) {
  const a = toRad(deg), co = Math.cos(a), si = Math.sin(a);
  return { rot: deg, f: ([x, y]) => [c[0] + (x - c[0]) * co - (y - c[1]) * si, c[1] + (x - c[0]) * si + (y - c[1]) * co] };
}
export function mirrorAbout(c, phi) {
  const a = toRad(2 * phi), co = Math.cos(a), si = Math.sin(a);
  return { mirror: phi, f: ([x, y]) => [c[0] + (x - c[0]) * co + (y - c[1]) * si, c[1] + (x - c[0]) * si - (y - c[1]) * co] };
}
const r3 = (v) => Math.round(v * 1000) / 1000;
/** Apply a transform to a free slot ({x, y}); attached slots follow their target instead. */
export function mapSlot(s, T) { if (s && !s.ref && typeof s.x === 'number') { const q = T.f([s.x, s.y]); s.x = r3(q[0]); s.y = r3(q[1]); } }
export function mapAngle(a, T) {
  if (T.sx != null) { const r = toRad(a); return (Math.atan2(Math.sin(r) * T.sy, Math.cos(r) * T.sx) * 180) / Math.PI; }
  return T.rot != null ? a + T.rot : 2 * T.mirror - a;
}
/** Resize about a point (from the corner handles): x and y scale factors. */
export function scaleAbout(c, sx, sy) {
  return { sx, sy, f: ([x, y]) => [c[0] + (x - c[0]) * sx, c[1] + (y - c[1]) * sy], g: [sx, 0, 0, sy, c[0] - sx * c[0], c[1] - sy * c[1]] };
}
