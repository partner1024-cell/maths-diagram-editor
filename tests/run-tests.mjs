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
    const kinds = Array.isArray(tool.steps) ? tool.steps : ['x', 'x', 'x'];
    // tools that start from an existing line or graph get one made for them
    let fn = null, seg = null;
    if (kinds.includes('curve')) { fn = createObject('function', { axesId: ax.id, expr: 'x^2-2' }, {}); if (!objs.includes(ax)) objs.push(ax); objs.push(fn); }
    if (kinds.includes('line')) { seg = createObject('segment', { p1: { x: -3, y: -3 }, p2: { x: 3, y: -2 } }, {}); objs.push(seg); }
    const picks = kinds.map((k, i) => (k === 'curve' ? { kind: 'curve', fnId: fn.id, x: 1, w: [0, 0] } : k === 'line' ? { kind: 'line', ref: { id: seg.id, part: 'line' } } : pk(i)));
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
