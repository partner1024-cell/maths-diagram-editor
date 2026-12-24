// TikZ backend: turns the same primitive list used by the SVG preview into TikZ code.
import { labelToTikz, FONT_SIZES } from './text.js';
import { DEFAULTS, primsBBox, RENDER_OPTS } from './render-svg.js';

const n = (v) => { const r = Math.round(v * 1000) / 1000; return (Object.is(r, -0) ? 0 : r).toString(); };
const P = (p) => `(${n(p[0])},${n(p[1])})`;

const NAMED = { '#000000': 'black', '#ffffff': 'white', '#ff0000': 'red', '#0000ff': 'blue', '#00ff00': 'green' };

class ColorTable {
  constructor() { this.map = new Map(); }
  name(hex) {
    if (!hex || hex === 'none') return null;
    hex = hex.toLowerCase();
    if (NAMED[hex]) return NAMED[hex];
    if (!this.map.has(hex)) this.map.set(hex, `c${hex.slice(1).toUpperCase()}`);
    return this.map.get(hex);
  }
  defs() { return [...this.map].map(([hex, name]) => `\\definecolor{${name}}{HTML}{${hex.slice(1).toUpperCase()}}`).join('\n'); }
}

function styleOpts(p, ct, { stroke = true, fill = true } = {}) {
  const o = [];
  const col = p.color === undefined ? DEFAULTS.color : p.color;
  const lw = p.lw ?? DEFAULTS.lw;
  const hasStroke = stroke && col && col !== 'none' && lw > 0;
  if (hasStroke) {
    const cn = ct.name(col);
    if (cn !== 'black') o.push(`draw=${cn}`);
    o.push(`line width=${n(lw)}pt`);
    if (p.dash && p.dash !== 'solid') o.push(p.dash);
    if (p.drawOpacity != null && p.drawOpacity < 1) o.push(`draw opacity=${n(p.drawOpacity)}`);
  }
  const hasFill = fill && p.fill && p.fill !== 'none';
  if (hasFill) {
    o.push(`fill=${ct.name(p.fill)}`);
    if ((p.fillOpacity ?? 1) < 1) o.push(`fill opacity=${n(p.fillOpacity)}`);
  }
  if (p.opacity != null && p.opacity < 1 && (hasStroke || hasFill)) o.push(`opacity=${n(p.opacity)}`);
  return { o, hasStroke, hasFill };
}

const cmd = (hasStroke, hasFill) => (hasStroke ? '\\draw' : hasFill ? '\\fill' : '\\path');
const optStr = (o) => (o.length ? `[${o.join(', ')}]` : '');

function joinCoords(pts, sep = ' -- ') {
  // wrap long coordinate lists for readability
  const parts = pts.map(P);
  const lines = [];
  for (let i = 0; i < parts.length; i += 6) lines.push(parts.slice(i, i + 6).join(sep));
  return lines.join(`${sep}\n    `);
}

