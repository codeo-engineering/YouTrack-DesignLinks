/*
 * Copyright 2026 Codeo
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
/** Small building blocks for the pages of both plugins. Texts always go in as text, never as HTML. */
(function () {
  const core = window.FigmaCore;
  const lang = /^tr/i.test(navigator.language || '') ? 'tr' : 'en';
  document.documentElement.lang = lang;

  function t(key, values) {
    return window.TEXTS[lang][key].replace(/\{(\w+)\}/g, (all, name) => (values && values[name] !== undefined ? String(values[name]) : all));
  }

  /** h('button', { class, onclick, … }, child, …). Children: nodes, strings, null. */
  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    Object.entries(props || {}).forEach(([name, value]) => {
      if (value === undefined || value === null || value === false) return;
      if (name.startsWith('on')) el.addEventListener(name.slice(2), value);
      else el.setAttribute(name, value === true ? '' : value);
    });
    el.append(...children.flat(3).filter((child) => child !== null && child !== undefined && child !== false));
    return el;
  }

  const button = (label, onclick, props) => h('button', { type: 'button', class: 'button', onclick, ...props }, label);
  const textButton = (label, onclick, props) => h('button', { type: 'button', class: 'text-button', onclick, ...props }, label);

  /** A message for code.js, the part of the plugin that sees the file. */
  const send = (type, values) => parent.postMessage({ pluginMessage: { type, ...values } }, '*');

  /** The address of a YouTrack the way the browser reads it, so that letters that only look alike show up. */
  function readBase(text) {
    try {
      const url = new URL(core.readBase(text));
      return url.origin + url.pathname.replace(/\/+$/, '');
    } catch (e) {
      return '';
    }
  }

  const short = (base) => base.replace(/^https:\/\//, '');

  const STEPS = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];

  /** "2 hours ago" */
  function ago(ms) {
    const seconds = Math.round((ms - Date.now()) / 1000);
    const format = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
    const step = STEPS.find(([, size]) => Math.abs(seconds) >= size);
    return step ? format.format(Math.round(seconds / step[1]), step[0]) : format.format(0, 'minute');
  }

  const when = (ms) => new Date(ms).toLocaleString(lang);
  const day = (ms) => new Date(ms).toLocaleDateString(lang, { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' });

  const MAX_TEXT = 20000;
  // a picture, a link, an address, bold text, code
  const INLINE = /!\[([^\]\n]*)\]\(([^)\s]+)\)(?:\{[^}\n]*\})?|\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)|(https?:\/\/[^\s<>()]+)|\*\*([^*\n]+)\*\*|`([^`\n]+)`/gi;

  // A sign after a backslash is only a sign, and nothing begins or ends there. While a line is taken apart, it is one of the 32
  // characters that no text has.
  const SIGNS = '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~';
  const hide = (line) => line.replace(/\\([!-/:-@[-`{-~])/g, (all, sign) => String.fromCharCode(0xfdd0 + SIGNS.indexOf(sign)));
  const shown = (text, before = '') => text.replace(/[\ufdd0-\ufdef]/g, (c) => before + SIGNS[c.charCodeAt(0) - 0xfdd0]);

  function inline(raw) {
    const line = hide(raw);
    const nodes = [];
    let at = 0;
    const link = (label, url) => textButton(label, () => send('open', { url }), { class: 'text-button link', title: url });
    for (const m of line.matchAll(INLINE)) {
      if (m.index > at) nodes.push(shown(line.slice(at, m.index)));
      at = m.index + m[0].length;
      if (m[2]) {
        // a picture is only named: the live view of a design is one, too, and a file of the issue needs a sign-in
        const [name, url] = [shown(m[1]), shown(m[2])];
        nodes.push(/^https?:\/\//i.test(url) ? link(name || url, url) : h('span', { class: 'muted' }, name || url));
      } else if (m[4]) nodes.push(link(shown(m[3]), shown(m[4])));
      else if (m[5]) {
        // the full stop after an address belongs to the sentence
        const all = shown(m[5]);
        const url = all.replace(/[.,;:!?'"]+$/, '');
        nodes.push(link(url, url), all.slice(url.length));
      } else if (m[6]) nodes.push(h('strong', {}, shown(m[6])));
      else if (m[7]) nodes.push(h('code', {}, shown(m[7], '\\')));
    }
    return nodes.concat(shown(line.slice(at)));
  }

  /** Text of an issue as nodes. Links, bold text, code, headings and lists are shown as such, everything else as it was written. cut: what to say when it is too long. */
  function rich(text, cut) {
    const all = String(text || '').replace(/\r/g, '');
    const nodes = all.slice(0, MAX_TEXT).trim().split('\n').map((raw) => {
      const line = raw.slice(0, 4000);
      const heading = /^#{1,6}\s+(.*)$/.exec(line);
      const item = /^(\s*)[-*+]\s+(.*)$/.exec(line);
      if (heading) return h('p', { class: 'rich-heading' }, inline(heading[1]));
      if (item) return h('p', { class: 'rich-item' }, '\u2022 ', inline(item[2]));
      return line.trim() ? h('p', {}, inline(line)) : h('p', { class: 'rich-gap' });
    });
    return h('div', { class: 'rich' }, nodes, all.length > MAX_TEXT ? h('p', { class: 'muted' }, cut) : null);
  }

  window.Parts = { lang, t, h, button, textButton, send, readBase, short, ago, when, day, rich };
})();
