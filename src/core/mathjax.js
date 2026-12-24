// Real LaTeX rendering for labels, using MathJax's SVG output.
// A label is ordinary text with maths between $...$ (e.g. "Area = $\pi r^2$ cm²").
// The whole label is turned into one TeX expression (text parts become \text{...}) and drawn
// by MathJax, so fractions, roots, matrices etc. look as they will in the LaTeX output.
// Results are cached, so each different label is only converted once.

import { mathjax } from 'mathjax-full/js/mathjax.js';
import { TeX } from 'mathjax-full/js/input/tex.js';
import { SVG } from 'mathjax-full/js/output/svg.js';
import { liteAdaptor } from 'mathjax-full/js/adaptors/liteAdaptor.js';
import { RegisterHTMLHandler } from 'mathjax-full/js/handlers/html.js';
import 'mathjax-full/js/input/tex/base/BaseConfiguration.js';
import 'mathjax-full/js/input/tex/ams/AmsConfiguration.js';
import 'mathjax-full/js/input/tex/boldsymbol/BoldsymbolConfiguration.js';
import 'mathjax-full/js/input/tex/cancel/CancelConfiguration.js';
import 'mathjax-full/js/input/tex/color/ColorConfiguration.js';
import 'mathjax-full/js/input/tex/textmacros/TextMacrosConfiguration.js';
import 'mathjax-full/js/input/tex/mathtools/MathtoolsConfiguration.js';
import 'mathjax-full/js/input/tex/noundefined/NoUndefinedConfiguration.js';

let doc = null, adaptor = null;
function init() {
  if (doc) return;
  adaptor = liteAdaptor();
  RegisterHTMLHandler(adaptor);
  doc = mathjax.document('', {
    InputJax: new TeX({ packages: ['base', 'ams', 'boldsymbol', 'cancel', 'color', 'textmacros', 'mathtools', 'noundefined'] }),
    OutputJax: new SVG({ fontCache: 'none' }),
  });
}

/** Does a label contain maths ($...$)? */
export const hasMath = (s) => /(^|[^\\])\$/.test(String(s ?? ''));
/** Formatting inside ordinary text: \textbf{…}, \textit{…}, \underline{…}, \textcolor[HTML]{RRGGBB}{…} */
const FMT_RE = /\\(textbf|textit|underline|textcolor)\b/;
/** Does a label need TeX to draw it (maths or formatted text)? */
export const needsTeX = (s) => hasMath(s) || FMT_RE.test(String(s ?? ''));

const UNESC = { '\\$': '$', '\\%': '%', '\\&': '&', '\\#': '#', '\\_': '_', '\\{': '{', '\\}': '}' };
/**
 * Ordinary text (no maths) as runs of characters with their formatting:
 * [{ s, b, i, u, c }] – bold, italic, underline, colour ('#rrggbb').
 */
