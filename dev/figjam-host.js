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
 * Development only: a small FigJam and Figma design editor that runs the built plugin (dist-figjam-plugin/) next to a drawn board,
 * with a stand-in for YouTrack (rest.js) behind fetch(). It has the rules of the real editors that matter:
 * unknown members fail, nodes that are gone fail, the selection is a frozen copy, coordinates in a section are local, nothing finds a
 * node by its ID at once, fonts must be loaded, each letter has its own style and a new text gets the style of the first letter,
 * shapes start as an ellipse and do not grow with their text, stickies cannot be resized, stickies, shapes and connectors are made
 * only in FigJam, a straight connector holds only at the center. Stamps go away with what they stick to, which is the worst that
 * Figma could do.
 *
 * Query: editor (figjam or figma), board (nodes as JSON, see build), own (client storage as JSON), select (ids selected at the start),
 * command, file (its name), key (file key, '' as in a public plugin), lang, dark, width (of the window), slow (ms that messages of the
 * page need), readonly, nostorage. Tests can change world.slow, and with world.refuse they name a member that Figma does not let anybody set.
 */
import { createRest } from './rest.js';

const query = new URLSearchParams(location.search);
const FIGJAM = query.get('editor') !== 'figma';
const world = (window.world = { rest: createRest(), own: JSON.parse(query.get('own') || '{}'), name: query.get('file') || 'Sprint planning', opened: [], shown: [], undo: 0, touched: {},
  slow: Number(query.get('slow')), refuse: '' });
const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const all = {};
const listeners = {};
let next = 100;

/** Runs once, soon: Figma merges events, too. */
const planned = {};
function later(name, run) {
  if (planned[name]) return;
  planned[name] = setTimeout(() => { planned[name] = 0; run(); }, 0);
}

/** Every change of the file comes along here. */
function touch(id) {
  need(!query.has('readonly'), 'You cannot edit this file');
  need(!all[id] || !all[id].s.fixed, 'Nobody can change a layer of an instance');
  world.touched[id] = (world.touched[id] || 0) + 1;
  later('draw', drawBoard);
}

const need = (good, what) => { if (!good) throw new Error(what); };

/** s: the state of the node behind an object, so that changes are seen and nodes that are gone refuse everything. */
function strict(target, name, s) {
  const check = (o, key) => {
    need(key in o, `${name}.${String(key)} is not in the Plugin API`);
    need(!s || !s.removed || key === 'id' || key === 'removed', `${name}.${String(key)}: the node does not exist`);
  };
  return new Proxy(target, {
    get(o, key) {
      if (typeof key === 'symbol' || key === 'then' || key === 'toJSON') return undefined;
      check(o, key);
      return o[key];
    },
    set(o, key, value) {
      check(o, key);
      // people who cannot edit the file can still select
      if (s && s.type !== 'PAGE') touch(s.id);
      need(key !== world.refuse, 'Refused: ' + String(key));
      o[key] = value;
      return true;
    }
  });
}

const join = (...parts) => parts.reduce((o, part) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(part)), {});

/** Members that are only kept, after a check: { name: [first value, check] }. */
function kept(s, names) {
  const o = {};
  Object.entries(names).forEach(([name, [first, check]]) => {
    if (s[name] === undefined) s[name] = first;
    Object.defineProperty(o, name, { enumerable: true, configurable: true, get: () => s[name], set: (value) => { check(value); s[name] = value; } });
  });
  return o;
}

const oneOf = (...list) => (value) => need(list.includes(value), `${value} is none of ${list}`);
const isNumber = (value) => need(typeof value === 'number' && Number.isFinite(value), 'Expected a number, got ' + value);
const isString = (value) => need(typeof value === 'string', 'Expected a string, got ' + value);
const isColor = (color) => Object.keys(color).join() === 'r,g,b' && Object.values(color).every((c) => c >= 0 && c <= 1);
const isPaints = (value) => need(Array.isArray(value) && value.every((p) => p.type === 'SOLID' && isColor(p.color)), 'Wrong paint ' + JSON.stringify(value));

// ------------------------------------------------------------------ texts

