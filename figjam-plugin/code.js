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
 * Issue Cards for YouTrack – the part of the plugin that sees the board. ui.js asks YouTrack and decides what a card says, this
 * part draws it.
 *
 * Kept in the file, in the plugin data of each card: the address of YouTrack, the ID, and what was drawn last with its links. Everybody who
 * can edit the file can write anything there, so ui.js checks it and sends no request to an address that comes from it.
 * Kept for the person (client storage): account, the YouTrack that they have connected, with their token. The token never gets
 * into the file.
 *
 * A card, as ui.js sends it: { base, kind: 'issue' | 'project', id, url, label, color, title, resolved, about }.
 */
const WIDTH = 320;
const MIN_WIDTH = 240;
const GAP = 24;
const PADDING = 16;
const LINE_GAP = 6;
const MEDIUM = { family: 'Inter', style: 'Medium' };
const BOLD = { family: 'Inter', style: 'Bold' };
const DARK = '#1e1e1e';
const QUIET = '#595959';
const GREY = '#b3b3b3';

// ------------------------------------------------------------------ what is on the page

/** What the plugin has written into a card; null for everything else. */
function read(node) {
  if (node.type !== 'SHAPE_WITH_TEXT' && node.type !== 'FRAME') return null;
  try {
    const { base, kind, id, drawn, links } = JSON.parse(node.getPluginData('card'));
    const good = [base, kind, id].every((value) => typeof value === 'string' && value && value.length <= 1000);
    return good ? { node: node.id, base, kind, id, drawn, links } : null;
  } catch (e) {
    return null;
  }
}

/** The text of a note; null for everything that is none. */
function textOf(node) {
  if (read(node)) return null;
  if (node.type === 'STICKY' || node.type === 'SHAPE_WITH_TEXT') return node.text.characters;
  // a text in a frame belongs to a design, and a card must not take its place there
  return node.type === 'TEXT' && ['PAGE', 'SECTION'].includes(node.parent.type) ? node.characters : null;
}

const boxOf = (node) => node.absoluteBoundingBox || { x: 0, y: 0, width: 0, height: 0 };
const cardNodes = () => figma.currentPage.findAllWithCriteria({ types: ['SHAPE_WITH_TEXT', 'FRAME'], pluginData: { keys: ['card'] } }).filter(read);

/** Tells the window the name of the file, which cards are on this page, and what is selected: cards, and notes from top to bottom. */
function tellBoard() {
  const page = figma.currentPage;
  const cards = cardNodes().map(read).map(({ node, base, kind, id }) => ({ node, base, kind, id }));
  const selected = new Set();
  const notes = new Map();
  page.selection.flatMap((node) => (node.type === 'SECTION' ? node.findAllWithCriteria({ types: ['STICKY'] }) : [node])).forEach((node) => {
    // a click into a card of a design file selects one of its texts
    const card = [node, node.parent].find(read);
    if (card) selected.add(card.id);
    else if (textOf(node) !== null) notes.set(node.id, node);
  });
  const sorted = [...notes.values()].map((node) => ({ node: node.id, text: textOf(node), box: boxOf(node) })).sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
  figma.ui.postMessage({ type: 'board', name: figma.root.name, page: page.id, cards, selected: [...selected], notes: sorted.map(({ node, text }) => ({ node, text })) });
}

// ------------------------------------------------------------------ drawing

/** { r, g, b } of #rgb or #rrggbb, each from 0 to 1; null for anything else. */
function rgb(hex) {
  const m = /^#([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(hex || '');
  if (!m) return null;
  const digits = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1];
  const [r, g, b] = [0, 2, 4].map((at) => parseInt(digits.slice(at, at + 2), 16) / 255);
  return { r, g, b };
}

const paint = (color) => [{ type: 'SOLID', color }];

/** The color of the state as the border, and a hint of it behind the text. Nobody would see a white border on a board. */
function colorsOf(card) {
  const color = rgb(card.color);
  if (!color || Math.min(color.r, color.g, color.b) > 0.95) return { border: rgb(GREY), back: rgb('#fff') };
  const light = (part) => 1 - (1 - part) * 0.15;
  return { border: color, back: { r: light(color.r), g: light(color.g), b: light(color.b) } };
}

