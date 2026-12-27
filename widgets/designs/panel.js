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
 * The Designs panel of an issue. Shows the stored designs at once, then asks the app to check those that were not checked in the last
 * seconds, and again when somebody comes back to the issue. A click on a preview opens the viewer (../common/viewer.js) in YouTrack's modal mode.
 */
import { again } from '../common/again.js';
import { ago, errorText, problemOf, setLanguage, t, when } from '../common/i18n.js';
import { button, h, iconButton, link, linkBox, notice, picture } from '../common/ui.js';
import { createViewer, forget } from '../common/viewer.js';

const core = window.FigmaCore;
// somebody opens the issue or comes back to it, and nobody has checked its designs for so long. Not longer: people come to it right from Figma
const FRESH_MS = 5 * 1000;
// the pointer comes back to the panel, perhaps only on its way to something else, and this panel has asked Figma not long ago
const POINTER_MS = 20 * 1000;
// the issue stays open: mostly the scheduled rule checks them more often than that
const LATE_MS = 150 * 1000;
// Figma is asked after YouTrack has answered, so the panel looks again until the check is done
const LOOK_MS = 900;
// follow(NEVER): until every design has been checked once
const NEVER = 1;
const LOOK_AGAIN_MS = 30 * 1000;
// the pointer comes back to the panel
const LOOK_SOON_MS = 10 * 1000;
const MAX_LOOKS = 60;
const MAX_ROUNDS = 8;
// more links than an issue can have, to tell people how many were left out
const MAX_LINKS = 200;
// trouble that ends without anybody's help
const PASSING = ['network', 'rate', 'figma'];
// the address of YouTrack: the files of the app are below it
const BASE = document.baseURI.split(/\/(?:api\/appResources|widgets)\//)[0];

const root = document.getElementById('app');
const state = {
  items: [], canEdit: false, canComment: false, canNote: false, hasToken: true, until: 0, busyMark: 0, left: 0, now: 0, notYet: '', unstored: 0,
  seen: {}, look: { size: 'small', fit: 'all' }, issue: '', age: 0, checking: '', adding: false, draft: '', busy: '', problem: null, info: '', menu: '', asking: '',
  noting: '', note: '', updated: new Set()
};
let host;
let viewer = null;
let toFocus = '';
let following = 0;
// the end of the last check that people see
let followed = null;
// when this panel has asked Figma last, and when it has looked at the stored designs
let askedAt = -LATE_MS;
let lookedAt = 0;

const call = (path, init = {}) => again(() => host.fetchApp('backend/' + path, { scope: true, ...init }));
const post = (path, body) => call(path, { method: 'POST', body });

/** Links, removes or checks designs. When a workflow does not let somebody change the custom field, the app does that part later by itself. */
async function change(path, body) {
  try {
    return await post(path, body);
  } catch (e) {
    if (problemOf(e).code !== 'workflow') throw e;
    return post(path, { ...body, later: true });
  }
}

// ------------------------------------------------------------------ "Updated" since the last visit

/** What somebody has seen is kept in their profile, so it is the same in every browser. */
async function markSeen() {
  const news = state.items.filter((item) => item.at && item.at !== state.seen[item.id]);
  news.forEach((item) => { if (item.at > state.seen[item.id]) state.updated.add(item.id); });
  if (!news.length || !state.canNote) return;
  try {
    state.seen = (await post('designs/seen', { designs: Object.fromEntries(news.map((item) => [item.id, item.at])) })).seen;
  } catch (e) {
    // without a place for it nothing is marked as updated
  }
}

// ------------------------------------------------------------------ actions

function take(answer) {
  ['items', 'canEdit', 'canComment', 'canNote', 'hasToken', 'until', 'left', 'now', 'notYet', 'unstored', 'seen', 'look', 'issue', 'age'].forEach((name) => {
    if (answer && answer[name] !== undefined) state[name] = answer[name];
  });
  state.busyMark = (answer && answer.busy) || 0;
  return answer || {};
}

/** What is on the screen, to draw it again only when it has changed. */
const shownNow = () => JSON.stringify([state.items.map((item) => ({ ...item, checked: item.checked > 0, known: 0, at: item.at && [item.at, ago(item.at)] })),
  state.until, state.left, state.checking === SHOWN, state.problem]);

// a check that people see on the Sync button, and one that they have not asked for
const SHOWN = 'shown';
const QUIET = 'quiet';

/**
 * Looks at the designs until a check is done. An issue with many files needs several rounds; since is the time when the first one began. isLook:
 * somebody has only opened the issue. how: SHOWN or QUIET. Then only what is new is drawn, and trouble is no news. idle: see update. first: the
 * answer to the first request, which may be complete already, and began: what the panel showed before it.
 */
async function follow(since, isLook, { how = SHOWN, idle = false, first = null, began = shownNow() } = {}) {
  const mine = ++following;
  const mineStill = () => mine === following;
  let rounds = 1;
  const again = async (problem) => {
    if (problem || !since || rounds >= MAX_ROUNDS || !state.items.some((item) => (isLook ? item.known : item.checked) < since)) return null;
    rounds += 1;
    const next = take(await post('designs/refresh', { since, look: !!isLook, idle }));
    return next.since || state.busyMark ? next : null;
  };
  let answer = first || { problem: state.problem };
  let isNew = !!first;
  state.checking = how;
  if (how === SHOWN || shownNow() !== began) render();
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
      isNew = true;
    } catch (e) {
      break;
    }
    if (how === SHOWN && !state.busyMark && answer.problem && answer.problem.code !== 'noToken') state.problem = answer.problem;
    if (shownNow() !== before) render();
  }
  // Figma answers again
  if (isNew && !state.busyMark && !answer.problem && state.problem && PASSING.includes(state.problem.code)) state.problem = null;
  state.checking = '';
  if (how === QUIET && shownNow() === began) return;
  await markSeen();
  render();
}

