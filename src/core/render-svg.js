// SVG backend: draws primitives in world units (cm, y-up). The caller wraps the output in a
// group with transform "scale(s,-s)" so the preview is an exact, scalable mirror of the TikZ output.
import { PT, FONT_SIZES, labelToSVG, labelWidthEm } from './text.js';
import { needsTeX, labelSVG, measureLabel, isMultiline, layoutLabel } from './mathjax.js';
const FONT_FAMILY = { serif: "'Latin Modern Roman','Times New Roman',serif", sans: "'Latin Modern Sans','Helvetica Neue',Arial,sans-serif", mono: "'Latin Modern Mono','Courier New',monospace" };
import { norm, sub, add, mul, perp, toRad } from './geom.js';

const f = (v) => +(+v).toFixed(4);
const op = (p) => (p.opacity != null && p.opacity < 1 ? ` opacity="${f(p.opacity)}"` : '');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export const DEFAULTS = { color: '#000000', lw: 0.8, dash: 'solid' };
/** Rendering context shared by both backends (set by the editor). */
export const RENDER_OPTS = { background: '#ffffff', font: 'serif' };

/** A text box over several lines (new lines and/or word wrap at a width), each line drawn by MathJax. */
function multilineSVG(p, L, fs, a, ta, rot, color) {
  const boxed = p.bg || p.border, pad = (boxed ? p.pad ?? 2.5 : 1) * PT;
  const W = L.W * fs + 2 * pad, H = L.H * fs + 2 * pad;
  const left = ta === 'start' ? 0 : ta === 'middle' ? -W / 2 : -W;
  const top = a.includes('north') ? 0 : a.includes('south') ? -H : -H / 2;
  const k = fs / 1000, align = p.align || (p.width ? 'left' : 'center');
  let body = boxed ? `<rect x="${f(left)}" y="${f(top)}" width="${f(W)}" height="${f(H)}" fill="${p.bg || 'none'}" stroke="${p.border || 'none'}" stroke-width="${f((p.borderW ?? 0.6) * PT)}"/>` : '';
  for (const ln of L.lines) {
    if (!ln.r) continue;
    const dx = align === 'left' ? 0 : align === 'right' ? (L.W - ln.w) * fs : ((L.W - ln.w) * fs) / 2;
    body += `<g transform="translate(${f(left + pad + dx)} ${f(top + pad + ln.y * fs)}) scale(${k.toPrecision(5)}) translate(${f(-ln.r.vb[0])} 0)" style="color:${color}"${p.textOpacity != null && p.textOpacity < 1 ? ` opacity="${f(p.textOpacity)}"` : ''}>${ln.r.inner}</g>`;
  }
  return `<g transform="translate(${f(p.p[0])} ${f(p.p[1])}) scale(1 -1)${rot}">${body}</g>`;
}

/** A label with maths, drawn by MathJax (exactly as LaTeX will set it), optionally in a box. */
function mathTextSVG(p, mj, fs, a, ta, rot, color) {
  const k = fs / 1000, w = mj.vb[2] * k, h = mj.vb[3] * k;
  const boxed = p.bg || p.border, pad = boxed ? (p.pad ?? 2.5) * PT : 0;
  const W = w + 2 * pad, H = h + 2 * pad;
  const left = ta === 'start' ? 0 : ta === 'middle' ? -W / 2 : -W;
  const top = a.includes('north') ? 0 : a.includes('south') ? -H : -H / 2;
  let body = boxed ? `<rect x="${f(left)}" y="${f(top)}" width="${f(W)}" height="${f(H)}" fill="${p.bg || 'none'}" stroke="${p.border || 'none'}" stroke-width="${f((p.borderW ?? 0.6) * PT)}"/>` : '';
  body += `<g transform="translate(${f(left + pad)} ${f(top + pad)}) scale(${k.toPrecision(5)}) translate(${f(-mj.vb[0])} ${f(-mj.vb[1])})" style="color:${color}"${p.textOpacity != null && p.textOpacity < 1 ? ` opacity="${f(p.textOpacity)}"` : ''}>${mj.inner}</g>`;
  return `<g transform="translate(${f(p.p[0])} ${f(p.p[1])}) scale(1 -1)${rot}">${body}</g>`;
}