function linesOf(card) {
  return [
    { text: card.id + (card.label ? ' · ' + card.label : ''), font: MEDIUM, size: 14, color: DARK, url: card.url, link: card.id.length },
    { text: card.title, font: BOLD, size: 18, color: DARK, struck: card.resolved },
    { text: card.about, font: MEDIUM, size: 14, color: QUIET }
  ].filter((line) => line.text);
}

/** Every style of every line is set, because Figma gives a new text the styles of the first letter of the old one. */
function write(text, lines) {
  text.fontName = MEDIUM;
  text.characters = lines.map((line) => line.text).join('\n');
  text.paragraphSpacing = LINE_GAP;
  let start = 0;
  lines.forEach((line) => {
    const end = start + line.text.length;
    text.setRangeFontName(start, end, line.font);
    text.setRangeFontSize(start, end, line.size);
    text.setRangeFills(start, end, paint(rgb(line.color)));
    text.setRangeTextDecoration(start, end, line.struck ? 'STRIKETHROUGH' : 'NONE');
    text.setRangeHyperlink(start, end, null);
    if (line.url) {
      text.setRangeHyperlink(start, start + line.link, { type: 'URL', value: line.url });
      text.setRangeTextDecoration(start, start + line.link, 'UNDERLINE');
    }
    start = end + 1;
  });
}

/** Finishes a new node, and takes it away when that does not work, so that nothing half done stays on the page. */
function make(node, finish) {
  try {
    finish(node);
    return node;
  } catch (e) {
    node.remove();
    throw e;
  }
}

/** Shapes do not grow with their text, so a text layer measures it. It is a little narrower than the shape: too much room looks better than too little. */
function heightOf(lines, width) {
  const text = make(figma.createText(), (one) => {
    write(one, lines);
    // in this order: a new size makes the height fixed
    one.resize(width - 3 * PADDING, 100);
    one.textAutoResize = 'HEIGHT';
  });
  const height = Math.ceil(text.height) + 2 * PADDING;
  text.remove();
  return height;
}

/** A card without a text. Shapes with a text can be made only in FigJam. */
function blank(width) {
  if (figma.editorType === 'figjam') {
    const shape = figma.createShapeWithText();
    shape.shapeType = 'ROUNDED_RECTANGLE';
    shape.resize(width, 100);
    return shape;
  }
  const frame = figma.createFrame();
  frame.layoutMode = 'VERTICAL';
  frame.counterAxisSizingMode = 'FIXED';
  frame.resize(width, 100);
  frame.primaryAxisSizingMode = 'AUTO';
  ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'].forEach((side) => { frame[side] = PADDING; });
  frame.itemSpacing = LINE_GAP;
  frame.cornerRadius = 8;
  return frame;
}

const textsIn = (node) => (node.type === 'FRAME' ? node.children.filter((child) => child.type === 'TEXT') : [node.text]);

/** The links on a card, as Figma gives them back. Line breaks keep the link of the first letter when a card is drawn again. */
const linksIn = (node) => textsIn(node).flatMap((text) => text.getStyledTextSegments(['hyperlink'])).filter((part) => part.hyperlink && part.characters.trim())
  .map((part) => part.characters.trim() + ' ' + part.hyperlink.value).join('\n');

/** One more line in a card of a design file. It is written first: a new text has a font that is not loaded, and then Figma refuses the rest. */
const addText = (frame, line) => make(figma.createText(), (text) => {
  write(text, [line]);
  frame.appendChild(text);
  text.textAutoResize = 'HEIGHT';
  text.layoutSizingHorizontal = 'FILL';
});