const STYLES = ['Thin', 'Extra Light', 'Light', 'Regular', 'Medium', 'Semi Bold', 'Bold', 'Extra Bold', 'Black'];
const fontKey = (font) => font.family + ' ' + font.style;
const mixed = Symbol('figma.mixed');
const loaded = new Set();
const isLoaded = (font) => need(loaded.has(fontKey(font)), `Cannot use the font "${fontKey(font)}" before figma.loadFontAsync`);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const lettersOf = (s) => (s.letters.length ? s.letters : [s.first]);
/** Most changes of a text need the fonts that it has now. */
const needFonts = (list) => list.forEach((letter) => isLoaded(letter.font));

/** letters: the style of each letter; first: the style of an empty text. */
function textPart(s, style, size) {
  const dark = [{ type: 'SOLID', color: { r: 0.12, g: 0.12, b: 0.12 } }];
  Object.assign(s, { characters: '', letters: [], first: { font: { family: 'Inter', style }, size, fills: dark, decoration: 'NONE', link: null } });
  const range = (start, end) => {
    need(start >= 0 && end > start && end <= s.characters.length, `Range ${start}-${end} is not in a text of ${s.characters.length}`);
    return s.letters.slice(start, end);
  };
  const get = (list, name) => (list.every((letter) => same(letter[name], list[0][name])) ? clone(list[0][name]) : mixed);
  const set = (list, name, value) => list.forEach((letter) => { letter[name] = clone(value); });
  const part = {
    get characters() { return s.characters; },
    set characters(value) {
      isString(value);
      needFonts(lettersOf(s));
      s.first = clone(lettersOf(s)[0]);
      write(s, value);
    }
  };
  const members = {
    font: ['FontName', isLoaded], size: ['FontSize', isNumber], fills: ['Fills', isPaints], decoration: ['TextDecoration', oneOf('NONE', 'UNDERLINE', 'STRIKETHROUGH')],
    link: ['Hyperlink', (value) => need(value === null || (value.type === 'URL' && new URL(value.value)), 'Wrong hyperlink')]
  };
  Object.entries(members).forEach(([name, [label, check]]) => {
    Object.defineProperty(part, label[0].toLowerCase() + label.slice(1), { enumerable: true, configurable: true, get: () => get(lettersOf(s), name), set: (value) => {
      check(value);
      if (name !== 'font' && name !== 'fills') needFonts(lettersOf(s));
      set([s.first, ...s.letters], name, value);
    } });
    part['getRange' + label] = (start, end) => get(range(start, end), name);
    part['setRange' + label] = (start, end, value) => {
      check(value);
      if (name !== 'font') needFonts(range(start, end));
      touch(s.id);
      set(range(start, end), name, value);
    };
  });
  /** Pieces of the text that look the same in these fields, such as 'hyperlink'. */
  part.getStyledTextSegments = (fields) => {
    const names = fields.map((field) => Object.keys(members).find((name) => members[name][0] === field[0].toUpperCase() + field.slice(1)));
    need(names.every(Boolean), 'No such field in ' + fields);
    const pieces = [];
    s.letters.forEach((letter, i) => {
      const isNew = !i || !names.every((name) => same(letter[name], s.letters[i - 1][name]));
      if (isNew) pieces.push({ characters: '', start: i, ...Object.fromEntries(names.map((name, n) => [fields[n], clone(letter[name])])) });
      const piece = pieces[pieces.length - 1];
      Object.assign(piece, { characters: piece.characters + s.characters[i], end: i + 1 });
    });
    return pieces;
  };
  return join(part, kept(s, { paragraphSpacing: [0, (value) => { isNumber(value); needFonts(lettersOf(s)); }] }));
}

function write(s, text) {
  s.characters = text;
  s.letters = Array.from({ length: text.length }, () => clone(s.first));
}

const css = (list) => (list.length ? `rgb(${['r', 'g', 'b'].map((c) => Math.round(list[0].color[c] * 255)).join(' ')})` : 'transparent');
const LINES = { NONE: 'none', UNDERLINE: 'underline', STRIKETHROUGH: 'line-through' };

