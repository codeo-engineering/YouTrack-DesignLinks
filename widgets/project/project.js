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
 * The All designs tab of a project: every linked design, with search and a filter for the status. Project admins find the automation
 * beside it (automation.js).
 */
import { again } from '../common/again.js';
import { ago, errorText, problemOf, setLanguage, t, when } from '../common/i18n.js';
import { button, h, link, notice, picture } from '../common/ui.js';
import { createAutomation } from './automation.js';

const core = window.FigmaCore;
const root = document.getElementById('app');
const FILTERS = ['all', 'ready', 'completed', 'none'];
const filter = { text: '', status: 'all', unresolved: true };
const panel = h('section', { id: 'fd-designs' });
// a list with thousands of designs needs a moment, so it waits until nobody types anymore
const TYPING_MS = 150;
let rows = [];

const lower = (text) => String(text || '').toLocaleLowerCase(document.documentElement.lang);

function matches({ issue, item }) {
  if (filter.unresolved && issue.resolved) return false;
  if (filter.status !== 'all' && (item.status || 'none') !== filter.status) return false;
  const words = lower(filter.text).split(/\s+/).filter(Boolean);
  const text = lower([issue.id, issue.summary, item.title, item.file, item.slug, item.by, item.note].join(' '));
  return words.every((word) => text.includes(word));
}

function row({ issue, item }) {
  const name = core.title(item);
  return h('li', { class: 'fd-line' },
    h('span', { class: 'fd-line-picture' }, picture(item.thumb, '')),
    h('div', { class: 'fd-line-design' }, link(name, item.url, { class: 'fd-name', title: t('open') }),
      item.file && item.file !== name ? h('div', { class: 'fd-muted' }, item.file) : null, item.note ? h('div', {}, item.note) : null),
    h('div', { class: 'fd-line-issue' }, link(issue.id, issue.url, { class: issue.resolved ? 'fd-resolved' : '' }), ' ', issue.summary),
    h('div', {}, item.err ? h('span', { class: 'fd-badge fd-badge-bad', title: errorText(item.err) }, t(item.err === 'forbidden' ? 'badForbidden' : 'badNotFound')) : null,
      item.status ? h('span', { class: 'fd-badge fd-badge-' + item.status }, t(item.status)) : null,
      core.isBranch(item) ? h('span', { class: 'fd-badge', title: t('branchTip') }, t('branch')) : null),
    h('div', { class: 'fd-muted', title: item.at ? when(item.at) : null },
      item.at ? (item.by ? t('changedBy', { time: ago(item.at), name: item.by }) : ago(item.at)) : ''));
}

/** What an administrator should know about a Figma account of the app. */
const trouble = ({ error, reason, until }) => (error !== 'network' ? errorText(error, until) : t(reason ? 'net_' + reason : 'serverNetwork'));

const nameOf = (one) => (one.plan ? t('accountPlan') : t('account', { name: one.account }));

