'use strict';

// Every point is in absolute, normalized time/progress space, including segment handles.
const Curve = (() => {
  const origin = Object.freeze({ x: 0, y: 0 });
  const point = (x, y) => ({ x, y });
  const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
  const start = (segments, index) => (index ? segments[index - 1].end : origin);
  const cubic = (x1, y1, x2, y2) => [{ c1: point(x1, y1), c2: point(x2, y2), end: point(1, 1) }];
  const mix = (a, b, t) => point(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
  const number = '[+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[+-]?\\d+)?';
  const numeric = new RegExp('^' + number + '$', 'i');
  function validPoint(p) {
    return p && Number.isFinite(p.x) && Number.isFinite(p.y * 1000);
  }
  function valid(segments) {
    if (!Array.isArray(segments) || segments.length === 0) return false;
    let left = 0;
    for (const { c1, c2, end } of segments) {
      if (
        ![c1, c2, end].every(validPoint) ||
        end.x <= left ||
        end.x > 1 ||
        c1.x < left ||
        c2.x < left ||
        c1.x > end.x ||
        c2.x > end.x
      )
        return false;
      left = end.x;
    }
    const last = segments.at(-1).end;
    return last.x === 1 && last.y === 1;
  }
  function path(segments, project = (p) => p) {
    const pair = (p) => {
      const { x, y } = project(p);
      return x + ',' + y;
    };
    return 'M' + pair(origin) + segments.map((s) => ' C' + [s.c1, s.c2, s.end].map(pair).join(' ')).join('');
  }
  function fromPath(source) {
    if (typeof source !== 'string' || !/^M0,0\s+C/.test(source)) return null;
    const segments = [];
    for (const chunk of source.slice(4).trim().slice(1).split('C')) {
      const tokens = chunk.trim().split(/[\s,]+/);
      if (tokens.length !== 6 || !tokens.every((v) => numeric.test(v))) return null;
      const [x1, y1, x2, y2, x, y] = tokens.map(Number);
      segments.push({ c1: point(x1, y1), c2: point(x2, y2), end: point(x, y) });
    }
    return valid(segments) ? segments : null;
  }
  function component(a, b, c, d, t) {
    const u = 1 - t;
    return u * u * u * a + 3 * u * t * (u * b + t * c) + t * t * t * d;
  }
  function at(a, s, t) {
    return point(component(a.x, s.c1.x, s.c2.x, s.end.x, t), component(a.y, s.c1.y, s.c2.y, s.end.y, t));
  }
  function parameter(a, s, x) {
    if (x <= a.x) return 0;
    if (x >= s.end.x) return 1;
    let lo = 0,
      hi = 1;
    for (let i = 0; i < 54; i++) {
      const t = (lo + hi) / 2;
      const bx = component(a.x, s.c1.x, s.c2.x, s.end.x, t);
      if (bx === x) return t;
      if (bx < x) lo = t;
      else hi = t;
    }
    return (lo + hi) / 2;
  }
  function evaluate(segments, x) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0,
      hi = segments.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (segments[mid].end.x < x) lo = mid + 1;
      else hi = mid;
    }
    const a = start(segments, lo),
      s = segments[lo];
    return component(a.y, s.c1.y, s.c2.y, s.end.y, parameter(a, s, x));
  }
  function linear(segments) {
    const stops = ['0'];
    for (let n = 2; n < 100; n += 2)
      stops.push(Number(evaluate(segments, n / 100).toFixed(4)) + ' ' + n + '%');
    return 'linear(' + [...stops, '1'].join(', ') + ')';
  }
  function output(segments, format) {
    if (format === 'gsap') return 'CustomEase.create("customEase", "' + path(segments) + '");';
    if (format === 'linear' || segments.length > 1) return linear(segments);
    const { c1, c2 } = segments[0];
    return 'cubic-bezier(' + [c1.x, c1.y, c2.x, c2.y].join(', ') + ')';
  }
  function halves(a, s, t) {
    const p = mix(a, s.c1, t),
      q = mix(s.c1, s.c2, t),
      r = mix(s.c2, s.end, t);
    const v = mix(p, q, t),
      w = mix(q, r, t);
    return [
      { c1: p, c2: v, end: mix(v, w, t) },
      { c1: w, c2: r, end: s.end },
    ];
  }
  // Crossed handles can leave a subdivided control polygon outside its new time interval.
  // One more exact subdivision keeps the shape and gives each editable handle a legal range.
  function boundedParts(a, s) {
    if ([s.c1, s.c2].every((p) => p.x >= a.x && p.x <= s.end.x)) return [s];
    const [left, right] = halves(a, s, 0.5);
    return [...boundedParts(a, left), ...boundedParts(left.end, right)];
  }
  function split(segments, index, t) {
    const s = segments[index],
      a = start(segments, index);
    const [left, right] = halves(a, s, t);
    if (Math.min(left.end.x - a.x, s.end.x - left.end.x) < 1e-9) return null;
    const before = boundedParts(a, left),
      after = boundedParts(left.end, right);
    segments.splice(index, 1, ...before, ...after);
    return index + before.length - 1;
  }
  function moveAnchor(segments, index, next) {
    const a = start(segments, index),
      left = segments[index],
      right = segments[index + 1];
    const old = left.end,
      end = right.end;
    const margin = Math.min(0.00001, (old.x - a.x) / 2, (end.x - old.x) / 2);
    const x = clamp(next.x, a.x + margin, end.x - margin);
    const dx = x - old.x,
      dy = next.y - old.y;
    left.c1.x = clamp(left.c1.x, a.x, x);
    left.c2 = point(clamp(left.c2.x + dx, a.x, x), left.c2.y + dy);
    right.c1 = point(clamp(right.c1.x + dx, x, end.x), right.c1.y + dy);
    right.c2.x = clamp(right.c2.x, x, end.x);
    left.end = point(x, next.y);
  }
  function removeAnchor(segments, index) {
    const left = segments[index],
      right = segments[index + 1];
    segments.splice(index, 2, { c1: left.c1, c2: right.c2, end: right.end });
  }
  // CSS linear() positions can be implicit or doubled. Strictly increasing stops
  // with fixed endpoints are exactly representable by straight cubic segments.
  function fromLinear(body) {
    const stops = [];
    for (const item of body.split(',')) {
      const [y, ...positions] = item.trim().split(/\s+/);
      if (!numeric.test(y) || positions.length > 2) return null;
      if (!positions.length) stops.push(point(null, +y));
      for (const token of positions) {
        if (!token.endsWith('%') || !numeric.test(token.slice(0, -1))) return null;
        stops.push(point(parseFloat(token) / 100, +y));
      }
    }
    if (stops.length < 2 || stops[0].y !== 0 || stops.at(-1).y !== 1) return null;
    stops[0].x ??= 0;
    stops.at(-1).x ??= 1;
    if (stops[0].x !== 0 || stops.at(-1).x !== 1) return null;
    let left = 0;
    for (let i = 1; i < stops.length; i++) {
      if (stops[i].x === null) continue;
      if (stops[i].x <= stops[left].x) return null;
      for (let j = left + 1; j < i; j++) stops[j].x = mix(stops[left], stops[i], (j - left) / (i - left)).x;
      left = i;
    }
    const segments = stops
      .slice(1)
      .map((end, i) => ({ c1: mix(stops[i], end, 1 / 3), c2: mix(stops[i], end, 2 / 3), end }));
    return valid(segments) ? segments : null;
  }
  function fromCSS(value) {
    const v = value.trim().toLowerCase();
    const keywords = {
      linear: [0, 0, 1, 1],
      ease: [0.25, 0.1, 0.25, 1],
      'ease-in': [0.42, 0, 1, 1],
      'ease-out': [0, 0, 0.58, 1],
      'ease-in-out': [0.42, 0, 0.58, 1],
    };
    if (Object.hasOwn(keywords, v)) return cubic(...keywords[v]);
    if (v.startsWith('linear(') && v.endsWith(')')) return fromLinear(v.slice(7, -1));
    const match = /^cubic-bezier\(([^()]*)\)$/.exec(v);
    if (!match) return null;
    const tokens = match[1].split(',').map((s) => s.trim());
    if (tokens.length !== 4 || !tokens.every((s) => numeric.test(s))) return null;
    const c = cubic(...tokens.map(Number));
    return valid(c) ? c : null;
  }
  return {
    origin,
    point,
    clamp,
    start,
    cubic,
    path,
    fromPath,
    at,
    evaluate,
    parameter,
    linear,
    output,
    split,
    moveAnchor,
    removeAnchor,
    fromCSS,
    numeric,
  };
})();
