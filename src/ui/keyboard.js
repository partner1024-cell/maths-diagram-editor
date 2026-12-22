// On-screen maths keyboard (in the style of GeoGebra's) for teachers who don't know LaTeX.
// It types into whichever text box was used last. In label boxes it inserts symbols and LaTeX
// (wrapping it in $...$ when needed); in "y =" expression boxes it inserts plain maths like sqrt(x).
//
// Key format: [label, insert, options]
//   insert: text to insert; '¦' marks where the cursor goes; a {math: true} key needs maths mode in labels
//   options.expr: what to insert in an expression box (null = not available there)

const K = (label, ins, o = {}) => ({ label, ins, ...o });
const M = (label, ins, expr) => ({ label, ins, math: true, expr });
/** A whole formula (labels only) and a heading in the Formulae tab. */
const F = (name, latex) => ({ label: name, ins: latex, math: true, expr: null, cls: 'fm', title: latex });
const H = (title) => ({ label: title, act: 'heading' });

const TABS = {
  '123': [
    K('x', 'x', { cls: 'it' }), K('y', 'y', { cls: 'it' }), M('x²', '^{2}', '^2'), M('xⁿ', '^{¦}', '^(¦)'), K('7', '7'), K('8', '8'), K('9', '9'), K('÷', '÷', { expr: '/' }), K('⌫', null, { act: 'back', cls: 'fn' }),
    K('(', '('), K(')', ')'), M('√', '\\sqrt{¦}', 'sqrt(¦)'), M('ⁿ√', '\\sqrt[3]{¦}', 'cbrt(¦)'), K('4', '4'), K('5', '5'), K('6', '6'), K('×', '×', { expr: '*' }), K('←', null, { act: 'left', cls: 'fn' }),
    M('<span class="frac"><i>a</i><i>b</i></span>', '\\frac{¦}{}', '(¦)/()'), M('x₁', '_{¦}', null), K('|x|', '|¦|', { expr: 'abs(¦)' }), K('π', 'π', { expr: 'pi' }), K('1', '1'), K('2', '2'), K('3', '3'), K('−', '−', { expr: '-' }), K('→', null, { act: 'right', cls: 'fn' }),
    K('°', '°', { expr: null }), K('%', '%', { expr: null }), K('<', '<'), K('>', '>'), K('0', '0'), K('.', '.'), K('=', '=', { expr: null }), K('+', '+'), K('Clear', null, { act: 'clear', cls: 'fn' }),
  ],
  'f(x)': [
    M('sin', '\\sin ', 'sin(¦)'), M('cos', '\\cos ', 'cos(¦)'), M('tan', '\\tan ', 'tan(¦)'), M('sin⁻¹', '\\sin^{-1} ', 'asin(¦)'), M('cos⁻¹', '\\cos^{-1} ', 'acos(¦)'), M('tan⁻¹', '\\tan^{-1} ', 'atan(¦)'),
    M('ln', '\\ln ', 'ln(¦)'), M('log', '\\log ', 'log(¦)'), M('eˣ', 'e^{¦}', 'e^(¦)'), M('f(x)', 'f(x)', null), M('g(x)', 'g(x)', null), M('f⁻¹(x)', 'f^{-1}(x)', null),
    M('dy/dx', '\\frac{dy}{dx}', null), M('∫', '\\int_{¦}^{} ', null), M('Σ', '\\sum_{¦}^{} ', null), M('lim', '\\lim_{x \\to ¦} ', null), M('x̄', '\\bar{¦}', null), M('ŷ', '\\hat{¦}', null),
    M('<b>a</b>', '\\mathbf{¦}', null), M('AB→', '\\overrightarrow{¦}', null), M('<span class="frac col"><i>a</i><i>b</i></span>', '\\binom{¦}{}', null), M('nCr', '{}^{n}C_{¦}', null), M('n!', '!', '!'), K('⌫', null, { act: 'back', cls: 'fn' }),
  ],
  'αβγ': ['α', 'β', 'γ', 'δ', 'ε', 'θ', 'λ', 'μ', 'π', 'ρ', 'σ', 'τ', 'φ', 'ω', 'Δ', 'Σ', 'Φ', 'Ω', 'ξ'].map((g) => K(g, g, { expr: g === 'π' ? 'pi' : null, cls: 'it' })).concat([K('⌫', null, { act: 'back', cls: 'fn' })]),
  'Symbols': ['°', '′', '″', '±', '≈', '≠', '≤', '≥', '≡', '∝', '∞', '∠', '△', '∥', '⊥', '∈', '∉', '⊂', '∪', '∩', '∅', '→', '⇒', '⇔', '∴', '∵', '✓', '½', '¼', '¾']
    .map((g) => K(g, g, { expr: null })).concat([K('⌫', null, { act: 'back', cls: 'fn' })]),
  Formulae: [
    H('GCSE – number, algebra and graphs'),
    F('Quadratic formula', 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}'), F('Straight line', 'y = mx + c'), F('Gradient', 'm = \\frac{y_2 - y_1}{x_2 - x_1}'),
    F('Circle (centre O)', 'x^2 + y^2 = r^2'), F('nth term', 'a + (n - 1)d'), F('Compound interest', 'A = P\\left(1 + \\frac{r}{100}\\right)^n'),
    F('Speed', 's = \\frac{d}{t}'), F('Density', '\\rho = \\frac{m}{V}'), F('Pressure', 'P = \\frac{F}{A}'),
    F('P(A or B)', 'P(A \\cup B) = P(A) + P(B) - P(A \\cap B)'), F('P(A and B)', 'P(A \\cap B) = P(A) \\times P(B \\mid A)'),
    H('GCSE – shape and space'),
    F('Pythagoras', 'a^2 + b^2 = c^2'), F('sin (SOH)', '\\sin\\theta = \\frac{\\text{opp}}{\\text{hyp}}'), F('cos (CAH)', '\\cos\\theta = \\frac{\\text{adj}}{\\text{hyp}}'),
    F('tan (TOA)', '\\tan\\theta = \\frac{\\text{opp}}{\\text{adj}}'), F('Sine rule', '\\frac{a}{\\sin A} = \\frac{b}{\\sin B} = \\frac{c}{\\sin C}'),
    F('Cosine rule', 'a^2 = b^2 + c^2 - 2bc\\cos A'), F('Area of triangle', 'A = \\frac{1}{2}ab\\sin C'), F('Triangle (base × height)', 'A = \\frac{1}{2}bh'),
    F('Trapezium', 'A = \\frac{1}{2}(a + b)h'), F('Area of circle', 'A = \\pi r^2'), F('Circumference', 'C = 2\\pi r'),
    F('Arc length', 'l = \\frac{\\theta}{360} \\times 2\\pi r'), F('Area of sector', 'A = \\frac{\\theta}{360} \\times \\pi r^2'),
    F('Volume of prism', 'V = Al'), F('Volume of cylinder', 'V = \\pi r^2 h'), F('Volume of cone', 'V = \\frac{1}{3}\\pi r^2 h'),
    F('Volume of pyramid', 'V = \\frac{1}{3}Ah'), F('Volume of sphere', 'V = \\frac{4}{3}\\pi r^3'), F('Surface area of sphere', 'A = 4\\pi r^2'),
    F('Curved surface of cone', 'A = \\pi r l'),
    H('A-Level – pure'),
    F('Arithmetic series', 'S_n = \\frac{n}{2}\\left(2a + (n - 1)d\\right)'), F('Geometric nth term', 'u_n = ar^{n-1}'),
    F('Geometric series', 'S_n = \\frac{a(1 - r^n)}{1 - r}'), F('Sum to infinity', 'S_\\infty = \\frac{a}{1 - r}'),
    F('Binomial expansion', '(a + b)^n = \\sum_{r=0}^{n} \\binom{n}{r} a^{n-r} b^r'), F('Differentiate xⁿ', '\\frac{d}{dx}\\left(x^n\\right) = nx^{n-1}'),
    F('Integrate xⁿ', '\\int x^n \\, dx = \\frac{x^{n+1}}{n+1} + c'), F('Product rule', '\\frac{dy}{dx} = u\\frac{dv}{dx} + v\\frac{du}{dx}'),
    F('Quotient rule', '\\frac{dy}{dx} = \\frac{v\\frac{du}{dx} - u\\frac{dv}{dx}}{v^2}'), F('Chain rule', '\\frac{dy}{dx} = \\frac{dy}{du} \\times \\frac{du}{dx}'),
    F('Log laws', '\\log_a xy = \\log_a x + \\log_a y'), F('Trig identity', '\\sin^2\\theta + \\cos^2\\theta = 1'),
    F('tan identity', '\\tan\\theta = \\frac{\\sin\\theta}{\\cos\\theta}'), F('Double angle (sin)', '\\sin 2A = 2\\sin A\\cos A'),
    F('Double angle (cos)', '\\cos 2A = \\cos^2 A - \\sin^2 A'), F('Arc length (radians)', 's = r\\theta'), F('Sector (radians)', 'A = \\frac{1}{2}r^2\\theta'),
    F('Trapezium rule', '\\int_a^b y \\, dx \\approx \\frac{1}{2}h\\left(y_0 + 2(y_1 + \\dots + y_{n-1}) + y_n\\right)'),
    H('A-Level – statistics and mechanics'),
    F('Mean (grouped)', '\\bar{x} = \\frac{\\sum fx}{\\sum f}'), F('Variance', '\\sigma^2 = \\frac{\\sum x^2}{n} - \\bar{x}^2'),
    F('Binomial P(X = r)', 'P(X = r) = \\binom{n}{r} p^r (1 - p)^{n-r}'), F('Standard normal', 'Z = \\frac{X - \\mu}{\\sigma}'),
    F('v = u + at', 'v = u + at'), F('s = ut + ½at²', 's = ut + \\frac{1}{2}at^2'), F('v² = u² + 2as', 'v^2 = u^2 + 2as'),
    F('s = ½(u + v)t', 's = \\frac{1}{2}(u + v)t'), F("Newton's 2nd law", 'F = ma'), F('Weight', 'W = mg'), F('Friction', 'F \\leq \\mu R'),
  ],
};
import { MATRIX_RE, matrixSegments } from '../core/text.js';

