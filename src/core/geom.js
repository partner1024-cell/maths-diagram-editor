// Small geometry / maths helpers shared by every module.
export const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const mul = (a, k) => [a[0] * k, a[1] * k];
export const len = (a) => Math.hypot(a[0], a[1]);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const norm = (a) => { const l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; };
export const perp = (a) => [-a[1], a[0]];
export const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
export const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const toRad = (d) => (d * Math.PI) / 180;
export const toDeg = (r) => (r * 180) / Math.PI;
export const dirDeg = (d) => [Math.cos(toRad(d)), Math.sin(toRad(d))];
export const angDeg = (v) => toDeg(Math.atan2(v[1], v[0]));
export const polar = (c, r, d) => [c[0] + r * Math.cos(toRad(d)), c[1] + r * Math.sin(toRad(d))];
export const norm360 = (d) => ((d % 360) + 360) % 360;

export function signedArea(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}

export function centroid(pts) {
  const s = pts.reduce((acc, p) => add(acc, p), [0, 0]);
  return mul(s, 1 / (pts.length || 1));
}

/** A "nice" tick step (1, 2, 5 × 10^n) giving roughly `target` intervals. */
export function niceStep(range, target = 8) {
  if (!(range > 0)) return 1;
  const raw = range / target;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / p;
  const m = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return m * p;
}

/** Choose axis limits that include [lo, hi], optionally forcing zero. */
export function niceAxis(lo, hi, target = 8, includeZero = true) {
  if (includeZero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
  if (hi === lo) hi = lo + 1;
  const step = niceStep(hi - lo, target);
  return { min: Math.floor(lo / step + 1e-9) * step, max: Math.ceil(hi / step - 1e-9) * step, step };
}

/** Catmull–Rom spline through points (used for smooth curves; output is a dense polyline). */
export function catmullRom(pts, segs = 12) {
  if (pts.length < 3) return pts.slice();
  const out = [];
  const P = [pts[0], ...pts, pts[pts.length - 1]];
  for (let i = 1; i < P.length - 2; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    for (let s = 0; s < segs; s++) {
      const t = s / segs, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** "3, 4.5, 6" -> [3, 4.5, 6]; blanks become NaN so that gaps are preserved. */
export function parseNums(str) {
  if (str == null) return [];
  return String(str).split(/[,;\n]/).map((s) => s.trim()).filter((s, i, a) => !(s === '' && i === a.length - 1))
    .map((s) => (s === '' ? NaN : Number(s)));
}

export function parseList(str) {
  if (str == null) return [];
  return String(str).split(/[,\n]/).map((s) => s.trim());
}

/** "1,2; 3,4" or one pair per line -> [[1,2],[3,4]] */
export function parsePairs(str) {
  if (!str) return [];
  return String(str).split(/[;\n]/).map((s) => s.trim()).filter(Boolean)
    .map((s) => s.replace(/[()]/g, '').split(/[,\s]+/).filter(Boolean).map(Number))
    .filter((p) => p.length >= 2 && isFinite(p[0]) && isFinite(p[1])).map((p) => [p[0], p[1]]);
}

export function fmtNum(v, dp = 3) {
  if (!isFinite(v)) return '';
  const r = Math.round(v * 10 ** dp) / 10 ** dp;
  return (Object.is(r, -0) ? 0 : r).toString();
}

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
