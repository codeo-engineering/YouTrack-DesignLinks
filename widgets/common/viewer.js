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
 * The viewer: pictures of a design from Figma that can be zoomed and moved, with the frames of the file, page or section at the side,
 * and what people have written about the frame in Figma. The panel of an issue and the preview above its fields open it in YouTrack's
 * modal mode, and the app's own page shows it in the whole window (../link/large.js).
 *
 * Figma's own live view cannot run here: YouTrack shows widgets in a sandbox without allow-same-origin, in which embed.figma.com
 * stays empty. The panel adds the live view as a comment instead, where YouTrack embeds it itself.
 */
import { ago, errorText, problemOf, t, when } from './i18n.js';
import { IS_2025, openPage } from './page.js';
import { button, h, icon, iconButton, link, notice, picture } from './ui.js';

const core = window.FigmaCore;
const MIN_ZOOM = 0.02;
const MAX_ZOOM = 8;
// free space around the picture
const ROOM = 12;
// so much of the picture stays on the screen
const KEEP = 60;
const BATCH = 24;
const REMARKS_MS = 60 * 1000;
// only these have frames that people can go through, and so has a whole file
const CONTAINERS = ['SECTION', 'CANVAS'];

/** What Figma has said about a design, as long as the page is open: it answers only a few requests a minute. { list, large, small } by design and time of its last change. */
const known = new Map();
/** Comments and annotations by design and frame: { at, answer }. */
const said = new Map();
// people who read the comments of one frame want to see those of the next one, too
let withRemarks = false;

/** After a click on Sync everything is asked for again. */
export function forget() {
  known.clear();
  said.clear();
}

function knownOf(item) {
  const key = item.id + ' ' + item.at;
  if (!known.has(key)) known.set(key, { list: null, large: new Map(), small: null });
  return known.get(key);
}

/**
 * item: the design. call(path, query): asks an endpoint of the app. close(): for the button and the Escape key.
 * more, all of it optional:
 *   steps    { at, total, go(step) }: the other designs of the issue
 *   fit      'all' or 'width', and keepFit(fit): what the person has chosen
 *   remarks  true when the person may read comments from Figma
 *   isLinked(id), linkFrame(url): to link another frame than the one on the screen. linkFrame answers with a text
 *   large    address of the page with the viewer in the whole window
 *   back     { label, href }: a link to the issue in the place of the button that closes
 */
