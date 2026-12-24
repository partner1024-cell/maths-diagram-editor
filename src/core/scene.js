// Turns the list of objects into primitives (shared by the canvas preview, thumbnails and TikZ export).
//
// PARTS: every primitive a type returns may carry `part: 'side0'`, `part: 'label'` ... Parts can be
// selected individually on the canvas and styled through `obj.ps[part]` overrides:
//   { color, lw, dash, opacity, fill, fillOpacity, arrow, textColor, size, bold, text, dx, dy, r, hide }
//
// SLOTS: geometric types store points as "slots" { x, y, ref?: { id, part } }. A slot with a ref follows a
// point part of another object (e.g. a triangle vertex), so constructions stay attached, GeoGebra-style.
import { TYPES } from './registry.js';
import { buildTikz } from './render-tikz.js';

/** Coordinate mapping for an axes object (graph units <-> world cm). */
export function graphFrame(ax) {
  const k = ax.xPi ? Math.PI : 1;
  const X0 = ax.xmin * k, X1 = ax.xmax * k, Y0 = ax.ymin, Y1 = ax.ymax;
  const sx = ax.width / (X1 - X0 || 1), sy = ax.height / (Y1 - Y0 || 1);
  return {
    X0, X1, Y0, Y1, sx, sy, k,
    toW: (gx, gy) => [ax.x + (gx - X0) * sx, ax.y + (gy - Y0) * sy],
    fromW: (wx, wy) => [X0 + (wx - ax.x) / sx, Y0 + (wy - ax.y) / sy],
  };
}

export function makeContext(objects) {
  const byId = new Map(objects.map((o) => [o.id, o]));
  let depth = 0;
  const ctx = {
    objects,
    byId,
    /** frame of the axes this object belongs to (or null) */
    frameOf(obj) {
      const ax = obj.type === 'axes' ? obj : byId.get(obj.axesId);
      return ax ? graphFrame(ax) : null;
    },
    /** Named point parts of an object: { part: [x, y] } */
    pointsOf(obj) {
      const def = TYPES[obj?.type];
      if (!def?.points || depth > 8) return {};
      depth++;
      try {
        const pts = def.points(obj, ctx) || {}, g = gxfOf(obj, ctx);
        return g ? Object.fromEntries(Object.entries(pts).map(([k, v]) => [k, gxfApply(g, v)])) : pts;
      } finally { depth--; }
    },
    /** Named line parts of an object: { part: [a, b] } */
    linesOf(obj) {
      const def = TYPES[obj?.type];
      if (!def?.lines || depth > 8) return {};
      depth++;
      try {
        const ls = def.lines(obj, ctx) || {}, g = gxfOf(obj, ctx);
        return g ? Object.fromEntries(Object.entries(ls).map(([k, v]) => [k, v.map((q) => gxfApply(g, q))])) : ls;
      } finally { depth--; }
    },
    /** Resolve a slot ({x,y,ref?} or [x,y]) to world coordinates. */
    pt(slot) {
      if (!slot) return [0, 0];
      if (Array.isArray(slot)) return slot;
      if (slot.ref) {
        const p = ctx.pointsOf(byId.get(slot.ref.id))[slot.ref.part];
        if (p) return p;
      }
      if (slot.on) { const p = ctx.onPt(slot.on); if (p) return p; }
      return [slot.x ?? 0, slot.y ?? 0];
    },
    /** A point stuck to a line ({id, part, t}: t = 0…1 along it) or to a graph ({id, fx}: at that x). */
    onPt(on) {
      const o = byId.get(on.id);
      if (!o || depth > 12) return null;
      depth++;
      try {
        if (on.part) {
          const L = ctx.line(on);
          return L ? [L[0][0] + (L[1][0] - L[0][0]) * on.t, L[0][1] + (L[1][1] - L[0][1]) * on.t] : null;
        }
        const F = TYPES[o.type]?.curveFrame?.(o, ctx);
        const y = F ? F.f(+on.fx) : NaN;
        return isFinite(y) ? F.toW(+on.fx, y) : null;
      } finally { depth--; }
    },
    /** true if the object or anything it sits inside is hidden */
    isHidden(obj) {
      for (let o = obj, d = 0; o && d < 20; d++) {
        if (o.hidden) return true;
        o = byId.get(TYPES[o.type]?.space === 'graph' ? o.axesId : o.parentId);
      }
      return false;
    },
    line(ref) {
      if (!ref) return null;
      return ctx.linesOf(byId.get(ref.id))[ref.part] || null;
    },
  };
  return ctx;
}

const isStroked = (p) => p.color !== 'none' && (p.lw ?? 0.8) > 0 && p.k !== 'text' && p.k !== 'dot' && p.k !== 'region';

