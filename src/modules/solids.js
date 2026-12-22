// 3D SOLIDS MODULE: oblique-projection cuboids, prisms, cylinders, cones, pyramids and spheres
// with hidden edges dashed and dimension labels – for volume / surface-area questions.
import { registerType, registerModule, TYPES } from '../core/registry.js';
import { add, sub, mul, norm, polar, dirDeg } from '../core/geom.js';
import { strokeFields, fillFields, textFields, posFields, strokeDefaults, fillDefaults, textDefaults, S, F, T, sideLabel, labelOffset, tickMarks, parallelMarks } from './common.js';

const at = (a) => a?.at ?? [0, 0];
const depthVec = (o) => mul(dirDeg(o.angle ?? 35), (o.d ?? 0) * (o.depthScale ?? 0.5));
const commonFields = () => [
  { key: 'hiddenEdges', label: 'Show hidden edges (dashed)', type: 'checkbox' },
  ...strokeFields(), ...fillFields(), ...textFields(),
];
const obliqueFields = () => [
  { key: 'angle', label: 'Depth angle (°)', type: 'number', step: 5 },
  { key: 'depthScale', label: 'Depth scale', type: 'number', step: 0.05, min: 0.1 },
];

/** Handle on a back corner: drag along the depth direction to make the solid deeper or shallower. */
function depthHandle(o, front) {
  const dir = dirDeg(o.angle ?? 35), ds = o.depthScale ?? 0.5;
  return {
    p: add(front, mul(dir, o.d * ds)), free: true, data: true,
    set: (o2, p, m) => {
      const along = (p[0] - front[0]) * dir[0] + (p[1] - front[1]) * dir[1];
      const d = along / ds;
      o2.d = Math.max(0.2, m?.shift ? Math.round(d * 100) / 100 : Math.round(d * 2) / 2);
    },
  };
}

function face(pts, o) { return { k: 'path', pts, closed: true, color: 'none', ...F(o), fillable: true, part: 'faces' }; }
/** Straight edges, each its own part (e.g. "eAB") so it can be styled and marked separately. list: [[P, Q, 'AB'], ...] */
function edges(list, o, dashed = false) { return list.map(([a, b, id]) => ({ k: 'path', pts: [a, b], ...S(o), dash: dashed ? 'dashed' : o.dash, part: `e${id}`, hiddenEdge: dashed })); }
/** Equal-length ticks and parallel arrows chosen for any straight part (o.marks = { part: { ticks, arrows } }). */
function withMarks(o, out) {
  for (const [part, m] of Object.entries(o.marks || {})) {
    const e = out.find((q) => q && q.part === part && q.k === 'path' && q.pts?.length === 2);
    if (!e) continue;
    const st = { color: o.color, lw: o.lw };
    out.push(...tickMarks(e.pts[0], e.pts[1], m.ticks || 0, st, 0.12, part), ...parallelMarks(e.pts[0], e.pts[1], m.arrows || 0, st, 0.12, part));
  }
  return out;
}

