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
/** The All designs tab of a project: every linked design, with search and a filter for the status. */
import { ago, errorText, problemOf, setLanguage, t, when } from '../common/i18n.js';
import { button, h, link, notice, picture } from '../common/ui.js';

const core = window.FigmaCore;
const root = document.getElementById('app');
const FILTERS = ['all', 'ready', 'completed', 'none'];
const filter = { text: '', status: 'all', unresolved: true };
let rows = [];

const lower = (text) => String(text || '').toLocaleLowerCase(document.documentElement.lang);

function matches({ issue, item }) {
  if (filter.unresolved && issue.resolved) return false;
  if (filter.status !== 'all' && (item.status || 'none') !== filter.status) return false;
  const words = lower(filter.text).split(/\s+/).filter(Boolean);
  const text = lower([issue.id, issue.summary, item.title, item.file, item.slug, item.by].join(' '));
  return words.every((word) => text.includes(word));
}

function row({ issue, item }) {
  const name = core.title(item);
  return h('li', { class: 'fd-line' },
    h('span', { class: 'fd-line-picture' }, picture(item.thumb, '')),
    h('div', { class: 'fd-line-design' }, link(name, item.url, { class: 'fd-name', title: t('open') }),
      item.file && item.file !== name ? h('div', { class: 'fd-muted' }, item.file) : null),
    h('div', { class: 'fd-line-issue' }, link(issue.id, issue.url, { class: issue.resolved ? 'fd-resolved' : '' }), ' ', issue.summary),
    h('div', {}, item.err ? h('span', { class: 'fd-badge fd-badge-bad', title: errorText(item.err) }, t(item.err === 'forbidden' ? 'badForbidden' : 'badNotFound')) : null,
      item.status ? h('span', { class: 'fd-badge fd-badge-' + item.status }, t(item.status)) : null),
    h('div', { class: 'fd-muted', title: item.at ? when(item.at) : null },
      item.at ? (item.by ? t('changedBy', { time: ago(item.at), name: item.by }) : ago(item.at)) : ''));
}

function build(more, status, addValues) {
  const list = h('ul', { class: 'fd-lines' });
  const count = h('p', { class: 'fd-muted', role: 'status' });
  const search = h('input', { type: 'search', class: 'fd-input', 'aria-label': t('search'), placeholder: t('search'),
    oninput: () => { filter.text = search.value; update(); } });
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
  if (status && status.error) notices.push(notice('error', status.error !== 'network' ? errorText(status.error, status.until) : t(status.reason ? 'net_' + status.reason : 'serverNetwork')));
  if (status && status.field && !status.hasField) notices.push(notice('info', t('noField', { name: status.field })));
  if (status && status.hasField && status.missing.length) {
    notices.push(notice('info', t('noValues', { name: status.field, values: status.missing.join(', ') }), button(t('addValues'), { onclick: addValues })));
  }
  if (more) notices.push(notice('info', t('moreIssues')));
  const connected = status && (status.account || status.plan) ? h('span', { class: 'fd-muted' }, status.plan ? t('accountPlan') : t('account', { name: status.account })) : null;
  if (!rows.length) {
    root.replaceChildren(...[h('p', { class: 'fd-none' }, t('empty')), connected, ...notices].filter(Boolean));
    return;
  }
  root.replaceChildren(...[
    h('div', { class: 'fd-tools' }, search, h('div', { class: 'fd-filter', role: 'group' }, buttons),
      h('label', {}, unresolved, ' ', t('unresolved')), connected),
    ...notices, count, list].filter(Boolean));
  update();
}

async function start() {
  setLanguage(window.YTApp.locale);
  root.replaceChildren(h('p', { class: 'fd-muted', role: 'status' }, t('loading')));
  const host = await window.YTApp.register();
  try {
    const [designs, status] = await Promise.all([
      host.fetchApp('backend/project/designs', { scope: true }),
      // only for project admins; everybody else gets 403
      host.fetchApp('backend/project/status', { scope: true }).catch(() => null)
    ]);
    rows = designs.rows;
    const addValues = async (e) => {
      e.currentTarget.disabled = true;
      try {
        Object.assign(status, await host.fetchApp('backend/project/values', { scope: true, method: 'POST', body: {} }));
        build(designs.more, status, addValues);
      } catch (wrong) {
        root.prepend(notice('error', errorText(problemOf(wrong).status === 403 ? 'noRights' : 'unknown')));
      }
    };
    build(designs.more, status, addValues);
  } catch (e) {
    root.replaceChildren(notice('error', errorText('unknown'), button(t('retry'), { onclick: start })));
  }
}

start();
