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
 * What people have written about a frame in Figma: open comments, and annotations for developers. The viewer shows both beside the
 * picture. Nothing of it is stored in YouTrack.
 *
 * Positions are parts of the width and the height of the frame, from 0 to 1. A comment without one has its place in Figma only.
 */
const core = require('./figma-core');

const MAX_THREADS = 100;
const MAX_REPLIES = 50;
const MAX_NOTES = 100;
const MAX_TEXT = 2000;
const MAX_NAME = 200;

/** Text with its line breaks, without control characters. */
function words(text) {
  const lines = String(typeof text === 'string' ? text : '').slice(0, 2 * MAX_TEXT).split(/\r?\n/).map((line) => core.clean(line, MAX_TEXT));
  return core.cut(lines.join('\n').replace(/\n{3,}/g, '\n\n').trim(), MAX_TEXT);
}

function boxOf(node) {
  const box = (node && node.absoluteBoundingBox) || {};
  const [x, y, w, h] = [box.x, box.y, box.width, box.height].map(Number);
  return w > 0 && h > 0 && isFinite(x) && isFinite(y) ? { x: x, y: y, w: w, h: h } : null;
}

/** The parents of a node from the outside to it, or null. */
function wayTo(node, id) {
  if (!node || typeof node !== 'object') return null;
  if (node.id === id) return [node];
  const children = Array.isArray(node.children) ? node.children : [];
  for (let i = 0; i < children.length; i++) {
    const way = wayTo(children[i], id);
    if (way) return [node].concat(way);
  }
  return null;
}

/** Does the frame lie in this section or page? file: Figma's answer with everything around the frame. Not when a layer on the way is hidden. */
function isIn(file, parent, id) {
  const way = wayTo(file.document, id) || [];
  return way.some((node) => node.id === parent) && way.every((node) => node.visible !== false);
}

function everyLayer(node, run) {
  if (!node || typeof node !== 'object' || node.visible === false) return;
  run(node);
  (Array.isArray(node.children) ? node.children : []).forEach((child) => everyLayer(child, run));
}

/** Where a point of the canvas is in the frame, or null when it is outside. */
function placeIn(box, x, y) {
  if (!box || !isFinite(x) || !isFinite(y)) return null;
  const place = { x: Math.round((x - box.x) / box.w * 1e4) / 1e4, y: Math.round((y - box.y) / box.h * 1e4) / 1e4 };
  return place.x >= 0 && place.x <= 1 && place.y >= 0 && place.y <= 1 ? place : null;
}

// ------------------------------------------------------------------ comments

const said = (comment) => ({ by: core.clean(comment.user && comment.user.handle, MAX_NAME), at: core.time(comment.created_at), text: words(comment.message) });

/**
 * Open comments at the frame and at what is inside it, the latest first. Figma pins most of them to the frame at the top level. So for
 * a linked layer inside it the ones count that are pinned over the layer.
 */
function threads(all, frame) {
  const replies = Object.create(null);
  all.forEach((comment) => {
    if (comment && comment.parent_id) (replies[comment.parent_id] = replies[comment.parent_id] || []).push(said(comment));
  });
  const list = [];
  all.forEach((comment) => {
    const pin = (comment && !comment.parent_id && !comment.resolved_at && comment.client_meta) || {};
    const isInside = !!pin.node_id && !!frame.inside[pin.node_id];
    const node = isInside ? frame.inside[pin.node_id] : frame.around[pin.node_id];
    if (!node && pin.node_id !== frame.id) return;
    const [box, offset] = [boxOf(node), pin.node_offset || {}];
    const place = box ? placeIn(frame.box, box.x + Number(offset.x), box.y + Number(offset.y)) : null;
    // a comment beside the linked layer is about something else
    if (!isInside && !place && pin.node_id !== frame.id) return;
    const answers = (replies[comment.id] || []).sort((a, b) => a.at - b.at);
    list.push(Object.assign({ id: String(comment.id || '').replace(/\D/g, ''), layer: isInside && node.id !== frame.id ? core.clean(node.name, MAX_NAME) : '',
      replies: answers.slice(-MAX_REPLIES) }, said(comment), place));
  });
  const last = (thread) => thread.replies.reduce((at, reply) => Math.max(at, reply.at), thread.at);
  return list.sort((a, b) => last(b) - last(a));
}

// ------------------------------------------------------------------ annotations

