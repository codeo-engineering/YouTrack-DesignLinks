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
 * The page that the Figma plugin opens: YouTrack hands it the designs in the address, people choose the issue. It works in
 * the YouTrack that they are signed in to, so the plugin needs no access of its own. Without designs in the address the
 * page asks for a Figma link. With app_view in the address it shows a design of an issue in the whole window (large.js).
 */
import { again } from '../common/again.js';
import { errorText, problemOf, setLanguage, t } from '../common/i18n.js';
import { askForAddress } from '../common/page.js';
import { button, h, link, linkBox, notice, picture } from '../common/ui.js';
import { showLarge } from './large.js';

const core = window.FigmaCore;
const root = document.getElementById('app');
const FIELDS = 'idReadable,summary,resolved,project(shortName,name)';
// more links than an issue can have, to tell people how many were left out
const MAX_LINKS = 200;
const LOOK_MS = 900;
const MAX_LOOKS = 40;
const MAX_ROUNDS = 8;
// for a check of the designs that nobody has looked at
const NEVER = 1;
const state = { designs: [], left: 0, pasted: false, pasteProblem: false, issues: null, failed: false, text: '', busy: '', problem: null, done: null };
let host;
let contextPath = '';
let turn = 0;
let timer = 0;

// ------------------------------------------------------------------ YouTrack

const get = (path, query) => again(() => host.fetchYouTrack(path, { query }));
const post = (path, body) => again(() => host.fetchYouTrack(path, { method: 'POST', body }));

