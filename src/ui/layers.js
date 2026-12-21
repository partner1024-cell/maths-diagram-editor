// Selection pane: every object in drawing order (front at the top). Drag a row up or down to bring an
// object forwards or backwards, or drop it onto another row to put it inside that object (it then moves
// with it; graph objects can be moved between sets of axes). Expand a row to see the objects inside it
// and its parts. The eye hides/shows an object or part. Double-click a name to rename it.
import { TYPES } from '../core/registry.js';
import { makeContext, renderObject } from '../core/scene.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export class LayersPanel {
  constructor(host, store, editor) {
    this.host = host;
    this.store = store;
    this.editor = editor;
    this.open = new Set(); // expanded rows
    this.dragId = null;
    store.on(() => { if (this.visible) this.render(); });
    host.addEventListener('click', (e) => this._click(e));
    host.addEventListener('dblclick', (e) => this._rename(e));
    host.addEventListener('dragstart', (e) => {
      const row = e.target.closest('[data-oid]');
      if (!row) return;
      this.dragId = row.dataset.oid;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', this.dragId);
      row.classList.add('dragging');
    });
    host.addEventListener('dragend', () => { this.dragId = null; this._clearMarks(); host.querySelectorAll('.dragging').forEach((r) => r.classList.remove('dragging')); });
    host.addEventListener('dragover', (e) => {
      const row = e.target.closest('[data-oid]');
      if (!row || !this.dragId || row.dataset.oid === this.dragId) return;
      e.preventDefault();
      const zone = this._zone(e, row);
      this._clearMarks();
      row.classList.add(`drop-${zone}`);
    });
    host.addEventListener('dragleave', (e) => { if (!host.contains(e.relatedTarget)) this._clearMarks(); });
    host.addEventListener('drop', (e) => {
      const row = e.target.closest('[data-oid]');
      if (!row || !this.dragId) return;
      e.preventDefault();
      const zone = this._zone(e, row);
      this._clearMarks();
      // rows are listed front-first, so "above" a row means in front of it
      const err = this.store.reorder(this.dragId, row.dataset.oid, zone === 'above' ? 'front' : zone === 'below' ? 'back' : 'inside');
      if (err) this.editor.toast(err);
      else if (zone === 'inside') this.open.add(row.dataset.oid);
      this.dragId = null;
    });
  }

  get visible() { return this.host.classList.contains('open'); }
  toggle(force) {
    const on = force ?? !this.visible;
    this.host.classList.toggle('open', on);
    if (on) this.render();
    this.editor.onPanelsChange?.();
  }

  _zone(e, row) {
    const r = row.querySelector('.ly-row').getBoundingClientRect();
    const y = (e.clientY - r.top) / r.height;
    return y < 0.3 ? 'above' : y > 0.7 ? 'below' : 'inside';
  }
  _clearMarks() { this.host.querySelectorAll('.drop-above,.drop-below,.drop-inside').forEach((r) => r.classList.remove('drop-above', 'drop-below', 'drop-inside')); }

  render() {
    const st = this.store;
    const ctx = makeContext(st.objects);
    const roots = st.objects.filter((o) => !st.parentOf(o)).reverse();
    // number objects of the same kind ("Axes 1", "Axes 2") in the order they were made
    const counts = {}, nums = {};
    st.objects.forEach((o) => { counts[o.type] = (counts[o.type] || 0) + 1; nums[o.id] = counts[o.type]; });
    const label = (o) => o.name || `${TYPES[o.type]?.label || o.type}${counts[o.type] > 1 ? ` ${nums[o.id]}` : ''}`;
    const row = (o, depth) => {
      const def = TYPES[o.type];
      const kids = st.childrenOf(o.id).reverse();
      const prims = renderObject({ ...o, hidden: false }, { ...ctx, isHidden: () => false });
      const parts = [...new Set(prims.map((p) => p.part).filter((p) => p && p !== 'main' && def.partName?.(o, p) !== undefined))];
      const hiddenParts = Object.entries(o.ps || {}).filter(([, v]) => v.hide).map(([k]) => k);
      const allParts = [...parts, ...hiddenParts.filter((p) => !parts.includes(p))];
      const expandable = kids.length || allParts.length;
      const isOpen = this.open.has(o.id);
      const sel = st.selected === o.id && !st.part;
      return `<li data-oid="${o.id}" draggable="true">
        <div class="ly-row${sel ? ' sel' : ''}${o.hidden ? ' off' : ''}" style="--d:${depth}">
          <span class="ly-grip" title="Drag to reorder">⋮⋮</span>
          ${expandable ? `<button class="ly-caret" data-act="toggle" data-id="${o.id}">${isOpen ? '▾' : '▸'}</button>` : '<span class="ly-caret"></span>'}
          <span class="ly-name" data-act="select" data-id="${o.id}" title="Double-click to rename">${esc(label(o))}</span>
          ${kids.length ? `<span class="ly-count">${kids.length}</span>` : ''}
          <button class="ly-eye" data-act="eye" data-id="${o.id}" title="${o.hidden ? 'Show' : 'Hide'}">${o.hidden ? '◌' : '👁'}</button>
        </div>
        ${isOpen ? `<ul>${kids.map((k) => row(k, depth + 1)).join('')}
          ${allParts.length ? `<li class="ly-parts" style="--d:${depth + 1}"><div class="ly-parts-title">Parts</div>${allParts.map((p) => {
    const hid = o.ps?.[p]?.hide;
    const psel = st.selected === o.id && st.part === p;
    return `<div class="ly-part${psel ? ' sel' : ''}${hid ? ' off' : ''}"><span data-act="part" data-id="${o.id}" data-part="${esc(p)}">${esc(def.partName?.(o, p) ?? p)}</span>
              <button class="ly-eye" data-act="parteye" data-id="${o.id}" data-part="${esc(p)}">${hid ? '◌' : '👁'}</button></div>`;
  }).join('')}</li>` : ''}</ul>` : ''}
      </li>`;
    };
    this.host.innerHTML = `
      <div class="ly-head"><b>Selection pane</b><button data-act="close" title="Close">✕</button></div>
      <div class="ly-help">Top of the list = front of the drawing. Drag to reorder; drop onto an object to put it inside.</div>
      <ul class="ly-tree">${roots.map((o) => row(o, 0)).join('') || '<li class="ly-empty">No objects yet.</li>'}</ul>`;
  }

  _click(e) {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const { act, id, part } = b.dataset;
    const st = this.store;
    if (act === 'close') { this.toggle(false); return; }
    if (act === 'toggle') { this.open.has(id) ? this.open.delete(id) : this.open.add(id); this.render(); return; }
    if (act === 'select') { this.editor.setTool(null); st.select(id, null); return; }
    if (act === 'part') { this.editor.setTool(null); st.select(id, part); return; }
    if (act === 'eye') { const o = structuredClone(st.get(id)); o.hidden = !o.hidden; st.replace(o); return; }
    if (act === 'parteye') {
      const o = structuredClone(st.get(id));
      o.ps = o.ps || {}; o.ps[part] = { ...(o.ps[part] || {}) };
      if (o.ps[part].hide) delete o.ps[part].hide; else o.ps[part].hide = true;
      st.replace(o);
    }
  }

  _rename(e) {
    const n = e.target.closest('.ly-name');
    if (!n) return;
    const o = this.store.get(n.dataset.id);
    const input = document.createElement('input');
    input.value = o.name || TYPES[o.type].label;
    input.className = 'ly-rename';
    n.replaceWith(input);
    input.focus(); input.select();
    const done = (save) => {
      if (save) { const c = structuredClone(o); c.name = input.value.trim() || undefined; this.store.replace(c); } else this.render();
    };
    input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') done(true); if (ev.key === 'Escape') { ev.stopPropagation(); done(false); } });
    input.addEventListener('blur', () => done(true));
  }
}