/** A text as elements, one paragraph for each line. */
function drawText(s) {
  const el = document.createElement('div');
  el.className = 'text';
  let at = 0;
  s.characters.split('\n').forEach((line, i) => {
    const p = document.createElement('div');
    if (i) p.style.marginTop = s.paragraphSpacing + 'px';
    for (let from = 0; from < line.length;) {
      const letter = s.letters[at + from];
      let to = from + 1;
      while (to < line.length && same(s.letters[at + to], letter)) to += 1;
      const span = document.createElement('span');
      const fontWeight = 100 * (STYLES.indexOf(letter.font.style) + 1);
      Object.assign(span.style, { fontSize: letter.size + 'px', fontWeight, color: css(letter.fills), textDecoration: LINES[letter.decoration] });
      span.textContent = line.slice(from, to);
      p.append(span);
      from = to;
    }
    if (!line) p.textContent = '\u200b';
    at += line.length + 1;
    el.append(p);
  });
  return el;
}

/** width: null for a text that is as wide as its longest line. */
function measure(s, width) {
  const el = drawText(s);
  Object.assign(el.style, { position: 'absolute', visibility: 'hidden', width: width === null ? 'max-content' : width + 'px' });
  document.body.append(el);
  const box = el.getBoundingClientRect();
  el.remove();
  return box;
}

// ------------------------------------------------------------------ where nodes are

const state = (node) => all[node.id].s;
const isAuto = (s) => s.type === 'FRAME' && s.layoutMode !== 'NONE';
const pageOf = (s) => (s.type === 'PAGE' ? s : pageOf(s.parent));
const open = (s) => {
  need(s.type !== 'PAGE' || s.loaded, 'Cannot access children on a page that has not been explicitly loaded');
  return s;
};
const inside = (s) => s.children.flatMap((child) => [child, ...inside(child)]);
const stacked = (s, list) => list.reduce((sum, child) => sum + heightOf(child) + s.itemSpacing, 0);

function widthOf(s) {
  if (s.type === 'TEXT' && s.fill) return widthOf(s.parent) - s.parent.paddingLeft - s.parent.paddingRight;
  if (s.type === 'TEXT' && s.textAutoResize === 'WIDTH_AND_HEIGHT') return measure(s, null).width;
  if (isAuto(s) && s.counterAxisSizingMode === 'AUTO') return Math.max(1, ...s.children.map(widthOf)) + s.paddingLeft + s.paddingRight;
  return s.width;
}

function heightOf(s) {
  if (s.type === 'TEXT' && s.textAutoResize !== 'NONE') return measure(s, widthOf(s) + 0.01).height;
  if (isAuto(s) && s.primaryAxisSizingMode === 'AUTO') return s.paddingTop + stacked(s, s.children) - s.itemSpacing + s.paddingBottom;
  return s.height;
}

/** In the parent. */
function placeOf(s) {
  if (!isAuto(s.parent)) return { x: s.x, y: s.y };
  return { x: s.parent.paddingLeft, y: s.parent.paddingTop + stacked(s.parent, s.parent.children.slice(0, s.parent.children.indexOf(s))) };
}

/** On the page. */
function boxOf(s) {
  const { x, y } = placeOf(s);
  const up = s.parent.type === 'PAGE' ? { x: 0, y: 0 } : boxOf(s.parent);
  return { x: x + up.x, y: y + up.y, width: widthOf(s), height: heightOf(s) };
}

function put(parent, s, index = parent.children.length) {
  if (s.parent) s.parent.children.splice(s.parent.children.indexOf(s), 1);
  s.parent = parent;
  parent.children.splice(index, 0, s);
}

function select(where, nodes) {
  where.selection = nodes;
  later('selection', () => (listeners.selectionchange || []).forEach((run) => run()));
  later('draw', drawBoard);
}

const NOWHERE = { position: { x: 0, y: 0 } };
const ENDS = ['connectorStart', 'connectorEnd'];

function takeAway(s) {
  const gone = [s, ...inside(s)];
  const where = pageOf(s);
  gone.forEach((one) => { one.removed = true; delete all[one.id]; });
  s.parent.children.splice(s.parent.children.indexOf(s), 1);
  const others = Object.values(all).map((one) => one.s);
  others.filter((one) => one.type === 'CONNECTOR').forEach((one) => ENDS.forEach((end) => { if (gone.some((node) => node.id === one[end].endpointNodeId)) one[end] = NOWHERE; }));
  others.filter((one) => one.type === 'STAMP' && gone.includes(one.stuckTo)).forEach(takeAway);
  if (where.selection.some((one) => one.removed)) select(where, where.selection.filter((one) => !one.removed));
}

