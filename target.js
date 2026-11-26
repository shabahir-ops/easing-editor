'use strict';

function followTarget(loadEntry, getCSS) {
  const $ = (id) => document.getElementById(id);
  const apply = $('apply'),
    status = $('apply-status'),
    type = $('timing-type'),
    entry = $('timing-entry');
  let current = null,
    epoch = 0,
    timer,
    busy = false,
    loading = false,
    notice = '',
    refused = '';
  let mode = 'transition',
    index = 0;
  const explain = (err) => err?.message || String(err);
  function paint() {
    const node = current?.node;
    const label = node ? node.name + (node.classes?.[0] ? '.' + node.classes[0] : '') : 'No selection';
    $('selection-name').textContent = label;
    $('selection-name').title = label;
    let reason = current?.reason || refused;
    if (!reason && current?.list) {
      try {
        current.list.merge(index, getCSS());
      } catch (e) {
        reason = explain(e);
      }
    }
    const disabled = busy || loading || !node || !current.list || !!reason;
    apply.toggleAttribute('disabled', disabled);
    $('entry-controls').hidden = node?.kind !== 'element';
    type.toggleAttribute('disabled', busy);
    entry.toggleAttribute('disabled', busy);
    status.textContent = reason || notice || (node ? '' : 'Select an element in Structure to apply.');
  }
  async function read(id, kind, expectedPath) {
    if (!id) return {};
    const [node, page, info] = await Promise.all([
      stacki.node.get({ nodeId: id }),
      stacki.page.get(),
      stacki.app.info(),
    ]);
    const context = { id, node, path: page?.path, mode: kind };
    if (!node) return { ...context, reason: 'The selected element is no longer on this page.' };
    if (expectedPath && expectedPath !== page?.path)
      return { ...context, reason: 'The open page changed. Select the entry again.' };
    if (node.kind !== 'element')
      return { ...context, reason: 'Select an HTML element in Structure to apply.' };
    if (!info?.can?.setStyle) return { ...context, reason: 'This host cannot edit inline styles.' };
    if (!page?.editable || node.editable === false)
      return { ...context, reason: 'This selection is read-only.' };
    try {
      const attrs = node.attributes;
      if (!attrs || (Object.hasOwn(attrs, 'style') && typeof attrs.style !== 'string'))
        throw new Error('The inline style is not a literal CSS string.');
      if (!Object.hasOwn(attrs, 'style')) {
        const file = await stacki.files.read({ path: page.path });
        if (typeof file?.content !== 'string' || file.encoding === 'base64')
          throw new Error('The source of this inline style could not be verified.');
        InlineStyles.checkSource(file.content, node);
      }
      context.css = attrs.style ?? '';
      context.list = InlineStyles.inspect(context.css, kind);
    } catch (e) {
      context.reason = explain(e);
    }
    return context;
  }
  function setEntries() {
    const rows = current?.list?.rows || [];
    entry.hidden = rows.length < 2;
    if (rows.length) {
      const options = rows.map((row, i) => ({ value: String(i), label: i + 1 + ' · ' + row.name }));
      const signature = JSON.stringify(options);
      if (entry.dataset.entries !== signature) {
        entry.options = options;
        entry.dataset.entries = signature;
      }
      if (entry.value !== String(index)) entry.value = String(index);
    }
  }
  function openRow() {
    const row = current?.list?.rows[index];
    if (!row) return;
    const supported = loadEntry(row.value);
    if (row.value && !supported) notice = 'This easing cannot be drawn. Apply replaces this entry.';
  }
  async function refresh(force = false, selection) {
    const ticket = ++epoch;
    loading = true;
    paint();
    try {
      const { nodeId } = selection || (await stacki.selection.get());
      if (ticket !== epoch) return;
      const fresh = await read(nodeId, mode);
      if (ticket !== epoch) return;
      const changed =
        fresh.id !== current?.id || fresh.path !== current?.path || fresh.mode !== current?.mode;
      const oldValue = current?.list?.rows[index]?.value;
      const oldName = current?.list?.rows[index]?.name;
      if (changed || index >= (fresh.list?.rows.length || 0)) index = 0;
      const row = fresh.list?.rows[index];
      if (changed || force || current?.css !== fresh.css) {
        notice = '';
        refused = '';
      }
      current = fresh;
      setEntries();
      if (changed || force || row?.value !== oldValue || row?.name !== oldName) openRow();
    } catch (e) {
      if (ticket === epoch) current = { reason: explain(e) };
    } finally {
      if (ticket === epoch) {
        loading = false;
        paint();
      }
    }
  }
  function queueRefresh() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!busy) refresh();
    }, 70);
  }
  type.addEventListener('change', () => {
    mode = type.value;
    index = 0;
    refresh(true);
  });
  entry.addEventListener('change', () => {
    index = Number(entry.value);
    notice = '';
    refused = '';
    openRow();
    paint();
  });
  apply.addEventListener('click', async () => {
    if (apply.hasAttribute('disabled') || busy || !current?.list) return;
    const chosen = {
      id: current.id,
      path: current.path,
      mode,
      index,
      name: current.list.rows[index].name,
      css: getCSS(),
    };
    const ticket = epoch;
    busy = true;
    notice = '';
    paint();
    try {
      const { nodeId } = await stacki.selection.get();
      if (nodeId !== chosen.id) throw new Error('The selection changed. Choose the timing entry again.');
      const fresh = await read(nodeId, chosen.mode, chosen.path);
      if (!fresh.list) throw new Error(fresh.reason || 'The inline style could not be read.');
      if (fresh.list.rows[chosen.index]?.name !== chosen.name)
        throw new Error('The timing entries changed. Choose the entry again.');
      const css = fresh.list.merge(chosen.index, chosen.css);
      const latest = await stacki.selection.get();
      if (latest.nodeId !== nodeId || epoch !== ticket)
        throw new Error('The selection changed before Apply.');
      if (css !== fresh.css) {
        const result = await stacki.node.setStyle({ nodeId, css, label: 'Apply ' + chosen.mode + ' easing' });
        if (!result?.applied) {
          const reason = result?.reason || 'Stacki could not edit this element.';
          if (
            epoch === ticket &&
            /read.only|not editable|cannot edit|not supported|permission|role/i.test(reason)
          )
            refused = reason;
          throw new Error(reason);
        }
      }
      if (epoch === ticket) {
        current = { ...fresh, css, list: InlineStyles.inspect(css, chosen.mode) };
        notice =
          'Applied to ' +
          (chosen.mode === 'transition' ? 'transition' : 'animation') +
          ' ' +
          (chosen.index + 1) +
          '.';
      }
    } catch (e) {
      if (epoch === ticket) {
        notice = explain(e);
        if (e.code === 'role-denied') refused = notice;
      }
    } finally {
      busy = false;
      paint();
      queueRefresh();
    }
  });
  stacki.on('selection.change', (selection) => {
    clearTimeout(timer);
    refresh(false, selection);
  });
  stacki.on('page.change', queueRefresh);
  stacki.on('project.change', queueRefresh);
  stacki.on('role.change', () => {
    refused = '';
    refresh();
  });
  refresh();
  return {
    edited() {
      notice = '';
      paint();
    },
  };
}