/** Apply per-part overrides (obj.ps) and object opacity to a type's primitives. */
export function applyOverrides(prims, obj) {
  const ps = obj.ps || {};
  const out = [];
  for (const p0 of prims) {
    const part = p0.part || 'main';
    const o = ps[part];
    const p = { ...p0, part };
    if (obj.arrowSize != null && p.k === 'path') p.arrowSize = obj.arrowSize;
    // object-wide line / text opacity (from the toolbar)
    if (obj.lineOpacity != null && p.k !== 'text' && p.k !== 'hit') p.drawOpacity = obj.lineOpacity;
    if (obj.textOpacity != null && p.k === 'text') p.textOpacity = obj.textOpacity;
    if (o?.lineOpacity != null && p.k !== 'text') p.drawOpacity = o.lineOpacity;
    if (o) {
      if (o.hide) continue;
      if (p.k === 'text') {
        if (o.textColor) p.color = o.textColor;
        if (o.size) p.size = o.size;
        if (o.bold != null) p.bold = o.bold;
        if (o.italic != null) p.italic = o.italic;
        if (o.underline != null) p.underline = o.underline;
        if (o.align) p.align = o.align;
        if (o.textOpacity != null) p.textOpacity = o.textOpacity;
        if (o.pad != null) p.pad = o.pad;
        if (o.borderW != null) p.borderW = o.borderW;
        if (o.text != null) p.text = o.text;
        if (o.font) p.font = o.font;
        const wasBoxed = !!(p.bg || p.border);
        if (o.bg) p.bg = o.bg === 'none' ? undefined : o.bg;
        if (o.border) p.border = o.border === 'none' ? undefined : o.border;
        // a label given a box moves out a little so the box doesn't cover its point or line
        if (!wasBoxed && (p.bg || p.border) && p.away) p.p = [p.p[0] + p.away[0] * 0.13, p.p[1] + p.away[1] * 0.13];
        if (o.dx || o.dy) p.p = [p.p[0] + (o.dx || 0), p.p[1] + (o.dy || 0)];
      } else if (p.k === 'dot') {
        if (o.color) p.color = o.color;
        if (o.r) p.r = o.r;
        if (o.open != null) p.open = o.open;
      } else if (p.k !== 'hit') {
        if (isStroked(p)) {
          if (o.color) p.color = o.color;
          if (o.lw != null) p.lw = o.lw;
          if (o.dash && !p.fixedDash) p.dash = o.dash;
          if (o.arrow && p.arrowable) p.arrow = o.arrow;
          if (o.arrowSize != null) p.arrowSize = o.arrowSize;
        }
        if ((p.fill && p.fill !== 'none') || p.fillable) {
          if (o.fill) p.fill = o.fill;
          if (o.fillOpacity != null) p.fillOpacity = o.fillOpacity;
          if (p.fillable && !p.fill && o.fill) p.fill = o.fill;
        }
      }
      if (o.opacity != null && p.k !== 'hit') p.opacity = (p.opacity ?? 1) * o.opacity;
    }
    if (obj.opacity != null && obj.opacity < 1 && p.k !== 'hit') p.opacity = (p.opacity ?? 1) * obj.opacity;
    out.push(p);
  }
  return out;
}

