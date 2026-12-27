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
/**
 * The screens that both plugins have: connect, one issue, find, new issue. Each function returns an element that looks after
 * itself, so a plugin puts it into the page once and leaves it there.
 */
(function () {
  const core = window.FigmaCore;
  const { t, h, button, textButton, send, readBase, short, ago, when, day, rich } = window.Parts;
  const FIRST = ['state', 'assignee', 'priority', 'type'];
  const MAX_SUMMARY = 250;
  // how long a change with the keyboard waits for the next key
  const KEYS_MS = 800;

  /** What to tell people about an error of youtrack.js. */
  function problem(error, base) {
    if (error.code === 'network') return t('network', { base: short(base) });
    if (error.code === 'token') return t('tokenBad');
    if (error.code === 'refused') return error.text ? t('refused', { text: error.text }) : t('server');
    return ['rights', 'notFound'].includes(error.code) ? t(error.code) : t('server');
  }

  const alert = (text) => h('p', { class: 'notice notice-bad', role: 'alert' }, text);
  const backButton = (back) => textButton('\u2039 ' + t('back'), back, { class: 'text-button back' });
  let count = 0;
  const newId = () => 'c' + (count += 1);

  // ------------------------------------------------------------------ connect

  /**
   * base: a fixed address, or '' when people enter it here; offer: an address to begin with; note: a line about it.
   * done({ base, token, login, name }), cancel: optional.
   */
  function connect({ base, offer, note, done, cancel }) {
    const id = newId();
    let busy = false;
    const address = h('input', { id: id + 'b', type: 'text', inputmode: 'url', autocomplete: 'off', spellcheck: 'false', placeholder: t('baseHint'), 'aria-describedby': (note ? id + 'n ' : '') + id + 'bh' });
    address.value = base || offer || '';
    const addressHelp = h('p', { id: id + 'bh', class: 'muted' });
    const token = h('input', { id: id + 't', type: 'password', autocomplete: 'off', spellcheck: 'false', 'aria-describedby': id + 'th' });
    const tokenHelp = h('p', { id: id + 'th', class: 'muted' }, t('tokenHelp'));
    const answer = h('div', {});
    const where = () => readBase(address.value);

    function help(asked) {
      const found = where();
      const http = /^http:/.test(found) && !/^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(found);
      const bad = http || (asked && !found);
      addressHelp.textContent = http ? t('baseHttp', { base: short(found) }) : found ? t('baseUse', { base: found }) : t(asked ? 'baseBad' : 'baseHelp');
      addressHelp.className = bad ? 'bad' : 'muted';
      address.setAttribute('aria-invalid', String(!!bad));
      return !http && !!found;
    }

    async function go() {
      if (busy) return;
      const found = where();
      const key = token.value.trim();
      answer.replaceChildren();
      if (!help(true)) {
        address.focus();
        return;
      }
      token.setAttribute('aria-invalid', String(!key));
      if (!key) {
        tokenHelp.textContent = t('tokenEmpty');
        tokenHelp.className = 'bad';
        token.focus();
        return;
      }
      busy = true;
      connectButton.textContent = t('connecting');
      try {
        const me = await window.YouTrack.connect({ base: found, token: key }).me();
        done({ base: found, token: key, ...me });
      } catch (e) {
        answer.replaceChildren(alert(problem(e, found)));
      } finally {
        busy = false;
        connectButton.textContent = t('connectNow');
      }
    }

    const onkeydown = (e) => { if (e.key === 'Enter') go(); };
    address.addEventListener('input', () => help(false));
    address.addEventListener('keydown', onkeydown);
    token.addEventListener('keydown', onkeydown);
    token.addEventListener('input', () => { token.setAttribute('aria-invalid', 'false'); tokenHelp.textContent = t('tokenHelp'); tokenHelp.className = 'muted'; });
    const connectButton = button(t('connectNow'), go, { class: 'button button-main' });
    help(false);
    return h('div', { class: 'body' }, cancel ? backButton(cancel) : null, h('h1', {}, t('connect')), h('p', { class: 'muted' }, t('connectWhy')),
      note ? h('p', { id: id + 'n', class: 'notice' }, note) : null,
      base ? h('p', { class: 'field' }, t('baseUse', { base })) : h('div', { class: 'field' }, h('label', { for: id + 'b' }, t('base')), address, addressHelp),
      h('div', { class: 'field' }, h('label', { for: id + 't' }, t('token')), token, tokenHelp,
        textButton(t('tokenMake'), () => { if (help(true)) send('open', { url: where() + '/users/me?tab=account-security' }); else address.focus(); })),
      h('p', { class: 'muted field' }, t('tokenWhere')), h('div', { class: 'actions' }, connectButton), answer);
  }

  // ------------------------------------------------------------------ parts of an issue

  const chip = (label, color) => h('span', { class: 'chip', style: color ? `background:${color.back};color:${color.fore}` : null }, label);

  function stateChip(issue) {
    return issue.state && issue.state.value ? chip(issue.state.value, issue.state.color) : null;
  }

  function fieldText(f) {
    if (f.date) return f.time ? when(f.date) : day(f.date);
    return f.value;
  }

  /** The four fields that everybody looks for, then the others in the order of the project. */
  function sorted(issue) {
    const first = FIRST.map((name) => issue[name]).filter(Boolean);
    return first.concat(issue.fields.filter((f) => !first.includes(f)));
  }

  const canSet = (f) => f.kind === 'state' || f.kind === 'machine' || f.kind === 'value' || f.kind === 'user';

  // ------------------------------------------------------------------ one issue

  /**
   * back: optional. changed(issue): the issue as YouTrack has it now, when it was read and after every change.
   * lost(text): optional; why a change or a comment was not saved, when people have left the issue by then.
   */
  function issue({ youtrack, id, back, changed, lost }) {
    const heading = h('div', {}, h('p', { class: 'muted' }, t('loading')));
    const fields = h('div', { class: 'fields' });
    const failed = h('div', {});
    const text = h('div', {});
    const said = h('div', {});
    const notSaid = h('div', {});
    // made once: people may be writing in it while everything else is drawn again
    const box = h('textarea', { id: 'comment', rows: '3', placeholder: t('comment'), 'aria-label': t('comment'), onkeydown: (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) add(); } });
    const adds = button(t('addComment'), () => add());
    const talk = h('div', { hidden: true }, h('h2', {}, t('comments')), said, h('div', { class: 'field' }, box), notSaid, h('div', { class: 'actions' }, adds));
    const el = h('div', { class: 'body view' }, back ? backButton(back) : null, heading, failed, fields, text, talk);
    const options = {};
    let data = null;
    let empty = false;
    let turn = 0;
    let saving = null;
    let sending = false;
    let reads = 0;
    let focusOn = '';

    function explain(place, error) {
      const words = problem(error, youtrack.base);
      if (lost && !el.isConnected) lost(words);
      else place.replaceChildren(alert(words));
    }

    function drawHeading() {
      heading.replaceChildren(
        h('p', { class: 'muted' }, data.project.name + ' / ', textButton(data.id, () => send('open', { url: data.url }), { 'aria-label': data.id + ', ' + t('openInYouTrack') })),
        h('h1', { class: data.resolved ? 'resolved' : null }, data.summary),
        h('div', { class: 'line' }, textButton(t('openInYouTrack'), () => send('open', { url: data.url })), textButton(t('refresh'), () => load(true))));
    }

    /** One change at a time, so that each answer has everything that was changed before. */
    async function set(f, option) {
      // an answer that is still on its way is older than this change
      turn += 1;
      focusOn = f.id;
      fields.querySelectorAll('select').forEach((one) => { one.disabled = true; });
      failed.replaceChildren();
      try {
        const now = await youtrack.set(id, f, option);
        redraw(() => take(now));
      } catch (e) {
        drawFields();
        explain(failed, e);
      }
    }

    /** A change is saved at once. With the arrow keys people pass other values on the way, so it waits for the last key. */
    function select(f) {
      const known = options[f.id];
      let keys = false;
      let later = 0;
      const save = () => {
        clearTimeout(later);
        later = 0;
        const picked = control.selectedOptions[0];
        if (picked && picked.dataset.set) saving = set(f, control.value ? known.find((o) => o.id === control.value) : null);
      };
      const control = h('select', { id: 'field-' + f.id, 'data-field': f.id, onpointerdown: () => { keys = false; }, onkeydown: () => { keys = true; },
        onchange: () => { clearTimeout(later); if (keys) later = setTimeout(save, KEYS_MS); else save(); },
        onblur: (e) => {
          if (!later) return;
          save();
          // the next field cannot have the focus before the change is saved
          if (e.relatedTarget) focusOn = e.relatedTarget.dataset.field;
        } });
      // the value of now comes first when the list does not have it: an old version, somebody who left the project, or a state with events
      const has = f.kind !== 'machine' && known && known.some((o) => o.id === f.valueId);
      if (!has) control.append(h('option', { value: '', selected: true }, f.value || f.empty || t('noValue')));
      if (known && f.kind !== 'machine' && f.canBeEmpty && has) control.append(h('option', { value: '', 'data-set': '1' }, f.empty || t('noValue')));
      (known || []).forEach((o) => control.append(h('option', { value: o.id, 'data-set': '1', selected: has && o.id === f.valueId }, o.name)));
      control.disabled = !known;
      return control;
    }

    function drawFields() {
      // back to the field that was changed, but not when people write a comment or work in the file by now
      const now = document.hasFocus() && document.activeElement;
      const had = !now ? '' : fields.contains(now) ? now.dataset.field : now === document.body ? focusOn : '';
      focusOn = '';
      const rows = sorted(data).filter((f) => empty || f.value || f.date || FIRST.some((name) => data[name] === f));
      const hidden = data.fields.length - rows.length;
      const row = (label, value, control) => h('div', { class: 'row' }, h(control ? 'label' : 'span', { class: 'muted', for: control }, label), value);
      const controls = () => [...fields.querySelectorAll('[data-field]')];
      const before = controls().map((node) => node.dataset.field);
      fields.replaceChildren(
        ...rows.map((f) => (canSet(f) && options[f.id] !== null
          ? row(f.label, h('span', { class: 'control' }, f.color ? h('span', { class: 'dot', style: 'background:' + f.color.back }) : null, select(f)), 'field-' + f.id)
          : row(f.label, h('span', {}, fieldText(f) || f.empty || t('noValue'))))),
        row(t('reporter'), h('span', {}, data.reporter)),
        ...(data.tags.length ? [row(t('tags'), h('span', { class: 'chips' }, data.tags.map((tag) => chip(tag.name, tag.color))))] : []),
        ...(hidden ? [textButton(t('emptyFields'), () => { empty = true; drawFields(); loadOptions(); }, { 'data-field': 'more' })] : []));
      // the button for the empty fields is gone by now, so the first of them is next
      const next = had && (controls().find((node) => node.dataset.field === had) || controls().find((node) => !before.includes(node.dataset.field)));
      if (next) next.focus();
      // without choices it cannot have the focus yet
      if (next && next.disabled) focusOn = next.dataset.field;
    }

    function drawText() {
      text.replaceChildren(h('h2', {}, t('description')), data.description.trim() ? rich(data.description, t('textCut')) : h('p', { class: 'muted' }, t('noDescription')));
    }

    /** What can be chosen in each field; again: also when it is known. A field that YouTrack tells nothing about is only shown. */
    async function loadOptions(again) {
      const need = sorted(data).filter((f) => canSet(f) && (again || options[f.id] === undefined) && (empty || f.value || FIRST.some((name) => data[name] === f)));
      const before = JSON.stringify(options);
      await Promise.all(need.map(async (f) => {
        try {
          options[f.id] = await youtrack.options(id, f);
        } catch (e) {
          options[f.id] = null;
        }
      }));
      // a change draws the fields itself, and with the new value
      await saving;
      // without a difference nothing is drawn: people may be looking at the choices right now
      if (el.isConnected && JSON.stringify(options) !== before) drawFields();
    }

    function take(now) {
      data = now;
      now.fields.filter((f) => f.kind === 'machine').forEach((f) => { options[f.id] = f.events; });
      drawHeading();
      drawFields();
      changed(now);
    }

    const comment = (c) => h('div', { class: 'comment' }, h('p', { class: 'muted' }, h('strong', {}, c.author), ' ', h('span', { title: when(c.created) }, ago(c.created))), rich(c.text, t('textCut')));

    async function add() {
      const words = box.value.trim();
      if (!words || sending) return;
      sending = true;
      adds.textContent = t('saving');
      notSaid.replaceChildren();
      try {
        said.append(comment(await youtrack.addComment(id, words)));
        // a list that is still on its way does not have it
        reads += 1;
        // people can go on writing while it is sent
        box.value = box.value.replace(words, () => '').trimStart();
      } catch (e) {
        explain(notSaid, e);
      } finally {
        sending = false;
        adds.textContent = t('addComment');
      }
    }

    async function loadTalk() {
      const mine = ++reads;
      notSaid.replaceChildren();
      try {
        const comments = await youtrack.comments(id, data.commentsCount);
        if (mine !== reads) return;
        said.replaceChildren(...comments.map(comment));
        if (data.commentsCount > comments.length) said.prepend(h('p', { class: 'muted' }, t('commentsLeft', { n: comments.length, total: data.commentsCount })));
      } catch (e) {
        notSaid.replaceChildren(alert(problem(e, youtrack.base)));
      }
      talk.hidden = false;
    }

    /** People who pressed a button with the keyboard go on at the button with the same words when it was drawn again. */
    function redraw(draw) {
      const had = document.hasFocus() && el.contains(document.activeElement) ? document.activeElement : null;
      draw();
      const same = had && !had.isConnected && [...el.querySelectorAll('button')].find((b) => b.textContent === had.textContent);
      if (same) same.focus();
    }

    async function load(again) {
      // YouTrack may answer this before it has stored a change
      await saving;
      const mine = ++turn;
      try {
        const now = await youtrack.issue(id);
        // another screen is there: the choices and the comments would be asked for nothing
        if (mine !== turn || !el.isConnected) return;
        redraw(() => { failed.replaceChildren(); take(now); });
        drawText();
        await Promise.all([loadOptions(again), loadTalk()]);
      } catch (e) {
        if (mine !== turn) return;
        if (!data) heading.replaceChildren(h('h1', {}, id));
        redraw(() => failed.replaceChildren(alert(problem(e, youtrack.base)), button(t('refresh'), () => load(true))));
        if (e.code === 'notFound') changed(null);
      }
    }
    load();
    return el;
  }

  // ------------------------------------------------------------------ find

  /**
   * act(issue): people picked an issue; label: the words on its button. many: they pick several and act gets a list, and label(n) is
   * the button below. more: elements above the search. start: a text to begin with.
   */
  function find({ youtrack, title, label, many, act, back, start }) {
    const picked = new Map();
    const list = h('div', {});
    const number = h('p', { class: 'muted', role: 'status' }, t('loading'));
    const failed = h('div', {});
    const foot = h('div', { class: 'actions stick' });
    const input = h('input', { id: 'find', type: 'search', autocomplete: 'off', spellcheck: 'false', placeholder: t('findHint'), 'aria-label': t('find'),
      oninput: () => { clearTimeout(timer); timer = setTimeout(look, 350); }, onkeydown: (e) => { if (e.key === 'Enter') { clearTimeout(timer); look(); } } });
    let timer = 0;
    let turn = 0;
    let busy = false;

    async function run(what) {
      if (busy) return;
      busy = true;
      failed.replaceChildren();
      try {
        await act(what);
      } catch (e) {
        failed.replaceChildren(alert(problem(e, youtrack.base)));
      } finally {
        busy = false;
      }
    }

    function drawFoot() {
      if (many) foot.replaceChildren(...(picked.size ? [button(label(picked.size), () => run([...picked.values()]), { class: 'button button-main' })] : []));
    }

    function row(found) {
      const about = [stateChip(found), found.assignee && found.assignee.value ? h('span', { class: 'muted' }, found.assignee.value) : null];
      const words = h('span', { class: 'words' }, h('strong', {}, found.id), ' ', found.summary, h('span', { class: 'about' }, about));
      if (!many) return h('div', { class: 'found' }, words, button(label, () => run(found), { 'aria-label': label + ': ' + found.id }));
      const box = h('input', { type: 'checkbox', checked: picked.has(found.id), onchange: () => { if (box.checked) picked.set(found.id, found); else picked.delete(found.id); drawFoot(); } });
      return h('label', { class: 'found' }, box, words);
    }

    /** People who are on a button of the old rows go on at the search. */
    function show(...rows) {
      const had = document.hasFocus() && list.contains(document.activeElement);
      list.replaceChildren(...rows);
      if (had) input.focus();
    }

    async function look() {
      const mine = ++turn;
      failed.replaceChildren();
      try {
        const words = input.value.trim();
        const found = await youtrack.search(words);
        if (mine !== turn) return;
        const rows = found.map(row);
        number.textContent = !rows.length ? t('nothing') : rows.length < window.YouTrack.MAX_FOUND ? t('foundAll', { n: rows.length }) : t('foundFirst', { n: rows.length });
        show(h('div', { class: 'issues-head' }, h('h2', {}, t(words ? 'found' : 'latest')), many && rows.length > 1 ? textButton(t('selectAll'), () => {
          rows.forEach((one) => { one.querySelector('input').checked = true; });
          found.forEach((one) => picked.set(one.id, one));
          drawFoot();
        }) : null), ...rows);
      } catch (e) {
        if (mine !== turn) return;
        show();
        number.textContent = '';
        failed.replaceChildren(alert(problem(e, youtrack.base)));
      }
    }
    input.value = start || '';
    look();
    return h('div', { class: 'body view' }, back ? backButton(back) : null, h('h1', {}, title), h('div', { class: 'field' }, input), number, failed, list, foot);
  }

  // ------------------------------------------------------------------ new issues

  /** The first line of a text becomes the summary, everything else the description. */
  function split(text) {
    const all = String(text || '').replace(/\r|\u2028/g, '\n').trim();
    // a line can have nothing but signs that nobody sees
    const line = (all.split('\n').find((one) => core.clean(one, MAX_SUMMARY)) || '').trim();
    const summary = core.clean(line, MAX_SUMMARY);
    return { summary, description: line.length > MAX_SUMMARY || all.length > line.length ? all : '' };
  }

  /**
   * items: [{ summary, description, … }], one issue for each of them. A single one can be changed here.
   * made(issue, item): right after each new issue; it may return a promise. done(issues, trouble): after the last one; trouble: what to tell people
   * when made() did not work, also when people have left this screen by then. keep(key): the project that people chose. waits: going
   * back waits for the issue that is on its way, so that nobody makes it twice. The others are not made then.
   */
  function create({ youtrack, items, project, keep, made, done, back, waits }) {
    const id = newId();
    const one = items.length === 1;
    let left = items.slice();
    const ready = [];
    const chosen = {};
    let current = null;
    let sample = '';
    let trouble = '';
    let busy = false;
    let stop = false;
    let turn = 0;
    const projects = h('select', { id: id + 'p', disabled: true, onchange: () => pick(projects.value) }, h('option', {}, t('loading')));
    // the Enter key that has opened this form may still be down
    const summary = h('input', { id: id + 's', type: 'text', maxlength: String(MAX_SUMMARY), autocomplete: 'off', onkeydown: (e) => { if (e.key === 'Enter' && !e.repeat) go(); },
      oninput: () => { summary.setAttribute('aria-invalid', 'false'); failed.replaceChildren(); } });
    const description = h('textarea', { id: id + 'd', rows: '4' });
    summary.value = one ? items[0].summary : '';
    description.value = one ? items[0].description || '' : '';
    const names = h('ul', { class: 'names' });
    const extra = h('div', {});
    const failed = h('div', {});
    const label = () => (left.length === 1 ? t('create') : t('createMany', { n: left.length }));
    const goes = button(label(), () => go(), { class: 'button button-main' });
    let known = [];

    const drawNames = () => names.replaceChildren(...left.map((item) => h('li', {}, item.summary)));

    /** Selects for the first fields, or for all of them. What can be chosen is read when they are shown. */
    async function drawExtra(everything) {
      const mine = turn;
      const first = known.filter((f) => /^(type|priority|assignee)$/i.test(f.name));
      const rows = everything ? known : first.length ? first : known.slice(0, 3);
      await Promise.all(rows.filter((f) => !f.options).map(async (f) => { f.options = await youtrack.options(sample, f).catch(() => []); }));
      if (mine !== turn) return;
      extra.replaceChildren(...rows.filter((f) => f.options.length).map((f) => {
        const control = h('select', { id: id + f.id, onchange: () => { chosen[f.name] = f.options.find((o) => o.id === control.value) || null; } }, h('option', { value: '' }, t('projectDefault')),
          f.options.map((o) => h('option', { value: o.id, selected: !!chosen[f.name] && chosen[f.name].id === o.id }, o.name)));
        return h('div', { class: 'row' }, h('label', { class: 'muted', for: id + f.id }, f.label), h('span', { class: 'control' }, control));
      }), rows.length < known.length ? textButton(t('moreFields'), () => drawExtra(true)) : '');
      // the button that was pressed is gone
      const control = everything && document.hasFocus() && document.activeElement === document.body && extra.querySelector('select');
      if (control) control.focus();
    }

    async function pick(projectId) {
      const mine = ++turn;
      current = list.find((p) => p.id === projectId) || null;
      known = [];
      Object.keys(chosen).forEach((name) => { delete chosen[name]; });
      extra.replaceChildren();
      if (!current) return;
      try {
        const found = await youtrack.fieldsOf(current);
        if (mine !== turn) return;
        known = found.fields;
        sample = found.sample;
        await drawExtra(false);
      } catch (e) {
        // the issue can be made without these fields
      }
    }

    async function go() {
      if (busy || !current) return;
      if (one && !summary.value.trim()) {
        summary.setAttribute('aria-invalid', 'true');
        failed.replaceChildren(alert(t('summaryEmpty')));
        summary.focus();
        return;
      }
      busy = true;
      stop = false;
      failed.replaceChildren();
      const total = left.length;
      // people can choose another project while the issues are made
      const target = current;
      const values = known.filter((f) => chosen[f.name]).map((f) => ({ field: f, option: chosen[f.name] }));
      try {
        while (left.length) {
          const item = left[0];
          goes.textContent = total === 1 ? t('saving') : t('creating', { i: total - left.length + 1, n: total });
          const now = await youtrack.create({ project: target, summary: one ? summary.value.trim() : item.summary, description: one ? description.value : item.description, values });
          left = left.slice(1);
          ready.push(now);
          keep(target.key);
          await Promise.resolve(made(now, item)).catch((e) => { trouble = problem(e, youtrack.base); });
          // people have gone back, or another screen is there: nobody waits for the others anymore
          if (left.length && (stop || !el.isConnected)) {
            if (el.isConnected) back();
            return;
          }
        }
        done(ready, trouble);
      } catch (e) {
        failed.replaceChildren(...[ready.length ? h('p', { class: 'notice' }, t('madeSome', { n: ready.length })) : '', alert(problem(e, youtrack.base))].filter(Boolean));
        drawNames();
      } finally {
        busy = false;
        goes.textContent = label();
      }
    }

    let list = [];
    (async () => {
      try {
        list = await youtrack.projects();
        if (!list.length) throw Object.assign(new Error('no project'), { code: 'none' });
        const mine = list.find((p) => project && p.key.toLowerCase() === project.toLowerCase()) || list[0];
        projects.replaceChildren(...list.map((p) => h('option', { value: p.id, selected: p === mine }, p.name + ' (' + p.key + ')')));
        projects.disabled = false;
        await pick(mine.id);
      } catch (e) {
        projects.replaceChildren();
        failed.replaceChildren(alert(e.code === 'none' ? t('projectNone') : problem(e, youtrack.base)));
      }
    })();
    drawNames();
    const el = h('div', { class: 'body view' }, back ? backButton(() => { if (waits && busy) stop = true; else back(); }) : null, h('h1', {}, one ? t('newIssue') : t('newIssues', { n: items.length })), one ? null : names,
      h('div', { class: 'field' }, h('label', { for: id + 'p' }, t('project')), projects),
      one ? [h('div', { class: 'field' }, h('label', { for: id + 's' }, t('summary')), summary), h('div', { class: 'field' }, h('label', { for: id + 'd' }, t('description')), description)] : null,
      h('div', { class: 'fields' }, extra), h('div', { class: 'stick' }, failed, h('div', { class: 'actions' }, goes)));
    return el;
  }

  window.Views = { connect, issue, find, create, problem, split, stateChip };
})();
