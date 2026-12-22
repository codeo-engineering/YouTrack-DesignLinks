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
 * The viewer: pictures of the design from Figma that can be zoomed and moved, with the frames of the file, page or
 * section at the side. Figma's own live view cannot run here: YouTrack shows widgets in a sandbox without
 * allow-same-origin, in which embed.figma.com stays empty. The panel adds the live view as a comment instead, where
 * YouTrack embeds it itself.
 */
import { errorText, problemOf, t } from '../common/i18n.js';
import { h, iconButton, link, notice, picture } from '../common/ui.js';

const core = window.FigmaCore;
const MIN_ZOOM = 0.05;
const MAX_ZOOM = 8;
const BATCH = 24;

export function createViewer({ item, call, post, close }) {
  const large = new Map();
  const view = { zoom: 1, x: 0, y: 0, fitted: true };
  let frames = [];
  let current = '';
  let alive = true;

  const image = h('img', { alt: core.title(item), draggable: 'false', referrerpolicy: 'no-referrer', hidden: true });
  const message = h('div', { class: 'fd-stage-message', role: 'status' });
  const stage = h('div', { class: 'fd-stage', tabindex: '0', role: 'group', 'aria-label': t('viewerHint') }, image, message);
  const level = h('span', { class: 'fd-zoom-level', 'aria-live': 'off' });
  const side = h('nav', { class: 'fd-frames', 'aria-label': t('frames'), hidden: true });
  const el = h('div', { class: 'fd-viewer' },
    h('div', { class: 'fd-viewer-head' },
      h('strong', { class: 'fd-cut' }, core.title(item)),
      item.file && item.file !== core.title(item) ? h('span', { class: 'fd-muted fd-cut' }, item.file) : null,
      item.status ? h('span', { class: 'fd-badge fd-badge-' + item.status }, t(item.status)) : null,
      h('span', { class: 'fd-space' }),
      iconButton('minus', t('zoomOut'), { onclick: () => zoomBy(1 / 1.25) }), level,
      iconButton('plus', t('zoomIn'), { onclick: () => zoomBy(1.25) }),
      iconButton('fit', t('fit'), { onclick: fit }),
      link(t('open'), item.url, { class: 'fd-button' }, 'open'),
      iconButton('close', t('close'), { onclick: close })),
    h('div', { class: 'fd-viewer-body' }, side, stage));

  // ---------------------------------------------------------------- zoom and move

  function draw() {
    image.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`;
    level.textContent = Math.round(view.zoom * 100 * (Number(image.dataset.density) || 1)) + '%';
  }

  function fit() {
    if (!image.naturalWidth || !stage.clientWidth) return;
    const room = 24;
    view.zoom = Math.min((stage.clientWidth - room) / image.naturalWidth, (stage.clientHeight - room) / image.naturalHeight, 1);
    view.zoom = Math.max(view.zoom, MIN_ZOOM / 4);
    view.x = (stage.clientWidth - image.naturalWidth * view.zoom) / 2;
    view.y = (stage.clientHeight - image.naturalHeight * view.zoom) / 2;
    view.fitted = true;
    draw();
  }

  /** Keeps the point under the pointer (or the middle) where it is. */
  function zoomBy(factor, px = stage.clientWidth / 2, py = stage.clientHeight / 2) {
    const zoom = Math.min(Math.max(view.zoom * factor, MIN_ZOOM), MAX_ZOOM);
    view.x = px - (px - view.x) * (zoom / view.zoom);
    view.y = py - (py - view.y) * (zoom / view.zoom);
    view.zoom = zoom;
    view.fitted = false;
    draw();
  }

  function moveBy(x, y) {
    view.x += x;
    view.y += y;
    view.fitted = false;
    draw();
  }

  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    const box = stage.getBoundingClientRect();
    zoomBy(Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) / 400), e.clientX - box.left, e.clientY - box.top);
  }, { passive: false });
  let drag = null;
  stage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY };
    stage.setPointerCapture(e.pointerId);
    stage.classList.add('fd-dragging');
  });
  stage.addEventListener('pointermove', (e) => {
    if (!drag) return;
    moveBy(e.clientX - drag.x, e.clientY - drag.y);
    drag = { x: e.clientX, y: e.clientY };
  });
  const drop = () => { drag = null; stage.classList.remove('fd-dragging'); };
  stage.addEventListener('pointerup', drop);
  stage.addEventListener('pointercancel', drop);
  stage.addEventListener('keydown', (e) => {
    const keys = { '+': () => zoomBy(1.25), '=': () => zoomBy(1.25), '-': () => zoomBy(1 / 1.25), 0: fit,
      ArrowLeft: () => moveBy(60, 0), ArrowRight: () => moveBy(-60, 0), ArrowUp: () => moveBy(0, 60), ArrowDown: () => moveBy(0, -60) };
    if (!keys[e.key] || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    keys[e.key]();
  });
  const onEscape = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onEscape);
  const resized = new ResizeObserver(() => { if (view.fitted) fit(); });
  resized.observe(stage);

  // ---------------------------------------------------------------- pictures

  function say(text) {
    message.replaceChildren(...(text ? [text] : []));
    message.hidden = !text;
  }

  /** density: pixels of the picture for one pixel of the design, so that 100% is the size in Figma. */
  function put(src, density) {
    return new Promise((resolve) => {
      image.onload = () => { image.dataset.density = density; image.hidden = false; fit(); resolve(true); };
      image.onerror = () => { image.hidden = true; resolve(false); };
      if (/^https?:\/\//i.test(src || '')) image.src = src;
      else image.onerror();
    });
  }

  async function show(id, small) {
    current = id;
    side.querySelectorAll('button').forEach((b) => b.setAttribute('aria-current', String(b.dataset.id === id)));
    if (small && !large.has(id) && image.src !== small) await put(small, 1);
    if (!id) return say(image.hidden ? t('noPicture') : '');
    say(large.has(id) ? '' : '…');
    try {
      if (!large.has(id)) {
        const answer = await post('designs/images', { id: item.id, nodes: [id], full: true });
        large.set(id, answer.images[id] || '');
      }
      if (!alive || current !== id) return undefined;
      const shown = large.get(id) ? await put(large.get(id), 2) : !image.hidden;
      return alive && current === id ? say(shown ? '' : t('noPicture')) : undefined;
    } catch (e) {
      const { code, until } = problemOf(e);
      return alive && current === id ? say(errorText(code, until)) : undefined;
    }
  }

  async function loadFrames() {
    let answer;
    try {
      answer = await call('designs/frames', { query: { id: item.id } });
    } catch (e) {
      const { code, until } = problemOf(e);
      if (alive && !current) say(errorText(code, until));
      return;
    }
    if (!alive) return;
    frames = answer.frames;
    if (!current) show(frames.length ? frames[0].id : '', item.thumb);
    if (frames.length < 2) return;
    let page = null;
    side.hidden = false;
    side.replaceChildren(...frames.flatMap((f) => {
      const heading = f.page && f.page !== page ? [h('div', { class: 'fd-page fd-muted fd-cut' }, f.page)] : [];
      page = f.page || page;
      return heading.concat(h('button', { type: 'button', 'data-id': f.id, title: f.name, 'aria-current': String(f.id === current), onclick: () => show(f.id) },
        h('span', { class: 'fd-frame-picture' }), h('span', { class: 'fd-cut' }, f.name),
        f.status ? h('span', { class: 'fd-badge fd-badge-' + f.status }, t(f.status)) : null));
    }));
    if (answer.total > frames.length) side.append(notice('info', t('framesMore', { n: frames.length, total: answer.total })));
    loadSmall();
  }

  /** Small pictures of the first frames in one request; Figma allows only a few of them a minute. */
  async function loadSmall() {
    try {
      const answer = await post('designs/images', { id: item.id, nodes: frames.slice(0, BATCH).map((f) => f.id) });
      if (!alive) return;
      side.querySelectorAll('button').forEach((b) => {
        if (answer.images[b.dataset.id]) b.querySelector('.fd-frame-picture').replaceChildren(picture(answer.images[b.dataset.id], ''));
      });
    } catch (e) {
      // the names are enough to choose a frame
    }
  }

  return {
    el,
    id: item.id,
    start() {
      stage.focus({ preventScroll: true });
      draw();
      if (item.node && item.type !== 'CANVAS') show(item.node, item.thumb);
      else if (item.thumb) put(item.thumb, 1);
      loadFrames();
    },
    destroy() {
      alive = false;
      resized.disconnect();
      document.removeEventListener('keydown', onEscape);
    }
  };
}
