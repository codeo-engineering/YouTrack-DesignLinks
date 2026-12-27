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
 * One design of an issue in the whole window. The panel opens this page for people who want more room than YouTrack's modal mode gives:
 * /app/design-links/link-design?app_view=SHOP-42&app_design=… The page only reads, because YouTrack asks people for their approval
 * when a page of an app wants to change something.
 */
import { errorText, problemOf, t } from '../common/i18n.js';
import { fillWindow } from '../common/page.js';
import { button, h, notice } from '../common/ui.js';
import { createViewer } from '../common/viewer.js';

const core = window.FigmaCore;

/** wanted: { issue, design }, see readViewer in figma-core.js. get(path, query): asks YouTrack. issueUrl: address of the issue. */
export async function showLarge(root, wanted, get, issueUrl) {
  const call = (path, query) => get('issues/' + encodeURIComponent(wanted.issue) + '/extensionEndpoints/' + core.APP + '/backend/' + path, query);
  const back = { label: t('backTo', { id: wanted.issue }), href: issueUrl };
  const say = (...what) => root.replaceChildren(h('div', { class: 'fd-large-none' }, ...what, h('p', {}, h('a', { href: back.href, target: '_top' }, back.label))));
  let answer;
  try {
    answer = await call('designs');
  } catch (e) {
    const { status, text } = problemOf(e);
    const isMissing = status === 404 || status === 403 || /not found/i.test(text);
    say(notice('error', isMissing ? t('noIssue', { id: wanted.issue }) : errorText('unknown'), isMissing ? '' : button(t('retry'), { onclick: () => showLarge(root, wanted, get, issueUrl) })));
    return;
  }
  const { items } = answer;
  let viewer = null;
  function open(at, clicked) {
    if (viewer) viewer.destroy();
    viewer = createViewer({ item: items[at], call, more: {
      steps: items.length > 1 ? { at: at + 1, total: items.length, go: (by) => open((at + by + items.length) % items.length, 'step' + by) } : null,
      fit: answer.look && answer.look.fit, remarks: answer.canEdit, back
    } });
    root.replaceChildren(viewer.el);
    viewer.start(clicked);
  }
  if (!items.length) {
    say(h('p', {}, t('noDesigns')));
    return;
  }
  document.documentElement.classList.add('fd-modal');
  fillWindow();
  // somebody may have removed the design since the page was opened
  open(Math.max(items.findIndex((item) => item.id === wanted.design), 0));
}
