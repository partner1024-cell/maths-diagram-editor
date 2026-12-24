import { FONT_SIZE_OPTIONS } from './core/text.js';
// Public entry point. Mount the editor into any element:
//   import { createDiagramEditor } from './src/editor.js';
//   const ed = createDiagramEditor(document.getElementById('app'));
//   ed.getTikz(); ed.getJSON(); ed.load(json); ed.onChange(fn);
import './modules/shapes.js';
import './modules/graphing.js';
import './modules/charts.js';
import './modules/number.js';
import './modules/solids.js';
import { TYPES, MODULES, createObject, newId, migrateObject } from './core/registry.js';
import { Store, DEFAULT_PALETTE } from './core/store.js';
import { makeContext, renderObject, sceneToTikz, gxfCompose } from './core/scene.js';
import { primsToSVG, primsBBox } from './core/render-svg.js';
import { instantiateTemplate, centreObjects } from './core/templates.js';
import { setStyleDefaults, rotateAbout, mirrorAbout, scaleAbout } from './modules/common.js';
import { RENDER_OPTS } from './core/render-svg.js';
import { isDark, PALETTE_THEMES, makeRecolour, recolourObjects } from './core/store.js';
import { Canvas } from './ui/canvas.js';
import { PropertiesPanel, OptionsPanel } from './ui/properties.js';
import { LayersPanel } from './ui/layers.js';
import { MathKeyboard } from './ui/keyboard.js';
import { ICONS } from './ui/icons.js';
import { Sidebar } from './ui/sidebar.js';

const I = ICONS;
const LAYOUT = `
  <header class="mde-toolbar">
    <div class="mde-brand" title="Maths Diagram Maker"><span class="logo">∑</span></div>
    <div class="tb-group">
      <button data-cmd="new" class="tb" title="New diagram">${I.new}</button>
      <button data-cmd="open" class="tb" title="Open a saved diagram (.json)">${I.open}</button>
      <button data-cmd="save" class="tb" title="Save the diagram (.json) so you can edit it later">${I.save}</button>
      <span class="tb-sep"></span>
      <button data-cmd="undo" class="tb" title="Undo (Ctrl+Z)">${I.undo}</button>
      <button data-cmd="redo" class="tb" title="Redo (Ctrl+Y)">${I.redo}</button>
    </div>
    <div class="tb-group tb-tools mde-quicktools">
      <button data-cmd="move" class="qt" data-qt="move" title="Select & move (Esc)">${I.select}<span>Select</span></button>
      <button class="qt" data-qt="Point" title="Point – click to place">${I.point}<span>Point</span></button>
      <button class="qt" data-qt="Segment" title="Line segment – click two points">${I.line}<span>Line</span></button>
      <button class="qt" data-qt="Angle" title="Angle – click three points or two lines">${I.angle}<span>Angle</span></button>
      <button class="qt" data-qt="Text" title="Text – click where it goes">${I.text}<span>Text</span></button>
      <button class="qt" data-qt="Grid" title="Grid – drag out a rectangle">${I.grid}<span>Grid</span></button>
      <button class="qt" data-qt="Coordinate axes" title="Coordinate axes – drag out a rectangle (or click two corners)">${I.axes}<span>Axes</span></button>
      <button class="qt" data-qt="Function (no axes)" title="Function without axes – click where its origin goes">${I.fn}<span>Function</span></button>
    </div>
    <div class="tb-group mde-colours">
      ${[['line', I.pen, 'Line colour'], ['fill', I.bucket, 'Fill colour'], ['text', I.textcol, 'Text colour']].map(([k, ic, t]) => `<div class="tb-col">
        <button data-cmd="colapply" data-k="${k}" class="tb tb-colbtn" title="${t} – colour the selection">${ic}<i class="tb-colbar" data-bar="${k}"></i></button>
        <button data-cmd="coldrop" data-k="${k}" class="tb-coldd" title="Choose the ${t.toLowerCase()}">▾</button></div>`).join('')}
    </div>
    <div class="tb-group mde-xf">
      <button data-cmd="xf" data-k="ccw" class="tb" title="Rotate 90° anticlockwise">${I.rotCcw}</button>
      <button data-cmd="xf" data-k="cw" class="tb" title="Rotate 90° clockwise">${I.rotCw}</button>
      <button data-cmd="xf" data-k="fliph" class="tb" title="Flip left ↔ right">${I.flipH}</button>
      <button data-cmd="xf" data-k="flipv" class="tb" title="Flip upside down">${I.flipV}</button>
    </div>
    <div class="tb-group">
      <button data-cmd="front" class="tb" title="Bring to front">${I.front}</button>
      <button data-cmd="forward" class="tb" title="Bring forward">${I.forward}</button>
      <button data-cmd="backward" class="tb" title="Send backward">${I.backward}</button>
      <button data-cmd="back" class="tb" title="Send to back">${I.back}</button>
      <span class="tb-sep"></span>
      <button data-cmd="group" class="tb" title="Group / ungroup – Ctrl + click to pick several objects, then group them so they move and resize together">${I.group}</button>
      <button data-cmd="duplicate" class="tb" title="Duplicate (Ctrl+D)">${I.duplicate}</button>
      <button data-cmd="delete" class="tb" title="Delete (Del)">${I.delete}</button>
    </div>
    <div class="tb-group">
      <button data-cmd="layers" class="tb mde-tg" title="Selection pane – list, reorder and nest objects">${I.layers}</button>
      <button data-cmd="keyboard" class="tb mde-tg" title="Maths keyboard">${I.keyboard}</button>
      <span class="tb-sep"></span>
      <button data-cmd="zoomout" class="tb" title="Zoom out">${I.zoomOut}</button>
      <button data-cmd="fit" class="tb" title="Fit the diagram to the screen">${I.fit}</button>
      <button data-cmd="zoomin" class="tb" title="Zoom in">${I.zoomIn}</button>
    </div>
    <div class="tb-right">
      <button data-cmd="download" class="tb-text primary" title="Download – a picture (PNG / SVG) or the TikZ code (.tex)">${I.tex}<span>Download</span></button>
      <button data-cmd="options" class="tb mde-tg" title="Options – canvas, palette themes and colours">${I.options}</button>
    </div>
  </header>
  <aside class="mde-sidebar"></aside>
  <main class="mde-stage">
    <div class="mde-split mde-split-l" title="Drag to resize the left panel"></div>
    <div class="mde-split mde-split-r" title="Drag to resize the properties panel"></div>
    <div class="mde-canvas-host"></div>
    <div class="mde-layers"></div>
    <div class="mde-options"><div class="mde-options-head"><b>Options</b><button data-cmd="options" title="Close">✕</button></div><div class="mde-options-body"></div></div>
  </main>
  <aside class="mde-props"></aside>
  <input type="file" accept=".json,application/json" class="mde-file" hidden>
  <div class="mde-toast"></div>`;

