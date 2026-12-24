// Application state with undo/redo. All edits go through here so every view stays in sync.
import { TYPES } from './registry.js';
import { makeContext, detachRefs } from './scene.js';

export const DEFAULT_PALETTE = ['#000000', '#808080', '#ffffff', '#e02424', '#1c64f2', '#0e9f6e'];

/** Ready-made colour themes: palette + canvas background + default colours for new objects. */
export const PALETTE_THEMES = [
  { name: 'Classic', palette: DEFAULT_PALETTE, background: '#ffffff', line: '#000000', fill: '#1c64f2', text: '#000000' },
  { name: 'Exam (black & white)', palette: ['#000000', '#404040', '#7f7f7f', '#bfbfbf', '#e5e5e5', '#ffffff'], background: '#ffffff', line: '#000000', fill: '#bfbfbf', text: '#000000' },
  { name: 'Colour-blind safe', palette: ['#000000', '#e69f00', '#56b4e9', '#009e73', '#f0e442', '#0072b2', '#d55e00', '#cc79a7', '#ffffff'], background: '#ffffff', line: '#000000', fill: '#56b4e9', text: '#000000' },
  { name: 'Warm classroom', palette: ['#2d3142', '#e76f51', '#f4a261', '#e9c46a', '#2a9d8f', '#8ab17d', '#a8dadc', '#fffdf7'], background: '#fffdf7', line: '#2d3142', fill: '#a8dadc', text: '#2d3142' },
  { name: 'Night', palette: ['#ffffff', '#58c4dd', '#83c167', '#ffff00', '#fc6255', '#9a72ac', '#f0ac5f', '#5cd0b3', '#888888', '#111111'], background: '#111111', line: '#ffffff', fill: '#58c4dd', text: '#ffffff', dark: true },
];
// ---------- recolouring ----------
function hsl(hex) {
  const h = (hex || '#000000').replace('#', '');
  const r = parseInt(h.slice(0, 2), 16) / 255, g = parseInt(h.slice(2, 4), 16) / 255, b = parseInt(h.slice(4, 6), 16) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let hue = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (hue * 60 + 360) % 360, s, l };
}
const greyHex = (l) => { const v = Math.round(Math.max(0, Math.min(1, l)) * 255).toString(16).padStart(2, '0'); return `#${v}${v}${v}`; };
/**
 * Build a function that maps any colour of a diagram made with `from` colours onto the `to` theme:
 * default line / text / fill / background colours map directly, palette colours map by position,
 * other colours go to the theme colour with the nearest hue (or nearest lightness for greyscale themes),
 * and greys are inverted when moving between light and dark backgrounds.
 */
