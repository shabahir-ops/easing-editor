'use strict';

function createGraph(state, onEdit, onCommit, onScrub) {
  const $ = (id) => document.getElementById(id);
  const plot = $('plot');
  const ns = 'http://www.w3.org/2000/svg';
  const fields = ['x1', 'y1', 'x2', 'y2'].map((id) => $(id));
  const pointOnPlot = (p) => ({ x: 200 * p.x, y: 200 - 200 * p.y });
  const pair = (p) => {
    const v = pointOnPlot(p);
    return v.x + ',' + v.y;
  };
  let drag = null,
    typing = null,
    optionCount = 0,
    view = null;
  const originals = new Map();
  function svg(tag, attributes, parent) {
    const el = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
    parent.append(el);
    return el;
  }
  svg('rect', { x: 0, y: 0, width: 200, height: 200, class: 'grid-edge' }, $('grid'));
  for (let i = 1; i < 8; i++) {
    svg('path', { d: 'M' + i * 25 + ',0v200 M0,' + i * 25 + 'h200', class: 'grid-line' }, $('grid'));
  }
  function fit() {
    if (!drag || !view) {
      let low = 0,
        high = 1;
      for (const s of state.segments) {
        for (const p of [s.c1, s.c2, s.end]) {
          low = Math.min(low, p.y);
          high = Math.max(high, p.y);
        }
      }
      const size = (high - low) * 200 + 60;
      view = { x: (200 - size) / 2, y: 200 - high * 200 - 30, size };
      plot.setAttribute('viewBox', [view.x, view.y, size, size].join(' '));
    }
    // The rail endpoints are level with the graph's endpoints, even on an overshoot curve.
    const height = plot.getBoundingClientRect().height;
    $('track').style.height = (height * 200) / view.size + 'px';
    $('track').style.transform = 'translateY(' + height * ((100 - view.y) / view.size - 0.5) + 'px)';
  }
  function grip(group, p, kind, index, unit, selected = false) {
    const { x, y } = pointOnPlot(p);
    const node = svg('g', { class: 'grip', 'data-kind': kind, 'data-index': index }, group);
    if (kind === 'anchor') {
      const r = (selected ? 4.6 : 3.8) * unit;
      svg(
        'rect',
        {
          x: x - r,
          y: y - r,
          width: 2 * r,
          height: 2 * r,
          fill: selected ? 'var(--lime)' : 'var(--paper)',
          stroke: 'var(--lime)',
          'stroke-width': 1.5 * unit,
        },
        node,
      );
    } else {
      svg(
        'circle',
        {
          cx: x,
          cy: y,
          r: 4.7 * unit,
          fill: 'var(--card)',
          stroke: 'var(--lime)',
          'stroke-width': 1.8 * unit,
        },
        node,
      );
    }
    svg('circle', { cx: x, cy: y, r: 10.5 * unit, fill: 'transparent' }, node);
  }
  function coordinate(field) {
    const key = 'c' + field.id[1],
      axis = field.id[0];
    return { handle: state.segments[state.segment][key], axis };
  }
  function fieldValue(n) {
    if (Math.abs(n) > 1e6) return String(n);
    const text = Number(n.toFixed(6)).toString();
    return text.includes('.') && text.split('.')[1].length >= 2 ? text : Number(text).toFixed(2);
  }
  function syncFields() {
    for (const field of fields) {
      if (field === typing) continue;
      const { handle, axis } = coordinate(field);
      const text = fieldValue(handle[axis]);
      if (field.value !== text) field.value = text;
      field.parentElement.removeAttribute('data-invalid');
    }
  }
  function render() {
    const segments = state.segments,
      index = state.segment;
    fit();
    const unit = 1 / (plot.getScreenCTM()?.a || 1);
    for (const id of ['tangents', 'lines', 'targets', 'vertices']) $(id).replaceChildren();
    const s = segments[index],
      a = Curve.start(segments, index);
    svg(
      'path',
      { d: 'M' + pair(a) + ' L' + pair(s.c1) + ' M' + pair(s.end) + ' L' + pair(s.c2), class: 'tangent' },
      $('tangents'),
    );
    svg('path', { id: 'curve-path', d: Curve.path(segments, pointOnPlot), class: 'curve-path' }, $('lines'));
    for (const [i, segment] of segments.entries()) {
      const d =
        'M' +
        pair(Curve.start(segments, i)) +
        ' C' +
        [segment.c1, segment.c2, segment.end].map(pair).join(' ');
      svg('path', { d, class: 'curve-hit', 'data-kind': 'line', 'data-index': i }, $('targets'));
    }
    for (const p of [Curve.origin, segments.at(-1).end]) {
      const { x, y } = pointOnPlot(p);
      svg(
        'rect',
        {
          x: x - 2.3 * unit,
          y: y - 2.3 * unit,
          width: 4.6 * unit,
          height: 4.6 * unit,
          fill: 'var(--lime)',
          'pointer-events': 'none',
        },
        $('vertices'),
      );
    }
    for (let i = 0; i < segments.length - 1; i++)
      grip($('vertices'), segments[i].end, 'anchor', i, unit, i === state.anchor);
    for (const key of ['c1', 'c2']) grip($('vertices'), s[key], key, index, unit);
    plot.dataset.tool = state.tool;
    $('arrow').setAttribute('aria-pressed', state.tool === 'arrow');
    $('pencil').setAttribute('aria-pressed', state.tool === 'pencil');
    document.querySelector('.segment-controls').hidden = segments.length === 1;
    if (optionCount !== segments.length) {
      $('segment').options = segments.map((_, i) => ({
        value: String(i),
        label: 'Segment ' + (i + 1) + ' of ' + segments.length,
      }));
      optionCount = segments.length;
    }
    if ($('segment').value !== String(index)) $('segment').value = String(index);
    $('delete-anchor').disabled = state.anchor === null;
    syncFields();
  }
  function position(event) {
    const matrix = plot.getScreenCTM();
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return Curve.point(p.x / 200, 1 - p.y / 200);
  }
  function closestParameter(index, p) {
    const a = Curve.start(state.segments, index),
      s = state.segments[index];
    const distance = (t) => {
      const v = Curve.at(a, s, t);
      return (v.x - p.x) ** 2 + (v.y - p.y) ** 2;
    };
    let best = Curve.parameter(a, s, p.x);
    for (let i = 0; i <= 40; i++) if (distance(i / 40) < distance(best)) best = i / 40;
    let lo = Math.max(0, best - 0.025),
      hi = Math.min(1, best + 0.025);
    for (let i = 0; i < 32; i++) {
      const l = (2 * lo + hi) / 3,
        r = (lo + 2 * hi) / 3;
      if (distance(l) < distance(r)) hi = r;
      else lo = l;
    }
    const refined = (lo + hi) / 2;
    return distance(best) <= distance(refined) ? best : refined;
  }
  function pointerDown(event) {
    if (event.button !== 0 || drag) return;
    event.preventDefault();
    plot.focus({ preventScroll: true });
    const target = event.target.closest('[data-kind]');
    let kind = target?.dataset.kind ?? 'scrub';
    let index = Number(target?.dataset.index ?? state.segment);
    const before = structuredClone(state.segments);
    const p = position(event);
    let changed = false;
    if (kind === 'line' && state.tool === 'pencil') {
      const anchor = Curve.split(state.segments, index, closestParameter(index, p));
      if (anchor === null) return;
      index = anchor;
      kind = 'anchor';
      changed = true;
    }
    if (kind === 'line') kind = 'scrub';
    state.segment = index;
    state.anchor = kind === 'anchor' ? index : null;
    // Preserve the offset inside the generous hit target so handles never jump on pickup.
    const s = state.segments[index];
    const grabbed = kind === 'anchor' ? s.end : s[kind];
    drag = {
      pointer: event.pointerId,
      kind,
      index,
      before,
      changed,
      ox: grabbed ? grabbed.x - p.x : 0,
      oy: grabbed ? grabbed.y - p.y : 0,
    };
    plot.setPointerCapture(event.pointerId);
    plot.classList.toggle('dragging', kind !== 'scrub');
    if (kind === 'scrub') onScrub(Curve.clamp(p.x, 0, 1));
    render();
    if (changed) onEdit();
  }
  function pointerMove(event) {
    if (!drag || event.pointerId !== drag.pointer) return;
    const p = position(event);
    if (drag.kind === 'scrub') {
      onScrub(Curve.clamp(p.x, 0, 1));
      return;
    }
    p.x += drag.ox;
    p.y += drag.oy;
    const s = state.segments[drag.index];
    if (drag.kind === 'anchor') Curve.moveAnchor(state.segments, drag.index, p);
    else {
      const a = Curve.start(state.segments, drag.index);
      s[drag.kind] = Curve.point(Curve.clamp(p.x, a.x, s.end.x), p.y);
    }
    drag.changed = true;
    render();
    onEdit();
  }
  function finish(event, cancelled) {
    if (!drag || event.pointerId !== drag.pointer) return;
    const held = drag;
    drag = null;
    if (plot.hasPointerCapture(event.pointerId)) plot.releasePointerCapture(event.pointerId);
    plot.classList.remove('dragging');
    if (cancelled && held.changed) {
      state.segments = held.before;
      state.segment = Math.min(held.index, state.segments.length - 1);
      state.anchor = null;
      onEdit();
    }
    render();
    if (!cancelled && held.changed && Curve.path(held.before) !== Curve.path(state.segments)) onCommit(true);
  }
  plot.addEventListener('pointerdown', pointerDown);
  plot.addEventListener('pointermove', pointerMove);
  plot.addEventListener('pointerup', (e) => finish(e, false));
  plot.addEventListener('pointercancel', (e) => finish(e, true));
  plot.addEventListener('lostpointercapture', (e) => finish(e, true));
  function removeSelected() {
    if (state.anchor === null) return;
    Curve.removeAnchor(state.segments, state.anchor);
    state.segment = Math.min(state.anchor, state.segments.length - 1);
    state.anchor = null;
    render();
    onEdit();
    onCommit(true);
  }
  plot.addEventListener('keydown', (e) => {
    if (['Backspace', 'Delete'].includes(e.key) && state.anchor !== null) {
      e.preventDefault();
      removeSelected();
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      onCommit(false);
    }
  });
  $('delete-anchor').addEventListener('click', removeSelected);
  $('segment').addEventListener('change', () => {
    state.segment = Number($('segment').value);
    state.anchor = null;
    render();
  });
  for (const tool of ['arrow', 'pencil'])
    $(tool).addEventListener('click', () => {
      state.tool = tool;
      render();
    });
  function commitField(field, enter) {
    const { handle, axis } = coordinate(field);
    const changed = originals.has(field) && originals.get(field) !== handle[axis];
    originals.set(field, handle[axis]);
    typing = null;
    syncFields();
    if (changed || enter) onCommit(changed);
  }
  for (const field of fields) {
    field.addEventListener('focusin', () => {
      const { handle, axis } = coordinate(field);
      originals.set(field, handle[axis]);
      typing = field;
    });
    field.addEventListener('input', () => {
      const text = field.value.trim(),
        value = Number(text);
      const { handle, axis } = coordinate(field);
      const a = Curve.start(state.segments, state.segment),
        s = state.segments[state.segment];
      if (!originals.has(field)) originals.set(field, handle[axis]);
      const valid =
        Curve.numeric.test(text) &&
        Number.isFinite(value * 1000) &&
        (axis === 'y' || (value >= a.x && value <= s.end.x));
      typing = field;
      field.parentElement.toggleAttribute('data-invalid', !valid);
      if (!valid || handle[axis] === value) return;
      handle[axis] = value;
      render();
      onEdit();
    });
    field.addEventListener('focusout', () => commitField(field, false));
    field.addEventListener('change', () => commitField(field, false));
    field.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        commitField(field, true);
      }
    });
  }
  new ResizeObserver(render).observe(plot);
  function resetInteraction() {
    if (drag && plot.hasPointerCapture(drag.pointer)) plot.releasePointerCapture(drag.pointer);
    drag = null;
    typing = null;
    originals.clear();
    plot.classList.remove('dragging');
  }
  return { render, resetInteraction };
}