// ------------------------------------------------------------------ nodes

const nodes = (list) => Object.freeze(list.map((s) => all[s.id].node));
const others = (type, fits) => nodes(Object.values(all).map((one) => one.s).filter((s) => s.type === type && fits(s)));

const common = (s) => join(kept(s, { name: ['', isString], visible: [true, () => {}] }), {
  get id() { return s.id; },
  get type() { return s.type; },
  get parent() { return s.parent && all[s.parent.id].node; },
  get removed() { return !!s.removed; },
  get x() { return placeOf(s).x; },
  set x(value) { isNumber(value); if (!isAuto(s.parent)) s.x = value; },
  get y() { return placeOf(s).y; },
  set y(value) { isNumber(value); if (!isAuto(s.parent)) s.y = value; },
  get width() { return widthOf(s); },
  get height() { return heightOf(s); },
  get absoluteBoundingBox() { return s.visible ? boxOf(s) : null; },
  get attachedConnectors() { return others('CONNECTOR', (one) => ENDS.some((end) => one[end].endpointNodeId === s.id)); },
  get stuckNodes() {
    need(FIGJAM, 'stuckNodes is only available in FigJam');
    return others('STAMP', (one) => one.stuckTo === s);
  },
  getPluginData: (key) => s.data[key] || '',
  setPluginData: (key, value) => {
    isString(value);
    touch(s.id);
    s.data[key] = value;
  },
  setRelaunchData: (value) => {
    need(Object.keys(value).every((command) => manifest.relaunchButtons.some((one) => one.command === command)), 'No such command');
    Object.values(value).forEach(isString);
    touch(s.id);
    s.relaunch = clone(value);
  },
  remove: () => {
    touch(s.id);
    takeAway(s);
  }
});

/** What is in a node. A page has to be loaded before: that is done by opening it, or by asking for one of its nodes. */
const parent = (s) => ({
  get children() { return nodes(open(s).children); },
  appendChild: (node) => {
    touch(s.id);
    put(open(s), state(node));
  },
  insertChild: (index, node) => {
    need(index >= 0 && index <= open(s).children.length, 'No place ' + index);
    touch(s.id);
    put(s, state(node), index);
  },
  findAllWithCriteria: ({ types, pluginData, ...unknown }) => {
    need(open(s) && !Object.keys(unknown).length, 'Unknown criteria');
    return nodes(inside(s).filter((one) => (!types || types.includes(one.type)) && (!pluginData || pluginData.keys.some((key) => one.data[key]))));
  }
});

const resizable = (s) => ({
  resize: (width, height) => {
    [width, height].forEach((value) => { isNumber(value); need(value >= 0.01, 'too small'); });
    touch(s.id);
    // a size that somebody gives is fixed
    Object.assign(s, { width, height }, isAuto(s) ? { primaryAxisSizingMode: 'FIXED', counterAxisSizingMode: 'FIXED' } : s.type === 'TEXT' ? { textAutoResize: 'NONE' } : {});
  }
});

const painted = (s) => kept(s, { fills: [[], isPaints], strokes: [[], isPaints], strokeWeight: [1, isNumber] });

/** The text of a sticky or a shape. */
function sublayer(s) {
  const text = strict(textPart(s, 'Medium', 16), s.type + '.text', s);
  return { get text() { return text; } };
}

