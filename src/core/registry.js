// Central registry of object types and modules.
// A MODULE groups tools + templates in the sidebar (Shapes, Graphing, Charts ...).
// A TYPE knows how to: create defaults, describe editable fields, render to primitives, expose drag handles.
//
// Type definition:
// {
//   type: 'polygon', label: 'Polygon',
//   space: 'world' | 'graph',        // graph = coordinates are in the units of a parent axes object (obj.axesId)
//   defaults(args, ctx) -> props,
//   fields: [...] | (obj) => [...],  // property-panel schema (see ui/properties.js)
//   render(obj, ctx) -> primitives[],
//   handles(obj, ctx) -> [{ p:[x,y], set(obj, [x,y]) }],   // coords in the type's space
//   translate(obj, dx, dy) -> void   // move whole object (omit to make it immovable)
// }

export const TYPES = {};
export const MODULES = [];

export function registerType(def) {
  if (!def.space) def.space = 'world';
  if (def.translate === undefined) def.translate = (o, dx, dy) => { o.x += dx; o.y += dy; };
  TYPES[def.type] = def;
  return def;
}

export function registerModule(mod) {
  MODULES.push(mod);
  return mod;
}

let idCounter = 1;
export const newId = () => `o${Date.now().toString(36)}${(idCounter++).toString(36)}`;

/** Create a new object of a type with defaults + overrides. */
export function createObject(type, props = {}, args = {}, ctx = null) {
  const def = TYPES[type];
  if (!def) throw new Error(`Unknown type ${type}`);
  const base = def.defaults ? def.defaults(args, ctx) : {};
  return migrateObject({ id: newId(), type, ...structuredClone(base), ...structuredClone(props) });
}

/** Upgrade older data formats (types may define migrate(o)). */
export function migrateObject(o) {
  const def = TYPES[o?.type];
  if (def?.migrate) def.migrate(o);
  return o;
}

export function getFields(obj) {
  const def = TYPES[obj.type];
  if (!def) return [];
  return typeof def.fields === 'function' ? def.fields(obj) : def.fields || [];
}