// ---------- generic rotate / flip (for objects without their own transform) ----------
// obj.gxf = [a, b, c, d, e, f]: x' = a·x + b·y + e, y' = c·x + d·y + f, where [a b; c d] is a 90° rotation or a reflection.
export const gxfApply = (g, [x, y]) => [g[0] * x + g[1] * y + g[4], g[2] * x + g[3] * y + g[5]];
export const gxfLinear = (g, [x, y]) => [g[0] * x + g[1] * y, g[2] * x + g[3] * y];
export function gxfInverse(g) {
  const det = g[0] * g[3] - g[1] * g[2];
  const a = g[3] / det, b = -g[1] / det, c = -g[2] / det, d = g[0] / det;
  return [a, b, c, d, -(a * g[4] + b * g[5]), -(c * g[4] + d * g[5])];
}
/** g2 after g1 */
export const gxfCompose = (g2, g1) => [
  g2[0] * g1[0] + g2[1] * g1[2], g2[0] * g1[1] + g2[1] * g1[3], g2[2] * g1[0] + g2[3] * g1[2], g2[2] * g1[1] + g2[3] * g1[3],
  g2[0] * g1[4] + g2[1] * g1[5] + g2[4], g2[2] * g1[4] + g2[3] * g1[5] + g2[5],
];
const ANCHOR_VEC = { north: [0, 1], south: [0, -1], east: [1, 0], west: [-1, 0], 'north east': [1, 1], 'north west': [-1, 1], 'south east': [1, -1], 'south west': [-1, -1] };
function mapAnchor(g, a) {
  const v = ANCHOR_VEC[a];
  if (!v) return a;
  const [x, y] = gxfLinear(g, v), sx = Math.abs(x) < 1e-9 ? 0 : Math.sign(x), sy = Math.abs(y) < 1e-9 ? 0 : Math.sign(y);
  return [sy > 0 ? 'north' : sy < 0 ? 'south' : '', sx > 0 ? 'east' : sx < 0 ? 'west' : ''].filter(Boolean).join(' ') || 'center';
}
/** Map a direction angle (degrees) through the linear part. */
const mapAng = (g, deg) => { const r = (deg * Math.PI) / 180, v = gxfLinear(g, [Math.cos(r), Math.sin(r)]); return (Math.atan2(v[1], v[0]) * 180) / Math.PI; };
export function transformPrims(prims, g) {
  // g may include a resize: angles follow the turn / flip only, radii take the scale
  const P = (q) => gxfApply(g, q), det = g[0] * g[3] - g[1] * g[2], swap = Math.abs(g[1]) > Math.abs(g[0]);
  const sg = g.map((v, i) => (i < 4 ? (Math.abs(v) < 1e-12 ? 0 : Math.sign(v)) : 0));
  const kx = swap ? Math.abs(g[1]) : Math.abs(g[0]), ky = swap ? Math.abs(g[2]) : Math.abs(g[3]);
  return prims.map((p0) => {
    const p = { ...p0 };
    if (p.pts) p.pts = p.pts.map(P);
    if (p.p) p.p = P(p.p);
    if (p.c) p.c = P(p.c);
    if (p.k === 'text' && p.anchor) p.anchor = mapAnchor(g, p.anchor);
    if (p.k === 'arc' || p.k === 'ellipse') {
      const rx0 = p.rx, ry0 = p.ry ?? p.rx;
      if (swap) { p.rx = ry0 * kx; p.ry = rx0 * ky; } else { p.rx = rx0 * kx; p.ry = ry0 * ky; }
      if (p.k === 'arc') {
        // the angles are parameter angles of the (possibly swapped) ellipse
        const a0 = Math.round(mapAng(sg, p.a0) * 1e6) / 1e6;
        p.a1 = a0 + det * (p.a1 - p.a0); p.a0 = a0;
        if (det < 0) { const t = p.a0; p.a0 = p.a1; p.a1 = t; }
      }
    }
    if (p.k === 'region') {
      const [x0, y0, x1, y1] = p.box, q0 = P([x0, y0]), q1 = P([x1, y1]);
      p.box = [Math.min(q0[0], q1[0]), Math.min(q0[1], q1[1]), Math.max(q0[0], q1[0]), Math.max(q0[1], q1[1])];
      p.incl = (p.incl || []).map((c) => ({ ...c, c: P(c.c) })); p.excl = (p.excl || []).map((c) => ({ ...c, c: P(c.c) }));
    }
    return p;
  });
}
/** The generic transform that applies to an object: its own, or (graph objects) its axes'. */
export function gxfOf(obj, ctx) {
  if (obj.gxf) return obj.gxf;
  if (TYPES[obj.type]?.space === 'graph' && ctx) return ctx.byId.get(obj.axesId)?.gxf || null;
  return null;
}

export function renderObject(obj, ctx) {
  const def = TYPES[obj.type];
  if (!def || obj.hidden || ctx?.isHidden?.(obj)) return [];
  try {
    const g = gxfOf(obj, ctx);
    const raw = (def.render(obj, ctx) || []).filter(Boolean);
    return applyOverrides(g ? transformPrims(raw, g) : raw, obj);
  } catch (e) {
    console.warn('Render failed for', obj, e);
    return [];
  }
}

/** Before deleting an object, convert references to it into fixed coordinates. */
export function detachRefs(objects, deletedId) {
  const ctx = makeContext(objects);
  const visit = (o, fn) => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach((x) => visit(x, fn)); return; }
    fn(o);
    Object.values(o).forEach((v) => visit(v, fn));
  };
  return objects.filter((o) => o.id !== deletedId).map((o) => {
    let changed = false;
    const c = structuredClone(o);
    visit(c, (s) => {
      if (s.ref && s.ref.id === deletedId) {
        if ('x' in s || 'y' in s) { const p = ctx.pt(s); s.x = p[0]; s.y = p[1]; }
        delete s.ref; changed = true;
      }
      if (s.on && s.on.id === deletedId) {
        const p = ctx.pt(s); s.x = p[0]; s.y = p[1];
        delete s.on; changed = true;
      }
    });
    return changed ? c : o;
  });
}

export function sceneToTikz(objects, settings = {}) {
  const ctx = makeContext(objects);
  const items = objects.map((o) => ({
    comment: o.name || TYPES[o.type]?.label || o.type,
    prims: renderObject(o, ctx),
  }));
  return buildTikz(items, settings);
}