/** Goes by the kind of the node, because a card can be copied from FigJam to Figma and back. It keeps the width that people gave it. */
function draw(node, card) {
  const lines = linesOf(card);
  const { border, back } = colorsOf(card);
  if (node.type === 'FRAME') {
    const texts = textsIn(node);
    lines.forEach((line, i) => (texts[i] ? write(texts[i], [line]) : addText(node, line)));
    texts.slice(lines.length).forEach((text) => text.remove());
  } else {
    write(node.text, lines);
    node.resize(node.width, heightOf(lines, node.width));
  }
  node.fills = paint(back);
  node.strokes = paint(border);
  node.strokeWeight = 2;
  node.name = card.id + ' ' + card.title;
  node.setPluginData('card', JSON.stringify({ base: card.base, id: card.id, kind: card.kind, drawn: JSON.stringify(card), links: linksIn(node) }));
  node.setRelaunchData(card.kind === 'issue' ? { open: '', sync: '' } : { sync: '' });
}

/** People can type on a card, and change its links. Then it does not say anymore what was drawn. */
function isCurrent(node, card) {
  const { drawn, links } = read(node);
  const words = textsIn(node).map((text) => text.characters).join('\n');
  return drawn === JSON.stringify(card) && links === linksIn(node) && words === linesOf(card).map((line) => line.text).join('\n');
}

const loadFonts = () => Promise.all([MEDIUM, BOLD].map((font) => figma.loadFontAsync(font)));

// ------------------------------------------------------------------ where cards go

/** What new cards must not cover: everything on the page, and what lies in sections. A hidden layer has no box. */
function taken(parent) {
  return parent.children.flatMap((node) => (node.type === 'SECTION' ? taken(node) : node.type === 'CONNECTOR' || !node.absoluteBoundingBox ? [] : [node.absoluteBoundingBox]));
}

/** Rows around the middle of what people see, moved down until they cover nothing. */
function arrange(nodes, boxes) {
  const columns = Math.ceil(Math.sqrt(nodes.length * 0.7));
  const rows = [];
  nodes.forEach((node, i) => {
    const row = Math.floor(i / columns);
    rows[row] = Math.max(rows[row] || 0, node.height);
  });
  const width = columns * (WIDTH + GAP) - GAP;
  const height = rows.reduce((sum, row) => sum + row + GAP, -GAP);
  const { center } = figma.viewport;
  const left = Math.round(center.x - width / 2);
  let top = Math.round(center.y - height / 2);
  const covers = (box) => box.x < left + width + GAP && box.x + box.width > left - GAP && box.y < top + height + GAP && box.y + box.height > top - GAP;
  for (let box = boxes.find(covers); box; box = boxes.find(covers)) top = Math.ceil(box.y + box.height + GAP);
  nodes.forEach((node, i) => {
    node.x = left + (i % columns) * (WIDTH + GAP);
    node.y = top + rows.slice(0, Math.floor(i / columns)).reduce((sum, row) => sum + row + GAP, 0);
  });
}

/** Figma would make a single card as large as the screen. */
function bringIntoView(nodes) {
  const { zoom } = figma.viewport;
  figma.viewport.scrollAndZoomIntoView(nodes);
  figma.viewport.zoom = Math.min(figma.viewport.zoom, Math.max(zoom, 1));
}

function inView(nodes) {
  const view = figma.viewport.bounds;
  return nodes.map(boxOf).every((box) => box.x >= view.x && box.y >= view.y && box.x + box.width <= view.x + view.width && box.y + box.height <= view.y + view.height);
}

/** Arrows and stamps of a note belong to its card now. */
function moveAttached(note, node) {
  // the issue exists already, so the note goes away also when Figma does not let one of them go. Outside of FigJam nothing sticks
  const attempt = (run) => { try { run(); } catch (e) { /* stays where it is */ } };
  attempt(() => note.attachedConnectors.forEach((line) => ['connectorStart', 'connectorEnd'].filter((end) => line[end].endpointNodeId === note.id).forEach((end) => {
    const { magnet } = line[end];
    // Figma allows nothing else for straight lines
    const next = line.connectorLineType === 'STRAIGHT' ? 'CENTER' : !magnet || magnet === 'NONE' ? 'AUTO' : magnet;
    attempt(() => { line[end] = { endpointNodeId: node.id, magnet: next }; });
  })));
  attempt(() => note.stuckNodes.forEach((stamp) => attempt(() => {
    // a card is less high than a note, and a stamp must not hang in the air below it
    const [box, card] = [stamp, node].map(boxOf);
    const below = box.y + box.height / 2 - card.y - card.height;
    if (below > 0) stamp.y -= below;
    stamp.stuckTo = node;
  })));
}

