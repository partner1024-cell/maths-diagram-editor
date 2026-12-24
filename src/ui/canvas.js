// Interactive WYSIWYG canvas.
//  • Move mode: click an object to select it (drag to move). Click it again to select the part under the
//    cursor (a side, vertex, label, angle mark...). Labels can be dragged. Blue handles reshape.
//  • Tool mode (GeoGebra-style): click points on the canvas to construct. Clicks snap to the grid and to
//    existing points – snapping to a point attaches the new object to it.
import { TYPES } from '../core/registry.js';
import { makeContext, renderObject, gxfOf, gxfApply, gxfInverse } from '../core/scene.js';
import { primsToSVG, primsBBox } from '../core/render-svg.js';
import { nextLetter } from '../modules/shapes.js';
import { rotateAbout, scaleAbout } from '../modules/common.js';

const NS = 'http://www.w3.org/2000/svg';
const clone = (o) => structuredClone(o);
const r2 = (v) => Math.round(v * 1000) / 1000;
const getPath = (o, path) => (path ? path.split('.').reduce((a, k) => a?.[k], o) : o);
const SNAP_PX = 11;

function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

export class Canvas {
  constructor(host, store, editor) {
    this.host = host;
    this.store = store;
    this.editor = editor;
    this.view = { s: 45, tx: 0, ty: 0 }; // px per cm, screen offset of world origin
    this.svg = document.createElementNS(NS, 'svg');
    this.svg.classList.add('mde-canvas');
    this.svg.innerHTML = '<defs class="mde-defs"></defs><rect class="mde-subdots" width="100%" height="100%"/><rect class="mde-dots" width="100%" height="100%"/><g class="mde-world"></g><g class="mde-preview"></g><g class="mde-overlay"></g>';
    host.appendChild(this.svg);
    this.defs = this.svg.querySelector('.mde-defs');
    this.dotsRect = this.svg.querySelector('.mde-dots');
    this.subRect = this.svg.querySelector('.mde-subdots');
    this.worldG = this.svg.querySelector('.mde-world');
    this.previewG = this.svg.querySelector('.mde-preview');
    this.overlayG = this.svg.querySelector('.mde-overlay');
    this.hint = document.createElement('div');
    this.hint.className = 'mde-hint';
    host.appendChild(this.hint);
    this.tool = null; // active construction tool
    this.picks = [];
    this.cursor = null; // { screen:[x,y], pick }
    this.drag = null;
    this._bind();
    new ResizeObserver(() => { if (!this._centred) this.centreOn([0, 0]); this.render(); }).observe(host);
  }

  get rect() { return this.svg.getBoundingClientRect(); }
  centreOn([x, y]) {
    const r = this.rect;
    if (!r.width) return;
    this.view.tx = r.width / 2 - x * this.view.s;
    this.view.ty = r.height / 2 + y * this.view.s;
    this._centred = true;
  }
  toWorld(cx, cy) { const r = this.rect; return [(cx - r.left - this.view.tx) / this.view.s, (this.view.ty - (cy - r.top)) / this.view.s]; }
  toScreen([x, y]) { return [this.view.tx + x * this.view.s, this.view.ty - y * this.view.s]; }
  centre() {
    const r = this.rect;
    const [x, y] = this.toWorld(r.left + r.width / 2, r.top + r.height / 2);
    return [Math.round(x), Math.round(y)];
  }

  // ---------------------------------------------------------------- tools
  /** Templates: a faint copy follows the pointer; click to drop it there (Esc cancels). */
  startPlacing(tpl, objs) {
    if (this.tool) this.setTool(null);
    const ctx = makeContext(objs);
    const prims = objs.flatMap((o) => renderObject(o, ctx));
    const [x0, y0, x1, y1] = primsBBox(prims);
    this.placing = { tpl, svg: primsToSVG(prims), c: isFinite(x0) ? [(x0 + x1) / 2, (y0 + y1) / 2] : [0, 0], at: null };
    this.svg.classList.add('placing');
    this.hint.innerHTML = `<b>${tpl.name}</b> · click where it should go <span>· Esc to cancel</span>`;
    this.hint.style.display = 'block';
    this._renderPreview();
  }
  stopPlacing() {
    if (!this.placing) return;
    this.placing = null;
    this.svg.classList.remove('placing');
    this.hint.style.display = 'none';
    this._renderPreview();
  }
  setTool(tool) {
    if (tool) this.stopPlacing();
    this.tool = tool;
    this.picks = [];
    this.lockTool = false;
    this.svg.classList.toggle('tool-mode', !!tool);
    if (tool) this.store.select(null);
    this._updateHint();
    this.render();
    this.editor.onToolChange?.(tool);
  }
  _updateHint() {
    const t = this.tool;
    if (!t) { this.hint.style.display = 'none'; return; }
    const h = typeof t.hint === 'function' ? t.hint(this.picks) : t.hint[Math.min(this.picks.length, t.hint.length - 1)];
    this.hint.innerHTML = `<b>${t.label}</b> · ${h} <span>· Esc to cancel</span>`;
    this.hint.style.display = 'block';
  }
  _needed() {
    const t = this.tool;
    if (Array.isArray(t.steps)) return t.steps.length;
    if (t.steps === 'angle') return this.picks[0]?.kind === 'line' ? 2 : 3;
    return Infinity; // poly / gpoly: until finished
  }
  _kind() {
    const t = this.tool;
    if (Array.isArray(t.steps)) return t.steps[this.picks.length];
    if (t.steps === 'angle') return !this.picks.length ? 'ptline' : this.picks[0].kind === 'line' ? 'line' : 'pt';
    if (t.steps === 'poly') return 'pt';
    if (t.steps === 'glines') return 'gline';
    return 'graph';
  }

  /** Snapping is to whole units, or to the sub-dots if they are switched on. */
  _snapStep() { return this.store.settings.snap && !this._shift ? (this.store.settings.subGrid || 1) : 0; }
  _snapVal(v, step) { return step > 0 ? r2(Math.round(v / step) * step) : Math.round(v * 100) / 100; }

  /** Find the nearest named point / line of any object (excluding `skipId`). */
  _nearest(screen, { points = true, lines = false, skipId = null } = {}) {
    const ctx = this.ctx || makeContext(this.store.objects);
    let best = null;
    for (const o of this.store.objects) {
      if (o.id === skipId) continue;
      if (points) {
        for (const [part, p] of Object.entries(ctx.pointsOf(o))) {
          const s = this.toScreen(p), d = Math.hypot(s[0] - screen[0], s[1] - screen[1]);
          if (d < SNAP_PX && (!best || d < best.d)) best = { kind: 'pt', d, ref: { id: o.id, part }, w: p };
        }
      }
    }
    if (best || !lines) return best;
    for (const o of this.store.objects) {
      if (o.id === skipId) continue;
      for (const [part, l] of Object.entries(ctx.linesOf(o))) {
        const d = segDist(screen, this.toScreen(l[0]), this.toScreen(l[1]));
        if (d < 8 && (!best || d < best.d)) best = { kind: 'line', d, ref: { id: o.id, part }, a: l[0], b: l[1] };
      }
    }
    return best;
  }

  _axesAt(w) {
    const ctx = this.ctx || makeContext(this.store.objects);
    const list = this.store.objects.filter((o) => o.type === 'axes');
    for (let i = list.length - 1; i >= 0; i--) {
      const a = list[i];
      if (w[0] >= a.x - 0.3 && w[0] <= a.x + a.width + 0.3 && w[1] >= a.y - 0.3 && w[1] <= a.y + a.height + 0.3) return { ax: a, F: ctx.frameOf(a) };
    }
    return null;
  }

