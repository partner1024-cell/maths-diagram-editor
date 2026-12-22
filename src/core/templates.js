// Turn a template definition ({ name, build() -> [{ type, props, args, ref }] }) into real objects.
// Props may reference another object of the same template with '@ref' (e.g. axesId: '@ax').
import { TYPES, createObject, migrateObject } from './registry.js';
import { makeContext, renderObject } from './scene.js';
import { primsBBox } from './render-svg.js';

export function instantiateTemplate(tpl, at = null) {
  const refs = {}, objs = [];
  for (const spec of tpl.build()) {
    const o = createObject(spec.type, {}, { ...(spec.args || {}), at: [0, 0] });
    Object.assign(o, structuredClone(spec.props || {}));
    migrateObject(o);
    if (spec.ref) refs[spec.ref] = o.id;
    objs.push(o);
  }
  // resolve '@ref' strings anywhere inside the objects (e.g. axesId: '@ax', slot refs { id: '@c', part: 'pt:A' })
  const fix = (v) => {
    if (typeof v === 'string' && v[0] === '@' && refs[v.slice(1)]) return refs[v.slice(1)];
    if (Array.isArray(v)) return v.map(fix);
    if (v && typeof v === 'object') { for (const k of Object.keys(v)) v[k] = fix(v[k]); }
    return v;
  };
  objs.forEach((o) => { for (const k of Object.keys(o)) if (k !== 'id') o[k] = fix(o[k]); });
  if (at) centreObjects(objs, at);
  return objs;
}

/** Move objects so their drawing is centred on `at`, by whole centimetres (so they stay on the dot grid). */
export function centreObjects(objs, at) {
  const ctx = makeContext(objs);
  const [x0, y0, x1, y1] = primsBBox(objs.flatMap((o) => renderObject(o, ctx)));
  if (!isFinite(x0)) return objs;
  const dx = Math.round(at[0] - (x0 + x1) / 2), dy = Math.round(at[1] - (y0 + y1) / 2);
  objs.forEach((o) => { const def = TYPES[o.type]; if (def.space !== 'graph' && def.translate) def.translate(o, dx, dy); });
  return objs;
}
