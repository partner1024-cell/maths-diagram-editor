# Maths Diagram Maker (TikZ, WYSIWYG)

A browser-based editor for maths teachers that works like GeoGebra and exports TikZ.

## How it works

- **Build by clicking (or dragging).** Pick a tool, then click on the canvas. For two-point objects (axes, grids, rectangles, segments, circles, charts) you can also press and drag. For example, Circle: click the centre, then a point on the circle. Polygon: click each vertex, then click the first vertex again or press Enter. Clicks snap to the dot grid and to existing points. Snapping to a point **attaches** the new object to it, so it follows when that point moves. A hint at the top of the canvas says what to click next. Press Esc to cancel. Double-click a tool to keep it on for repeated use.
- **Angles.** Use the Angle tool on three points (point, vertex, point) or on two lines (sides, segments, chords). The angle stays attached as the shapes move. Use *Mark the next angle* to cycle through the four angles where two lines cross.
- **Select and edit any part.** Click an object to select it, and drag it to move it. Click it again to pick out one part: a side, vertex, label, angle mark, axis, bar or sector. That part then gets its own colour, thickness, line style, opacity and arrows, plus features such as length labels, equal-length ticks, parallel arrows or angle marks. Drag any label to reposition it. The *Parts* list in the panel jumps straight to any part.
- **Simple property panel.** The same controls everywhere: Line (colour, thickness slider, style, arrows), Fill, Text, Point and Opacity, then the object's own options.
- **Colour palette.** Six colours by default; add as many as you like with **+**, or upload a palette file (any .json, .txt or .css containing hex codes). You can set the canvas background and the default line, fill and text colours for new objects. These settings are remembered between sessions.
- **Export.** *Download .tex* opens the TikZ code with the standalone-document, background and scale options, plus Copy, Open in Overleaf and Download. *Export image* saves a PNG (150/300/600 dpi) or SVG with a transparent background or the canvas colour.

## Editing tips

- **Typing replaces a label.** With a labelled object or label selected, just start typing.
- **Drag a line itself.** Select an object, click one of its sides (or a segment or axis) to pick it out, then drag that line. Its two end points move together.
- **Rotate and flip.** Drag the round handle above a selected shape (snaps to 15°; hold Shift for any angle), or use the rotate and flip buttons on the top toolbar. They are greyed out when the selection can't be rotated (graph objects, or a single part).
- **1 unit = 1 cm.** New axes, charts and number lines come in with each step 1 cm (2 cm for short axes), lined up with the canvas dots. Typing a new axis range keeps that scale.
- **Colours.** Every colour choice has the palette, a colour wheel for any colour, and a ▾ button showing the last 12 colours you picked with the wheel.
- **Text style.** Any text or label can be serif, sans or typewriter, bold, italic, with a background fill and a box outline. ⚙ Options → Text switches the whole diagram to sans serif.
- **Equations.** Labels show ordinary text with equations drawn as real maths. Click **∑** next to a label box (or press the ⌨ button and choose *Equation editor*) to build an equation the way MathType or the Office equation editor works: click a structure (fraction, root, power, brackets, matrix, sum, integral …) and type in its empty boxes, or type directly (`/` makes a fraction, `sqrt` a root, `pi` gives π). Choose *Inline* or *Display* and press **Insert**. To change an equation later, click it in the label box. The *Matrix* tab inserts a matrix of any size with your choice of brackets (+/− rows and columns afterwards). The *Formulae* tab shows standard GCSE and A-Level formulae (click one to put it in the editor), text templates such as *Diagram NOT accurately drawn*, and *My templates*: build an equation and press *+ Save the equation above* to keep it.
- **Formatting part of a label.** Select some text in a label box and use **B**, *I*, U̲ or the **A** colour button above it – only the selected part changes (stored as `\textbf{}`, `\textit{}`, `\underline{}`, `\textcolor[HTML]{…}{}`).
- **Toolbar colours.** The pen, bucket and **A** buttons colour the selection's lines, fill and text with the last colour used; the ▾ next to each opens the palette, a colour wheel and your 12 recent colours.
- **Chart titles.** Every chart has a *Title* switch; the title is bold to start with and can be edited like any label.
- **Text boxes.** Press Enter for a new line. Turn on *Wrap the text at a fixed width* (or drag the handle on the right edge of the text) and the words wrap to fit; choose left, centre or right alignment. With a background or outline you can set the padding and the outline thickness.
- **Floating keyboard.** Drag the maths panel by its top bar. Opened from the toolbar with nothing selected, *Insert* (or a symbol key) adds a new text box.
- **Symbols keyboard.** The ⌨ *Symbols* tab types symbols straight into a text box; in "y =" formula boxes it types plain maths such as sqrt(x).
- **Hide.** Press **H** to hide the selected object (or part) – except when a text box or label is selected, where H is just typed. Show it again with the eye in the selection pane or the parts list.
- **Venn diagrams.** Press the 🪣 paint bucket, then click regions to fill them (the region under the pointer is previewed); click again to clear. Colour and opacity are set next to it.
- **Points on axes.** The Point tool snaps to the axes' grid, onto graph lines and to where graphs cross each other or the axes. Hold **Shift** to place a point freely.
- **Axis scale.** Select an axis (or the whole axes) to type its range and its scale ("1 cm on the page = … units"), separately for x and y.
- **Panels.** Drag the edge of the left panel or the properties panel to resize it (double-click the edge to reset).
- **Line ends.** Every segment has a separate start and end style: none, arrow, dot, open dot or bar.
- **Angles.** Click three points, or two lines, including two sides that meet at a point. Arms are only drawn where there isn't already a line.
- **Axis tool.** Click where the axis starts (0), then where the arrow ends (or drag). Ticks are every 1 unit, with numbers from 0 and optional sub-ticks. The title goes under the end of a horizontal axis and beside a vertical one. Start a second axis on the first one's 0 to make a pair of axes.
- **Functions.** *Function (no axes)* draws y = f(x) on its own, with a click for the origin. *+ Add a function to these axes* adds another graph to an existing plot.
- **Charts.** Data is edited in tables, e.g. box plots as Name, Lowest, LQ, Median, UQ, Highest, with *+ Add box plot*. Drag the green handles on the canvas to change bar heights, points and box plot values. Tick *Blank* to leave a bar or sector for pupils.
- **Snapping** is on and snaps to whole units. Optional sub-dots (½, ⅓, ¼, 0.1) in *⚙ Options* add finer snapping and appear when you zoom in far enough.

