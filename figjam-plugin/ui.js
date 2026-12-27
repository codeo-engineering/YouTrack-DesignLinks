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
 * What people see of the plugin. It asks YouTrack, tells code.js what the cards have to say, and shows the screen that fits what is
 * selected on the board. A screen with a form stays open whatever is selected, so that nobody loses a text.
 */
(function () {
  const core = window.FigmaCore;
  const Views = window.Views;
  const { t, h, button, textButton, send, readBase, short } = window.Parts;
  // IDs go into addresses. Half an emoji cannot be in one, and YouTrack refuses very long ones
  const PROJECT = /^[^\s\/\\?#&:"'\ud800-\udfff-]{1,60}$/;
  const ISSUE = /^[^\s\/\\?#&:"'\ud800-\udfff-]{1,60}-\d{1,15}$/;
  const state = { file: null, account: null, board: null, shown: '', open: '', closed: '', project: '', syncing: false, result: null };
  const waiting = {};
  // IDs of the issues that people have opened or changed, one after the other
  const seen = [];
  let youtrack = null;
  let asked = 0;
  let turn = 0;
  let last = '';
  const news = h('div', { role: 'status' });
  const errors = h('div', {});
  const line = h('div', { class: 'say' }, news, errors);
  const page = h('div', { class: 'page' });
  const foot = h('footer', { hidden: true });
  document.getElementById('app').append(line, page, foot);

  const many = (key, n, values) => t(n === 1 ? key + 'One' : key, { n, ...values });
  const alert = (text) => h('p', { class: 'notice notice-bad', role: 'alert' }, text);
  const words = (e) => (e.code === 'figma' ? t('failed') : Views.problem(e, youtrack ? youtrack.base : ''));

  /** What is there most often; '' for an empty list. */
  function most(list) {
    const count = new Map();
    list.forEach((one) => count.set(one, (count.get(one) || 0) + 1));
    return [...count].sort((a, b) => b[1] - a[1]).map(([one]) => one)[0] || '';
  }

  /** A message for code.js that has an answer. */
  function ask(type, values) {
    return new Promise((resolve, reject) => {
      asked += 1;
      waiting[asked] = { resolve, reject };
      send(type, { ...values, n: asked });
    });
  }

  // ------------------------------------------------------------------ the cards of this page

  /** Cards come from the file, where everybody can write anything: only a real address and a real ID count, and this window shows both. */
  const valid = (c) => readBase(c.base) === c.base && core.clean(c.id, 100) === c.id && (c.kind === 'project' ? PROJECT.test(c.id) : c.kind === 'issue' && ISSUE.test(c.id));
  const mine = () => state.board.cards.filter((c) => state.account && c.base === state.account.base);
  const picked = () => mine().filter((c) => state.board.selected.includes(c.node));

  /** The card, when it is all that is selected. */
  function single() {
    const { selected, notes } = state.board;
    return selected.length === 1 && !notes.length ? picked()[0] || null : null;
  }

  /** The selected notes that have a text. */
  const written = () => state.board.notes.map((note) => ({ ...Views.split(note.text), ...note })).filter((item) => item.summary);

  /** Everybody who can open the file reads what a card says, and everybody who can edit it can put any ID there. So a restricted issue is only its ID. */
  function issueCard(issue, base) {
    const value = (f) => (f ? f.value : '');
    const card = { base, kind: 'issue', id: issue.id, url: issue.url, label: '', color: '', title: '', resolved: false, about: '' };
    if (issue.restricted) return card;
    return { ...card, label: value(issue.state), color: issue.state && issue.state.color ? issue.state.color.back : '',
      title: issue.summary, resolved: issue.resolved, about: [issue.assignee, issue.priority, issue.type].map(value).filter(Boolean).join(' · ') };
  }

  /** The project that the person used last, or the one of most cards. */
  const usual = () => state.project || most(mine().map((c) => c.id.replace(/-\d+$/, '')));
  const projectUrl = (base, key) => base + '/projects/' + encodeURIComponent(key);

  /** n: how many issues are unresolved, -1 when YouTrack does not know it yet. */
  function projectCard(project, n, base) {
    return { base, kind: 'project', id: project.key, url: projectUrl(base, project.key), label: t('project'), color: '', title: project.name, resolved: false,
      about: n < 0 ? '' : many('unresolved', n) };
  }

  /** What these cards have to say now, by ID: null for what is gone, nothing for a project that YouTrack still counts. */
  async function read(cards) {
    const yt = youtrack;
    const now = new Map();
    const idsOf = (kind) => [...new Set(cards.filter((c) => c.kind === kind).map((c) => c.id))];
    // after Disconnect nothing more is asked with this token, and no card changes
    const goOn = () => { if (yt !== youtrack) throw new Error('Disconnected'); };
    await window.YouTrack.each(idsOf('issue'), async (id) => {
      goOn();
      const [issue] = await yt.issues([id]);
      now.set(id, issue && issueCard(issue, yt.base));
    });
    goOn();
    const keys = idsOf('project');
    const projects = keys.length ? await yt.projects() : [];
    await window.YouTrack.each(keys, async (key) => {
      goOn();
      const project = projects.find((p) => p.key === key);
      const n = project ? await yt.unresolved(project) : 0;
      if (!project) now.set(key, null);
      else if (n >= 0) now.set(key, projectCard(project, n, yt.base));
    });
    goOn();
    return now;
  }

  /** Draws the cards that do not say what YouTrack says now. The others, and those of issues that are gone, stay untouched. */
  async function renew(cards) {
    const from = seen.length;
    const now = await read(cards);
    // reading takes a while, and what people have changed meanwhile is newer
    seen.slice(from).forEach((id) => now.delete(id));
    const { changed, failed } = await ask('update', { cards: cards.filter((c) => now.get(c.id)).map((c) => ({ node: c.node, card: now.get(c.id) })) });
    const gone = cards.filter((c) => now.get(c.id) === null);
    return { now, gone, changed, failed: cards.filter((c) => failed.includes(c.node)), same: cards.length - gone.length - changed - failed.length };
  }

  // ------------------------------------------------------------------ screens

  /** One line above the screen, until the next one comes. It stays in sight, because people may be at the end of a long screen. */
  function tell(text, bad) {
    news.replaceChildren(...(text && !bad ? [h('p', { class: 'notice' }, text)] : []));
    errors.replaceChildren(...(text && bad ? [alert(text)] : []));
    line.className = 'say say-stays';
  }

  /**
   * Shows a screen. focus: what gets the focus after an action in this window; without it the focus stays where it was. While people
   * work on the board it stays there.
   */
  function put(name, el, { focus, text, bad } = {}) {
    const had = page.contains(document.activeElement) ? document.activeElement.id || 'none' : '';
    const find = (selector) => [...page.querySelectorAll(selector)].find((one) => !one.disabled);
    // the main screen is drawn again whenever the board changes
    const again = name === 'main' && state.shown === name;
    turn += 1;
    state.shown = name;
    page.replaceChildren(el);
    tell(text, bad);
    line.className = 'say';
    if (!again) window.scrollTo(0, 0);
    if (!focus && !had) return;
    const target = (focus && find(focus)) || (had && document.getElementById(had)) || find('button, input, select');
    if (target && (document.hasFocus() || name === 'connect')) target.focus();
  }

  /** The screen that fits what is selected. */
  function home(options) {
    const card = single();
    // the last sync does not know about what this action has done
    if (options && options.text) state.result = null;
    if (!youtrack) connect();
    else if (!card || card.node === state.closed) main(options);
    else if (card.kind === 'issue') issue(card, options);
    else project(card, options);
  }

  /** The first screen: what the button on a card asked for, or the one that fits. */
  function start() {
    const cards = picked();
    const { command } = state.file;
    // somebody who has to connect first still wants it afterwards
    if (youtrack) state.file.command = '';
    if (command !== 'sync' || !cards.length) {
      home();
      return;
    }
    if (single()) state.closed = cards[0].node;
    main();
    sync(cards);
  }

  function enter(account) {
    state.account = account;
    youtrack = window.YouTrack.connect(account);
    foot.replaceChildren(h('span', { class: 'muted' }, t('connectedAs', { base: short(account.base), name: account.name })), textButton(t('disconnect'), disconnect));
    foot.hidden = false;
  }

  /** base: where the person was connected. Otherwise the address of the cards is offered, and it comes from the file. */
  function connect(base) {
    const offer = base || most(state.board.cards.map((c) => c.base).filter((one) => one.startsWith('https:')));
    // people have to look at an address that comes from the file before they give their token
    const focus = base ? '[type=password]' : 'input';
    put('connect', Views.connect({ base: '', offer, note: offer && !base ? t('offer') : '', done: (account) => {
      // when Figma cannot keep it, the question comes again next time
      ask('account', { account }).catch(() => {});
      enter(account);
      start();
    } }), { focus });
  }

  async function disconnect() {
    const { base } = state.account;
    try {
      await ask('account', { account: null });
    } catch (e) {
      tell(t('notDeleted'), true);
      return;
    }
    Object.assign(state, { account: null, syncing: false, result: null, closed: '', project: '' });
    youtrack = null;
    foot.hidden = true;
    connect(base);
  }

  // ------------------------------------------------------------------ the main screen

  function main(options) {
    const { cards, notes } = state.board;
    const items = written();
    const empty = notes.length - items.length;
    const others = cards.filter((c) => c.base !== state.account.base);
    const card = single();
    // a way back above the list would push the list down under the mouse, and YouTrack may have nothing to show for the card
    const listed = !!card && untouched().some(([, list]) => list.some((c) => c.node === card.node));
    put('main', h('div', { class: 'body view' },
      notes.length ? h('div', { class: 'notes' }, h('h1', {}, many('notes', notes.length)),
        h('p', { class: 'muted' }, items.length ? many('turnWhy', items.length) + (empty ? ' ' + many('empty', empty) : '') : t('onlyEmpty')),
        items.length ? h('div', { class: 'actions' }, button(many('turn', items.length), turnNotes, { id: 'go-turn', class: 'button button-main' })) : null) : null,
      h(notes.length ? 'h2' : 'h1', {}, t('add')),
      h('div', { class: 'actions add' }, button(t('addIssues'), find, { id: 'go-find', class: items.length ? 'button' : 'button button-main' }),
        button(t('newIssue'), () => create([{ summary: '', description: '' }], '#go-new'), { id: 'go-new' }), button(t('projectCard'), pick, { id: 'go-pick' })),
      h('div', { class: 'issues-head' }, h('h2', {}, cards.length ? many('cards', cards.length) : t('cardsNone')),
        mine().length ? textButton(t(state.syncing ? 'syncing' : 'sync'), () => sync(mine()), { id: 'go-sync' }) : null),
      h('p', { class: 'muted' }, t('hint')),
      card && !listed ? h('div', { class: 'line' }, textButton(t('again', { id: card.id }), () => { state.closed = ''; home(); }, { id: 'go-again' })) : null,
      h('div', { id: 'result', role: 'status' }, result()),
      others.length ? h('p', { class: 'notice' }, many('others', others.length, { bases: [...new Set(others.map((c) => short(c.base)))].join(', ') })) : null), options);
  }

  /** The cards that the last sync could not bring up to date, as far as they are still there: [[text, cards], …]. */
  function untouched() {
    const { failed = [], gone = [] } = state.result || {};
    const here = (list) => list.filter((c) => state.board.cards.some((one) => one.node === c.node));
    return [['stuck', here(failed)], ['gone', here(gone)]].filter(([, list]) => list.length);
  }

  /** What the last sync did. */
  function result() {
    if (!state.result) return [];
    const { trouble, changed, same } = state.result;
    if (trouble) return [h('p', { class: 'notice notice-bad' }, trouble)];
    const did = [['changed', changed], ['same', same]].filter(([, n]) => n).map(([key, n]) => many(key, n)).join(' ');
    const shows = (list, id) => h('p', {}, textButton(t('show', { id }), () => show(list.filter((c) => c.id === id)), { id: 'show-' + id }));
    const lists = untouched().map(([key, list]) => [h('p', {}, many(key, list.length)), [...new Set(list.map((c) => c.id))].map((id) => shows(list, id))]);
    return did || lists.length ? [h('div', { class: 'notice' }, did ? h('p', {}, did) : null, lists)] : [];
  }

  function drawSync() {
    const label = document.getElementById('go-sync');
    const box = document.getElementById('result');
    if (label) label.textContent = t(state.syncing ? 'syncing' : 'sync');
    if (box) box.replaceChildren(...result());
  }

  async function sync(cards) {
    if (state.syncing) return;
    const yt = youtrack;
    const where = state.board.page;
    Object.assign(state, { syncing: true, result: null });
    tell('');
    drawSync();
    const done = await renew(cards).catch((e) => ({ trouble: words(e) }));
    if (yt !== youtrack) return;
    Object.assign(state, { syncing: false, result: where === state.board.page ? done : null });
    drawSync();
  }

  /** The list of cards stays open, so that people can go through it. */
  function show(cards) {
    state.closed = cards.length === 1 ? cards[0].node : '';
    ask('show', { nodes: cards.map((c) => c.node) }).catch((e) => tell(words(e), true));
  }

  // ------------------------------------------------------------------ one card

  const backFrom = (card) => () => { state.closed = card.node; home({ focus: '#go-again' }); };

  function issue(card, options) {
    const yt = youtrack;
    let { id } = card;
    state.open = card.node;
    put('issue', Views.issue({ youtrack, id, back: backFrom(card), changed: (now) => {
      if (!now || yt !== youtrack) return;
      const old = id;
      seen.push(old);
      // an issue that was moved to another project has a new ID
      id = now.id;
      ask('update', { cards: mine().filter((c) => c.id === old).map((c) => ({ node: c.node, card: issueCard(now, yt.base) })) })
        .then(({ failed }) => { if (failed.length) tell(many('stuck', failed.length), true); }).catch((e) => tell(words(e), true));
    }, lost: (why) => { if (yt === youtrack) tell(id + ': ' + why, true); } }), options);
  }

  function project(card, options) {
    const url = projectUrl(youtrack.base, card.id);
    const name = h('h1', {}, card.id);
    const number = h('p', { class: 'number', role: 'status' }, t('loading'));
    const bad = h('div', {});
    const syncs = button(t('syncCard'), () => { tell(''); load(); });
    let busy = false;
    async function load() {
      if (busy) return;
      busy = true;
      syncs.textContent = t('syncing');
      bad.replaceChildren();
      try {
        const { now, failed } = await renew(mine().filter((c) => c.id === card.id));
        const says = now.get(card.id);
        if (says) name.textContent = says.title;
        number.textContent = says ? says.about : says === null ? '' : t('counting');
        if (says === null || failed.length) bad.replaceChildren(alert(says === null ? t('projectGone') : many('stuck', failed.length)));
      } catch (e) {
        number.textContent = '';
        bad.replaceChildren(alert(words(e)));
      }
      busy = false;
      syncs.textContent = t('syncCard');
    }
    put('project', h('div', { class: 'body view' }, textButton('\u2039 ' + t('back'), backFrom(card), { class: 'text-button back' }),
      h('p', { class: 'muted' }, t('project') + ' / ' + card.id), name, number, h('div', { class: 'line' }, textButton(t('openInYouTrack'), () => send('open', { url }))),
      bad, h('div', { class: 'actions' }, syncs)), options);
    load();
  }

  // ------------------------------------------------------------------ new cards

  /** Selects the new cards, so with a single one its issue opens. */
  async function add(cards, focus) {
    const now = turn;
    try {
      await ask('place', { cards });
      if (now === turn) home({ focus, text: many('added', cards.length) });
    } catch (e) {
      if (now === turn) tell(words(e), true);
    }
  }

  function find() {
    const { base } = youtrack;
    put('find', Views.find({ youtrack, title: t('addIssues'), many: true, label: (n) => many('addCards', n), act: (list) => add(list.map((one) => issueCard(one, base)), '#go-find'),
      back: () => home({ focus: '#go-find' }) }), { focus: '#find' });
  }

  function pick() {
    const yt = youtrack;
    let projects = [];
    let busy = false;
    const back = () => home({ focus: '#go-pick' });
    const select = h('select', { id: 'project' }, h('option', {}, t('loading')));
    const bad = h('div', {});
    const adds = button(many('addCards', 1), async () => {
      const chosen = projects.find((p) => p.id === select.value);
      if (!chosen || busy) return;
      busy = true;
      adds.textContent = t('loading');
      bad.replaceChildren();
      try {
        const n = await yt.unresolved(chosen);
        // YouTrack can take its time to count, and people go back
        if (!adds.isConnected) return;
        await add([projectCard(chosen, n, yt.base)], '#go-pick');
      } catch (e) {
        bad.replaceChildren(alert(Views.problem(e, yt.base)));
      }
      busy = false;
      adds.textContent = many('addCards', 1);
    }, { class: 'button button-main' });
    put('pick', h('div', { class: 'body view' },
      textButton('\u2039 ' + t('back'), back, { class: 'text-button back' }), h('h1', {}, t('projectCard')), h('p', { class: 'muted' }, t('projectWhy')),
      h('div', { class: 'field' }, h('label', { for: 'project' }, t('project')), select), bad, h('div', { class: 'actions' }, adds)), { focus: 'select' });
    yt.projects().then((list) => {
      projects = list;
      select.replaceChildren(...list.map((p) => h('option', { value: p.id, selected: p.key === usual() }, p.name + ' (' + p.key + ')')));
      if (!list.length) bad.replaceChildren(alert(t('projectNone')));
    }).catch((e) => {
      select.replaceChildren();
      bad.replaceChildren(alert(Views.problem(e, yt.base)));
    });
  }

  /** People may have typed on the notes since they selected them. */
  async function turnNotes() {
    await ask('refresh').catch(() => {});
    const items = written();
    if (state.shown === 'main' && items.length) create(items, '#go-turn');
  }

  /** The address of a card in this file; '' in a public plugin, because Figma does not tell it the key of the file. */
  function addressOf(node) {
    const { key, name, editor } = state.file;
    const file = 'https://www.figma.com/' + (editor === 'figjam' ? 'board/' : 'design/') + key + '/' + encodeURIComponent(name);
    const link = key && core.parseUrl(file + '?node-id=' + node.replace(/:/g, '-'));
    return link ? link.url : '';
  }

  /** items: [{ summary, description, node, text }]. node: the note that the card replaces, text: what is written on it. */
  function create(items, focus) {
    const yt = youtrack;
    const unlinked = [];
    let made = 0;
    let trouble = '';
    const leave = () => { if (now === turn) home({ focus, text: trouble || (made ? many('created', made) : ''), bad: !!trouble }); };

    /** The card of a new issue, and the link from the issue to this file. */
    async function settle(issue, { node, text }) {
      const card = issueCard(issue, yt.base);
      const { name } = state.file;
      let url = '';
      made += 1;
      try {
        url = addressOf((await ask(node ? 'replace' : 'place', node ? { node, text, card } : { cards: [card] })).nodes[0]);
      } catch (e) {
        // the other notes have to stay notes without an issue, otherwise people would make their issues twice
        trouble = t('noCard', { id: issue.id });
        leave();
        return;
      }
      try {
        if (url && yt === youtrack) await yt.link(issue.id, [{ url, title: name }], name);
      } catch (e) {
        // notFound: the app Design Links for Figma is not switched on in this project, and nobody misses a link
        if (e.code === 'notFound') return;
        unlinked.push(issue.id);
        trouble = t('notLinked', { ids: unlinked.join(', ') });
      }
    }

    const keep = (key) => { state.project = key; };
    put('create', Views.create({ youtrack, items, project: usual(), keep, made: settle, done: leave, back: leave, waits: true }), { focus: 'input, select' });
    const now = turn;
  }

  // ------------------------------------------------------------------ messages from code.js

  const messages = {
    file: (m) => {
      state.file = { editor: m.editor, key: m.key, command: m.command };
      if (m.account && m.account.token && readBase(m.account.base) === m.account.base) enter(m.account);
    },
    board: (m) => {
      const before = state.board;
      // people can select something while the window still loads. The board comes again, right after the file
      if (!state.file || JSON.stringify(m) === last) return;
      last = JSON.stringify(m);
      state.file.name = m.name;
      state.board = { page: m.page, cards: m.cards.filter(valid), selected: m.selected, notes: m.notes };
      if (!before) {
        start();
        return;
      }
      if (before.page !== m.page) state.result = null;
      const what = (board) => JSON.stringify([board.page, board.selected, board.notes.map((note) => note.node)]);
      const other = what(before) !== what(m);
      const card = single();
      if (other && !(card && card.node === state.closed)) state.closed = '';
      const comment = document.getElementById('comment');
      if (state.shown === 'main') home();
      else if (other && ['issue', 'project'].includes(state.shown)) {
        if (comment && comment.value.trim()) tell(card && card.node === state.open ? '' : t('writing'));
        else home();
      }
    },
    answer: (m) => {
      const one = waiting[m.n];
      if (!one) return;
      delete waiting[m.n];
      if (m.failed) one.reject(Object.assign(new Error('Figma'), { code: 'figma' }));
      else one.resolve(m.result);
    }
  };

  window.addEventListener('message', (e) => {
    if (e.source !== window.parent && e.source !== window.top) return;
    const m = e.data && e.data.pluginMessage;
    if (m && Object.prototype.hasOwnProperty.call(messages, m.type)) messages[m.type](m);
  });
  // Figma does not tell when somebody types on a selected note
  const look = () => { if (state.shown === 'main') send('refresh'); };
  window.addEventListener('focus', look);
  document.documentElement.addEventListener('mouseenter', look);

  send('ready');
})();