// ---------- matrix builder ----------
const DELIMS = [['matrix', 'None'], ['pmatrix', '( )'], ['bmatrix', '[ ]'], ['vmatrix', '| |'], ['Vmatrix', '‖ ‖'], ['Bmatrix', '{ }'], ['left|', '| left'], ['right|', 'right |']];
/** LaTeX for a matrix built in the keyboard: { rows: [[...]], delim, power } */
export function matrixToLatex(mx) {
  const body = mx.rows.map((r) => r.map((c) => String(c ?? '').trim()).join(' & ')).join(' \\\\ ');
  let m;
  if (mx.delim === 'left|') m = `\\left| \\begin{matrix} ${body} \\end{matrix} \\right.`;
  else if (mx.delim === 'right|') m = `\\left. \\begin{matrix} ${body} \\end{matrix} \\right|`;
  else m = `\\begin{${mx.delim}} ${body} \\end{${mx.delim}}`;
  return m + (String(mx.power ?? '').trim() ? `^{${String(mx.power).trim()}}` : '');
}
const MATRIX_ALL = new RegExp(`${MATRIX_RE.source}(?:\\s*\\^(?:\\{[^{}]*\\}|[^\\s{}$\\\\]))?`, 'g');
/** Find the matrix in a text box at the cursor (or the first one): { start, end, mx } */
export function findMatrix(text, caret = 0) {
  const all = [...String(text).matchAll(MATRIX_ALL)];
  if (!all.length) return null;
  const m = all.find((x) => caret >= x.index && caret <= x.index + x[0].length) || all[0];
  const seg = matrixSegments(`$${m[0]}$`)?.find((g) => g.matrix)?.matrix;
  if (!seg) return null;
  const delim = seg.left === '|' && seg.right === '.' ? 'left|' : seg.left === '.' && seg.right === '|' ? 'right|' : seg.env;
  const nc = Math.max(...seg.rows.map((r) => r.length));
  return { start: m.index, end: m.index + m[0].length, mx: { rows: seg.rows.map((r) => Array.from({ length: nc }, (_, j) => r[j] ?? '')), delim, power: seg.power ?? '', before: '' } };
}
const newMatrix = () => ({ rows: [['', ''], ['', '']], delim: 'pmatrix', before: '', power: '' });

