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
 * The Designs panel of an issue. Shows the stored designs at once, then asks the app to check those that were not
 * checked for a while. A click on a preview opens the viewer (viewer.js) in YouTrack's modal mode.
 */
import { ago, errorText, problemOf, setLanguage, t, when } from '../common/i18n.js';
import { button, h, iconButton, link, notice, picture } from '../common/ui.js';
import { createViewer } from './viewer.js';

const core = window.FigmaCore;
const FRESH_MS = 2 * 60 * 1000;
// Figma is asked after YouTrack has answered, so the panel looks again until the check is done
const LOOK_MS = 900;
const LOOK_AGAIN_MS = 30 * 1000;
const MAX_LOOKS = 60;
const MAX_ROUNDS = 8;
const MAX_SEEN = 400;

const root = document.getElementById('app');
const state = {
  items: [], canEdit: false, hasToken: true, until: 0, busyMark: 0, left: 0, now: 0, notYet: '', unstored: 0,
  checking: false, adding: false, draft: '', busy: '', problem: null, info: '', menu: '', asking: '', updated: new Set()
};
let host;
let viewer = null;
let toFocus = '';
let following = 0;

const call = (path, init = {}) => host.fetchApp('backend/' + path, { scope: true, ...init });
const post = (path, body) => call(path, { method: 'POST', body });

// ------------------------------------------------------------------ "Updated" since the last visit, in this browser

async function readSeen() {
  try {
    const seen = JSON.parse(await host.storage.getItem('seen') || '{}');
    return seen && typeof seen === 'object' ? seen : {};
  } catch (e) {
    return {};
  }
}

async function markSeen() {
  const issue = window.YTApp.entity.id + '|';
  const seen = await readSeen();
  state.items.forEach((item) => {
    if (!item.at) return;
    const last = seen[issue + item.id];
    if (last && item.at > last[0]) state.updated.add(item.id);
    seen[issue + item.id] = [item.at, Date.now()];
  });
  const kept = Object.entries(seen).sort((a, b) => b[1][1] - a[1][1]).slice(0, MAX_SEEN);
  try {
    await host.storage.setItem('seen', JSON.stringify(Object.fromEntries(kept)));
  } catch (e) {
    // without storage nothing is marked as updated
  }
}

// ------------------------------------------------------------------ actions

function take(answer) {
  ['items', 'canEdit', 'hasToken', 'until', 'left', 'now', 'notYet', 'unstored'].forEach((name) => {
    if (answer && answer[name] !== undefined) state[name] = answer[name];
  });
  state.busyMark = (answer && answer.busy) || 0;
  return answer || {};
}

/** What is on the screen, to draw it again only when it has changed. */
const shownNow = () => JSON.stringify([state.items, state.until, state.left, state.checking, state.problem]);

/**
 * Looks at the designs until the check that somebody started is done. An issue with many files needs several rounds; since is
 * the time when the first one began.
 */
async function follow(since) {
  const mine = ++following;
  const mineStill = () => mine === following;
  let rounds = 1;
  const again = async (problem) => {
    if (problem || !since || rounds >= MAX_ROUNDS || !state.items.some((item) => item.checked < since)) return null;
    rounds += 1;
    return take(await post('designs/refresh', { since }));
  };
  let answer = { problem: state.problem };
  state.checking = true;
  render();
  for (let look = 0; look < MAX_LOOKS; look++) {
    const before = shownNow();
    try {
      if (state.busyMark) {
        await new Promise((resolve) => { setTimeout(resolve, LOOK_MS); });
        const seen = mineStill() && await call('designs');
        if (!mineStill()) return;
        answer = take(seen);
      } else {
        const next = await again(answer.problem);
        if (!mineStill()) return;
        if (!next) break;
        answer = next;
      }
    } catch (e) {
      break;
    }
    if (!state.busyMark && answer.problem && answer.problem.code !== 'noToken') state.problem = answer.problem;
    if (shownNow() !== before) render();
  }
  state.checking = false;
  await markSeen();
  render();
}

/** Runs a request, shows what is busy, and turns a failure into a message. */
async function run(name, request) {
  if (state.busy) return null;
  Object.assign(state, { busy: name, problem: null, info: '', menu: '', asking: '' });
  render();
  let answer = null;
  try {
    answer = take(await request());
  } catch (e) {
    state.problem = problemOf(e);
  }
  state.busy = '';
  if (answer && !state.busyMark && answer.problem && answer.problem.code !== 'noToken') state.problem = answer.problem;
  if (answer && (state.busyMark || answer.since)) follow(name === 'sync' ? answer.since : 0);
  else render();
  return answer;
}

async function addDesign() {
  const url = state.draft.trim();
  if (!url) return;
  toFocus = 'link';
  const answer = await run('add', () => post('designs/link', { url }));
  if (answer) {
    Object.assign(state, { adding: false, draft: '', info: answer.known ? t('known') : '' });
    toFocus = 'add';
    render();
  }
}