/** Runs a request, shows what is busy, and turns a failure into a message. */
async function run(name, request) {
  if (state.busy) return null;
  // nobody has asked for that one
  if (state.checking === QUIET) {
    following += 1;
    state.checking = '';
  }
  Object.assign(state, { busy: name, problem: null, info: '', menu: '', asking: '' });
  render();
  let answer = null;
  try {
    answer = take(await request());
  } catch (e) {
    const problem = problemOf(e);
    // the app itself never answers these requests with 403: somebody has lost the permission since the panel was opened
    state.problem = problem.status === 403 ? { ...problem, code: 'mayNot' } : problem;
  }
  state.busy = '';
  if (answer && !state.busyMark && answer.problem && answer.problem.code !== 'noToken') state.problem = answer.problem;
  // one round of the backend is enough for about two files. After new links the panel asks for the rest: designs that nobody has checked yet
  if (answer && (state.busyMark || answer.since)) followed = follow(answer.since || (name === 'add' ? NEVER : 0), name === 'open');
  else render();
  return answer;
}

/** Links one design, or all of several links. */
async function addDesign() {
  const text = state.draft.trim();
  if (!text) return;
  toFocus = 'link';
  const links = core.findLinks(text, MAX_LINKS);
  const body = links.length > 1 ? { designs: links.slice(0, core.MAX_DESIGNS).map(({ url }) => ({ url })) } : { url: links.length ? links[0].url : text };
  const answer = await run('add', () => change('designs/link', body));
  if (!answer) return;
  const full = answer.full + Math.max(links.length - core.MAX_DESIGNS, 0);
  const already = answer.already.length;
  const parts = [answer.added ? t('linkedNow', { n: answer.added }) : '', already ? t('linkedBefore', { n: already }) : '', full ? t('linkedNot', { n: full }) : ''];
  Object.assign(state, { adding: false, draft: '', info: links.length > 1 ? parts.filter(Boolean).join(' ') : answer.known ? t('known') : '' });
  toFocus = 'add';
  render();
}

/** What the viewer shows after somebody has linked another frame. The check goes on behind it. */
async function linkFrame(url) {
  const answer = await run('add', () => change('designs/link', { url }));
  return answer ? t(answer.known ? 'known' : 'frameLinked') : errorText(state.problem ? state.problem.code : 'unknown', state.problem && state.problem.until, state.problem || {});
}