const TYPES = {
  PAGE: (s) => join(parent(s), {
    get id() { return s.id; },
    get type() { return s.type; },
    get name() { return s.name; },
    get parent() { return root; },
    get selection() { return nodes(s.selection); },
    set selection(list) {
      need(Array.isArray(list) && list.every((node) => pageOf(state(node)) === s), 'Only nodes of this page can be selected');
      select(s, list.map(state));
    }
  }),
  SECTION: (s) => join(common(s), parent(s), painted(s), resizable(s)),
  STICKY: (s) => join(common(s), sublayer(s)),
  SHAPE_WITH_TEXT: (s) => join(common(s), painted(s), resizable(s), sublayer(s), kept(s, { shapeType: ['ELLIPSE', oneOf('SQUARE', 'ELLIPSE', 'ROUNDED_RECTANGLE')] })),
  FRAME: (s) => {
    const size = [0, isNumber];
    const mode = ['FIXED', oneOf('AUTO', 'FIXED')];
    s.layoutMode = 'NONE';
    return join(common(s), parent(s), painted(s), resizable(s), kept(s, { primaryAxisSizingMode: mode, counterAxisSizingMode: mode, cornerRadius: size, itemSpacing: size }),
      kept(s, { paddingTop: size, paddingRight: size, paddingBottom: size, paddingLeft: size }), {
        get layoutMode() { return s.layoutMode; },
        set layoutMode(value) {
          oneOf('VERTICAL')(value);
          // from now on the frame hugs what is in it
          Object.assign(s, { layoutMode: value, primaryAxisSizingMode: 'AUTO', counterAxisSizingMode: 'AUTO' });
        }
      });
  },
  TEXT: (s) => join(common(s), textPart(s, 'Regular', 12), resizable(s), kept(s, { textAutoResize: ['WIDTH_AND_HEIGHT', (value) => {
    oneOf('NONE', 'HEIGHT', 'WIDTH_AND_HEIGHT')(value);
    needFonts(lettersOf(s));
  }] }), {
    get layoutSizingHorizontal() { return s.fill ? 'FILL' : 'FIXED'; },
    set layoutSizingHorizontal(value) {
      need(value === 'FILL' && isAuto(s.parent), 'FILL can only be set on children of auto-layout frames');
      s.fill = true;
    }
  }),
  CONNECTOR: (s) => {
    const isEnd = (value) => {
      need(all[value.endpointNodeId], 'No node ' + value.endpointNodeId);
      oneOf('NONE', 'CENTER', ...(s.connectorLineType === 'STRAIGHT' ? [] : ['AUTO', 'TOP', 'LEFT', 'BOTTOM', 'RIGHT']))(value.magnet);
    };
    return join(common(s), kept(s, { connectorLineType: ['ELBOWED', oneOf('ELBOWED', 'STRAIGHT', 'CURVED')], connectorStart: [NOWHERE, isEnd], connectorEnd: [NOWHERE, isEnd] }));
  },
  STAMP: (s) => join(common(s), { get stuckTo() { return s.stuckTo && all[s.stuckTo.id].node; }, set stuckTo(node) { s.stuckTo = node && state(node); } })
};
const SIZES = { STICKY: [240, 240], SHAPE_WITH_TEXT: [208, 208], STAMP: [40, 40], TEXT: [0, 0] };

function make(type, where, more = {}) {
  const [width, height] = SIZES[type] || [100, 100];
  const s = { id: '9:' + (next += 1), type, x: 0, y: 0, width, height, data: {}, relaunch: {}, children: [], selection: [], ...more };
  all[s.id] = { s, node: strict(TYPES[type](s), type, s) };
  if (where) put(where, s);
  return all[s.id].node;
}

const pages = ['Page 1', 'Page 2'].map((name, i) => state(make('PAGE', null, { id: `0:${i + 1}`, name })));
const root = strict({ get name() { return world.name; }, type: 'DOCUMENT', get children() { return nodes(pages); } }, 'root');
let page = pages[0];
page.loaded = true;

const CARD = { width: 320, height: 100, shapeType: 'ROUNDED_RECTANGLE', strokes: [{ type: 'SOLID', color: { r: 0.7, g: 0.7, b: 0.7 } }] };
const CARD_FRAME = { layoutMode: 'VERTICAL', primaryAxisSizingMode: 'AUTO', paddingLeft: 16, paddingRight: 16, paddingTop: 16, paddingBottom: 16 };

/**
 * The nodes that a test wants: { type, id, x, y, width, height, … }. type CARD: a card in the way of this editor. text: what is written on it; card: its
 * plugin data, as an object or as a text; layers: what is in it; from, to, line: ends and kind of a connector; on: what a stamp sticks to; fixed: nobody can
 * change it.
 */