// ------------------------------------------------------------------ CUBOID
registerType({
  type: 'cuboid', label: 'Cuboid',
  defaults: (a) => ({ x: at(a)[0] - 2, y: at(a)[1] - 1.5, w: 4, h: 2.5, d: 3, angle: 35, depthScale: 0.5, hiddenEdges: true, wLabel: '8 cm', hLabel: '5 cm', dLabel: '6 cm', ...strokeDefaults, ...fillDefaults('#cfe2f3', 0.6), ...textDefaults }),
  fields: [
    ...posFields('x', 'y', 'Front bottom-left corner'),
    { type: 'row', label: 'Dimensions (cm)', fields: [{ key: 'w', label: 'Width', type: 'number', step: 0.1 }, { key: 'h', label: 'Height', type: 'number', step: 0.1 }, { key: 'd', label: 'Depth', type: 'number', step: 0.1 }] },
    { type: 'row', label: 'Labels', fields: [{ key: 'wLabel', label: 'Width', type: 'text' }, { key: 'hLabel', label: 'Height', type: 'text' }, { key: 'dLabel', label: 'Depth', type: 'text' }] },
    ...obliqueFields(), ...commonFields(),
  ],
  render(o) {
    const D = depthVec(o), t = T(o);
    const A = [o.x, o.y], B = [o.x + o.w, o.y], C = [o.x + o.w, o.y + o.h], Dp = [o.x, o.y + o.h];
    const [A2, B2, C2, D2] = [A, B, C, Dp].map((p) => add(p, D));
    const out = [face([A, B, C, Dp], o), face([Dp, C, C2, D2], o), face([B, B2, C2, C], o)];
    out.push(...edges([[A, B, 'AB'], [B, C, 'BC'], [C, Dp, 'CD'], [Dp, A, 'DA'], [Dp, D2, 'DH'], [D2, C2, 'HG'], [C2, C, 'GC'], [B, B2, 'BF'], [B2, C2, 'FG']], o));
    if (o.hiddenEdges) out.push(...edges([[A, A2, 'AE'], [A2, B2, 'EF'], [A2, D2, 'EH']], o, true));
    out.push(sideLabel(A, B, o.wLabel, -1, t, 0.12, 'wlabel'), sideLabel(Dp, A, o.hLabel, -1, t, 0.12, 'hlabel'), sideLabel(B, B2, o.dLabel, -1, t, 0.12, 'dlabel'));
    return out.filter(Boolean);
  },
  handles: (o) => [{ p: [o.x + o.w, o.y + o.h], set: (o2, [x, y]) => { o2.w = Math.max(0.2, x - o2.x); o2.h = Math.max(0.2, y - o2.y); } }, depthHandle(o, [o.x + o.w, o.y + o.h])],
});

// ------------------------------------------------------------------ TRIANGULAR PRISM
registerType({
  type: 'prism', label: 'Triangular prism',
  defaults: (a) => ({ x: at(a)[0] - 2, y: at(a)[1] - 1.5, w: 3, h: 2.5, apex: 0.5, d: 5, angle: 25, depthScale: 0.6, hiddenEdges: true, wLabel: '6 cm', hLabel: '4 cm', dLabel: '10 cm', heightLine: true, ...strokeDefaults, ...fillDefaults('#cfe2f3', 0.6), ...textDefaults }),
  fields: [
    ...posFields('x', 'y', 'Front bottom-left corner'),
    { type: 'row', label: 'Triangle (cm)', fields: [{ key: 'w', label: 'Base', type: 'number', step: 0.1 }, { key: 'h', label: 'Height', type: 'number', step: 0.1 }, { key: 'apex', label: 'Apex position (0–1)', type: 'number', step: 0.05 }] },
    { key: 'd', label: 'Length (cm)', type: 'number', step: 0.1 },
    { key: 'heightLine', label: 'Show perpendicular height', type: 'checkbox' },
    { type: 'row', label: 'Labels', fields: [{ key: 'wLabel', label: 'Base', type: 'text' }, { key: 'hLabel', label: 'Height', type: 'text' }, { key: 'dLabel', label: 'Length', type: 'text' }] },
    ...obliqueFields(), ...commonFields(),
  ],
  render(o) {
    const D = depthVec(o), t = T(o);
    const A = [o.x, o.y], B = [o.x + o.w, o.y], P = [o.x + o.w * o.apex, o.y + o.h];
    const [A2, B2, P2] = [A, B, P].map((p) => add(p, D));
    const out = [face([A, B, P], o), face([B, B2, P2, P], o), face([P, P2, A2, A], o)];
    out.push(...edges([[A, B, 'AB'], [B, P, 'BC'], [P, A, 'CA'], [B, B2, 'BE'], [B2, P2, 'EF'], [P2, P, 'FC'], [P2, A2, 'FD'], [A, A2, 'AD']], o));
    if (o.hiddenEdges) out.push(...edges([[A2, B2, 'DE']], o, true));
    if (o.heightLine) {
      const foot = [P[0], o.y];
      out.push({ k: 'path', pts: [P, foot], ...S(o), dash: 'dashed', part: 'height' });
      const s = 0.2; out.push({ k: 'path', pts: [[foot[0] + s, foot[1]], [foot[0] + s, foot[1] + s], [foot[0], foot[1] + s]], ...S(o), lw: 0.6, dash: 'solid' });
      out.push(sideLabel(foot, P, o.hLabel, 1, t, 0.12, 'hlabel'));
    }
    out.push(sideLabel(A, B, o.wLabel, -1, t, 0.12, 'wlabel'), sideLabel(B, B2, o.dLabel, -1, t, 0.12, 'dlabel'));
    return out.filter(Boolean);
  },
  handles: (o) => [{ p: [o.x + o.w, o.y], set: (o2, [x]) => { o2.w = Math.max(0.2, x - o2.x); } }, { p: [o.x + o.w * o.apex, o.y + o.h], set: (o2, [x, y]) => { o2.h = Math.max(0.2, y - o2.y); o2.apex = (x - o2.x) / o2.w; } }, depthHandle(o, [o.x + o.w, o.y])],
});