async function saveNote(id) {
  toFocus = 'note';
  const answer = await run('note', () => post('designs/edit', { id, note: state.note }));
  if (!answer) return;
  state.noting = '';
  toFocus = 'more:' + id;
  render();
}

async function putFirst(id) {
  toFocus = 'more:' + id;
  await run('first', () => post('designs/edit', { id, first: true }));
}

/** look: { size } or { fit }. It stays for the next visit, in every browser. */
async function keepLook(look) {
  Object.assign(state.look, look);
  render();
  if (!state.canNote) return;
  try {
    await post('designs/look', look);
  } catch (e) {
    // it still counts for this visit
  }
}

/** Designs that this panel has asked Figma for, and 'text' for links in the description. After an error the scheduled rule tries again, or somebody who clicks Sync. */
const asked = new Set();

async function refresh(force) {
  if (force) forget();
  askedAt = performance.now();
  const answer = await run(force ? 'sync' : 'open', () => change('designs/refresh', { force }));
  asked.add('text');
  state.items.forEach((item) => asked.add(item.id));
  // somebody else has only opened the issue, and that check was on its way
  if (force && answer && answer.busy && !answer.since) {
    const mine = following;
    await followed;
    if (mine === following && !state.busy) await run('sync', () => change('designs/refresh', { force }));
  }
}

/** Asks Figma while somebody reads the issue. pause: see look. */
async function update(pause) {
  const isBack = pause < LATE_MS;
  const mine = ++following;
  askedAt = performance.now();
  state.checking = QUIET;
  let answer = null;
  try {
    answer = await change('designs/refresh', { idle: !isBack, pointer: pause === POINTER_MS });
  } catch (e) {
    // the scheduled rule finds out what is new
  }
  if (mine !== following) return;
  state.checking = '';
  const before = shownNow();
  if (answer) take(answer);
  if (answer && (state.busyMark || answer.since)) await follow(answer.since || 0, true, { how: QUIET, idle: !isBack, first: answer, began: before });
  else if (shownNow() !== before) {
    await markSeen();
    render();
  }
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

async function addLive(item, prototype) {
  const answer = await run('live', () => post('designs/comment', { id: item.id, prototype }));
  if (answer) {
    state.info = t('liveDone');
    render();
  }
}

function openViewer(item, clicked) {
  const isOpen = !!viewer;
  if (isOpen) viewer.destroy();
  const at = state.items.findIndex((other) => other.id === item.id);
  const total = state.items.length;
  viewer = createViewer({ item, call: (path, query) => call(path, { query }), close: leaveViewer, more: {
    steps: total > 1 ? { at: at + 1, total, go: (by) => openViewer(state.items[(at + by + total) % total] || item, 'step' + by) } : null,
    fit: state.look.fit, keepFit: (fit) => { if (fit !== state.look.fit) keepLook({ fit }); },
    remarks: state.canEdit,
    isLinked: (id) => state.items.some((other) => other.id === id), linkFrame: state.canEdit ? linkFrame : null,
    // the page is for people who can link designs, like the entry in the main menu
    large: state.canEdit && state.issue ? core.viewerUrl(BASE, state.issue, item.id) : ''
  } });
  document.documentElement.classList.add('fd-modal');
  root.replaceChildren(viewer.el);
  if (host.enterModalMode && !isOpen) host.enterModalMode();
  viewer.start(clicked);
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
  if (core.isBranch(item)) list.push(h('span', { class: 'fd-badge', title: t('branchTip') }, t('branch')));
  if (state.updated.has(item.id)) list.push(h('span', { class: 'fd-badge fd-badge-updated', title: t('updatedTip') }, t('updated')));
  return list;
}

function menu(item) {
  const entry = (label, onclick) => h('button', { type: 'button', role: 'menuitem', 'data-focus': 'entry:' + label, onclick }, label);
  const page = (label, url) => link(label, url, { role: 'menuitem', 'data-focus': 'entry:' + label,
    onclick: () => { state.menu = ''; toFocus = 'more:' + item.id; setTimeout(render); } });
  const [inspect, prototype] = [core.inspectUrl(item), core.prototypeUrl(item)];
  return h('div', { class: 'fd-menu', role: 'menu' },
    inspect ? page(t('inspect'), inspect) : null,
    prototype && item.kind !== 'proto' ? page(t('prototype'), prototype) : null,
    state.canComment ? entry(t('live'), () => addLive(item)) : null,
    state.canComment && prototype && item.kind !== 'proto' ? entry(t('livePrototype'), () => addLive(item, true)) : null,
    entry(t('copy'), () => copy(item)),
    state.canEdit ? entry(t(item.note ? 'editNote' : 'addNote'), () => { Object.assign(state, { menu: '', noting: item.id, note: item.note || '' }); toFocus = 'note'; render(); }) : null,
    state.canEdit && state.items[0] !== item ? entry(t('toFront'), () => putFirst(item.id)) : null,
    state.canEdit ? entry(t('remove'), () => { Object.assign(state, { menu: '', asking: item.id }); toFocus = 'remove'; render(); }) : null);
}

function question(item) {
  return h('div', { class: 'fd-ask' }, h('p', {}, t('removeAsk')), h('div', { class: 'fd-row' },
    button(t('remove'), { class: 'fd-button-main', 'data-focus': 'remove',
      onclick: () => { toFocus = 'add'; run('remove', () => change('designs/unlink', { id: item.id })); } }),
    button(t('cancel'), { onclick: () => { state.asking = ''; toFocus = 'more:' + item.id; render(); } })));
}

function noteForm(item) {
  const input = h('input', { class: 'fd-input', id: 'fd-note', type: 'text', maxlength: core.MAX_NOTE, autocomplete: 'off', 'data-focus': 'note',
    oninput: () => { state.note = input.value; },
    onkeydown: (e) => {
      if (e.key === 'Enter' && !e.isComposing) saveNote(item.id);
      if (e.key === 'Escape') leave();
    } });
  const leave = () => { state.noting = ''; toFocus = 'more:' + item.id; render(); };
  input.value = state.note;
  return h('div', { class: 'fd-ask' }, h('label', { for: 'fd-note' }, t('noteLabel')), input, h('div', { class: 'fd-row' },
    button(t('keepNote'), { class: 'fd-button-main', disabled: !!state.busy, onclick: () => saveNote(item.id) }), button(t('cancel'), { onclick: leave })));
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
      item.note && state.noting !== item.id ? h('p', { class: 'fd-note' }, item.note) : null,
      h('div', { class: 'fd-badges' }, badges(item))),
    state.menu === item.id ? menu(item) : null,
    state.noting === item.id ? noteForm(item) : null,
    state.asking === item.id ? question(item) : null);
}

