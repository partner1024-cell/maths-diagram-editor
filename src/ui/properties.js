import './richtext.js';
// Property panel.
// Whole object selected → standard Line / Fill / Text / Opacity controls that apply to every part,
// then the object's own options, then a list of its parts.
// A part selected (side, vertex, label, angle mark ...) → the same standard controls, stored as
// overrides for that part only, plus any features the part offers (labels, ticks, angle marks ...).
import { TYPES, getFields } from '../core/registry.js';
import { makeContext, renderObject } from '../core/scene.js';
import { FONT_SIZE_OPTIONS } from '../core/text.js';
import { DEFAULT_PALETTE, PALETTE_THEMES } from '../core/store.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const getPath = (o, path) => path.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
function setPath(o, path, v) {
  const ks = path.split('.');
  const last = ks.pop();
  const t = ks.reduce((a, k) => (a[k] ??= {}), o);
  if (v === undefined) delete t[last]; else t[last] = v;
}
const CLOSED_SECTIONS = new Set(['Line', 'Fill', 'Point', 'Text style', 'Opacity']);
const STYLE_KEYS = new Set(['color', 'lw', 'dash', 'fill', 'fillOpacity', 'fontSize', 'textColor', 'opacity', 'arrow', 'font', 'bold', 'italic', 'bg', 'border', 'arrowSize', 'pad', 'borderW', 'underline', 'align', 'lineOpacity', 'textOpacity']);
const OBJ_TO_PS = { color: 'color', lw: 'lw', dash: 'dash', fill: 'fill', fillOpacity: 'fillOpacity', textColor: 'textColor', fontSize: 'size', arrow: 'arrow', opacity: 'opacity', font: 'font', bold: 'bold', italic: 'italic', bg: 'bg', border: 'border', arrowSize: 'arrowSize', pad: 'pad', borderW: 'borderW', underline: 'underline', align: 'align', lineOpacity: 'lineOpacity', textOpacity: 'textOpacity' };
const DASHES = [['solid', '<svg viewBox="0 0 30 8"><path d="M2 4H28"/></svg>'], ['dashed', '<svg viewBox="0 0 30 8"><path d="M2 4H28" stroke-dasharray="5 4"/></svg>'], ['dotted', '<svg viewBox="0 0 30 8"><path d="M2 4H28" stroke-dasharray="0.1 4" stroke-linecap="round"/></svg>']];
const ARROWS = [['none', '—'], ['end', '→'], ['start', '←'], ['both', '↔']];
const EXPR_KEYS = new Set(['expr', 'upper', 'lower']);
const EYE = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6A17.4 17.4 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
const PENCIL = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
const FMT = { x: (x) => `×${+x.toFixed(1)}`, plain: (x) => +x.toFixed(2), pt: (x) => `${+x.toFixed(2)} pt`, pct: (x) => `${Math.round(x * 100)}%` };
const isStroked = (p) => p.k !== 'hit' && p.k !== 'text' && p.k !== 'dot' && p.k !== 'region' && p.color !== 'none' && (p.lw ?? 0.8) > 0;

export class PropertiesPanel {
  constructor(host, store, editor) {
    this.host = host;
    this.store = store;
    this.editor = editor;
    this.actions = [];
    host.addEventListener('input', (e) => this._onInput(e, false));
    this.openSecs = {};
    host.addEventListener('toggle', (e) => { const d = e.target; if (d.matches?.('details[data-sec]')) { if (d.dataset.auto) { delete d.dataset.auto; return; } this.openSecs[d.dataset.sec] = d.open; } }, true);
    // the formatting buttons must not take the text selection away from the label box
    host.addEventListener('mousedown', (e) => { if (e.target.closest('.pp-rtbar') && !e.target.closest('input')) e.preventDefault(); });
    host.addEventListener('change', (e) => this._onInput(e, true));
    host.addEventListener('click', (e) => this._onClick(e));
    store.on((reason, source) => this._onStore(reason, source));
    this.build();
  }

  _onStore(reason, source) {
    if (reason === 'change' && source === 'props') { if (this._structural) { this._structural = false; this.build(); } return; }
    if (reason === 'change') { this._schedule(); return; }
    if (reason === 'settings') { if (!this.store.selectedObject) this.build(); return; }
    this.build();
  }

