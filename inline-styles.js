'use strict';

const InlineStyles = (() => {
  const fail = (reason) => {
    throw new Error(reason);
  };
  const malformed = () => fail('The inline style has incomplete CSS. Finish it before applying.');
  const uncomment = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ');
  // Split only at the declaration/list/token boundary, never inside a string,
  // CSS function, URL, comment or custom-property block. Keep the original bytes.
  function split(source, separator) {
    const result = [],
      closes = [];
    let quote = '',
      from = 0;
    for (let i = 0; i < source.length; i++) {
      const c = source[i];
      if (c === '\\') {
        i++;
        continue;
      }
      if (quote) {
        if (c === quote) quote = '';
        continue;
      }
      if (c === '"' || c === "'") {
        quote = c;
        continue;
      }
      if (c === '/' && source[i + 1] === '*') {
        i = source.indexOf('*/', i + 2);
        if (i < 0) malformed();
        i++;
        continue;
      }
      if ('([{'.includes(c)) {
        closes.push({ '(': ')', '[': ']', '{': '}' }[c]);
        continue;
      }
      if (')]}'.includes(c)) {
        if (closes.pop() !== c) malformed();
        continue;
      }
      if (!closes.length && (separator === ' ' ? /\s/.test(c) : c === separator)) {
        result.push(source.slice(from, i));
        from = i + 1;
      }
    }
    if (quote || closes.length) malformed();
    result.push(source.slice(from));
    return result;
  }
  const unresolved = /\b(?:var|env|attr|if)\s*\(|^(?:inherit|initial|unset|revert|revert-layer)$/i;
  function declaration(name, value) {
    const style = document.createElement('span').style;
    style.setProperty(name, value);
    if (!style.length) fail('Stacki cannot safely interpret the inline ' + name + ' declaration.');
    return style;
  }
  function inspect(css, kind) {
    const chunks = split(css, ';');
    const timing = kind + '-timing-function';
    const names = kind === 'transition' ? 'transition-property' : 'animation-name';
    const active = new Map();
    function assign(key, rule) {
      if (!active.get(key)?.important || rule.important) active.set(key, rule);
    }
    for (const [index, chunk] of chunks.entries()) {
      if (!uncomment(chunk).trim()) continue;
      const colon = split(chunk, ':')[0].length;
      if (colon === chunk.length) malformed();
      const name = uncomment(chunk.slice(0, colon))
        .trim()
        .toLowerCase()
        .replace(/^-webkit-/, '');
      if (name.includes('\\') || name === 'all')
        fail('A CSS reset or escaped property makes the timing list ambiguous.');
      if (![kind, timing, names, kind + '-delay', kind + '-duration'].includes(name)) continue;
      const raw = chunk.slice(colon + 1);
      // Locate the priority, including comments, without losing the declaration's prefix/suffix.
      const priority = /!\s*(?:(?:\/\*[\s\S]*?\*\/)\s*)*important(?:\s|\/\*[\s\S]*?\*\/)*$/i.exec(raw);
      const body = priority ? raw.slice(0, priority.index) : raw;
      const rule = {
        index,
        colon,
        important: !!priority,
        suffix: priority ? raw.slice(priority.index) : '',
        body,
        name,
      };
      if (name === kind) {
        for (const key of [timing, names, kind + '-delay', kind + '-duration']) assign(key, rule);
      } else assign(name, rule);
    }
    const parsed = new Map();
    function entries(rule, key) {
      if (!rule) return [];
      if (!parsed.has(rule)) {
        const values = split(rule.body, ',').map((s) => s.trim());
        const decoded = values.map((raw) => {
          const text = uncomment(raw).trim();
          if (unresolved.test(text)) fail('This timing list depends on a CSS variable or inherited value.');
          const cssom = declaration(rule.name, text);
          if (rule.name !== kind) return { [rule.name]: raw };
          const effective = cssom.getPropertyValue(timing);
          // Use the browser to disambiguate keywords in the shorthand, but take the
          // actual token from source. CSSOM serialization can round a sibling's numbers.
          const literal = split(text, ' ')
            .filter(Boolean)
            .find((token) => {
              const probe = document.createElement('span').style;
              probe.setProperty(timing, token);
              return probe.getPropertyValue(timing) === effective;
            });
          return {
            [timing]: literal,
            [names]: cssom.getPropertyValue(names),
            [kind + '-delay']: cssom.getPropertyValue(kind + '-delay'),
            [kind + '-duration']: cssom.getPropertyValue(kind + '-duration'),
          };
        });
        parsed.set(rule, decoded);
      }
      return parsed.get(rule).map((r) => r[key]);
    }
    const timingRule = active.get(timing);
    const functions = entries(timingRule, timing);
    const identifiers = entries(active.get(names), names);
    // Named properties/keyframes define the participating effects. A duration
    // taken from a variable does not obscure a known list of named effects.
    const unnamedCount = identifiers.length
      ? 0
      : Math.max(
          entries(active.get(kind + '-duration'), kind + '-duration').length,
          entries(active.get(kind + '-delay'), kind + '-delay').length,
        );
    const count = Math.max(1, identifiers.length, functions.length, unnamedCount);
    if (count > 500) fail('The timing list exceeds the entry picker’s limit.');
    const rows = Array.from({ length: count }, (_, i) => ({
      name: identifiers[i] || (kind === 'transition' ? 'Transition' : 'Animation') + ' ' + (i + 1),
      value: functions.length ? (functions[i % functions.length] ?? null) : null,
    }));
    function merge(index, replacement) {
      if (!rows[index]) fail('The selected timing entry has changed.');
      const list = rows.map((r, i) => (i === index ? replacement : r.value || 'ease')).join(', ');
      let result;
      if (timingRule?.name === timing) {
        const { index: at, colon, suffix, body } = timingRule;
        const edited = [...chunks];
        edited[at] =
          chunks[at].slice(0, colon + 1) + body.match(/^\s*/)[0] + list + body.match(/\s*$/)[0] + suffix;
        result = edited.join(';');
      } else {
        // A longhand overrides only easing. Leave all shorthand tokens, keyframes,
        // custom properties, unknown declarations and formatting in the source.
        const separator = !css.trim() || !uncomment(chunks.at(-1)).trim() ? '' : ';';
        result =
          css +
          separator +
          (css && !/\s$/.test(css) ? ' ' : '') +
          timing +
          ': ' +
          list +
          (timingRule?.important ? ' !important' : '') +
          ';';
      }
      if (result.length > 4096) fail('The merged style exceeds Stacki’s 4,096-character edit limit.');
      return result;
    }
    return { rows, merge };
  }

  // node.get exposes string attributes only. When style is absent, distinguish a
  // bare element from an Astro expression or spread before creating a literal.
  function checkSource(source, node) {
    const escaped = node.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const tags = new RegExp('<' + escaped + '(?=[\\s/>])', 'gi');
    let found = false;
    for (const match of source.matchAll(tags)) {
      let i = match.index + match[0].length,
        possible = true,
        dynamic = false;
      const skip = () => {
        while (/\s/.test(source[i] || 'x')) i++;
      };
      const brace = () => {
        const first = i;
        let depth = 0,
          quote = '';
        while (i < source.length) {
          const c = source[i++];
          if (quote) {
            if (c === '\\') i++;
            else if (c === quote) quote = '';
          } else if (c === '"' || c === "'" || c === '`') quote = c;
          else if (c === '{') depth++;
          else if (c === '}' && --depth === 0) return source.slice(first + 1, i - 1).trim();
        }
        fail('The element’s Astro attributes could not be read safely.');
      };
      while (i < source.length) {
        skip();
        if (source[i] === '>' || source.startsWith('/>', i)) break;
        if (source[i] === '{') {
          const expression = brace();
          if (!/^[$\w]+$/.test(expression) || expression === 'style') dynamic = true;
          continue;
        }
        const attr = /^[^\s=>/{]+/.exec(source.slice(i));
        if (!attr) {
          dynamic = true;
          break;
        }
        const key = attr[0];
        i += key.length;
        skip();
        let literal = null;
        if (source[i] === '=') {
          i++;
          skip();
          if (source[i] === '"' || source[i] === "'") {
            const end = source.indexOf(source[i], i + 1);
            if (end < 0) {
              dynamic = true;
              break;
            }
            literal = source.slice(i + 1, end);
            i = end + 1;
          } else if (source[i] === '{') brace();
          else if (source[i] === '`') {
            const end = source.indexOf('`', i + 1);
            if (end < 0) {
              dynamic = true;
              break;
            }
            i = end + 1;
          } else {
            const word = /^[^\s>]+/.exec(source.slice(i));
            if (!word) {
              dynamic = true;
              break;
            }
            literal = word[0];
            i += literal.length;
          }
        }
        if (key.toLowerCase() === 'style' && literal === null) dynamic = true;
        // Use only unambiguous literal identities to rule out same-tag siblings.
        if (key === 'id' && literal && !literal.includes('&') && node.attributes.id !== literal)
          possible = false;
        if (
          key === 'class' &&
          literal &&
          !literal.includes('&') &&
          !literal
            .trim()
            .split(/\s+/)
            .every((c) => node.classes.includes(c))
        )
          possible = false;
      }
      if (possible) {
        found = true;
        if (dynamic) fail('This element may get its inline style from an Astro expression or spread.');
      }
    }
    if (!found) fail('Stacki could not verify a literal style on this element.');
  }
  return { inspect, checkSource };
})();