/** Designs that this panel has asked Figma for, and 'text' for links in the description. After an error the scheduled rule tries again, or somebody who clicks Sync. */
const asked = new Set();

async function refresh(force) {
  const answer = await run('sync', () => post('designs/refresh', { force }));
  asked.add('text');
  state.items.forEach((item) => asked.add(item.id));
  return answer;
}

async function copy(item) {
  try {
    await navigator.clipboard.writeText(item.url);
    state.info = t('copied');
  } catch (e) {
    state.info = item.url;
  }
  state.menu = '';
  render();
}

async function addLive(item) {
  const answer = await run('live', () => post('designs/comment', { id: item.id }));
  if (answer) {
    state.info = t('liveDone');
    render();
  }
}

function openViewer(item) {
  viewer = createViewer({ item, call, post, close: leaveViewer });
  document.documentElement.classList.add('fd-modal');
  root.replaceChildren(viewer.el);
  if (host.enterModalMode) host.enterModalMode();
  viewer.start();
}

/** YouTrack 2026.2 does not tell when a widget leaves the modal mode, so the viewer does not wait for it. */
function leaveViewer() {
  if (host.exitModalMode) host.exitModalMode();
  closeViewer();
}

function closeViewer() {
  if (!viewer) return;
  toFocus = 'open:' + viewer.id;
  viewer.destroy();
  viewer = null;
  document.documentElement.classList.remove('fd-modal');
  render();
}

// ------------------------------------------------------------------ view

function badges(item) {
  const list = [];
  if (item.err) list.push(h('span', { class: 'fd-badge fd-badge-bad', title: errorText(item.err) }, t(item.err === 'forbidden' ? 'badForbidden' : 'badNotFound')));
  if (item.status) list.push(h('span', { class: 'fd-badge fd-badge-' + item.status }, t(item.status)));
  if (state.updated.has(item.id)) list.push(h('span', { class: 'fd-badge fd-badge-updated', title: t('updatedTip') }, t('updated')));
  return list;
}

function menu(item) {
  const entry = (label, onclick) => h('button', { type: 'button', role: 'menuitem', 'data-focus': 'entry:' + label, onclick }, label);
  return h('div', { class: 'fd-menu', role: 'menu' },
    entry(t('live'), () => addLive(item)),
    entry(t('copy'), () => copy(item)),
    state.canEdit ? entry(t('remove'), () => { Object.assign(state, { menu: '', asking: item.id }); toFocus = 'remove'; render(); }) : null);
}

function question(item) {
  return h('div', { class: 'fd-ask' }, h('p', {}, t('removeAsk')), h('div', { class: 'fd-row' },
    button(t('remove'), { class: 'fd-button-main', 'data-focus': 'remove',
      onclick: () => { toFocus = 'add'; run('remove', () => post('designs/unlink', { id: item.id })); } }),
    button(t('cancel'), { onclick: () => { state.asking = ''; toFocus = 'more:' + item.id; render(); } })));
}

function card(item) {
  const name = core.title(item);
  const file = item.file && item.file !== name ? item.file : '';
  const time = item.at ? h('span', { title: when(item.at) }, item.by ? t('changedBy', { time: ago(item.at), name: item.by }) : ago(item.at))
    : item.err ? null : t(state.checking && !item.checked ? 'checking' : 'pending');
  return h('li', { class: 'fd-card' },
    h('button', { type: 'button', class: 'fd-thumb', 'aria-label': t('preview', { title: name }), 'data-focus': 'open:' + item.id,
      onclick: () => openViewer(item) }, state.checking && !item.checked ? h('span', { class: 'fd-picture fd-picture-wait' }) : picture(item.thumb, '')),
    h('div', { class: 'fd-card-text' },
      h('div', { class: 'fd-card-head' },
        link(name, item.url, { class: 'fd-name', title: t('open') }),
        iconButton('more', t('more', { title: name }), { 'aria-haspopup': 'menu', 'aria-expanded': String(state.menu === item.id), 'data-focus': 'more:' + item.id,
          onclick: () => { state.menu = state.menu === item.id ? '' : item.id; toFocus = state.menu ? 'menu' : 'more:' + item.id; render(); } })),
      file ? h('div', { class: 'fd-muted fd-cut' }, file) : null,
      h('div', { class: 'fd-muted fd-cut' }, time),
      h('div', { class: 'fd-badges' }, badges(item))),
    state.menu === item.id ? menu(item) : null,
    state.asking === item.id ? question(item) : null);
}

