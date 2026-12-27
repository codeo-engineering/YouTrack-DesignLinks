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
 * The first design of an issue, small and above the fields of the issue: there people see it without scrolling. A click opens the
 * viewer. YouTrack shows this widget only when the custom field for the status says that there is a design (see `guard` in
 * manifest.json), and gives it a fixed height.
 */
import { again } from '../common/again.js';
import { errorText, setLanguage, t } from '../common/i18n.js';
import { button, h, iconButton, notice, picture } from '../common/ui.js';
import { createViewer } from '../common/viewer.js';

const core = window.FigmaCore;
const LOOK_MS = 3000;
const LOOK_AGAIN_MS = 30 * 1000;
// so often while the panel of the issue asks Figma, and when somebody has come back to the issue: the panel is about to ask then
const MAX_LOOKS = 10;
const LOOKS_AFTER_RETURN = 3;
// the address of YouTrack: the files of the app are below it
const BASE = document.baseURI.split(/\/(?:api\/appResources|widgets)\//)[0];
const root = document.getElementById('app');
let host;
let items = [];
let state = {};
let at = 0;
let viewer = null;
// the last series of looks, and whether it goes on
let watches = 0;
let isWatching = false;

const call = (path, query) => again(() => host.fetchApp('backend/' + path, { scope: true, query }));

function close() {
  if (!viewer) return;
  if (host.exitModalMode) host.exitModalMode();
  viewer.destroy();
  viewer = null;
  document.documentElement.classList.remove('fd-modal');
  render('open');
}

function open(clicked) {
  const isOpen = !!viewer;
  if (isOpen) viewer.destroy();
  viewer = createViewer({ item: items[at], call, close, more: {
    steps: items.length > 1 ? { at: at + 1, total: items.length, go: (by) => { move(by); open('step' + by); } } : null, fit: state.look.fit, remarks: state.canEdit,
    large: state.canEdit ? core.viewerUrl(BASE, state.issue, items[at].id) : ''
  } });
  document.documentElement.classList.add('fd-modal');
  root.replaceChildren(viewer.el);
  if (host.enterModalMode && !isOpen) host.enterModalMode();
  viewer.start(clicked);
}

const move = (by) => { at = (at + by + items.length) % items.length; };

/** toFocus: the button that the person has just used. */
function render(toFocus) {
  if (viewer) return;
  at = Math.min(at, Math.max(items.length - 1, 0));
  const item = items[at];
  if (!item) {
    root.replaceChildren(h('p', { class: 'fd-muted' }, t('noDesigns')));
    return;
  }
  const name = core.title(item);
  const step = (by, iconName, label) => iconButton(iconName, t(label), { 'data-focus': 'step' + by, onclick: () => { move(by); render('step' + by); } });
  root.replaceChildren(
    h('button', { type: 'button', class: 'fd-one', 'aria-label': t('preview', { title: name }), title: item.note || name, 'data-focus': 'open', onclick: () => open() }, picture(item.thumb, '')),
    h('strong', { class: 'fd-cut' }, name),
    // the arrows stay where they are while somebody goes through the designs
    item.status || items.length > 1 ? h('div', { class: 'fd-one-foot' }, item.status ? h('span', { class: 'fd-badge fd-badge-' + item.status }, t(item.status)) : null, h('span', { class: 'fd-space' }),
      items.length > 1 ? [step(-1, 'left', 'previousDesign'), h('span', { class: 'fd-muted' }, (at + 1) + ' / ' + items.length), step(1, 'right', 'nextDesign')] : null) : '');
  const target = toFocus && root.querySelector('[data-focus="' + toFocus + '"]');
  if (target) target.focus();
}

/** What is on the screen. */
const shownNow = () => JSON.stringify(items.map((item) => ({ ...item, checked: 0, known: 0 })));

async function look() {
  const shown = shownNow();
  state = await call('designs');
  items = state.items;
  if (shownNow() !== shown) {
    const { focus } = (document.activeElement && document.activeElement.dataset) || {};
    render(focus);
  }
}

async function start() {
  setLanguage(window.YTApp.locale);
  host = await window.YTApp.register({ onModalModeChange: ({ isModal }) => { if (!isModal) close(); } });
  try {
    await look();
    render();
  } catch (e) {
    root.replaceChildren(notice('error', errorText('unknown'), button(t('retry'), { onclick: start })));
    return;
  }
  // the panel of the issue has just asked Figma, if it could
  const looks = (count) => (state.hasToken ? count : 0);
  watch(1, looks(1));
  // a design may have to wait for a better token. Then one look is enough
  setInterval(() => { if (!isWatching) watch(0, 0, () => state.busy); }, LOOK_AGAIN_MS);
  // somebody comes back to this tab of the browser
  document.addEventListener('visibilitychange', () => watch(0, looks(LOOKS_AFTER_RETURN)));
}

const isWaiting = () => state.busy || (state.hasToken && !state.until && items.some((item) => !item.checked && !item.err));

/** Looks at what is stored every few seconds: from the first to the last look, 0 is at once, and as long as there is something to wait for. */
async function watch(first, last, isMore = isWaiting) {
  const mine = ++watches;
  const isFree = () => mine === watches && !document.hidden && !viewer;
  isWatching = true;
  for (let n = first; n <= Math.max(last, isMore() ? MAX_LOOKS : 0) && isFree(); n++) {
    if (n) await new Promise((resolve) => { setTimeout(resolve, LOOK_MS); });
    if (isFree()) await look().catch(() => null);
  }
  if (mine === watches) isWatching = false;
}

start();