// ------------------------------------------------------------------ CYLINDER
registerType({
  type: 'cylinder', label: 'Cylinder',
  defaults: (a) => ({ x: at(a)[0], y: at(a)[1] - 1.5, r: 1.5, h: 3, ratio: 0.3, hiddenEdges: true, radiusLine: true, rLabel: '4 cm', hLabel: '10 cm', ...strokeDefaults, ...fillDefaults('#cfe2f3', 0.6), ...textDefaults }),
  fields: [
    ...posFields('x', 'y', 'Centre of base'),
    { type: 'row', label: 'Size (cm)', fields: [{ key: 'r', label: 'Radius', type: 'number', step: 0.1 }, { key: 'h', label: 'Height', type: 'number', step: 0.1 }] },
    { key: 'ratio', label: 'Ellipse flatness', type: 'range', min: 0.1, max: 0.6, step: 0.02 },
    { key: 'radiusLine', label: 'Show radius on top', type: 'checkbox' },
    { type: 'row', label: 'Labels', fields: [{ key: 'rLabel', label: 'Radius', type: 'text' }, { key: 'hLabel', label: 'Height', type: 'text' }] },
    ...commonFields(),
  ],
  render(o) {
    const t = T(o), ry = o.r * o.ratio, b = [o.x, o.y], top = [o.x, o.y + o.h];
    const body = [];
    for (let i = 0; i <= 36; i++) { const a = Math.PI + (i * Math.PI) / 36; body.push([o.x + o.r * Math.cos(a), o.y + ry * Math.sin(a)]); }
    const E = { ...S(o), part: 'edges' };
    const out = [face([...body, [o.x + o.r, o.y + o.h], [o.x - o.r, o.y + o.h]], o), { k: 'ellipse', c: top, rx: o.r, ry, color: 'none', ...F(o), fillable: true, part: 'faces' }];
    out.push({ k: 'ellipse', c: top, rx: o.r, ry, ...E });
    out.push({ k: 'path', pts: [[o.x - o.r, o.y], [o.x - o.r, o.y + o.h]], ...E, part: 'eL' }, { k: 'path', pts: [[o.x + o.r, o.y], [o.x + o.r, o.y + o.h]], ...E, part: 'eR' });
    out.push({ k: 'arc', c: b, rx: o.r, ry, a0: 180, a1: 360, ...E });
    if (o.hiddenEdges) out.push({ k: 'arc', c: b, rx: o.r, ry, a0: 0, a1: 180, ...S(o), dash: 'dashed', part: 'hidden' });
    if (o.radiusLine) {
      out.push({ k: 'path', pts: [top, [o.x + o.r, o.y + o.h]], ...S(o), part: 'radius' }, { k: 'dot', p: top, r: 1.2, color: o.color, part: 'radius' });
      if (o.rLabel) out.push({ k: 'text', p: [o.x + o.r / 2, o.y + o.h + 0.05], anchor: 'south', text: o.rLabel, ...t, part: 'rlabel' });
    }
    out.push(sideLabel([o.x + o.r, o.y], [o.x + o.r, o.y + o.h], o.hLabel, -1, t, 0.12, 'hlabel'));
    return out.filter(Boolean);
  },
  handles: (o) => [{ p: [o.x + o.r, o.y + o.h], set: (o2, [x, y]) => { o2.r = Math.max(0.2, x - o2.x); o2.h = Math.max(0.2, y - o2.y); } }],
});

