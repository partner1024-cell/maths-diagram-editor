// Left sidebar: module tabs, construction tools (click a tool, then click on the canvas),
// one-click shapes and ready-made templates with live thumbnails.
import { MODULES } from '../core/registry.js';
import { MODULE_ICONS } from './icons.js';
import { makeContext, renderObject } from '../core/scene.js';
import { primsToSVG, primsBBox } from '../core/render-svg.js';

/** Tools are shown in small groups, in this order (anything not listed goes under "More"). */
const TOOL_GROUPS = {
  basic: [['Points & lines', ['Point', 'Midpoint', 'Segment', 'Vector', 'Arrow', 'Parallel line', 'Perpendicular line']], ['Angles', ['Angle', 'Angle of given size']],
    ['Shapes', ['Polygon', 'Rectangle', 'Regular polygon', 'Circle', 'Sector / arc']], ['Text & grids', ['Text', 'Grid', 'North line']], ['Number lines', ['Number line', 'Inequality']]],
  graphing: [['Axes', ['Coordinate axes', 'Axis']], ['Graphs', ['Function y = f(x)', 'Function (no axes)', 'Line graph']],
    ['Lines', ['Tangent', 'Normal', 'Parallel line', 'Perpendicular line', 'Vertical line x = a', 'Horizontal line y = b']], ['Regions & shapes', ['Shaded area', 'Enclosed region', 'Shade between graphs', 'Shape on grid']]],
  charts: [['Charts', ['Bar chart', 'Histogram', 'Pie chart', 'Box plot', 'Scatter graph', 'Line graph', 'Stem and leaf']],
    ['Probability & sets', ['Venn diagram (2 sets)', 'Venn diagram (3 sets)', 'Tree diagram', 'Frequency tree']]],
};
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export function thumbnailSVG(objects) {
  const ctx = makeContext(objects);
  const prims = objects.flatMap((o) => renderObject(o, ctx));
  let [x0, y0, x1, y1] = primsBBox(prims);
  if (!isFinite(x0)) return '';
  const pad = 0.3; x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
  return `<svg viewBox="${x0} ${-y1} ${x1 - x0} ${y1 - y0}" preserveAspectRatio="xMidYMid meet"><g transform="scale(1 -1)">${primsToSVG(prims)}</g></svg>`;
}

export class Sidebar {
  constructor(host, editor) {
    this.host = host;
    this.editor = editor;
    this.active = MODULES[0]?.id;
    this.thumbCache = new Map();
    const mod = () => MODULES.find((x) => x.id === this.active);
    host.addEventListener('click', (e) => {
      const tab = e.target.closest('[data-tab]');
      if (tab) { this.active = tab.dataset.tab; this.editor.setTool(null); this.render(); return; }
      const tool = e.target.closest('[data-tool]');
      if (tool) {
        const t = tool.dataset.group === 'presets' ? mod().presets[+tool.dataset.tool] : mod().tools[+tool.dataset.tool];
        if (e.detail >= 2) {
          // double-click: keep the tool on for repeated use
          if (this.editor.canvas.tool !== t) this.editor.setTool(t);
          this.editor.canvas.lockTool = true;
          this.editor.toast(`${t.label} locked on – press Esc when you have finished`);
          return;
        }
        this.editor.setTool(this.editor.canvas.tool === t ? null : t);
        return;
      }
      const tpl = e.target.closest('[data-tpl]');
      if (tpl) this.editor.applyTemplate(mod().templates[+tpl.dataset.tpl]);
    });
    this.render();
  }

  render() {
    const m = MODULES.find((x) => x.id === this.active) || MODULES[0];
    const cur = this.editor.canvas?.tool;
    const tabs = MODULES.map((x) => `<button data-tab="${x.id}" class="${x.id === m.id ? 'active' : ''}" title="${esc(x.name)}"><span class="ico">${MODULE_ICONS[x.id] || x.icon}</span><span>${esc(x.name)}</span></button>`).join('');
    const btn = (t, i, group) => `<button data-tool="${i}" data-group="${group}" class="${cur === t ? 'active' : ''}" title="${esc(t.label)} – ${esc(Array.isArray(t.hint) ? t.hint[0] : 'click on the canvas')}"><span class="ico">${t.icon || '+'}</span><span class="lbl">${esc(t.label)}</span></button>`;
    let tools = '';
    const groups = TOOL_GROUPS[m.id];
    if (groups) {
      const used = new Set();
      for (const [g, labels] of groups) {
        const items = labels.map((l) => m.tools.findIndex((t) => t.label === l)).filter((i) => i >= 0);
        items.forEach((i) => used.add(i));
        if (items.length) tools += `<div class="mde-group-title">${esc(g)}</div><div class="mde-tools">${items.map((i) => btn(m.tools[i], i, 'tools')).join('')}</div>`;
      }
      const rest = m.tools.map((t, i) => i).filter((i) => !used.has(i));
      if (rest.length) tools += `<div class="mde-group-title">More</div><div class="mde-tools">${rest.map((i) => btn(m.tools[i], i, 'tools')).join('')}</div>`;
    } else if (m.tools.length) tools = `<div class="mde-tools">${m.tools.map((t, i) => btn(t, i, 'tools')).join('')}</div>`;
    const presets = (m.presets || []).map((t, i) => btn(t, i, 'presets')).join('');
    const tpls = (m.templates || []).map((t, i) => {
      const key = `${m.id}:${i}`;
      if (!this.thumbCache.has(key)) {
        try { this.thumbCache.set(key, thumbnailSVG(this.editor.instantiate(t, [0, 0]))); } catch (e) { console.warn(e); this.thumbCache.set(key, ''); }
      }
      const bg = this.editor.store.settings.background || '#ffffff';
      return `<button data-tpl="${i}" class="mde-tpl" title="Add: ${esc(t.name)}"><div class="thumb" style="background:${bg}">${this.thumbCache.get(key)}</div><span>${esc(t.name)}</span></button>`;
    }).join('');
    this.host.innerHTML = `
      <nav class="mde-tabs">${tabs}</nav>
      <div class="mde-module">
        <h3>${esc(m.name)}</h3>
        ${tools ? `<div class="mde-section-title">Construct <span>click a tool, then click on the canvas</span></div>${tools}` : ''}
        ${presets ? `<div class="mde-section-title">Shapes <span>click, then click where it goes</span></div><div class="mde-tools">${presets}</div>` : ''}
        ${tpls ? `<div class="mde-section-title">Templates</div><div class="mde-tpls">${tpls}</div>` : ''}
      </div>`;
  }
}
