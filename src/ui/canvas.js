// Interactive WYSIWYG canvas.
//  • Move mode: click an object to select it (drag to move). Click it again to select the part under the
//    cursor (a side, vertex, label, angle mark...). Labels can be dragged. Blue handles reshape.
//  • Tool mode (GeoGebra-style): click points on the canvas to construct. Clicks snap to the grid and to
//    existing points – snapping to a point attaches the new object to it.
import { TYPES } from '../core/registry.js';
import { makeContext, renderObject, gxfOf, gxfApply, gxfInverse } from '../core/scene.js';
import { primsToSVG, primsBBox } from '../core/render-svg.js';
import { nextLetter } from '../modules/shapes.js';
import { rotateAbout } from '../modules/common.js';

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
  setTool(tool) {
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
    if (kind === 'graph' || kind === 'axes' || (kind === 'ptg' && this._axesAt(w))) {
      const A = this._axesAt(w);
      if (!A) return kind === 'axes' ? { kind: 'axes', axesId: null, w: freeW } : { kind: 'none', w };
      if (kind !== 'axes') {
        // snap to where graphs cross each other or the axes, then onto a graph line
        const sp = this._graphSnap(A, screen);
        if (sp) return { kind: 'g', axesId: A.ax.id, g: sp, w: A.F.toW(sp[0], sp[1]), snapped: true };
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
    const curves = this.store.objects.filter((o) => (o.axesId ?? o.parentId) === A.ax.id && TYPES[o.type]?.curveFrame)
      .map((o) => TYPES[o.type].curveFrame(o, ctx)).filter(Boolean).map((c) => c.f);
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
    // on a graph line: keep the x you pointed at (snapped), with the graph's exact y
    const g = F.fromW(...this.toWorld(screen[0] + this.rect.left, screen[1] + this.rect.top));
    const st = this.store.settings.snap ? A.ax.snapStep || 0 : 0, x = st ? this._snapVal(g[0], st) : g[0];
    for (const f of curves) { const y = f(x); if (isFinite(y) && y >= F.Y0 && y <= F.Y1 && near(x, y) < 8) return [x, tidy(y)]; }
    return null;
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
    // 2. anywhere on a curve
    let best = null;
    const step = this.store.settings.snap ? null : 0;
    for (const c of curves) {
      const g = c.F.fromW(w[0], w[1]);
      if (g[0] < c.F.X0 || g[0] > c.F.X1) continue;
      const st = step === 0 ? 0.01 : (c.F.snap || 0.1);
      const x = Math.max(c.F.X0, Math.min(c.F.X1, Math.round(g[0] / st) * st));
      const y = c.F.f(x);
      if (!isFinite(y)) continue;
      const sw = this.toScreen(c.F.toW(x, y));
      const d = Math.hypot(sw[0] - screen[0], sw[1] - screen[1]);
      if (d < 14 && (!best || d < best.d)) best = { kind: 'curve', fnId: c.o.id, x: +x.toFixed(6), w: c.F.toW(x, y), d, snapped: true };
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
    if (pick.kind === 'none') { const k = this._kind(); this.editor.toast(k === 'line' ? 'Click on a line' : k === 'curve' ? 'Click on a graph (or on a point on a graph)' : 'Click inside a set of axes'); return; }
    const t = this.tool;
    const poly = t.steps === 'poly' || t.steps === 'gpoly';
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
    if (!t || !(t.steps === 'poly' || t.steps === 'gpoly')) return;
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
      return `<g data-id="${o.id}" class="mde-obj${o.id === this.store.selected ? ' selected' : ''}">${primsToSVG(prims, { hitWidth: hw, parts: true })}</g>`;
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

  _renderOverlay() {
    const obj = this.store.selectedObject;
    this.rotInfo = null;
    if (!obj || this.tool) { this.overlayG.innerHTML = ''; return; }
    let html = '';
    const prims = renderObject(obj, this.ctx);
    const [x0, y0, x1, y1] = primsBBox(prims);
    if (isFinite(x0)) {
      const a = this.toScreen([x0, y1]), b = this.toScreen([x1, y0]);
      html += `<rect class="mde-selbox${this.store.part ? ' faint' : ''}" x="${a[0] - 6}" y="${a[1] - 6}" width="${b[0] - a[0] + 12}" height="${b[1] - a[1] + 12}"/>`;
      // rotation handle above the selection
      if (!this.store.part && TYPES[obj.type]?.transform && !obj.gxf) {
        const cx = (a[0] + b[0]) / 2, top = a[1] - 6;
        this.rotInfo = { c: [(x0 + x1) / 2, (y0 + y1) / 2] };
        html += `<path d="M${cx} ${top}V${top - 18}" class="mde-rotline"/><circle class="mde-rot" cx="${cx}" cy="${top - 24}" r="6"><title>Drag to rotate (hold Shift for any angle)</title></circle>`;
      }
    }
    this._handlesFor(obj).forEach((h, i) => {
      const [X, Y] = this.toScreen(h.w);
      const attached = h.slotPath != null && getPath(obj, h.slotPath)?.ref;
      html += `<circle class="mde-handle${attached ? ' attached' : ''}${h.data ? ' data' : ''}" data-h="${i}" cx="${X}" cy="${Y}" r="${h.data ? 5 : attached ? 5 : 6}"/>`;
    });
    this.overlayG.innerHTML = html;
  }

  _renderPreview() {
    if (!this.tool) { this.previewG.innerHTML = this._paintPreview(); return; }
    let html = '';
    const cur = this.cursor?.pick;
    // ghost of the object being built
    const poly = this.tool.steps === 'poly' || this.tool.steps === 'gpoly';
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
    if (cur?.kind === 'line') html += `<path d="M${cur.a[0]} ${cur.a[1]}L${cur.b[0]} ${cur.b[1]}" class="mde-snapline" stroke-width="${5 / s}"/>`;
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
    s.x = p[0]; s.y = p[1];
  }

  // ---------------------------------------------------------------- events
  _bind() {
    const svg = this.svg;
    svg.addEventListener('pointerdown', (e) => {
      this._shift = e.shiftKey;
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
      if (e.target.closest('.mde-rot') && this.rotInfo) {
        const c = this.rotInfo.c;
        this.drag = { mode: 'rotate', id: this.store.selected, c, a0: Math.atan2(start[1] - c[1], start[0] - c[0]), orig: clone(this.store.objects), ...base };
        return;
      }
      if (hEl && this.store.selectedObject) {
        this.drag = { mode: 'handle', idx: +hEl.dataset.h, part: this.store.part, orig: clone(this.store.objects), id: this.store.selected, ...base };
      } else if (oEl && !e.altKey) {
        const id = oEl.dataset.id;
        const part = e.target.closest('[data-part]')?.dataset.part || null;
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
        this.drag = { mode, id, part, slots, wasSelected, orig: clone(this.store.objects), ...base };
      } else {
        this.drag = { mode: 'pan', ...base };
      }
    });
    svg.addEventListener('pointermove', (e) => {
      this._shift = e.shiftKey;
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
        if (!def.translate) return;
        const a = sp.from(d.start), b = sp.from(w);
        const ddx = this._snapVal(b[0] - a[0], e.shiftKey ? 0 : sp.step), ddy = this._snapVal(b[1] - a[1], e.shiftKey ? 0 : sp.step);
        // a turned / flipped object moves in its own coordinates
        if (obj.gxf) { const L = gxfInverse(obj.gxf), q = [L[0] * ddx + L[1] * ddy, L[2] * ddx + L[3] * ddy]; def.translate(obj, q[0], q[1]); }
        else def.translate(obj, ddx, ddy);
        for (const k of ['x', 'y']) if (typeof obj[k] === 'number') obj[k] = r2(obj[k]);
        // objects grouped inside this one move with it (graph objects follow their axes automatically)
        if (def.space !== 'graph') {
          for (const cid of this.store.descendantsOf(d.id)) {
            const c = objects.find((x) => x.id === cid), cd = TYPES[c?.type];
            if (!c || !cd?.translate || cd.space === 'graph') continue;
            if (c.gxf) { const L = gxfInverse(c.gxf); cd.translate(c, L[0] * ddx + L[1] * ddy, L[2] * ddx + L[3] * ddy); } else cd.translate(c, ddx, ddy);
          }
        }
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
          const n = def.space === 'graph' ? null : this._nearest([e.clientX - r.left, e.clientY - r.top], { skipId: d.id });
          const p = n ? n.w : sp.from(w).map((v) => this._snapVal(v, step));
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
      if (d.mode === 'rotate') this._updateHint();
      if (d.mode === 'toolclick' && !d.moved) { this._addPick(this._pickAt(e.clientX, e.clientY)); return; }
      if (d.mode === 'tooldrag') { this._addPick(this._pickAt(e.clientX, e.clientY)); return; }
      if (d.mode === 'pan' && !d.moved) { this.store.select(null); return; }
      // second click on an already-selected object selects the part under the cursor
      if ((d.mode === 'move' || d.mode === 'label') && !d.moved && d.wasSelected && d.part && d.part !== 'main') this.store.select(d.id, d.part);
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
