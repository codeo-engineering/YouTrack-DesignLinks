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
/** Small building blocks for the widgets. Texts always go in as text, never as HTML. */

const ICONS = {
  plus: 'M8 3v10M3 8h10',
  sync: 'M13 8a5 5 0 1 1-1.6-3.7M13 2.5v2.8h-2.8',
  open: 'M6.5 3.5h-3v9h9v-3M9 3h4v4M13 3 7.5 8.5',
  more: 'M3.5 8h.01M8 8h.01M12.5 8h.01',
  close: 'M4 4l8 8M12 4l-8 8',
  minus: 'M3 8h10',
  fit: 'M3 6V3h3M10 3h3v3M13 10v3h-3M6 13H3v-3',
  width: 'M2.5 3v10M13.5 3v10M5 8h6M6.8 6.2 5 8l1.8 1.8M9.2 6.2 11 8 9.2 9.8',
  left: 'M10 3.5 5.5 8l4.5 4.5',
  right: 'M6 3.5 10.5 8 6 12.5',
  large: 'M9.5 2.5h4v4M13.5 2.5 9 7M6.5 13.5h-4v-4M2.5 13.5 7 9',
  comment: 'M2.5 3h11v8H8l-3 2.5V11H2.5z',
  cards: 'M2.5 3h4.5v4H2.5zM9 3h4.5v4H9zM2.5 9h4.5v4H2.5zM9 9h4.5v4H9z',
  card: 'M2.5 3h11v10h-11zM2.5 10.5h11',
  code: 'M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5',
  play: 'M5 3.5v9L12.5 8z',
  image: 'M2.5 3.5h11v9h-11zM2.5 10.5l3-3 2.5 2.5 2-2 3.5 3.5M10.5 6h.01'
};

/** h('button', { class, onclick, … }, child, …). Children: nodes, strings, null. */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  Object.entries(props).forEach(([name, value]) => {
    if (value === undefined || value === null || value === false) return;
    if (name.startsWith('on')) el.addEventListener(name.slice(2), value);
    else el.setAttribute(name, value === true ? '' : value);
  });
  el.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return el;
}

export function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', name === 'more' ? 'fd-icon fd-icon-dots' : 'fd-icon');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

export function button(label, props = {}, iconName) {
  return h('button', { type: 'button', ...props, class: 'fd-button ' + (props.class || '') }, iconName ? icon(iconName) : null, label);
}

export function iconButton(iconName, label, props = {}) {
  return h('button', { type: 'button', title: label, 'aria-label': label, ...props, class: 'fd-icon-button ' + (props.class || '') }, icon(iconName));
}

/** A field for links that grows when somebody pastes several of them. Enter calls done, and Shift+Enter begins another line. */
export function linkBox(done, props = {}) {
  const box = h('textarea', { rows: 1, wrap: 'off', spellcheck: 'false', autocomplete: 'off', ...props, class: 'fd-input fd-links',
    onkeydown: (e) => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      e.preventDefault();
      done();
    } });
  box.fit = () => { box.rows = Math.min(Math.max(box.value.split('\n').length, 1), 6); };
  box.addEventListener('input', box.fit);
  return box;
}

/** Links leave the frame of the widget, so they always open a new tab. Only addresses of Figma and YouTrack go in. */
export function link(label, href, props = {}, iconName) {
  const safe = /^https?:\/\//i.test(href) ? href : undefined;
  return h('a', { href: safe, target: '_blank', rel: 'noopener noreferrer', ...props }, iconName ? icon(iconName) : null, label);
}

export function notice(kind, text, ...actions) {
  return h('div', { class: 'fd-notice fd-notice-' + kind, role: kind === 'error' ? 'alert' : 'status' }, h('span', {}, text), ...actions);
}

/** A picture that falls back to a sign when there is none, or when its address no longer works. */
export function picture(src, alt) {
  const box = h('span', { class: 'fd-picture' });
  const missing = () => { box.replaceChildren(icon('image')); box.classList.add('fd-picture-none'); };
  if (/^https?:\/\//i.test(src || '')) {
    box.append(h('img', { src, alt, loading: 'lazy', referrerpolicy: 'no-referrer', draggable: 'false',
      onerror: missing }));
  } else missing();
  return box;
}
