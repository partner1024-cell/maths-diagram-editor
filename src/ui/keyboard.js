// The maths panel at the bottom of the screen. It has two tabs:
//
// ∑ Equation editor – build an equation the way MathType or the Office equation editor works:
//   click a structure (fraction, root, power, matrix, …) and type in its empty boxes, or type
//   directly (e.g. "/" makes a fraction, "sqrt" a root). Choose inline or display style, then
//   Insert. The equation appears in the label box as real maths; click it there to edit it again.
//   (The editor is MathLive, loaded the first time it is needed.)
//
// ⌨ Symbols – the on-screen keyboard: types symbols straight into the text box being edited.
//   In "y =" formula boxes it types plain maths such as sqrt(x).

import { TABS, PALETTES, TEXT_TEMPLATES } from './maths-data.js';
import { mathHTML } from '../core/mathjax.js';

const SYMBOL_TABS = ['123', 'f(x)', 'αβγ', 'Symbols'];
const PAL_TABS = ['Structures', 'Brackets', 'Matrix', 'Greek', 'Relations', 'Operators', 'Arrows', 'Sets & logic', 'Calculus', 'Geometry', 'Formulae'];
const MATRIX_BRACKETS = [['pmatrix', '( )'], ['bmatrix', '[ ]'], ['vmatrix', '| |'], ['Vmatrix', '‖ ‖'], ['Bmatrix', '{ }'], ['matrix', 'None'], ['left|', '| left'], ['right|', 'right |']];
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** A matrix template with empty boxes. */
export function matrixTemplate(rows, cols, br = 'pmatrix') {
  const body = Array.from({ length: rows }, () => Array(cols).fill('#?').join('&')).join('\\\\');
  if (br === 'left|') return `\\left|\\begin{matrix}${body}\\end{matrix}\\right.`;
  if (br === 'right|') return `\\left.\\begin{matrix}${body}\\end{matrix}\\right|`;
  return `\\begin{${br}}${body}\\end{${br}}`;
}

let MathfieldElement = null;
async function loadMathLive() {
  if (MathfieldElement) return MathfieldElement;
  const ml = await import('mathlive');
  MathfieldElement = ml.MathfieldElement;
  MathfieldElement.fontsDirectory = new URL('mathlive-fonts/', document.baseURI).href;
  MathfieldElement.soundsDirectory = null;
  return MathfieldElement;
}