  /** Turn a screen position into a pick for the current step. */
  _pickAt(clientX, clientY) {
    const r = this.rect, screen = [clientX - r.left, clientY - r.top];
    const w = this.toWorld(clientX, clientY);
    let kind = this._kind();
    const step = this._snapStep();
    const freeW = [this._snapVal(w[0], step), this._snapVal(w[1], step)];
    if (kind === 'curve') return this._pickCurve(screen, w);
    if (kind === 'gline') return this._pickGLine(screen, w);
    if (kind === 'graph' || kind === 'axes' || (kind === 'ptg' && this._axesAt(w))) {
      const A = this._axesAt(w);
      if (!A) return kind === 'axes' ? { kind: 'axes', axesId: null, w: freeW } : { kind: 'none', w };
      if (kind !== 'axes') {
        // snap to where graphs cross each other or the axes, then onto a graph line
        const sp = this._graphSnap(A, screen);
        if (sp) return { kind: 'g', axesId: A.ax.id, g: [sp[0], sp[1]], onFn: sp.fnId || null, w: A.F.toW(sp[0], sp[1]), snapped: true, hl: sp.fnId ? { id: sp.fnId, curve: true } : null };
      }
      const g = A.F.fromW(w[0], w[1]), st = this.store.settings.snap && !this._shift ? A.ax.snapStep || 0 : 0; // Shift: place freely
      const gs = [this._snapVal(g[0], st), this._snapVal(g[1], st)];
      return { kind: 'g', axesId: A.ax.id, g: gs, w: A.F.toW(gs[0], gs[1]) };
    }
    if (kind === 'ptg') kind = 'place';
    if (kind === 'line') {
      const n = this._nearest(screen, { points: false, lines: true });
      return n || { kind: 'none', w };
    }
    const n = this._nearest(screen, { points: true, lines: kind === 'ptline' });
    if (n?.kind === 'line') return n;
    if (n) {
      if (kind === 'place') return { kind: 'pt', slot: { x: r2(n.w[0]), y: r2(n.w[1]) }, w: n.w, snapped: true };
      return { kind: 'pt', slot: { x: r2(n.w[0]), y: r2(n.w[1]), ref: n.ref }, w: n.w, snapped: true };
    }
    // on a line or a graph: the point goes exactly where you click and stays stuck to it (Shift: ignore lines)
    if (!this._shift) {
      const on = this._onLineOrCurve(screen);
      // a grid dot that lies on the line, close to the pointer, wins (so neat positions are easy to hit)
      if (on?.on.part && step) {
        const L = (this.ctx || makeContext(this.store.objects)).line(on.on), fs = this.toScreen(freeW);
        if (L && Math.hypot(fs[0] - screen[0], fs[1] - screen[1]) < 8) {
          const vx = L[1][0] - L[0][0], vy = L[1][1] - L[0][1], L2 = vx * vx + vy * vy || 1;
          const t = ((freeW[0] - L[0][0]) * vx + (freeW[1] - L[0][1]) * vy) / L2, q = [L[0][0] + vx * t, L[0][1] + vy * t];
          if (t >= 0 && t <= 1 && Math.hypot(q[0] - freeW[0], q[1] - freeW[1]) < 1e-6) { on.on.t = Math.round(t * 1e6) / 1e6; on.w = freeW; }
        }
      }
      if (on) return { kind: 'pt', slot: { x: r2(on.w[0]), y: r2(on.w[1]), on: on.on }, w: on.w, snapped: true, hl: on.hl };
    }
    return { kind: 'pt', slot: { x: freeW[0], y: freeW[1] }, w: freeW };
  }

  /** Paint bucket: a faint fill of the region under the pointer (just that region, e.g. only the overlap). */
  _paintPreview() {
    const ph = this.paintHover, paint = this.editor.paint, o = this.store.selectedObject;
    if (!ph || !paint || !o || o.id !== paint.id) return '';
    const ghost = { ...o, fills: { [ph.region]: o.shadeColour || paint.colour }, ps: {}, opacity: 1 };
    const prims = renderObject(ghost, this.ctx).filter((p) => p.part === 'shading');
    return `<g opacity="0.45" style="pointer-events:none">${primsToSVG(prims)}</g>`;
  }

  /** Special points on a set of axes near the pointer: intersections of graphs (with each other and the axes), then the graphs themselves. */
  _graphSnap(A, screen) {
    const ctx = this.ctx || makeContext(this.store.objects), F = A.F;
    const cobjs = this.store.objects.filter((o) => (o.axesId ?? o.parentId) === A.ax.id && TYPES[o.type]?.curveFrame)
      .map((o) => ({ id: o.id, F: TYPES[o.type].curveFrame(o, ctx) })).filter((c) => c.F);
    const curves = cobjs.map((c) => c.F.f);
    if (!curves.length) return null;
    const near = (gx, gy) => { const s = this.toScreen(F.toW(gx, gy)); return Math.hypot(s[0] - screen[0], s[1] - screen[1]); };
    const pts = [];
    const roots = (h) => {
      const N = 400, out = [];
      let x0 = F.X0, y0 = h(x0);
      for (let i = 1; i <= N; i++) {
        const x1 = F.X0 + ((F.X1 - F.X0) * i) / N, y1 = h(x1);
        if (isFinite(y0) && isFinite(y1) && (y0 === 0 || y0 * y1 < 0) && Math.abs(y1 - y0) < (F.Y1 - F.Y0)) {
          let a = x0, b = x1;
          for (let k = 0; k < 50; k++) { const m = (a + b) / 2; if (h(a) * h(m) <= 0) b = m; else a = m; }
          out.push((a + b) / 2);
        }
        x0 = x1; y0 = y1;
      }
      return out;
    };
    const tidy = (v) => { const r = Math.round(v * 1e6) / 1e6; return Math.abs(r - Math.round(r)) < 1e-6 ? Math.round(r) : r; };
    curves.forEach((f, i) => {
      roots(f).forEach((x) => pts.push([x, 0])); // x-axis
      if (F.X0 <= 0 && F.X1 >= 0 && isFinite(f(0))) pts.push([0, f(0)]); // y-axis
      for (let j = i + 1; j < curves.length; j++) roots((x) => f(x) - curves[j](x)).forEach((x) => pts.push([x, f(x)]));
    });
    let best = null;
    for (const [x, y] of pts) {
      if (y < F.Y0 || y > F.Y1) continue;
      const d = near(x, y);
      if (d < SNAP_PX + 3 && (!best || d < best.d)) best = { d, g: [tidy(x), tidy(y)] };
    }
    if (best) return best.g;
    if (this._shift) return null;
    // on a graph line (anywhere along it): the nearest point of the graph – and which graph it is, so a new
    // point stays stuck to it. A new point slides smoothly; other tools keep neat grid x values when close.
    const st = this.store.settings.snap && this.tool?.steps?.[0] !== 'ptg' ? A.ax.snapStep || 0 : 0;
    let hit = null;
    for (const c of cobjs) { const n = this._nearOnCurve(c.F, screen); if (n && n.d < 10 && (!hit || n.d < hit.n.d)) hit = { c, n }; }
    if (hit) {
      let x = Math.round(hit.n.x * 1000) / 1000;
      if (st) { const xs = this._snapVal(hit.n.x, st), ys = hit.c.F.f(xs); if (isFinite(ys) && near(xs, ys) < 12) x = xs; }
      const r = [x, Math.round(hit.c.F.f(x) * 1000) / 1000]; r.fnId = hit.c.id; return r;
    }
    return null;
  }

