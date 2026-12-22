// Label handling: LaTeX-ish label text -> (a) styled SVG spans for the preview, (b) safe TikZ node text.
// Teachers can type plain text ("5 cm", "40°", "θ") or LaTeX in $...$ ("$x^2$", "$\frac{1}{2}$").

export const FONT_SIZES = {
  scriptsize: 7, footnotesize: 8, small: 9, normalsize: 10, large: 12, Large: 14.4, LARGE: 17.28,
};
export const FONT_SIZE_OPTIONS = [
  ['scriptsize', 'Tiny'], ['footnotesize', 'Very small'], ['small', 'Small'], ['normalsize', 'Normal'],
  ['large', 'Large'], ['Large', 'Larger'], ['LARGE', 'Huge'],
];
export const PT = 1 / 28.4528; // 1pt in cm

const CMD = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', iota: 'ι', kappa: 'κ',
  lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  circ: '°', degree: '°', times: '×', div: '÷', pm: '±', mp: '∓', cdot: '·', leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠',
  approx: '≈', infty: '∞', cup: '∪', cap: '∩', in: '∈', notin: '∉', subset: '⊂', emptyset: '∅', varnothing: '∅', to: '→',
  rightarrow: '→', leftarrow: '←', angle: '∠', triangle: '△', perp: '⊥', parallel: '∥', prime: '′', ldots: '…', dots: '…',
  therefore: '∴', because: '∵', Rightarrow: '⇒', Leftrightarrow: '⇔', iff: '⇔', implies: '⇒', equiv: '≡', propto: '∝', checkmark: '✓',
  supset: '⊃', subseteq: '⊆', setminus: '∖', mid: '|', sum: 'Σ', int: '∫', partial: '∂', nabla: '∇', circ_: '∘', vartheta: 'ϑ', ell: 'ℓ',
  lim: 'lim', hat: '', bar: '', dot: '',
  ',': ' ', ';': ' ', ' ': ' ', quad: '  ', '%': '%', '{': '{', '}': '}', '$': '$', '#': '#', '&': '&',
};
const UPRIGHT_FN = ['sin', 'cos', 'tan', 'log', 'ln', 'exp', 'min', 'max', 'sec', 'cot'];

/** Parse label into spans: {t, it (italic), sh: 0 | 1 (sup) | -1 (sub), bf} */
export function labelSpans(str) {
  const spans = [];
  const parts = String(str ?? '').split(/(?<!\\)\$/);
  parts.forEach((part, i) => {
    if (i % 2 === 0) {
      // plain text; allow cm^2 / m^{3} style superscripts
      part.replace(/\\\$/g, '$').split(/\^(\{[^}]*\}|\S)/).forEach((t, k) => {
        if (t) spans.push(k % 2 ? { t: t.replace(/^\{|\}$/g, ''), sh: 1 } : { t });
      });
    } else mathSpans(part, 0, spans);
  });
  return spans;
}

function readGroup(s, i) {
  // returns [content, nextIndex]; reads {..} or single char / command
  if (s[i] === '{') {
    let depth = 0, j = i;
    for (; j < s.length; j++) { if (s[j] === '{') depth++; else if (s[j] === '}') { depth--; if (!depth) break; } }
    return [s.slice(i + 1, j), j + 1];
  }
  if (s[i] === '\\') { const m = /^\\([a-zA-Z]+|.)/.exec(s.slice(i)); return [m[0], i + m[0].length]; }
  return [s[i] ?? '', i + 1];
}

const THIN = '\u2009';
const BIN_CMDS = new Set(['times', 'div', 'pm', 'mp', 'cdot', 'leq', 'le', 'geq', 'ge', 'neq', 'ne', 'approx', 'cup', 'cap', 'in', 'notin', 'subset', 'to', 'rightarrow', 'leftarrow']);