export function makeRecolour(from, to) {
  const direct = new Map();
  const add = (a, b) => { if (a && b && /^#[0-9a-f]{6}$/i.test(a) && !direct.has(a.toLowerCase())) direct.set(a.toLowerCase(), b); };
  add(from.line, to.line); add(from.text, to.text); add(from.fill, to.fill); add(from.background, to.background);
  (from.palette || []).forEach((c, i) => add(c, to.palette[i % to.palette.length]));
  const flip = isDark(from.background) !== isDark(to.background);
  const coloured = to.palette.filter((c) => { const q = hsl(c); return q.s > 0.25 && q.l > 0.15 && q.l < 0.9; });
  return (hex) => {
    if (typeof hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(hex)) return hex;
    const k = hex.toLowerCase();
    if (direct.has(k)) return direct.get(k);
    const q = hsl(k);
    if (q.s < 0.15) return flip ? greyHex(1 - q.l) : hex;
    if (coloured.length) {
      let best = coloured[0], bd = 999;
      for (const c of coloured) { const d = Math.abs(((hsl(c).h - q.h + 540) % 360) - 180); if (d < bd) { bd = d; best = c; } }
      return best;
    }
    let best = to.palette[0], bd = 9;
    for (const c of to.palette) { const d = Math.abs(hsl(c).l - q.l); if (d < bd && c.toLowerCase() !== to.background.toLowerCase()) { bd = d; best = c; } }
    return best;
  };
}
/** Recolour every colour value inside the given objects (in place). */
export function recolourObjects(objects, fn) {
  const walk = (v) => {
    if (typeof v === 'string') return fn(v);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') { for (const k of Object.keys(v)) if (k !== 'id' && k !== 'type') v[k] = walk(v[k]); }
    return v;
  };
  objects.forEach(walk);
  return objects;
}

export const isDark = (hex) => { const h = (hex || '#ffffff').replace('#', ''); return parseInt(h.slice(0, 2), 16) * 0.3 + parseInt(h.slice(2, 4), 16) * 0.59 + parseInt(h.slice(4, 6), 16) * 0.11 < 128; };

export class Store {
  constructor() {
    this.objects = [];
    this.selected = null;
    this.part = null; // selected part of the selected object (null = whole object)
    this.multi = []; // more objects picked with Ctrl / ⌘ + click (moved together, grouped …)
    this.settings = {
      snap: true, subGrid: 0, showGrid: true, standalone: true, scale: 1, includeBackground: false,
      background: '#ffffff', palette: [...DEFAULT_PALETTE], defaultLine: '#000000', defaultFill: '#1c64f2', defaultText: '#000000', themeName: 'Classic', font: 'serif', recentColours: [],
    };
    this.undoStack = [];
    this.redoStack = [];
    this.listeners = new Set();
    this._lastKey = null;
    this._lastTime = 0;
  }

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  /** reason: 'select' | 'change' | 'structure' | 'settings' | 'load'; source: optional id of the view that made the change */
  emit(reason = 'change', source = null) { for (const fn of this.listeners) fn(reason, source); }

  get(id) { return this.objects.find((o) => o.id === id); }
  get selectedObject() { return this.get(this.selected); }
  /** Replace the whole object list without an undo point (used while dragging). */
  setObjects(list, source = null) { this.objects = list; this.emit('change', source); }

  /** Save an undo point. Repeated edits with the same key within 1 s are merged (e.g. typing). */
  checkpoint(key = null) {
    const now = Date.now();
    if (key && key === this._lastKey && now - this._lastTime < 1000) { this._lastTime = now; return; }
    this.undoStack.push(JSON.stringify(this.objects));
    if (this.undoStack.length > 300) this.undoStack.shift();
    this.redoStack = [];
    this._lastKey = key; this._lastTime = now;
  }
  undo() {
    if (!this.undoStack.length) return;
    this.redoStack.push(JSON.stringify(this.objects));
    this.objects = JSON.parse(this.undoStack.pop());
    if (!this.get(this.selected)) { this.selected = null; this.part = null; }
    this._lastKey = null;
    this.emit('structure');
  }
  redo() {
    if (!this.redoStack.length) return;
    this.undoStack.push(JSON.stringify(this.objects));
    this.objects = JSON.parse(this.redoStack.pop());
    if (!this.get(this.selected)) { this.selected = null; this.part = null; }
    this._lastKey = null;
    this.emit('structure');
  }

  add(objs, select = true) {
    this.checkpoint();
    const list = Array.isArray(objs) ? objs : [objs];
    this.objects.push(...list);
    this.normalize();
    if (select && list.length) { this.selected = list[list.length - 1].id; this.part = null; }
    this.emit('structure');
  }

  // ------------------------------------------------------------------ hierarchy
  // Objects can sit inside another object: graph objects inside their axes (axesId), anything else via parentId.
  // The array is kept in drawing order (back → front) with each object's children directly after it.
  parentOf(o) {
    if (!o) return null;
    if (TYPES[o.type]?.space === 'graph') return this.get(o.axesId) ? o.axesId : null;
    return o.parentId && this.get(o.parentId) ? o.parentId : null;
  }
  childrenOf(id) { return this.objects.filter((o) => this.parentOf(o) === id); }
  descendantsOf(id) { const out = []; const walk = (i) => this.childrenOf(i).forEach((c) => { out.push(c.id); walk(c.id); }); walk(id); return out; }
  normalize() {
    const out = [], seen = new Set();
    const visit = (o) => { if (seen.has(o.id)) return; seen.add(o.id); out.push(o); this.objects.filter((c) => this.parentOf(c) === o.id).forEach(visit); };
    this.objects.filter((o) => !this.parentOf(o)).forEach(visit);
    this.objects.forEach(visit); // anything in a cycle
    this.objects = out;
  }
  /**
   * Move object `id` relative to `targetId`: 'front' (just in front of it), 'back' (just behind it) or 'inside' (into it).
   * Returns an error message or null.
   */
  reorder(id, targetId, where) {
    const o = this.get(id), t = this.get(targetId);
    if (!o || !t || id === targetId) return null;
    if (this.descendantsOf(id).includes(targetId)) return "An object can't go inside one of its own parts";
    const graph = TYPES[o.type]?.space === 'graph';
    const newParent = where === 'inside' ? t : this.get(this.parentOf(t));
    if (graph && newParent?.type !== 'axes') return 'Graph objects must stay inside a set of axes';
    if (!graph && where === 'inside' && TYPES[t.type]?.space === 'graph') return "Objects can't go inside a graph object – drop it onto the axes instead";
    this.checkpoint();
    if (graph) o.axesId = newParent.id;
    else if (newParent) o.parentId = newParent.id; else delete o.parentId;
    const block = [id, ...this.descendantsOf(id)];
    const moving = this.objects.filter((x) => block.includes(x.id));
    let rest = this.objects.filter((x) => !block.includes(x.id));
    let idx;
    if (where === 'inside') {
      const tb = [targetId, ...this.descendantsOf(targetId)].filter((x) => !block.includes(x));
      idx = Math.max(...tb.map((x) => rest.findIndex((r) => r.id === x))) + 1;
    } else if (where === 'front') {
      const tb = [targetId, ...this.descendantsOf(targetId)];
      idx = Math.max(...tb.map((x) => rest.findIndex((r) => r.id === x))) + 1;
    } else idx = rest.findIndex((r) => r.id === targetId);
    rest.splice(idx, 0, ...moving);
    this.objects = rest;
    this.normalize();
    this.emit('structure');
    return null;
  }

  /** Replace an object in place (used by drags and the property panel). */
  replace(obj, { key = null, source = null, checkpoint = true } = {}) {
    const i = this.objects.findIndex((o) => o.id === obj.id);
    if (i < 0) return;
    if (checkpoint) this.checkpoint(key);
    this.objects[i] = obj;
    this.emit('change', source);
  }
  remove(id) {
    const o = this.get(id);
    if (!o) return;
    this.checkpoint();
    // removing an object also removes everything inside it; references to it become fixed points
    const gone = new Set([id, ...this.descendantsOf(id)]);
    let list = this.objects;
    for (const g of gone) list = detachRefs(list, g);
    const ctx = makeContext(list);
    this.objects = list.filter((x) => !TYPES[x.type]?.isBroken?.(x, ctx));
    if (!this.get(this.selected)) { this.selected = null; this.part = null; }
    this.multi = this.multi.filter((x) => this.get(x));
    this.emit('structure');
  }
  /** Arrange among siblings: delta = 1 (forward), -1 (backward), 'top' (to front), 'bottom' (to back). */
  move(id, delta) {
    const o = this.get(id);
    if (!o) return;
    const p = this.parentOf(o);
    const sibs = this.objects.filter((x) => this.parentOf(x) === p);
    const i = sibs.findIndex((x) => x.id === id);
    const j = delta === 'top' ? sibs.length - 1 : delta === 'bottom' ? 0 : i + delta;
    if (j < 0 || j >= sibs.length || i === j) return;
    this.reorder(id, sibs[j].id, j > i ? 'front' : 'back');
  }
  select(id, part = null) {
    if (this.selected === id && this.part === part && !this.multi.length) return;
    this.selected = id; this.part = id ? part : null; this.multi = [];
    this.emit('select');
  }
  /** Ctrl / ⌘ + click: add an object to the selection, or take it out again. */
  toggleMulti(id) {
    if (!this.selected) { this.select(id); return; }
    this.part = null;
    if (id === this.selected) { this.selected = this.multi.shift() ?? null; }
    else if (this.multi.includes(id)) this.multi = this.multi.filter((x) => x !== id);
    else this.multi.push(id);
    this.emit('select');
  }
  /** Everything selected (the main object first). */
  get selection() { return [this.selected, ...this.multi].filter((id) => id && this.get(id)); }
  clear() { this.checkpoint(); this.objects = []; this.selected = null; this.part = null; this.emit('structure'); }
  load(objects) { this.checkpoint(); this.objects = objects; this.normalize(); this.selected = null; this.part = null; this.emit('load'); }
  setSetting(k, v) { this.settings[k] = v; this.emit('settings'); }

  /** Switch to a palette theme; optionally recolour the current diagram to match. */
  applyTheme(theme, recolour = true) {
    const s = this.settings;
    if (recolour && this.objects.length) {
      const fn = makeRecolour({ palette: s.palette, line: s.defaultLine, text: s.defaultText, fill: s.defaultFill, background: s.background }, theme);
      this.checkpoint();
      this.objects = recolourObjects(structuredClone(this.objects), fn);
    }
    s.themeName = theme.name;
    Object.assign(s, { palette: [...theme.palette], background: theme.background, defaultLine: theme.line, defaultFill: theme.fill, defaultText: theme.text });
    if (theme.dark) s.includeBackground = true;
    this.emit('settings');
    this.emit('structure');
  }
}