export function parseRuns(text) {
  const out = [], src = String(text ?? '');
  let pos = 0;
  const push = (s, st) => { if (!s) return; const last = out[out.length - 1]; if (last && last.b === st.b && last.i === st.i && last.u === st.u && last.c === st.c) last.s += s; else out.push({ s, ...st }); };
  const group = (st) => { // read {...} at pos, with style st
    pos++; // skip {
    walk(st, true);
  };
  function walk(st, inGroup) {
    let buf = '';
    while (pos < src.length) {
      const ch = src[pos];
      if (inGroup && ch === '}') { push(buf, st); pos++; return; }
      if (ch === '\\') {
        const two = src.slice(pos, pos + 2);
        if (UNESC[two]) { buf += UNESC[two]; pos += 2; continue; }
        const m = /^\\(textbf|textit|underline|textcolor)(?:\[HTML\]\{([0-9a-fA-F]{6})\})?\s*\{/.exec(src.slice(pos));
        if (m) {
          push(buf, st); buf = '';
          const ns = { ...st };
          if (m[1] === 'textbf') ns.b = true; else if (m[1] === 'textit') ns.i = true; else if (m[1] === 'underline') ns.u = true; else ns.c = `#${(m[2] || '000000').toLowerCase()}`;
          pos += m[0].length - 1;
          group(ns);
          continue;
        }
      }
      buf += ch; pos++;
    }
    push(buf, st);
  }
  walk({ b: false, i: false, u: false, c: null }, false);
  return out;
}
/** Runs back to label text (the reverse of parseRuns). */
export function runsToText(runs) {
  return runs.map((r) => {
    let t = r.s.replace(/[{}]/g, (c) => `\\${c}`);
    if (r.i) t = `\\textit{${t}}`;
    if (r.b) t = `\\textbf{${t}}`;
    if (r.u) t = `\\underline{${t}}`;
    if (r.c) t = `\\textcolor[HTML]{${r.c.replace('#', '').toUpperCase()}}{${t}}`;
    return t;
  }).join('');
}

/** Split a label into text and maths pieces: [{ math: false, s }, { math: true, s, display }] */
export function splitLabel(str) {
  const s = String(str ?? ''), out = [];
  let cur = '', math = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\' && s[i + 1] === '$') { cur += math ? '\\$' : '$'; i++; continue; }
    if (c === '$') {
      if (cur || math) out.push(math ? mathPart(cur) : { math: false, s: cur });
      cur = ''; math = !math; continue;
    }
    cur += c;
  }
  if (cur) out.push(math ? mathPart(cur) : { math: false, s: cur });
  return out;
}
function mathPart(s) {
  const m = /^\s*\\displaystyle\s*/.exec(s);
  return m ? { math: true, s: s.slice(m[0].length), display: true } : { math: true, s, display: false };
}
/** The reverse of splitLabel. */
export function joinLabel(parts) {
  // two equations side by side would give "$a$$b$" (which LaTeX reads as display maths): join them into one
  const merged = [];
  for (const p of parts) {
    const last = merged[merged.length - 1];
    if (p.math && last?.math && !!p.display === !!last.display) last.s = `${last.s}\\ ${p.s}`;
    else merged.push({ ...p });
  }
  return merged.map((p) => (p.math ? `$${p.display ? '\\displaystyle ' : ''}${p.s}$` : String(p.s).replace(/\$/g, '\\$'))).join('');
}

const TEXT_ESC = { '\\': '\\textbackslash{}', '{': '\\{', '}': '\\}', '#': '\\#', '%': '\\%', '&': '\\&', '_': '\\_', '^': '\\^{}', '~': '\\~{}', $: '\\$' };
/** The whole label as one TeX expression. style: { bold, italic, font: 'serif' | 'sans' | 'mono' } */
export function labelToTeX(label, style = {}) {
  // each run of formatted text becomes \text{…} with its bold / italic, under \underline / \textcolor
  const wrapRun = (r) => {
    let x = r.s.replace(/\n/g, ' ').replace(/[\\{}#%&_^~$]/g, (c) => TEXT_ESC[c]);
    if (style.font === 'sans') x = `\\textsf{${x}}`;
    else if (style.font === 'mono') x = `\\texttt{${x}}`;
    if (style.italic || r.i) x = `\\textit{${x}}`;
    if (style.bold || r.b) x = `\\textbf{${x}}`;
    x = `\\text{${x}}`;
    if (r.u || style.underline) x = `\\underline{${x}}`;
    if (r.c) x = `\\textcolor{${r.c}}{${x}}`;
    return x;
  };
  const wrapText = (t) => parseRuns(t).map(wrapRun).join('');
  return splitLabel(label).map((p) => (p.math ? (style.underline ? `\\underline{${p.display ? '\\displaystyle ' : ''}${p.s}}` : `{${p.display ? '\\displaystyle ' : ''}${p.s}}`) : wrapText(p.s))).join('');
}

const cache = new Map();
/**
 * Render TeX with MathJax. Returns { inner, vb: [x, y, w, h], svg } where vb is in 1/1000 em
 * (baseline at y = 0, so -vb[1] is the height above the baseline), inner is the SVG content
 * for that viewBox and svg is a complete <svg> element sized in ex (for HTML).
 */
export function texToSVG(tex) {
  if (cache.has(tex)) return cache.get(tex);
  let res = null;
  try {
    init();
    const node = doc.convert(tex, { display: false, em: 16, ex: 8, containerWidth: 80 * 16 });
    const svg = adaptor.innerHTML(node);
    const vb = /viewBox="([^"]+)"/.exec(svg)[1].split(/\s+/).map(Number);
    const inner = svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
    res = { inner, vb, svg, error: /data-mml-node="merror"/.test(svg) };
  } catch (e) {
    res = null;
  }
  if (cache.size > 3000) cache.clear();
  cache.set(tex, res);
  return res;
}