function build(more, status, addValues) {
  // somebody may be typing when the state of the accounts arrives
  const typing = document.activeElement && document.activeElement.type === 'search' && panel.contains(document.activeElement) ? document.activeElement.selectionStart : -1;
  const list = h('ul', { class: 'fd-lines' });
  const count = h('p', { class: 'fd-muted', role: 'status' });
  let waiting = 0;
  const search = h('input', { type: 'search', class: 'fd-input', 'aria-label': t('search'), placeholder: t('search'), value: filter.text,
    oninput: () => { filter.text = search.value; clearTimeout(waiting); waiting = setTimeout(update, TYPING_MS); } });
  const buttons = FILTERS.map((name) => h('button', { type: 'button', 'data-status': name,
    onclick: () => { filter.status = name; update(); } }, t(name)));
  const unresolved = h('input', { type: 'checkbox', onchange: () => { filter.unresolved = unresolved.checked; update(); } });

  function update() {
    const shown = rows.filter(matches);
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.status === filter.status)));
    unresolved.checked = filter.unresolved;
    const issues = new Set(shown.map((r) => r.issue.id)).size;
    count.textContent = t(shown.length === 1 ? 'countOne' : issues === 1 ? 'countSame' : 'count', { n: shown.length, m: issues });
    list.replaceChildren(...shown.map(row));
    if (!shown.length) {
      list.append(h('li', { class: 'fd-none' }, t('noMatch') + ' ', button(t('clear'), {
        onclick: () => { Object.assign(filter, { text: '', status: 'all', unresolved: false }); search.value = ''; update(); search.focus(); } })));
    }
  }

  const notices = [];
  if (status && status.error) notices.push(notice('error', trouble(status)));
  if (status && status.second && status.second.error && status.second.error !== 'network') notices.push(notice('error', t('secondAccount', { text: trouble(status.second) })));
  if (status && !status.error && status.noEntries) notices.push(notice('error', t('noEntries')));
  if (status && status.field && !status.hasField) notices.push(notice('info', t('noField', { name: status.field })));
  if (status && status.hasField && status.missing.length) {
    notices.push(notice('info', t('noValues', { name: status.field, values: status.missing.join(', ') }), button(t('addValues'), { onclick: addValues })));
  }
  if (more) notices.push(notice('info', t('moreIssues')));
  const accounts = [status, status && status.second].filter((one) => one && (one.account || one.plan));
  const connected = accounts.length ? h('span', { class: 'fd-muted' }, accounts.map(nameOf).join(' · ')) : null;
  if (!rows.length) {
    panel.replaceChildren(...[h('p', { class: 'fd-none' }, t('empty')), connected, ...notices].filter(Boolean));
    return;
  }
  panel.replaceChildren(...[
    h('div', { class: 'fd-tools' }, search, h('div', { class: 'fd-filter', role: 'group' }, buttons),
      h('label', {}, unresolved, ' ', t('unresolved')), connected),
    ...notices, count, list].filter(Boolean));
  update();
  if (typing >= 0) {
    search.focus();
    search.setSelectionRange(typing, typing);
  }
}

/** Designs and Automation side by side. */
function tabs(automation) {
  const sections = [['designs', panel], ['automation', h('section', { id: 'fd-automation' }, automation.root)]];
  const list = sections.map(([name, section]) => h('button', { type: 'button', role: 'tab', id: 'fd-tab-' + name, 'aria-controls': section.id, onclick: () => choose(name) }, t(name)));
  function choose(name) {
    sections.forEach(([one, section], i) => {
      section.hidden = one !== name;
      list[i].setAttribute('aria-selected', String(one === name));
      list[i].tabIndex = one === name ? 0 : -1;
    });
    if (name === 'automation') automation.look();
  }
  sections.forEach(([name, section]) => { section.setAttribute('role', 'tabpanel'); section.setAttribute('aria-labelledby', 'fd-tab-' + name); });
  choose('designs');
  return [h('div', { class: 'fd-tabs', role: 'tablist', onkeydown: (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const other = list.find((one) => one.getAttribute('aria-selected') === 'false');
    other.click();
    other.focus();
  } }, list), ...sections.map(([, section]) => section)];
}

async function start() {
  setLanguage(window.YTApp.locale);
  root.replaceChildren(h('p', { class: 'fd-muted', role: 'status' }, t('loading')));
  const host = await window.YTApp.register();
  try {
    const call = (path, body) => again(() => host.fetchApp('backend/' + path, body ? { scope: true, method: 'POST', body } : { scope: true }));
    const designs = await call('project/designs');
    const ask = (path) => (designs.admin ? call(path).catch(() => null) : null);
    const rules = await ask('project/rules');
    let status = null;
    rows = designs.rows;
    const addValues = async (e) => {
      e.currentTarget.disabled = true;
      try {
        Object.assign(status, await call('project/values', {}));
        build(designs.more, status, addValues);
      } catch (wrong) {
        panel.prepend(notice('error', errorText(problemOf(wrong).status === 403 ? 'noRights' : 'unknown')));
      }
    };
    build(designs.more, status, addValues);
    root.replaceChildren(...(rules ? tabs(createAutomation({
      call,
      youtrack: (path, init) => again(() => host.fetchYouTrack(path, init)),
      overview: rules,
      issueUrl: (id) => (rows.find((one) => one.issue.id === id) || { issue: { url: '' } }).issue.url
    })) : [panel]));
    // this waits for Figma, which may take long or never answer
    status = await ask('project/status');
    if (status) build(designs.more, status, addValues);
  } catch (e) {
    root.replaceChildren(notice('error', errorText('unknown'), button(t('retry'), { onclick: start })));
  }
}

start();