function form() {
  // YouTrack's frame has no allow-forms, so there is no submit event
  const input = linkBox(addDesign, { id: 'fd-link', inputmode: 'url', placeholder: t('linkHint'), 'data-focus': 'link', oninput: () => { state.draft = input.value; } });
  input.value = state.draft;
  input.fit();
  return h('div', { class: 'fd-form' }, h('label', { for: 'fd-link' }, t('linkLabel')), h('div', { class: 'fd-row' }, input,
    button(t('linkIt'), { class: 'fd-button-main', disabled: !!state.busy, onclick: () => addDesign() }),
    button(t('cancel'), { onclick: () => { Object.assign(state, { adding: false, draft: '', problem: null }); toFocus = 'add'; render(); } })));
}

function problem() {
  if (state.problem) {
    return notice('error', errorText(state.problem.code, state.problem.until, { text: state.problem.text }));
  }
  if (!state.hasToken && state.canEdit && (state.items.length || state.adding)) return notice('info', errorText('noToken'));
  if (state.notYet) return notice('info', t(state.notYet === 'text' ? 'notYetText' : 'notYetLater'));
  if (state.info) return notice('info', state.info);
  if (state.left && state.canEdit) return notice('info', t('leftInFigma', { n: state.left }));
  return null;
}

function render() {
  if (viewer) return;
  const syncing = state.checking === SHOWN || state.busy === 'sync' || state.busy === 'open';
  // a check draws again while people type or use a menu
  const active = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.focus : '';
  const caret = active === 'link' || active === 'note' ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;
  const isLarge = state.look.size === 'large';
  root.replaceChildren(
    h('div', { class: 'fd-head' },
      // YouTrack writes the name of the panel above it
      h('h2', {}, state.items.length === 1 ? t('one') : state.items.length ? t('many', { n: state.items.length }) : t('noDesigns')),
      h('span', { class: 'fd-space' }),
      state.items.length ? iconButton(isLarge ? 'cards' : 'card', t(isLarge ? 'smallPreviews' : 'largePreviews'), { 'data-focus': 'size', onclick: () => keepLook({ size: isLarge ? 'small' : 'large' }) }) : null,
      state.canEdit && state.items.length ? button(syncing ? t('syncing') : t('sync'), { class: syncing ? 'fd-busy' : '', disabled: !!state.busy || syncing, 'data-focus': 'sync', onclick: () => refresh(true) }, 'sync') : null,
      state.canEdit && !state.adding ? button(t('add'), { 'data-focus': 'add', onclick: () => { state.adding = true; state.info = ''; toFocus = 'link'; render(); } }, 'plus') : null),
    ...[state.adding ? form() : null, problem(), state.items.length ? h('ul', { class: 'fd-cards' + (isLarge ? ' fd-cards-large' : '') }, state.items.map(card)) : null].filter(Boolean));
  const target = toFocus || active;
  if (target) {
    const el = target === 'menu' ? root.querySelector('.fd-menu [role="menuitem"]') : root.querySelector('[data-focus="' + CSS.escape(target) + '"]');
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
    const entries = [...root.querySelectorAll('.fd-menu [role="menuitem"]')];
    const next = entries.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1);
    entries[(next + entries.length) % entries.length].focus();
    e.preventDefault();
  }
});

