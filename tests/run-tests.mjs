// Smoke tests: every template and every tool must render and produce TikZ that compiles.
// Run with:  npm test      (LaTeX compile step runs only if pdflatex is installed)
import { mkdtempSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import '../src/modules/shapes.js';
import '../src/modules/graphing.js';
import '../src/modules/charts.js';
import '../src/modules/number.js';
import '../src/modules/solids.js';
import { MODULES, TYPES, createObject, migrateObject } from '../src/core/registry.js';
import { instantiateTemplate } from '../src/core/templates.js';
import { sceneToTikz, makeContext, renderObject } from '../src/core/scene.js';
import { primsToSVG } from '../src/core/render-svg.js';
import { compileExpr } from '../src/core/mathexpr.js';

let failures = 0;
const ok = (cond, msg) => { if (!cond) { failures++; console.error('✗', msg); } };

// expression parser
const near = (a, b) => Math.abs(a - b) < 1e-9;
ok(near(compileExpr('x^2-2x-3')(3), 0), 'quadratic');
ok(near(compileExpr('2sin(x)cos(x)')(0.3), Math.sin(0.6)), 'implicit multiplication');
ok(near(compileExpr('sin(x)', { degrees: true })(30), 0.5), 'degrees');
ok(near(compileExpr('(x+1)(x-2)')(4), 10), 'brackets');
ok(near(compileExpr('e^x')(1), Math.E), 'e^x');
ok(near(compileExpr('x^(1/3)')(-8), -2), 'cube root of negative');
ok(near(compileExpr('|x-3|')(1), 2), 'abs bars');
ok(near(compileExpr('-x^2')(3), -9), 'unary minus precedence');

// scenes
const scenes = [];
for (const m of MODULES) {
  m.templates.forEach((t) => scenes.push({ name: `${m.id} template: ${t.name}`, objs: instantiateTemplate(t, [0, 0]) }));
  [...m.tools, ...(m.presets || [])].forEach((tool) => {
    const objs = [];
    const ax = createObject('axes', {}, { at: [0, 0] });
    const needsAxes = (Array.isArray(tool.steps) ? tool.steps : [tool.steps]).some((k) => ['axes', 'graph', 'gpoly'].includes(k));
    if (needsAxes) objs.push(ax);
    const W = [[-2, -1], [3, 2], [0, 3], [-1, 1]];
    const pk = (i) => ({ kind: 'pt', slot: { x: W[i][0], y: W[i][1] }, w: W[i], axesId: ax.id, g: [W[i][0] + 1, W[i][1] + 2] });
    const kinds = Array.isArray(tool.steps) ? tool.steps : tool.steps === 'glines' ? ['gline', 'gline', 'gline'] : ['x', 'x', 'x'];
    // region tools: two graphs on the axes (and the x-axis)
    let gl = null;
    if (kinds.includes('gline')) {
      if (!objs.includes(ax)) objs.push(ax);
      const f1 = createObject('function', { axesId: ax.id, expr: 'x^2-2' }, {}), f2 = createObject('function', { axesId: ax.id, expr: 'x+1' }, {});
      objs.push(f1, f2);
      gl = [{ id: f1.id }, { id: f2.id }, { id: ax.id, axis: 'x' }];
    }
    let gi = 0;
    // tools that start from an existing line or graph get one made for them
    let fn = null, seg = null;
    if (kinds.includes('curve')) { fn = createObject('function', { axesId: ax.id, expr: 'x^2-2' }, {}); if (!objs.includes(ax)) objs.push(ax); objs.push(fn); }
    if (kinds.includes('line')) { seg = createObject('segment', { p1: { x: -3, y: -3 }, p2: { x: 3, y: -2 } }, {}); objs.push(seg); }
    const picks = kinds.map((k, i) => (k === 'gline' ? { kind: 'gline', axesId: ax.id, ref: gl[gi++] } : k === 'curve' ? { kind: 'curve', fnId: fn.id, x: 1, w: [0, 0] } : k === 'line' ? { kind: 'line', ref: { id: seg.id, part: 'line' } } : pk(i)));
    const api = { create: (type, props, args = {}) => createObject(type, props, { at: [0, 0], ...args }), nextLetter: () => 'P', ctx: makeContext(objs) };
    void api;
    let made = tool.make(picks, api, { n: 5 });
    made = Array.isArray(made) ? made : [made];
    ok(made.every(Boolean), `${m.id} tool ${tool.label}: made nothing`);
    scenes.push({ name: `${m.id} tool: ${tool.label}`, objs: [...objs, ...made.filter(Boolean)] });
  });
}
// a part-styled scene: overrides, hidden part, label moved, opacity, angle between two lines
{
  const a = createObject('segment', { p1: { x: 0, y: 0 }, p2: { x: 4, y: 0 } }, {});
  const b = createObject('segment', { p1: { x: 1, y: -1 }, p2: { x: 3, y: 3 } }, {});
  const ang = createObject('angle', { l1: { id: a.id, part: 'line' }, l2: { id: b.id, part: 'line' }, label: '$\\theta$' }, {});
  const tri = createObject('polygon', { ps: { side0: { color: '#e02424', lw: 2, dash: 'dashed', arrow: 'end' }, vl1: { dx: 0.3, dy: 0.2, textColor: '#1c64f2', size: 'large' }, vl2: { hide: true }, fill: { fill: '#f5c400', fillOpacity: 0.4 } }, opacity: 0.8 }, { at: [0, 4] });
  const mid = createObject('point', { mid: [{ x: 0, y: 0, ref: { id: tri.id, part: 'v0' } }, { x: 0, y: 0, ref: { id: tri.id, part: 'v1' } }], label: 'M' }, {});
  scenes.push({ name: 'part overrides + references', objs: [a, b, ang, tri, mid] });
}

// rotate / flip, line ends, several box plots, axis + function without axes
{
  const { rotateAbout, mirrorAbout } = await import('../src/modules/common.js');
  const tri = createObject('polygon', {}, { at: [0, 0], preset: 'right' });
  TYPES.polygon.transform(tri, rotateAbout([0, 0], 30));
  const arc = createObject('arc', {}, { at: [5, 0] });
  TYPES.arc.transform(arc, mirrorAbout([5, 0], 90));
  const circ = createObject('circle', { points: 'A 30\nB 150', chords: 'AB' }, { at: [10, 0] });
  TYPES.circle.transform(circ, rotateAbout([10, 0], 90));
  const segs = ['none', 'arrow', 'dot', 'open', 'bar'].map((st, i) => createObject('segment', { p1: { x: 0, y: -3 - i }, p2: { x: 4, y: -3 - i }, startStyle: st, endStyle: ['arrow', 'dot', 'open', 'bar', 'none'][i] }));
  const box = createObject('boxplot', {}, { at: [0, -12] });
  box.boxes.push({ name: 'Box plot 2', min: 2, q1: 4, med: 5, q3: 6, max: 10 }, { name: 'Box plot 3', min: 0, q1: 2, med: 3, q3: 8, max: 9 });
  const ax1 = createObject('axis', { p1: { x: 12, y: -10 }, p2: { x: 19, y: -10 }, subTicks: 1 }, {});
  const ax2 = createObject('axis', { p1: { x: 12, y: -10, ref: { id: ax1.id, part: 'p1' } }, p2: { x: 12, y: -4 }, title: '$y$' }, {});
  const pie = createObject('piechart', { showAngles: true }, { at: [20, 0] });
  const fixed = createObject('angle', { v: { x: 20, y: -6 }, a: { x: 23, y: -6 }, size: 40, label: '$40^\\circ$', armA: true, armB: true, labelGap: 0.4 }, {});
  segs.push(pie, fixed);
  const cv = createObject('curve', { o: { x: 12, y: -10, ref: { id: ax1.id, part: 'p1' } }, expr: 'x^2', from: 0, to: 2.4 }, {});
  ok(TYPES.circle.points(circ, makeContext([circ]))['pt:A'][0] < 10, 'rotated circle point');
  scenes.push({ name: 'transforms, ends, box plots, axes', objs: [tri, arc, circ, ...segs, box, ax1, ax2, cv] });
}

// tangents, parallel/perpendicular lines, shaded angle, boxed text, inequalities, re-spaced tree
{
  const ax = createObject('axes', { x: 0, y: 0, width: 8, height: 8 }, {});
  const fn = createObject('function', { axesId: ax.id, expr: 'x^2/2-1', label: '' }, {});
  const tg = createObject('tangent', { fnId: fn.id, x: 1, kind: 'tangent', showEq: true, parentId: ax.id }, {});
  const nm = createObject('tangent', { fnId: fn.id, x: 1, kind: 'normal', extent: 'segment', length: 3, parentId: ax.id }, {});
  const sg = createObject('segment', { p1: { x: 10, y: 0 }, p2: { x: 15, y: 1 } }, {});
  const pl = createObject('parline', { line: { id: sg.id, part: 'line' }, through: { x: 12.5, y: 2 }, kind: 'parallel', parallels: 1 }, {});
  const pp = createObject('parline', { line: { id: sg.id, part: 'line' }, through: { x: 12.5, y: 0.5 }, kind: 'perpendicular', anchor: 'centre', length: 3 }, {});
  const an = createObject('angle', { v: { x: 10, y: 4 }, a: { x: 13, y: 4 }, b: { x: 11, y: 6 }, fillOpacity: 0.5, label: '$\\theta$', labelGap: 0.3 }, {});
  const tx = createObject('text', { x: 18, y: 4, text: 'Boxed $x^2$', font: 'sans', bg: '#fff3c4', border: '#c0392b' }, {});
  const nl = createObject('numberline', { x: 10, y: -4, ineqs: [{ left: '-2', leftType: 'open', right: '3', rightType: 'closed', height: 0.45, colour: '#c0392b' }, { left: '', leftType: 'open', right: '1', rightType: 'open', height: 0.9, colour: '#1c64f2' }] }, {});
  const tr = createObject('tree', { x: 0, y: -8, stages: 2, outcomes1: 'Red, Blue', probs1: '3/7, 4/7', outcomes2: 'Red, Blue', probs2: '2/6, 4/6\n3/6, 3/6', spreads: [3, 1.2], gaps: [0, 1.4] }, {});
  migrateObject(tr);
  const cu = createObject('cuboid', { d: 6 }, { at: [20, -6] });
  ok(TYPES.tree.render(tr, makeContext([tr])).some((p) => /frac/.test(p.text || '')), 'tree fractions auto-format');
  scenes.push({ name: 'new features 3', objs: [ax, fn, tg, nm, sg, pl, pp, an, tx, nl, tr, cu] });
}

// matrices, italic / bold / sans text, graph parallel & perpendicular lines, number line without drop lines
{
  const { RENDER_OPTS } = await import('../src/core/render-svg.js');
  const ax = createObject('axes', { x: 0, y: 0, width: 10, height: 10 }, {});
  const fn = createObject('function', { axesId: ax.id, expr: '2x+1', label: '' }, {});
  const g1 = createObject('gparline', { fnId: fn.id, x: 0, px: 2, py: -1, kind: 'parallel', showEq: true, parentId: ax.id }, {});
  const g2 = createObject('gparline', { fnId: fn.id, x: 0, px: 0, py: 1, kind: 'perpendicular', showEq: true, parentId: ax.id }, {});
  const g3 = createObject('gparline', { fnId: g2.id, x: 1, px: 1, py: 3, kind: 'perpendicular', parentId: ax.id }, {});
  ok(TYPES.gparline.render(g1, makeContext([ax, fn, g1])).some((p) => p.text === '$y = 2x - 5$'), 'parallel line equation');
  ok(TYPES.gparline.render(g2, makeContext([ax, fn, g2])).some((p) => p.text === '$y = -0.5x + 1$'), 'perpendicular line equation');
  const m1 = createObject('text', { x: 14, y: 6, text: '$\\mathbf{a} = \\begin{pmatrix} 3 \\\\ -2 \\end{pmatrix}$' }, {});
  const m2 = createObject('text', { x: 14, y: 3, text: '$\\begin{bmatrix} 1 & 2 \\\\ 3 & 4 \\end{bmatrix}$ and $\\begin{vmatrix} a & b \\\\ c & d \\end{vmatrix}$', bg: '#fff3c4', border: '#000000' }, {});
  const t1 = createObject('text', { x: 14, y: 0, text: 'Bold italic', bold: true, italic: true, font: 'sans' }, {});
  const t2 = createObject('text', { x: 14, y: -1, text: 'Serif on purpose', font: 'serif' }, {});
  const nl = createObject('numberline', { x: 12, y: -4, ineqs: [{ left: '-2', leftType: 'open', right: '3', rightType: 'closed', height: 0.45, colour: '#e02424', drop: false }] }, {});
  ok(TYPES.numberline.render(nl, makeContext([nl])).filter((p) => p.part === 'ineq0' && p.k === 'path').length === 1, 'number line without drop lines');
  const objs = [ax, fn, g1, g2, g3, m1, m2, t1, t2, nl];
  ok(/data-mml-node="mtable"/.test(primsToSVG(objs.flatMap((o) => renderObject(o, makeContext(objs))))), 'matrices drawn by MathJax');
  scenes.push({ name: 'matrices, fonts, graph parallels', objs });
  RENDER_OPTS.font = 'sans';
  const tex = sceneToTikz([t1, t2, m1], { standalone: true });
  ok(/\\sffamily/.test(tex) && /Serif on purpose/.test(tex), 'global sans font');
  RENDER_OPTS.font = 'serif';
}

// generic rotate/flip, solid edge marks, dome hemisphere, Venn fills, matrices with powers, arrow sizes, axis ends
{
  const { transformPrims, gxfInverse, gxfApply } = await import('../src/core/scene.js');
  const cu = createObject('cuboid', { marks: { eAB: { ticks: 2 }, eHG: { arrows: 1 }, eDA: { arrows: 1 } } }, { at: [0, 0] });
  cu.gxf = [-1, 0, 0, 1, 0, 0]; // flipped left-right
  ok(renderObject(cu, makeContext([cu])).filter((p) => p.part === 'eAB').length === 3, 'cuboid edge ticks');
  const hs = createObject('sphere', { x: 8, y: 0, hemi: true, hemiDir: 'up' }, {});
  const vn = createObject('venn', { x: 0, y: -6, fills: { A: '#e02424', AB: '#0e9f6e', out: '#fff3c4' } }, {});
  ok(TYPES.venn.regionAt(vn, [vn.x, vn.y]) === 'AB', 'venn region at centre');
  const vn2 = createObject('venn', { x: 10, y: -6, sets: 3, fills: { ABC: '#1c64f2' } }, {});
  vn2.gxf = [0, -1, 1, 0, 10 - -6, -6 - 10]; // turned 90° about its centre
  const bc = createObject('barchart', { x: 14, y: 0, axisEnd: 'arrow', axisStart: 'arrow' }, {});
  bc.gxf = [0, 1, -1, 0, 14 + 0, 0 - 14];
  const py = createObject('pyramid', { x: 16, y: -8, marks: { eAE: { ticks: 1 }, eBE: { ticks: 1 } } }, {});
  const ar = createObject('segment', { p1: { x: 20, y: -8 }, p2: { x: 24, y: -6 }, endStyle: 'arrow', arrowSize: 2 }, {});
  const m1 = createObject('text', { x: 20, y: 4, text: '$A = \\left| \\begin{matrix} 1 & 2 \\\\ 3 & 4 \\end{matrix} \\right.^{2}$ and $\\begin{Vmatrix} x \\end{Vmatrix}^{-1}$' }, {});
  const nl = createObject('numberline', { x: 18, y: 8, axisStart: 'none', axisEnd: 'arrow' }, {});
  const objs = [cu, hs, vn, vn2, bc, py, ar, m1, nl];
  const ctx = makeContext(objs);
  ok(renderObject(bc, ctx).some((p) => p.arrow === 'both'), 'chart axis arrows at both ends');
  ok(/Stealth\[scale=2\]/.test(sceneToTikz([ar], {})), 'resized arrow head');
  const g = [0, -1, 1, 0, 3, 4];
  ok(gxfApply(gxfInverse(g), gxfApply(g, [2, 5])).every((v, i) => Math.abs(v - [2, 5][i]) < 1e-9), 'transform inverse');
  ok(transformPrims([{ k: 'arc', c: [0, 0], rx: 2, ry: 1, a0: 0, a1: 90 }], [-1, 0, 0, 1, 0, 0])[0].a1 === 180, 'flipped arc');
  scenes.push({ name: 'rotate/flip, solids, venn fills, matrices', objs });
}

// formulae, coloured box plots and bars, measured polygon labels, axes scale, boxed point labels
{
  const { TABS } = await import('../src/ui/maths-data.js');
  const fs = TABS.Formulae.filter((k) => k.ins);
  ok(fs.length > 50, 'formulae tab has the formulae');
  const texts = fs.map((k, i) => createObject('text', { x: (i % 3) * 9, y: -Math.floor(i / 3) * 1.6, text: `$${k.ins}$` }, {}));
  scenes.push({ name: 'keyboard formulae', objs: texts });
  const bp = createObject('boxplot', { boxes: [{ name: 'A', min: 1, q1: 3, med: 5, q3: 7, max: 9, fill: '#e02424' }, { name: 'B', min: 2, q1: 4, med: 5, q3: 6, max: 8 }] }, { at: [0, 0] });
  ok(renderObject(bp, makeContext([bp])).some((p) => p.fill === '#e02424'), 'box plot colour');
  const hex = createObject('polygon', { sideLabels: 'all', angleMode: 'all', showDots: true, dotSize: 3 }, { preset: 'regular', n: 6, at: [12, 0] });
  const hp = renderObject(hex, makeContext([hex]));
  ok(hp.filter((p) => p.k === 'text' && / cm$/.test(p.text)).length === 6 && hp.some((p) => p.text === '$120^\\circ$'), 'measured side lengths and angles');
  const ax = createObject('axes', { x: 0, y: 0, width: 10, height: 10 }, {});
  const n = { ...ax, yScale: 3 }; TYPES.axes.onSet(n, 'yScale', ax);
  ok(Math.abs(n.height - 10 / 3) < 1e-3 && !('yScale' in n), 'axis scale 1 cm = 3 units');
  const pt = createObject('point', { x: 20, y: 0, label: 'P', bg: '#fff3c4', border: '#000000' }, {});
  ok(renderObject(pt, makeContext([pt]))[0].k === 'text', 'point label drawn under the point');
  scenes.push({ name: 'colours, measured polygon, boxed point', objs: [bp, hex, pt] });
}

// text boxes: new lines, word wrap at a width, padding and outline thickness
{
  const t1 = createObject('text', { x: 0, y: 0, text: 'First line\nSecond line with $\\frac{1}{2}$\n\nAfter a blank line', align: 'left' }, {});
  const t2 = createObject('text', { x: 8, y: 0, wrap: true, width: 4, align: 'center', text: 'A long sentence that should wrap over several lines, with $x^2 + y^2 = r^2$ inside it.', bg: '#fff3c4', border: '#000000', pad: 6, borderW: 1.5 }, {});
  const tex = sceneToTikz([t1, t2], {});
  ok(/text width=4cm/.test(tex) && /align=center/.test(tex) && /inner sep=6pt/.test(tex) && /line width=1\.5pt/.test(tex) && /First line \\\\ Second/.test(tex), 'text box width, alignment, padding, outline');
  const svg = primsToSVG([...renderObject(t1, makeContext([t1])), ...renderObject(t2, makeContext([t2]))]);
  ok((svg.match(/style="color:/g) || []).length >= 7, 'text box lines drawn by MathJax');
  scenes.push({ name: 'text boxes with wrapping', objs: [t1, t2] });
}

// night theme: recolour a template and export with background
{
  const { Store, PALETTE_THEMES } = await import('../src/core/store.js');
  const st = new Store();
  st.load(instantiateTemplate(MODULES.find((m) => m.id === 'graphing').templates[1], [0, 0]));
  st.applyTheme(PALETTE_THEMES[4], true);
  ok(st.objects.find((o) => o.type === 'axes').color === '#ffffff', 'night theme recolours axes');
  scenes.push({ name: 'night theme', objs: st.objects, bg: st.settings.background });
}

const dir = mkdtempSync(join(tmpdir(), 'mde-'));
const haveLatex = (() => { try { execFileSync('pdflatex', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
scenes.forEach((s, i) => {
  const ctx = makeContext(s.objs);
  const prims = s.objs.flatMap((o) => renderObject(o, ctx));
  ok(prims.length > 0, `${s.name}: produced no drawing`);
  const svg = primsToSVG(prims);
  ok(!/NaN|undefined/.test(svg), `${s.name}: NaN/undefined in SVG`);
  const tex = sceneToTikz(s.objs, { standalone: true, background: s.bg || '#fdf6e3', includeBackground: !!s.bg || i % 7 === 0 });
  ok(!/NaN|undefined/.test(tex), `${s.name}: NaN/undefined in TikZ`);
  if (haveLatex) {
    const f = join(dir, `t${i}.tex`);
    writeFileSync(f, tex);
    try { execFileSync('pdflatex', ['-interaction=nonstopmode', '-halt-on-error', `-output-directory=${dir}`, f], { stdio: 'pipe', timeout: 60000 }); }
    catch (e) { ok(false, `${s.name}: LaTeX error\n${String(e.stdout).split('\n').filter((l) => l.startsWith('!') || l.startsWith('l.')).join('\n')}`); }
    ok(existsSync(join(dir, `t${i}.pdf`)), `${s.name}: no PDF`);
  }
});
console.log(`${scenes.length} scenes checked${haveLatex ? ' and compiled with pdflatex' : ' (pdflatex not found – compile step skipped)'}; output in ${dir}`);
if (failures) { console.error(`${failures} failure(s)`); process.exit(1); } else console.log('All tests passed ✓');