function strokeAttrs(p) {
  const color = p.color === undefined ? DEFAULTS.color : p.color;
  const lw = (p.lw ?? DEFAULTS.lw) * PT;
  if (!color || color === 'none' || lw <= 0) return 'stroke="none"';
  let a = `stroke="${color}" stroke-width="${f(lw)}"`;
  if (p.dash === 'dashed') a += ` stroke-dasharray="${f(3 * PT)} ${f(3 * PT)}"`;
  else if (p.dash === 'dotted') a += ` stroke-dasharray="${f(0.0001)} ${f(2 * PT + lw)}"`;
  else if (p.dash === 'densely dashed') a += ` stroke-dasharray="${f(3 * PT)} ${f(2 * PT)}"`;
  if (p.drawOpacity != null && p.drawOpacity < 1) a += ` stroke-opacity="${f(p.drawOpacity)}"`;
  return a;
}
function fillAttrs(p) {
  if (!p.fill || p.fill === 'none') return 'fill="none"';
  const op = p.fillOpacity ?? 1;
  return `fill="${p.fill}"${op < 1 ? ` fill-opacity="${op}"` : ''}`;
}

// Arrow head similar in proportion to TikZ "stealth"
function arrowHead(tip, from, p) {
  const lw = (p.lw ?? DEFAULTS.lw);
  const L = (3 + 2.2 * lw) * PT * (p.arrowSize ?? 1), W = L * 0.75;
  const d = norm(sub(tip, from)), n = perp(d);
  const back = sub(tip, mul(d, L));
  const a = add(back, mul(n, W / 2)), b = add(back, mul(n, -W / 2)), inset = sub(tip, mul(d, L * 0.7));
  return { d: `M${f(tip[0])} ${f(tip[1])}L${f(a[0])} ${f(a[1])}L${f(inset[0])} ${f(inset[1])}L${f(b[0])} ${f(b[1])}Z`, shorten: L * 0.6 };
}

function pathD(pts, closed) {
  return pts.map((p, i) => `${i ? 'L' : 'M'}${f(p[0])} ${f(p[1])}`).join('') + (closed ? 'Z' : '');
}

function arcD(p) {
  const { c, rx, ry = rx, a0, a1 } = p;
  const sweep = a1 - a0;
  if (Math.abs(sweep) >= 359.999) {
    return `M${f(c[0] + rx)} ${f(c[1])}A${f(rx)} ${f(ry)} 0 1 1 ${f(c[0] - rx)} ${f(c[1])}A${f(rx)} ${f(ry)} 0 1 1 ${f(c[0] + rx)} ${f(c[1])}`;
  }
  // SVG arcs: break into <=90° chunks for robustness (start point first)
  const pt = (a) => [c[0] + rx * Math.cos(toRad(a)), c[1] + ry * Math.sin(toRad(a))];
  const s = pt(a0);
  let d = p.pie ? `M${f(c[0])} ${f(c[1])}L${f(s[0])} ${f(s[1])}` : `M${f(s[0])} ${f(s[1])}`;
  const n = Math.max(1, Math.ceil(Math.abs(sweep) / 90));
  for (let i = 1; i <= n; i++) {
    const e = pt(a0 + (sweep * i) / n);
    d += `A${f(rx)} ${f(ry)} 0 0 ${sweep > 0 ? 1 : 0} ${f(e[0])} ${f(e[1])}`;
  }
  if (p.pie) d += 'Z';
  return d;
}

let clipCounter = 0;

/**
 * Render a primitive list to SVG markup.
 * opts.hitWidth: if set, adds invisible fat strokes so thin lines are easy to click (world units).
 */