export class MathKeyboard {
  constructor(root, editor) {
    this.root = root;
    this.editor = editor;
    this.target = null;
    this.tab = '123';
    this.mx = newMatrix();
    this.mxOpen = false;
    this.mxEdit = null; // { start, end } of the matrix being edited in the text box

    this.el = document.createElement('div');
    this.el.className = 'mde-kb';
    root.appendChild(this.el);
    this.head = document.createElement('div');
    this.mxEl = document.createElement('div');
    this.mxEl.className = 'kb-mxwrap';
    this.keysEl = document.createElement('div');
    this.el.append(this.head, this.mxEl, this.keysEl);
    // remember the last text box the user worked in
    root.addEventListener('focusin', (e) => {
      const t = e.target;
      if (t.closest('.kb-mxwrap') && t.tagName === 'INPUT') { this.target = t; this.bind = null; return; }
      if ((t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && t.type === 'text')) && t.dataset.b) { this.target = t; this.bind = t.dataset.b; this.textTarget = t; this.textBind = t.dataset.b; this._mark(); }
    });
    // typing in the matrix builder's boxes
    this.mxEl.addEventListener('input', (e) => {
      const t = e.target;
      if (t.dataset.cell) { const [i, j] = t.dataset.cell.split(',').map(Number); this.mx.rows[i][j] = t.value; }
      if (t.dataset.mxf) this.mx[t.dataset.mxf] = t.value;
    });
    // keep focus in the text box while pressing keys
    this.el.addEventListener('mousedown', (e) => { if (!e.target.closest('input')) e.preventDefault(); });
    this.el.addEventListener('click', (e) => {
      const tab = e.target.closest('[data-tab]');
      if (tab) { this.tab = tab.dataset.tab; this.render(); return; }
      if (e.target.closest('[data-close]')) { this.hide(); return; }
      if (e.target.closest('[data-mxopen]')) { this.mxOpen = !this.mxOpen; if (this.mxOpen && !this.mxEdit) this._loadFromText(false); this.renderMx(); this.render(); return; }
      const dl = e.target.closest('[data-delim]');
      if (dl) { this.mx.delim = dl.dataset.delim; this.renderMx(); return; }
      const act = e.target.closest('[data-mxact]')?.dataset.mxact;
      if (act) { this._mxAction(act); return; }
      const k = e.target.closest('[data-k]');
      if (k) this.press(TABS[this.tab][+k.dataset.k]);
    });
    this.render();
  }

  get open() { return this.el.classList.contains('open'); }
  toggle(target) { if (this.open && !target) this.hide(); else this.show(target); }
  show(target) {
    if (target) {
      this.textTarget = target; this.textBind = target.dataset.b;
      this.target = target; this.bind = target.dataset.b;
      target.focus();
      const n = target.value.length; target.setSelectionRange(n, n);
    }
    this.el.classList.add('open');
    this.render();
  }
  hide() { this.el.classList.remove('open'); }
  _mark() { if (this.open) this.render(); }

  render() {
    const isExpr = this.target?.dataset.kb === 'expr';
    const keys = TABS[this.tab];
    const inMx = this.target?.closest?.('.kb-mxwrap');
    const where = inMx ? 'Typing in the matrix' : this.target?.isConnected ? (isExpr ? 'Typing a formula' : 'Typing a label') : 'Click in a text box to type into it';
    this.head.innerHTML = `
      <div class="kb-head">
        <div class="kb-tabs">${Object.keys(TABS).map((t) => `<button data-tab="${t}" class="${t === this.tab ? 'on' : ''}">${t}</button>`).join('')}
          <button data-mxopen class="kb-mxbtn${this.mxOpen ? ' on' : ''}" title="Build a matrix, then insert it into the text box">[▦] Matrix</button></div>
        <span class="kb-where">${where}</span>
        <button data-close title="Close keyboard">✕</button>
      </div>`;
    this.keysEl.innerHTML = `<div class="kb-keys kb-${this.tab === '123' || this.tab === 'f(x)' ? 'grid' : this.tab === 'Formulae' ? 'formulae' : 'flow'}">${keys.map((k, i) => {
      if (k.act === 'heading') return `<div class="kb-fhead">${k.label}</div>`;
      const disabled = !inMx && isExpr && k.expr === null && !k.act;
      return `<button data-k="${i}" class="${k.cls || ''}${k.math ? ' m' : ''}" ${disabled ? 'disabled' : ''} ${k.title ? `title="${k.title.replace(/"/g, '&quot;')}"` : ''}>${k.label}</button>`;
    }).join('')}</div>`;
  }

  /** The matrix builder: a box for every entry, brackets, an optional name before and power after. */
  renderMx() {
    this.mxEl.classList.toggle('open', this.mxOpen);
    if (!this.mxOpen) { this.mxEl.innerHTML = ''; return; }
    const mx = this.mx, nc = mx.rows[0]?.length || 1;
    const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;');
    const cells = mx.rows.map((r, i) => r.map((c, j) => `<input type="text" data-cell="${i},${j}" value="${esc(c)}" spellcheck="false" placeholder="·">`).join('')).join('');
    this.mxEl.innerHTML = `
      <div class="kb-mxb">
        <div class="kb-mxb-row">
          <label class="kb-mxb-small">Before<input type="text" data-mxf="before" value="${esc(mx.before)}" placeholder="e.g. A =" ${this.mxEdit ? 'disabled title="Edit the text before the matrix in the text box"' : ''}></label>
          <div class="kb-mxb-grid" style="grid-template-columns: repeat(${nc}, 54px)">${cells}</div>
          <label class="kb-mxb-small">Power<input type="text" data-mxf="power" value="${esc(mx.power)}" placeholder="e.g. 2 or -1"></label>
        </div>
        <div class="kb-mxb-row kb-mxb-tools">
          <span>Rows <button data-mxact="delrow" title="Remove the last row">−</button><b>${mx.rows.length}</b><button data-mxact="addrow" title="Add a row">+</button></span>
          <span>Columns <button data-mxact="delcol" title="Remove the last column">−</button><b>${nc}</b><button data-mxact="addcol" title="Add a column">+</button></span>
          <span class="kb-mxb-delims">${DELIMS.map(([d, l]) => `<button data-delim="${d}" class="${mx.delim === d ? 'on' : ''}">${l}</button>`).join('')}</span>
        </div>
        <div class="kb-mxb-row kb-mxb-foot">
          <span class="kb-mxb-help">${this.mxEdit ? 'Editing the matrix from the text box.' : 'Type in each box (the keys below work in a box too). Leave a box empty for a blank entry.'}</span>
          <button data-mxact="edit" title="Load the matrix that is in the text box (at the cursor) to change it">Edit matrix in text box</button>
          <button data-mxact="new">Clear</button>
          <button data-mxact="insert" class="primary">${this.mxEdit ? 'Update matrix' : 'Insert'}</button>
        </div>
      </div>`;
  }

  _textBox() {
    if (this.textTarget && !this.textTarget.isConnected && this.textBind) this.textTarget = this.root.querySelector(`[data-b="${this.textBind}"]`);
    return this.textTarget?.isConnected ? this.textTarget : null;
  }
  _loadFromText(warn = true) {
    const el = this._textBox();
    const found = el && el.dataset.kb !== 'expr' ? findMatrix(el.value, el.selectionStart ?? 0) : null;
    if (!found) { if (warn) this.editor.toast('There is no matrix in the text box to edit'); return false; }
    this.mx = found.mx; this.mxEdit = { start: found.start, end: found.end };
    return true;
  }
  _mxAction(act) {
    const mx = this.mx, nc = mx.rows[0].length;
    if (act === 'addrow' && mx.rows.length < 8) mx.rows.push(Array(nc).fill(''));
    if (act === 'delrow' && mx.rows.length > 1) mx.rows.pop();
    if (act === 'addcol' && nc < 8) mx.rows.forEach((r) => r.push(''));
    if (act === 'delcol' && nc > 1) mx.rows.forEach((r) => r.pop());
    if (act === 'new') { this.mx = newMatrix(); this.mxEdit = null; }
    if (act === 'edit') this._loadFromText(true);
    if (act === 'insert') { this._insertMatrix(); return; }
    this.renderMx();
  }
  _insertMatrix() {
    const el = this._textBox();
    if (!el) { this.editor.toast('Click in a text box first (e.g. a label), then insert the matrix'); return; }
    if (el.dataset.kb === 'expr') { this.editor.toast('Matrices can only go in labels and text, not in a formula'); return; }
    const v = el.value, latex = matrixToLatex(this.mx);
    let out, caret;
    if (this.mxEdit && this.mxEdit.end <= v.length) {
      out = v.slice(0, this.mxEdit.start) + latex + v.slice(this.mxEdit.end);
      caret = this.mxEdit.start + latex.length;
    } else {
      const a = el.selectionStart ?? v.length, b = el.selectionEnd ?? v.length;
      const inMath = ((v.slice(0, a).match(/(?<!\\)\$/g) || []).length % 2) === 1;
      const before = String(this.mx.before ?? '').trim();
      const ins = inMath ? `${before ? `${before} ` : ''}${latex}` : `$${before ? `${before} ` : ''}${latex}$`;
      out = v.slice(0, a) + ins + v.slice(b);
      caret = a + ins.length;
    }
    this.target = el; this.bind = this.textBind;
    el.focus();
    this._set(out, caret);
    this.mxEdit = null; this.mx = newMatrix();
    this.renderMx();
    this.editor.toast('Matrix inserted');
  }

  press(k) {
    // the property panel may have been redrawn since: find the same box again
    if (this.target && !this.target.isConnected && this.bind) this.target = this.root.querySelector(`[data-b="${this.bind}"]`);
    const el = this.target;
    if (!el || !el.isConnected) { this.editor.toast('Click in a text box first, then use the keyboard'); return; }
    el.focus();
    const v = el.value;
    let a = el.selectionStart ?? v.length, b = el.selectionEnd ?? v.length;
    if (k.act === 'back') { if (a === b && a > 0) a -= 1; this._set(v.slice(0, a) + v.slice(b), a); return; }
    if (k.act === 'left') { el.setSelectionRange(Math.max(0, a - 1), Math.max(0, a - 1)); return; }
    if (k.act === 'right') { el.setSelectionRange(Math.min(v.length, b + 1), Math.min(v.length, b + 1)); return; }
    if (k.act === 'clear') { this._set('', 0); return; }
    const inMx = !!el.closest('.kb-mxwrap');
    const isExpr = !inMx && el.dataset.kb === 'expr';
    let ins = isExpr ? (k.expr !== undefined ? k.expr : k.ins) : k.ins;
    if (ins == null) return;
    if (!isExpr && !inMx && k.math) {
      // LaTeX commands need maths mode: wrap in $...$ unless the cursor is already inside $...$
      const inMath = ((v.slice(0, a).match(/(?<!\\)\$/g) || []).length % 2) === 1;
      if (!inMath) ins = `$${ins.includes('¦') ? ins : `${ins}¦`}$`;
    }
    const sel = v.slice(a, b);
    let caret = ins.indexOf('¦');
    if (caret < 0) caret = ins.length;
    ins = ins.replace('¦', sel);
    this._set(v.slice(0, a) + ins + v.slice(b), a + caret + sel.length);
  }

  _set(value, caret) {
    const el = this.target;
    el.value = value;
    el.setSelectionRange(caret, caret);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
}
export { TABS };