// ------------------------------------------------------------------ messages of the window

const actions = {
  ready: async () => {
    const account = await figma.clientStorage.getAsync('account').catch(() => null);
    figma.ui.postMessage({ type: 'file', editor: figma.editorType, key: figma.fileKey || '', command: figma.command || '', account: account || null });
    tellBoard();
  },

  refresh: tellBoard,

  /** { account }: { base, token, login, name }, or null to forget it. */
  account: async ({ account }) => {
    if (account) await figma.clientStorage.setAsync('account', account);
    else await figma.clientStorage.deleteAsync('account');
  },

  /** { cards }: new cards. */
  place: async ({ cards }) => {
    await loadFonts();
    const page = figma.currentPage;
    const boxes = taken(page);
    const nodes = cards.map((card) => make(blank(WIDTH), (node) => draw(node, card)));
    arrange(nodes, boxes);
    page.selection = nodes;
    if (!inView(nodes)) bringIntoView(nodes);
    figma.commitUndo();
    tellBoard();
    return { nodes: nodes.map((node) => node.id) };
  },

  /** { cards: [{ node, card }] }: what cards have to say now. Only those that say something else are drawn. */
  update: async ({ cards }) => {
    await loadFonts();
    const nodes = await Promise.all(cards.map(({ node }) => figma.getNodeByIdAsync(node)));
    const failed = [];
    let changed = 0;
    cards.forEach(({ node, card }, i) => {
      if (!nodes[i] || !read(nodes[i]) || isCurrent(nodes[i], card)) return;
      try {
        draw(nodes[i], card);
        changed += 1;
      } catch (e) {
        // for example a card in an instance of a component, which nobody can change
        failed.push(node);
      }
    });
    if (changed) figma.commitUndo();
    tellBoard();
    return { changed, failed };
  },

  /** { node, text, card }: a note becomes a card. text: what the issue was made of. */
  replace: async ({ node, text, card }) => {
    await loadFonts();
    const note = await figma.getNodeByIdAsync(node);
    // somebody has taken it away meanwhile, or has written something else on it, which must not get lost
    if (!note || textOf(note) !== text) return actions.place({ cards: [card] });
    // a wide card would cover the next note of a row
    const made = make(blank(Math.max(MIN_WIDTH, Math.min(WIDTH, Math.round(note.width)))), (one) => {
      draw(one, card);
      note.parent.insertChild(note.parent.children.findIndex((child) => child.id === note.id), one);
      one.x = note.x;
      one.y = note.y;
    });
    moveAttached(note, made);
    const page = figma.currentPage;
    if (page.selection.some((one) => one.id === note.id)) page.selection = page.selection.map((one) => (one.id === note.id ? made : one));
    note.remove();
    figma.commitUndo();
    tellBoard();
    return { nodes: [made.id] };
  },

  /** { nodes }: cards of this page. */
  show: ({ nodes }) => {
    const found = cardNodes().filter((node) => nodes.includes(node.id));
    if (!found.length) return;
    figma.currentPage.selection = found;
    bringIntoView(found);
    tellBoard();
  },

  open: ({ url }) => { if (/^https?:\/\//i.test(String(url))) figma.openExternal(String(url)); }
};

figma.showUI(__html__, { width: 340, height: 560, themeColors: true });
figma.ui.onmessage = async (message) => {
  const action = message && Object.prototype.hasOwnProperty.call(actions, message.type) ? actions[message.type] : null;
  if (!action) return;
  try {
    figma.ui.postMessage({ type: 'answer', n: message.n, result: (await action(message)) || {} });
  } catch (e) {
    figma.ui.postMessage({ type: 'answer', n: message.n, failed: true });
  }
};
figma.on('selectionchange', tellBoard);
figma.on('currentpagechange', tellBoard);