/** Render a label (text with $maths$). */
export function labelSVG(label, style = {}) { return texToSVG(labelToTeX(label, style)); }

/** Size of a label in em: { w, h } (h = total height, ascent + depth), or null if it has no maths. */
export function measureLabel(label, style = {}) {
  if (!needsTeX(label)) return null;
  const r = labelSVG(label, style);
  return r ? { w: r.vb[2] / 1000, h: r.vb[3] / 1000 } : null;
}

/** Does a label need laying out over several lines? */
export const isMultiline = (label, width) => !!width || String(label ?? '').includes('\n');

const layoutCache = new Map();
/**
 * Lay a label out over lines: at each new line ('\n') and, given a width in em, wrapping between words
 * (an equation is never split). Sizes in em, like LaTeX's text width / align options.
 * Returns { lines: [{ r, w, y }], W, H } – y is each line's baseline from the top.
 */
export function layoutLabel(label, style = {}, widthEm = null) {
  const key = JSON.stringify([label, style, widthEm && +widthEm.toFixed(3)]);
  if (layoutCache.has(key)) return layoutCache.get(key);
  const tokW = (s) => { const r = labelSVG(s, style); return r ? r.vb[2] / 1000 : s.length * 0.5; };
  const SPACE = 0.333;
  const lines = [];
  for (const para of String(label ?? '').split('\n')) {
    if (!widthEm) { lines.push(para); continue; }
    const toks = [];
    for (const part of splitLabel(para)) {
      if (part.math) toks.push({ s: joinLabel([part]), space: false });
      else part.s.split(/( +)/).forEach((t) => { if (t) toks.push({ s: t.replace(/\$/g, '\\$'), space: /^ +$/.test(t) }); });
    }
    let cur = '', curW = 0, any = false;
    for (const t of toks) {
      if (t.space) { if (any) { cur += ' '; curW += SPACE; } continue; }
      const w = tokW(t.s);
      if (any && curW + w > widthEm + 1e-6) { lines.push(cur.trimEnd()); cur = ''; curW = 0; any = false; }
      cur += t.s; curW += w; any = true;
    }
    lines.push(cur.trimEnd());
  }
  const out = [];
  let y = 0, prevD = 0, W = 0;
  lines.forEach((ln, i) => {
    const r = ln.trim() ? labelSVG(ln, style) : null;
    const a = Math.max(0.75, r ? -r.vb[1] / 1000 : 0), d = Math.max(0.25, r ? (r.vb[3] + r.vb[1]) / 1000 : 0), w = r ? r.vb[2] / 1000 : 0;
    y = i === 0 ? a : y + Math.max(1.2, prevD + a + 0.15);
    prevD = d; W = Math.max(W, w);
    out.push({ r, w, y });
  });
  const res = { lines: out, W: widthEm || W, H: y + prevD };
  if (layoutCache.size > 1000) layoutCache.clear();
  layoutCache.set(key, res);
  return res;
}

/** An inline <svg> of some maths for HTML (equation chips in text boxes). */
export function mathHTML(tex, display = false) {
  const r = texToSVG(display ? `\\displaystyle ${tex}` : tex);
  return r ? r.svg : `<span class="rt-err">${String(tex).replace(/</g, '&lt;')}</span>`;
}