export function primsToSVG(prims, opts = {}) {
  let out = '';
  const hw = opts.hitWidth;
  const hit = (d) => (hw ? `<path d="${d}" fill="none" stroke="transparent" stroke-width="${f(hw)}" class="hit"/>` : '');
  for (const p of prims) {
    let m = '';
    if (p.k === 'hit') {
      if (!hw) continue;
      if (p.p) m = `<circle cx="${f(p.p[0])}" cy="${f(p.p[1])}" r="${f(Math.max(p.r ?? 0, hw * 0.6))}" fill="transparent" class="hit"/>`;
      else if (p.pts) m = `<path d="${pathD(p.pts, p.closed)}" fill="${p.area ? 'transparent' : 'none'}" stroke="transparent" stroke-width="${f(hw)}" class="hit"/>`;
    } else if (p.k === 'path') {
      if (!p.pts || p.pts.length < 2) continue;
      let pts = p.pts.slice();
      let heads = '';
      const lineCol = p.color === undefined ? DEFAULTS.color : p.color;
      if (!p.closed && (p.arrow === 'end' || p.arrow === 'both')) {
        const h = arrowHead(pts[pts.length - 1], pts[pts.length - 2], p);
        heads += `<path d="${h.d}" fill="${lineCol}" stroke="none"/>`;
        pts[pts.length - 1] = add(pts[pts.length - 1], mul(norm(sub(pts[pts.length - 2], pts[pts.length - 1])), h.shorten));
      }
      if (!p.closed && (p.arrow === 'start' || p.arrow === 'both')) {
        const h = arrowHead(pts[0], pts[1], p);
        heads += `<path d="${h.d}" fill="${lineCol}" stroke="none"/>`;
        pts[0] = add(pts[0], mul(norm(sub(pts[1], pts[0])), h.shorten));
      }
      const d = pathD(pts, p.closed);
      if (p.fill && p.fill !== 'none' && !p.closed) {
        m += `<path d="${pathD(p.pts, true)}" ${fillAttrs(p)} stroke="none"/>`;
        m += `<path d="${d}" fill="none" ${strokeAttrs(p)}/>`;
      } else m += `<path d="${d}" ${fillAttrs(p)} ${strokeAttrs(p)}/>`;
      m += heads + hit(d);
    } else if (p.k === 'arc') {
      const d = arcD(p);
      m = `<path d="${d}" ${fillAttrs(p)} ${strokeAttrs(p)}/>` + hit(d);
    } else if (p.k === 'ellipse') {
      const e = `cx="${f(p.c[0])}" cy="${f(p.c[1])}" rx="${f(p.rx)}" ry="${f(p.ry ?? p.rx)}"`;
      m = `<ellipse ${e} ${fillAttrs(p)} ${strokeAttrs(p)}/>`;
      if (hw) m += `<ellipse ${e} fill="none" stroke="transparent" stroke-width="${f(hw)}" class="hit"/>`;
    } else if (p.k === 'dot') {
      const r = (p.r ?? 2) * PT;
      const col = p.color ?? '#000000';
      m = p.open
        ? `<circle cx="${f(p.p[0])}" cy="${f(p.p[1])}" r="${f(r)}" fill="${RENDER_OPTS.background}" stroke="${col}" stroke-width="${f(0.8 * PT)}"/>`
        : `<circle cx="${f(p.p[0])}" cy="${f(p.p[1])}" r="${f(r)}" fill="${col}"/>`;
      if (hw) m += `<circle cx="${f(p.p[0])}" cy="${f(p.p[1])}" r="${f(Math.max(r, hw / 2))}" fill="transparent" class="hit"/>`;
    } else if (p.k === 'text') {
      if (p.text == null || p.text === '') continue;
      const fs = (FONT_SIZES[p.size] ?? 10) * PT;
      const a = p.anchor || 'center';
      const ta = a.includes('west') ? 'start' : a.includes('east') ? 'end' : 'middle';
      // emulate TikZ anchors: north = top of box at point, south = bottom of box at point
      const dy = a.includes('north') ? fs * 0.75 : a.includes('south') ? -fs * 0.25 : fs * 0.33;
      const dx = a.includes('west') ? PT : a.includes('east') ? -PT : 0;
      const rot = p.rotate ? ` rotate(${-p.rotate})` : '';
      const fontKey = p.font || RENDER_OPTS.font;
      const fam = fontKey !== 'serif' && FONT_FAMILY[fontKey] ? ` font-family="${FONT_FAMILY[fontKey]}"` : '';
      const tAttrs = `font-size="${f(fs)}" fill="${p.color ?? '#000000'}"${p.bold ? ' font-weight="bold"' : ''}${p.italic ? ' font-style="italic"' : ''}${p.underline ? ' text-decoration="underline"' : ''}${p.textOpacity != null && p.textOpacity < 1 ? ` fill-opacity="${f(p.textOpacity)}"` : ''}${fam}`;
      const style = { bold: p.bold, italic: p.italic, underline: p.underline, font: fontKey };
      const mj = !isMultiline(p.text, p.width) && needsTeX(p.text) ? labelSVG(p.text, style) : null;
      if (isMultiline(p.text, p.width)) {
        m = multilineSVG(p, layoutLabel(p.text, style, p.width ? p.width / fs : null), fs, a, ta, rot, p.color ?? '#000000');
      } else if (mj) {
        m = mathTextSVG(p, mj, fs, a, ta, rot, p.color ?? '#000000');
      } else if (p.bg || p.border) {
        // text in a box: estimate the box from the label width (TikZ measures it exactly)
        const pad = (p.pad ?? 2.5) * PT, w = labelWidthEm(p.text) * fs + 2 * pad, h = fs * 1.15 + 2 * pad;
        const left = ta === 'start' ? 0 : ta === 'middle' ? -w / 2 : -w;
        const top = a.includes('north') ? 0 : a.includes('south') ? -h : -h / 2;
        m = `<g transform="translate(${f(p.p[0])} ${f(p.p[1])}) scale(1 -1)${rot}"><rect x="${f(left)}" y="${f(top)}" width="${f(w)}" height="${f(h)}" fill="${p.bg || 'none'}" stroke="${p.border || 'none'}" stroke-width="${f((p.borderW ?? 0.6) * PT)}"/>`
          + `<text x="${f(left + w / 2)}" y="${f(top + pad + fs * 0.82)}" text-anchor="middle" ${tAttrs}>${labelToSVG(p.text, fs)}</text></g>`;
      } else {
        m = `<text transform="translate(${f(p.p[0])} ${f(p.p[1])}) scale(1 -1)${rot}" x="${f(dx)}" y="${f(dy)}" text-anchor="${ta}" ${tAttrs}>${labelToSVG(p.text, fs)}</text>`;
      }
    } else if (p.k === 'region') {
      // fill a box, clipped to the inside of `incl` circles and outside of `excl` circles
      const [x0, y0, x1, y1] = p.box;
      const box = `M${f(x0)} ${f(y0)}H${f(x1)}V${f(y1)}H${f(x0)}Z`;
      const circ = (c) => `M${f(c.c[0] + c.r)} ${f(c.c[1])}A${f(c.r)} ${f(c.r)} 0 1 1 ${f(c.c[0] - c.r)} ${f(c.c[1])}A${f(c.r)} ${f(c.r)} 0 1 1 ${f(c.c[0] + c.r)} ${f(c.c[1])}Z`;
      let defs = '', open = '', close = '';
      for (const c of p.incl || []) {
        const id = `rc${++clipCounter}`;
        defs += `<clipPath id="${id}"><path d="${circ(c)}"/></clipPath>`;
        open += `<g clip-path="url(#${id})">`; close += '</g>';
      }
      for (const c of p.excl || []) {
        const id = `rc${++clipCounter}`;
        defs += `<clipPath id="${id}"><path clip-rule="evenodd" d="${box}${circ(c)}"/></clipPath>`;
        open += `<g clip-path="url(#${id})">`; close += '</g>';
      }
      m = `<defs>${defs}</defs>${open}<path d="${box}" ${fillAttrs(p)} stroke="none"/>${close}`;
    }
    if (!m) continue;
    // on the canvas, the whole box around a piece of text can be clicked (not just the letters)
    if (hw && p.k === 'text') {
      const [x0, y0, x1, y1] = primsBBox([p]);
      if (isFinite(x0)) { const e = hw * 0.25; m = `<rect x="${f(x0 - e)}" y="${f(y0 - e)}" width="${f(x1 - x0 + 2 * e)}" height="${f(y1 - y0 + 2 * e)}" fill="transparent" stroke="none" class="hit"/>` + m; }
    }
    const o = op(p);
    if (opts.parts && p.part) out += `<g data-part="${esc(p.part)}"${o}>${m}</g>`;
    else out += o ? `<g${o}>${m}</g>` : m;
  }
  return out;
}

