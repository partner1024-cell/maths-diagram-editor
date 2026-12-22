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
      try { return def.points(obj, ctx) || {}; } finally { depth--; }
    },
    /** Named line parts of an object: { part: [a, b] } */
    linesOf(obj) {
      const def = TYPES[obj?.type];
      if (!def?.lines || depth > 8) return {};
      depth++;
      try { return def.lines(obj, ctx) || {}; } finally { depth--; }
    },
    /** Resolve a slot ({x,y,ref?} or [x,y]) to world coordinates. */
    pt(slot) {
      if (!slot) return [0, 0];
      if (Array.isArray(slot)) return slot;
      if (slot.ref) {
        const p = ctx.pointsOf(byId.get(slot.ref.id))[slot.ref.part];
        if (p) return p;
      }
      return [slot.x ?? 0, slot.y ?? 0];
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
    if (o) {
      if (o.hide) continue;
      if (p.k === 'text') {
        if (o.textColor) p.color = o.textColor;
        if (o.size) p.size = o.size;
        if (o.bold != null) p.bold = o.bold;
        if (o.text != null) p.text = o.text;
        if (o.font) p.font = o.font === 'serif' ? undefined : o.font;
        if (o.bg) p.bg = o.bg === 'none' ? undefined : o.bg;
        if (o.border) p.border = o.border === 'none' ? undefined : o.border;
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

export function renderObject(obj, ctx) {
  const def = TYPES[obj.type];
  if (!def || obj.hidden || ctx?.isHidden?.(obj)) return [];
  try {
    return applyOverrides((def.render(obj, ctx) || []).filter(Boolean), obj);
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