  /** Closest point of a graph to the pointer (in screen pixels): { x, w, d }. */
  _nearOnCurve(F, screen) {
    const X0 = F.X0, X1 = F.X1;
    if (!(X1 > X0)) return null;
    const dAt = (x) => { const y = F.f(x); if (!isFinite(y) || (F.Y0 != null && (y < F.Y0 - 1e-9 || y > F.Y1 + 1e-9))) return Infinity; const s = this.toScreen(F.toW(x, y)); return Math.hypot(s[0] - screen[0], s[1] - screen[1]); };
    const N = 240;
    let bx = null, bd = Infinity;
    for (let i = 0; i <= N; i++) { const x = X0 + ((X1 - X0) * i) / N, d = dAt(x); if (d < bd) { bd = d; bx = x; } }
    if (bx == null || bd > 60) return null;
    // refine
    let h = (X1 - X0) / N;
    for (let k = 0; k < 30; k++) {
      const a = dAt(bx - h), b = dAt(bx + h);
      if (a < bd && a <= b) { bd = a; bx -= h; } else if (b < bd) { bd = b; bx += h; } else h /= 2;
    }
    return { x: bx, w: F.toW(bx, F.f(bx)), d: bd };
  }

  /** The nearest line (side, segment …) or graph to the pointer, as a place to stick a point. */
  _onLineOrCurve(screen) {
    const ctx = this.ctx || makeContext(this.store.objects);
    let best = null;
    for (const o of this.store.objects) {
      if (ctx.isHidden?.(o)) continue;
      for (const [part, l] of Object.entries(ctx.linesOf(o))) {
        const a = this.toScreen(l[0]), b = this.toScreen(l[1]);
        const vx = b[0] - a[0], vy = b[1] - a[1], L2 = vx * vx + vy * vy;
        if (L2 < 1) continue;
        const t = Math.max(0, Math.min(1, ((screen[0] - a[0]) * vx + (screen[1] - a[1]) * vy) / L2));
        const d = Math.hypot(a[0] + vx * t - screen[0], a[1] + vy * t - screen[1]);
        if (d < 9 && (!best || d < best.d)) {
          const tt = Math.round(t * 10000) / 10000;
          best = { d, on: { id: o.id, part, t: tt }, w: [l[0][0] + (l[1][0] - l[0][0]) * tt, l[0][1] + (l[1][1] - l[0][1]) * tt], hl: { id: o.id, part } };
        }
      }
      const F = TYPES[o.type]?.curveFrame?.(o, ctx);
      if (F) {
        const c = this._nearOnCurve(F, screen);
        if (c && c.d < 10 && (!best || c.d < best.d)) best = { d: c.d, on: { id: o.id, fx: Math.round(c.x * 10000) / 10000 }, w: c.w, hl: { id: o.id, curve: true } };
      }
    }
    return best;
  }

  /** A graph, a line (x = a, y = b, tangent …) or one of the axes, for shading the region between them. */
  _pickGLine(screen, w) {
    const ctx = this.ctx || makeContext(this.store.objects);
    let best = null;
    const consider = (d, pick) => { if (d < 10 && (!best || d < best.d)) best = { ...pick, d }; };
    const segD = (a, b) => segDist(screen, this.toScreen(a), this.toScreen(b));
    for (const o of this.store.objects) {
      if (ctx.isHidden?.(o)) continue;
      const def = TYPES[o.type];
      if (o.type === 'axes') {
        const F = ctx.frameOf(o);
        if (!F) continue;
        if (F.Y0 <= 0 && F.Y1 >= 0) { const a = F.toW(F.X0, 0), b = F.toW(F.X1, 0); consider(segD(a, b), { kind: 'gline', axesId: o.id, ref: { id: o.id, axis: 'x' }, w, hl: { pts: [a, b] } }); }
        if (F.X0 <= 0 && F.X1 >= 0) { const a = F.toW(0, F.Y0), b = F.toW(0, F.Y1); consider(segD(a, b), { kind: 'gline', axesId: o.id, ref: { id: o.id, axis: 'y' }, w, hl: { pts: [a, b] } }); }
      } else if (o.type === 'refline') {
        const F = ctx.frameOf(o);
        if (!F) continue;
        const v = +o.value, [a, b] = o.orient === 'vertical' ? [F.toW(v, F.Y0), F.toW(v, F.Y1)] : [F.toW(F.X0, v), F.toW(F.X1, v)];
        consider(segD(a, b), { kind: 'gline', axesId: o.axesId, ref: { id: o.id }, w, hl: { pts: [a, b] } });
      } else if (def?.curveFrame) {
        const F = def.curveFrame(o, ctx), n = F && this._nearOnCurve(F, screen);
        if (n) consider(n.d, { kind: 'gline', axesId: o.axesId ?? o.parentId, ref: { id: o.id }, w: n.w, hl: { id: o.id, curve: true } });
      }
    }
    return best || { kind: 'none', w };
  }

  /** A faint thick outline over a whole line or graph, to show what the next click will stick to. */
  _highlightSVG(hl) {
    if (hl?.pts) return `<g class="mde-hl" style="pointer-events:none">${primsToSVG([{ k: 'path', pts: hl.pts, color: '#2563eb', lw: 7 / this.view.s * 28.45, drawOpacity: 0.3 }])}</g>`;
    const o = hl && this.store.get(hl.id);
    if (!o) return '';
    let prims = renderObject(o, this.ctx).filter((p) => p.k === 'path' && (hl.curve ? ['curve', 'line'].includes(p.part) || !p.part : p.part === hl.part));
    if (!prims.length && hl.part) { const L = this.ctx.linesOf(o)[hl.part]; if (L) prims = [{ k: 'path', pts: L }]; }
    const s = this.view.s;
    return `<g class="mde-hl" style="pointer-events:none">${prims.map((p) => primsToSVG([{ ...p, color: '#2563eb', lw: 7 / s * 28.45, dash: 'solid', arrow: null, drawOpacity: 0.3, fill: 'none', fillOpacity: 0 }])).join('')}</g>`;
  }

  /** A point on a graph: an existing point lying on a graph, or the nearest point of a curve. */
  _pickCurve(screen, w) {
    const ctx = this.ctx || makeContext(this.store.objects);
    const curves = this.store.objects.filter((o) => TYPES[o.type]?.curveFrame).map((o) => ({ o, F: TYPES[o.type].curveFrame(o, ctx) })).filter((c) => c.F);
    // 1. an existing point on one of the graphs
    for (const pt of this.store.objects.filter((o) => o.type === 'gpoint')) {
      const pw = ctx.pointsOf(pt).p;
      if (!pw) continue;
      const ps = this.toScreen(pw);
      if (Math.hypot(ps[0] - screen[0], ps[1] - screen[1]) > SNAP_PX) continue;
      for (const c of curves) {
        if (c.o.axesId !== pt.axesId) continue;
        const y = c.F.f(pt.x);
        if (isFinite(y) && Math.abs((y - pt.y) * c.F.sy * this.view.s) < 6) return { kind: 'curve', fnId: c.o.id, pointId: pt.id, x: pt.x, w: pw, snapped: true };
      }
    }
    // 2. anywhere along a curve or line (the whole graph is highlighted); x snaps to a neat value only if
    //    that is still close to where you pointed
    let best = null;
    for (const c of curves) {
      const n = this._nearOnCurve(c.F, screen);
      if (!n || n.d > 12 || (best && n.d >= best.d)) continue;
      let x = n.x;
      const st = this.store.settings.snap && !this._shift ? c.F.snap || 0.1 : 0;
      if (st) {
        const xs = Math.max(c.F.X0, Math.min(c.F.X1, Math.round(x / st) * st)), ys = c.F.f(xs);
        if (isFinite(ys)) { const sw = this.toScreen(c.F.toW(xs, ys)); if (Math.hypot(sw[0] - screen[0], sw[1] - screen[1]) < 12) x = xs; }
      }
      best = { kind: 'curve', fnId: c.o.id, x: +x.toFixed(6), w: c.F.toW(x, c.F.f(x)), d: n.d, snapped: true, hl: { id: c.o.id, curve: true } };
    }
    return best || { kind: 'none', w };
  }