// ---------- bounding boxes ----------
export function primsBBox(prims) {
  let b = [Infinity, Infinity, -Infinity, -Infinity];
  const inc = (x, y) => { b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)]; };
  for (const p of prims) {
    if (p.k === 'hit') continue;
    if (p.k === 'path') p.pts.forEach((q) => inc(q[0], q[1]));
    else if (p.k === 'ellipse') { inc(p.c[0] - p.rx, p.c[1] - (p.ry ?? p.rx)); inc(p.c[0] + p.rx, p.c[1] + (p.ry ?? p.rx)); }
    else if (p.k === 'arc') {
      const ry = p.ry ?? p.rx;
      for (let i = 0; i <= 24; i++) { const a = toRad(p.a0 + ((p.a1 - p.a0) * i) / 24); inc(p.c[0] + p.rx * Math.cos(a), p.c[1] + ry * Math.sin(a)); }
      if (p.pie) inc(p.c[0], p.c[1]);
    } else if (p.k === 'dot') { const r = (p.r ?? 2) * PT; inc(p.p[0] - r, p.p[1] - r); inc(p.p[0] + r, p.p[1] + r); }
    else if (p.k === 'text' && p.text) {
      const fs = (FONT_SIZES[p.size] ?? 10) * PT;
      const ml = isMultiline(p.text, p.width) ? layoutLabel(p.text, { bold: p.bold, italic: p.italic, font: p.font }, p.width ? p.width / fs : null) : null;
      const mm = ml ? { w: ml.W, h: ml.H } : measureLabel(p.text);
      const w = mm ? mm.w * fs + fs * 0.2 : String(p.text).replace(/\$|\\[a-z]+|[{}^_]/g, '').length * fs * 0.5 + fs * 0.3;
      const hh = mm ? mm.h * fs + fs * 0.1 : fs * 1.1;
      const a = p.anchor || 'center';
      const xL = a.includes('west') ? 0 : a.includes('east') ? -w : -w / 2;
      const yB = a.includes('north') ? -hh : a.includes('south') ? 0 : -hh / 2;
      inc(p.p[0] + xL, p.p[1] + yB); inc(p.p[0] + xL + w, p.p[1] + yB + hh);
    } else if (p.k === 'region') { inc(p.box[0], p.box[1]); inc(p.box[2], p.box[3]); }
  }
  return b;
}