function build(list, where) {
  list.forEach(({ type, text, card, layers, from, to, line, on, ...more }) => {
    const isCard = type === 'CARD';
    const s = state(make(isCard ? (FIGJAM ? 'SHAPE_WITH_TEXT' : 'FRAME') : type, where, { ...(isCard ? CARD : {}), ...more }));
    if (isCard && !FIGJAM) Object.assign(s, CARD_FRAME);
    if (card) s.data.card = typeof card === 'string' ? card : JSON.stringify(card);
    if (text) write(s, text);
    if (from) {
      // a straight one is held where people have dropped it, not by a magnet
      const [start, end] = line === 'STRAIGHT' ? [{ position: { x: 8, y: 8 } }, { position: { x: 8, y: 8 } }] : [{ magnet: 'RIGHT' }, { magnet: 'AUTO' }];
      Object.assign(s, { connectorLineType: line || 'ELBOWED', connectorStart: { endpointNodeId: from, ...start }, connectorEnd: { endpointNodeId: to, ...end } });
    }
    if (on) s.stuckTo = all[on].s;
    build(layers || [], s);
  });
}

// ------------------------------------------------------------------ the board that people see

const board = document.getElementById('board');
const view = { x: 0, y: 0, zoom: 1 };
const px = (values) => Object.fromEntries(Object.entries(values).map(([name, value]) => [name, value + 'px']));

function drawNode(s) {
  if (!s.visible) return [];
  const el = document.createElement('div');
  const { x, y, width, height } = boxOf(s);
  el.className = ['node', s.type, s.shapeType, page.selection.includes(s) ? 'selected' : ''].join(' ');
  Object.assign(el.style, px({ left: x, top: y, width, height }));
  if (s.strokes) Object.assign(el.style, { background: css(s.fills), border: `${s.strokes.length ? s.strokeWeight : 0}px solid ${css(s.strokes)}` });
  if (s.type === 'SECTION') el.append(s.name);
  if (s.characters !== undefined) el.append(drawText(s));
  return [el, ...s.children.flatMap(drawNode)];
}

/** From the edge of one node to the edge of the other. */
function drawLine(s) {
  const [a, b] = ENDS.map((end) => all[s[end].endpointNodeId] && boxOf(all[s[end].endpointNodeId].s));
  if (!a || !b) return [];
  const [dx, dy] = [b.x + b.width / 2 - a.x - a.width / 2, b.y + b.height / 2 - a.y - a.height / 2];
  const edge = (box, sign) => {
    const part = Math.min(box.width / 2 / Math.abs(dx || 1e-9), box.height / 2 / Math.abs(dy || 1e-9), 1) * sign;
    return { x: box.x + box.width / 2 + dx * part, y: box.y + box.height / 2 + dy * part };
  };
  const [p, q] = [edge(a, 1), edge(b, -1)];
  const el = document.createElement('div');
  el.className = 'line';
  Object.assign(el.style, px({ left: p.x, top: p.y, width: Math.hypot(q.x - p.x, q.y - p.y) }), { transform: `rotate(${Math.atan2(q.y - p.y, q.x - p.x)}rad)` });
  return [el];
}

function drawBoard() {
  const canvas = board.firstElementChild;
  canvas.style.transform = `translate(${board.clientWidth / 2 - view.x * view.zoom}px, ${board.clientHeight / 2 - view.y * view.zoom}px) scale(${view.zoom})`;
  canvas.replaceChildren(...page.children.flatMap(drawNode), ...page.children.filter((s) => s.type === 'CONNECTOR').flatMap(drawLine));
}

const viewport = strict({
  get center() { return { x: view.x, y: view.y }; },
  get zoom() { return view.zoom; },
  set zoom(value) { isNumber(value); view.zoom = value; drawBoard(); },
  get bounds() {
    const [width, height] = [board.clientWidth / view.zoom, board.clientHeight / view.zoom];
    return { x: view.x - width / 2, y: view.y - height / 2, width, height };
  },
  scrollAndZoomIntoView: (list) => {
    const boxes = list.map((node) => boxOf(state(node)));
    const [left, top] = [Math.min(...boxes.map((b) => b.x)), Math.min(...boxes.map((b) => b.y))];
    const [right, bottom] = [Math.max(...boxes.map((b) => b.x + b.width)), Math.max(...boxes.map((b) => b.y + b.height))];
    const zoom = Math.min(board.clientWidth / (right - left + 60), board.clientHeight / (bottom - top + 60));
    Object.assign(view, { x: (left + right) / 2, y: (top + bottom) / 2, zoom });
    world.shown.push(list.map((node) => node.id));
    drawBoard();
  }
}, 'figma.viewport');