function form() {
  const input = h('input', { class: 'fd-input', id: 'fd-link', type: 'text', inputmode: 'url', placeholder: t('linkHint'), autocomplete: 'off', 'data-focus': 'link',
    oninput: () => { state.draft = input.value; },
    // YouTrack's frame has no allow-forms, so there is no submit event
    onkeydown: (e) => { if (e.key === 'Enter') addDesign(); } });
  input.value = state.draft;
  return h('div', { class: 'fd-form' }, h('label', { for: 'fd-link' }, t('linkLabel')), h('div', { class: 'fd-row' }, input,
    button(t('linkIt'), { class: 'fd-button-main', disabled: !!state.busy, onclick: () => addDesign() }),
    button(t('cancel'), { onclick: () => { Object.assign(state, { adding: false, draft: '', problem: null }); toFocus = 'add'; render(); } })));
}

function problem() {
  if (state.problem) {
    return notice('error', errorText(state.problem.code, state.problem.until));
  }
  if (!state.hasToken && state.canEdit && (state.items.length || state.adding)) return notice('info', errorText('noToken'));
  if (state.notYet) return notice('info', t(state.notYet === 'text' ? 'notYetText' : 'notYetLater'));
  if (state.info) return notice('info', state.info);
  if (state.left && state.canEdit) return notice('info', t('leftInFigma', { n: state.left }));
  return null;
}

function render() {
  if (viewer) return;
  const syncing = state.checking || state.busy === 'sync';
  // a check draws again while people type or use a menu
  const active = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.focus : '';
  const caret = active === 'link' ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;
  root.replaceChildren(
    h('div', { class: 'fd-head' },
      // YouTrack writes the name of the panel above it
      h('h2', {}, state.items.length === 1 ? t('one') : state.items.length ? t('many', { n: state.items.length }) : t('noDesigns')),
      h('span', { class: 'fd-space' }),
      state.canEdit && state.items.length ? button(syncing ? t('syncing') : t('sync'), { class: syncing ? 'fd-busy' : '', disabled: !!state.busy || syncing, 'data-focus': 'sync', onclick: () => refresh(true) }, 'sync') : null,
      state.canEdit && !state.adding ? button(t('add'), { 'data-focus': 'add', onclick: () => { state.adding = true; state.info = ''; toFocus = 'link'; render(); } }, 'plus') : null),
    ...[state.adding ? form() : null, problem(), state.items.length ? h('ul', { class: 'fd-cards' }, state.items.map(card)) : null].filter(Boolean));
  const target = toFocus || active;
  if (target) {
    const el = target === 'menu' ? root.querySelector('.fd-menu button') : root.querySelector('[data-focus="' + CSS.escape(target) + '"]');
    if (el) el.focus();
    if (el && !toFocus && caret) el.setSelectionRange(caret[0], caret[1]);
    toFocus = '';
  }
}

document.addEventListener('click', (e) => {
  if (state.menu && !e.target.closest('.fd-menu, [aria-haspopup]')) { state.menu = ''; render(); }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && state.menu) { toFocus = 'more:' + state.menu; state.menu = ''; render(); }
  if (state.menu && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
    const entries = [...root.querySelectorAll('.fd-menu button')];
    const next = entries.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1);
    entries[(next + entries.length) % entries.length].focus();
    e.preventDefault();
  }
});

/** Shows what others add meanwhile, and links from a new comment. Only while people can see the panel. */
async function look() {
  const free = () => !document.hidden && !viewer && !state.busy && !state.checking && !state.menu && !state.asking;
  if (!free()) return;
  const before = shownNow();
  let answer = null;
  try {
    answer = await call('designs');
  } catch (e) {
    return;
  }
  if (!free()) return;
  take(answer);
  const fresh = (state.unstored && !asked.has('text')) || state.items.some((item) => !item.checked && !asked.has(item.id));
  if (shownNow() === before && !fresh) return;
  await markSeen();
  render();
  // nobody has asked Figma for these yet, and once is enough
  if (fresh && state.canEdit && state.hasToken && !state.until && !state.busyMark) refresh(false);
}

async function start() {
  setLanguage(window.YTApp.locale);
  root.replaceChildren(h('p', { class: 'fd-muted', role: 'status' }, t('loading')));
  host = await window.YTApp.register({ onModalModeChange: ({ isModal }) => { if (!isModal) closeViewer(); } });
  try {
    take(await call('designs'));
    await markSeen();
  } catch (e) {
    root.replaceChildren(notice('error', errorText('unknown'), button(t('retry'), { onclick: start })));
    return;
  }
  if (!state.unstored) render();
  // the clock of the server counts, not the one of this computer
  if (state.busyMark) follow(0);
  else if (state.unstored) refresh(false);
  else if (state.canEdit && state.hasToken && !state.until && state.items.some((item) => state.now - item.checked > FRESH_MS)) refresh(false);
  setInterval(look, LOOK_AGAIN_MS);
  document.addEventListener('visibilitychange', look);
}

start();