async function search(text) {
  const list = (query) => get('issues', { query, fields: FIELDS, $top: 20 });
  const id = core.issueId(text);
  if (id) {
    const exact = await get('issues/' + encodeURIComponent(id), { fields: FIELDS }).catch(() => null);
    if (exact) return [exact];
  }
  if (!text) return list('#Unresolved sort by: updated desc');
  try {
    return await list(text);
  } catch (e) {
    // YouTrack refuses texts that look like a wrong search query, such as "Login: error". In quotes everything is allowed,
    // so an error of the second request is a real one
    const words = text.replace(/["\\{}]/g, ' ').trim();
    return words ? list('"' + words + '"') : [];
  }
}

/** What went wrong with an issue. YouTrack answers with the same codes as the app, so without a code of the app they are YouTrack's. */
function reason(e) {
  const { status, text, code } = problemOf(e);
  if (/declined/i.test(text)) return 'declined';
  if (['full', 'url', 'workflow'].includes(code)) return code;
  if (status === 404 || /handler not found/i.test(text)) return 'noApp';
  if (status === 401 || status === 403) return 'noEdit';
  return 'unknown';
}

const endpoint = (issue, path) => 'issues/' + encodeURIComponent(issue.idReadable) + '/extensionEndpoints/' + core.APP + '/backend/' + path;

async function linkAll(issue) {
  if (state.busy) return;
  Object.assign(state, { busy: issue.idReadable, problem: null });
  render();
  const body = { source: 'figma', designs: state.designs.map((d) => ({ url: d.url, names: { title: d.title, file: d.file } })) };
  const send = (more) => post(endpoint(issue, 'designs/link'), { ...body, ...more });
  try {
    // when a workflow does not let somebody change the custom field, the app does that part later by itself
    const answer = await send().catch((e) => { if (problemOf(e).code !== 'workflow') throw e; return send({ later: true }); });
    state.done = { issue, answer, already: answer.already || [], full: answer.full || 0 };
  } catch (e) {
    state.problem = errorText(reason(e), 0, { project: issue.project.name || issue.project.shortName, text: problemOf(e).text });
  }
  state.busy = '';
  render();
  const target = root.querySelector(state.done ? '.fd-done a' : '#fd-find');
  if (target) target.focus();
  if (state.done) follow(state.done);
}

/**
 * Names, previews and problems come when Figma has answered. Designs that nobody has looked at need another request: on YouTrack Server
 * 2025.3 all of them, and after links to several files those for which one check has not enough requests.
 */
async function follow(done) {
  const isOpen = () => (done.answer.items || []).some((item) => !item.checked && state.designs.some((d) => d.id === item.id));
  const isLeft = () => !done.answer.problem && isOpen();
  const show = () => { const box = root.querySelector('#fd-linked'); if (state.done === done && box) box.replaceChildren(...linkedList(done)); };
  let rounds = 0;
  for (let look = 0; look < MAX_LOOKS && (done.answer.busy || (isLeft() && rounds < MAX_ROUNDS)); look++) {
    const asks = !done.answer.busy;
    if (asks) rounds += 1;
    else await new Promise((resolve) => { setTimeout(resolve, LOOK_MS); });
    if (state.done !== done) return;
    try {
      done.answer = await (asks ? post(endpoint(done.issue, 'designs/refresh'), { since: NEVER }) : get(endpoint(done.issue, 'designs')));
    } catch (e) {
      break;
    }
    show();
  }
  done.isOver = true;
  if (isOpen()) show();
}

// ------------------------------------------------------------------ view

const issueUrl = (id) => contextPath + '/issue/' + encodeURIComponent(id);

/** Links inside YouTrack: from the root of the server, so that they work under a context path too. */
function inside(label, path, props = {}) {
  return h('a', { href: path, target: '_top', ...props }, label);
}

/** The names come from the address, which anybody can prepare. So the list also says how many there are and what the links really open. */
function designList() {
  return h('div', {}, h('h3', { class: 'fd-muted' }, t('toLink', { n: state.designs.length })),
    h('ul', { class: 'fd-designs' }, state.designs.map((d) => h('li', {},
      h('bdi', {}, link(d.title, d.url, { class: 'fd-name', title: t('open') })),
      d.file && d.file !== d.title ? h('bdi', { class: 'fd-muted' }, ' ' + d.file) : null,
      h('div', { class: 'fd-muted fd-where' }, t(d.node ? 'layerIn' : 'wholeFile', { node: d.node, key: d.key }))))),
    state.left ? notice('info', t('linkedNot', { n: state.left })) : null);
}

function paste() {
  const input = linkBox(() => take(), { id: 'fd-paste', inputmode: 'url', placeholder: t('linkHint') });
  function take() {
    const all = core.findLinks(input.value, MAX_LINKS);
    const found = all.slice(0, core.MAX_DESIGNS);
    // one link without https
    const designs = (found.length ? found : [core.parseUrl(input.value)].filter(Boolean)).map((l) => ({ id: l.id, url: l.url, key: l.key, node: l.node, title: l.slug || 'Figma', file: l.slug }));
    if (!designs.length) {
      state.pasteProblem = true;
      const typed = input.value;
      render();
      Object.assign(root.querySelector('#fd-paste'), { value: typed }).focus();
      return;
    }
    Object.assign(state, { designs, left: all.length - found.length, pasted: true, pasteProblem: false });
    render();
    find('');
    root.querySelector('#fd-find').focus();
  }
  return h('div', {}, h('label', { for: 'fd-paste' }, t('linkLabel')), h('div', { class: 'fd-row' }, input,
    button(t('next'), { class: 'fd-button-main', onclick: take })), state.pasteProblem ? notice('error', errorText('url')) : null);
}

function row(issue) {
  const busy = state.busy === issue.idReadable;
  return h('li', { class: 'fd-issue' },
    h('span', { class: 'fd-issue-text' }, link(issue.idReadable, issueUrl(issue.idReadable), { href: issueUrl(issue.idReadable), class: issue.resolved ? 'fd-resolved' : '' }),
      ' ', issue.summary || ''),
    button(t('linkTo'), { 'aria-label': t('linkToName', { id: issue.idReadable }), disabled: !!state.busy, class: busy ? 'fd-busy' : '', onclick: () => linkAll(issue) }, busy ? 'sync' : undefined));
}

function results() {
  if (state.failed) return [notice('error', errorText('unknown'), button(t('retry'), { onclick: () => find(state.text) }))];
  if (!state.issues) return [h('p', { class: 'fd-muted' }, t('searching'))];
  if (!state.issues.length) return [h('p', { class: 'fd-muted' }, t('noIssues'))];
  return [h('h3', { class: 'fd-muted' }, t(state.text ? 'results' : 'recent')), h('ul', { class: 'fd-issues' }, state.issues.map(row))];
}

function chooser() {
  const input = h('input', { class: 'fd-input', id: 'fd-find', type: 'search', placeholder: t('findHint'), autocomplete: 'off',
    oninput: () => { clearTimeout(timer); timer = setTimeout(() => find(input.value.trim()), 300); },
    onkeydown: (e) => { if (e.key === 'Enter') { clearTimeout(timer); find(input.value.trim()); } } });
  input.value = state.text;
  const { url, left } = core.newIssueUrl(contextPath, '', state.designs);
  return h('div', {}, h('label', { for: 'fd-find' }, t('findIssue')), h('div', { class: 'fd-row' }, input,
    inside(t('newIssue'), url, { class: 'fd-button' })),
  left ? notice('info', t('newIssueLeft', { n: state.designs.length - left, total: state.designs.length })) : null,
  h('div', { id: 'fd-results', 'aria-live': 'polite' }, results()));
}

/** The designs with the names that Figma gave them, and what is still missing. */
function linkedList({ answer, already, full, isOver }) {
  const items = state.designs.map((d) => (answer.items || []).find((item) => item.id === d.id)).filter(Boolean);
  const code = answer.problem && answer.problem.code;
  const waits = (item) => !item.checked && !isOver && (answer.busy || !code);
  const line = (item) => h('li', { class: 'fd-linked' },
    h('span', { class: 'fd-linked-picture' }, waits(item) ? h('span', { class: 'fd-picture fd-picture-wait' }) : picture(item.thumb, '')),
    h('span', { class: 'fd-issue-text' }, h('bdi', {}, link(core.title(item), item.url, { class: 'fd-name' })),
      h('div', { class: 'fd-muted' }, item.err ? errorText(item.err) : waits(item) ? t('checking') : already.includes(item.id) ? t('wasLinked') : item.file)));
  return [h('ul', { class: 'fd-designs' }, items.map(line)),
    full ? notice('info', errorText('full')) : null,
    code ? notice('info', errorText(code, answer.problem.until)) : null,
    h('p', { class: 'fd-muted' }, t(items.some((item) => item.dev && item.dev !== 'failed') ? 'backToFigma' : 'onlyLink'))].filter(Boolean);
}

function finished() {
  const { issue, full } = state.done;
  const id = issue.idReadable;
  const total = state.designs.length;
  return h('div', { class: 'fd-done' }, h('h2', { role: 'status' }, full ? t('linkedPart', { n: total - full, total, id }) : t('linkedTo', { id })),
    h('p', {}, inside(id, issueUrl(id)), ' ', issue.summary || ''),
    h('div', { id: 'fd-linked', 'aria-live': 'polite' }, linkedList(state.done)),
    button(t('another'), { onclick: () => { Object.assign(state, { done: null, text: '' }); render(); find(''); root.querySelector('#fd-find').focus(); } }));
}

function render() {
  if (state.done) {
    root.replaceChildren(...[state.problem ? notice('error', state.problem) : null, finished()].filter(Boolean));
    return;
  }
  // a pasted link can be replaced, designs from the plugin cannot
  root.replaceChildren(...[h('h2', {}, t('linkTitle')), state.pasted || !state.designs.length ? paste() : null, state.designs.length ? designList() : null,
    state.problem ? notice('error', state.problem) : null, state.designs.length ? chooser() : null].filter(Boolean));
}

/** Searches and replaces only the list, so that people can go on typing. */
async function find(text) {
  const mine = ++turn;
  Object.assign(state, { text, issues: null, failed: false, problem: null });
  root.querySelectorAll('#app > .fd-notice-error').forEach((old) => old.remove());
  const show = () => { const box = root.querySelector('#fd-results'); if (box) box.replaceChildren(...results()); };
  show();
  let issues = null;
  try {
    issues = await search(text);
  } catch (e) {
    console.info('Design Links: the search failed', e);
  }
  if (mine !== turn) return;
  Object.assign(state, { issues, failed: !issues });
  show();
}

async function start() {
  setLanguage(window.YTApp.locale);
  root.replaceChildren(h('p', { class: 'fd-muted', role: 'status' }, t('loading')));
  host = await window.YTApp.register();
  const [config, place] = await Promise.all([
    get('config', { fields: 'contextPath' }).catch(() => ({})),
    host.navigation ? host.navigation.getAppLocation().catch(() => ({})) : null
  ]);
  contextPath = String((config && config.contextPath) || '').replace(/\/+$/, '');
  const wanted = core.readViewer(place ? place.search : await askForAddress());
  if (wanted) {
    showLarge(root, wanted, get, issueUrl(wanted.issue));
    return;
  }
  state.designs = core.readLinkPage(place && place.search);
  render();
  if (state.designs.length) find('');
  const first = root.querySelector('#fd-find, #fd-paste');
  if (first) first.focus();
}

start();