// ------------------------------------------------------------------ the plugin

const DESIGN = { bg: '#fff', 'bg-secondary': '#f5f5f5', 'bg-hover': '#f5f5f5', 'bg-brand': '#0d99ff', text: '#000000e5', 'text-secondary': '#00000080',
  'text-onbrand': '#fff', 'text-brand': '#007be5', 'text-danger': '#dc3412', border: '#e6e6e6', 'border-selected': '#0d99ff', 'bg-danger-tertiary': '#ffe2e0', 'border-danger-strong': '#dc3412' };
// FigJam has no dark mode, and purple where Figma design is blue
const JAM = { ...DESIGN, 'bg-brand': '#8638e5', 'text-brand': '#8638e5', 'border-selected': '#8638e5' };
const DARK = { bg: '#2c2c2c', 'bg-secondary': '#383838', 'bg-hover': '#383838', 'bg-brand': '#0c8ce9', text: '#fff', 'text-secondary': '#ffffffb2',
  'text-onbrand': '#fff', 'text-brand': '#7cc4f8', 'text-danger': '#fca397', border: '#444', 'border-selected': '#0c8ce9' };

let frame;
let waiting = [];
const tell = (pluginMessage) => frame.contentWindow.postMessage({ pluginMessage }, '*');
const ui = strict({
  onmessage: undefined,
  // messages wait until the page of the plugin has loaded, as in Figma
  postMessage: (message) => { if (waiting) waiting.push(clone(message)); else tell(clone(message)); }
}, 'figma.ui');

function showUI(html, { width, height, themeColors }) {
  const colors = Object.entries(!themeColors ? {} : query.has('dark') ? DARK : FIGJAM ? JAM : DESIGN).map(([name, value]) => `--figma-color-${name}:${value}`).join(';');
  // with ?real the requests go to a real YouTrack
  const before = `Object.defineProperty(navigator, 'language', { value: '${query.get('lang') || 'en'}' });
    if (${!query.has('real')}) window.fetch = async (address, init) => {
      // a browser sends nothing when a header has a letter that it cannot have
      new Headers(init.headers);
      const { status, text } = await parent.world.rest.fetch(address, init);
      return { status, text: () => Promise.resolve(text) };
    };`;
  frame = document.createElement('iframe');
  Object.assign(frame.style, px({ width: query.get('width') || width, height }));
  frame.srcdoc = html.replace('<head>', `<head><style id="figma-style">:root{${colors}}</style><script>${before}</` + 'script>');
  frame.addEventListener('load', () => { waiting.forEach(tell); waiting = null; });
  document.getElementById('window').append(frame);
}

const stored = (run) => async (...args) => { need(!query.has('nostorage'), 'No storage'); return run(...args); };
const create = (type, jam) => () => {
  need(FIGJAM || !jam, `${type} can only be created in FigJam`);
  touch('new');
  return make(type, page);
};
const figma = strict({
  editorType: FIGJAM ? 'figjam' : 'figma',
  command: query.get('command') || undefined,
  fileKey: query.has('key') ? query.get('key') || undefined : 'ShopAppKey0000000000001',
  mixed, root, ui, viewport, showUI,
  get currentPage() { return all[page.id].node; },
  set currentPage(value) { throw new Error('documentAccess: dynamic-page'); },
  getNodeById: () => { throw new Error('documentAccess: dynamic-page'); },
  getNodeByIdAsync: async (id) => {
    isString(id);
    if (!all[id]) return null;
    pageOf(all[id].s).loaded = true;
    return all[id].node;
  },
  loadFontAsync: async (font) => {
    need(font.family === 'Inter' && STYLES.includes(font.style), `There is no font "${fontKey(font)}"`);
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    loaded.add(fontKey(font));
  },
  createText: create('TEXT'), createFrame: create('FRAME'),
  createShapeWithText: create('SHAPE_WITH_TEXT', true), createSticky: create('STICKY', true), createConnector: create('CONNECTOR', true),
  clientStorage: strict({
    getAsync: stored((key) => clone(world.own[key])),
    setAsync: stored((key, value) => { world.own[key] = clone(value); }),
    deleteAsync: stored((key) => { delete world.own[key]; })
  }, 'figma.clientStorage'),
  commitUndo: () => { world.undo += 1; },
  openExternal: (url) => { isString(url); world.opened.push(url); },
  on: (type, run) => { oneOf('selectionchange', 'currentpagechange')(type); (listeners[type] = listeners[type] || []).push(run); }
}, 'figma');