  _api() {
    const ctx = makeContext(this.store.objects);
    return { ctx, create: (type, props, args) => this.editor.createObj(type, props, args), nextLetter: () => nextLetter(ctx) };
  }

  _make(picks, final) {
    const t = this.tool;
    let answers = {};
    if (final && t.ask) {
      const v = prompt(t.ask.question, t.ask.default);
      if (v == null) return null;
      answers = { [t.ask.key]: Number(v) };
    } else if (t.ask) answers = { [t.ask.key]: t.ask.default };
    const api = this._api();
    // a function tool clicked away from any axes creates a new set of axes there
    let extra = [];
    if (picks[0]?.kind === 'axes' && !picks[0].axesId) {
      if (!final) return null;
      const ax = api.create('axes', {}, { at: picks[0].w });
      extra = [ax];
      picks = [{ ...picks[0], axesId: ax.id }];
    }
    try {
      const made = t.make(picks, api, answers);
      if (!made) return null;
      return [...extra, ...(Array.isArray(made) ? made : [made])];
    } catch (e) { if (final) console.warn(e); return null; }
  }

  _addPick(pick) {
    if (pick.kind === 'none') { const k = this._kind(); this.editor.toast(k === 'line' ? 'Click on a line' : k === 'curve' ? 'Click on a graph (or on a point on a graph)' : k === 'gline' ? 'Click on a graph, a line or an axis' : 'Click inside a set of axes'); return; }
    const t = this.tool;
    const poly = t.steps === 'poly' || t.steps === 'gpoly';
    // region tool: clicking a line that is already picked finishes
    if (t.steps === 'glines' && this.picks.some((p) => p.ref?.id === pick.ref?.id && p.ref?.axis === pick.ref?.axis)) { this.finishPoly(); return; }
    if (poly && this.picks.length >= 2) {
      const first = this.toScreen(this.picks[0].w), cur = this.toScreen(pick.w);
      if (Math.hypot(first[0] - cur[0], first[1] - cur[1]) < SNAP_PX) { this.finishPoly(); return; }
    }
    this.picks.push(pick);
    if (this.picks.length >= this._needed()) this._complete();
    else { this._updateHint(); this._renderPreview(); }
  }
  finishPoly() {
    const t = this.tool;
    if (!t || !(t.steps === 'poly' || t.steps === 'gpoly' || t.steps === 'glines')) return;
    if (t.steps === 'glines') { if (this.picks.length < 2) { this.editor.toast('Click at least two graphs or lines'); return; } this._complete(); return; }
    if (this.picks.length < (t.open ? 2 : 3)) { this.editor.toast(`Click at least ${t.open ? 2 : 3} points`); return; }
    this._complete();
  }
  _complete() {
    const made = this._make(this.picks, true);
    const tool = this.tool;
    this.picks = [];
    if (made?.length) {
      this.store.add(made);
      if (tool.focus) this.editor.focusField(tool.focus);
    }
    if (this.lockTool) { this._updateHint(); this.render(); } else this.setTool(null);
  }
  cancel() {
    if (this.placing) { this.stopPlacing(); return; }
    if (this.tool && this.picks.length) { this.picks = []; this._updateHint(); this.render(); return; }
    if (this.tool) { this.setTool(null); return; }
    if (this.store.part) { this.store.select(this.store.selected, null); return; }
    this.store.select(null);
  }

  // ---------------------------------------------------------------- rendering
  render() {
    const { s, tx, ty } = this.view;
    const ctx = makeContext(this.store.objects);
    this.ctx = ctx;
    this._renderDots();
    this.host.style.background = this.store.settings.background || '#ffffff';
    const tf = `translate(${tx} ${ty}) scale(${s} ${-s})`;
    this.worldG.setAttribute('transform', tf);
    this.worldG.style.setProperty('--hl', `${(2.2 / s).toFixed(4)}px`);
    this.worldG.style.setProperty('--hl2', `${(1.2 / s).toFixed(4)}px`);
    this.previewG.setAttribute('transform', tf);
    const hw = 14 / s;
    this.worldG.innerHTML = this.store.objects.map((o) => {
      const prims = renderObject(o, ctx);
      return `<g data-id="${o.id}" class="mde-obj${o.id === this.store.selected || this.store.multi.includes(o.id) ? ' selected' : ''}">${primsToSVG(prims, { hitWidth: hw, parts: true })}</g>`;
    }).join('');
    if (this.store.part) {
      this.worldG.querySelectorAll(`[data-id="${this.store.selected}"] [data-part="${CSS.escape(this.store.part)}"]`).forEach((el) => el.classList.add('part-selected'));
    }
    this._renderOverlay();
    this._renderPreview();
  }