/**
 * Shows what others and the scheduled rule have found out meanwhile, and links from a new comment. Only while people can see the panel. pause:
 * so much time is between two requests of this panel to Figma. It is short when somebody has just come back.
 */
async function look(pause) {
  const free = () => !document.hidden && !viewer && !state.busy && !state.checking && !state.menu && !state.asking && !state.noting;
  if (!free()) return;
  const before = shownNow();
  lookedAt = performance.now();
  let answer = null;
  try {
    answer = await call('designs');
  } catch (e) {
    return;
  }
  if (!free()) return;
  take(answer);
  if (shownNow() !== before) {
    await markSeen();
    render();
  }
  if (!mayAsk() || !free()) return;
  // nobody has asked Figma for these yet, and once is enough
  if ((state.unstored && !asked.has('text')) || state.items.some((item) => !item.checked && !asked.has(item.id))) refresh(false);
  else if (state.age > pause && performance.now() - askedAt > pause) update(pause);
}

const mayAsk = () => state.canEdit && state.hasToken && !state.until && !state.busyMark;

async function start() {
  setLanguage(window.YTApp.locale);
  root.replaceChildren(h('p', { class: 'fd-muted', role: 'status' }, t('loading')));
  host = await window.YTApp.register({ onModalModeChange: ({ isModal }) => { if (!isModal) closeViewer(); } });
  try {
    take(await call('designs'));
    lookedAt = performance.now();
    await markSeen();
  } catch (e) {
    root.replaceChildren(notice('error', errorText('unknown'), button(t('retry'), { onclick: start })));
    return;
  }
  if (!state.unstored) render();
  // the clock of the server counts, not the one of this computer. In a tab that nobody has looked at yet, this can wait
  if (state.busyMark) follow(0, true);
  else if (state.unstored) refresh(false);
  else if (mayAsk() && !document.hidden && (state.age > FRESH_MS || state.items.some((item) => !item.checked))) refresh(false);
  setInterval(() => look(LATE_MS), LOOK_AGAIN_MS);
  document.addEventListener('visibilitychange', () => look(FRESH_MS));
  document.documentElement.addEventListener('mouseenter', () => { if (performance.now() - lookedAt > LOOK_SOON_MS) look(POINTER_MS); });
}

start();
