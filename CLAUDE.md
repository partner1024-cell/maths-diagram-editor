# CLAUDE.md – Maths Diagram Maker

Context for Claude Code. Read this before changing anything.

## What this is

A browser-based, GeoGebra-style WYSIWYG editor for UK maths teachers (GCSE / A-Level) that exports **TikZ**.
Teachers click on the canvas to build diagrams, select and style individual parts, then download `.tex`, PNG or SVG.
It will later be embedded in a larger question-authoring web app via `createDiagramEditor()` (see `src/editor.js`).

The user is a maths teacher, not a developer. Explain things in plain English and use UK spelling in the UI.
They deploy with GitHub Pages: pushing to `main` runs `.github/workflows/deploy.yml`, which builds and publishes the site.

## Commands

- `npm install` – first time only
- `npm run dev` – dev server at http://localhost:5173
- `npm test` – smoke tests: every template, tool and preset must render, contain no `NaN`/`undefined`, and **compile with pdflatex** (the compile step is skipped if LaTeX isn't installed)
- `npm run build` – static site in `dist/`. `vite.config.js` uses `base: './'`, so it works at any URL, e.g. a GitHub Pages sub-folder.

Run `npm test` after every change to rendering or a module. Check UI changes in a browser.

## Architecture

Plain JavaScript ES modules and Vite. There's no framework and no runtime dependencies. Keep it that way.

**Single source of truth: primitives.** Each object type's `render(obj, ctx)` returns a list of primitives in **world units (cm, y-up – the same as TikZ)**:
`path` (pts, closed, arrow), `arc` (c, rx, ry, a0, a1, pie), `ellipse`, `dot`, `text` (p, text, anchor, size, rotate), `region` (Venn shading via clipping), `hit` (invisible click area).
- `src/core/render-svg.js` turns them into the on-screen preview.
- `src/core/render-tikz.js` turns the **same** primitives into TikZ.

This is why the preview matches the compiled LaTeX. Never draw something in only one backend.

**Core** (`src/core/`):
- `registry.js` – `registerType`, `registerModule`, `createObject` (which runs `migrate`)
- `scene.js` – rendering context, part overrides, slot/ref resolution, `detachRefs`, `sceneToTikz`
- `store.js` – state, undo/redo, hierarchy (nesting + reorder), settings, palette themes and recolouring
- `text.js` – label handling. Labels are plain text or LaTeX in `$...$`. Unicode (θ, °, ≤ …) is converted for TikZ; the preview renders a LaTeX subset as styled SVG tspans.
- `mathexpr.js` – safe parser for `y = f(x)` (no eval; implicit multiplication; degrees option)
- `geom.js`, `templates.js`

**UI** (`src/ui/`):
- `canvas.js` – tool modes, picking/snapping, drag modes (move, handle, label, partslots, rotate), dot grid
- `properties.js` – schema-driven panel; `OptionsPanel` subclass for ⚙ Options
- `layers.js` – Selection pane with a drag-and-drop tree
- `keyboard.js` – maths keyboard
- `sidebar.js`
- `icons.js`

`src/editor.js` holds the layout, top toolbar, dialogs (TikZ, image export), keyboard shortcuts and the public API.

**Modules** (`src/modules/`): `shapes.js` (registers two modules: Basic = construct tools, Shapes = shape presets + templates; `number.js` adds its number-line tools to Basic and its Venn / tree diagrams to Charts — there is no separate Number module), `graphing.js`, `charts.js`, `number.js`, `solids.js`, plus `common.js` (shared field groups, angle marks, tick and parallel marks, label placement, transforms). Each module registers types and a module entry: `{ id, name, icon, tools, presets?, templates }`.

## Key concepts

- **Type definition** – `defaults(args)`, `fields` (array or `(obj) => array`), `render`, and optionally:
  - `handles(o, ctx)` → `[{ p, set(o2, p, mods) }]` or `[{ p, slotPath }]`; `free: true` skips grid snapping; `data: true` gives a green data handle
  - `partHandles(o, part, ctx)` – e.g. dragging the ends of an axis changes its range
  - `translate(o, dx, dy)`, `transform(o, T)` (rotate/flip via `rotateAbout` / `mirrorAbout` in `common.js`)
  - `points(o, ctx)` / `lines(o, ctx)` – named points and lines that other objects can snap to or attach to
  - `slotPathOf(part)`, `partSlots(o, part)` (dragging a selected side moves its end points)
  - `partName(o, part)`, `partFields(o, part)`, `textKey(o, part)`, `migrate(o)`, `isBroken(o, ctx)`
  - `space: 'graph'` – coordinates are graph units of a parent `axes` object (`axesId`)
- **Parts** – every primitive carries `part` ('side0', 'vl1', 'ang2', 'xaxis', 'bar0-3' …). First click selects the object, second click selects a part. Per-part styling is stored as overrides in `obj.ps[part]` (`color, lw, dash, opacity, fill, fillOpacity, arrow, textColor, size, bold, text, dx, dy, r, hide`) and applied by `applyOverrides`. Use `fixedDash` for ticks and marks; use `arrowable` / `fillable` to show those controls.
- **Slots** – geometric points are `{ x, y, ref?: { id, part } }`. A ref attaches the point to another object's named point (GeoGebra-style), and `ctx.pt(slot)` resolves it. On delete, refs are converted to fixed coordinates.
- **Hierarchy** – objects can be nested: graph objects inside their axes via `axesId`, anything else via `parentId`. The store array is drawing order (back → front) with children straight after their parent; `normalize()` maintains this, and `reorder()` drives the Selection pane.
- **Tools** – click-to-construct: `{ label, icon, steps, hint, make(picks, api, answers), ask?, focus? }`.
  - Step kinds: `'pt'` (snaps to and attaches to existing points), `'place'` (free grid point), `'graph'` (a point on axes), `'axes'`, `'poly'` / `'gpoly'` (click until closed or Enter), `'angle'` (three points or two lines).
  - Two-point tools can also be made by press-and-drag.
  - Always create objects through `api.create` / `editor.createObj` so palette themes apply.
- **Colours** – new objects take their colours from `STYLE_DEFAULTS` (set from the settings). Palette themes recolour the diagram with `makeRecolour` (direct mapping, then nearest hue / lightness, and greys flip between light and dark). Templates are built in Classic colours and then recoloured to the current theme.
- **Charts** store structured data (`rows`/`series`, `classes`, `slices`, `boxes`, `pts`; frequency tree `total`/`first`/`second`; stem and leaf takes comma-separated `values`/`values2`) shown as tables in the panel. Their `migrate` functions convert the old text formats, which templates still use.
- **Snapping** is always to whole units, plus optional sub-dots (`settings.subGrid`: ½, ⅓, ¼, 0.1). Pie boundaries snap to `settings.angleSnap` degrees. Shift turns snapping off.

## Conventions

- Keep `npm test` passing: every primitive must produce valid TikZ. Keep TikZ readable; colours are declared with `\definecolor`. The standalone preamble loads `amsmath` and `amssymb`.
- Keep old saved diagrams loading: add a `migrate(o)` when you change a type's data format (also see `migrate()` in `editor.js` for version 1 files).
- New tools should go on the sidebar, and on the top bar (`data-qt`) if they're used constantly.
- Text that a label shows should be editable at the top of the properties panel (`textKey`), and typing with a labelled object selected replaces its text.
- Don't add `eval`, remote dependencies or a backend.

## Conventions added later
- New objects are sized at 1 cm per axis step via the optional type hook `unitSize(o)` (called by `editor.createObj` when no size was given, and for every template object unless the template has `keepSize: true`). `fitUnits`/`cmPerStep` in `common.js` do the maths.
- Type hook `onSet(newObj, path, oldObj)` runs when a property is typed in the panel (axes use it to keep the scale).
- Type flags `dataFirst` / `optionsTitle` put the options section above the style sections.
- Text primitives support `font` (serif/sans/mono), `bold`, `italic`, `bg`, `border`; `RENDER_OPTS.font` is the global default. Labels may contain `pmatrix`/`bmatrix`/`vmatrix`/`Bmatrix`, drawn in the SVG preview by `matrixTextSVG`.
- Settings `recentColours` (last 12 custom colours) and `font` are saved in the `mde-prefs` localStorage key; bump `PREFS_VERSION` in `editor.js` to reset saved palettes when the default palette changes.
- Generic rotate / flip: any object without its own `transform` gets `obj.gxf = [a, b, c, d, e, f]` (90° turns and reflections only). `renderObject` applies it to the primitives (`transformPrims` in `scene.js`), `pointsOf`/`linesOf` map through it, the canvas maps handles and moves through its inverse. Graph objects use their axes' `gxf`.
- 3D solids: each straight edge is its own part (`eAB` …), and `o.marks[part] = { ticks, arrows }` adds equal-length ticks / parallel arrows to any straight part.
- Axes ends: `axisStart` / `axisEnd` ('none' | 'arrow') on charts, box plots, number lines and coordinate axes (`AXIS_ENDS`, `axisArrow` in `common.js`).
- `arrowSize` (object or part) scales arrow heads; TikZ then uses `Stealth[scale=…]` from arrows.meta (loaded in standalone output).
- Venn fills: `o.fills = { A: colour, AB: colour, out: colour }`; `regionAt(o, point)` is used by the paint bucket (`editor.paint`).
- The matrix builder lives in `ui/keyboard.js` (`matrixToLatex`, `findMatrix`); labels may contain `\left| \begin{matrix} … \end{matrix} \right.` and a power `^{…}` after a matrix.
- Maths labels are drawn on the canvas by MathJax (`core/mathjax.js`, SVG output, cached): the whole label becomes one TeX expression (text parts → `\\text{}`), so the canvas matches the LaTeX output. `labelWidthEm`/`labelHeightEm` measure maths labels exactly.
- Label boxes in the panel are `<mde-richtext>` (`ui/richtext.js`): text plus equation chips; value = the label string (`$…$`, `$\\displaystyle …$`). Clicking a chip fires `mde-editeq`.
- The equation editor is MathLive (`ui/keyboard.js`, loaded on first use; its fonts are copied to `public/mathlive-fonts/`). Palettes and symbol keys are in `ui/maths-data.js` (MathLive templates: `#0` selection, `#@` previous term, `#?` empty box).
