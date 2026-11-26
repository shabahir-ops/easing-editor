'use strict';

(() => {
  const $ = (id) => document.getElementById(id);
  const state = {
    segments: structuredClone(presets[0].segments),
    base: presets[0],
    segment: 0,
    anchor: null,
    tool: 'arrow',
    format: 'linear',
    duration: 0.8,
    demo: 'text',
  };
  const pop = $('function-pop');
  let mine = [],
    copyFeedback,
    messageTimer,
    saving = false,
    savePath = '',
    libraryVersion = 0,
    target;
  const tabs = $('formats');
  const motion = createMotion(state);
  const graph = createGraph(
    state,
    edited,
    (changed) => {
      showFunction();
      if (changed) motion.play();
    },
    motion.scrub,
  );
  const tileMap = new Map();
  const groupKey = (p) => JSON.stringify([p.group, p.name]);
  const known = () => [...mine, ...presets];
  function notify(message) {
    clearTimeout(messageTimer);
    $('message').textContent = message;
    $('message').hidden = false;
    messageTimer = setTimeout(() => {
      $('message').hidden = true;
    }, 4000);
  }
  function getCSS() {
    return Curve.output(state.segments, state.format === 'linear' ? 'linear' : 'css');
  }
  function updateOutput() {
    const linear = state.format === 'linear',
      gsap = state.format === 'gsap';
    const label = gsap
      ? 'GSAP CustomEase'
      : linear
        ? 'CSS linear()'
        : state.segments.length > 1
          ? 'Multi-segment curve · CSS linear()'
          : 'CSS cubic-bezier()';
    const text = Curve.output(state.segments, state.format);
    $('format-label').textContent = label;
    $('pop-format').textContent = label;
    $('code').textContent = text;
    $('pop-code').textContent = text;
    $('gsap-note').hidden = !gsap;
    resetCopy();
    placeFunction();
  }
  function updateIdentity() {
    const pristine = state.base && Curve.path(state.base.segments) === Curve.path(state.segments);
    const active = pristine ? groupKey(state.base) : '';
    $('group-name').textContent = pristine ? state.base.group : 'Custom easing';
    $('curve-name').textContent = state.base ? state.base.name + (pristine ? '' : ' edit') : 'Custom';
    for (const [key, tile] of tileMap) tile.setAttribute('aria-pressed', String(key === active));
  }
  function edited() {
    updateOutput();
    updateIdentity();
    motion.draw();
    target?.edited();
  }
  function useCurve(segments, base) {
    graph.resetInteraction();
    state.segments = structuredClone(segments);
    state.base = base;
    state.segment = 0;
    state.anchor = null;
    graph.render();
    motion.rest();
    edited();
  }
  function usePreset(p) {
    useCurve(p.segments, p);
  }
  function loadEntry(css) {
    if (!css) {
      usePreset(presets[0]);
      return true;
    }
    const value = css.replace(/\/\*[\s\S]*?\*\//g, '').trim();
    const segments = Curve.fromCSS(value);
    if (!segments) {
      usePreset(presets[0]);
      return false;
    }
    // Keep imported linear() stops exact, including the straight intervals between them.
    const exact = known().find((p) => Curve.path(p.segments) === Curve.path(segments));
    if (exact) usePreset(exact);
    else useCurve(segments, null);
    return true;
  }
  $('reset').addEventListener('click', () => usePreset(state.base || presets[0]));
  tabs.addEventListener('change', () => {
    state.format = tabs.value;
    updateOutput();
    target?.edited();
  });

  function placeFunction() {
    if (!pop.matches(':popover-open')) return;
    const rect = document.querySelector('.code-panel').getBoundingClientRect();
    const w = Math.min(356, innerWidth - 16),
      gap = 7;
    const rightRoom = innerWidth - rect.right - 15;
    const side = rightRoom >= 232;
    const width = side ? Math.min(w, rightRoom) : Math.min(w, rect.width);
    pop.style.width = width + 'px';
    const height = pop.offsetHeight;
    // In a narrow dock reserve space immediately below the code. The panel
    // scrolls with its anchor and can never cover the coordinate fields.
    $('function-space').style.height = (side ? 0 : height + gap) + 'px';
    const x = side ? rect.right + gap : rect.right - width;
    pop.style.left = Curve.clamp(x, 8, innerWidth - pop.offsetWidth - 8) + 'px';
    pop.style.top =
      (side ? Curve.clamp(rect.top, 8, Math.max(8, innerHeight - height - 8)) : rect.bottom + gap) + 'px';
  }
  function showFunction() {
    if (!pop.matches(':popover-open')) pop.showPopover();
    $('show-function').setAttribute('aria-expanded', 'true');
    placeFunction();
  }
  function hideFunction() {
    if (pop.matches(':popover-open')) pop.hidePopover();
    $('function-space').style.height = '0px';
    $('show-function').setAttribute('aria-expanded', 'false');
  }
  $('show-function').addEventListener('click', () =>
    pop.matches(':popover-open') ? hideFunction() : showFunction(),
  );
  $('close-function').addEventListener('click', hideFunction);
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (!pop.matches(':popover-open') || pop.contains(event.target)) return;
      // Graph edits and format changes update this same non-modal surface in place.
      if (!event.target.closest('#show-function, #plot, #formats, .number-field, #segment, #delete-anchor'))
        hideFunction();
    },
    true,
  );
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && pop.matches(':popover-open')) {
      event.preventDefault();
      hideFunction();
    }
  });
  window.addEventListener('resize', placeFunction);
  window.addEventListener('blur', hideFunction);
  document.addEventListener('scroll', placeFunction, { capture: true, passive: true });
  function resetCopy() {
    clearTimeout(copyFeedback);
    for (const id of ['copy', 'pop-copy']) $(id).removeAttribute('label');
  }
  async function copy() {
    const text = $('code').textContent;
    try {
      const result = await stacki.clipboard.write({ text });
      if (!result?.applied) throw new Error(result?.reason || 'Stacki could not copy the function.');
      if (text !== $('code').textContent) return;
      for (const id of ['copy', 'pop-copy']) $(id).setAttribute('label', 'Copied');
      clearTimeout(copyFeedback);
      copyFeedback = setTimeout(resetCopy, 1300);
    } catch (e) {
      notify(e.message || 'Copy failed.');
    }
  }
  $('copy').addEventListener('click', copy);
  $('pop-copy').addEventListener('click', copy);

  function buildTile(p) {
    const wrap = document.createElement('div');
    wrap.className = 'tile-wrap';
    const button = document.createElement('button');
    button.className = 'tile';
    button.title = p.group + ' / ' + p.name;
    button.setAttribute('aria-label', button.title);
    const ns = 'http://www.w3.org/2000/svg';
    const thumb = document.createElementNS(ns, 'svg');
    thumb.setAttribute('class', 'thumb');
    thumb.setAttribute('aria-hidden', 'true');
    const values = p.segments.flatMap((s) => [s.c1.y, s.c2.y, s.end.y]);
    const low = Math.min(0, ...values),
      high = Math.max(1, ...values);
    const size = Math.max(1, high - low) + 0.12;
    thumb.setAttribute('viewBox', [(1 - size) / 2, 1 - high - 0.06, size, size].join(' '));
    const path = document.createElementNS(ns, 'path');
    path.setAttribute(
      'd',
      Curve.path(p.segments, (v) => Curve.point(v.x, 1 - v.y)),
    );
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.55');
    path.setAttribute('vector-effect', 'non-scaling-stroke');
    path.setAttribute('stroke-linecap', 'round');
    thumb.append(path);
    const check = document.createElementNS(ns, 'svg');
    check.setAttribute('class', 'icon check');
    check.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(ns, 'use');
    use.setAttribute('href', '#i-check');
    check.append(use);
    const name = document.createElement('span');
    name.className = 'tile-title';
    name.textContent = p.name;
    button.append(thumb, name, check);
    wrap.append(button);
    button.addEventListener('click', () => usePreset(p));
    tileMap.set(groupKey(p), button);
    if (p.key) {
      const menu = document.createElement('stacki-menu');
      menu.setAttribute('label', 'Manage ' + p.name);
      menu.setAttribute('icon', 'more');
      menu.items = [{ value: 'remove', label: 'Remove preset', icon: 'trash', danger: true }];
      menu.addEventListener('select', () => removePreset(p, menu));
      wrap.append(menu);
    }
    return wrap;
  }
  function drawLibrary() {
    const groups = new Map();
    for (const p of known()) {
      if (!groups.has(p.group)) groups.set(p.group, []);
      groups.get(p.group).push(p);
    }
    const fragment = document.createDocumentFragment();
    tileMap.clear();
    for (const [group, entries] of groups) {
      const section = document.createElement('section');
      section.className = 'preset-group';
      const title = document.createElement('h2');
      title.textContent = group;
      const tiles = document.createElement('div');
      tiles.className = 'tiles';
      for (const p of entries) tiles.append(buildTile(p));
      section.append(title, tiles);
      fragment.append(section);
    }
    $('preset-groups').replaceChildren(fragment);
    updateIdentity();
  }
  const scope = 'local';
  async function readMine() {
    const version = ++libraryVersion;
    const result = [],
      { keys } = await stacki.storage.keys({ scope });
    const savedKeys = keys.filter((k) => k.startsWith('presets/'));
    for (let i = 0; i < savedKeys.length; i += 6) {
      const batch = await Promise.all(
        savedKeys.slice(i, i + 6).map(async (key) => {
          const stored = await stacki.storage.get({ key, scope });
          if (!stored.value) return null;
          const record = JSON.parse(stored.value);
          const segments = Curve.fromPath(record.path);
          if (!segments || typeof record.name !== 'string')
            throw new Error('A saved preset could not be read.');
          return { group: 'My easings', name: record.name, segments, key };
        }),
      );
      result.push(...batch.filter(Boolean));
    }
    if (version !== libraryVersion) return;
    mine = result.sort((a, b) => a.name.localeCompare(b.name));
    if (state.base?.key && !mine.some((p) => p.key === state.base.key)) state.base = null;
    drawLibrary();
  }
  function nameKey(name) {
    const bytes = new TextEncoder().encode(name);
    if (bytes.length > 84) throw new Error('Choose a shorter preset name.');
    return (
      'presets/' +
      btoa(String.fromCharCode(...bytes))
        .replaceAll('+', '-')
        .replaceAll('/', '_')
        .replace(/=+$/, '')
    );
  }
  $('save').addEventListener('click', () => {
    hideFunction();
    savePath = Curve.path(state.segments);
    $('preset-name').value = '';
    $('save-error').textContent = '';
    $('save-dialog').showModal();
    $('preset-name').querySelector('input')?.focus();
  });
  $('cancel-save').addEventListener('click', () => {
    if (!saving) $('save-dialog').close();
  });
  $('save-dialog').addEventListener('cancel', (e) => {
    if (saving) e.preventDefault();
  });
  async function save() {
    if (saving) return;
    saving = true;
    $('confirm-save').setAttribute('disabled', '');
    try {
      const name = $('preset-name').value.trim().normalize('NFC');
      if (!name) throw new Error('Enter a preset name.');
      const key = nameKey(name);
      if ((await stacki.storage.get({ key, scope })).value != null)
        throw new Error('A preset already has this name.');
      const result = await stacki.storage.set({
        key,
        scope,
        value: JSON.stringify({ name, path: savePath }),
      });
      if (!result?.applied) throw new Error(result?.reason || 'Stacki could not save this preset.');
      await readMine();
      const saved = mine.find((p) => p.key === key);
      if (saved && Curve.path(state.segments) === savePath) usePreset(saved);
      $('save-dialog').close();
      $('preset-groups').scrollTop = 0;
    } catch (e) {
      $('save-error').textContent = e.message;
    } finally {
      saving = false;
      $('confirm-save').removeAttribute('disabled');
    }
  }
  $('confirm-save').addEventListener('click', save);
  $('preset-name').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      save();
    }
  });
  async function removePreset(p, anchor) {
    const confirmed = await stackiConfirm({
      title: 'Remove preset?',
      message: 'Remove “' + p.name + '” from My easings?',
      confirmLabel: 'Remove',
      tone: 'danger',
      anchor,
    });
    if (confirmed !== true) return;
    try {
      const result = await stacki.storage.remove({ key: p.key, scope });
      if (!result?.applied) throw new Error(result?.reason || 'Stacki could not remove this preset.');
      await readMine();
    } catch (e) {
      notify(e.message);
    }
  }
  drawLibrary();
  graph.render();
  motion.rest();
  updateOutput();
  stacki.on('storage.change', (e) => {
    if (e.scope === scope && e.origin !== 'self') readMine().catch((e) => notify(e.message));
  });
  readMine().catch((e) => notify(e.message));
  target = followTarget(loadEntry, getCSS);
})();
