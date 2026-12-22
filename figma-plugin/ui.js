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
/** What people see of the plugin. It asks code.js for everything about the file and builds the addresses of YouTrack. */
(function () {
  const core = window.FigmaCore;
  const lang = /^tr/i.test(navigator.language || '') ? 'tr' : 'en';
  const root = document.getElementById('app');
  const state = {
    file: null, settings: null, shared: null, own: null, offer: null, link: null, agreed: false, target: null, links: null, names: {},
    setup: false, draft: null, wrong: {}, opened: null, info: '', bad: ''
  };
  let toFocus = '';

  document.documentElement.lang = lang;

  function t(key, values) {
    return window.TEXTS[lang][key].replace(/\{(\w+)\}/g, (all, name) => (values && values[name] !== undefined ? String(values[name]) : all));
  }

  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    Object.entries(props || {}).forEach(([name, value]) => {
      if (value === undefined || value === null || value === false) return;
      if (name.startsWith('on')) el.addEventListener(name.slice(2), value);
      else el.setAttribute(name, value === true ? '' : value);
    });
    el.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
    return el;
  }

  const button = (label, onclick, props) => h('button', { type: 'button', class: 'button', onclick, ...props }, label);
  const textButton = (label, onclick, props) => h('button', { type: 'button', class: 'text-button', onclick, ...props }, label);
  const send = (type, values) => parent.postMessage({ pluginMessage: { type, ...values } }, '*');

  // ------------------------------------------------------------------ the file and its address

  /** The address of the file without a node: from Figma, or from the link that somebody pasted. null when nobody told it. */
  function fileLink() {
    if (state.file.key) return core.parseUrl('https://www.figma.com/design/' + state.file.key + '/' + encodeURIComponent(state.file.name));
    return state.link ? core.parseUrl(state.link.url) : null;
  }

  /** A copy of a file takes the stored link along, and then it leads to the original. And anybody who edits the file can change it. */
  const askLink = () => !state.file.key && !!state.link && !state.agreed;

  /** The address of a YouTrack the way the browser reads it, so that letters that only look alike show up. */
  function readBase(text) {
    try {
      const url = new URL(core.readBase(text));
      return url.origin + url.pathname.replace(/\/+$/, '');
    } catch (e) {
      return '';
    }
  }

  const bare = (base) => base.replace(/^https?:/, '');
  const short = (base) => base.replace(/^https:\/\//, '');

  function designs() {
    const file = fileLink();
    const layers = state.target.total ? state.target.layers : [state.target.page];
    return layers.map((layer) => {
      const link = core.parseUrl(file.url.split('?')[0] + '?node-id=' + encodeURIComponent(layer.id.replace(/:/g, '-')));
      return { url: link.url, title: layer.name };
    });
  }

  function readSettings(value) {
    const base = value ? readBase(value.base) : '';
    return base ? { base, project: readProject(value.project) || '' } : null;
  }

  /**
   * Which settings count. The file comes from others, so a new address in it is only an offer until the person agrees.
   * Without an own address it is what the settings begin with.
   */
  function pickSettings(choices) {
    const { shared, own } = state;
    const choice = shared ? (choices.find((entry) => readBase(entry[0]) === shared.base) || [])[1] : '';
    state.offer = null;
    if (!shared || (own && choice === 'own')) return own;
    // http and https are the same YouTrack, and the person knows which one works
    if (own && bare(own.base) === bare(shared.base)) return { base: own.base, project: shared.project };
    if (choice === 'file') return shared;
    if (own) state.offer = shared;
    return own;
  }

  /** The ID of a project; null when the text cannot be one. */
  function readProject(text) {
    const id = String(text || '').trim();
    return /^[^\s\/?#&:"'-]{0,60}$/.test(id) ? id : null;
  }

  // ------------------------------------------------------------------ actions

  function open(build) {
    const list = designs();
    const { url, left } = build(list);
    // Figma may have left out layers already
    const total = Math.max(state.target.total, 1);
    const fit = list.length - left;
    send('open', { url });
    Object.assign(state, { opened: { url, fit, total }, info: '', bad: '' });
    render();
  }

  const create = () => open((list) => core.newIssueUrl(state.settings.base, state.settings.project, list));
  const link = () => open((list) => core.linkPageUrl(state.settings.base, state.file.name, list));

  function copy(text) {
    const box = h('textarea', { readonly: true, style: 'position:fixed;opacity:0' });
    box.value = text;
    document.body.append(box);
    box.select();
    let done = false;
    try {
      done = document.execCommand('copy');
    } catch (e) {
      done = false;
    }
    box.remove();
    return done;
  }

  function startSetup() {
    const settings = state.settings || state.shared || {};
    Object.assign(state, { setup: true, wrong: {}, opened: null, info: '', bad: '',
      draft: { base: settings.base || '', project: settings.project || '', link: state.link ? state.link.url : '' } });
    // the link is all that is missing in a new file when the person has entered an address before
    toFocus = state.settings && !fileLink() ? 'link' : 'base';
    render();
  }

  function readFile(text) {
    const file = core.parseUrl(text);
    return file && file.kind === 'design' ? file : null;
  }

  function save() {
    const { draft } = state;
    const base = readBase(draft.base);
    const project = readProject(draft.project);
    const file = state.file.key ? null : readFile(draft.link);
    state.wrong = { base: !base, project: project === null, link: !state.file.key && !file };
    const first = Object.keys(state.wrong).find((name) => state.wrong[name]);
    if (first) {
      toFocus = first;
      render();
      return;
    }
    // an address that only the file knows does not become the person's own one
    const { shared, own: mine } = state;
    const own = !(mine && shared && base === shared.base && bare(mine.base) !== bare(base));
    // a link that was in the file already is still a question for the person
    const typed = !!file && !(state.link && core.parseUrl(state.link.url).url === file.url);
    send('save', { base, project, link: typed ? file.url : '', own });
  }

  // ------------------------------------------------------------------ view

  function field(name, label, props, help) {
    const input = h('input', { id: name, autocomplete: 'off', spellcheck: 'false', 'aria-invalid': String(!!state.wrong[name]), 'aria-describedby': name + '-help',
      oninput: () => {
        state.draft[name] = input.value;
        const text = help();
        note.textContent = text.text;
        note.className = text.bad ? 'bad' : 'muted';
        input.setAttribute('aria-invalid', String(text.bad));
      },
      onkeydown: (e) => { if (e.key === 'Enter') save(); }, ...props });
    input.value = state.draft[name];
    const text = help();
    const note = h('p', { id: name + '-help', class: text.bad ? 'bad' : 'muted' }, text.text);
    return h('div', { class: 'field' }, h('label', { for: name }, label), input, note);
  }

  function setup() {
    const good = (text) => ({ text, bad: false });
    const bad = (text) => ({ text, bad: true });
    return h('div', { class: 'body' }, h('h1', {}, t(state.settings ? 'settings' : 'setup')), h('p', { class: 'muted' }, t('setupWhy')),
      field('base', t('base'), { type: 'text', inputmode: 'url', placeholder: t('baseHint') }, () => {
        const base = readBase(state.draft.base);
        return base ? good(t('baseUse', { base }) + (!state.settings && state.shared && base === state.shared.base ? ' ' + t('baseFile') : '')) : state.wrong.base ? bad(t('baseBad')) : good(t('baseHelp'));
      }),
      field('project', t('project'), { type: 'text', placeholder: t('projectHint') }, () =>
        (readProject(state.draft.project) === null ? bad(t('projectBad')) : good(''))),
      state.file.key ? null : field('link', t('file'), { type: 'text', inputmode: 'url', placeholder: 'https://www.figma.com/design/…' }, () =>
        (state.wrong.link && !readFile(state.draft.link) ? bad(t('fileBad')) : good(t('fileHelp')))),
      h('p', { class: 'muted' }, t('saveWhere')),
      h('div', { class: 'actions' }, button(t('save'), save, { class: 'button button-main' }),
        state.settings && fileLink() ? button(t('cancel'), () => { state.setup = false; toFocus = 'settings'; render(); }) : null));
  }

  function heading() {
    const { total, layers, page } = state.target;
    if (!total) return [h('h1', {}, t('page', { name: page.name })), h('p', { class: 'muted' }, t('pageHint'))];
    if (total === 1) return [h('h1', {}, layers[0].name)];
    const names = layers.slice(0, 5).map((layer) => layer.name).join(', ') + (total > 5 ? ' …' : '');
    return [h('h1', {}, t('layers', { n: total })), h('p', { class: 'muted' }, names)];
  }

  function openedNotice() {
    const { url, fit, total, copied } = state.opened;
    return h('div', { class: 'notice', role: 'status', id: 'opened', tabindex: '-1' }, h('p', {}, t('opened')),
      fit < total ? h('p', {}, t('left', { n: fit, total })) : null,
      copied === undefined ? textButton(t('noTab'), () => { state.opened.copied = copy(url); toFocus = 'opened'; render(); })
        : copied ? h('p', {}, t('copied')) : [h('p', {}, t('copyFailed')), h('p', {}, url)]);
  }

  /** Issues of this YouTrack among the Dev resources, each of them once. http and https are the same YouTrack; the address in the settings is the one that works here. */
  function issues() {
    const start = state.settings.base.replace(/^https?:/, '') + '/issue/';
    const seen = {};
    return state.links.filter((l) => l.url.replace(/^https?:/i, '').toLowerCase().startsWith(start.toLowerCase())).map((l) => {
      const id = core.issueId(l.url);
      return { id, url: state.settings.base + '/issue/' + id, node: l.node, summary: l.name.replace(/^\s*\[[^\]]*\]\s*/, '') };
    }).filter((i) => i.id && !seen[i.id + i.node] && (seen[i.id + i.node] = true));
  }

  function issueRow(issue) {
    const own = state.target.layers.some((layer) => layer.id === issue.node);
    const name = state.names[issue.node];
    return h('li', { class: 'issue' },
      textButton(issue.id, () => send('open', { url: issue.url }), { 'aria-label': t('openIssue', { id: issue.id }) }), ' ', issue.summary,
      name && !(own && state.target.total === 1) && issue.node !== state.target.page.id
        ? h('div', {}, textButton(t('on', { name }), () => send('show', { id: issue.node }))) : null);
  }

  function linked() {
    const list = state.links ? issues() : null;
    return [h('div', { class: 'issues-head' }, h('h2', {}, t('issues')), textButton(t('refresh'), () => { state.links = null; render(); send('refresh'); })),
      !list ? h('p', { class: 'muted' }, t('loading'))
        : list.length ? h('ul', {}, list.map(issueRow)) : h('p', { class: 'muted' }, t('none') + ' ' + t('noneYet'))];
  }

  function oldLink() {
    const { name, url } = state.link;
    const moved = name && name !== state.file.name;
    return h('div', { class: 'notice', role: 'alert' }, h('p', {}, moved ? t('fileMoved', { name }) : t('fileCheck')), h('p', {}, core.parseUrl(url).url),
      h('div', { class: 'actions' }, button(t('fileRight'), () => send('agree', { url })), button(t('fileOpen'), () => send('open', { url: core.parseUrl(url).url })),
        button(t('settings'), startSetup)));
  }

  /** The file has another YouTrack than the person. */
  function offer() {
    const { base } = state.offer;
    return h('div', { class: 'notice', role: 'alert' }, h('p', {}, t('otherBase', { base: short(base), own: short(state.settings.base) })),
      h('div', { class: 'actions' }, button(t('useOwn'), () => send('choose', { base, choice: 'own' })), button(t('useFile'), () => send('choose', { base, choice: 'file' }))));
  }

  function main() {
    return [h('div', { class: 'body' }, h('div', { id: 'heading' }, heading()),
      state.offer ? offer() : askLink() ? oldLink() : h('div', { class: 'actions' }, button(t('create'), create, { class: 'button button-main' }), button(t('link'), link)),
      state.bad ? h('p', { class: 'notice notice-bad', role: 'alert' }, state.bad) : null,
      state.info ? h('p', { class: 'notice', role: 'status' }, state.info) : null,
      state.opened ? openedNotice() : null, linked()),
    h('footer', {}, h('span', { class: 'muted' }, short(state.settings.base) + (state.settings.project ? ' · ' + state.settings.project : '')),
      textButton(t('settings'), startSetup, { id: 'settings' }))];
  }

  function render() {
    if (!state.file || !state.target) return;
    // everything is drawn again, and people who use the keyboard stay on their button
    const had = root.contains(document.activeElement) ? document.activeElement.textContent : '';
    root.replaceChildren(...[state.setup ? setup() : main()].flat());
    const el = toFocus ? document.getElementById(toFocus) : had && [...root.querySelectorAll('button')].find((b) => b.textContent === had);
    if (el) el.focus();
    toFocus = '';
  }

  // ------------------------------------------------------------------ messages from code.js

  const messages = {
    file: (m) => {
      state.file = { name: m.name || 'Untitled', key: m.key || '' };
      state.link = m.link && core.parseUrl(m.link.url) ? m.link : null;
      Object.assign(state, { shared: readSettings(m.shared), own: readSettings(m.own), agreed: !!m.agreed });
      state.settings = pickSettings(m.choices || []);
      if (typeof m.saved === 'boolean') {
        Object.assign(state, { setup: false, info: t(m.saved ? 'shared' : 'own') });
        toFocus = 'settings';
      }
      if (!state.settings || !fileLink()) startSetup();
      else render();
    },
    target: (m) => {
      const before = state.target;
      const key = (target) => JSON.stringify(target && [target.page.id, target.total, target.layers.map((l) => l.id)]);
      const other = key(before) !== key(m);
      if (other) Object.assign(state, { links: null, opened: null, info: '', bad: '' });
      state.target = { page: m.page, total: m.total, layers: m.layers };
      // typing in the settings goes on while the selection changes
      if (!before || (other && !state.setup)) render();
      // a layer got a new name: only the heading, so that the click that brings people back still finds its button
      else if (!state.setup && root.querySelector('#heading')) root.querySelector('#heading').replaceChildren(...heading());
    },
    links: (m) => {
      // the click that brings people back to the plugin must find its button, so nothing is drawn again without a change
      const same = JSON.stringify([state.links, state.names]) === JSON.stringify([m.links, m.names]);
      Object.assign(state, { links: m.links, names: m.names });
      if (!same && !state.setup) render();
    },
    failed: () => { state.bad = t('failed'); if (!state.setup) render(); }
  };

  window.addEventListener('message', (e) => {
    if (e.source !== window.parent && e.source !== window.top) return;
    const m = e.data && e.data.pluginMessage;
    if (m && Object.prototype.hasOwnProperty.call(messages, m.type)) messages[m.type](m);
  });
  // people come back from YouTrack: the new link may be there
  window.addEventListener('focus', () => { if (state.file && !state.setup) send('refresh'); });

  send('ready');
})();