export class MathKeyboard {
  constructor(root, editor) {
    this.root = root;
    this.editor = editor;
    this.mode = 'equation';
    this.symTab = '123';
    this.palTab = 'Structures';
    this.display = false;
    this.mxBr = 'pmatrix';
    this.edit = { box: null, bind: null, chip: null }; // where the equation goes
    this.target = null; // last text box used (for the symbols keyboard)
    this.bind = null;

    this.el = document.createElement('div');
    this.el.className = 'mde-kb';
    this.el.innerHTML = `
      <div class="kb-head">
        <div class="kb-modes">
          <button data-mode="equation" title="Build an equation and insert it">∑ Equation editor</button>
          <button data-mode="symbols" title="Type symbols straight into the text box">⌨ Symbols</button>
        </div>
        <span class="kb-where"></span>
        <button data-close title="Close">✕</button>
      </div>
      <div class="kb-eq">
        <div class="kb-eq-top">
          <div class="kb-mf-wrap"><div class="kb-mf-loading">Loading the equation editor…</div></div>
          <div class="kb-eq-side">
            <div class="kb-seg"><button data-disp="0" title="Inline: sits in a line of text (fractions are smaller)">Inline</button><button data-disp="1" title="Display: full-size fractions, limits above and below">Display</button></div>
            <button data-eqact="insert" class="kb-primary">Insert</button>
            <div class="kb-eq-small"><button data-eqact="clear" title="Empty the editor">Clear</button><button data-eqact="new" title="Stop editing this equation and start a new one">New</button></div>
          </div>
        </div>
        <div class="kb-paltabs"></div>
        <div class="kb-pal"></div>
      </div>
      <div class="kb-sym">
        <div class="kb-tabs"></div>
        <div class="kb-keysel"></div>
      </div>`;
    root.appendChild(this.el);
    this.$ = (s) => this.el.querySelector(s);

    // remember the last text box used
    root.addEventListener('focusin', (e) => {
      const t = e.target;
      if (this.el.contains(t)) return;
      if ((t.tagName === 'TEXTAREA' || t.tagName === 'MDE-RICHTEXT' || (t.tagName === 'INPUT' && t.type === 'text')) && t.dataset.b) {
        this.target = t; this.bind = t.dataset.b;
        if (t.tagName === 'MDE-RICHTEXT' && t !== this.edit.box) this.edit = { box: t, bind: t.dataset.b, chip: null };
        if (t.dataset.kb === 'expr' && this.mode === 'equation' && this.open) this.mode = 'symbols';
        this._mark();
      }
    });
    // click an equation in a label box: edit it here
    root.addEventListener('mde-editeq', (e) => {
      const { box, chip, tex, display } = e.detail;
      this.edit = { box, bind: box.dataset.b, chip };
      this.display = display;
      this.mode = 'equation';
      this.show();
      this._withField((mf) => { mf.value = tex; mf.focus(); mf.executeCommand('moveToMathfieldEnd'); });
    });
    // keep the focus where it is while pressing buttons (but let the equation editor and inputs take it)
    this.el.addEventListener('mousedown', (e) => {
      if (e.target.closest('input, math-field, .kb-mf-wrap')) return;
      e.preventDefault();
    });
    this.el.addEventListener('mouseover', (e) => {
      const c = e.target.closest('[data-mx]');
      if (!c) return;
      const [r, k] = c.dataset.mx.split(',').map(Number);
      this.el.querySelectorAll('[data-mx]').forEach((b) => { const [i, j] = b.dataset.mx.split(',').map(Number); b.classList.toggle('hl', i <= r && j <= k); });
      const lab = this.$('.kb-mx-size'); if (lab) lab.textContent = `${r} × ${k}`;
    });
    this.el.addEventListener('click', (e) => this._click(e));
    // a floating panel: drag it by its top bar
    this.$('.kb-head').addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      e.preventDefault();
      const r = this.el.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      const head = this.$('.kb-head');
      head.setPointerCapture(e.pointerId);
      head.classList.add('dragging');
      const move = (ev) => {
        const x = Math.max(4 - r.width + 80, Math.min(window.innerWidth - 80, ev.clientX - dx));
        const y = Math.max(4, Math.min(window.innerHeight - 40, ev.clientY - dy));
        Object.assign(this.el.style, { left: `${x}px`, top: `${y}px`, bottom: 'auto', transform: 'none' });
      };
      const up = () => { head.classList.remove('dragging'); head.removeEventListener('pointermove', move); head.removeEventListener('pointerup', up); };
      head.addEventListener('pointermove', move);
      head.addEventListener('pointerup', up);
    });
    this.render();
  }

  get open() { return this.el.classList.contains('open'); }
  toggle(target) { if (this.open && !target) this.hide(); else this.show(target); }
  show(target) {
    if (!target && !this.open) {
      const o = this.editor.store.selectedObject;
      const box = o?.type === 'text' ? this.root.querySelector('.mde-props .pp-textfirst mde-richtext') : null;
      this.edit = { box, bind: box?.dataset.b ?? null, chip: null };
      this.target = box; this.bind = box?.dataset.b ?? null;
    }
    if (target) {
      this.target = target; this.bind = target.dataset.b;
      if (target.tagName === 'MDE-RICHTEXT') this.edit = { box: target, bind: target.dataset.b, chip: null };
      this.mode = target.dataset.kb === 'expr' || target.tagName !== 'MDE-RICHTEXT' ? 'symbols' : this.mode;
      target.focus();
      target.setSelectionRange?.(target.value.length, target.value.length);
    }
    this.el.classList.add('open');
    this.render();
    if (this.mode === 'equation') this._withField(() => {});
  }
  hide() { this.el.classList.remove('open'); }
  _mark() { if (this.open) this.render(); }

  /** Open the equation editor for a new equation in a label box. */
  openEquation(box) {
    if (box) this.edit = { box, bind: box.dataset.b, chip: null };
    this.mode = 'equation';
    this.show();
    this._withField((mf) => { mf.value = ''; mf.focus(); });
  }

  // ------------------------------------------------------------ the equation field (MathLive)
  async _withField(fn) {
    // created once (and only once, even if asked for twice while loading)
    this._mfReady ||= (async () => {
      const MF = await loadMathLive();
      const mf = new MF();
      mf.mathVirtualKeyboardPolicy = 'manual';
      mf.smartFence = true;
      mf.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this._insert(); }
        e.stopPropagation(); // don't let the canvas shortcuts see these keys
      });
      const wrap = this.$('.kb-mf-wrap');
      wrap.innerHTML = '';
      wrap.appendChild(mf);
      // let the editor finish setting itself up before it is used
      await customElements.whenDefined('math-field');
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      this.mf = mf;
    })();
    await this._mfReady;
    fn(this.mf);
  }
  /** The LaTeX in the editor, without MathLive's own placeholder markers. */
  _latex() {
    if (!this.mf) return '';
    let t = this.mf.getValue('latex-expanded');
    t = t.replace(/\\placeholder(\[[^\]]*\])?\{([^{}]*)\}/g, '$2');
    return t.trim();
  }
  _box() {
    let b = this.edit.box;
    if (b && !b.isConnected && this.edit.bind) { b = this.root.querySelector(`mde-richtext[data-b="${this.edit.bind}"]`); this.edit.box = b; this.edit.chip = null; }
    return b?.isConnected ? b : null;
  }
  _insert() {
    const box = this._box();
    const tex = this._latex();
    if (!tex && !this.edit.chip) return;
    if (!box) { this._newTextBox(`$${this.display ? '\\displaystyle ' : ''}${tex}$`); this.mf.value = ''; this.mf.focus(); return; }
    // the chip may have been redrawn: find it again by position
    let chip = this.edit.chip;
    if (chip && !box.contains(chip)) chip = null;
    box.insertEquation(tex, this.display, chip);
    this.editor.toast(chip ? 'Equation updated' : 'Equation inserted');
    this.edit.chip = null;
    this.mf.value = '';
    this.render();
    this.mf.focus();
  }

  // ------------------------------------------------------------ rendering
  render() {
    this.el.classList.toggle('mode-eq', this.mode === 'equation');
    this.el.classList.toggle('mode-sym', this.mode === 'symbols');
    this.el.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === this.mode));
    this.el.querySelectorAll('[data-disp]').forEach((b) => b.classList.toggle('on', (b.dataset.disp === '1') === this.display));
    const box = this._box();
    const t = this.target?.isConnected ? this.target : null;
    this.$('.kb-where').textContent = this.mode === 'equation'
      ? (box ? (this.edit.chip ? 'Editing an equation in the label' : 'Insert into the label at the cursor') : 'Insert adds a new text box')
      : (t ? (t.dataset.kb === 'expr' ? 'Typing a formula' : 'Typing in the text box') : 'Keys add a new text box');
    this.$('[data-eqact="insert"]').textContent = this.edit.chip ? 'Update' : 'Insert';

    // equation editor palettes
    this.$('.kb-paltabs').innerHTML = PAL_TABS.map((p) => `<button data-pal="${p}" class="${p === this.palTab ? 'on' : ''}">${p}</button>`).join('');
    this.$('.kb-pal').innerHTML = this._paletteHTML();

    // symbols keyboard
    const isExpr = t?.dataset.kb === 'expr';
    this.$('.kb-tabs').innerHTML = SYMBOL_TABS.map((x) => `<button data-tab="${x}" class="${x === this.symTab ? 'on' : ''}">${x}</button>`).join('');
    this.$('.kb-keysel').innerHTML = `<div class="kb-keys kb-${this.symTab === '123' || this.symTab === 'f(x)' ? 'grid' : 'flow'}">${TABS[this.symTab].map((k, i) => {
      const disabled = isExpr && k.expr === null && !k.act;
      return `<button data-k="${i}" class="${k.cls || ''}${k.math ? ' m' : ''}" ${disabled ? 'disabled' : ''}>${k.label}</button>`;
    }).join('')}</div>`;
  }

  _paletteHTML() {
    if (this.palTab === 'Matrix') {
      const cells = [];
      for (let r = 1; r <= 5; r++) for (let c = 1; c <= 5; c++) cells.push(`<button data-mx="${r},${c}" title="${r} × ${c}"></button>`);
      return `<div class="kb-matrix">
        <div><div class="kb-mx-grid">${cells.join('')}</div><div class="kb-mx-size">Pick a size</div></div>
        <div class="kb-mx-side">
          <div class="kb-mx-row"><span>Brackets</span>${MATRIX_BRACKETS.map(([b, l]) => `<button data-mxbr="${b}" class="${this.mxBr === b ? 'on' : ''}">${l}</button>`).join('')}</div>
          <div class="kb-mx-row"><span>With the cursor in a matrix</span>
            <button data-cmd="addRowAfter">+ Row</button><button data-cmd="addColumnAfter">+ Column</button>
            <button data-cmd="removeRow">− Row</button><button data-cmd="removeColumn">− Column</button></div>
          <p class="kb-help">Click a size to insert a matrix with empty boxes, then type in each one (Tab moves to the next). 2 × 1 is a column vector. Right-click a matrix in the editor to change its brackets.</p>
        </div></div>`;
    }
    if (this.palTab === 'Formulae') {
      // each formula is shown as it will look (its name is the tooltip)
      const mine = this.editor.store.settings.customFormulae || [];
      return `<div class="kb-pal-formulae">
        <div class="kb-fhead">My templates</div>
        ${mine.map((f, i) => `<div class="kb-fcustom"><button data-fc="${i}" title="${esc(f.name || f.tex)}">${mathHTML(f.tex)}</button><button class="kb-fdel" data-fdel="${i}" title="Delete this template">×</button></div>`).join('')}
        <div class="kb-fsave"><input type="text" class="kb-fname" placeholder="Name (optional)"><button data-fsave title="Save the equation in the editor above as one of your templates">+ Save the equation above</button></div>
        <div class="kb-fhead">Text</div>
        ${TEXT_TEMPLATES.map((t, i) => `<button data-ftext="${i}" title="${esc(t.name)}" class="kb-ftext"><span>${t.name === 'Diagram NOT accurately drawn' ? 'Diagram <b>NOT</b><br>accurately drawn' : esc(t.name)}</span></button>`).join('')}
        ${TABS.Formulae.map((k, i) => (k.act === 'heading'
    ? `<div class="kb-fhead">${esc(k.label)}</div>`
    : `<button data-fm="${i}" title="${esc(k.label)}">${mathHTML(k.ins)}</button>`)).join('')}</div>`;
    }
    return `<div class="kb-pal-grid">${PALETTES[this.palTab].map((p, i) => {
      const face = p.label ? `<span class="kb-pal-txt">${esc(p.label)}</span>` : mathHTML(p.tpl.replace(/#0|#\?|#@/g, '\\square'));
      return `<button data-p="${i}" title="${esc(p.title)}">${face}</button>`;
    }).join('')}</div>`;
  }

  // ------------------------------------------------------------ clicks
  _click(e) {
    const q = (s) => e.target.closest(s);
    if (q('[data-close]')) { this.hide(); return; }
    const mode = q('[data-mode]');
    if (mode) { this.mode = mode.dataset.mode; this.render(); if (this.mode === 'equation') this._withField((mf) => mf.focus()); return; }
    const disp = q('[data-disp]');
    if (disp) { this.display = disp.dataset.disp === '1'; this.render(); this.mf?.focus(); return; }
    const act = q('[data-eqact]')?.dataset.eqact;
    if (act === 'insert') { this._insert(); return; }
    if (act === 'clear') { if (this.mf) { this.mf.value = ''; this.mf.focus(); } return; }
    if (act === 'new') { this.edit.chip = null; if (this.mf) { this.mf.value = ''; this.mf.focus(); } this.render(); return; }
    const pal = q('[data-pal]');
    if (pal) { this.palTab = pal.dataset.pal; this.render(); return; }
    const p = q('[data-p]');
    if (p) { this._put(PALETTES[this.palTab][+p.dataset.p].tpl); return; }
    const fm = q('[data-fm]');
    if (fm) { this._put(TABS.Formulae[+fm.dataset.fm].ins); return; }
    const fc = q('[data-fc]');
    if (fc) { this._put(this.editor.store.settings.customFormulae[+fc.dataset.fc].tex); return; }
    const fdel = q('[data-fdel]');
    if (fdel) { const list = [...(this.editor.store.settings.customFormulae || [])]; list.splice(+fdel.dataset.fdel, 1); this.editor.store.setSetting('customFormulae', list); this.render(); return; }
    if (q('[data-fsave]')) {
      const tex = this._latex();
      if (!tex) { this.editor.toast('Build an equation in the editor first, then save it'); return; }
      const name = this.$('.kb-fname')?.value.trim() || '';
      this.editor.store.setSetting('customFormulae', [...(this.editor.store.settings.customFormulae || []), { name, tex }]);
      this.editor.toast('Saved to My templates');
      this.render();
      return;
    }
    const ft = q('[data-ftext]');
    if (ft) {
      // text templates go straight into the label (or a new text box)
      const t = TEXT_TEMPLATES[+ft.dataset.ftext], box = this._box();
      if (box) box.insertLabel(t.label); else { this.editor.addText(t.label, { align: 'left' }); this.editor.toast('Added a new text box'); }
      return;
    }
    const br = q('[data-mxbr]');
    if (br) { this.mxBr = br.dataset.mxbr; this.render(); return; }
    const mx = q('[data-mx]');
    if (mx) { const [r, c] = mx.dataset.mx.split(',').map(Number); this._put(matrixTemplate(r, c, this.mxBr)); return; }
    const cmd = q('[data-cmd]');
    if (cmd && cmd.closest('.kb-matrix')) { this._withField((mf) => { mf.focus(); mf.executeCommand(cmd.dataset.cmd); }); return; }
    const tab = q('[data-tab]');
    if (tab) { this.symTab = tab.dataset.tab; this.render(); return; }
    const k = q('[data-k]');
    if (k) this.press(TABS[this.symTab][+k.dataset.k]);
  }

  /** Put a template or symbol into the equation editor at the cursor (filling the selection). */
  _put(tpl) {
    this._withField((mf) => {
      mf.focus();
      mf.insert(tpl, { insertionMode: 'replaceSelection', selectionMode: tpl.includes('#?') || tpl.includes('#0') ? 'placeholder' : 'after', focus: true });
    });
  }

  // ------------------------------------------------------------ symbols keyboard
  press(k) {
    if (this.target && !this.target.isConnected && this.bind) this.target = this.root.querySelector(`[data-b="${this.bind}"]`);
    const el = this.target;
    if (!el || !el.isConnected) {
      if (k.act || k.ins == null) return;
      // a structure goes through the equation editor; anything else becomes a new text box
      if (k.math && (k.ins.includes('¦') || /\{\}/.test(k.ins))) {
        this.edit = { box: null, bind: null, chip: null }; this.mode = 'equation'; this.render();
        const tpl = k.ins.replace('¦', '#0').replace(/\{\}/g, '{#?}');
        this._withField((mf) => { mf.value = ''; this._put(tpl); });
        return;
      }
      this._newTextBox(k.math ? `$${k.ins.trim()}$` : k.ins);
      return;
    }
    if (el.tagName === 'MDE-RICHTEXT') { this._pressRich(el, k); return; }
    el.focus();
    const v = el.value;
    let a = el.selectionStart ?? v.length, b = el.selectionEnd ?? v.length;
    if (k.act === 'back') { if (a === b && a > 0) a -= 1; this._set(v.slice(0, a) + v.slice(b), a); return; }
    if (k.act === 'left') { el.setSelectionRange(Math.max(0, a - 1), Math.max(0, a - 1)); return; }
    if (k.act === 'right') { el.setSelectionRange(Math.min(v.length, b + 1), Math.min(v.length, b + 1)); return; }
    if (k.act === 'clear') { this._set('', 0); return; }
    const isExpr = el.dataset.kb === 'expr';
    let ins = isExpr ? (k.expr !== undefined ? k.expr : k.ins) : k.ins;
    if (ins == null) return;
    if (!isExpr && k.math) {
      const inMath = ((v.slice(0, a).match(/(?<!\\)\$/g) || []).length % 2) === 1;
      if (!inMath) ins = `$${ins.includes('¦') ? ins : `${ins}¦`}$`;
    }
    const sel = v.slice(a, b);
    let caret = ins.indexOf('¦');
    if (caret < 0) caret = ins.length;
    ins = ins.replace('¦', sel);
    this._set(v.slice(0, a) + ins + v.slice(b), a + caret + sel.length);
  }
  /** Symbols into a label box: text symbols as text; maths (powers, roots, …) through the equation editor. */
  _pressRich(el, k) {
    if (k.act === 'back') { el.deleteBackward(); return; }
    if (k.act === 'clear') { el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); el.focus(); return; }
    if (k.act === 'left' || k.act === 'right') { el.focus(); window.getSelection().modify('move', k.act === 'left' ? 'backward' : 'forward', 'character'); return; }
    if (k.ins == null) return;
    if (!k.math) { el.insertText(k.ins); return; }
    // a structure (has a box to fill): build it in the equation editor
    if (k.ins.includes('¦') || /\{\}/.test(k.ins)) {
      this.edit = { box: el, bind: el.dataset.b, chip: null };
      this.mode = 'equation';
      this.render();
      const tpl = k.ins.replace('¦', '#0').replace(/\{\}/g, '{#?}');
      this._withField((mf) => { mf.value = ''; this._put(tpl); });
      return;
    }
    el.insertEquation(k.ins.trim(), false);
  }
  /** Nothing to type into: add a new text box (in the middle of the view) holding this, and keep using it. */
  _newTextBox(label) {
    this.editor.addText(label);
    this.editor.toast('Added a new text box');
    setTimeout(() => {
      const b = this.root.querySelector('.mde-props .pp-textfirst mde-richtext');
      if (b) { this.edit = { box: b, bind: b.dataset.b, chip: null }; this.target = b; this.bind = b.dataset.b; }
      this.render();
    }, 60);
  }
  _set(value, caret) {
    const el = this.target;
    el.value = value;
    el.setSelectionRange(caret, caret);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
}
export { TABS };
