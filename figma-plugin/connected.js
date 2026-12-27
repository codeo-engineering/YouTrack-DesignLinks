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
 * The plugin for people who have connected it with a token of their YouTrack: they see, create, link and change issues inside
 * Figma. ui.js draws the main screen and the settings and decides which address counts. The other screens are in
 * plugin-common/views.js, the requests in plugin-common/youtrack.js.
 */
(function () {
  const core = window.FigmaCore;
  const { t, h, button, textButton, send, short } = window.Parts;
  const Views = window.Views;
  // each issue costs a request for its state and assignee
  const MAX_ROWS = 30;
  const MAX_PLACES = 3;
  // people come back to the window with every click, and that is not always worth all the requests
  const FRESH_MS = 10000;

  /** Figma lets plugins ask only addresses with https, and this computer. */
  const reachable = (base) => /^https:|^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(base);

  /**
   * What YouTrack said so far.
   *   list     issues that link to the file, null while they are read; turn: the last request for them, at: its time; more: there are others
   *   older    the app in YouTrack is older than this list, or not there. Then the Dev resources are the list, as without a connection
   *   trouble  the error of the last request
   *   known    issue ID: the issue with its state and assignee; asked: the last request for it
   *   layers   ID of a layer: its name, '' when it is not known
   */
  const nothing = (source) => ({ source, list: null, more: false, turn: 0, at: 0, older: false, trouble: null, known: {}, asked: {}, layers: {}, all: false });

  /**
   * What ui.js lends: state; question(): something that people have to answer first; fileLink(), designs() and chosen(): the file and
   * what is selected in it; inFile(): the issues among the Dev resources; notice({ bad, info }), show(screen), render(focus) and
   * drawIssues(focus).
   */
  window.Connected = function ({ state, question, fileLink, designs, chosen, inFile, notice, show, render, drawIssues }) {
    let data = nothing('');

    /** A token counts only for the very address that it was entered for. */
    const account = () => (state.settings && reachable(state.settings.base) && state.accounts[state.settings.base]) || null;
    /** Nothing is sent before a question about the address or the file is answered. */
    const on = () => !!account() && !question() && !!fileLink();
    const youtrack = () => window.YouTrack.connect({ base: state.settings.base, token: account().token });

    // ------------------------------------------------------------------ the list

    /** null while they are read. */
    function issues() {
      if (!data.older) return data.list;
      if (!state.links) return null;
      const found = {};
      inFile().forEach(({ id, summary, node }) => { (found[id] = found[id] || { id, summary, resolved: false, nodes: [] }).nodes.push(node); });
      return Object.values(found);
    }

    /** The issues of the selected layers, of the frames around a single one and of the whole file (''). Without a selection: all of them. */
    function rows() {
      const { total, layers, around } = state.target;
      const near = ['', ...layers.map((layer) => layer.id), ...around];
      // the Dev resources are those of the selection already
      const counts = (node) => data.older || !total || near.includes(node);
      return issues().map((issue) => ({ ...issue, nodes: [...new Set(issue.nodes)].filter(counts) })).filter((issue) => issue.nodes.length);
    }

    const visible = () => (data.all ? rows() : rows().slice(0, MAX_ROWS));

    /** Where an issue is linked, without what people see selected. */
    function elsewhere({ nodes }) {
      const { total, layers, page } = state.target;
      return nodes.filter((node) => node !== page.id && !(total === 1 && node === layers[0].id));
    }

    function place(id, node) {
      const name = data.layers[node];
      if (!node) return h('span', { class: 'muted' }, t('wholeFile'));
      return name ? textButton(t('on', { name }), () => send('show', { id: node }), { id: 'on-' + id + '-' + node }) : null;
    }

    function row(issue) {
      const { id } = issue;
      const known = data.known[id];
      const { summary, resolved, assignee } = known || issue;
      const places = elsewhere(issue);
      return h('li', { class: 'issue' },
        h('button', { type: 'button', class: 'open', id: 'issue-' + id, onclick: () => openIssue(id, 'issue-' + id) },
          h('strong', { class: resolved ? 'resolved' : null }, id), ' ', summary),
        h('div', { class: 'facts' },
          h('span', {}, known ? Views.stateChip(known) : null, assignee && assignee.value ? h('span', { class: 'muted' }, assignee.value) : null),
          h('span', {}, places.slice(0, MAX_PLACES).map((node) => place(id, node)),
            places.length > MAX_PLACES ? h('span', { class: 'muted' }, '+' + (places.length - MAX_PLACES)) : null)));
    }

    function showAll() {
      const next = rows()[MAX_ROWS].id;
      data.all = true;
      drawIssues('issue-' + next);
      fill();
    }

    /** What is under the heading "Linked issues". */
    function view() {
      const { trouble, older } = data;
      const problem = trouble ? [h('p', { class: 'notice notice-bad', role: 'alert' }, Views.problem(trouble, state.settings.base)),
        trouble.code === 'token' ? h('div', { class: 'actions' }, button(t('connectAgain'), connect, { id: 'connect' })) : null] : [];
      if (!issues()) return trouble ? problem : [h('p', { class: 'muted' }, t('loading'))];
      const total = rows().length;
      return [problem, total ? h('ul', {}, visible().map(row)) : h('p', { class: 'muted' }, t('none') + (older ? ' ' + t('noneYet') : '')),
        visible().length < total ? textButton(t('showAll', { n: total }), showAll) : null,
        data.more ? h('p', { class: 'muted' }, t('onlyLatest', { n: data.list.length })) : null];
    }

    /** Reads the list. fresh: also what is known already about its issues. */
    async function load(fresh) {
      if (!on()) return;
      const mine = (data.turn += 1);
      const now = data;
      if (fresh) data.at = Date.now();
      let found = { issues: null, more: false };
      let trouble = null;
      try {
        found = await youtrack().linked(fileLink().key);
      } catch (e) {
        trouble = e;
      }
      if (now !== data || mine !== data.turn) return;
      const older = !!trouble && trouble.code === 'notFound';
      Object.assign(data, { list: found.issues, more: found.more, older, trouble: older ? null : trouble });
      drawIssues();
      fill(fresh);
    }

    /** State, assignee and names of the layers for the issues that people see. */
    async function fill(fresh) {
      if (!on() || !state.target || !issues()) return;
      const { asked, known, layers } = data;
      const nodes = visible().flatMap((issue) => elsewhere(issue).slice(0, MAX_PLACES)).filter((node) => node && (fresh || layers[node] === undefined));
      nodes.forEach((node) => { layers[node] = layers[node] || ''; });
      if (nodes.length) send('names', { ids: nodes });
      const ids = visible().map((issue) => issue.id).filter((id) => fresh || !asked[id]);
      if (!ids.length) return;
      const mine = {};
      let trouble = null;
      ids.forEach((id) => { asked[id] = mine; });
      try {
        const found = await youtrack().issues(ids);
        // an issue may have been asked for again or changed here since then
        ids.forEach((id, i) => { if (asked[id] === mine) known[id] = found[i]; });
      } catch (e) {
        ids.forEach((id) => { if (asked[id] === mine) delete asked[id]; });
        trouble = e;
      }
      // the list may be read again by now, or it may have failed. Then its own answer counts
      if (data.asked !== asked || !issues()) return;
      data.trouble = trouble;
      drawIssues();
    }

    // ------------------------------------------------------------------ screens

    function leave(focus) {
      state.screen = null;
      render(focus);
      send('refresh');
      load();
    }

    /** What happened, on the main screen. People who have left the form since then stay where they are and see it there or later. */
    function tell(screen, news) {
      const here = state.screen === screen;
      if (here) state.screen = null;
      Object.assign(state, { info: '', bad: '' }, news);
      if (!state.setup) render(here && 'news');
      load();
    }

    /** The designs that a form is about stay the same, whatever people select while it is open. So it says which ones they are. */
    function about(screen) {
      screen.querySelector('h1').after(h('p', { class: 'muted chosen' }, t('toLink', { names: chosen() })));
      return screen;
    }

    function openIssue(id, from, news) {
      const { known, asked } = data;
      // both may come after people have gone back, or have connected with another YouTrack
      const changed = (now) => {
        if (now) known[id] = now;
        asked[id] = {};
        drawIssues();
      };
      const lost = (why) => tell(screen, { bad: t('notSaved', { id }) + ' ' + why });
      const screen = Views.issue({ youtrack: youtrack(), id, back: () => leave(from), changed, lost });
      if (news) screen.firstChild.after(notice(news));
      show(screen);
    }

    /** Why the designs are not linked. The issue itself is there, so "not found" is about the app. */
    function whyNot(error, issue) {
      // YouTrack says this to people for whom an administrator has not made the app visible
      if (error.code === 'notFound') return /restricted/i.test(error.text) ? t('notVisible') : t('noApp', { project: issue.project.name });
      if (error.text === 'full') return t('issueFull', { id: issue.id, max: core.MAX_DESIGNS });
      return Views.problem(error, state.settings.base);
    }

    /** What a form needs to know about the selection of now. */
    const selection = () => ({ youtrack: youtrack(), file: state.file.name, list: designs(), total: Math.max(state.target.total, 1) });
    const leftOut = (n, total) => (n ? ' ' + t('leftOut', { n, total, max: core.MAX_DESIGNS }) : '');

    function create() {
      const { base, project } = state.settings;
      const { youtrack: client, file, list, total } = selection();
      let news = null;
      const screen = Views.create({
        youtrack: client, project: project || state.projects[base] || '', back: () => leave('do-create'),
        items: [{ summary: core.clean(list[0].title, 200) + (list.length > 1 ? ' +' + (list.length - 1) : ''), description: '' }],
        keep: (key) => { state.projects[base] = key; send('project', { base, project: key }); },
        made: async (issue) => {
          try {
            await client.link(issue.id, list, file);
            news = { info: t('made', { id: issue.id }) + leftOut(total - list.length, total) };
          } catch (e) {
            news = { bad: t('madeOnly', { id: issue.id }) + ' ' + whyNot(e, issue) };
          }
        },
        done: ([issue]) => { if (state.screen === screen) openIssue(issue.id, 'do-create', news); else tell(screen, news); }
      });
      show(about(screen));
    }

    function link() {
      const { youtrack: client, file, list, total } = selection();
      const answer = h('div', { class: 'stick' });
      const screen = Views.find({
        youtrack: client, title: t('link'), label: t('linkHere'), back: () => leave('do-link'),
        act: async (issue) => {
          answer.replaceChildren(notice({ info: t('linking', { id: issue.id }) }));
          try {
            const { already, full } = await client.link(issue.id, list, file);
            const said = already.length + full < list.length ? 'linkedTo' : 'linkedBefore';
            tell(screen, { info: t(said, { id: issue.id }) + leftOut(total - list.length + full, total) });
          } catch (e) {
            const bad = whyNot(e, issue);
            if (state.screen === screen) answer.replaceChildren(notice({ bad }));
            else tell(screen, { bad: t('notSaved', { id: issue.id }) + ' ' + bad });
          }
        }
      });
      screen.append(answer);
      show(about(screen));
    }

    // ------------------------------------------------------------------ the connection

    /** The message `file` ends this screen when code.js has stored the token. */
    function connect() {
      const { base } = state.settings;
      const screen = Views.connect({ base, cancel: () => leave('connect'),
        done: ({ token, login, name }) => { if (state.screen === screen) send('account', { base, account: { token, login, name } }); } });
      show(screen);
    }

    /** One quiet line for people who have not connected. */
    function hint() {
      if (account() || question() || !reachable(state.settings.base)) return null;
      return h('p', { class: 'muted hint' }, t('connectHint') + ' ', textButton(t('connectNow'), connect, { id: 'connect' }));
    }

    /** The part of the settings about the connection. */
    function settings() {
      const { base } = state.settings;
      const mine = account();
      const line = mine ? t('connectedAs', { base: short(base), name: mine.name })
        : state.info || t('notConnected') + (reachable(base) ? '' : ' ' + t('baseHttp', { base }));
      const action = mine ? button(t('disconnect'), () => send('account', { base, account: null }))
        : reachable(base) && !question() ? button(t('connectNow'), connect, { id: 'connect' }) : null;
      // the tokens for other addresses, for example a former one of the same YouTrack
      const others = Object.keys(state.accounts).filter((other) => !mine || other !== base);
      return h('section', { class: 'connection' }, h('h2', {}, t('connection')), h('p', { class: 'muted', role: 'status', id: 'connection', tabindex: '-1' }, line),
        action ? h('div', { class: 'actions' }, action) : null,
        others.map((other) => [h('p', { class: 'muted' }, t('connectedAs', { base: short(other), name: state.accounts[other].name })),
          h('div', { class: 'actions' }, button(t('disconnect'), () => send('account', { base: other, account: null }), { id: 'disconnect-' + other }))]));
    }

    return {
      on, account, view, hint, settings, create, link,

      /** After every message about the file: another address, token or file has another list. again: people have connected, maybe with the same token. */
      sync(again) {
        const source = on() ? JSON.stringify([state.settings.base, account().token, fileLink().key]) : '';
        if (source === data.source && !again) return;
        data = nothing(source);
        load(true);
      },

      /** The selection or the Dev resources may have changed. other: people selected something else. */
      changed(other) {
        if (other) data.all = false;
        fill();
      },

      names(names) {
        Object.assign(data.layers, names);
        drawIssues();
      },

      /** The button. */
      refresh() {
        Object.assign(data, { list: null, more: false, older: false, trouble: null });
        load(true);
      },

      /** People came back to the window. */
      comeBack() {
        if (Date.now() - data.at > FRESH_MS) load(true);
      }
    };
  };
})();