// ------------------------------------------------------------------ for the tests

/** Each line of a text, with the style of its first and its last letter. */
function linesOf(s) {
  let at = 0;
  return s.characters.split('\n').map((text) => {
    const from = at;
    at += text.length + 1;
    return { text, first: s.letters[from], last: s.letters[at - 2] };
  });
}

function parsed(text) {
  try {
    return JSON.parse(text);
  } catch (e) {
    return null;
  }
}

/** Everything about a node that a test can ask for; null when it is gone. textHeight: what a text needs between paddings of 16 px. */
world.node = (id) => {
  if (!all[id]) return null;
  const { s } = all[id];
  const { type, name, fills, strokes, shapeType, relaunch, connectorStart, connectorEnd } = s;
  const texts = s.characters === undefined ? s.children.filter((child) => child.type === 'TEXT') : [s];
  return { id, type, name, fills, strokes, shapeType, relaunch, connectorStart, connectorEnd, on: s.stuckTo && s.stuckTo.id, parent: s.parent.id, place: placeOf(s), box: boxOf(s),
    data: parsed(s.data.card), lines: texts.flatMap(linesOf), textHeight: texts[0] === s ? measure(s, widthOf(s) - 32).height : 0 };
};
world.zoom = () => view.zoom;
world.cards = () => inside(page).filter((s) => s.data.card).map((s) => s.id);
world.children = (id) => all[id].s.children.map((s) => s.id);
world.selected = () => page.selection.map((s) => s.id);
/** Everything that others get with the file. */
world.file = () => JSON.stringify([root.name, ...Object.values(all).map(({ s }) => ({ ...s, parent: 0, children: 0, selection: 0, stuckTo: 0 }))]);

// what people do on the board
const people = (act) => (...args) => { act(...args); drawBoard(); };
world.select = people((ids) => select(page, ids.map((id) => all[id].s)));
world.type = people((id, text) => write(all[id].s, text));
world.remove = people((id) => takeAway(all[id].s));
/** Gives words of a card a link, as people do when they select them; null takes it away. */
world.relink = people((id, words, value) => [all[id].s, ...inside(all[id].s)].filter((s) => (s.characters || '').includes(words)).forEach((s) => {
  const at = s.characters.indexOf(words);
  s.letters.slice(at, at + words.length).forEach((letter) => { letter.link = value && { type: 'URL', value }; });
}));
world.goTo = people((id) => { page = all[id].s; page.loaded = true; listeners.currentpagechange.forEach((run) => run()); });

window.addEventListener('message', async ({ data, source }) => {
  if (!frame || source !== frame.contentWindow) return;
  if (world.slow) await new Promise((resolve) => { setTimeout(resolve, world.slow); });
  figma.ui.onmessage(data.pluginMessage);
});

document.body.className = (FIGJAM ? 'figjam' : 'figma') + (query.has('dark') ? ' dark' : '');
const [manifest, html, code] = await Promise.all(['manifest.json', 'ui.html', 'code.js'].map(async (name) => {
  const text = await (await fetch('/dist-figjam-plugin/' + name)).text();
  return name.endsWith('.json') ? JSON.parse(text) : text;
}));
build(JSON.parse(query.get('board') || '[]'), page);
if (query.has('select')) world.select(query.get('select').split(','));
drawBoard();
// what the sandbox of a plugin does not have
const hidden = ['window', 'document', 'self', 'globalThis', 'parent', 'top', 'fetch', 'XMLHttpRequest', 'localStorage', 'navigator', 'location', 'URL', 'URLSearchParams',
  'setTimeout', 'setInterval'];
new Function('figma', '__html__', ...hidden, code)(figma, html);