- **Axis ranges.** Click a set of coordinate axes, then click the x- or y-axis line. Handles appear at both ends; drag them to extend or shrink the range (Min/Max update; hold Shift for non-whole values).
- **Pie charts.** Drag the green points on the circumference to change the data. They snap to the angle step in ⚙ Options (5°–30°); hold Shift to move freely. *Mark the angles at the centre* draws proper angle arcs.
- **Angles.** Every angle has *Arc size* and *Label distance* sliders. *Angle of given size* (Shapes) makes an angle with an exact number of degrees, which you can change afterwards.
- **Themes.** Choosing a palette theme recolours the whole diagram, and from then on templates and new objects use that theme too. Every colour picker has a *none* option (red-slashed circle).
- The app starts with an empty canvas and offers to restore your last diagram.

## Layout

- **Top bar**, always available whichever module is open:
  - File: New, Open, Save.
  - Undo and Redo.
  - Quick tools: Select, Point, Line, Angle, Text, Grid, Axes.
  - Arrange: to front, forward, backward, to back, duplicate, delete.
  - **Selection pane**, **⌨ Keyboard** and **⚙ Options**.
  - Zoom.
  - Export: **Image** and **Download .tex**.
- **Selection pane**: every object in drawing order, with the top of the list at the front of the picture.
  - Drag a row up or down to reorder it.
  - Drop a row *onto* another object to put it inside that object, so it moves with it. A graph can also be dropped onto a different set of axes.
  - Expand a row to see what's inside it and its parts.
  - The eye icon hides or shows an object or part. Double-click a name to rename it.
- **⌨ Maths keyboard**, in the style of GeoGebra's, with tabs for 123, f(x), Greek letters and symbols.
  - It types into the last text box you used.
  - In labels it inserts symbols and LaTeX, adding the `$...$` for you.
  - In formula boxes such as *y =* it inserts plain maths like `sqrt(x)` and `pi`.
- **⚙ Options**: snap and dot-grid settings, background colour, default colours for new objects, and your palette. It also has five **palette themes**: Classic, Exam (black & white), Colour-blind safe, Warm classroom, and Night (3Blue1Brown style). A theme can recolour the current diagram too.
- **Properties**: what a label says is always at the top, with a ⌨ button beside it.

## Modules