function primToTikz(p, ct) {
  if (p.k === 'path') {
    if (!p.pts || p.pts.length < 2) return '';
    // arrow heads: TikZ's stealth, or a scaled Stealth (arrows.meta) when the size has been changed
    const sz = p.arrowSize && Math.abs(p.arrowSize - 1) > 1e-6 ? `{Stealth[scale=${n(p.arrowSize)}]}` : null;
    const arrow = sz ? { end: `-${sz}`, start: `${sz}-`, both: `${sz}-${sz}` }[p.arrow] : { end: '->', start: '<-', both: '<->' }[p.arrow];
    // open path with a fill: fill the closed region first, then stroke the open line
    if (p.fill && p.fill !== 'none' && !p.closed) {
      const f = styleOpts(p, ct, { stroke: false });
      const s = styleOpts(p, ct, { fill: false });
      if (arrow) s.o.unshift(arrow);
      let out = `\\fill${optStr(f.o)} ${joinCoords(p.pts)} -- cycle;`;
      if (s.hasStroke) out += `\n\\draw${optStr(s.o)} ${joinCoords(p.pts)};`;
      return out;
    }
    const s = styleOpts(p, ct);
    if (arrow && !p.closed) s.o.unshift(arrow);
    return `${cmd(s.hasStroke, s.hasFill)}${optStr(s.o)} ${joinCoords(p.pts)}${p.closed ? ' -- cycle' : ''};`;
  }
  if (p.k === 'arc') {
    const s = styleOpts(p, ct);
    const ry = p.ry ?? p.rx;
    const start = [p.c[0] + p.rx * Math.cos((p.a0 * Math.PI) / 180), p.c[1] + ry * Math.sin((p.a0 * Math.PI) / 180)];
    const rad = Math.abs(p.rx - ry) < 1e-9 ? `radius=${n(p.rx)}` : `x radius=${n(p.rx)}, y radius=${n(ry)}`;
    const arc = `arc[start angle=${n(p.a0)}, end angle=${n(p.a1)}, ${rad}]`;
    return p.pie
      ? `${cmd(s.hasStroke, s.hasFill)}${optStr(s.o)} ${P(p.c)} -- ${P(start)} ${arc} -- cycle;`
      : `${cmd(s.hasStroke, s.hasFill)}${optStr(s.o)} ${P(start)} ${arc};`;
  }
  if (p.k === 'ellipse') {
    const s = styleOpts(p, ct);
    const ry = p.ry ?? p.rx;
    return Math.abs(p.rx - ry) < 1e-9
      ? `${cmd(s.hasStroke, s.hasFill)}${optStr(s.o)} ${P(p.c)} circle[radius=${n(p.rx)}];`
      : `${cmd(s.hasStroke, s.hasFill)}${optStr(s.o)} ${P(p.c)} ellipse[x radius=${n(p.rx)}, y radius=${n(ry)}];`;
  }
  if (p.k === 'dot') {
    if (p.color === 'none') return '';
    const c = ct.name(p.color ?? '#000000');
    const r = `${n(p.r ?? 2)}pt`;
    const opa = p.opacity != null && p.opacity < 1 ? `, opacity=${n(p.opacity)}` : '';
    return p.open
      ? `\\filldraw[draw=${c}, fill=${ct.name(RENDER_OPTS.background)}, line width=0.8pt${opa}] ${P(p.p)} circle[radius=${r}];`
      : `\\fill${c === 'black' && !opa ? '' : `[${c}${opa}]`} ${P(p.p)} circle[radius=${r}];`;
  }
  if (p.k === 'text') {
    if (p.text == null || p.text === '') return '';
    const o = [];
    if (p.anchor && p.anchor !== 'center') o.push(`anchor=${p.anchor}`);
    if (p.color === 'none') return '';
    const c = ct.name(p.color ?? '#000000');
    if (c !== 'black') o.push(`text=${c}`);
    const size = p.size && p.size !== 'normalsize' && FONT_SIZES[p.size] ? `\\${p.size}` : '';
    const fam = { sans: '\\sffamily', mono: '\\ttfamily' }[p.font || RENDER_OPTS.font] || '';
    if (size || p.bold || p.italic || fam) o.push(`font=${fam}${size}${p.bold ? '\\bfseries' : ''}${p.italic ? '\\itshape' : ''}`);
    if (p.bg && p.bg !== 'none') o.push(`fill=${ct.name(p.bg)}`);
    if (p.border && p.border !== 'none') o.push(`draw=${ct.name(p.border)}`, `line width=${n(p.borderW ?? 0.6)}pt`);
    if ((p.bg && p.bg !== 'none') || (p.border && p.border !== 'none')) o.push(`inner sep=${n(p.pad ?? 2.5)}pt`);
    if (p.rotate) o.push(`rotate=${n(p.rotate)}`);
    if (p.opacity != null && p.opacity < 1) o.push(`opacity=${n(p.opacity)}`);
    if (p.textOpacity != null && p.textOpacity < 1) o.push(`text opacity=${n(p.textOpacity)}`);
    // text boxes: a fixed width wraps the text; new lines become \\
    const multi = !!p.width || String(p.text).includes('\n');
    if (p.width) o.push(`text width=${n(p.width)}cm`);
    if (multi) o.push(`align=${p.align || (p.width ? 'left' : 'center')}`);
    const ul = (t) => (p.underline && t ? `\\underline{${t}}` : t);
    const body = multi ? String(p.text).split('\n').map((l) => ul(labelToTikz(l)) || '\\mbox{}').join(' \\\\ ') : ul(labelToTikz(p.text));
    return `\\node${optStr(o)} at ${P(p.p)} {${body}};`;
  }
  if (p.k === 'region') {
    const [x0, y0, x1, y1] = p.box;
    const box = `(${n(x0)},${n(y0)}) rectangle (${n(x1)},${n(y1)})`;
    const lines = ['\\begin{scope}'];
    for (const c of p.incl || []) lines.push(`  \\clip ${P(c.c)} circle[radius=${n(c.r)}];`);
    let depth = 0;
    for (const c of p.excl || []) { lines.push(`  \\begin{scope}[even odd rule]\\clip ${box} ${P(c.c)} circle[radius=${n(c.r)}];`); depth++; }
    const s = styleOpts(p, ct, { stroke: false });
    lines.push(`  \\fill${optStr(s.o)} ${box};`);
    for (let i = 0; i < depth; i++) lines.push('  \\end{scope}');
    lines.push('\\end{scope}');
    return lines.join('\n');
  }
  return '';
}

/**
 * items: [{ comment, prims }]
 * opts: { standalone: bool, scale: number }
 */
export function buildTikz(items, opts = {}) {
  const ct = new ColorTable();
  const body = [];
  if (opts.background && opts.background.toLowerCase() !== '#ffffff' && opts.includeBackground) {
    const [x0, y0, x1, y1] = primsBBox(items.flatMap((it) => it.prims));
    if (isFinite(x0)) {
      body.push('% Background', `\\fill[${ct.name(opts.background)}] (${n(x0 - 0.3)},${n(y0 - 0.3)}) rectangle (${n(x1 + 0.3)},${n(y1 + 0.3)});`);
    }
  }
  for (const it of items) {
    const code = it.prims.map((p) => primToTikz(p, ct)).filter(Boolean);
    if (!code.length) continue;
    if (it.comment) body.push(`% ${it.comment}`);
    body.push(...code);
  }
  const picOpts = ['>=stealth', 'line cap=round', 'line join=round', 'every node/.style={inner sep=1pt}'];
  if (opts.scale && opts.scale !== 1) picOpts.unshift(`scale=${n(opts.scale)}`, 'every node/.append style={transform shape}');
  const indent = (s) => s.split('\n').map((l) => `  ${l}`).join('\n');
  const pic = [`\\begin{tikzpicture}[${picOpts.join(', ')}]`, ...body.map(indent), '\\end{tikzpicture}'].join('\n');
  const defs = ct.defs();
  const meta = /Stealth\[/.test(pic) ? '% needs \\usetikzlibrary{arrows.meta} in your preamble (resized arrow heads)\n' : '';
  if (!opts.standalone) return meta + (defs ? `${defs}\n` : '') + pic;
  return [
    '\\documentclass[tikz,border=5pt]{standalone}',
    '\\usepackage{amsmath,amssymb}',
    '\\usetikzlibrary{arrows.meta}',
    '\\begin{document}',
    defs,
    pic,
    '\\end{document}',
  ].filter(Boolean).join('\n');
}
