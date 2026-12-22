// SVG backend: draws primitives in world units (cm, y-up). The caller wraps the output in a
// group with transform "scale(s,-s)" so the preview is an exact, scalable mirror of the TikZ output.
import { PT, FONT_SIZES, labelToSVG, labelWidthEm, matrixSegments, matrixSize, matrixDelims } from './text.js';
const FONT_FAMILY = { serif: "'Latin Modern Roman','Times New Roman',serif", sans: "'Latin Modern Sans','Helvetica Neue',Arial,sans-serif", mono: "'Latin Modern Mono','Courier New',monospace" };
import { norm, sub, add, mul, perp, toRad } from './geom.js';

const f = (v) => +(+v).toFixed(4);
const op = (p) => (p.opacity != null && p.opacity < 1 ? ` opacity="${f(p.opacity)}"` : '');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export const DEFAULTS = { color: '#000000', lw: 0.8, dash: 'solid' };
/** Rendering context shared by both backends (set by the editor). */
export const RENDER_OPTS = { background: '#ffffff', font: 'serif' };

/** A label containing matrices: pieces of text and grids of entries with brackets, laid out in a row. */
function matrixTextSVG(p, segs, fs, a, ta, rot, tAttrs) {
  const items = segs.map((g) => (g.matrix ? { mx: g.matrix, ...matrixSize(g.matrix) } : { text: g.text, w: labelWidthEm(g.text), h: 1.15 }));
  const pad = p.bg || p.border ? (p.pad ?? 2.5) * PT : 0.05 * fs;
  const W = items.reduce((s2, it) => s2 + it.w, 0) * fs + 2 * pad, H = Math.max(...items.map((it) => it.h)) * fs + 2 * pad;
  const left = ta === 'start' ? 0 : ta === 'middle' ? -W / 2 : -W;
  const top = a.includes('north') ? 0 : a.includes('south') ? -H : -H / 2;
  const cy = top + H / 2; // centre line (SVG y grows downwards inside the flipped group)
  const col = p.color ?? '#000000', sw = f(0.5 * PT);
  let x = left + pad, body = '';
  if (p.bg || p.border) body += `<rect x="${f(left)}" y="${f(top)}" width="${f(W)}" height="${f(H)}" fill="${p.bg || 'none'}" stroke="${p.border || 'none'}" stroke-width="${f(0.6 * PT)}"/>`;
  for (const it of items) {
    if (it.text != null) {
      body += `<text x="${f(x)}" y="${f(cy + fs * 0.33)}" ${tAttrs}>${labelToSVG(it.text, fs)}</text>`;
    } else {
      const mh = it.h * fs, y0 = cy - mh / 2, y1 = cy + mh / 2;
      const [Ld, Rd] = matrixDelims(it.mx);
      const xl = x + 0.1 * fs, xr = x + (it.w - it.pw) * fs - 0.1 * fs;
      const stroke = `fill="none" stroke="${col}" stroke-width="${sw}"`;
      // dir = 1: left bracket (opens to the right); -1: right bracket
      const bracket = (ch, xb, dir, bw) => {
        if (ch === '(' || ch === ')') return `<path d="M${f(xb + dir * bw * 0.55)} ${f(y0)}Q${f(xb - dir * bw * 0.25)} ${f(cy)} ${f(xb + dir * bw * 0.55)} ${f(y1)}" ${stroke}/>`;
        if (ch === '[' || ch === ']') return `<path d="M${f(xb + dir * bw * 0.6)} ${f(y0)}H${f(xb + dir * bw * 0.15)}V${f(y1)}H${f(xb + dir * bw * 0.6)}" ${stroke}/>`;
        if (ch === '|') return `<path d="M${f(xb + dir * bw * 0.3)} ${f(y0)}V${f(y1)}" ${stroke}/>`;
        if (ch === '‖') return `<path d="M${f(xb + dir * bw * 0.2)} ${f(y0)}V${f(y1)}M${f(xb + dir * bw * 0.45)} ${f(y0)}V${f(y1)}" ${stroke}/>`;
        if (ch === '{' || ch === '}') return `<path d="M${f(xb + dir * bw * 0.6)} ${f(y0)}Q${f(xb + dir * bw * 0.2)} ${f(y0)} ${f(xb + dir * bw * 0.3)} ${f(cy - mh * 0.25)}T${f(xb)} ${f(cy)}M${f(xb + dir * bw * 0.6)} ${f(y1)}Q${f(xb + dir * bw * 0.2)} ${f(y1)} ${f(xb + dir * bw * 0.3)} ${f(cy + mh * 0.25)}T${f(xb)} ${f(cy)}" ${stroke}/>`;
        return '';
      };
      body += bracket(Ld, xl, 1, it.brL * fs) + bracket(Rd, xr, -1, it.brR * fs);
      let cx = xl + it.brL * fs;
      it.colW.forEach((cw, j) => {
        it.mx.rows.forEach((r, i) => {
          const t = r[j] ?? '';
          if (t) body += `<text x="${f(cx + (cw * fs) / 2)}" y="${f(y0 + (0.05 + 1.2 * i + 0.6) * fs + fs * 0.33)}" text-anchor="middle" ${tAttrs}>${labelToSVG(`$${t}$`, fs)}</text>`;
        });
        cx += (cw + 0.8) * fs;
      });
      // a power such as ^2 or ^{-1} sits at the top right of the bracket
      if (it.mx.power) body += `<text x="${f(xr + 0.12 * fs)}" y="${f(y0 + fs * 0.55)}" ${tAttrs.replace(/font-size="[^"]*"/, `font-size="${f(fs * 0.7)}"`)}>${labelToSVG(`$${it.mx.power}$`, fs * 0.7)}</text>`;
    }
    x += it.w * fs;
  }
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
      const tAttrs = `font-size="${f(fs)}" fill="${p.color ?? '#000000'}"${p.bold ? ' font-weight="bold"' : ''}${p.italic ? ' font-style="italic"' : ''}${fam}`;
      const segs = matrixSegments(p.text);
      if (segs) {
        m = matrixTextSVG(p, segs, fs, a, ta, rot, tAttrs);
      } else if (p.bg || p.border) {
        // text in a box: estimate the box from the label width (TikZ measures it exactly)
        const pad = (p.pad ?? 2.5) * PT, w = labelWidthEm(p.text) * fs + 2 * pad, h = fs * 1.15 + 2 * pad;
        const left = ta === 'start' ? 0 : ta === 'middle' ? -w / 2 : -w;
        const top = a.includes('north') ? 0 : a.includes('south') ? -h : -h / 2;
        m = `<g transform="translate(${f(p.p[0])} ${f(p.p[1])}) scale(1 -1)${rot}"><rect x="${f(left)}" y="${f(top)}" width="${f(w)}" height="${f(h)}" fill="${p.bg || 'none'}" stroke="${p.border || 'none'}" stroke-width="${f(0.6 * PT)}"/>`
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
      const segs = matrixSegments(p.text);
      const w = segs ? labelWidthEm(p.text) * fs + fs * 0.3 : String(p.text).replace(/\$|\\[a-z]+|[{}^_]/g, '').length * fs * 0.5 + fs * 0.3;
      const hh = segs ? Math.max(1.1, ...segs.filter((g) => g.matrix).map((g) => matrixSize(g.matrix).h)) * fs : fs * 1.1;
      const a = p.anchor || 'center';
      const xL = a.includes('west') ? 0 : a.includes('east') ? -w : -w / 2;
      const yB = a.includes('north') ? -hh : a.includes('south') ? 0 : -hh / 2;
      inc(p.p[0] + xL, p.p[1] + yB); inc(p.p[0] + xL + w, p.p[1] + yB + hh);
    } else if (p.k === 'region') { inc(p.box[0], p.box[1]); inc(p.box[2], p.box[3]); }
  }
  return b;
}