// ------------------------------------------------------------------ CONE
registerType({
  type: 'cone', label: 'Cone',
  defaults: (a) => ({ x: at(a)[0], y: at(a)[1] - 1.5, r: 1.5, h: 3.2, ratio: 0.3, hiddenEdges: true, heightLine: true, radiusLine: true, rLabel: '5 cm', hLabel: '12 cm', sLabel: '', ...strokeDefaults, ...fillDefaults('#cfe2f3', 0.6), ...textDefaults }),
  fields: [
    ...posFields('x', 'y', 'Centre of base'),
    { type: 'row', label: 'Size (cm)', fields: [{ key: 'r', label: 'Radius', type: 'number', step: 0.1 }, { key: 'h', label: 'Height', type: 'number', step: 0.1 }] },
    { key: 'ratio', label: 'Ellipse flatness', type: 'range', min: 0.1, max: 0.6, step: 0.02 },
    { key: 'heightLine', label: 'Show perpendicular height', type: 'checkbox' },
    { key: 'radiusLine', label: 'Show radius', type: 'checkbox' },
    { type: 'row', label: 'Labels', fields: [{ key: 'rLabel', label: 'Radius', type: 'text' }, { key: 'hLabel', label: 'Height', type: 'text' }, { key: 'sLabel', label: 'Slant', type: 'text' }] },
    ...commonFields(),
  ],
  render(o) {
    const t = T(o), ry = o.r * o.ratio, b = [o.x, o.y], apex = [o.x, o.y + o.h];
    // tangent points of the slant lines on the base ellipse
    const k = (ry * ry) / o.h;
    const ty = Math.min(ry * 0.99, k), tx = o.r * Math.sqrt(Math.max(0, 1 - (ty * ty) / (ry * ry)));
    const L = [o.x - tx, o.y + ty], R = [o.x + tx, o.y + ty];
    const aL = Math.atan2(ty / ry, -tx / o.r) * 180 / Math.PI, aR = Math.atan2(ty / ry, tx / o.r) * 180 / Math.PI;
    const front = [];
    for (let i = 0; i <= 36; i++) { const a = (aL + ((360 + aR - aL) * i) / 36) * Math.PI / 180; front.push([o.x + o.r * Math.cos(a), o.y + ry * Math.sin(a)]); }
    const out = [face([apex, ...front], o)];
    out.push({ k: 'path', pts: [L, apex], ...S(o), part: 'eL' }, { k: 'path', pts: [R, apex], ...S(o), part: 'eR' });
    out.push({ k: 'arc', c: b, rx: o.r, ry, a0: aL, a1: 360 + aR, ...S(o), part: 'edges' });
    if (o.hiddenEdges) out.push({ k: 'arc', c: b, rx: o.r, ry, a0: aR, a1: aL, ...S(o), dash: 'dashed', part: 'hidden' });
    if (o.heightLine) {
      out.push({ k: 'path', pts: [b, apex], ...S(o), dash: 'dashed', part: 'height' });
      const s = 0.18; out.push({ k: 'path', pts: [[o.x + s, o.y], [o.x + s, o.y + s], [o.x, o.y + s]], ...S(o), lw: 0.6, dash: 'solid' });
      out.push(sideLabel(b, apex, o.hLabel, 1, t, 0.12, 'hlabel'));
    }
    if (o.radiusLine) { out.push({ k: 'path', pts: [b, [o.x + o.r, o.y]], ...S(o), dash: 'solid', part: 'radius' }); out.push(sideLabel(b, [o.x + o.r, o.y], o.rLabel, -1, t, 0.12, 'rlabel')); }
    out.push(sideLabel(R, apex, o.sLabel, 1, t, 0.12, 'slabel'));
    return out.filter(Boolean);
  },
  handles: (o) => [{ p: [o.x + o.r, o.y], set: (o2, [x]) => { o2.r = Math.max(0.2, x - o2.x); } }, { p: [o.x, o.y + o.h], set: (o2, [, y]) => { o2.h = Math.max(0.3, y - o2.y); } }],
});

