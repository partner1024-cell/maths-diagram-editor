// On-screen maths keyboard (in the style of GeoGebra's) for teachers who don't know LaTeX.
// It types into whichever text box was used last. In label boxes it inserts symbols and LaTeX
// (wrapping it in $...$ when needed); in "y =" expression boxes it inserts plain maths like sqrt(x).
//
// Key format: [label, insert, options]
//   insert: text to insert; '¦' marks where the cursor goes; a {math: true} key needs maths mode in labels
//   options.expr: what to insert in an expression box (null = not available there)

const K = (label, ins, o = {}) => ({ label, ins, ...o });
const M = (label, ins, expr) => ({ label, ins, math: true, expr });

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
};

export class MathKeyboard {
  constructor(root, editor) {
    this.root = root;
    this.editor = editor;
    this.target = null;
    this.tab = '123';
    this.el = document.createElement('div');
    this.el.className = 'mde-kb';
    root.appendChild(this.el);
    // remember the last text box the user worked in
    root.addEventListener('focusin', (e) => {
      const t = e.target;
      if ((t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && t.type === 'text')) && t.dataset.b) { this.target = t; this.bind = t.dataset.b; this._mark(); }
    });
    // keep focus in the text box while pressing keys
    this.el.addEventListener('mousedown', (e) => { if (!e.target.closest('input')) e.preventDefault(); });
    this.el.addEventListener('click', (e) => {
      const tab = e.target.closest('[data-tab]');
      if (tab) { this.tab = tab.dataset.tab; this.render(); return; }
      if (e.target.closest('[data-close]')) { this.hide(); return; }
      const k = e.target.closest('[data-k]');
      if (k) this.press(TABS[this.tab][+k.dataset.k]);
    });
    this.render();
  }

  get open() { return this.el.classList.contains('open'); }
  toggle(target) { if (this.open && !target) this.hide(); else this.show(target); }
  show(target) {
    if (target) {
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
    const where = this.target?.isConnected ? (isExpr ? 'Typing a formula' : 'Typing a label') : 'Click in a text box to type into it';
    this.el.innerHTML = `
      <div class="kb-head">
        <div class="kb-tabs">${Object.keys(TABS).map((t) => `<button data-tab="${t}" class="${t === this.tab ? 'on' : ''}">${t}</button>`).join('')}</div>
        <span class="kb-where">${where}</span>
        <button data-close title="Close keyboard">✕</button>
      </div>
      <div class="kb-keys kb-${this.tab === '123' || this.tab === 'f(x)' ? 'grid' : 'flow'}">${keys.map((k, i) => {
    const disabled = isExpr && k.expr === null && !k.act;
    return `<button data-k="${i}" class="${k.cls || ''}${k.math ? ' m' : ''}" ${disabled ? 'disabled' : ''}>${k.label}</button>`;
  }).join('')}</div>`;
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
    const isExpr = el.dataset.kb === 'expr';
    let ins = isExpr ? (k.expr !== undefined ? k.expr : k.ins) : k.ins;
    if (ins == null) return;
    if (!isExpr && k.math) {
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