| Module | Tools | Templates (GCSE / A-Level style) |
|---|---|---|
| **Basic** | Points, midpoints, segments, vectors, arrows, parallel and perpendicular lines, polygons, rectangles, circles, sectors, angles, text, north lines, grids (squares, graph paper, dots, isometric), number lines and inequalities | Inequalities, blank and decimal number lines |
| **Shapes** | Triangles, right-angled triangles, rectangles, squares, parallelograms, trapezia, kites, rhombi, regular polygons, compound L-shapes, circles (with circle-theorem points, chords and tangents), sectors/arcs/segments, line segments, vectors, points, angles, text, north lines (bearings), squared/dotted/isometric paper | Pythagoras, SOHCAHTOA, sine/cosine rule, isosceles, parallel lines, angle at the centre, tangent & radius, sector, compound area, trapezium area, bearings, hexagon, similar triangles, vectors |
| **Graphing** | Axes (grid/graph paper, π or degree scales), function graphs `y = f(x)`, points (with dashed lines to the axes), asymptotes and lines like x = a or y = b, shaded areas between curves, shapes and line graphs on the grid | Quadratic, straight line, simultaneous equations, trig (degrees and radians), area under a curve, cubic, reciprocal with asymptotes, exponential, transformations, distance–time, inequality regions, graph paper |
| **Charts & Stats** | Bar charts (single, dual or composite), histograms (unequal widths, frequency density calculated for you), pie charts, box plots, scatter graphs (with line of best fit), line graphs, cumulative frequency, frequency polygons, frequency trees, stem and leaf (including back-to-back) | Including "complete the histogram" and "complete the pie chart" versions with blank bars or sectors; frequency trees with empty boxes (leave a number blank); stem and leaf with the leaves left blank |
| **Number & Probability** | Number lines with inequalities, Venn diagrams (2 or 3 sets, any regions shaded), tree diagrams (1–3 stages, gaps left for pupils) | Inequalities, decimal number line, Venn shading, tree diagrams |
| **3D Solids** | Cuboid, triangular prism, cylinder, cone, square-based pyramid, sphere and hemisphere, with hidden edges dashed and dimension labels | One for each solid |

You can change every feature: labels, line thickness, colour, dashing, fill and opacity, font size, angle marks (arc, double, triple, right angle, shaded), equal-length ticks, parallel arrows, and so on.

## Running it in VS Code

1. Install **Node.js 18 or later** from https://nodejs.org.
2. Open this folder in VS Code, then open a terminal (**Terminal → New Terminal**).
3. Run:
   ```bash
   npm install
   npm run dev
   ```