// ------------------------------------------------------------------ SQUARE-BASED PYRAMID
registerType({
  type: 'pyramid', label: 'Pyramid',
  defaults: (a) => ({ x: at(a)[0] - 1.5, y: at(a)[1] - 1.5, w: 3, d: 3, h: 3.2, angle: 35, depthScale: 0.5, hiddenEdges: true, heightLine: true, wLabel: '6 cm', dLabel: '6 cm', hLabel: '8 cm', ...strokeDefaults, ...fillDefaults('#cfe2f3', 0.6), ...textDefaults }),
  fields: [
    ...posFields('x', 'y', 'Front bottom-left corner'),
    { type: 'row', label: 'Size (cm)', fields: [{ key: 'w', label: 'Width', type: 'number', step: 0.1 }, { key: 'd', label: 'Depth', type: 'number', step: 0.1 }, { key: 'h', label: 'Height', type: 'number', step: 0.1 }] },
    { key: 'heightLine', label: 'Show perpendicular height', type: 'checkbox' },
    { type: 'row', label: 'Labels', fields: [{ key: 'wLabel', label: 'Width', type: 'text' }, { key: 'dLabel', label: 'Depth', type: 'text' }, { key: 'hLabel', label: 'Height', type: 'text' }] },
    ...obliqueFields(), ...commonFields(),
  ],
  render(o) {
    const D = depthVec(o), t = T(o);
    const A = [o.x, o.y], B = [o.x + o.w, o.y], B2 = add(B, D), A2 = add(A, D);
    const centre = add([o.x + o.w / 2, o.y], mul(D, 0.5)), apex = add(centre, [0, o.h]);
    const out = [face([A, B, apex], o), face([B, B2, apex], o)];
    out.push(...edges([[A, B, 'AB'], [B, B2, 'BC'], [A, apex, 'AE'], [B, apex, 'BE'], [B2, apex, 'CE']], o));
    if (o.hiddenEdges) out.push(...edges([[A, A2, 'AD'], [A2, B2, 'DC'], [A2, apex, 'DE']], o, true));
    if (o.heightLine) { out.push({ k: 'path', pts: [centre, apex], ...S(o), dash: 'dashed', part: 'height' }); out.push(sideLabel(centre, apex, o.hLabel, -1, t, 0.12, 'hlabel')); }
    out.push(sideLabel(A, B, o.wLabel, -1, t, 0.12, 'wlabel'), sideLabel(B, B2, o.dLabel, -1, t, 0.12, 'dlabel'));
    return out.filter(Boolean);
  },
  handles: (o) => {
    const D = depthVec(o), centre = add([o.x + o.w / 2, o.y], mul(D, 0.5));
    return [
      { p: [o.x + o.w, o.y], set: (o2, [x]) => { o2.w = Math.max(0.2, x - o2.x); } },
      depthHandle(o, [o.x + o.w, o.y]),
      // the apex: drag up or down to change the height (like the cone)
      { p: add(centre, [0, o.h]), set: (o2, [, y]) => { o2.h = Math.max(0.3, Math.round((y - centre[1]) * 10) / 10); } },
    ];
  },
});