export function download(name, data, type) {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Standalone SVG of the scene. pxPerCm > 0 sets the pixel size (for PNG); background null = transparent. */
export function sceneToSVG(objects, pxPerCm = 0, background = null) {
  const ctx = makeContext(objects);
  const prims = objects.flatMap((o) => renderObject(o, ctx));
  let [x0, y0, x1, y1] = primsBBox(prims);
  if (!isFinite(x0)) [x0, y0, x1, y1] = [0, 0, 1, 1];
  const pad = 0.3; x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
  const w = x1 - x0, h = y1 - y0;
  const size = pxPerCm ? `width="${Math.round(w * pxPerCm)}" height="${Math.round(h * pxPerCm)}"` : `width="${w.toFixed(3)}cm" height="${h.toFixed(3)}cm"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" ${size} viewBox="${x0} ${-y1} ${w} ${h}" font-family="'Latin Modern Roman','LM Roman 10','CMU Serif','Times New Roman',serif">`
    + `${background ? `<rect x="${x0}" y="${-y1}" width="${w}" height="${h}" fill="${background}"/>` : ''}`
    + `<g transform="scale(1 -1)" stroke-linecap="round" stroke-linejoin="round">${primsToSVG(prims)}</g></svg>`;
}

/** Upgrade diagrams saved by version 1 (before attachable points). */
function migrate(o) {
  const sl = (x, y) => ({ x, y });
  if (o.type === 'segment' && !o.p1) { o.p1 = sl(o.x, o.y); o.p2 = sl(o.x2, o.y2); }
  if ((o.type === 'circle' || o.type === 'arc') && !o.c) o.c = sl(o.x, o.y);
  if (o.type === 'angle' && !o.v) { o.v = sl(o.x, o.y); o.a = sl(o.x1, o.y1); o.b = sl(o.x2, o.y2); }
  return o;
}

const PREF_KEYS = ['prefsVersion', 'themeName', 'angleSnap', 'palette', 'defaultLine', 'defaultFill', 'defaultText', 'background', 'subGrid', 'showGrid', 'standalone', 'includeBackground', 'font', 'recentColours', 'sideW', 'propsW', 'rawLatex', 'customFormulae', 'lastColours'];
const PREFS_VERSION = 2; // bump to reset the saved palette when the default palette changes

export function createDiagramEditor(root, options = {}) {
  root.classList.add('mde-root');
  root.innerHTML = LAYOUT;
  const $ = (s) => root.querySelector(s);
  const store = new Store();
  const changeListeners = new Set();
  let changeTimer = null;

  // user preferences (palette, default colours ...) persist across diagrams
  try {
    const prefs = JSON.parse(localStorage.getItem('mde-prefs') || '{}');
    if (prefs.prefsVersion !== PREFS_VERSION) for (const k of ['palette', 'themeName', 'defaultLine', 'defaultFill', 'defaultText', 'background']) delete prefs[k];
    Object.assign(store.settings, prefs, { prefsVersion: PREFS_VERSION });
  } catch { /* ignore */ }
  if (!Array.isArray(store.settings.recentColours)) store.settings.recentColours = [];
  if (!Array.isArray(store.settings.palette) || !store.settings.palette.length) store.settings.palette = [...DEFAULT_PALETTE];
  const syncStyleDefaults = () => {
    const dark = isDark(store.settings.background);
    setStyleDefaults({ line: store.settings.defaultLine, fill: store.settings.defaultFill, text: store.settings.defaultText, grid: dark ? '#3a3a3a' : '#c8c8c8' });
    RENDER_OPTS.background = store.settings.background || '#ffffff';
    RENDER_OPTS.font = store.settings.font === 'sans' ? 'sans' : 'serif';
    root.classList.toggle('mde-sans', RENDER_OPTS.font === 'sans');
    root.classList.toggle('mde-dark-canvas', dark);
  };
  syncStyleDefaults();

  const editor = {
    store,
    download,
    /** Templates and new objects follow the chosen palette theme. */
    // objects are first made in the Classic colours, then converted once to the current theme
    themed(make) {
      const st = store.settings;
      if (!st.themeName || st.themeName === PALETTE_THEMES[0].name) return make();
      const c = PALETTE_THEMES[0];
      setStyleDefaults({ line: c.line, fill: c.fill, text: c.text, grid: '#c8c8c8' });
      let objs;
      try { objs = make(); } finally { syncStyleDefaults(); }
      // the user's own default colours win over the theme's for new objects
      const fn = makeRecolour(c, { palette: st.palette, line: st.defaultLine, text: st.defaultText, fill: st.defaultFill, background: st.background });
      return recolourObjects(objs, fn);
    },
    /** New objects come in at 1 cm per unit (per axis step), lined up with the dot grid. */
    unitSize(o) { try { TYPES[o.type]?.unitSize?.(o); } catch (e) { console.warn(e); } return o; },
    instantiate(tpl, at) {
      return this.themed(() => {
        const objs = instantiateTemplate(tpl, null).map((o) => (tpl.keepSize ? o : this.unitSize(o)));
        return at ? centreObjects(objs, at) : objs;
      });
    },
    createObj(type, props = {}, args = {}) {
      const o = this.themed(() => [createObject(type, props, args)])[0];
      // tools that set a size from your clicks keep it; one-click tools get the standard 1 unit = 1 cm size
      if (!['width', 'height', 'length', 'r'].some((k) => k in props)) this.unitSize(o);
      return o;
    },
    /** Templates are always added to the diagram (no questions asked), in the middle of the view. */
    // a template follows the pointer as a faint preview; click on the canvas to drop it there
    applyTemplate(tpl) {
      editor.setTool(null);
      canvas.startPlacing(tpl, this.instantiate(tpl, [0, 0]));
    },
    placeTemplate(tpl, at) {
      // the preview was offset by whole units from the template's centre: match it exactly
      const objs = this.instantiate(tpl, null);
      const ctx = makeContext(objs), [x0, y0, x1, y1] = primsBBox(objs.flatMap((o) => renderObject(o, ctx)));
      if (isFinite(x0)) {
        const dx = Math.round(at[0] - (x0 + x1) / 2), dy = Math.round(at[1] - (y0 + y1) / 2);
        objs.forEach((o) => { const def = TYPES[o.type]; if (def.space !== 'graph' && def.translate) def.translate(o, dx, dy); });
      }
      store.add(objs);
      editor.toast(`Added: ${tpl.name}`);
    },
    setTool(tool) { canvas.setTool(tool); },
    onToolChange() {
      sidebar?.render();
      root.classList.toggle('mde-tool-active', !!canvas.tool);
      root.querySelectorAll('.qt').forEach((b) => b.classList.toggle('on', b.dataset.qt === 'move' ? !canvas.tool : canvas.tool?.label === b.dataset.qt));
    },
    onPanelsChange() {
      root.querySelector('[data-cmd="layers"]').classList.toggle('on', layers.visible);
      root.querySelector('[data-cmd="keyboard"]').classList.toggle('on', editor.keyboard.open);
      root.querySelector('.mde-toolbar [data-cmd="options"]').classList.toggle('on', root.querySelector('.mde-options').classList.contains('open'));
    },
    /** Apply a rotate/flip transform to object `id` and everything grouped inside it (mutates `objects`). */
    /** Group the objects picked with Ctrl + click, or ungroup the selected group. */
    toggleGroup() {
      const sel = store.selection;
      const one = store.selectedObject;
      if (sel.length < 2 && one?.type === 'group') {
        // ungroup: everything inside goes back to where the group was
        store.checkpoint();
        const kids = store.childrenOf(one.id).map((c) => c.id);
        store.objects = store.objects.filter((o) => o.id !== one.id).map((o) => {
          if (!kids.includes(o.id) || TYPES[o.type]?.space === 'graph') return o;
          const n = { ...o };
          if (one.parentId) n.parentId = one.parentId; else delete n.parentId;
          return n;
        });
        store.normalize();
        store.selected = kids[0] ?? null; store.part = null; store.multi = kids.slice(1);
        store.emit('structure');
        editor.toast('Ungrouped');
        return;
      }
      if (sel.length < 2) { editor.toast('Hold Ctrl (⌘ on a Mac) and click two or more objects, then group them'); return; }
      // only the outermost picked objects (not parts of something else that is picked); graph objects stay in their axes
      const anc = (id) => { const out = []; let o = store.get(id); for (let k = 0; o && k < 30; k++) { const p = store.parentOf(o); if (!p) break; out.push(p); o = store.get(p); } return out; };
      const ids = sel.filter((id) => !anc(id).some((a) => sel.includes(a)) && TYPES[store.get(id)?.type]?.space !== 'graph');
      if (ids.length < 2) { editor.toast('Pick at least two separate objects to group'); return; }
      store.checkpoint();
      const g = editor.createObj('group', {});
      const parents = new Set(ids.map((id) => store.get(id).parentId || null));
      if (parents.size === 1 && [...parents][0]) g.parentId = [...parents][0];
      const at = Math.max(...ids.map((id) => store.objects.findIndex((o) => o.id === id)));
      store.objects = store.objects.map((o) => (ids.includes(o.id) ? { ...o, parentId: g.id } : o));
      store.objects.splice(at + 1, 0, g);
      store.normalize();
      store.selected = g.id; store.part = null; store.multi = [];
      store.emit('structure');
      editor.toast(`Grouped ${ids.length} objects – click the group button again to ungroup`);
    },
    /** Put a resized object back to the size it had before (its bottom-left corner stays put). */
    resetSize(id) {
      const o = store.get(id);
      if (!o) return;
      store.checkpoint();
      const objects = structuredClone(store.objects), n = objects.find((x) => x.id === id);
      if (n.rsz0) {
        n.width = n.rsz0.width;
        if (n.rsz0.height != null) n.height = n.rsz0.height;
        delete n.rsz0;
      }
      if (n.rsz) {
        const ctx = makeContext(objects), ids = [id, ...store.descendantsOf(id)];
        const [x0, y0] = primsBBox(objects.filter((x) => ids.includes(x.id)).flatMap((x) => renderObject(x, ctx)));
        const rs = n.rsz;
        this.applyTransform(objects, id, scaleAbout([x0, y0], 1 / rs.sx, 1 / rs.sy));
        delete objects.find((x) => x.id === id).rsz;
      }
      store.setObjects(objects);
      editor.toast('Back to its original size');
    },
    applyTransform(objects, id, T) {
      const ids = [id, ...store.descendantsOf(id)];
      for (const o of objects) {
        const def = TYPES[o.type];
        if (!ids.includes(o.id) || !def || def.space === 'graph') continue; // graph objects turn with their axes
        if (def.transform && !o.gxf) def.transform(o, T);
        else if (T.sx != null && !o.gxf && resizeByProps(o, T)) { /* resized through its own size settings */ }
        else if (T.g) o.gxf = o.gxf ? gxfCompose(T.g, o.gxf) : T.g;
      }
    },
    /** Add a text box in the middle of the view and select it. */
    addText(label, props = {}) {
      const c = canvas.centre();
      const o = editor.createObj('text', { x: Math.round(c[0]), y: Math.round(c[1]), text: label, ...props });
      store.add(o);
      store.select(o.id);
      return o;
    },
    /** Paint bucket for Venn diagrams: while on, clicking a region of that diagram fills it. */
    paint: null,
    togglePaint(id, colour) {
      editor.paint = editor.paint?.id === id ? null : { id, colour };
      root.classList.toggle('mde-painting', !!editor.paint);
      if (editor.paint) editor.toast('Click regions of the Venn diagram to fill them – click again to clear');
    },
    /** Can the current selection be rotated / flipped? (not graph objects, not a single part) */
    canTransform() {
      const o = store.selectedObject;
      if (!o || store.part) return false;
      return TYPES[o.type]?.space !== 'graph'; // a graph object can only turn with its axes
    },
    transformSelected(kind, deg = 0) {
      const o = store.selectedObject;
      if (!o || !this.canTransform()) return;
      const ctx = makeContext(store.objects);
      const ids = [o.id, ...store.descendantsOf(o.id)];
      const [x0, y0, x1, y1] = primsBBox(store.objects.filter((x) => ids.includes(x.id)).flatMap((x) => renderObject(x, ctx)));
      const c = [(x0 + x1) / 2, (y0 + y1) / 2];
      const T = { ccw: rotateAbout(c, 90), cw: rotateAbout(c, -90), rotby: rotateAbout(c, deg), fliph: mirrorAbout(c, 90), flipv: mirrorAbout(c, 0) }[kind];
      // objects without their own rotate/flip get a generic 90° turn or flip about a whole-number point (stays on the dot grid)
      const lin = { ccw: [0, -1, 1, 0], cw: [0, 1, -1, 0], fliph: [-1, 0, 0, 1], flipv: [1, 0, 0, -1] }[kind];
      if (lin) {
        const gc = [Math.round(c[0] * 2) / 2, Math.round(c[1] * 2) / 2];
        if ((gc[0] + gc[1]) % 1) gc[1] = Math.round(gc[1]);
        T.g = [...lin, gc[0] - (lin[0] * gc[0] + lin[1] * gc[1]), gc[1] - (lin[2] * gc[0] + lin[3] * gc[1])];
      }
      const objects = structuredClone(store.objects);
      this.applyTransform(objects, o.id, T);
      store.checkpoint();
      store.setObjects(objects);
    },
    /** Find a construction tool by label in any module (used by the always-available top-bar tools). */
    findTool(label) { for (const m of MODULES) { const t = m.tools.find((x) => x.label === label); if (t) return t; } return null; },
    focusField(key) { props.focus(key); },
    duplicate() {
      const o = store.selectedObject;
      if (!o) return;
      const c = structuredClone(o);
      c.id = newId();
      const def = TYPES[c.type];
      if (def.translate && def.space !== 'graph') def.translate(c, 0.5, -0.5);
      store.add(c);
    },
    getTikz: (opts = {}) => sceneToTikz(store.objects, { ...store.settings, ...opts }),
    getSVG: (opts = {}) => sceneToSVG(store.objects, opts.pxPerCm || 0, opts.background ?? null),
    getJSON: () => ({ version: 2, objects: structuredClone(store.objects), settings: { ...store.settings } }),
    load(data) {
      const d = typeof data === 'string' ? JSON.parse(data) : data;
      if (d.settings) Object.assign(store.settings, d.settings);
      syncStyleDefaults();
      store.load((d.objects || []).filter((o) => TYPES[o.type]).map(migrate).map(migrateObject));
      requestAnimationFrame(() => canvas.fit());
    },
    onChange(fn) { changeListeners.add(fn); return () => changeListeners.delete(fn); },
    toast(msg) { const t = $('.mde-toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2200); },
  };

  const canvas = new Canvas($('.mde-canvas-host'), store, editor);
  editor.canvas = canvas;
  const props = new PropertiesPanel($('.mde-props'), store, editor);
  new OptionsPanel($('.mde-options-body'), store, editor);
  const layers = new LayersPanel($('.mde-layers'), store, editor);
  editor.layers = layers;
  editor.keyboard = new MathKeyboard(root, editor);
  const sidebar = new Sidebar($('.mde-sidebar'), editor);
  const kbToggle = editor.keyboard.toggle.bind(editor.keyboard);
  editor.keyboard.toggle = (t) => { kbToggle(t); editor.onPanelsChange(); };
  const kbShow = editor.keyboard.show.bind(editor.keyboard);
  editor.keyboard.show = (t) => { kbShow(t); editor.onPanelsChange(); };
  const kbHide = editor.keyboard.hide.bind(editor.keyboard);
  editor.keyboard.hide = () => { kbHide(); editor.onPanelsChange(); };

  const syncToggles = () => root.querySelectorAll('[data-set]').forEach((el) => { el.checked = !!store.settings[el.dataset.set]; });
  // resizable side panels (widths are remembered)
  const applyWidths = () => {
    if (store.settings.sideW) root.style.setProperty('--side-w', `${store.settings.sideW}px`);
    if (store.settings.propsW) root.style.setProperty('--props-w', `${store.settings.propsW}px`);
  };
  applyWidths();
  root.querySelectorAll('.mde-split').forEach((sp) => {
    sp.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      sp.setPointerCapture(e.pointerId);
      const left = sp.classList.contains('mde-split-l'), r = root.getBoundingClientRect();
      sp.classList.add('active');
      const move = (ev) => {
        if (left) store.settings.sideW = Math.round(Math.max(170, Math.min(560, ev.clientX - r.left)));
        else store.settings.propsW = Math.round(Math.max(230, Math.min(640, r.right - ev.clientX)));
        applyWidths();
      };
      const up = () => { sp.classList.remove('active'); sp.removeEventListener('pointermove', move); sp.removeEventListener('pointerup', up); store.setSetting(left ? 'sideW' : 'propsW', store.settings[left ? 'sideW' : 'propsW']); };
      sp.addEventListener('pointermove', move);
      sp.addEventListener('pointerup', up);
    });
    sp.addEventListener('dblclick', () => { const k = sp.classList.contains('mde-split-l') ? 'sideW' : 'propsW'; root.style.removeProperty(k === 'sideW' ? '--side-w' : '--props-w'); store.setSetting(k, null); });
  });
  /** Resize objects that have a position and size (charts, axes, number lines): change those, so text stays sharp and ranges stay. */
  function resizeByProps(o, T) {
    const has = (k) => typeof o[k] === 'number';
    // round things drawn from a centre and a radius (pie charts, Venn diagrams): stay round
    if (has('x') && has('y') && has('r') && !has('width')) {
      const [x, y] = T.f([o.x, o.y]);
      o.x = +x.toFixed(3); o.y = +y.toFixed(3);
      o.r = +(o.r * Math.sqrt(Math.abs(T.sx * T.sy))).toFixed(3);
      return true;
    }
    if (!has('x') || !has('y') || !(has('width') || has('length'))) return false;
    const [x, y] = T.f([o.x, o.y]);
    o.x = +x.toFixed(3); o.y = +y.toFixed(3);
    if (has('width')) o.width = +(o.width * Math.abs(T.sx)).toFixed(3);
    if (has('height')) o.height = +(o.height * Math.abs(T.sy)).toFixed(3);
    if (has('length')) o.length = +(o.length * Math.abs(T.sx)).toFixed(3);
    return true;
  }
  // ---------------------------------------------------------------- toolbar colours (line / fill / text)
  const COL_KEY = { line: 'color', fill: 'fill', text: 'textColor' };
  const COL_DEFAULT = { line: '#e02424', fill: '#1c64f2', text: '#e02424' };
  const lastColour = (k) => store.settings.lastColours?.[k] || COL_DEFAULT[k];
  const syncColourBars = () => root.querySelectorAll('[data-bar]').forEach((el) => {
    const c = lastColour(el.dataset.bar);
    el.style.background = c === 'none' ? 'repeating-linear-gradient(45deg,#fff 0 3px,#e02424 3px 4px)' : c;
  });
  /** Colour the selected object (or part) with this line / fill / text colour. */
  function colourSelection(kind, colour) {
    const o = store.selectedObject;
    if (!o) { editor.toast('Select something first – the colour is used for the next thing you colour'); return; }
    const part = store.part, key = COL_KEY[kind];
    const prims = renderObject(o, makeContext(store.objects)).filter((p) => !part || p.part === part);
    const can = { line: prims.some((p) => (p.k === 'path' || p.k === 'arc' || p.k === 'ellipse') && p.color !== 'none'), fill: prims.some((p) => p.fillable || p.k === 'region'), text: prims.some((p) => p.k === 'text') }[kind];
    if (!can && !(key in o)) { editor.toast({ line: 'This has no lines to colour', fill: 'This has nothing to fill', text: 'This has no text' }[kind]); return; }
    // a fill needs to be visible (but keep the opacity of things that already have one, e.g. pie chart sectors)
    const transparent = prims.filter((p) => p.fillable).every((p) => !(p.fillOpacity > 0));
    props.apply(`${part ? 'p' : 'o'}:${key}`, colour, { structural: true });
    if (kind === 'fill' && colour !== 'none' && transparent) props.apply(`${part ? 'p' : 'o'}:fillOpacity`, 0.4, { structural: true });
  }
  // the selection's current value of a style (object, or the selected part)
  const PS_KEY = { fontSize: 'size' };
  function curVal(key) {
    const o = store.selectedObject;
    if (!o) return undefined;
    const pk = PS_KEY[key] || key;
    return store.part ? o.ps?.[store.part]?.[pk] ?? o[key] : o[key];
  }
  /** Line thickness / style, opacity, text size / bold / … for the selection (object or part). */
  function applyStyle(key, val, structural = true) {
    const o = store.selectedObject;
    if (!o) { editor.toast('Select something first'); return; }
    props.apply(`${store.part ? 'p' : 'o'}:${store.part ? PS_KEY[key] || key : key}`, val, { structural });
  }
  function popExtras(kind) {
    const pct = (v) => `${Math.round((v ?? 1) * 100)}%`;
    const range = (key, v, min, max, step, fmt, label) => `<div class="cp-range"><span>${label}</span><input type="range" data-range="${key}" data-fmt="${fmt}" min="${min}" max="${max}" step="${step}" value="${v}"><output>${fmt === '%' ? pct(v) : `${v} pt`}</output></div>`;
    const seg = (key, opts, v) => `<div class="cp-seg">${opts.map(([val, lab, t]) => `<button data-set="${key}" data-val="${val}" class="${String(v) === val ? 'on' : ''}" title="${t || ''}">${lab}</button>`).join('')}</div>`;
    if (kind === 'line') {
      return `<div class="cp-title">Line</div>${range('lw', curVal('lw') ?? 1, 0.2, 4, 0.1, 'pt', 'Thickness')}
        ${seg('dash', [['solid', '<svg width="34" height="8"><path d="M1 4H33" stroke="currentColor" stroke-width="2"/></svg>', 'Solid'], ['dashed', '<svg width="34" height="8"><path d="M1 4H33" stroke="currentColor" stroke-width="2" stroke-dasharray="5 3"/></svg>', 'Dashed'], ['dotted', '<svg width="34" height="8"><path d="M1 4H33" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-dasharray="0.1 4"/></svg>', 'Dotted']], curVal('dash') ?? 'solid')}
        ${range('lineOpacity', curVal('lineOpacity') ?? 1, 0.05, 1, 0.05, '%', 'Opacity')}`;
    }
    if (kind === 'fill') return `<div class="cp-title">Fill</div>${range('fillOpacity', curVal('fillOpacity') ?? 0.4, 0, 1, 0.05, '%', 'Opacity')}`;
    const sizes = FONT_SIZE_OPTIONS.map(([v, l]) => `<option value="${v}" ${v === (curVal('fontSize') ?? 'normalsize') ? 'selected' : ''}>${l}</option>`).join('');
    return `<div class="cp-title">Text</div>
      <div class="cp-range"><span>Size</span><select data-sel="fontSize">${sizes}</select></div>
      <div class="cp-row cp-biu">${seg('bold', [['toggle', '<b>B</b>', 'Bold (whole label)']], curVal('bold') ? 'toggle' : '')}${seg('italic', [['toggle', '<i>I</i>', 'Italic (whole label)']], curVal('italic') ? 'toggle' : '')}${seg('underline', [['toggle', '<u>U</u>', 'Underline (whole label)']], curVal('underline') ? 'toggle' : '')}</div>
      ${seg('font', [['serif', 'Serif'], ['sans', 'Sans'], ['mono', 'Typewriter']], curVal('font') || store.settings.font || 'serif')}
      ${seg('align', [['left', 'Left', 'Align left'], ['center', 'Centre', 'Centre'], ['right', 'Right', 'Align right']], curVal('align') || 'center')}
      ${range('textOpacity', curVal('textOpacity') ?? 1, 0.05, 1, 0.05, '%', 'Opacity')}`;
  }
  function openColourPop(kind, btn) {
    let pop = root.querySelector('.mde-colpop');
    if (pop && pop.dataset.k === kind) { pop.remove(); return; }
    pop?.remove();
    pop = document.createElement('div');
    pop.className = 'mde-colpop';
    pop.dataset.k = kind;
    const pal = store.settings.palette || [], recent = store.settings.recentColours || [], cur = lastColour(kind);
    const sw = (c) => `<button class="sw${c === cur ? ' on' : ''}" style="--c:${c}" data-c="${c}" title="${c}"></button>`;
    pop.innerHTML = `<div class="cp-title">${{ line: 'Line colour', fill: 'Fill colour', text: 'Text colour' }[kind]}</div>
      <div class="cp-row">${kind !== 'text' ? '<button class="sw none" data-c="none" title="None"></button>' : ''}${pal.map(sw).join('')}
        <label class="sw custom" title="Custom colour"><input type="color" value="${/^#[0-9a-f]{6}$/i.test(cur) ? cur : '#888888'}"></label></div>
      <div class="cp-title">Recent colours</div>
      <div class="cp-row">${recent.length ? recent.slice(0, 12).map(sw).join('') : '<span class="cp-help">Colours you pick with the colour wheel appear here.</span>'}</div>
      ${popExtras(kind)}`;
    root.appendChild(pop);
    const r = btn.getBoundingClientRect();
    Object.assign(pop.style, { left: `${Math.min(window.innerWidth - 250, r.left - 30)}px`, top: `${r.bottom + 6}px` });
    const choose = (c) => { store.setSetting('lastColours', { ...(store.settings.lastColours || {}), [kind]: c }); syncColourBars(); pop.remove(); colourSelection(kind, c); };
    pop.addEventListener('click', (e) => {
      const s = e.target.closest('[data-c]'); if (s) { choose(s.dataset.c); return; }
      const set = e.target.closest('[data-set]');
      if (set) {
        const [key, raw] = [set.dataset.set, set.dataset.val];
        const val = raw === 'toggle' ? !curVal(key) : raw;
        applyStyle(key, val);
        pop.querySelectorAll(`[data-set="${key}"]`).forEach((x) => x.classList.toggle('on', raw === 'toggle' ? !!val : x.dataset.val === String(val)));
      }
    });
    pop.addEventListener('input', (e) => { const t = e.target; if (t.dataset.range) { applyStyle(t.dataset.range, +t.value, false); const out = t.parentElement.querySelector('output'); if (out) out.textContent = t.dataset.fmt === '%' ? `${Math.round(t.value * 100)}%` : `${t.value} pt`; } });
    pop.addEventListener('change', (e) => { const t = e.target; if (t.dataset.range) applyStyle(t.dataset.range, +t.value, true); if (t.dataset.sel) applyStyle(t.dataset.sel, t.value); });
    pop.querySelector('input[type=color]').addEventListener('change', (e) => { props._rememberColour(e.target.value); choose(e.target.value); });
    setTimeout(() => document.addEventListener('pointerdown', function close(ev) { if (!pop.contains(ev.target) && !ev.target.closest('[data-cmd="coldrop"]')) { pop.remove(); document.removeEventListener('pointerdown', close); } }), 0);
  }
  syncColourBars();
  const syncXf = () => { const ok = editor.canTransform(); root.querySelectorAll('.mde-xf button').forEach((x) => { x.disabled = !ok; }); };
  store.on((reason) => {
    if (reason === 'settings') syncStyleDefaults();
    if (editor.paint && store.selected !== editor.paint.id) { editor.paint = null; root.classList.remove('mde-painting'); }
    canvas.render();
    syncToggles();
    syncXf();
    if (reason === 'settings') {
      syncStyleDefaults();
      try { localStorage.setItem('mde-prefs', JSON.stringify(Object.fromEntries(PREF_KEYS.map((k) => [k, store.settings[k]])))); } catch { /* ignore */ }
      sidebar.thumbCache.clear();
      sidebar.render();
    }
    clearTimeout(changeTimer);
    changeTimer = setTimeout(() => changeListeners.forEach((fn) => fn(editor)), 150);
    if (options.autosave !== false && reason !== 'select' && store.objects.length) try { localStorage.setItem('mde-autosave', JSON.stringify(editor.getJSON())); } catch { /* ignore */ }
  });

  // ---------------------------------------------------------------- dialogs
  // the download window has two tabs: a picture, or the TikZ code
  let dlTab = 'image';
  const DL_TABS = `<div class="mde-dltabs"><button data-dltab="image">${I.image}<span>Image (PNG / SVG)</span></button><button data-dltab="tex">${I.tex}<span>TikZ / .tex</span></button></div>`;
  function downloadDialog(tab = dlTab) { dlTab = tab; (tab === 'tex' ? texDialog : imageDialog)(); }
  function modal(title, body, onMount) {
    const wrap = document.createElement('div');
    wrap.className = 'mde-modal-wrap';
    const tabbed = title === 'TikZ code' || title === 'Export image';
    const head = tabbed ? `<b>Download</b>${DL_TABS}` : `<b>${title}</b>`;
    wrap.innerHTML = `<div class="mde-modal" role="dialog" aria-label="${title}"><div class="mde-modal-head">${head}<button data-close title="Close">✕</button></div><div class="mde-modal-body">${body}</div></div>`;
    if (tabbed) {
      const cur = title === 'TikZ code' ? 'tex' : 'image';
      wrap.querySelectorAll('[data-dltab]').forEach((b) => b.classList.toggle('on', b.dataset.dltab === cur));
      wrap.querySelector('.mde-dltabs').addEventListener('click', (e) => {
        const b = e.target.closest('[data-dltab]');
        if (!b || b.dataset.dltab === cur) return;
        e.stopPropagation(); close(); downloadDialog(b.dataset.dltab);
      });
    }
    root.appendChild(wrap);
    const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey, true); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    document.addEventListener('keydown', onKey, true);
    wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.closest('[data-close]')) close(); });
    onMount?.(wrap.querySelector('.mde-modal'), close);
    return close;
  }

  function texDialog() {
    const s = store.settings;
    const bgOn = (s.background || '#ffffff').toLowerCase() !== '#ffffff';
    modal('TikZ code', `
      <div class="mde-modal-opts">
        <label class="pp-toggle"><input type="checkbox" data-o="standalone" ${s.standalone ? 'checked' : ''}><span></span>Standalone LaTeX document</label>
        ${bgOn ? `<label class="pp-toggle"><input type="checkbox" data-o="includeBackground" ${s.includeBackground ? 'checked' : ''}><span></span>Include background colour</label>` : ''}
        <label class="mde-scale">Scale <input type="number" step="0.1" min="0.1" data-o="scale" value="${s.scale ?? 1}"></label>
      </div>
      <pre class="mde-code-text"></pre>
      <div class="mde-modal-btns">
        <button data-a="copy">Copy</button>
        <button data-a="overleaf" title="Opens Overleaf in a new tab">Open in Overleaf</button>
        <button data-a="download" class="primary">Download .tex</button>
      </div>`, (el) => {
      const code = el.querySelector('.mde-code-text');
      const refresh = () => { code.textContent = editor.getTikz(); };
      refresh();
      el.addEventListener('change', (e) => {
        const k = e.target.dataset.o;
        if (!k) return;
        store.setSetting(k, e.target.type === 'checkbox' ? e.target.checked : Math.max(0.1, parseFloat(e.target.value) || 1));
        refresh();
      });
      el.addEventListener('click', async (e) => {
        const a = e.target.closest('[data-a]')?.dataset.a;
        if (a === 'download') download('diagram.tex', editor.getTikz(), 'text/x-tex');
        if (a === 'copy') {
          try { await navigator.clipboard.writeText(editor.getTikz()); } catch {
            const r = document.createRange(); r.selectNodeContents(code); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); document.execCommand('copy');
          }
          editor.toast('TikZ code copied');
        }
        if (a === 'overleaf') {
          const f = document.createElement('form');
          f.method = 'POST'; f.action = 'https://www.overleaf.com/docs'; f.target = '_blank';
          const i = document.createElement('input'); i.type = 'hidden'; i.name = 'encoded_snip';
          i.value = encodeURIComponent(editor.getTikz({ standalone: true }));
          f.appendChild(i); document.body.appendChild(f); f.submit(); f.remove();
        }
      });
    });
  }

  function imageDialog() {
    const bg = store.settings.background || '#ffffff';
    modal('Export image', `
      <div class="mde-modal-opts mde-col">
        <div class="pp-row"><label>Format</label><div class="pp-seg"><button data-f="png" class="on">PNG</button><button data-f="svg">SVG</button></div></div>
        <div class="pp-row"><label>Background</label><div class="pp-seg"><button data-bg="none">Transparent</button><button data-bg="canvas" class="on"><i class="mde-chip" style="background:${bg}"></i> Canvas colour</button></div></div>
        <div class="pp-row mde-res"><label>Resolution</label><div class="pp-seg"><button data-r="59">150 dpi</button><button data-r="118" class="on">300 dpi</button><button data-r="236">600 dpi</button></div></div>
      </div>
      <div class="mde-img-preview"></div>
      <div class="mde-modal-btns"><button data-a="download" class="primary">Download</button></div>`, (el, close) => {
      const st = { f: 'png', bg: 'canvas', r: 118 };
      const prev = el.querySelector('.mde-img-preview');
      const refresh = () => {
        el.querySelectorAll('[data-f]').forEach((b) => b.classList.toggle('on', b.dataset.f === st.f));
        el.querySelectorAll('[data-bg]').forEach((b) => b.classList.toggle('on', b.dataset.bg === st.bg));
        el.querySelectorAll('[data-r]').forEach((b) => b.classList.toggle('on', +b.dataset.r === st.r));
        el.querySelector('.mde-res').style.display = st.f === 'png' ? '' : 'none';
        prev.classList.toggle('checker', st.bg === 'none');
        prev.innerHTML = sceneToSVG(store.objects, 0, st.bg === 'canvas' ? bg : null);
      };
      refresh();
      el.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.f) st.f = b.dataset.f;
        if (b.dataset.bg) st.bg = b.dataset.bg;
        if (b.dataset.r) st.r = +b.dataset.r;
        if (b.dataset.a === 'download') {
          const background = st.bg === 'canvas' ? bg : null;
          if (st.f === 'svg') download('diagram.svg', sceneToSVG(store.objects, 0, background), 'image/svg+xml');
          else {
            const img = new Image();
            img.onload = () => {
              const c = document.createElement('canvas');
              c.width = img.width; c.height = img.height;
              c.getContext('2d').drawImage(img, 0, 0);
              c.toBlob((blob) => download('diagram.png', blob), 'image/png');
            };
            img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sceneToSVG(store.objects, st.r, background))}`;
          }
          close();
          return;
        }
        refresh();
      });
    });
  }

  // ---------------------------------------------------------------- commands
  const commands = {
    new: () => { if (!store.objects.length || confirm('Clear the current diagram?')) store.clear(); },
    open: () => $('.mde-file').click(),
    save: () => download('diagram.json', JSON.stringify(editor.getJSON(), null, 2), 'application/json'),
    undo: () => store.undo(),
    redo: () => store.redo(),
    duplicate: () => editor.duplicate(),
    delete: () => store.selected && store.remove(store.selected),
    zoomin: () => canvas.zoom(1.25),
    zoomout: () => canvas.zoom(0.8),
    fit: () => canvas.fit(),
    move: () => editor.setTool(null),
    front: () => store.selected && store.move(store.selected, 'top'),
    forward: () => store.selected && store.move(store.selected, 1),
    backward: () => store.selected && store.move(store.selected, -1),
    back: () => store.selected && store.move(store.selected, 'bottom'),
    layers: () => layers.toggle(),
    keyboard: () => editor.keyboard.toggle(),
    options: () => { $('.mde-options').classList.toggle('open'); editor.onPanelsChange(); },
    tex: () => downloadDialog('tex'),
    image: () => downloadDialog('image'),
    download: () => downloadDialog(),
    group: () => editor.toggleGroup(),
  };
  root.addEventListener('click', (e) => {
    const q = e.target.closest('.qt[data-qt]');
    if (q && q.dataset.qt !== 'move') {
      const t = editor.findTool(q.dataset.qt);
      editor.setTool(canvas.tool === t ? null : t);
      return;
    }
    const b = e.target.closest('[data-cmd]');
    if (b?.dataset.cmd === 'xf') { editor.transformSelected(b.dataset.k); return; }
    if (b?.dataset.cmd === 'colapply') { colourSelection(b.dataset.k, lastColour(b.dataset.k)); return; }
    if (b?.dataset.cmd === 'coldrop') { openColourPop(b.dataset.k, b); return; }
    if (b && commands[b.dataset.cmd]) commands[b.dataset.cmd]();
  });
  root.addEventListener('change', (e) => {
    if (e.target.dataset.set) store.setSetting(e.target.dataset.set, e.target.checked);
  });
  $('.mde-file').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try { editor.load(await f.text()); } catch (err) { alert(`Could not open file: ${err.message}`); }
    e.target.value = '';
  });

  // ---------------------------------------------------------------- keyboard
  document.addEventListener('keydown', (e) => {
    if (!root.isConnected || root.querySelector('.mde-modal-wrap')) return;
    const tag = document.activeElement?.tagName;
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'MATH-FIELD' || !!document.activeElement?.isContentEditable;
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === 'Escape') { if (typing) document.activeElement.blur(); canvas.cancel(); return; }
    if (mod && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); e.shiftKey ? store.redo() : store.undo(); return; }
    if (mod && e.key.toLowerCase() === 'y' && !typing) { e.preventDefault(); store.redo(); return; }
    if (typing) return;
    if (e.key === 'Enter' && canvas.tool) { canvas.finishPoly(); return; }
    // H hides the selected object (or the selected part); show it again from the selection pane / parts list
    // (not when a text box or a label is selected – then H is just the first letter you type)
    const selO = store.selectedObject;
    const isTextSel = !!selO && (selO.type === 'text' || (store.part && (TYPES[selO.type]?.textKey?.(selO, store.part)
      || renderObject(selO, makeContext(store.objects)).some((p) => p.part === store.part && p.k === 'text'))));
    if (!mod && !e.altKey && e.key.toLowerCase() === 'h' && store.selected && !canvas.tool && !isTextSel) {
      e.preventDefault();
      const o = store.selectedObject, n = structuredClone(o);
      if (store.part) { n.ps = n.ps || {}; n.ps[store.part] = { ...(n.ps[store.part] || {}), hide: true }; store.replace(n); store.select(o.id, null); }
      else { n.hidden = true; store.replace(n); store.select(null); }
      editor.toast(n.hidden ? 'Hidden – show it again from the selection pane (eye button)' : 'Part hidden – show it again from the parts list');
      return;
    }
    // typing with a labelled object (or label) selected replaces its text
    if (!mod && !e.altKey && e.key.length === 1 && store.selected && !canvas.tool) {
      const tf = root.querySelector('.mde-props .pp-textfirst');
      const box = tf && (tf.querySelector('mde-richtext') || tf.querySelector('textarea[data-b], input[data-b]:not([type=color]):not([type=range]):not([type=checkbox])'));
      if (box) {
        e.preventDefault();
        const det = box.closest('details'); if (det && !det.open) { det.dataset.auto = '1'; det.open = true; }
        box.focus();
        box.value = e.key;
        box.setSelectionRange(1, 1);
        box.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }
    }
    if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); editor.duplicate(); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && store.selected) {
      e.preventDefault();
      if (store.part) { props.apply('p:hide', true, { structural: true }); store.select(store.selected, null); } else if (store.multi.length) { const ids = store.selection; ids.forEach((id) => store.remove(id)); } else store.remove(store.selected);
      return;
    }
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    const o = store.selectedObject;
    if (arrows[e.key] && o && TYPES[o.type].translate) {
      e.preventDefault();
      const def = TYPES[o.type];
      let step = e.shiftKey ? 0.1 : (store.settings.subGrid || 1);
      if (def.space === 'graph') step = e.shiftKey ? 0.1 : (store.get(o.axesId)?.snapStep || 1);
      const n = structuredClone(o);
      def.translate(n, arrows[e.key][0] * step, arrows[e.key][1] * step);
      store.replace(n, { key: `${o.id}:nudge` });
    }
  });

  // ---------------------------------------------------------------- start
  // start with an empty canvas; offer to bring back the last diagram if there is one
  if (options.initial?.objects?.length) editor.load(options.initial);
  else if (options.autosave !== false) {
    let last = null;
    try { last = JSON.parse(localStorage.getItem('mde-autosave') || 'null'); } catch { /* ignore */ }
    if (last?.objects?.length) {
      const bar = document.createElement('div');
      bar.className = 'mde-restore';
      bar.innerHTML = `<span>Carry on with your last diagram (${last.objects.length} object${last.objects.length > 1 ? 's' : ''})?</span><button data-r="yes" class="primary">Restore</button><button data-r="no">No thanks</button>`;
      $('.mde-canvas-host').appendChild(bar);
      const close = () => bar.remove();
      bar.addEventListener('click', (e) => { const r = e.target.closest('[data-r]')?.dataset.r; if (r === 'yes') editor.load(last); if (r) close(); });
      const off = store.on((reason) => { if (reason !== 'select' && reason !== 'settings' && store.objects.length) { close(); off(); } });
    }
  }
  syncToggles();
  syncXf();
  editor.onToolChange();
  editor.onPanelsChange();
  requestAnimationFrame(() => canvas.fit());
  return editor;
}