4. Open the address it prints (usually http://localhost:5173). The page reloads by itself whenever you save a file.

To check that every template and tool still produces TikZ that compiles, run `npm test`. It compiles each one with `pdflatex` if LaTeX is installed. Without LaTeX, it only checks that each one renders.

## Putting it on a server

```bash
npm run build
```
This creates a `dist/` folder of plain static files (HTML, JS, CSS and fonts). Upload that folder to any static host (Netlify, GitHub Pages, an nginx/Apache folder, S3, …). You don't need a server-side runtime.

If the app will live in a sub-folder (for example `https://yoursite/diagrams/`), add `vite.config.js` containing `export default { base: '/diagrams/' }` before you build.

## Publishing on GitHub Pages

The project already contains everything GitHub needs: `.github/workflows/deploy.yml` builds the app and publishes it whenever you push, and `vite.config.js` makes the site work at any address.

1. Put the project on GitHub. The easiest way from VS Code is **Source Control → Publish to GitHub** (choose a public repository on a free account).
2. On GitHub, open the repository's **Settings → Pages**. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Open the **Actions** tab. If the first run failed because Pages wasn't switched on yet, click **Deploy to GitHub Pages → Run workflow**.
4. When it shows a green tick, the site is at `https://<your-username>.github.io/<repository-name>/`. The link is also shown on the Settings → Pages screen.

After that, every change you commit and push (**Sync Changes** in VS Code) republishes the site automatically within a minute or two.

## Using it inside your larger web app

The editor is one function that mounts into any element:

```js
import { createDiagramEditor } from './src/editor.js';
import './src/styles.css';

const editor = createDiagramEditor(document.getElementById('diagram'), {
  initial: savedJsonOrNull,   // a diagram saved earlier with editor.getJSON()
  autosave: false,            // turn off localStorage autosave when embedded
});

editor.getTikz();                  // TikZ code (standalone doc or picture only, per settings)
editor.getTikz({ standalone: false }); // just the tikzpicture, for pasting into a question
editor.getJSON();                  // editable diagram data – save this with the question
editor.getSVG();                   // SVG image for showing the question on the web
editor.load(json);                 // reopen a saved diagram
editor.onChange((ed) => { ... });  // react to edits
```

Keep the **JSON** with each question so teachers can re-edit later. Keep the TikZ/SVG for output.

The core (`src/core/*`) and the modules (`src/modules/*`) don't use the DOM, so you can generate TikZ on a server with Node too (see `tests/run-tests.mjs` for an example).

## Project structure

```
index.html              page shell
src/main.js             mounts the editor
src/editor.js           layout, toolbar, commands, export, public API
src/styles.css          all styling
src/core/
  registry.js           registers object types and modules
  scene.js              objects → drawing primitives; graph coordinate frames
  render-svg.js         primitives → SVG (on-screen preview)
  render-tikz.js        primitives → TikZ (export)
  text.js               label handling: LaTeX-ish text → SVG preview / safe TikZ
  mathexpr.js           safe parser for y = f(x) expressions (no eval)
  geom.js               geometry helpers
  store.js              state + undo/redo
  templates.js          turns template definitions into objects
src/modules/
  common.js             shared style fields, angle marks, ticks, labels
  shapes.js  graphing.js  charts.js  number.js  solids.js
src/ui/
  canvas.js             interactive canvas (select, drag, handles, snap, zoom/pan)
  properties.js         property panel generated from each type's fields
  sidebar.js            module tabs, tools and template thumbnails
public/fonts/           Latin Modern (LaTeX) fonts for an accurate preview
tests/run-tests.mjs     smoke tests + LaTeX compile check
```

## Adding your own module or object type

Create `src/modules/mymodule.js` and import it at the top of `src/editor.js`:

```js
import { registerType, registerModule } from '../core/registry.js';
import { strokeDefaults, S } from './common.js';

registerType({
  type: 'star', label: 'Star',
  defaults: (args) => ({ x: args?.at?.[0] ?? 0, y: args?.at?.[1] ?? 0, r: 2, ...strokeDefaults }),
  fields: [{ key: 'r', label: 'Radius', type: 'slider', min: 0.5, max: 5, step: 0.1 }],
  // tag primitives with a `part` so they can be selected and styled individually
  render: (o) => [{ k: 'path', closed: true, ...S(o), part: 'outline',
    pts: Array.from({ length: 10 }, (_, i) => { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? o.r / 2.5 : o.r;
      return [o.x + r * Math.cos(a), o.y + r * Math.sin(a)]; }) }],
  partName: (o, part) => ({ outline: 'Outline' }[part]),
  handles: (o) => [{ p: [o.x + o.r, o.y], set: (o2, [x]) => { o2.r = Math.max(0.2, x - o2.x); } }],
});

registerModule({ id: 'fun', name: 'Fun', icon: '★',
  tools: [{
    label: 'Star', icon: '★', steps: ['place', 'place'], hint: ['Click the centre', 'Click to set the size'],
    make: ([c, e], api) => api.create('star', { x: c.w[0], y: c.w[1], r: Math.hypot(e.w[0] - c.w[0], e.w[1] - c.w[1]) }),
  }],
  templates: [{ name: 'Big star', build: () => [{ type: 'star', props: { r: 3 } }] }],
});
```

- A type returns **primitives**: `path`, `arc`, `ellipse`, `dot`, `text`, `region` and `hit` (an invisible click area). Both the preview and the TikZ export draw from them.
- Each primitive's `part` makes it selectable. Per-part styling is applied automatically from `obj.ps[part]`.
- Optional hooks:
  - `points(o, ctx)` / `lines(o, ctx)` expose named points and lines, so other objects can snap to them, attach to them, and use them for angles.
  - `partFields(o, part)` adds features to a part's panel.
  - `textKey(o, part)` says which property a label's text comes from.
- Tool steps:
  - `'pt'` snaps to and attaches to existing points.
  - `'place'` is a free grid point.
  - `'graph'` is a point on a set of axes.
  - `'poly'`, `'gpoly'` and `'angle'` are special sequences.

## Label tips for teachers

- Plain text works: `5 cm`, `40°`, `θ`, `x`.
- LaTeX maths goes in dollars: `$x^2$`, `$\frac{1}{2}$`, `$\theta$`, `$\mathbf{a}$`, `$y = 3\sin 2x$`.
- Leave a label blank to leave a gap for pupils.

## Keyboard shortcuts

Esc cancels a tool, or steps back from a part to the whole object · Enter finishes a polygon · Ctrl+Z / Ctrl+Y undo/redo · Ctrl+D duplicate · Delete removes the object (or hides the selected part) · arrow keys nudge (Shift = fine) · Shift while dragging turns snapping off · mouse wheel zooms · drag the background to pan.