function mathSpans(s, sh, out) {
  let i = 0;
  const start = out.length;
  // a "-" or "+" is binary (gets spaces, like LaTeX) if something operand-like precedes it in this group
  const operandBefore = () => out.length > start && !/[(\[{,\u2009]$/.test(out[out.length - 1].t);
  while (i < s.length) {
    const c = s[i];
    if (c === '\\') {
      const m = /^\\([a-zA-Z]+|.)/.exec(s.slice(i));
      const name = m[1]; i += m[0].length;
      if (name === 'binom') {
        const [a, j] = readGroup(s, i); const [b, k] = readGroup(s, j); i = k;
        out.push({ t: '(', sh }); mathSpans(a, sh, out); out.push({ t: ' ⁄ ', sh }); mathSpans(b, sh, out); out.push({ t: ')', sh });
      } else if (name === 'frac' || name === 'dfrac' || name === 'tfrac') {
        const [a, j] = readGroup(s, i); const [b, k] = readGroup(s, j); i = k;
        const wrap = (x) => (x.length > 1 && /[+\-]/.test(x) ? `(${x})` : x);
        mathSpans(wrap(a), sh, out); out.push({ t: '/', sh }); mathSpans(wrap(b), sh, out);
      } else if (name === 'sqrt') {
        const [a, j] = readGroup(s, i); i = j; out.push({ t: '√', sh }); out.push({ t: '(', sh }); mathSpans(a, sh, out); out.push({ t: ')', sh });
      } else if (['text', 'mathrm', 'textrm', 'mbox', 'operatorname'].includes(name)) {
        const [a, j] = readGroup(s, i); i = j; out.push({ t: a, sh });
      } else if (name === 'mathbf' || name === 'textbf' || name === 'boldsymbol') {
        const [a, j] = readGroup(s, i); i = j; out.push({ t: a, sh, bf: true });
      } else if (['overrightarrow', 'vec', 'overline', 'underline', 'bar', 'hat', 'dot', 'tilde'].includes(name)) {
        const [a, j] = readGroup(s, i); i = j; mathSpans(a, sh, out);
        const mark = { overline: '\u0305', bar: '\u0305', hat: '\u0302', dot: '\u0307', tilde: '\u0303' }[name] ?? (name === 'underline' ? '' : '\u20D7');
        if (mark) out.push({ t: mark, sh });
      } else if (name === 'left' || name === 'right' || name === 'displaystyle' || name === 'big' || name === 'Big') {
        // ignore sizing commands
      } else if (UPRIGHT_FN.includes(name)) out.push({ t: name, sh });
      else if (BIN_CMDS.has(name)) out.push({ t: THIN + CMD[name] + THIN, sh });
      else out.push({ t: CMD[name] ?? name, sh, it: /^[a-z]+$/.test(name) && /[α-ω]/.test(CMD[name] || '') });
      continue;
    }
    if (c === '^' || c === '_') {
      const [g, j] = readGroup(s, i + 1); i = j;
      if (c === '^' && (g === '\\circ' || g === '\\degree')) { out.push({ t: '°', sh }); continue; }
      if (c === '^' && g === '\\prime') { out.push({ t: '′', sh }); continue; }
      mathSpans(g, c === '^' ? 1 : -1, out);
      continue;
    }
    if (c === '{' || c === '}') { i++; continue; }
    if (c === '-' || c === '+') { const sym = c === '-' ? '−' : '+'; out.push({ t: operandBefore() ? THIN + sym + THIN : sym, sh }); i++; continue; }
    if (c === '=' || c === '<' || c === '>') { out.push({ t: THIN + c + THIN, sh }); i++; continue; }
    if (c === '~') { out.push({ t: ' ', sh }); i++; continue; }
    if (/[a-zA-Z]/.test(c)) {
      // keep runs of letters but italicise each
      out.push({ t: c, sh, it: true }); i++; continue;
    }
    let j = i; while (j < s.length && !/[\\^_{}a-zA-Z\-+=<>~]/.test(s[j])) j++;
    out.push({ t: s.slice(i, j).replace(/ /g, ''), sh }); i = j;
  }
}

/** Approximate rendered width of a label (in em). Used to place labels clear of lines. */
export function labelWidthEm(str) {
  const segs = matrixSegments(str);
  if (segs) return segs.reduce((w, g) => w + (g.matrix ? matrixSize(g.matrix).w : plainWidthEm(g.text)), 0);
  return plainWidthEm(str);
}
function plainWidthEm(str) { return labelSpans(str).reduce((w, s) => w + [...s.t].length * (s.sh ? 0.38 : 0.52), 0); }

// ---------- matrices: $\begin{pmatrix} 1 & 2 \\ 3 & 4 \end{pmatrix}$, also \left| \begin{matrix} … \end{matrix} \right. ----------
export const MATRIX_RE = /(?:\\left\s*(\\[{|]|[.(\[|])\s*)?\\begin\{([pbvBV]?matrix)\}([\s\S]*?)\\end\{\2\}(?:\s*\\right\s*(\\[}|]|[.)\]|]))?/;
const ENV_DELIMS = { matrix: ['', ''], pmatrix: ['(', ')'], bmatrix: ['[', ']'], vmatrix: ['|', '|'], Vmatrix: ['‖', '‖'], Bmatrix: ['{', '}'] };
const DELIM = { '.': '', '(': '(', ')': ')', '[': '[', ']': ']', '|': '|', '\\|': '‖', '\\{': '{', '\\}': '}' };
/** The bracket drawn on each side of a matrix: '(', ')', '[', ']', '|', '‖', '{', '}' or '' (none). */
export function matrixDelims(mx) {
  const [l, r] = ENV_DELIMS[mx.env] || ['', ''];
  return [mx.left != null ? DELIM[mx.left] ?? '' : l, mx.right != null ? DELIM[mx.right] ?? '' : r];
}
/** Split a label into plain-label pieces and matrices, or null if it has no matrix. */
export function matrixSegments(str) {
  let rest = String(str ?? '');
  if (!MATRIX_RE.test(rest)) return null;
  const segs = [];
  let openMath = false; // the text before a matrix left $ open
  while (rest) {
    const m = MATRIX_RE.exec(rest);
    if (!m) { segs.push({ text: (openMath ? '$' : '') + rest }); break; }
    let before = (openMath ? '$' : '') + rest.slice(0, m.index);
    const dollars = (before.match(/(?<!\\)\$/g) || []).length;
    openMath = dollars % 2 === 1;
    if (openMath) before += '$';
    if (before.replace(/\$/g, '').trim()) segs.push({ text: before });
    const rows = m[3].split(/\\\\/).map((r) => r.split('&').map((c) => c.trim()));
    rest = rest.slice(m.index + m[0].length);
    // a power straight after the matrix, e.g. ^{2} or ^{-1}
    const pw = /^\s*\^(\{([^{}]*)\}|([^\s{}$\\]))/.exec(rest);
    const power = pw ? (pw[2] ?? pw[3]) : null;
    if (pw) rest = rest.slice(pw[0].length);
    segs.push({ matrix: { env: m[2], rows: rows.length ? rows : [['']], left: m[1] ?? null, right: m[4] ?? null, power } });
    if (openMath && /^\s*\$/.test(rest)) { rest = rest.replace(/^\s*\$/, ''); openMath = false; }
  }
  return segs;
}
/** Size of a matrix in em: entries are centred in columns, with brackets either side. */
export function matrixSize(mx) {
  const nc = Math.max(...mx.rows.map((r) => r.length));
  const colW = Array.from({ length: nc }, (_, j) => Math.max(0.5, ...mx.rows.map((r) => plainWidthEm(`$${r[j] ?? ''}$`))));
  const [L, R] = matrixDelims(mx);
  const brL = L ? 0.45 : 0.1, brR = R ? 0.45 : 0.1, pw = mx.power ? plainWidthEm(`$${mx.power}$`) * 0.7 + 0.1 : 0;
  return { colW, w: colW.reduce((a, b) => a + b, 0) + (nc - 1) * 0.8 + brL + brR + 0.2 + pw, h: mx.rows.length * 1.2 + 0.1, brL, brR, pw };
}

const escHTML = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** SVG <tspan> markup for a label; fs = font size in user units. */
export function labelToSVG(str, fs) {
  const spans = labelSpans(str);
  let html = '', cur = 0;
  for (const s of spans) {
    if (!s.t) continue;
    const target = s.sh === 1 ? -0.38 * fs : s.sh === -1 ? 0.22 * fs : 0;
    const dy = target - cur; cur = target;
    const attrs = [];
    if (Math.abs(dy) > 1e-9) attrs.push(`dy="${+dy.toFixed(4)}"`);
    if (s.sh) attrs.push(`font-size="${+(fs * 0.7).toFixed(4)}"`);
    if (s.it) attrs.push('font-style="italic"');
    if (s.bf) attrs.push('font-weight="bold"');
    html += `<tspan ${attrs.join(' ')}>${escHTML(s.t)}</tspan>`;
  }
  return html;
}

// ---------- TikZ ----------
const UNI_MATH = {
  'θ': '\\theta', 'α': '\\alpha', 'β': '\\beta', 'γ': '\\gamma', 'δ': '\\delta', 'ε': '\\varepsilon', 'φ': '\\phi', 'π': '\\pi', 'λ': '\\lambda', 'μ': '\\mu',
  'σ': '\\sigma', 'ω': '\\omega', 'ξ': '\\xi', 'ρ': '\\rho', 'τ': '\\tau', 'Δ': '\\Delta', 'Σ': '\\Sigma', 'Ω': '\\Omega', 'Φ': '\\Phi', 'Λ': '\\Lambda',
  '×': '\\times', '÷': '\\div', '±': '\\pm', '∓': '\\mp', '·': '\\cdot',
  '≤': '\\leq', '≥': '\\geq', '≠': '\\neq', '≈': '\\approx', '≡': '\\equiv', '∝': '\\propto', '∞': '\\infty',
  '∪': '\\cup', '∩': '\\cap', '∈': '\\in', '∉': '\\notin', '⊂': '\\subset', '⊆': '\\subseteq', '∅': '\\emptyset',
  '√': '\\surd', '→': '\\rightarrow', '⇒': '\\Rightarrow', '⇔': '\\Leftrightarrow', '∴': '\\therefore', '∵': '\\because',
  '∠': '\\angle', '△': '\\triangle', '∥': '\\parallel', '⊥': '\\perp', '′': "'", '″': "''", '−': '-', '✓': '\\checkmark',
  '∫': '\\int', '∑': '\\sum', '∂': '\\partial', '²': '^2', '³': '^3', '½': '\\frac{1}{2}', '¼': '\\frac{1}{4}', '¾': '\\frac{3}{4}',
};
const UNI_RE = new RegExp(`[${Object.keys(UNI_MATH).join('')}]`, 'g');

/** Convert label text to something LaTeX will compile, keeping $...$ maths as typed. */
export function labelToTikz(str) {
  const parts = String(str ?? '').split(/(?<!\\)\$/);
  return parts.map((part, i) => {
    if (i % 2 === 1) {
      return '$' + part.replace(/°/g, '^\\circ').replace(UNI_RE, (c) => `${UNI_MATH[c]} `).replace(/ +(?=[^a-zA-Z])/g, '') + '$';
    }
    // plain text: LaTeX commands pass through untouched; special characters are escaped
    let t = part.replace(/(?<!\\)([%&#_])/g, '\\$1').replace(/~/g, '\\textasciitilde{}')
      .replace(/\^(\{[^}]*\}|\S)/g, (m, g) => `\\textsuperscript{${g.replace(/^\{|\}$/g, '')}}`);
    t = t.replace(/°/g, '$^\\circ$').replace(UNI_RE, (c) => `$${UNI_MATH[c]}$`);
    return t;
  }).join('');
}