// ------------------------------------------------------------------ SPHERE / HEMISPHERE
registerType({
  type: 'sphere', label: 'Sphere',
  defaults: (a) => ({ x: at(a)[0], y: at(a)[1], r: 2, ratio: 0.3, hemi: !!a?.hemi, hiddenEdges: true, radiusLine: true, rLabel: '7 cm', ...strokeDefaults, ...fillDefaults('#cfe2f3', 0.6), ...textDefaults }),
  fields: [
    ...posFields('x', 'y', 'Centre'),
    { key: 'r', label: 'Radius (cm)', type: 'number', step: 0.1 },
    { key: 'hemi', label: 'Hemisphere', type: 'checkbox' },
    { key: 'hemiDir', label: 'Hemisphere faces', type: 'segmented', options: [['down', '◡ Bowl (flat face on top)'], ['up', '◠ Dome (flat face at the bottom)']], show: (o) => o.hemi },
    { key: 'ratio', label: 'Equator flatness', type: 'range', min: 0.1, max: 0.6, step: 0.02 },
    { key: 'radiusLine', label: 'Show radius', type: 'checkbox' },
    { key: 'rLabel', label: 'Radius label', type: 'text' },
    ...commonFields(),
  ],
  render(o) {
    const c = [o.x, o.y], ry = o.r * o.ratio, t = T(o), out = [];
    if (o.hemi && o.hemiDir === 'up') {
      // dome: curved surface above, flat circular face at the bottom (its back half hidden)
      out.push({ k: 'arc', c, rx: o.r, a0: 0, a1: 180, pie: false, color: 'none', ...F(o), fillable: true, part: 'faces' });
      out.push({ k: 'arc', c, rx: o.r, ry, a0: 180, a1: 360, color: 'none', ...F(o), fillable: true, part: 'faces' });
      out.push({ k: 'arc', c, rx: o.r, a0: 0, a1: 180, ...S(o), part: 'edges' });
      out.push({ k: 'arc', c, rx: o.r, ry, a0: 180, a1: 360, ...S(o), part: 'equator' });
      if (o.hiddenEdges) out.push({ k: 'arc', c, rx: o.r, ry, a0: 0, a1: 180, ...S(o), dash: 'dashed', part: 'hidden' });
    } else if (o.hemi) {
      out.push({ k: 'arc', c, rx: o.r, a0: 180, a1: 360, pie: false, color: 'none', ...F(o), fillable: true, part: 'faces' });
      out.push({ k: 'arc', c, rx: o.r, a0: 180, a1: 360, ...S(o), part: 'edges' });
      out.push({ k: 'ellipse', c, rx: o.r, ry, ...S(o), ...F(o), fillable: true, part: 'edges' });
    } else {
      out.push({ k: 'ellipse', c, rx: o.r, ry: o.r, ...S(o), ...F(o), fillable: true, part: 'edges' });
      out.push({ k: 'arc', c, rx: o.r, ry, a0: 180, a1: 360, ...S(o), part: 'equator' });
      if (o.hiddenEdges) out.push({ k: 'arc', c, rx: o.r, ry, a0: 0, a1: 180, ...S(o), dash: 'dashed', part: 'hidden' });
    }
    if (o.radiusLine) {
      out.push({ k: 'path', pts: [c, [o.x + o.r, o.y]], ...S(o), dash: 'solid', part: 'radius' }, { k: 'dot', p: c, r: 1.2, color: o.color, part: 'radius' });
      if (o.rLabel) out.push({ k: 'text', p: [o.x + o.r / 2, o.y + 0.06], anchor: 'south', text: o.rLabel, ...t, part: 'rlabel' });
    }
    void labelOffset; void norm; void sub;
    return out;
  },
  handles: (o) => [{ p: [o.x + o.r, o.y], set: (o2, [x]) => { o2.r = Math.max(0.2, x - o2.x); } }],
});

