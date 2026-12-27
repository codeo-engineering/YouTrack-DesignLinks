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
// how large a design can get, as a part of its size in Figma
const MIN_LEVEL = 0.04;
const MAX_LEVEL = 16;
// a very wide design gets smaller than that when the window has to show all of it
const TINY_LEVEL = 0.001;
// free space around the picture
const ROOM = 12;
// so much of the picture stays on the screen
const KEEP = 60;
// pictures have so many pixels for one of the design. The small ones of the list have others, see smallOnes
const SCALES = [0.1, 0.25, 0.5, 1, 2];
const MAX_SCALE = 2;
const SMALL = 480;
// a row of the list is so wide. And nobody waits until Figma has drawn a larger one for it
const ROW = 168;
const HUGE = 4000;
// Figma answers when it has drawn all of them, and needs up to half a second for each. The list shows about ten at a time
const BATCH = 12;
// when it has answered so fast, it had drawn them before, and the next question is about twice as many
const QUICK_MS = 3000;
// Figma counts the questions of all people together. So the lists of a page ask only so often in a minute, and not while somebody scrolls
const LIST_MINUTE = 6;
const REST_MS = 200;
// a picture may have so much fewer pixels than the window shows. With BLURRED people see it
const ENOUGH = 1.1;
const BLURRED = 1.5;
const MANY_PIXELS = 1.5e6;
// so long does a better picture wait for the one that is there already
const SOON_MS = 300;
// people zoom in several steps. The viewer asks for a better picture when they have come to an end
const SETTLED_MS = 600;
const AHEAD = 4;
// so long may the picture of another frame stay, when the browser should have the right one already
const HERE_MS = 60;
const MINUTE_MS = 60 * 1000;
const REMARKS_MS = MINUTE_MS;
// only these have frames that people can go through, and so has a whole file
const CONTAINERS = ['SECTION', 'CANVAS'];

/**
 * What Figma has said about a design, as long as the page is open: it answers only a few requests a minute. By design and time of its last
 * change: { list, pictures }, and pictures by frame, the smallest one first: { scale, src }.
 */
const known = new Map();
/** Addresses of pictures that the browser has already. */
const loaded = new Set();
/** When the lists of this page have asked Figma in the last minute. */
const listed = [];
/** Comments and annotations by design and frame: { at, answer }. */
const said = new Map();
// people who read the comments of one frame want to see those of the next one, too
let withRemarks = false;

/** After a click on Sync everything is asked for again. */
export function forget() {
  known.clear();
  loaded.clear();
  said.clear();
}