export function createViewer({ item, call, close, more = {} }) {
  const { large } = knownOf(item);
  const view = { zoom: 1, x: 0, y: 0, mode: 'all', density: 0 };
  let fit = more.fit === 'width' ? 'width' : 'all';
  let frames = [];
  let current = '';
  let alive = true;
  let pins = [];

  const image = h('img', { alt: core.title(item), draggable: 'false', referrerpolicy: 'no-referrer', hidden: true });
  const board = h('div', { class: 'fd-pins' });
  const message = h('div', { class: 'fd-stage-message', role: 'status' });
  const stage = h('div', { class: 'fd-stage', tabindex: '0', role: 'group', 'aria-label': t('viewerHint') }, image, board, message);
  const level = h('button', { type: 'button', class: 'fd-zoom-level', title: t('fullSize') + ' (2)', onclick: () => place('full') });
  const tool = (iconName, name, key, onclick) => iconButton(iconName, t(name), { title: t(name) + ' (' + key + ')', onclick });
  const fits = { all: tool('fit', 'fit', 0, () => choose('all')), width: tool('width', 'fitWidth', 1, () => choose('width')) };
  const side = h('nav', { class: 'fd-frames', 'aria-label': t('frames'), hidden: true });
  const aside = h('aside', { class: 'fd-remarks', 'aria-label': t('comments'), hidden: true });
  const page = (name, iconName, tip) => link(h('span', {}, t(name)), '', { class: 'fd-button', title: tip || t(name) }, iconName);
  const pages = { inspect: page('inspect', 'code', t('inspectTip')), prototype: page('prototype', 'play'), open: page('open', 'open') };
  const talk = more.remarks ? button(h('span', {}, t('comments')), { title: t('commentsTip'), 'data-focus': 'comments', onclick: () => showRemarks(!withRemarks) }, 'comment') : null;
  const linkIt = more.linkFrame ? button(t('linkFrame'), { class: 'fd-button-main', hidden: true, onclick: linkCurrent }) : null;
  const step = (by, iconName, label) => iconButton(iconName, t(label), { 'data-focus': 'step' + by, onclick: () => more.steps.go(by) });
  const el = h('div', { class: 'fd-viewer' },
    h('div', { class: 'fd-viewer-head' },
      h('div', { class: 'fd-viewer-name' },
        more.steps ? [step(-1, 'left', 'previousDesign'), h('span', { class: 'fd-muted' }, more.steps.at + ' / ' + more.steps.total), step(1, 'right', 'nextDesign')] : null,
        h('strong', { class: 'fd-cut' }, core.title(item)),
        item.file && item.file !== core.title(item) ? h('span', { class: 'fd-muted fd-cut' }, item.file) : null,
        core.isBranch(item) ? h('span', { class: 'fd-badge' }, t('branch')) : null,
        item.status ? h('span', { class: 'fd-badge fd-badge-' + item.status }, t(item.status)) : null),
      h('div', { class: 'fd-viewer-tools' }, linkIt,
        tool('minus', 'zoomOut', '−', () => zoomBy(1 / 1.25)), level, tool('plus', 'zoomIn', '+', () => zoomBy(1.25)), fits.all, fits.width,
        talk, pages.inspect, pages.prototype, pages.open,
        more.large ? h('a', { href: more.large, target: '_blank', rel: 'noopener', class: 'fd-icon-button', title: t('largeView'), 'aria-label': t('largeView'),
          onclick: IS_2025 ? (e) => { e.preventDefault(); openPage(more.large); } : null }, icon('large')) : null),
      more.back ? h('a', { href: more.back.href, target: '_top', class: 'fd-button fd-viewer-close' }, more.back.label) : iconButton('close', t('close'), { class: 'fd-viewer-close', onclick: close })),
    item.note ? h('p', { class: 'fd-viewer-note' }, item.note) : null,
    h('div', { class: 'fd-viewer-body' }, side, stage, aside));

  // ---------------------------------------------------------------- zoom and move

  function draw() {
    image.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`;
    level.textContent = view.density ? Math.round(view.zoom * view.density * 100) + '%' : '…';
    Object.keys(fits).forEach((name) => fits[name].setAttribute('aria-pressed', String(view.mode === name)));
    const [w, h_] = [image.naturalWidth * view.zoom, image.naturalHeight * view.zoom];
    pins.forEach((pin) => { pin.el.style.transform = `translate(${view.x + pin.x * w}px, ${view.y + pin.y * h_}px)`; });
  }

  /** The picture never gets out of sight. */
  function settle() {
    const room = (at, size, all) => Math.min(Math.max(at, KEEP - size), all - KEEP);
    view.x = room(view.x, image.naturalWidth * view.zoom, stage.clientWidth);
    view.y = room(view.y, image.naturalHeight * view.zoom, stage.clientHeight);
    draw();
  }

  /** all: the whole picture. width: as wide as the window, from its top. full: as large as in Figma at 100%. */
  function place(mode) {
    const [w, high, wide, height] = [image.naturalWidth, image.naturalHeight, stage.clientWidth, stage.clientHeight];
    if (!w || !wide) return;
    const zoom = { all: Math.min((wide - 2 * ROOM) / w, (height - 2 * ROOM) / high, 1), width: (wide - 2 * ROOM) / w, full: 1 / (view.density || 1) }[mode];
    view.zoom = Math.min(Math.max(zoom, MIN_ZOOM / 4), MAX_ZOOM);
    view.mode = mode;
    view.x = (wide - w * view.zoom) / 2;
    view.y = (height - high * view.zoom) / 2;
    if (mode !== 'all') view.y = Math.max(view.y, ROOM);
    draw();
  }

  /** How far a picture that is higher than the window was moved up, as a part of its height. */
  const scrolled = () => view.y / (image.naturalHeight * view.zoom || 1);

  /** The window or the picture has another size. A design that fills the width stays where it was. */
  function refit(top) {
    place('width');
    const height = image.naturalHeight * view.zoom;
    if (height <= stage.clientHeight) return;
    view.y = Math.min(view.y, top * height);
    settle();
  }

  function choose(mode) {
    fit = mode;
    place(mode);
    if (more.keepFit) more.keepFit(mode);
  }

  /** Keeps the point under the pointer (or the middle) where it is. */
  function zoomBy(factor, px = stage.clientWidth / 2, py = stage.clientHeight / 2) {
    const zoom = Math.min(Math.max(view.zoom * factor, MIN_ZOOM), MAX_ZOOM);
    view.x = px - (px - view.x) * (zoom / view.zoom);
    view.y = py - (py - view.y) * (zoom / view.zoom);
    Object.assign(view, { zoom, mode: '' });
    settle();
  }

  function moveBy(x, y) {
    view.x += x;
    view.y += y;
    // a design that fills the width still does so after somebody has scrolled down
    if (view.mode !== 'width' || x) view.mode = '';
    settle();
  }

  // as in Figma: the wheel moves, and with Ctrl or Cmd it zooms. Browsers report pinching on a touchpad in the same way
  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    const unit = [1, 16, stage.clientHeight][e.deltaMode] || 1;
    const box = stage.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) zoomBy(Math.exp(-Math.max(-120, Math.min(120, e.deltaY * unit)) / 400), e.clientX - box.left, e.clientY - box.top);
    else if (e.shiftKey && !e.deltaX) moveBy(-e.deltaY * unit, 0);
    else moveBy(-e.deltaX * unit, -e.deltaY * unit);
  }, { passive: false });
  let drag = null;
  stage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('.fd-pin')) return;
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
    const far = stage.clientHeight * 0.9;
    const keys = { '+': () => zoomBy(1.25), '=': () => zoomBy(1.25), '-': () => zoomBy(1 / 1.25), 0: () => choose('all'), 1: () => choose('width'), 2: () => place('full'),
      ArrowLeft: () => moveBy(60, 0), ArrowRight: () => moveBy(-60, 0), ArrowUp: () => moveBy(0, 60), ArrowDown: () => moveBy(0, -60), PageUp: () => moveBy(0, far), PageDown: () => moveBy(0, -far) };
    if (!keys[e.key] || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    keys[e.key]();
  });
  const onEscape = (e) => { if (e.key === 'Escape' && close) close(); };
  document.addEventListener('keydown', onEscape);
  const resized = new ResizeObserver(() => {
    if (view.mode === 'all') place('all');
    else if (view.mode === 'width') refit(scrolled());
    else if (image.naturalWidth) settle();
  });
  resized.observe(stage);

  // ---------------------------------------------------------------- pictures

  function say(text) {
    message.replaceChildren(...(text ? [text] : []));
    message.hidden = !text;
  }

  /** The frame on the screen, which may be another one than the linked design. */
  const shownNow = () => (current && current !== item.node && core.parseUrl(item.url.split('?')[0] + '?node-id=' + current.replace(/:/g, '-'))) || item;

  /** Links to it. */
  function setPages() {
    const shown = shownNow();
    const urls = { inspect: core.inspectUrl(shown), prototype: core.prototypeUrl(shown), open: shown.url };
    Object.entries(urls).forEach(([name, url]) => { pages[name].hidden = !url; if (url) pages[name].href = url; });
    if (linkIt) linkIt.hidden = !current || current === item.node || more.isLinked(shown.id);
  }

  async function linkCurrent() {
    linkIt.disabled = true;
    const { url } = shownNow();
    say(await more.linkFrame(url));
    linkIt.disabled = false;
    if (alive) setPages();
  }

  const widthOf = (id) => (id === item.node ? item.w : (frames.find((f) => f.id === id) || {}).w) || 0;

  /** isSame: a better picture of what is on the screen already, so people stay where they are. scale: pixels for one of the design, 0 when nobody knows. */
  function put(src, isSame, scale) {
    return new Promise((resolve) => {
      const [before, top] = [image.naturalWidth, scrolled()];
      image.onload = () => {
        const width = widthOf(current);
        view.density = width ? image.naturalWidth / width : scale;
        image.hidden = false;
        if (isSame && before && !view.mode) {
          view.zoom *= before / image.naturalWidth;
          draw();
        } else if (isSame && before && view.mode === 'width') refit(top);
        else place(isSame && view.mode ? view.mode : fit);
        resolve(true);
      };
      image.onerror = () => { image.hidden = true; resolve(false); };
      if (/^https?:\/\//i.test(src || '')) image.src = src;
      else image.onerror();
    });
  }

  async function show(id, small) {
    const isOther = id !== current;
    current = id;
    setPages();
    if (isOther) setPins([]);
    side.querySelectorAll('button').forEach((b) => b.setAttribute('aria-current', String(b.dataset.id === id)));
    if (small && !large.has(id) && image.src !== small) await put(small, false, 0);
    if (!id) return say(image.hidden ? t('noPicture') : '');
    if (withRemarks && more.remarks) loadRemarks();
    say(large.has(id) ? '' : '…');
    try {
      const src = large.get(id) || (await call('designs/images', { id: item.id, nodes: id, full: 'true' })).images[id];
      if (src) large.set(id, src);
      if (!alive || current !== id) return undefined;
      const shown = src ? await put(src, !!small && !image.hidden, 2) : !image.hidden;
      if (!shown) large.delete(id);
      return alive && current === id ? say(shown ? '' : t('noPicture')) : undefined;
    } catch (e) {
      const { code, until } = problemOf(e);
      return alive && current === id ? say(errorText(code, until)) : undefined;
    }
  }

  async function loadFrames() {
    const mine = knownOf(item);
    try {
      mine.list = mine.list || await call('designs/frames', { id: item.id });
    } catch (e) {
      const { code, until } = problemOf(e);
      if (alive && !current) say(errorText(code, until));
      return;
    }
    if (!alive) return;
    const answer = mine.list;
    frames = answer.frames;
    if (!current) show(frames.length ? frames[0].id : '', item.thumb);
    if (frames.length < 2) return;
    let heading = null;
    side.hidden = false;
    side.replaceChildren(...frames.flatMap((f) => {
      const above = f.page && f.page !== heading ? [h('div', { class: 'fd-page fd-muted fd-cut' }, f.page)] : [];
      heading = f.page || heading;
      return above.concat(h('button', { type: 'button', 'data-id': f.id, title: f.name, 'aria-current': String(f.id === current), onclick: () => show(f.id) },
        h('span', { class: 'fd-frame-picture' }), h('span', { class: 'fd-cut' }, f.name),
        f.status ? h('span', { class: 'fd-badge fd-badge-' + f.status }, t(f.status)) : null));
    }));
    if (answer.total > frames.length) side.append(notice('info', t('framesMore', { n: frames.length, total: answer.total })));
    loadSmall();
  }

  /** Small pictures of the first frames in one request; Figma allows only a few of them a minute. */
  async function loadSmall() {
    const mine = knownOf(item);
    try {
      mine.small = mine.small || (await call('designs/images', { id: item.id, nodes: frames.slice(0, BATCH).map((f) => f.id).join(',') })).images;
      if (!alive) return;
      side.querySelectorAll('button').forEach((b) => {
        if (mine.small[b.dataset.id]) b.querySelector('.fd-frame-picture').replaceChildren(picture(mine.small[b.dataset.id], ''));
      });
    } catch (e) {
      // the names are enough to choose a frame
    }
  }

  // ---------------------------------------------------------------- comments and annotations

  /** list: [{ key, label, x, y, title }], x and y as parts of the picture. */
  function setPins(list) {
    pins = list.filter((one) => one.x !== undefined).map((one) => ({ ...one,
      el: h('button', { type: 'button', class: 'fd-pin' + (one.key[0] === 'n' ? ' fd-pin-note' : ''), 'data-remark': one.key, title: one.title, 'aria-label': one.title, onclick: () => select(one.key) }, one.label) }));
    board.replaceChildren(...pins.map((pin) => pin.el));
    draw();
  }

  /** Marks a comment in the list and in the picture, and moves the picture when its place is not on the screen. */
  function select(key) {
    el.querySelectorAll('[data-remark]').forEach((one) => one.classList.toggle('fd-selected', one.dataset.remark === key));
    const entry = aside.querySelector(`[data-remark="${key}"]`);
    if (entry) entry.scrollIntoView({ block: 'nearest' });
    const pin = pins.find((one) => one.key === key);
    if (!pin) return;
    const [x, y] = [view.x + pin.x * image.naturalWidth * view.zoom, view.y + pin.y * image.naturalHeight * view.zoom];
    if (x < 20 || y < 20 || x > stage.clientWidth - 20 || y > stage.clientHeight - 20) moveBy(stage.clientWidth / 2 - x, stage.clientHeight / 2 - y);
  }

  function showRemarks(isOn) {
    withRemarks = isOn;
    aside.hidden = !isOn;
    if (talk) talk.setAttribute('aria-expanded', String(isOn));
    if (!isOn) setPins([]);
    else if (current) loadRemarks();
    else drawRemarks({ threads: [], notes: [], more: 0, problems: {} });
  }

  async function loadRemarks(again) {
    const id = current;
    const key = item.id + ' ' + id;
    const kept = said.get(key);
    if (!again && kept && Date.now() - kept.at < REMARKS_MS) return drawRemarks(kept.answer);
    drawRemarks(null);
    let answer;
    try {
      answer = await call('designs/remarks', { id: item.id, node: id });
      said.set(key, { at: Date.now(), answer });
    } catch (e) {
      answer = { threads: [], notes: [], more: 0, problems: { all: problemOf(e) } };
    }
    return alive && current === id && withRemarks ? drawRemarks(answer) : undefined;
  }

  const head = (one) => h('div', { class: 'fd-remark-head' }, h('strong', {}, one.by || '?'), one.at ? h('span', { class: 'fd-muted', title: when(one.at) }, ago(one.at)) : null);
  const pinIn = (key, label, isNote, one) => h('button', { type: 'button', class: 'fd-pin-number' + (isNote ? ' fd-pin-note' : ''), disabled: one.x === undefined,
    'aria-label': t('showPlace', { n: label }), title: t(one.x === undefined ? 'noPlace' : 'showPlace', { n: label }), onclick: () => select(key) }, label);

  /** answer: null while the app asks Figma. */
  function drawRemarks(answer) {
    const { threads, notes, problems } = answer || { threads: [], notes: [], problems: {} };
    const thread = (one, i) => h('li', { class: 'fd-remark', 'data-remark': 'c' + i }, pinIn('c' + i, String(i + 1), false, one),
      h('div', {}, head(one), one.layer ? h('div', { class: 'fd-muted fd-cut' }, one.layer) : null, h('p', {}, one.text),
        one.replies.length ? h('ul', { class: 'fd-replies' }, one.replies.map((reply) => h('li', {}, head(reply), h('p', {}, reply.text)))) : null,
        link(t('reply'), shownNow().url + (one.id ? '#' + one.id : ''))));
    const note = (one, i) => h('li', { class: 'fd-remark', 'data-remark': 'n' + i }, pinIn('n' + i, String.fromCharCode(65 + i % 26), true, one),
      h('div', {}, h('div', { class: 'fd-muted fd-cut' }, one.layer), one.text ? h('p', {}, one.text) : null,
        one.values.length ? h('dl', {}, one.values.flatMap(({ type, value }) => [h('dt', { class: 'fd-muted' }, t('prop_' + type)), h('dd', {}, value)])) : null));
    const why = (one) => notice('info', one.code === 'scope' ? t('noScope') : errorText(one.code, one.until));
    const part = (title, list, draw_, none, problem) => h('section', {}, h('h3', {}, t(title), list.length ? ' ' + list.length : ''),
      problem ? why(problem) : list.length ? h('ol', {}, list.map(draw_)) : h('p', { class: 'fd-muted' }, t(answer ? none : 'checking')));
    aside.replaceChildren(h('div', { class: 'fd-remarks-tools' }, iconButton('sync', t('sync'), { class: answer ? '' : 'fd-busy', disabled: !answer, onclick: () => loadRemarks(true) }),
      iconButton('close', t('hideComments'), { onclick: () => { showRemarks(false); talk.focus(); } })),
    ...(problems.all ? [why(problems.all)] : [part('comments', threads, thread, 'noComments', problems.threads), part('annotations', notes, note, 'noAnnotations', problems.notes)]),
    answer && answer.more ? h('p', { class: 'fd-muted' }, t('moreRemarks', { n: answer.more })) : '');
    setPins([...threads.map((one, i) => ({ key: 'c' + i, label: String(i + 1), x: one.x, y: one.y, title: (one.by ? one.by + ': ' : '') + one.text.slice(0, 200) })),
      ...notes.map((one, i) => ({ key: 'n' + i, label: String.fromCharCode(65 + i % 26), x: one.x, y: one.y, title: one.text.slice(0, 200) || one.layer }))]);
  }

  return {
    el,
    id: item.id,
    /** toFocus: a button that the person has just used, in the viewer of another design. */
    start(toFocus) {
      const target = toFocus && el.querySelector('[data-focus="' + toFocus + '"]');
      (target || stage).focus({ preventScroll: true });
      setPages();
      draw();
      if (talk) talk.setAttribute('aria-expanded', String(withRemarks));
      aside.hidden = !(withRemarks && more.remarks);
      if (item.node && item.type !== 'CANVAS') show(item.node, item.thumb);
      else if (item.thumb) put(item.thumb, false, 0);
      if (!item.node || CONTAINERS.includes(item.type)) loadFrames();
    },
    destroy() {
      alive = false;
      resized.disconnect();
      document.removeEventListener('keydown', onEscape);
    }
  };
}