function place(label, icon, type, off, extra = {}) {
  return { label, icon, steps: ['place'], hint: [`Click where the ${label.toLowerCase()} should go`], make: ([a], api) => api.create(type, { x: a.w[0] + off[0], y: a.w[1] + off[1], ...extra }) };
}

registerModule({
  id: 'solids', name: '3D Solids', icon: '🧊',
  tools: [
    place('Cuboid', '⬛', 'cuboid', [-2, -1.5]), place('Triangular prism', '◭', 'prism', [-2, -1.5]), place('Cylinder', '⌭', 'cylinder', [0, -1.5]),
    place('Cone', '△', 'cone', [0, -1.5]), place('Pyramid', '⏶', 'pyramid', [-1.5, -1.5]), place('Sphere', '●', 'sphere', [0, 0]),
    place('Hemisphere', '◓', 'sphere', [0, 0], { hemi: true }), place('Hemisphere (dome)', '◒', 'sphere', [0, 0], { hemi: true, hemiDir: 'up' }),
  ],
  templates: [
    { name: 'Cuboid (volume)', build: () => [{ type: 'cuboid', props: {} }] },
    { name: 'Cube', build: () => [{ type: 'cuboid', props: { w: 3, h: 3, d: 3, depthScale: 0.6, wLabel: '5 cm', hLabel: '', dLabel: '' } }] },
    { name: 'Triangular prism', build: () => [{ type: 'prism', props: {} }] },
    { name: 'Cylinder', build: () => [{ type: 'cylinder', props: {} }] },
    { name: 'Cone', build: () => [{ type: 'cone', props: {} }] },
    { name: 'Square-based pyramid', build: () => [{ type: 'pyramid', props: {} }] },
    { name: 'Hemisphere', build: () => [{ type: 'sphere', props: { hemi: true } }] },
    { name: 'Hemisphere (dome)', build: () => [{ type: 'sphere', props: { hemi: true, hemiDir: 'up' } }] },
  ],
});

const SOLID_PARTS = { edges: 'Edges', hidden: 'Hidden edges', faces: 'Faces', height: 'Height line', radius: 'Radius', equator: 'Equator', wlabel: 'Width label', hlabel: 'Height label', dlabel: 'Depth / length label', rlabel: 'Radius label', slabel: 'Slant label' };
const SOLID_TEXT = { wlabel: 'wLabel', hlabel: 'hLabel', dlabel: 'dLabel', rlabel: 'rLabel', slabel: 'sLabel' };
const COUNT = (label, key) => ({ key, label, type: 'stepper', min: 0, max: 3 });
for (const t of ['cuboid', 'prism', 'cylinder', 'cone', 'pyramid', 'sphere']) {
  const def = TYPES[t], render = def.render;
  Object.assign(def, {
    render(o, ctx) { return withMarks(o, render.call(def, o, ctx)); },
    partName: (o, p) => SOLID_PARTS[p] || (/^e[LR]$/.test(p) ? (t === 'cone' ? `Slant edge ${p === 'eL' ? 'left' : 'right'}` : `Side ${p === 'eL' ? 'left' : 'right'}`) : /^e[A-H]{2}$/.test(p) ? `Edge ${p.slice(1)}` : p),
    partGroup: (o, p) => (/^e/.test(p) ? 'Edges' : null),
    textKey: (o, p) => SOLID_TEXT[p] ?? null,
    // any straight edge or line can have equal-length ticks and parallel arrows
    partFields: (o, p) => {
      const prim = render.call(def, o).find((q) => q && q.part === p && q.k === 'path' && q.pts?.length === 2);
      return prim ? [COUNT('Equal-length ticks', `marks.${p}.ticks`), COUNT('Parallel arrows', `marks.${p}.arrows`)] : [];
    },
  });
}