function knownOf(item) {
  const key = item.id + ' ' + item.at;
  if (!known.has(key)) known.set(key, { list: null, pictures: new Map() });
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
  const { pictures } = knownOf(item);
  const view = { zoom: 1, x: 0, y: 0, mode: 'all', density: 0 };
  let fit = more.fit === 'width' ? 'width' : 'all';
  let frames = [];
  let current = '';
  let alive = true;
  let pins = [];
  // the picture that people see: { id, scale }. id is '' for the one of a whole file, and scale 0 for the one that the issue keeps
  let onStage = null;
  let image = h('img', { alt: '', hidden: true });
  let later = 0;
  // questions on their way to Figma: a frame and a scale. What was refused, by the same name or by the frame: see refuse. And frames of which Figma
  // has no picture
  const asked = new Set();
  const refused = new Map();
  const none = new Set();
  // so many pictures one after the other did not reach the browser
  let lost = 0;
  // pictures on their way to the stage, by address: { id, done, stop }
  const puts = new Map();
  // the list: frames that people see, frames that were asked for, and those that are on their way with their scale
  const seen = new Set();
  const tried = new Set();
  const coming = new Map();
  let isListing = false;
  let isQuick = false;
  let isPreparing = false;
  let chosen = 0;
  const sight = new IntersectionObserver((entries) => {
    entries.forEach((entry) => seen[entry.isIntersecting ? 'add' : 'delete'](entry.target.dataset.id));
    loadSoon(REST_MS);
  });
  let soon = 0;

  const board = h('div', { class: 'fd-pins' });
  const message = h('div', { class: 'fd-stage-message', role: 'status', hidden: true });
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
    // comments may come before the picture
    board.hidden = !onStage || onStage.id !== current;
    pins.forEach((pin) => { pin.el.style.transform = `translate(${view.x + pin.x * w}px, ${view.y + pin.y * h_}px)`; });
    clearTimeout(later);
    later = setTimeout(update, SETTLED_MS);
  }

  /** The picture never gets out of sight. */
  function settle() {
    const room = (at, size, all) => Math.min(Math.max(at, KEEP - size), all - KEEP);
    view.x = room(view.x, image.naturalWidth * view.zoom, stage.clientWidth);
    view.y = room(view.y, image.naturalHeight * view.zoom, stage.clientHeight);
    draw();
  }

  /**
   * The zoom of a picture. all: the whole picture, but not larger than twice its size in Figma. width: as wide as the window. full: as in
   * Figma at 100%. density: pixels of the picture for one of the design, 0 when nobody knows.
   */
  function zoomFor(mode, w, high, density) {
    const [wide, height] = [stage.clientWidth - 2 * ROOM, stage.clientHeight - 2 * ROOM];
    const zoom = { all: Math.min(wide / w, height / high, density ? 2 / density : 1), width: wide / w, full: 1 / (density || 1) }[mode];
    return Math.min(Math.max(zoom, TINY_LEVEL / (density || 1)), MAX_LEVEL / (density || 1));
  }

  function place(mode) {
    const [w, high, wide, height] = [image.naturalWidth, image.naturalHeight, stage.clientWidth, stage.clientHeight];
    if (!w || !wide) return;
    view.zoom = zoomFor(mode, w, high, view.density);
    view.mode = mode;
    view.x = (wide - w * view.zoom) / 2;
    view.y = (height - high * view.zoom) / 2;
    if (mode !== 'all') view.y = Math.max(view.y, ROOM);
    draw();
  }

  /** How far a picture that is higher than the window was moved up, as a part of its height. */
  const scrolled = () => view.y / (image.naturalHeight * view.zoom || 1);

  /** The window or the picture has another size. A design that fills the width stays where it was, but in another window a low one goes to the middle. */
  function refit(top, isNewWindow) {
    place('width');
    const height = image.naturalHeight * view.zoom;
    if (isNewWindow && height <= stage.clientHeight) return;
    view.y = isNewWindow ? Math.min(view.y, top * height) : top * height;
    settle();
  }

  function choose(mode) {
    fit = mode;
    place(mode);
    if (more.keepFit) more.keepFit(mode);
  }

  /** Keeps the point under the pointer (or the middle) where it is. */
  function zoomBy(factor, px = stage.clientWidth / 2, py = stage.clientHeight / 2) {
    const least = Math.min(view.zoom, MIN_LEVEL / (view.density || 1));
    const zoom = Math.min(Math.max(view.zoom * factor, least), MAX_LEVEL / (view.density || 1));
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
    else if (view.mode === 'width') refit(scrolled(), true);
    else if (image.naturalWidth) settle();
  });
  resized.observe(stage);

  // ---------------------------------------------------------------- pictures

  /** isAbout: 'picture' for what goes away by itself as soon as the picture is there. Everything else stays until somebody chooses another frame. */
  function say(text, isAbout) {
    message.replaceChildren(...(text ? [text] : []));
    message.hidden = !text;
    message.dataset.about = isAbout || '';
  }

  function quiet() {
    if (message.dataset.about) say('');
  }

  /** Is there nothing that people still have to read? */
  const isFree = () => message.hidden || !!message.dataset.about;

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

  const isOnStage = (id) => !!onStage && onStage.id === id;

  /** Width and height in the design, 0 when nobody knows. */
  function sizeOf(id) {
    const frame = frames.find((one) => one.id === id);
    if (frame && frame.w) return frame;
    const w = (id === item.node && item.w) || 0;
    return { w, h: w && isOnStage(id) ? w * image.naturalHeight / image.naturalWidth : 0 };
  }

  const onScreen = (level) => level * (window.devicePixelRatio || 1) / ENOUGH;

  /** How many pixels the window shows for one of the design. */
  function needed(id) {
    const { w, h: high } = sizeOf(id);
    if (isOnStage(id) && view.density) return onScreen(view.zoom * view.density);
    return onScreen(w ? zoomFor(fit, w, high, 1) : MAX_SCALE);
  }

  const have = (id) => pictures.get(id) || [];
  const enough = (id, need) => have(id).find((one) => one.scale >= Math.min(need, MAX_SCALE));

  function keep(id, scale, src) {
    if (src) pictures.set(id, have(id).filter((one) => one.scale !== scale).concat({ scale, src }).sort((a, b) => a.scale - b.scale));
  }

  /** A PNG of a large photo has so many bytes that people wait for it. */
  function questionFor(ids, scale) {
    const isLarge = ids.some((id) => { const { w, h: high } = sizeOf(id); return w * (high || w) * scale * scale > MANY_PIXELS; });
    return { id: item.id, nodes: ids.join(','), scale: String(scale), ...(isLarge ? { format: 'jpg' } : {}) };
  }

  async function ask(ids, scale) {
    const { images } = await call('designs/images', questionFor(ids, scale));
    ids.forEach((id) => {
      keep(id, scale, images[id]);
      if (!images[id]) none.add(id);
    });
  }

  /** So long nobody asks again. The clock of this computer may be wrong. */
  const restOf = (until) => (until ? Math.min(Math.max(until - Date.now(), 10 * 1000), 10 * MINUTE_MS) : MINUTE_MS);

  /** Not now: until then nobody asks for it again, however often somebody moves the picture. key: a frame, or a frame and a scale. */
  function refuse(key, code, until) {
    refused.set(key, { code, until, end: performance.now() + restOf(until) });
  }

  /** Shows a picture as soon as the browser has it. Until then the one before stays. */
  function put(id, { src, scale }) {
    if (puts.has(src)) return puts.get(src).done;
    const next = h('img', { alt: core.title(item), draggable: 'false', referrerpolicy: 'no-referrer' });
    const one = { id };
    one.done = new Promise((resolve) => {
      const end = () => { puts.delete(src); resolve(); };
      next.onload = () => {
        loaded.add(src);
        lost = 0;
        const isSame = isOnStage(id);
        // somebody has gone on, or a better picture was faster
        if (!alive || (id !== current && (id || onStage)) || (isSame && onStage.scale > scale)) return end();
        const [before, top] = [image.naturalWidth, scrolled()];
        const { w } = sizeOf(id);
        image.replaceWith(next);
        image = next;
        onStage = { id, scale };
        view.density = w ? next.naturalWidth / w : scale;
        // a better picture of what is on the screen already: people stay where they are
        if (isSame && !view.mode) {
          view.zoom *= before / next.naturalWidth;
          draw();
        } else if (isSame && view.mode === 'width') refit(top);
        else place(isSame ? view.mode : fit);
        return end();
      };
      next.onerror = () => {
        pictures.set(id, have(id).filter((other) => other.src !== src));
        // An address may be too old, so Figma is asked for a new one. But when picture after picture does not come, the browser cannot reach them:
        // on computers without internet access another question would not help, and the next one neither
        if (scale) lost += 1;
        if (lost > 1) refuse(id, 'noDownload');
        end();
      };
      one.stop = () => { next.onload = next.onerror = null; next.removeAttribute('src'); end(); };
    });
    puts.set(src, one);
    if (/^https?:\/\//i.test(src || '')) next.src = src;
    else next.onerror();
    return one.done;
  }

  function clear() {
    const nothing = h('img', { alt: '', hidden: true });
    image.replaceWith(nothing);
    image = nothing;
    onStage = null;
    view.density = 0;
    draw();
  }

  /** Says that a picture is on its way, but only when people see that it is missing. */
  function tell(id, need) {
    if (!isOnStage(id)) say(t('loadingPicture'), 'picture');
    else if (view.density >= need * ENOUGH / BLURRED) quiet();
    else if (isFree()) say(t('loadingSharper'), 'picture');
  }

  /**
   * Figma needs up to ten seconds to draw a large picture for the first time, and sends it slowly. So the stage shows what is there already,
   * and a larger picture comes only when the window or the zoom shows more than this one has.
   */
  async function update() {
    const id = current;
    if (!alive || !id) return undefined;
    const isMine = () => alive && current === id;
    // the best one that the browser has already. If it is gone from there, the smallest one is the fastest
    const fast = [...have(id).filter((one) => loaded.has(one.src)).slice(-1), ...have(id).slice(0, 1), ...(id === item.node && item.thumb ? [{ src: item.thumb, scale: 0 }] : [])];
    for (const one of fast) {
      if (isOnStage(id)) break;
      await Promise.race([put(id, one), new Promise((resolve) => { setTimeout(resolve, SOON_MS); })]);
      if (!isMine()) return undefined;
    }
    const need = needed(id);
    const good = enough(id, need);
    if (good && isOnStage(id) && onStage.scale >= good.scale) {
      quiet();
      return prepare();
    }
    if (good) {
      tell(id, need);
      await put(id, good);
      // it is on the stage now, or the browser could not load it
      return isMine() ? update() : undefined;
    }
    // the small pictures of the list are on their way, and this one is large enough
    const isSmall = coming.get(id) >= need;
    if (isSmall && isOnStage(id)) return tell(id, need);
    if (none.has(id)) return isOnStage(id) ? quiet() : say(t('noPicture'), 'picture');
    // the one that the issue keeps may be older. The new one must not be less sharp
    const least = isOnStage(id) && !onStage.scale ? Math.max(need, view.density * 0.9) : need;
    // Figma answers when it has drawn all pictures of a question. So the one that somebody is waiting for goes alone, too
    const scale = isSmall ? coming.get(id) : SCALES.find((one) => one >= least) || MAX_SCALE;
    const name = id + ' ' + scale;
    const pause = [refused.get(id), refused.get(name)].find((one) => one && one.end > performance.now());
    if (pause) {
      if (isFree()) say(errorText(pause.code, pause.until), 'picture');
      // as the message says, the app goes on when Figma allows more questions. Not everybody asks in the same second
      clearTimeout(later);
      if (pause.until) later = setTimeout(update, pause.end - performance.now() + Math.random() * 5000);
      return undefined;
    }
    tell(id, need);
    if (asked.has(name)) return undefined;
    asked.add(name);
    try {
      await ask([id], scale);
    } catch (e) {
      const { code, until } = problemOf(e);
      refuse(name, code, until);
      if (isMine()) say(errorText(code, until), 'picture');
    } finally {
      asked.delete(name);
    }
    return isMine() ? update() : undefined;
  }

  /** Somebody goes through the frames. The next ones are asked for together, so that they are there when they are chosen. */
  async function prepare() {
    const at = frames.findIndex((one) => one.id === current) + 1;
    const next = frames.slice(at, at + AHEAD);
    const needOf = (one) => onScreen(zoomFor(fit, one.w, one.h, 1));
    const lacks = (one) => one.w > 0 && !none.has(one.id) && !enough(one.id, needOf(one));
    if (chosen < 2 || isPreparing || !next.length || !lacks(next[0])) return;
    const scaleOf = (one) => SCALES.find((scale) => scale >= needOf(one)) || MAX_SCALE;
    const scale = scaleOf(next[0]);
    if (scale > 1) return;
    isPreparing = true;
    try {
      const ids = next.filter((one) => lacks(one) && scaleOf(one) === scale).map((one) => one.id);
      await ask(ids, scale);
      // the browser gets the first one now
      const picture_ = have(ids[0]).slice(-1)[0];
      if (picture_ && alive) {
        const early = h('img', { alt: '', referrerpolicy: 'no-referrer' });
        early.onload = () => loaded.add(picture_.src);
        early.src = picture_.src;
      }
      isPreparing = false;
    } catch (e) {
      // enough for now: who chooses a frame asks for its picture, and learns the reason
    }
  }

  function show(id) {
    const isOther = id !== current;
    current = id;
    refused.clear();
    none.delete(id);
    setPages();
    say('');
    side.querySelectorAll('button').forEach((b) => b.setAttribute('aria-current', String(b.dataset.id === id)));
    if (isOther) {
      chosen += 1;
      // what is on its way for another frame would only keep this one waiting
      puts.forEach((one) => { if (one.id && one.id !== id) one.stop(); });
      // the picture of another frame must not look like the one of this frame. The browser may have dropped what it had
      const clean = () => { if (alive && current === id && onStage && onStage.id && !isOnStage(id)) clear(); };
      if (have(id).some((one) => loaded.has(one.src))) setTimeout(clean, HERE_MS);
      else clean();
      setPins([]);
    }
    if (withRemarks && more.remarks) loadRemarks();
    update();
  }

  async function loadFrames(cover) {
    const mine = knownOf(item);
    try {
      mine.list = mine.list || await call('designs/frames', { id: item.id });
    } catch (e) {
      const { code, until } = problemOf(e);
      if (!alive) return;
      if (!current) say(errorText(code, until));
      // as the message says, the app goes on when Figma allows more questions
      if (until) soon = setTimeout(() => loadFrames(cover), restOf(until) + Math.random() * 5000);
      return;
    }
    if (!alive) return;
    const answer = mine.list;
    frames = answer.frames;
    if (frames.length > 1) listFrames(answer.total);
    if (current) return;
    if (frames.length) {
      show(frames[0].id);
      return;
    }
    await cover;
    if (alive) say(onStage ? '' : t('noPicture'));
  }

  function listFrames(total) {
    let heading = null;
    side.hidden = false;
    side.replaceChildren(...frames.flatMap((f) => {
      const above = f.page && f.page !== heading ? [h('div', { class: 'fd-page fd-muted fd-cut' }, f.page)] : [];
      heading = f.page || heading;
      return above.concat(h('button', { type: 'button', 'data-id': f.id, title: f.name, 'aria-current': String(f.id === current), onclick: () => show(f.id) },
        h('span', { class: 'fd-frame-picture' }, h('span', { class: 'fd-picture fd-picture-wait' })), h('span', { class: 'fd-cut' }, f.name),
        f.status ? h('span', { class: 'fd-badge fd-badge-' + f.status }, t(f.status)) : null));
    }));
    if (total > frames.length) side.append(notice('info', t('framesMore', { n: frames.length, total })));
    frames.forEach(drawSmall);
    side.querySelectorAll('button').forEach((b) => sight.observe(b));
    // the first ones are always in sight
    frames.slice(0, 1).forEach((f) => seen.add(f.id));
    loadSmall();
  }

  /** The picture of a frame in the list, or the sign for none. The rows keep their height, so that nobody hits another frame while pictures come. */
  function drawSmall(frame) {
    const small = have(frame.id)[0];
    if (!small && !tried.has(frame.id)) return;
    const box = [...side.querySelectorAll('button')].find((b) => b.dataset.id === frame.id);
    const one = picture(small ? small.src : '', '');
    const img = one.querySelector('img');
    if (img) img.addEventListener('load', () => loaded.add(small.src));
    box.querySelector('.fd-frame-picture').replaceChildren(one);
  }

  /**
   * The next questions of the list, for so many rows each. A question has one scale for all its frames: the longer side of large ones gets about SMALL
   * pixels, also beside a very large one enough for the row, and small ones stay as large as in Figma.
   */
  function smallOnes(rows, most) {
    const side_ = (one) => Math.max(one.w, one.h) || 4 * SMALL;
    const isLarge = (one) => side_(one) > SMALL * ENOUGH;
    const large = rows.filter(isLarge).slice(0, most);
    const sides = large.map(side_).sort((a, b) => a - b);
    const scale = Math.min(Math.max(SMALL / sides[sides.length >> 1], ROW / sides[0]), HUGE / sides[sides.length - 1]);
    return [{ list: large, scale: Math.max(Math.round(100 * scale) / 100, 0.05) }, { list: rows.filter((one) => !isLarge(one)).slice(0, most), scale: 1 }]
      .filter((part) => part.list.length);
  }

  function loadSoon(ms) {
    clearTimeout(soon);
    soon = setTimeout(loadSmall, ms);
  }

  /** Small pictures for the part of the list that people see. Figma allows only a few of these questions a minute. */
  async function loadSmall() {
    const lacks = (one) => !have(one.id).length && !tried.has(one.id);
    const first = frames.findIndex((one) => seen.has(one.id) && lacks(one));
    if (!alive || isListing || first < 0) return;
    const began = performance.now();
    while (listed.length && began - listed[0] >= MINUTE_MS) listed.shift();
    if (listed.length >= LIST_MINUTE) {
      loadSoon(listed[0] + MINUTE_MS - began);
      return;
    }
    isListing = true;
    let isTired = false;
    const parts = smallOnes(frames.slice(first).filter(lacks), isQuick ? 2 * BATCH : BATCH);
    parts.forEach(({ list, scale }) => {
      listed.push(began);
      // for people who only read the issue, the app asks Figma first which frames the link shows. That counts, too
      if (item.node && !more.remarks) listed.push(began);
      list.forEach((one) => { tried.add(one.id); coming.set(one.id, scale); });
    });
    // YouTrack sends two requests of a widget at a time. The one for the frame on the stage goes first, see update
    await null;
    await Promise.all(parts.map(async ({ list, scale }) => {
      try {
        await ask(list.map((one) => one.id), scale);
      } catch (e) {
        // the names are enough to choose a frame
        isTired = true;
      }
      list.forEach((one) => coming.delete(one.id));
      if (!alive) return;
      list.forEach(drawSmall);
      if (list.some((one) => one.id === current)) update();
    }));
    isQuick = performance.now() - began < QUICK_MS;
    // after an error nobody asks again until somebody opens the design the next time
    isListing = isTired;
    if (isTired) {
      frames.forEach((one) => tried.add(one.id));
      frames.forEach(drawSmall);
    }
    loadSoon(REST_MS);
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
      let cover = null;
      if (item.node && item.type !== 'CANVAS') show(item.node);
      else if (item.thumb) cover = put('', { src: item.thumb, scale: 0 });
      if (!item.node || CONTAINERS.includes(item.type)) loadFrames(cover);
    },
    destroy() {
      alive = false;
      clearTimeout(later);
      clearTimeout(soon);
      resized.disconnect();
      sight.disconnect();
      document.removeEventListener('keydown', onEscape);
    }
  };
}