  _renderDots() {
    const { s, tx, ty } = this.view;
    if (!this.store.settings.showGrid) { this.dotsRect.style.display = 'none'; this.subRect.style.display = 'none'; return; }
    this.dotsRect.style.display = '';
    const bg = this.store.settings.background || '#ffffff';
    const lum = parseInt(bg.slice(1, 3), 16) * 0.3 + parseInt(bg.slice(3, 5), 16) * 0.59 + parseInt(bg.slice(5, 7), 16) * 0.11;
    const col = (a) => (lum > 128 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a})`);
    // one dot per whole unit (fewer when zoomed far out) ...
    let g = 1;
    while (g * s < 10) g *= 2;
    const W = g * s;
    // ... plus optional smaller sub-dots, shown only when there is room for them
    const sub = this.store.settings.subGrid || 0, S = sub * s;
    const showSub = sub > 0 && sub < 1 && S >= 9;
    this.defs.innerHTML = `<pattern id="mde-dots" patternUnits="userSpaceOnUse" width="${W}" height="${W}" x="${tx - W / 2}" y="${ty - W / 2}"><circle cx="${W / 2}" cy="${W / 2}" r="1.3" fill="${col(0.32)}"/></pattern>`
      + (showSub ? `<pattern id="mde-subdots" patternUnits="userSpaceOnUse" width="${S}" height="${S}" x="${tx - S / 2}" y="${ty - S / 2}"><circle cx="${S / 2}" cy="${S / 2}" r="0.8" fill="${col(0.2)}"/></pattern>` : '');
    this.dotsRect.setAttribute('fill', 'url(#mde-dots)');
    this.subRect.style.display = showSub ? '' : 'none';
    if (showSub) this.subRect.setAttribute('fill', 'url(#mde-subdots)');
  }

  /** Handles for an object; a selected part may offer its own (e.g. the two ends of an axis). */
  _rawHandles(obj, ctx, part) {
    const def = TYPES[obj.type];
    const ph = part && def?.partHandles?.(obj, part, ctx);
    if (ph) return ph;
    return def?.handles ? def.handles(obj, ctx) || [] : [];
  }
  _handlesFor(obj) {
    const def = TYPES[obj.type];
    const hs = this._rawHandles(obj, this.ctx, this.store.part);
    if (!hs.length) return [];
    const g = gxfOf(obj, this.ctx);
    const T = (q) => (g ? gxfApply(g, q) : q);
    if (def.space === 'graph') {
      const F = this.ctx.frameOf(obj);
      if (!F) return [];
      return hs.map((h) => ({ ...h, w: T(F.toW(h.p[0], h.p[1])) }));
    }
    return hs.map((h) => ({ ...h, w: T(h.p) }));
  }

  /** The outermost group an object sits in (clicking anything in a group picks the whole group). */
  _topOf(id) {
    let top = id, o = this.store.get(id);
    for (let k = 0; o && k < 30; k++) {
      const p = this.store.get(this.store.parentOf(o));
      if (!p) break;
      if (p.type === 'group') top = p.id;
      o = p;
    }
    return top;
  }
  /** What a selection box goes round: an object, or everything inside a group. */
  _selPrims(obj) {
    if (obj.type !== 'group') return renderObject(obj, this.ctx);
    return this.store.descendantsOf(obj.id).flatMap((id) => { const c = this.store.get(id); return c ? renderObject(c, this.ctx) : []; });
  }
  _renderOverlay() {
    const obj = this.store.selectedObject;
    this.rotInfo = null;
    if (!obj || this.tool) { this.overlayG.innerHTML = ''; return; }
    let html = '';
    // the other objects picked with Ctrl + click get a faint box each
    for (const mid of this.store.multi) {
      const mo = this.store.get(mid);
      const [m0, n0, m1, n1] = mo ? primsBBox(this._selPrims(mo)) : [NaN];
      if (!isFinite(m0)) continue;
      const a = this.toScreen([m0, n1]), b = this.toScreen([m1, n0]);
      html += `<rect class="mde-selbox" x="${a[0] - 6}" y="${a[1] - 6}" width="${b[0] - a[0] + 12}" height="${b[1] - a[1] + 12}"/>`;
    }
    const multi = this.store.multi.length > 0;
    const prims = this._selPrims(obj);
    const [x0, y0, x1, y1] = primsBBox(prims);
    if (isFinite(x0)) {
      const a = this.toScreen([x0, y1]), b = this.toScreen([x1, y0]);
      html += `<rect class="mde-selbox${this.store.part ? ' faint' : ''}" x="${a[0] - 6}" y="${a[1] - 6}" width="${b[0] - a[0] + 12}" height="${b[1] - a[1] + 12}"/>`;
      // resize handles at the corners (blue = move / resize / rotate; green = the diagram's own handles)
      const def0 = TYPES[obj.type];
      if (!multi && !this.store.part && def0?.space !== 'graph' && def0?.translate !== null && !['point', 'text', 'gpoint'].includes(obj.type) && (x1 - x0 > 0.2 || y1 - y0 > 0.2)) {
        // graphs and charts: the handles sit on the corners of the plot itself and change its x / y scale
        const frame = !!def0.stepCounts && typeof obj.width === 'number' && !obj.gxf;
        const hasH = typeof obj.height === 'number';
        const box = frame ? [obj.x, hasH ? obj.y : y0, obj.x + obj.width, hasH ? obj.y + obj.height : y1] : [x0, y0, x1, y1];
        this.resizeInfo = { box, frame, hasH };
        // (graphs / charts: just outside the plot's corners, so their own green corner handles stay usable)
        const A = this.toScreen([box[0], box[3]]), B = this.toScreen([box[2], box[1]]), pad = frame ? 13 : 6;
        const cs = [[A[0] - pad, B[1] + pad, 0], [B[0] + pad, B[1] + pad, 1], [B[0] + pad, A[1] - pad, 2], [A[0] - pad, A[1] - pad, 3]]; // bl, br, tr, tl
        const tip = frame ? 'Drag to change the scale (each step stays on the dots; hold Shift for any size)' : 'Drag to resize (keeps its shape; hold Shift to stretch it just across or just up)';
        for (const [X, Y, k] of cs) html += `<rect class="mde-resize" data-corner="${k}" x="${X - 4.5}" y="${Y - 4.5}" width="9" height="9" rx="1.5"><title>${tip}</title></rect>`;
        // resized: a curled arrow by the top-right corner puts it back to its original size
        if (obj.rsz0 || obj.rsz) html += `<g class="mde-rsreset" transform="translate(${B[0] + pad + 16} ${A[1] - pad - 16})"><title>Reset to the original size</title><circle r="10"/><path d="M4.2 -1.6 A4.6 4.6 0 1 1 1.4 -4.4" /><path class="hd" d="M-0.6 -6.6 L2.6 -4.4 L-0.4 -2.0 Z"/></g>`;
      } else this.resizeInfo = null;
      // rotation handle above the selection
      if (!multi && !this.store.part && TYPES[obj.type]?.transform && !obj.gxf) {
        const cx = (a[0] + b[0]) / 2, top = a[1] - 6;
        this.rotInfo = { c: [(x0 + x1) / 2, (y0 + y1) / 2] };
        html += `<path d="M${cx} ${top}V${top - 18}" class="mde-rotline"/><circle class="mde-rot" cx="${cx}" cy="${top - 24}" r="6"><title>Drag to rotate (hold Shift for any angle)</title></circle>`;
      }
    }
    if (!multi) this._handlesFor(obj).forEach((h, i) => {
      const [X, Y] = this.toScreen(h.w);
      const attached = h.slotPath != null && getPath(obj, h.slotPath)?.ref;
      html += `<circle class="mde-handle${attached ? ' attached' : ''}${h.data ? ' data' : ''}" data-h="${i}" cx="${X}" cy="${Y}" r="${h.data ? 5 : attached ? 5 : 6}"/>`;
    });
    this.overlayG.innerHTML = html;
  }

  _renderPreview() {
    if (this.placing) {
      const P = this.placing;
      // whole-unit offsets, as when a template is added (so it lines up with the dots)
      this.previewG.innerHTML = P.at ? `<g opacity="0.45" style="pointer-events:none" transform="translate(${Math.round(P.at[0] - P.c[0])} ${Math.round(P.at[1] - P.c[1])})">${P.svg}</g>` : '';
      return;
    }
    if (!this.tool) { this.previewG.innerHTML = this._paintPreview(); return; }
    let html = '';
    const cur = this.cursor?.pick;
    // ghost of the object being built
    const poly = this.tool.steps === 'poly' || this.tool.steps === 'gpoly' || this.tool.steps === 'glines';
    // lines already picked stay highlighted
    for (const p of this.picks) if (p.hl) html += this._highlightSVG(p.hl);
    const enough = this.picks.length + 1 >= (poly ? 2 : this._needed()) || (this.tool.steps === 'angle' && this.picks.length >= 2);
    if (cur && cur.kind !== 'none' && enough && !(this.tool.steps === 'angle' && this.picks[0]?.kind !== cur.kind && this.picks[0]?.kind === 'line')) {
      const made = this._make([...this.picks, cur], false);
      if (made) {
        const objs = [...this.store.objects, ...made];
        const ctx = makeContext(objs);
        html += `<g opacity="0.55">${made.map((o) => primsToSVG(renderObject(o, ctx))).join('')}</g>`;
      }
    }
    // picked points and the snap indicator
    const s = this.view.s;
    for (const p of this.picks) if (p.w) html += `<circle cx="${p.w[0]}" cy="${p.w[1]}" r="${4 / s}" class="mde-pick"/>`;
    if (cur?.hl) html += this._highlightSVG(cur.hl);
    if (cur?.kind === 'line') html += this._highlightSVG(cur.ref) || `<path d="M${cur.a[0]} ${cur.a[1]}L${cur.b[0]} ${cur.b[1]}" class="mde-snapline" stroke-width="${5 / s}"/>`;
    else if (cur?.w && cur.kind !== 'none') html += `<circle cx="${cur.w[0]} " cy="${cur.w[1]}" r="${(cur.snapped ? 7 : 4) / s}" class="mde-cursor${cur.snapped ? ' snapped' : ''}" stroke-width="${1.5 / s}"/>`;
    this.previewG.innerHTML = html;
  }

  // ---------------------------------------------------------------- dragging helpers
  _space(obj) {
    const def = TYPES[obj.type];
    if (def.space === 'graph') {
      const F = this.ctx.frameOf(obj), ax = this.store.get(obj.axesId);
      return { from: (w) => F.fromW(w[0], w[1]), step: this.store.settings.snap ? ax?.snapStep || 0 : 0 };
    }
    return { from: (w) => w, step: this._snapStep() };
  }

  /** Move the point a slot points at (following references) to world position p. */
  _moveSlot(objects, id, path, p, depth = 0) {
    const o = objects.find((x) => x.id === id);
    if (!o || depth > 8) return;
    const s = getPath(o, path);
    if (!s) return;
    if (s.ref) {
      const target = objects.find((x) => x.id === s.ref.id);
      const tp = target && TYPES[target.type].slotPathOf?.(s.ref.part, target);
      if (tp != null) this._moveSlot(objects, target.id, tp, p, depth + 1);
      return;
    }
    if (s.on) {
      // stuck to a line / graph: slide along it to the nearest place
      const ctx = makeContext(objects), sc = this.toScreen(p);
      const t = objects.find((x) => x.id === s.on.id);
      if (t && s.on.part) {
        const L = ctx.line(s.on);
        if (L) { const vx = L[1][0] - L[0][0], vy = L[1][1] - L[0][1], L2 = vx * vx + vy * vy || 1; s.on = { ...s.on, t: Math.round(Math.max(0, Math.min(1, ((p[0] - L[0][0]) * vx + (p[1] - L[0][1]) * vy) / L2)) * 10000) / 10000 }; }
      } else if (t) {
        const F = TYPES[t.type]?.curveFrame?.(t, ctx), n = F && this._nearOnCurve(F, sc);
        if (n) s.on = { ...s.on, fx: Math.round(n.x * 10000) / 10000 };
      }
      const q = ctx.pt(s); s.x = r2(q[0]); s.y = r2(q[1]);
      return;
    }
    s.x = p[0]; s.y = p[1];
  }

  // ---------------------------------------------------------------- events
  _bind() {
    const svg = this.svg;
    svg.addEventListener('pointerdown', (e) => {
      this._shift = e.shiftKey;
      if (this.placing) {
        if (e.button === 0) { const P = this.placing; this.stopPlacing(); this.editor.placeTemplate(P.tpl, this.toWorld(e.clientX, e.clientY)); }
        else this.stopPlacing();
        return;
      }
      if (e.button === 2) return;
      svg.setPointerCapture(e.pointerId);
      const start = this.toWorld(e.clientX, e.clientY);
      const base = { sx: e.clientX, sy: e.clientY, tx: this.view.tx, ty: this.view.ty, start, moved: false };
      // paint bucket (Venn diagrams): click a region of the selected diagram to fill it
      const paint = this.editor.paint, sel = this.store.selectedObject;
      if (paint && sel && sel.id === paint.id && TYPES[sel.type]?.regionAt && e.button === 0) {
        const g = gxfOf(sel, this.ctx);
        const r = TYPES[sel.type].regionAt(sel, g ? gxfApply(gxfInverse(g), start) : start);
        if (r) {
          const n = structuredClone(sel);
          n.fills = { ...(n.fills || {}) };
          const colour = sel.shadeColour || paint.colour;
          if (n.fills[r] && n.fills[r].toLowerCase() === String(colour).toLowerCase()) delete n.fills[r]; else n.fills[r] = colour;
          this.store.replace(n);
          return;
        }
      }
      if (this.tool) {
        // press-and-drag builds two-point objects (axes, rectangles, segments, circles, charts ...) in one go
        const canDrag = Array.isArray(this.tool.steps) && this.tool.steps.length >= 2 && !this.picks.length && e.button === 0;
        this.drag = { mode: 'toolclick', canDrag, ...base };
        return;
      }
      const hEl = e.target.closest('.mde-handle');
      const oEl = e.target.closest('[data-id]');
      const rz = e.target.closest('.mde-resize');
      if (rz && this.resizeInfo) {
        const [x0, y0, x1, y1] = this.resizeInfo.box, k = +rz.dataset.corner;
        const corner = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]][k], anchor = [[x1, y1], [x0, y1], [x0, y0], [x1, y0]][k];
        this.drag = { mode: 'resize', id: this.store.selected, corner, anchor, grab: [start[0] - corner[0], start[1] - corner[1]], frame: this.resizeInfo.frame, hasH: this.resizeInfo.hasH, orig: clone(this.store.objects), ...base };
        return;
      }
      if (e.target.closest('.mde-rsreset')) { this.editor.resetSize(this.store.selected); return; }
      if (e.target.closest('.mde-rot') && this.rotInfo) {
        const c = this.rotInfo.c;
        this.drag = { mode: 'rotate', id: this.store.selected, c, a0: Math.atan2(start[1] - c[1], start[0] - c[0]), orig: clone(this.store.objects), ...base };
        return;
      }
      if (hEl && this.store.selectedObject) {
        this.drag = { mode: 'handle', idx: +hEl.dataset.h, part: this.store.part, orig: clone(this.store.objects), id: this.store.selected, ...base };
      } else if (oEl && !e.altKey && (e.ctrlKey || e.metaKey)) {
        // Ctrl / ⌘ + click: add to (or take out of) the selection; drag to move everything selected
        const id = this._topOf(oEl.dataset.id);
        this.store.toggleMulti(id);
        const sel = this.store.selection;
        this.drag = sel.includes(id) ? { mode: 'move', id, ids: sel, multiClick: true, orig: clone(this.store.objects), ...base } : null;
      } else if (oEl && !e.altKey && this.store.multi.length && this.store.selection.includes(this._topOf(oEl.dataset.id))) {
        // one of several selected objects: drag them all (a click without dragging picks just this one)
        const id = this._topOf(oEl.dataset.id);
        this.drag = { mode: 'move', id, ids: this.store.selection, pickOnClick: true, orig: clone(this.store.objects), ...base };
      } else if (oEl && !e.altKey) {
        const id = this._topOf(oEl.dataset.id);
        const part = id === oEl.dataset.id ? e.target.closest('[data-part]')?.dataset.part || null : null; // (a group is picked whole)
        const wasSelected = this.store.selected === id;
        const prim = part && renderObject(this.store.get(id), this.ctx).find((p) => p.part === part && p.k !== 'hit');
        const isLabel = prim?.k === 'text';
        // some parts (e.g. the x- and y-axis lines of a set of axes) are selected with a single click
        const directDef = TYPES[this.store.get(id)?.type];
        if (part && directDef?.directParts?.includes(part)) { this.store.select(id, part); this.drag = { mode: 'move', id, part, wasSelected: true, orig: clone(this.store.objects), ...base }; return; }
        if (!wasSelected) this.store.select(id, null);
        // a selected line (a side, segment, axis ...) can be dragged on its own
        const def = TYPES[this.store.get(id)?.type];
        const slots = wasSelected && part && this.store.part === part && def?.partSlots?.(this.store.get(id), part);
        const mode = wasSelected && isLabel ? 'label' : slots ? 'partslots' : 'move';
        // a label with editable text is picked straight away, so typing replaces it
        const editLabel = isLabel && part !== 'main' && !!def?.textKey?.(this.store.get(id), part);
        this.drag = { mode, id, part, slots, wasSelected, editLabel, orig: clone(this.store.objects), ...base };
      } else {
        this.drag = { mode: 'pan', ...base };
      }
    });
    svg.addEventListener('pointermove', (e) => {
      this._shift = e.shiftKey;
      if (this.placing && !this.drag) { this.placing.at = this.toWorld(e.clientX, e.clientY); this._renderPreview(); return; }
      // paint bucket: preview the region under the pointer
      const paint = this.editor.paint, psel = this.store.selectedObject;
      if (paint && psel && psel.id === paint.id && !this.drag && TYPES[psel.type]?.regionAt) {
        const pw = this.toWorld(e.clientX, e.clientY), g = gxfOf(psel, this.ctx);
        const region = TYPES[psel.type].regionAt(psel, g ? gxfApply(gxfInverse(g), pw) : pw);
        if (region !== this.paintHover?.region) { this.paintHover = region ? { region } : null; this._renderPreview(); }
      } else if (this.paintHover) { this.paintHover = null; this._renderPreview(); }
      if (this.tool) {
        const r = this.rect;
        this.cursor = { screen: [e.clientX - r.left, e.clientY - r.top], pick: this._pickAt(e.clientX, e.clientY) };
        if (!this.drag || !this.drag.moved) this._renderPreview();
      }
      const d = this.drag;
      if (!d) return;
      const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
      if (!d.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      if (!d.moved && d.mode !== 'pan' && d.mode !== 'toolclick') this.store.checkpoint();
      if (!d.moved && d.mode === 'toolclick' && d.canDrag) {
        d.mode = 'tooldrag';
        this.picks.push(this._pickAt(d.sx, d.sy));
        this._updateHint();
      }
      d.moved = true;
      if (d.mode === 'tooldrag') { this._renderPreview(); return; }
      if (d.mode === 'pan' || d.mode === 'toolclick') {
        this.view.tx = d.tx + dx; this.view.ty = d.ty + dy;
        this.render();
        return;
      }
      let w = this.toWorld(e.clientX, e.clientY);
      const objects = clone(d.orig);
      const obj = objects.find((o) => o.id === d.id);
      if (!obj) return;
      const def = TYPES[obj.type];
      const sp = this._space(obj);
      if (d.mode === 'resize' && d.grab) w = [w[0] - d.grab[0], w[1] - d.grab[1]]; // where the corner itself is
      if (d.mode === 'resize' && d.frame) {
        // graphs / charts: the opposite corner stays put; the width / height change so that each axis step is
        // a whole number of dots (Shift: any size). That changes the x or y scale.
        const g = e.shiftKey ? 0 : this.store.settings.subGrid || 1;
        const { nx, ny } = def.stepCounts(obj) || {};
        const fit = (len, n) => {
          if (!g) return Math.max(0.5, len);
          if (n) { const per = Math.max(g, Math.round(len / n / g) * g); return +(per * n).toFixed(4); }
          return Math.max(g, Math.round(len / g) * g);
        };
        const W = fit(Math.abs(w[0] - d.anchor[0]), nx);
        obj.x = +(w[0] < d.anchor[0] ? d.anchor[0] - W : d.anchor[0]).toFixed(4); obj.width = W;
        if (d.hasH) { const H = fit(Math.abs(w[1] - d.anchor[1]), ny); obj.y = +(w[1] < d.anchor[1] ? d.anchor[1] - H : d.anchor[1]).toFixed(4); obj.height = H; }
        const o0 = d.orig.find((o) => o.id === d.id);
        if (!o0.rsz0) obj.rsz0 = { width: o0.width, ...(d.hasH ? { height: o0.height } : {}) };
        if (obj.rsz0.width === obj.width && (!d.hasH || obj.rsz0.height === obj.height)) delete obj.rsz0;
        const perTxt = (len, n) => (n ? `${+(len / n).toFixed(2)} cm per step` : `${+len.toFixed(2)} cm`);
        this.hint.innerHTML = `<b>Scale</b> · across ${perTxt(obj.width, nx)}${d.hasH ? ` · up ${perTxt(obj.height, ny)}` : ''} <span>· hold Shift for any size</span>`;
        this.hint.style.display = 'block';
        this.store.setObjects(objects, 'canvas');
        return;
      }
      if (d.mode === 'resize') {
        // keeps its proportions, with the width (or height) snapping to the grid; the opposite corner stays put.
        // Shift: stretch it just across or just up (whichever way you drag more)
        const g = this.store.settings.subGrid || 1;
        const W = d.corner[0] - d.anchor[0], H = d.corner[1] - d.anchor[1];
        let fx, fy;
        if (e.shiftKey) {
          const q = [this._snapVal(w[0], g), this._snapVal(w[1], g)];
          const rx = Math.abs(W) > 1e-6 ? (q[0] - d.anchor[0]) / W : 1, ry = Math.abs(H) > 1e-6 ? (q[1] - d.anchor[1]) / H : 1;
          if (Math.abs(rx - 1) * Math.abs(W) >= Math.abs(ry - 1) * Math.abs(H)) { fx = Math.max(0.05, rx); fy = 1; } else { fx = 1; fy = Math.max(0.05, ry); }
        } else {
          const L2 = W * W + H * H || 1e-9;
          let k = ((w[0] - d.anchor[0]) * W + (w[1] - d.anchor[1]) * H) / L2; // how far along the diagonal
          const big = Math.abs(W) >= Math.abs(H) ? Math.abs(W) : Math.abs(H);
          if (big > 1e-6) k = Math.max(g, Math.round((k * big) / g) * g) / big;
          fx = fy = Math.max(0.05, k);
        }
        const sx = fx, sy = fy;
        this.editor.applyTransform(objects, d.id, scaleAbout(d.anchor, fx, fy));
        // remember the total scaling, for the reset button
        const o1 = objects.find((o) => o.id === d.id), o0 = d.orig.find((o) => o.id === d.id);
        if (o1) {
          const rs = { sx: (o0.rsz?.sx || 1) * fx, sy: (o0.rsz?.sy || 1) * fy };
          if (Math.abs(rs.sx - 1) < 1e-3 && Math.abs(rs.sy - 1) < 1e-3) delete o1.rsz; else o1.rsz = rs;
        }
        this.hint.innerHTML = `<b>Resize</b> · ${sx === sy ? `${Math.round(sx * 100)}%` : `${Math.round(sx * 100)}% × ${Math.round(sy * 100)}%`} <span>· hold Shift to stretch it just across or just up</span>`;
        this.hint.style.display = 'block';
        this.store.setObjects(objects, 'canvas');
        return;
      }
      if (d.mode === 'rotate') {
        let deg = ((Math.atan2(w[1] - d.c[1], w[0] - d.c[0]) - d.a0) * 180) / Math.PI;
        if (!e.shiftKey) deg = Math.round(deg / 15) * 15;
        this.editor.applyTransform(objects, d.id, rotateAbout(d.c, deg));
        this.hint.innerHTML = `<b>Rotate</b> · ${Math.round(((deg % 360) + 540) % 360 - 180)}° <span>· hold Shift for any angle</span>`;
        this.hint.style.display = 'block';
        this.store.setObjects(objects, 'canvas');
        return;
      }
      if (d.mode === 'partslots') {
        const ctx0 = makeContext(d.orig);
        const step = e.shiftKey ? 0 : sp.step;
        const dx = this._snapVal(w[0] - d.start[0], step), dy = this._snapVal(w[1] - d.start[1], step);
        const o0 = d.orig.find((x) => x.id === d.id);
        for (const path of d.slots) {
          const p = ctx0.pt(getPath(o0, path));
          this._moveSlot(objects, d.id, path, [r2(p[0] + dx), r2(p[1] + dy)]);
        }
        this.store.setObjects(objects, 'canvas');
        return;
      }
      if (d.mode === 'label') {
        obj.ps = obj.ps || {};
        const o = (obj.ps[d.part] = { ...(obj.ps[d.part] || {}) });
        o.dx = r2((o.dx || 0) + w[0] - d.start[0]); o.dy = r2((o.dy || 0) + w[1] - d.start[1]);
      } else if (d.mode === 'move') {
        if (!def.translate && !d.ids) return;
        const a = sp.from(d.start), b = sp.from(w);
        const ddx = this._snapVal(b[0] - a[0], e.shiftKey ? 0 : sp.step), ddy = this._snapVal(b[1] - a[1], e.shiftKey ? 0 : sp.step);
        // several selected objects move together (world units); otherwise the one object (graph objects in graph units)
        const moved = new Set();
        const moveOne = (o1, dx1, dy1) => {
          const d1 = TYPES[o1.type];
          if (!d1?.translate || moved.has(o1.id)) return;
          moved.add(o1.id);
          // a turned / flipped object moves in its own coordinates
          if (o1.gxf) { const L = gxfInverse(o1.gxf), q = [L[0] * dx1 + L[1] * dy1, L[2] * dx1 + L[3] * dy1]; d1.translate(o1, q[0], q[1]); }
          else d1.translate(o1, dx1, dy1);
          for (const k of ['x', 'y']) if (typeof o1[k] === 'number') o1[k] = r2(o1[k]);
          // objects grouped inside this one move with it (graph objects follow their axes automatically)
          if (d1.space !== 'graph') {
            for (const cid of this.store.descendantsOf(o1.id)) {
              const c = objects.find((x) => x.id === cid), cd = TYPES[c?.type];
              if (!c || !cd?.translate || cd.space === 'graph' || moved.has(c.id)) continue;
              moved.add(c.id);
              if (c.gxf) { const L = gxfInverse(c.gxf); cd.translate(c, L[0] * dx1 + L[1] * dy1, L[2] * dx1 + L[3] * dy1); } else cd.translate(c, dx1, dy1);
            }
          }
        };
        if (d.ids?.length > 1) {
          const st = e.shiftKey ? 0 : this._snapStep();
          const mx = this._snapVal(w[0] - d.start[0], st), my = this._snapVal(w[1] - d.start[1], st);
          for (const id1 of d.ids) {
            const o1 = objects.find((x) => x.id === id1);
            if (!o1 || TYPES[o1.type]?.space === 'graph') continue; // (graph objects follow their axes)
            moveOne(o1, mx, my);
          }
        } else moveOne(obj, ddx, ddy);
      } else if (d.mode === 'handle') {
        const ctx0 = makeContext(d.orig);
        // a turned / flipped object: work in its own (untransformed) coordinates
        const g = gxfOf(d.orig.find((o) => o.id === d.id), ctx0);
        if (g) w = gxfApply(gxfInverse(g), w);
        const h = this._rawHandles(d.orig.find((o) => o.id === d.id), ctx0, d.part)[d.idx];
        if (!h) return;
        const step = e.shiftKey ? 0 : sp.step;
        if (h.slotPath != null) {
          // world-space slot: snap to other objects' points, otherwise to the grid
          const r = this.rect;
          const stuck = getPath(obj, h.slotPath)?.on;
          const n = def.space === 'graph' || stuck ? null : this._nearest([e.clientX - r.left, e.clientY - r.top], { skipId: d.id });
          const p = stuck ? sp.from(w) : n ? n.w : sp.from(w).map((v) => this._snapVal(v, step));
          this._moveSlot(objects, d.id, h.slotPath, def.space === 'graph' ? p : [r2(p[0]), r2(p[1])]);
        } else {
          const p = sp.from(w);
          h.set(obj, h.free ? p : [this._snapVal(p[0], step), this._snapVal(p[1], step)], { shift: e.shiftKey, angleSnap: this.store.settings.snap ? (this.store.settings.angleSnap ?? 10) : 0 });
        }
      }
      this.store.setObjects(objects, 'canvas');
    });
    const end = (e) => {
      this._shift = e.shiftKey;
      const d = this.drag;
      this.drag = null;
      try { svg.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
      if (!d) return;
      if (d.mode === 'rotate' || d.mode === 'resize') this._updateHint();
      if (d.mode === 'toolclick' && !d.moved) { this._addPick(this._pickAt(e.clientX, e.clientY)); return; }
      if (d.mode === 'tooldrag') { this._addPick(this._pickAt(e.clientX, e.clientY)); return; }
      if (d.mode === 'pan' && !d.moved) { this.store.select(null); return; }
      if (d.pickOnClick && !d.moved) { this.store.select(d.id); return; }
      // second click on an already-selected object selects the part under the cursor
      if ((d.mode === 'move' || d.mode === 'label') && !d.moved && (d.wasSelected || d.editLabel) && d.part && d.part !== 'main') this.store.select(d.id, d.part);
    };
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);
    svg.addEventListener('dblclick', (e) => {
      if (this.tool) { this.finishPoly(); return; }
      const oEl = e.target.closest('[data-id]');
      const part = e.target.closest('[data-part]')?.dataset.part;
      if (oEl && part && part !== 'main') this.store.select(oEl.dataset.id, part);
    });
    svg.addEventListener('pointerleave', () => { if (this.tool) { this.cursor = null; this._renderPreview(); } });
    svg.addEventListener('wheel', (e) => {
      e.preventDefault();
      const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
      this.zoomAt(e.clientX, e.clientY, f);
    }, { passive: false });
  }

  zoomAt(cx, cy, f) {
    const before = this.toWorld(cx, cy);
    this.view.s = Math.min(400, Math.max(8, this.view.s * f));
    const r = this.rect;
    this.view.tx = cx - r.left - before[0] * this.view.s;
    this.view.ty = cy - r.top + before[1] * this.view.s;
    this.render();
  }
  zoom(f) { const r = this.rect; this.zoomAt(r.left + r.width / 2, r.top + r.height / 2, f); }

  fit() {
    const ctx = makeContext(this.store.objects);
    const prims = this.store.objects.flatMap((o) => renderObject(o, ctx));
    const [x0, y0, x1, y1] = primsBBox(prims);
    const r = this.rect;
    if (!isFinite(x0) || !r.width) { this.view.s = 45; this.centreOn([0, 0]); this.render(); return; }
    const pad = 50;
    this.view.s = Math.min(90, Math.max(8, Math.min((r.width - 2 * pad) / Math.max(x1 - x0, 0.5), (r.height - 2 * pad) / Math.max(y1 - y0, 0.5))));
    this.centreOn([(x0 + x1) / 2, (y0 + y1) / 2]);
    this.render();
  }
}
