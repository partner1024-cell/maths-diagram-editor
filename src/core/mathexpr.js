// Safe expression parser for function graphs (no eval).
// Supports: + - * / ^, brackets, implicit multiplication (2x, 3sin(x), (x+1)(x-2)),
// constants pi, e, functions sin cos tan asin acos atan sec csc cot sqrt cbrt abs ln log exp floor ceil sign.
// Usage: const f = compileExpr('x^2 - 2x - 3', { degrees: false }); f(3) -> 0

const FUNCS = {
  sin: 1, cos: 1, tan: 1, sec: 1, csc: 1, cosec: 1, cot: 1, asin: 1, acos: 1, atan: 1, arcsin: 1, arccos: 1, arctan: 1,
  sinh: 1, cosh: 1, tanh: 1, sqrt: 1, cbrt: 1, abs: 1, ln: 1, log: 1, exp: 1, floor: 1, ceil: 1, sign: 1,
};

function tokenize(src) {
  const s = src.replace(/\s+/g, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/π/g, 'pi').replace(/\*\*/g, '^');
  const out = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/[0-9.]/.test(c)) {
      let j = i; while (j < s.length && /[0-9.]/.test(s[j])) j++;
      if (s[j] === 'E' && /[-+0-9]/.test(s[j + 1] || '')) { j += 2; while (j < s.length && /[0-9]/.test(s[j])) j++; }
      out.push({ t: 'num', v: parseFloat(s.slice(i, j)) }); i = j; continue;
    }
    if (/[a-zA-Z]/.test(c)) {
      let j = i; while (j < s.length && /[a-zA-Z]/.test(s[j])) j++;
      let word = s.slice(i, j);
      // split words like "xsin" or "2pix" into known pieces
      while (word.length) {
        const fn = Object.keys(FUNCS).sort((a, b) => b.length - a.length).find((f) => word.startsWith(f));
        if (fn) { out.push({ t: 'fn', v: fn }); word = word.slice(fn.length); continue; }
        if (word.startsWith('pi')) { out.push({ t: 'num', v: Math.PI }); word = word.slice(2); continue; }
        if (word[0] === 'e') { out.push({ t: 'num', v: Math.E }); word = word.slice(1); continue; }
        if (word[0] === 'x' || word[0] === 't' || word[0] === 'X') { out.push({ t: 'var' }); word = word.slice(1); continue; }
        throw new Error(`Unknown name "${word}"`);
      }
      i = j; continue;
    }
    if ('+-*/^(),|'.includes(c)) { out.push({ t: c }); i++; continue; }
    if (c === '[' || c === '{') { out.push({ t: '(' }); i++; continue; }
    if (c === ']' || c === '}') { out.push({ t: ')' }); i++; continue; }
    throw new Error(`Unexpected "${c}"`);
  }
  // insert implicit multiplication
  const res = [];
  for (let k = 0; k < out.length; k++) {
    const a = res[res.length - 1], b = out[k];
    if (a && (a.t === 'num' || a.t === 'var' || a.t === ')') && (b.t === 'num' || b.t === 'var' || b.t === 'fn' || b.t === '(')) res.push({ t: '*' });
    res.push(b);
  }
  return res;
}

export function compileExpr(src, { degrees = false } = {}) {
  const toks = tokenize(String(src));
  let p = 0;
  const peek = () => toks[p];
  const eat = (t) => { if (!toks[p] || toks[p].t !== t) throw new Error(`Expected "${t}"`); return toks[p++]; };
  const k = degrees ? Math.PI / 180 : 1;
  const trig = {
    sin: (a) => (x) => Math.sin(a(x) * k), cos: (a) => (x) => Math.cos(a(x) * k), tan: (a) => (x) => Math.tan(a(x) * k),
    sec: (a) => (x) => 1 / Math.cos(a(x) * k), csc: (a) => (x) => 1 / Math.sin(a(x) * k), cot: (a) => (x) => 1 / Math.tan(a(x) * k),
    asin: (a) => (x) => Math.asin(a(x)) / k, acos: (a) => (x) => Math.acos(a(x)) / k, atan: (a) => (x) => Math.atan(a(x)) / k,
  };
  trig.cosec = trig.csc; trig.arcsin = trig.asin; trig.arccos = trig.acos; trig.arctan = trig.atan;
  const plain = { sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, ln: Math.log, log: Math.log10, exp: Math.exp, floor: Math.floor, ceil: Math.ceil, sign: Math.sign };

  function expr() {
    let a = term();
    while (peek() && (peek().t === '+' || peek().t === '-')) {
      const op = toks[p++].t, b = term(), l = a;
      a = op === '+' ? (x) => l(x) + b(x) : (x) => l(x) - b(x);
    }
    return a;
  }
  function term() {
    let a = unary();
    while (peek() && (peek().t === '*' || peek().t === '/')) {
      const op = toks[p++].t, b = unary(), l = a;
      a = op === '*' ? (x) => l(x) * b(x) : (x) => l(x) / b(x);
    }
    return a;
  }
  function unary() {
    if (peek() && peek().t === '-') { p++; const a = unary(); return (x) => -a(x); }
    if (peek() && peek().t === '+') { p++; return unary(); }
    return power();
  }
  function power() {
    const base = atom();
    if (peek() && peek().t === '^') {
      p++;
      const e = unary();
      return (x) => {
        const b = base(x), ex = e(x);
        // allow real cube roots of negatives, e.g. x^(1/3)
        if (b < 0 && !Number.isInteger(ex)) {
          const inv = 1 / ex;
          if (Number.isInteger(Math.round(inv)) && Math.abs(inv - Math.round(inv)) < 1e-9 && Math.round(inv) % 2) return -Math.pow(-b, ex);
        }
        return Math.pow(b, ex);
      };
    }
    return base;
  }
  function atom() {
    const t = peek();
    if (!t) throw new Error('Unexpected end of expression');
    if (t.t === 'num') { p++; const v = t.v; return () => v; }
    if (t.t === 'var') { p++; return (x) => x; }
    if (t.t === '(') { p++; const a = expr(); eat(')'); return a; }
    if (t.t === '|') { p++; const a = expr(); eat('|'); return (x) => Math.abs(a(x)); }
    if (t.t === 'fn') {
      p++;
      // allow sin^2(x)
      let pw = null;
      if (peek() && peek().t === '^') { p++; pw = atom(); }
      let arg;
      if (peek() && peek().t === '(') { p++; arg = expr(); eat(')'); } else arg = power();
      let f = trig[t.v] ? trig[t.v](arg) : ((fn) => (x) => fn(arg(x)))(plain[t.v]);
      if (pw) { const g = f; f = (x) => Math.pow(g(x), pw(x)); }
      return f;
    }
    throw new Error(`Unexpected "${t.t}"`);
  }
  const fn = expr();
  if (p < toks.length) throw new Error(`Unexpected "${toks[p].t}"`);
  return fn;
}

/** Returns a function or null (never throws) – handy for rendering. */
export function tryCompile(src, opts) {
  try { return compileExpr(src, opts); } catch { return null; }
}