const number = (value) => (isFinite(Number(value)) && value !== null && value !== '' ? String(Math.round(Number(value) * 100) / 100) : '');

function color(paint) {
  if (!paint || paint.visible === false) return '';
  if (!paint.color) return String(paint.type || '').toLowerCase().replace(/_/g, ' ');
  const part = (value) => ('0' + Math.round(Math.min(Math.max(Number(value) || 0, 0), 1) * 255).toString(16)).slice(-2);
  const opacity = (paint.opacity === undefined ? 1 : Number(paint.opacity)) * (paint.color.a === undefined ? 1 : Number(paint.color.a));
  return '#' + ['r', 'g', 'b'].map((name) => part(paint.color[name])).join('').toUpperCase() + (opacity < 1 ? ' ' + Math.round(opacity * 100) + '%' : '');
}

const all = (values, read) => (Array.isArray(values) ? values : []).map(read).filter(Boolean).join(', ');
const nameIn = (list, id) => (id && list && list[id] ? list[id].name : '');

/** The value of a property that somebody has pinned to an annotation. file: the answer of Figma, with the names of styles and components. */
function valueOf(type, node, file) {
  const [box, style] = [boxOf(node) || {}, node.style || {}];
  const values = {
    width: () => number(box.w), height: () => number(box.h),
    fills: () => all(node.fills, color), strokes: () => all(node.strokes, color),
    effects: () => all(node.effects, (effect) => (effect.visible === false ? '' : String(effect.type || '').toLowerCase().replace(/_/g, ' '))),
    cornerRadius: () => (Array.isArray(node.rectangleCornerRadii) ? node.rectangleCornerRadii.map(number).join(' ') : number(node.cornerRadius)),
    padding: () => ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'].map((side) => number(node[side] || 0)).join(' '),
    lineHeight: () => number(style.lineHeightPx),
    textStyleId: () => nameIn(file.styles, node.styles && node.styles.text),
    mainComponent: () => nameIn(file.components, node.componentId),
    alignItems: () => node.counterAxisAlignItems
  };
  const value = values[type] ? values[type]() : node[type] !== undefined ? node[type] : style[type];
  return core.clean(typeof value === 'number' ? number(value) : value, 100);
}

const PROPERTIES = ['width', 'height', 'maxWidth', 'minWidth', 'maxHeight', 'minHeight', 'fills', 'strokes', 'effects', 'strokeWeight', 'cornerRadius',
  'textStyleId', 'textAlignHorizontal', 'fontFamily', 'fontStyle', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'itemSpacing', 'padding',
  'layoutMode', 'alignItems', 'opacity', 'mainComponent'];

function notes(frame, file) {
  const list = [];
  everyLayer(frame.node, (node) => {
    (Array.isArray(node.annotations) ? node.annotations : []).forEach((annotation) => {
      const text = words(annotation && annotation.label);
      const values = ((annotation && Array.isArray(annotation.properties) && annotation.properties) || [])
        .filter((property) => property && PROPERTIES.indexOf(property.type) >= 0)
        .map((property) => ({ type: property.type, value: valueOf(property.type, node, file) })).filter((property) => property.value);
      if (!text && !values.length) return;
      const box = boxOf(node);
      list.push(Object.assign({ node: String(node.id), layer: core.clean(node.name, MAX_NAME), text: text, values: values },
        box ? placeIn(frame.box, Math.max(box.x, (frame.box || box).x), Math.max(box.y, (frame.box || box).y)) : null));
    });
  });
  return list;
}

/** file: Figma's answer with the frame, its parents and everything inside it, or null. comments: Figma's answer, or null. */
function read(id, file, comments) {
  const way = file ? wayTo(file.document, id) : null;
  const node = way ? way[way.length - 1] : null;
  const frame = { id: id, node: node, box: boxOf(node), inside: Object.create(null), around: Object.create(null) };
  everyLayer(node, (layer) => { frame.inside[layer.id] = layer; });
  (way || []).slice(0, -1).forEach((parent) => { frame.around[parent.id] = parent; });
  const open = threads((comments && Array.isArray(comments.comments) && comments.comments) || [], frame);
  const marked = file ? notes(frame, file) : [];
  return { threads: open.slice(0, MAX_THREADS), notes: marked.slice(0, MAX_NOTES), more: Math.max(open.length - MAX_THREADS, 0) + Math.max(marked.length - MAX_NOTES, 0) };
}

module.exports = { isIn: isIn, read: read };