  _schedule() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => {
      this._raf = null;
      if (this.host.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT|MDE-RICHTEXT/.test(document.activeElement.tagName)) return;
      this.build();
    });
  }

  // -------------------------------------------------------------------- controls
  palette() { return this.store.settings.palette || DEFAULT_PALETTE; }
  /** Colour chooser: palette swatches, a custom colour picker, and a drop-down of the last 12 custom colours. */
  swatches(b, val, { none = false } = {}) {
    const v = String(val || '').toLowerCase();
    const pal = this.palette();
    const recent = (this.store.settings.recentColours || []).slice(0, 12);
    const custom = v && v !== 'none' && !pal.map((c) => c.toLowerCase()).includes(v);
    const sw = (c) => `<button class="sw${c.toLowerCase() === v ? ' on' : ''}" style="--c:${c}" data-b="${b}" data-v="${c}" title="${c}"></button>`;
    return `<div class="pp-swatches">${none ? `<button class="sw none${!v || v === 'none' ? ' on' : ''}" data-b="${b}" data-v="none" title="No colour (none)"></button>` : ''}${pal.map(sw).join('')}`
      + `<label class="sw custom${custom ? ' on' : ''}" title="Custom colour – pick any colour" style="${custom ? `--c:${v}` : ''}"><input type="color" data-b="${b}" data-custom="1" value="${/^#[0-9a-f]{6}$/.test(v) ? v : '#888888'}"></label>`
      + `<button class="sw-more" data-act="recent" title="Recent colours">▾</button>`
      + `<div class="pp-recent">${recent.length ? recent.map(sw).join('') : '<span class="pp-help">Colours you pick with the colour wheel appear here (the last 12).</span>'}</div></div>`;
  }
  /** Small colour chip that opens the full colour chooser (used in data tables). */
  colourChip(b, v) {
    return `<div class="pp-chipwrap"><button class="pp-chip${v ? '' : ' auto'}" data-act="cpop" style="--c:${esc(v || '#ffffff')}" title="${v ? 'Change colour' : 'Automatic colour – click to choose one'}"></button><div class="pp-cpop">${this.swatches(b, v, { none: true })}</div></div>`;
  }
  _rememberColour(c) {
    if (!/^#[0-9a-f]{6}$/i.test(c)) return;
    const list = [c.toLowerCase(), ...(this.store.settings.recentColours || []).filter((x) => x.toLowerCase() !== c.toLowerCase())].slice(0, 12);
    this.store.settings.recentColours = list;
    this.store.setSetting('recentColours', list);
  }
  slider(b, val, min, max, step, fmt = 'plain') {
    const v = val ?? min;
    return `<div class="pp-slider"><input type="range" data-b="${b}" data-t="num" data-fmt="${fmt}" min="${min}" max="${max}" step="${step}" value="${v}"><output>${FMT[fmt](+v)}</output></div>`;
  }
  seg(b, val, options, t = 'str') {
    return `<div class="pp-seg">${options.map(([v, l]) => `<button data-b="${b}" data-v="${esc(v)}" data-t="${t}" class="${String(v) === String(val) ? 'on' : ''}" title="${esc(typeof l === 'string' && !l.startsWith('<') ? l : v)}">${l}</button>`).join('')}</div>`;
  }
  toggle(b, val, label) { return `<label class="pp-toggle"><input type="checkbox" data-b="${b}" ${val ? 'checked' : ''}><span></span>${esc(label)}</label>`; }
  stepper(b, val, min = 0, max = 99) { return `<div class="pp-stepper"><button data-step="-1" data-b="${b}" data-min="${min}" data-max="${max}">−</button><span>${val ?? 0}</span><button data-step="1" data-b="${b}" data-min="${min}" data-max="${max}">+</button></div>`; }
  /** Data table: one row per item (points, bars, box plots ...), with add/remove buttons. */
  tableHTML(f, o, bPrefix) {
    const rows = getPath(o, f.key) || [];
    this.actions.push(f);
    const fi = this.actions.length - 1;
    const cell = (c, r, i) => {
      const b = `${bPrefix}${f.key}.${i}.${c.key}`, v = getPath(r, c.key);
      if (c.type === 'check') return `<td class="c"><input type="checkbox" data-b="${b}" ${(c.invertNull ? v !== false : v) ? 'checked' : ''} title="${esc(c.title || c.label)}"></td>`;
      if (c.type === 'colour') return `<td class="c">${this.colourChip(b, v)}</td>`;
      if (c.type === 'select') return `<td class="c"><select data-b="${b}" class="pp-tsel">${c.options.map(([ov, ol]) => `<option value="${esc(ov)}" ${String(ov) === String(v) ? 'selected' : ''}>${esc(ol)}</option>`).join('')}</select></td>`;
      return `<td><input type="${c.type === 'number' ? 'number' : 'text'}" ${c.type === 'number' ? 'data-t="num" step="any"' : ''} data-b="${b}" value="${esc(v ?? '')}" spellcheck="false"></td>`;
    };
    const head = f.columns.map((c, ci) => (c.head
      ? `<th><div class="th-edit"><input type="text" data-b="${bPrefix}${c.head}" value="${esc(getPath(o, c.head))}" title="Series name">${f.removeCol && (getPath(o, f.key)?.[0]?.values?.length ?? 2) > 1 ? `<button data-act="tcolrm" data-i="${fi}" data-c="${ci - 1}" title="Remove this series">×</button>` : ''}</div></th>`
      : `<th>${esc(c.label)}</th>`)).join('');
    return `<div class="pp-row"><label>${esc(f.label)}</label>
      <div class="pp-table-wrap"><table class="pp-table"><thead><tr>${head}<th></th></tr></thead><tbody>
      ${rows.map((r, i) => `<tr>${f.columns.map((c) => cell(c, r, i)).join('')}<td class="c">${rows.length > (f.min ?? 0) ? `<button class="pp-trm" data-act="trow-rm" data-i="${fi}" data-r="${i}" title="Remove row">×</button>` : ''}</td></tr>`).join('')}
      </tbody></table></div>
      <div class="pp-btnrow"><button class="pp-btn" data-act="trow-add" data-i="${fi}">${esc(f.addLabel || '+ Add row')}</button>${f.addCol ? `<button class="pp-btn" data-act="tcol-add" data-i="${fi}">${esc(f.addColLabel || '+ Add column')}</button>` : ''}</div></div>`;
  }

  /** Text box with a maths-keyboard button. expr = formula box (keyboard types sqrt(), pi ...). */
  textBox(b, v, { area = false, rows = 2, expr = false, plain = false, placeholder = '', rich = !expr && !plain && !area } = {}) {
    // (area + rich = a text box: Enter starts a new line)
    // labels: ordinary text with equations shown as real maths (click one to edit it)
    if (rich && !this.store.settings.rawLatex) {
      // formatting for the selected part of the text: bold, italic, underline, colour
      const bar = `<div class="pp-rtbar">`
        + `<button data-act="fmt" data-cmd="bold" data-for="${b}" title="Bold (selected text)"><b>B</b></button>`
        + `<button data-act="fmt" data-cmd="italic" data-for="${b}" title="Italic (selected text)"><i>I</i></button>`
        + `<button data-act="fmt" data-cmd="underline" data-for="${b}" title="Underline (selected text)"><u>U</u></button>`
        + `<div class="pp-chipwrap"><button class="pp-rtcol" data-act="cpop" title="Colour of the selected text"><span>A</span><i></i></button><div class="pp-cpop">${this.swatches(`rt:${b}`, '')}</div></div>`
        + `</div>`;
      return `${bar}<div class="pp-textbox pp-rich"><mde-richtext data-b="${b}" data-value="${esc(v ?? '')}" data-placeholder="${esc(placeholder || 'Type here…')}" ${area ? 'data-multiline' : ''}></mde-richtext>`
        + `<button class="pp-kb pp-eqbtn" data-act="eq" data-for="${b}" title="Insert an equation (equation editor)">∑</button>`
        + `<button class="pp-kb" data-act="kb" data-for="${b}" title="Maths keyboard">⌨</button></div>`;
    }
    const kb = expr ? 'data-kb="expr"' : '';
    const box = area
      ? `<textarea data-b="${b}" rows="${rows || 2}" spellcheck="false" ${kb} placeholder="${esc(placeholder)}">${esc(v)}</textarea>`
      : `<input type="text" data-b="${b}" value="${esc(v)}" spellcheck="false" ${kb} placeholder="${esc(placeholder)}">`;
    if (plain) return box;
    return `<div class="pp-textbox">${box}<button class="pp-kb" data-act="kb" data-for="${b}" title="Maths keyboard">⌨</button></div>`;
  }
  row(label, control, cls = '') { return `<div class="pp-row ${cls}">${label ? `<label>${esc(label)}</label>` : ''}${control}</div>`; }
  // colour / style sections start closed (the toolbar does these too); whether each is open is remembered
  section(title, body, open = !CLOSED_SECTIONS.has(title)) {
    const isOpen = this.openSecs?.[title] ?? open;
    return body ? `<details class="pp-sec" data-sec="${esc(title)}" ${isOpen ? 'open' : ''}><summary>${esc(title)}</summary>${body}</details>` : '';
  }

  /** Render a type's field schema (used for options and part features). */
  fieldsHTML(fields, o, bPrefix = 'o:') {
    // label text can be typed straight onto the diagram, so those boxes go in a closed "Labels" section
    const top = bPrefix === 'o:' && !fields.some((f) => f.inline);
    const labelBoxes = [];
    const parts = fields.map((f) => {
      if (f.show && !f.show(o)) return '';
      if (top && f.key && (!f.type || f.type === 'text') && !EXPR_KEYS.has(f.key) && /label|title/i.test(f.key) && !/labels$/i.test(f.key)) {
        const b = `${bPrefix}${f.key}`, v = getPath(o, f.key) ?? f.fallback;
        labelBoxes.push(this.row(f.label, this.textBox(b, v, {})) + (f.help ? `<div class="pp-help">${esc(f.help)}</div>` : ''));
        return '';
      }
      if (f.key && STYLE_KEYS.has(f.key)) return '';
      const b = f.key ? `${bPrefix}${f.key}` : '';
      let v = f.value ? f.value(o) : f.key ? getPath(o, f.key) : undefined;
      if (v === undefined && f.fallback !== undefined) v = f.fallback;
      const help = f.help ? `<div class="pp-help">${esc(f.help)}</div>` : '';
      switch (f.type) {
        case 'heading': return `<h6>${esc(f.label)}</h6>`;
        case 'row': return this.row(f.label, `<div class="pp-inline">${f.fields.map((g) => `<div>${this.fieldsHTML([{ ...g, inline: true }], o, bPrefix)}</div>`).join('')}</div>`);
        case 'checkbox': case 'toggle': return this.toggle(b, v, f.label) + help;
        case 'range': case 'slider': return this.row(f.label, this.slider(b, v, f.min ?? 0, f.max ?? 1, f.step ?? 0.05)) + help;
        case 'segmented': return this.row(f.label, this.seg(b, v, f.options, f.numeric ? 'num' : 'str')) + help;
        case 'stepper': return this.row(f.label, this.stepper(b, v, f.min, f.max), 'pp-row-inline') + help;
        case 'select': return this.row(f.inline ? '' : f.label, `${f.inline ? `<small>${esc(f.label)}</small>` : ''}<select data-b="${b}" data-t="${f.numeric ? 'num' : 'str'}">${f.options.map(([val, l]) => `<option value="${esc(val)}" ${String(val) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`) + help;
        case 'color': return this.row(f.label, this.swatches(b, v, { none: f.none !== false })) + help;
        case 'axes': {
          const axes = this.store.objects.filter((x) => x.type === 'axes');
          if (axes.length < 2) return '';
          return this.row(f.label, `<select data-b="${b}">${axes.map((a, i) => `<option value="${a.id}" ${a.id === v ? 'selected' : ''}>${esc(a.name || `Axes ${i + 1}`)}</option>`).join('')}</select>`);
        }
        case 'number': return this.row(f.inline ? '' : f.label, `${f.inline ? `<small>${esc(f.label)}</small>` : ''}<input type="number" data-b="${b}" data-t="num" step="${f.step ?? 'any'}" value="${v ?? ''}">`) + help;
        case 'textarea': return this.row(f.label, this.textBox(b, v, { area: true, rows: f.rows })) + help;
        case 'multicheck': {
          const set = new Set(v || []);
          return this.row(f.label, `<div class="pp-multi">${f.options.map(([val, l]) => `<label><input type="checkbox" data-multi="${b}" value="${esc(val)}" ${set.has(val) ? 'checked' : ''}> ${esc(l)}</label>`).join('')}</div>`);
        }
        case 'button': {
          this.actions.push(f);
          const on = f.toggleOn?.(o, this.editor);
          if (f.icon) return `<div class="pp-paint"><button class="pp-paintbtn${on ? ' on' : ''}" data-act="field" data-i="${this.actions.length - 1}" title="${esc(f.label)}">${f.icon}</button><span>${esc(f.note || f.label)}</span></div>`;
          return `<button class="pp-btn${f.run ? ' pp-btn-wide' : ''}${on ? ' pp-btn-on' : ''}" data-act="field" data-i="${this.actions.length - 1}">${esc(f.label)}</button>`;
        }
        case 'help': return `<div class="pp-help">${esc(f.label)}</div>`;
        case 'table': return this.tableHTML(f, o, bPrefix);
        default: return this.row(f.inline ? '' : f.label, `${f.inline ? `<small>${esc(f.label)}</small>` : ''}${this.textBox(b, v, { expr: EXPR_KEYS.has(f.key), plain: f.inline })}`) + help;
      }
    });
    // drop headings with nothing under them (e.g. style headings whose controls live in the Line / Text sections)
    const html = parts.filter((h, i) => !(h.startsWith('<h6>') && (i === parts.length - 1 || parts.slice(i + 1).find((x) => x)?.startsWith('<h6>') || !parts.slice(i + 1).some((x) => x)))).join('');
    if (!labelBoxes.length) return html;
    const open = this.openSecs?.['Label text'] ?? false;
    return `${html}<details class="pp-sub" data-sec="Label text" ${open ? 'open' : ''}><summary>Label text <small>(or click a label on the diagram and type)</small></summary>${labelBoxes.join('')}</details>`;
  }

  // -------------------------------------------------------------------- build
  build() {
    const scroll = this.host.scrollTop;
    this.actions = [];
    const o = this.store.selectedObject;
    if (!o) this.host.innerHTML = this._emptyHTML();
    else if (this.store.multi.length) this.host.innerHTML = `<div class="pp-head"><b>${this.store.selection.length} objects selected</b></div><div class="pp-body pp-multi-sel"><p>Drag any of them to move them all together. Ctrl + click (⌘ on a Mac) adds or removes an object.</p><p>Group them to resize or turn them together:</p><button class="pp-btn pp-btn-wide" data-act="groupsel">Group these objects</button></div>`;
    else if (this.store.part) this.host.innerHTML = this._partHTML(o, this.store.part);
    else this.host.innerHTML = this._objectHTML(o);
    this.host.scrollTop = scroll;
  }

  _prims(o) { return renderObject(o, makeContext(this.store.objects)); }

  _header(o, part) {
    const def = TYPES[o.type];
    const name = o.name || def.label;
    const crumbs = part
      ? `<button class="pp-crumb" data-act="whole">${esc(name)}</button><span class="pp-sep">›</span><b>${esc(def.partName?.(o, part) ?? part)}</b>`
      : `<b>${esc(name)}</b>`;
    const actions = part
      ? `<button data-act="hidepart" title="Hide this part">👁‍🗨</button><button data-act="resetpart" title="Reset this part's style">⟲</button>`
      : `<button data-act="duplicate" title="Duplicate (Ctrl+D)">⧉</button><button data-act="up" title="Bring forward">▲</button><button data-act="down" title="Send backward">▼</button><button data-act="delete" class="danger" title="Delete (Del)">🗑</button>`;
    return `<div class="pp-head"><div class="pp-crumbs">${crumbs}</div><div class="pp-actions">${actions}</div></div>`;
  }

  /** The words of a label always come first. */
  _textFirst(bind, value, label = 'Text', multiline = false) {
    if (!bind) return '';
    return `<div class="pp-textfirst">${this.row(label, this.textBox(bind, value, { area: multiline, rows: 2, rich: true, placeholder: 'Type a label… (∑ for an equation)' }))}</div>`;
  }

  _styleSections(get, b, has) {
    let html = '';
    if (has.line) {
      html += this.section('Line',
        this.row('Colour', this.swatches(b('color'), get('color'), { none: true }))
        + this.row('Thickness', this.slider(b('lw'), get('lw') ?? 0.8, 0, 4, 0.1, 'pt'))
        + this.row('Style', this.seg(b('dash'), get('dash') ?? 'solid', DASHES))
        + this.row('Line opacity', this.slider(b('lineOpacity'), get('lineOpacity') ?? 1, 0.05, 1, 0.05, 'pct'))
        + (has.arrow ? this.row('Arrows', this.seg(b('arrow'), get('arrow') ?? 'none', ARROWS)) : '')
        + (has.arrowHeads ? this.row('Arrow-head size', this.slider(b('arrowSize'), get('arrowSize') ?? 1, 0.5, 3, 0.1, 'x')) : ''));
    }
    if (has.fill) {
      html += this.section('Fill',
        this.row('Colour', this.swatches(b('fill'), (get('fillOpacity') ?? 0) > 0 && get('fill') !== 'none' ? get('fill') : 'none', { none: true }))
        + this.row('Opacity', this.slider(b('fillOpacity'), get('fillOpacity') ?? 0, 0, 1, 0.05, 'pct')));
    }
    if (has.point) {
      html += this.section('Point',
        this.row('Colour', this.swatches(b('color'), get('color')))
        + this.row('Size', this.slider(b('r'), get('r') ?? 2, 0.5, 5, 0.25, 'pt')));
    }
    if (has.text) {
      html += this.section('Text style',
        this.row('Size', `<select data-b="${b(has.sizeKey)}">${FONT_SIZE_OPTIONS.map(([k, l]) => `<option value="${k}" ${k === (get(has.sizeKey) ?? 'normalsize') ? 'selected' : ''}>${l}</option>`).join('')}</select>`)
        + this.row('Colour', this.swatches(b('textColor'), get('textColor')))
        + this.row('Font', this.seg(b('font'), get('font') || this.store.settings.font || 'serif', [['serif', 'Serif'], ['sans', 'Sans'], ['mono', 'Typewriter']]))
        + (has.inlineFmt ? '' : `<div class="pp-inline2">${this.toggle(b('bold'), get('bold'), 'Bold')}${this.toggle(b('italic'), get('italic'), 'Italic')}${this.toggle(b('underline'), get('underline'), 'Underline')}</div>`)
        + this.row('Alignment', this.seg(b('align'), get('align') || 'center', [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']]))
        + this.row('Background', this.swatches(b('bg'), get('bg') || 'none', { none: true }))
        + this.row('Box outline', this.swatches(b('border'), get('border') || 'none', { none: true }))
        + ((get('bg') && get('bg') !== 'none') || (get('border') && get('border') !== 'none')
          ? this.row('Padding (space inside the box)', this.slider(b('pad'), get('pad') ?? 2.5, 0, 15, 0.5, 'pt'))
            + (get('border') && get('border') !== 'none' ? this.row('Outline thickness', this.slider(b('borderW'), get('borderW') ?? 0.6, 0.2, 4, 0.1, 'pt')) : '')
          : '')
        + (has.moved ? '<button class="pp-btn" data-act="resetpos">Put label back in its automatic position</button>' : ''));
    }
    html += this.section('Opacity', this.slider(b('opacity'), get('opacity') ?? 1, 0.05, 1, 0.05, 'pct'), false);
    return html;
  }

  _objectHTML(o) {
    const def = TYPES[o.type];
    const get = (k) => o[k];
    const b = (k) => `o:${k}`;
    const prims0 = this._prims(o);
    const has = {
      line: 'lw' in o && 'color' in o, arrow: 'arrow' in o, fill: 'fillOpacity' in o && 'fill' in o,
      arrowHeads: 'arrow' in o || prims0.some((p) => p.arrow && p.arrow !== 'none'),
      text: 'fontSize' in o || prims0.some((p) => p.k === 'text'), sizeKey: 'fontSize', inlineFmt: o.type === 'text',
    };
    const mainKey = def.textKey?.(o, 'text') ?? def.textKey?.(o, 'label') ?? null;
    const fields = getFields(o).filter((f) => !(f.key && STYLE_KEYS.has(f.key)) && f.key !== mainKey);
    const opts = this.fieldsHTML(fields, o);
    const dataFirst = def.dataFirst || fields.some((f) => f.type === 'table');
    // parts list
    // list parts in drawing order, including hidden ones (so hiding a part doesn't move it in the list)
    const shown = { ...o, ps: Object.fromEntries(Object.entries(o.ps || {}).map(([k, v]) => [k, { ...v, hide: false }])) };
    const prims = this._prims(shown);
    const parts = [...new Set(prims.map((p) => p.part).filter((p) => p && p !== 'main' && def.partName?.(o, p) !== undefined))];
    const hidden = Object.entries(o.ps || {}).filter(([, v]) => v.hide).map(([k]) => k);
    const chips = this._partsList(o, [...parts, ...hidden.filter((p) => !parts.includes(p))]);
    return this._header(o, null)
      + `<div class="pp-body">`
      + (o.type === 'text' || !mainKey ? this._textFirst(mainKey && `o:${mainKey}`, mainKey && getPath(o, mainKey), 'Text', true)
        // a label can be typed straight onto the diagram, so its box starts tucked away
        : `<details class="pp-sub pp-labelsub" data-sec="Label text" ${this.openSecs?.['Label text'] ? 'open' : ''}><summary>Label <small>(or click the label on the diagram and type)</small></summary>${this._textFirst(`o:${mainKey}`, getPath(o, mainKey), 'Label', false)}</details>`)
      + (parts.length ? '<div class="pp-help pp-tip">Tip: click a selected object again to pick out one part (a side, a label…).</div>' : '')
      // charts: the data table comes first
      + (dataFirst ? this.section(def.optionsTitle || 'Data & options', opts) : '')
      + this._styleSections(get, b, has)
      + (dataFirst ? '' : this.section(o.type.match(/venn|tree/) ? 'Data & options' : 'Options', opts))
      + (chips ? this.section('Parts', chips) : '')
      + '</div>';
  }

  /** Parts grouped into sections (Sides, Vertices, Labels …), each with show/hide and edit buttons. */
  _partsList(o, parts) {
    if (!parts.length) return '';
    const def = TYPES[o.type];
    const PLURAL = { Side: 'Sides', Vertex: 'Vertices', Label: 'Labels', Angle: 'Angles', Bar: 'Bars', Sector: 'Sectors', Point: 'Points', Chord: 'Chords', Tangent: 'Tangents', Branch: 'Branches', Probability: 'Probabilities', Outcome: 'Outcomes', Inequality: 'Inequalities', Region: 'Regions', Set: 'Sets', Name: 'Names', Category: 'Category labels', Frequency: 'Frequencies', Box: 'Box plots' };
    const groups = new Map();
    for (const p of parts) {
      const name = def.partName?.(o, p) ?? p;
      let g = def.partGroup?.(o, p) ?? String(name).split(/[\s:]/)[0];
      g = PLURAL[g] || (/(x|y)-axis/.test(name) ? 'Axes' : g === 'Angle' ? 'Angles' : g);
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push([p, name]);
    }
    const one = [...groups.values()].filter((v) => v.length === 1).length;
    const html = [...groups.entries()].map(([g, items]) => {
      const rows = items.map(([p, name]) => {
        const hid = o.ps?.[p]?.hide;
        return `<div class="pp-part${hid ? ' off' : ''}"><span class="pp-part-name" data-act="part" data-part="${esc(p)}">${esc(name)}</span>
          <button data-act="parteye" data-part="${esc(p)}" title="${hid ? 'Show' : 'Hide'}">${hid ? EYE_OFF : EYE}</button>
          <button data-act="part" data-part="${esc(p)}" title="Edit this part">${PENCIL}</button></div>`;
      }).join('');
      return items.length === 1 && one > 3 ? rows : `<div class="pp-pgroup"><div class="pp-pgroup-title">${esc(g)}</div>${rows}</div>`;
    }).join('');
    return `<div class="pp-parts">${html}</div>`;
  }

  _partHTML(o, part) {
    const def = TYPES[o.type];
    const prims = this._prims(o).filter((p) => p.part === part && p.k !== 'hit');
    const ov = o.ps?.[part] || {};
    const stroked = prims.find(isStroked), dot = prims.find((p) => p.k === 'dot'), text = prims.find((p) => p.k === 'text');
    const fillp = prims.find((p) => (p.fill && p.fill !== 'none') || p.fillable);
    const first = { color: (stroked || dot)?.color, lw: stroked?.lw, dash: stroked?.dash, arrow: stroked?.arrow, fill: fillp?.fill, fillOpacity: fillp?.fillOpacity ?? 0, textColor: text?.color, size: text?.size, bold: text?.bold, italic: text?.italic, underline: text?.underline, align: text?.align, lineOpacity: stroked?.drawOpacity, arrowSize: stroked?.arrowSize, pad: text?.pad, borderW: text?.borderW, r: dot?.r, font: text?.font, bg: text?.bg, border: text?.border };
    const get = (k) => (ov[k] ?? first[k]);
    const b = (k) => `p:${k}`;
    const textKey = def.textKey?.(o, part);
    const has = {
      line: !!stroked, arrow: prims.some((p) => p.arrowable && !p.closed), arrowHeads: prims.some((p) => p.arrowable && !p.closed), fill: !!fillp, point: !!dot && !stroked, text: !!text, sizeKey: 'size', bold: true, fontOpts: true, inlineFmt: !!this.store.part && !!def.textKey?.(o, this.store.part),
      textBind: text ? (textKey ? `o:${textKey}` : 'p:text') : null, textValue: text ? (textKey ? getPath(o, textKey) : (ov.text ?? text.text)) : '',
      moved: !!(ov.dx || ov.dy),
    };
    const featureFields = (def.partFields?.(o, part) || []).filter((f) => !(textKey && f.key === textKey));
    return this._header(o, part)
      + `<div class="pp-body"><button class="pp-back" data-act="whole">← Back to the ${esc((o.name || def.label).toLowerCase())}'s properties</button>`
      + (has.textBind ? this._textFirst(has.textBind, has.textValue) : '')
      + this.section('Features', this.fieldsHTML(featureFields, o))
      + (prims.length ? this._styleSections(get, b, has) : '<div class="pp-help pp-tip">This part has nothing drawn yet – use the options above.</div>')
      + '</div>';
  }

  _emptyHTML() {
    return `<div class="pp-head"><div class="pp-crumbs"><b>Properties</b></div></div>
      <div class="pp-body"><div class="pp-empty">
        <p><b>Nothing selected.</b></p>
        <p>Click an object on the canvas (or in the <b>Selection pane</b>) to edit it. Click it again to edit just one part – a side, a label, an angle…</p>
        <p>Pick a tool from the top bar or the left panel to draw something new.</p>
        <ul class="pp-tips">
          <li>Labels accept LaTeX maths in dollars, e.g. <code>$x^2$</code> – or use the <b>⌨ maths keyboard</b>.</li>
          <li>Drag a label to move it. Drag the blue handles to reshape.</li>
          <li>Clicking an existing point while drawing attaches the new object to it.</li>
          <li>Esc cancels · Enter finishes a polygon · Ctrl+Z undo · Ctrl+D duplicate · Delete removes.</li>
        </ul></div></div>`;
  }

  _diagramHTML() {
    const s = this.store.settings;
    const pal = this.palette();
    const sizes = [[0, 'None'], [0.5, '½'], [1 / 3, '⅓'], [0.25, '¼'], [0.1, '0.1']];
    const themes = PALETTE_THEMES.map((t, i) => `<button class="pp-theme" data-act="theme" data-i="${i}" style="--bg:${t.background}">
        <span class="th-strip">${t.palette.slice(0, 8).map((c) => `<i style="background:${c}"></i>`).join('')}</span><span class="th-name">${esc(t.name)}</span></button>`).join('');
    return `<div class="pp-body">
      ${this.section('Canvas',
    this.toggle('s:snap', s.snap, 'Snap to grid (hold Shift to move freely)')
        + this.toggle('s:showGrid', s.showGrid, 'Show dot grid')
        + this.row('Sub-dots (snap to these as well as whole units)', this.seg('s:subGrid', s.subGrid || 0, sizes, 'num'))
        + this.row('Angle snapping (pie charts, rotation of circle points)', this.seg('s:angleSnap', s.angleSnap ?? 10, [[5, '5°'], [10, '10°'], [15, '15°'], [20, '20°'], [30, '30°']], 'num'))
        + this.row('Background colour', this.swatches('s:background', s.background)))}
      ${this.section('Text', this.row('Font for all text (a label can still choose its own)', this.seg('s:font', s.font || 'serif', [['serif', 'Serif'], ['sans', 'Sans serif']]))
        + this.toggle('s:rawLatex', s.rawLatex, 'Edit labels as LaTeX source (advanced – shows $…$ instead of the maths)'))}
      ${this.section('Palette themes',
    `<div class="pp-themes">${themes}</div>
         <label class="pp-toggle"><input type="checkbox" class="theme-recolour" checked><span></span>Also recolour the current diagram</label>`)}
      ${this.section('Colours for new objects',
    this.row('Line colour', this.swatches('s:defaultLine', s.defaultLine))
        + this.row('Fill colour', this.swatches('s:defaultFill', s.defaultFill))
        + this.row('Text colour', this.swatches('s:defaultText', s.defaultText)))}
      ${this.section('Palette',
    `<div class="pp-palette">${pal.map((c, i) => `<div class="pal-item" style="--c:${c}" title="${c}"><button data-act="pal-remove" data-i="${i}" title="Remove">×</button></div>`).join('')}
          <label class="pal-add" title="Add a colour"><input type="color" data-act-input="pal-add" value="#888888">+</label></div>
         <div class="pp-btnrow"><button class="pp-btn" data-act="pal-upload">Upload palette</button><button class="pp-btn" data-act="pal-download">Download</button><button class="pp-btn" data-act="pal-reset">Reset</button></div>
         <div class="pp-help">Upload a .json, .txt or .css file containing hex colours such as #1c64f2 – as many colours as you like.</div>
         <input type="file" class="pal-file" accept=".json,.txt,.css,.gpl,text/plain,application/json" hidden>`)}
      </div>`;
  }

  // -------------------------------------------------------------------- applying changes
  apply(bind, value, { structural = false, key = null } = {}) {
    // colour for the selected part of a label box's text
    if (bind.startsWith('rt:')) {
      const box = this.host.querySelector(`mde-richtext[data-b="${CSS.escape(bind.slice(3))}"]`);
      box?.format('foreColor', !value || value === 'none' ? '#000000' : value);
      this.host.querySelectorAll('.pp-chipwrap.open').forEach((w) => w.classList.remove('open'));
      return;
    }
    const [scope, path] = [bind.slice(0, 1), bind.slice(2)];
    if (scope === 's') { this.store.setSetting(path, value); return; }
    const o = this.store.selectedObject;
    if (!o) return;
    const n = structuredClone(o);
    if (scope === 'o') {
      setPath(n, path, value);
      TYPES[o.type]?.onSet?.(n, path, o);
      // a whole-object style change applies to every part
      if (!this.store.part && OBJ_TO_PS[path] && n.ps) for (const p of Object.values(n.ps)) delete p[OBJ_TO_PS[path]];
      if (path === 'fill' && (n.fillOpacity ?? 0) === 0 && value !== undefined) n.fillOpacity = 0.4;
    } else if (scope === 'p') {
      const part = this.store.part;
      n.ps = n.ps || {};
      const ov = { ...(n.ps[part] || {}) };
      if (value === undefined) delete ov[path]; else ov[path] = value;
      if (path === 'fill' && value !== undefined && !((ov.fillOpacity ?? this._partFillOpacity(o, part)) > 0)) ov.fillOpacity = 0.4;
      n.ps[part] = ov;
    }
    this._structural = structural;
    this.store.replace(n, { key: key ?? `${o.id}:${bind}`, source: 'props' });
  }
  _partFillOpacity(o, part) { return this._prims(o).find((p) => p.part === part && p.fill)?.fillOpacity ?? 0; }

  _onInput(e, committed) {
    const el = e.target;
    if (el.dataset.actInput === 'pal-add') { if (committed) this._palette([...this.palette(), el.value]); return; }
    if (el.classList.contains('pal-file')) { if (committed) this._uploadPalette(el.files[0]); return; }
    if (el.dataset.multi) {
      if (!committed) return;
      const vals = [...this.host.querySelectorAll(`[data-multi="${el.dataset.multi}"]:checked`)].map((c) => c.value);
      this.apply(el.dataset.multi, vals, { structural: true });
      return;
    }
    const bind = el.dataset.b;
    if (!bind) return;
    const isText = el.type === 'text' || el.tagName === 'TEXTAREA' || el.type === 'number' || el.tagName === 'MDE-RICHTEXT';
    if (el.type === 'range') {
      el.nextElementSibling.textContent = FMT[el.dataset.fmt || 'plain'](parseFloat(el.value));
      this.apply(bind, parseFloat(el.value), { structural: committed });
      return;
    }
    if (isText) {
      let v = el.value;
      if (el.dataset.t === 'num') {
        if (v === '' && el.closest('.pp-table')) v = null;
        else { if (v === '' || isNaN(parseFloat(v))) return; v = parseFloat(v); }
      }
      if (!committed) this.apply(bind, v);
      return;
    }
    if (!committed) return;
    if (el.type === 'checkbox') { this.apply(bind, el.checked, { structural: true }); return; }
    if (el.type === 'color') { if (el.dataset.custom) this._rememberColour(el.value); this.apply(bind, el.value, { structural: true }); return; }
    if (el.tagName === 'SELECT') { this.apply(bind, el.dataset.t === 'num' ? Number(el.value) : el.value, { structural: true }); }
  }

  _onClick(e) {
    const sw = e.target.closest('button[data-b]');
    if (sw) {
      e.preventDefault();
      const bind = sw.dataset.b;
      if (sw.dataset.step) {
        const cur = Number(sw.parentElement.querySelector('span').textContent) || 0;
        const v = Math.max(+sw.dataset.min, Math.min(+sw.dataset.max, cur + +sw.dataset.step));
        this.apply(bind, v, { structural: true, key: `${bind}:${Date.now()}` });
        return;
      }
      let v = sw.dataset.v;
      if (sw.dataset.t === 'num') v = Number(v);
      if (v === 'none' && sw.classList.contains('sw') && /fill$/.test(bind)) {
        // "no fill" for a shape's fill = fill opacity 0
        this.apply(bind.replace(/fill$/, 'fillOpacity'), 0, { structural: true });
        return;
      }
      this.apply(bind, v, { structural: true, key: `${bind}:${Date.now()}` });
      return;
    }
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'recent') { b.parentElement.classList.toggle('show-recent'); return; }
    if (act === 'cpop') {
      const wrap = b.parentElement, pop = wrap.querySelector('.pp-cpop');
      const open = !wrap.classList.contains('open');
      this.host.querySelectorAll('.pp-chipwrap.open').forEach((w) => w.classList.remove('open'));
      if (open) {
        wrap.classList.add('open');
        const r = b.getBoundingClientRect();
        pop.style.top = `${r.bottom + 4}px`;
        pop.style.left = `${Math.max(8, Math.min(window.innerWidth - 280, r.right - 260))}px`;
      }
      return;
    }
    const o = this.store.selectedObject;
    if (act === 'select') { this.store.select(b.dataset.id); return; }
    if (act === 'pal-remove') { const p = [...this.palette()]; p.splice(+b.dataset.i, 1); this._palette(p); return; }
    if (act === 'pal-upload') { this.host.querySelector('.pal-file').click(); return; }
    if (act === 'pal-reset') { this._palette([...DEFAULT_PALETTE]); return; }
    if (act === 'theme') {
      const recolour = this.host.querySelector('.theme-recolour')?.checked ?? true;
      this.store.applyTheme(PALETTE_THEMES[+b.dataset.i], recolour);
      this.editor.toast(`Theme: ${PALETTE_THEMES[+b.dataset.i].name}`);
      return;
    }
    if (act === 'kb') { const el = this.host.querySelector(`[data-b="${b.dataset.for}"]`); this.editor.keyboard.show(el); return; }
    if (act === 'fmt') { this.host.querySelector(`mde-richtext[data-b="${CSS.escape(b.dataset.for)}"]`)?.format(b.dataset.cmd); return; }
    if (act === 'eq') { const el = this.host.querySelector(`[data-b="${b.dataset.for}"]`); this.editor.keyboard.openEquation(el); return; }
    if (act === 'pal-download') { this.editor.download('palette.json', JSON.stringify({ name: 'My palette', colours: this.palette() }, null, 2), 'application/json'); return; }
    if (!o) return;
    const part = this.store.part;
    if (act === 'whole') this.store.select(o.id, null);
    else if (act === 'part') this.store.select(o.id, b.dataset.part);
    else if (act === 'delete') this.store.remove(o.id);
    else if (act === 'duplicate') this.editor.duplicate();
    else if (act === 'groupsel') this.editor.toggleGroup();
    else if (act === 'up') this.store.move(o.id, 1);
    else if (act === 'down') this.store.move(o.id, -1);
    else if (act === 'hidepart') { this.apply('p:hide', true, { structural: true }); this.store.select(o.id, null); }
    else if (act === 'parteye') {
      const n = structuredClone(o); n.ps = n.ps || {}; const ov = { ...(n.ps[b.dataset.part] || {}) };
      if (ov.hide) delete ov.hide; else ov.hide = true;
      n.ps[b.dataset.part] = ov; this._structural = true; this.store.replace(n, { source: 'props' });
    } else if (act === 'showpart') { const n = structuredClone(o); delete n.ps[b.dataset.part].hide; this.store.replace(n, { source: 'props' }); this.build(); }
    else if (act === 'resetpart') { const n = structuredClone(o); if (n.ps) delete n.ps[part]; this._structural = true; this.store.replace(n, { source: 'props' }); }
    else if (act === 'resetpos') { const n = structuredClone(o); delete n.ps[part].dx; delete n.ps[part].dy; this._structural = true; this.store.replace(n, { source: 'props' }); }
    else if (act === 'field') {
      const f = this.actions[+b.dataset.i];
      if (f.run) { f.run(o, this.editor); if (f.focus) this.focus(f.focus); if (f.toggleOn) this.build(); return; }
      const n = structuredClone(o); (f.action || f)(n); this._structural = true; this.store.replace(n, { source: 'props' });
    } else if (act === 'trow-add' || act === 'trow-rm' || act === 'tcol-add' || act === 'tcolrm') {
      const f = this.actions[+b.dataset.i];
      const n = structuredClone(o);
      const rows = getPath(n, f.key);
      if (act === 'trow-add') rows.push(f.newRow(n));
      if (act === 'trow-rm') rows.splice(+b.dataset.r, 1);
      if (act === 'tcol-add') f.addCol(n);
      if (act === 'tcolrm') f.removeCol(n, +b.dataset.c);
      this._structural = true;
      this.store.replace(n, { source: 'props' });
    } else if (act === 'xf') this.editor.transformSelected(b.dataset.k, b.dataset.k === 'rotby' ? parseFloat(this.host.querySelector('.xf-angle')?.value) || 0 : 0);
  }

  _palette(list) { this.store.setSetting('palette', list); }
  async _uploadPalette(file) {
    if (!file) return;
    const text = await file.text();
    const found = [...text.matchAll(/#?\b([0-9a-fA-F]{6})\b/g)].map((m) => `#${m[1].toLowerCase()}`);
    const uniq = [...new Set(found)];
    if (!uniq.length) { this.editor.toast('No hex colours (like #1c64f2) found in that file'); return; }
    this._palette(uniq);
    this.editor.toast(`Palette loaded: ${uniq.length} colours`);
  }

  /** Focus a field of the selected object (e.g. the expression of a new function). */
  focus(key) {
    requestAnimationFrame(() => {
      const el = this.host.querySelector(`[data-b="o:${key}"]`);
      if (el) { el.focus(); el.select?.(); }
    });
  }
}

/** The global "Options" panel (canvas, palette, default colours) shown from the top bar. */
export class OptionsPanel extends PropertiesPanel {
  build() { const sc = this.host.scrollTop; this.actions = []; this.host.innerHTML = this._diagramHTML(); this.host.scrollTop = sc; }
  _onStore(reason) { if (reason === 'settings') this.build(); }
}
