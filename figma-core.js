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
 * Design Links – reading Figma links and the stored designs of an issue.
 *
 * Shared by the YouTrack runtime (require('./figma-core')), the widgets and the Figma plugin (window.FigmaCore). build.py
 * copies this file to widgets/common/ and into the plugin; edit only this copy. No network and no YouTrack API here.
 *
 * What is stored about an issue. Several scripts may work on an issue at the same time: somebody links a design while a check waits
 * for Figma and a rule of the automation sends a message. YouTrack keeps what the last one has saved. So each side has an extension
 * property of its own (JSON), and readStore puts them together:
 *   fdDesigns  what people did:            { v: 2, items: [Item], gone, events, pulls }
 *   fdFigma    what checks have found out: { v: 2, items: { id: the rest of an Item }, events, left, busy, problem }
 *   fdDone     what the automation did:    { go, tries, what, events: { eventKey: { rules, sure, late } } }
 * Parts
 *   gone     [id] designs that somebody removed: the auto-link rule does not add them again
 *   events   what the automation still has to act on, see automation.js: { type, id, at, first, rules, sure, late, … }. id: the design, or
 *            the address of a pull request; at, first: the last time and the first; rules: IDs of the rules that wait for it
 *   pulls    [url] pull requests that were noticed
 *   left     Dev resources in Figma that have to go: of removed designs, or of all after 'backlinks' was switched off:
 *            [{ main, node, dev, devFor, at, wait, shut, second }], shut: 1 while Figma does not show the file
 *   busy     when the check that somebody asked for started (epoch ms), 0 when it is done
 *   problem  what stopped that check: null or { code, until }
 *   go       when the automation announced its next attempt (epoch ms); tries: which one that is; what: what it is about
 *   filled   only after an update from version 1.0.0: what it wrote into the custom field, in the form of status-field.js
 * Item
 *   { id, key, main, node, kind, slug, url,        from the link; key is the branch key for links to a branch
 *     added, source,                               source: 'panel' | 'text' | 'figma'
 *     given,                                       names that the Figma plugin sent along: { title, file }
 *     note,                                        what people have written about it
 *     title, file, type,                           from here on by the checks. Names of the node and the file, node type
 *     status,                                      '' | 'ready' | 'completed'
 *     at, by,                                      last change in Figma (epoch ms), name of the person
 *     thumb, thumbAt, w,                           address of the preview, when it was made, width of the design
 *     thumbMax, thumbWait,                         with how many others Figma can draw it; not before this time (epoch ms)
 *     deep,                                        it was missing next to other frames: how often it has moved on to another request
 *     told, toldAt,                                how often its status was news, since when
 *     version, checked, nodeAt,                    file version, last check of the file and of the node
 *     dev, devFor,                                 Dev resource in Figma; its address and name. '' | id | 'failed' |
 *                                                  'exists': one was there already | 'other': it belongs to a person
 *     devWait, devNot,                             not before this time (epoch ms), because Figma refused this address and name
 *     second,                                      1: only the second Figma account of the app can open the file
 *     err }                                        '' | 'notFound' | 'forbidden'
 */
(function (root, factory) {
  const core = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = core;
  else root.FigmaCore = core;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  const MAX_DESIGNS = 30;
  const MAX_EVENTS = 100;
  const SAME_MS = 2 * 60 * 1000;
  const MAX_NOTE = 200;
  const SAME_CHANGE_MS = 2 * 60 * 1000;
  // YouTrack's IDs of issues are much shorter
  const MAX_ID = 80;
  const KINDS = ['file', 'design', 'proto', 'board', 'slides', 'deck', 'make'];
  const KEY = '[0-9A-Za-z]{10,128}';
  const LINK_RE = new RegExp('^https?://(?:www\\.|embed\\.)?figma\\.com/(' + KINDS.join('|') + ')/(' + KEY + ')' +
    '(?:/branch/(' + KEY + '))?(?:/([^/?#]*))?/?(?:\\?([^#]*))?(?:#.*)?$', 'i');
  const EMBED_RE = /^https?:\/\/(?:www\.)?figma\.com\/embed\?([^#]*)/i;
  // names of files may have brackets and apostrophes: /UI-Kit-(Community)?node-id=5-3. When a query follows, all of them belong to the
  // name: /L'%C3%A9cran, /1)-Onboarding. Otherwise a single bracket ends a link in Markdown, and an apostrophe after the "?" is not
  // part of it (…?node-id=5-3'e in Turkish)
  const FIND_RE = /https?:\/\/(?:www\.|embed\.)?figma\.com\/(?:(?:\w+\/)+[^\s<>[\]"`|\\/?#]+(?=\?[\w-]+=)|(?:[^\s<>()[\]"'`|\\?#]|\([^\s<>()[\]"'`|\\]*\)|'(?=\w))+)(?:[?#](?:[^\s<>()[\]"'`|\\]|\([^\s<>()[\]"'`|\\]*\))*)?/gi;
  const NODE_RE = /^I?\d{1,10}:\d{1,10}(?:;\d{1,10}:\d{1,10})*$/;
  const OF_LINK = ['id', 'key', 'main', 'node', 'kind', 'slug', 'url', 'added', 'addedBy', 'source', 'given', 'note'];
  const OF_FIGMA = { title: '', file: '', type: '', status: '', at: 0, by: '', thumb: '', thumbAt: 0, thumbMax: 0, thumbWait: 0, w: 0, version: '',
    checked: 0, nodeAt: 0, deep: 0, told: 0, toldAt: 0, dev: '', devFor: '', devWait: 0, devNot: '', second: 0, err: '' };
  // events in fdDesigns, from what people do. All others come from checks and are in fdFigma
  const OF_PEOPLE = ['linked', 'pull', 'field'];
  // parts of a prototype link that decide what people see
  const PROTO_PARAMS = ['page-id', 'starting-point-node-id', 'scaling'];

  function decode(text) {
    try {
      return decodeURIComponent(String(text).replace(/\+/g, ' '));
    } catch (e) {
      return '';
    }
  }

  /** Shortens, and drops halves of emojis, also those that were there before: encodeURIComponent refuses them. */
  function cut(text, max) {
    return String(text).slice(0, max).replace(/([\ud800-\udbff][\udc00-\udfff])|[\ud800-\udfff]/g, '$1');
  }

  /** Names from outside: one line, without control characters, signs that reverse the direction of the text, and those that only look like a space. */
  function clean(text, max) {
    return cut((typeof text === 'string' ? text : '').slice(0, 2000)
      .replace(/[\u0000-\u001f\u007f-\u009f\u115f\u1160\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\u2800\u3164\uffa0\ufeff]/g, ' ').replace(/\s+/g, ' ').trim(), max);
  }

  /** For addresses that end up in Markdown and are found again in it. */
  function encode(text) {
    return encodeURIComponent(text).replace(/[()']/g, (c) => '%' + c.charCodeAt(0).toString(16));
  }

  function readQuery(query) {
    const params = {};
    String(query || '').split('&').forEach((part) => {
      const at = part.indexOf('=');
      if (at > 0) params[decode(part.slice(0, at)).toLowerCase()] = decode(part.slice(at + 1));
    });
    return params;
  }

  /** Figma writes node ids as 5-3 in links and as 5:3 in its API. Returns '' for anything that is not a node id. */
  function nodeId(text) {
    // what people write directly after a link is not part of it: …?node-id=5-3’e, …?node-id=5-3を見て, iOS: …?node-id=5-3/Android: …
    const id = (/^I?\d[\d:;-]*(?![\d:;-]|\/\.)/.exec(String(text || '')) || [''])[0].replace(/[:;-]+$/, '').replace(/(\d)-(?=\d)/g, '$1:');
    return id.length <= 200 && NODE_RE.test(id) ? id : '';
  }

  /** Reads a link to a Figma design. Returns null when the text is not one. The address is built again from its parts. */
  function parseUrl(text) {
    let link = String(text || '').trim();
    if (!link || link.length > 4000) return null;
    if (/^(?:www\.)?figma\.com\//i.test(link)) link = 'https://' + link;
    const embed = EMBED_RE.exec(link);
    if (embed) link = readQuery(embed[1]).url || '';
    const m = LINK_RE.exec(link);
    if (!m) return null;
    const kind = m[1].toLowerCase() === 'file' ? 'design' : m[1].toLowerCase();
    const main = m[2];
    const key = m[3] || main;
    const slug = clean(decode(m[4] || '').replace(/-+/g, ' '), 200);
    // in a link out of Google Docs or Google Calendar the signs of the query are escaped once more
    const params = readQuery(/^[\w-]+%3D/i.test(m[5]) ? decode(m[5]) : m[5]);
    const named = nodeId(params['node-id']);
    // a prototype may name only the frame where it starts, or its page. Without them the link would open the whole file to everybody
    const node = named || (kind === 'proto' ? nodeId(params['starting-point-node-id']) || nodeId(params['page-id']) : '');
    const query = [];
    if (named) query.push('node-id=' + encodeURIComponent(named.replace(/:/g, '-')));
    if (kind === 'proto') {
      PROTO_PARAMS.forEach((name) => {
        if (params[name]) query.push(name + '=' + encode(cut(params[name], 100)));
      });
    }
    const path = [kind, main].concat(m[3] ? ['branch', m[3]] : [], encode(slug.replace(/ /g, '-') || 'Untitled'));
    return {
      id: key + (node ? '/' + node : '') + (kind === 'proto' ? '/proto' : ''),
      key: key, main: main, node: node, kind: kind, slug: slug,
      url: 'https://www.figma.com/' + path.join('/') + (query.length ? '?' + query.join('&') : '')
    };
  }

  /** All different designs that a text links to, in its order, without the lines that quote somebody else. max: not more than these. */
  function findLinks(text, max) {
    // without a prototype: "constructor" is a possible file key
    const seen = Object.create(null);
    const links = [];
    (String(text || '').replace(/^[ \t]*>[^\n]*/gm, '').match(FIND_RE) || []).forEach((raw) => {
      if (raw.length > 4000) return;
      const link = parseUrl(raw.replace(/&amp;/g, '&').replace(/[.,;:!?*_~]+$/, ''));
      if (link && !seen[link.id] && links.length < (max || MAX_DESIGNS)) {
        seen[link.id] = true;
        links.push(link);
      }
    });
    return links;
  }

  // ------------------------------------------------------------------ store

  /** An object from stored JSON, empty when there is none. */
  function parse(json) {
    try {
      const value = JSON.parse(json || 'null');
      return value && typeof value === 'object' ? value : {};
    } catch (e) {
      return {};
    }
  }

  const eventKey = (event) => event.type + ' ' + event.id + ' ' + event.at;
  const isOfPeople = (event) => OF_PEOPLE.indexOf(event.type) >= 0;

  /** Puts together what is stored about an issue: fdDesigns, fdFigma and fdDone. */
  function readStore(designs, figma, done) {
    const own = parse(designs);
    // version 1.0.0 kept everything in fdDesigns
    const found = figma ? parse(figma) : own.v === 2 ? {} : own;
    const facts = figma && found.items && typeof found.items === 'object' ? found.items : {};
    const did = parse(done);
    const acts = did.events && typeof did.events === 'object' ? did.events : {};
    const list = (value) => (Array.isArray(value) ? value : []);
    // YouTrack Server 2025.3: two checks at the same time both see that a design is ready, and the rules may act before the second one has
    // ended. What it writes then is the same news with another time
    const isSame = (key, e) => key.indexOf(e.type + ' ' + e.id + ' ') === 0 && Math.abs(Number(key.split(' ').pop()) - e.at) < SAME_MS;
    const sameAs = (e) => (['ready', 'completed'].indexOf(e.type) >= 0 ? Object.keys(acts).filter((key) => isSame(key, e))[0] : '');
    // an item of version 1.0.0 has facts of its own. They are out of date as soon as there are newer ones, which do not say what is empty
    const items = list(own.items).filter((i) => i && typeof i.id === 'string' && typeof i.key === 'string' && /^https:\/\/www\.figma\.com\//.test(i.url))
      .map((i) => fillNames(Object.assign({}, OF_FIGMA, i, figma ? OF_FIGMA : null, facts[i.id])));
    const events = list(own.events).concat(found === own ? [] : list(found.events)).filter((e) => e && typeof e.id === 'string' && Array.isArray(e.rules)).map((e) => {
      const act = acts[eventKey(e)] || acts[sameAs(e)];
      return act ? Object.assign({}, e, { rules: e.rules.filter((id) => list(act.rules).indexOf(id) < 0), sure: list(act.sure), late: act.late || {} }) : e;
    });
    const left = list(found.left).filter((l) => l && typeof l.main === 'string' && typeof l.dev === 'string');
    // somebody removed a design while a check was at work, so its Dev resource is on no list
    Object.keys(facts).forEach((id) => {
      const fact = facts[id];
      const known = (other) => other.main === fact.main && other.node === fact.node && other.dev === fact.dev;
      if (!fact || typeof fact.main !== 'string' || !fact.dev || ['failed', 'other'].indexOf(fact.dev) >= 0 || items.some(known) || left.some(known)) return;
      left.push({ main: fact.main, node: fact.node, dev: fact.dev, devFor: fact.devFor, at: fact.checked || 0, wait: 0, second: fact.second });
    });
    return {
      items: items,
      gone: list(own.gone).filter((id) => typeof id === 'string'),
      events: events.filter((e) => e.rules.length),
      pulls: list(own.pulls).filter((url) => typeof url === 'string'),
      left: left,
      filled: typeof found.filled === 'string' && found.filled ? found.filled + ' ' + overall({ items: items }) : '',
      busy: Number(found.busy) || 0,
      problem: found.problem && typeof found.problem.code === 'string' ? { code: found.problem.code, until: Number(found.problem.until) || 0 } : null,
      go: Number(did.go) || 0,
      tries: Number(did.tries) || 0,
      what: typeof did.what === 'string' ? did.what : ''
    };
  }

  /** What belongs into fdDesigns and into fdFigma. */
  function storeParts(store) {
    const facts = {};
    const items = store.items.map((item) => {
      const own = {};
      // these two are for an item that somebody removes
      const fact = item.dev ? { main: item.main, node: item.node } : {};
      Object.keys(item).forEach((name) => {
        if (OF_LINK.indexOf(name) >= 0) own[name] = item[name];
        else if (item[name]) fact[name] = item[name];
      });
      if (Object.keys(fact).length) facts[item.id] = fact;
      return own;
    });
    const events = (people) => store.events.filter((event) => isOfPeople(event) === people);
    return {
      designs: JSON.stringify({ v: 2, items: items, gone: store.gone, events: events(true), pulls: store.pulls }),
      figma: JSON.stringify({ v: 2, items: facts, events: events(false), left: store.left, busy: store.busy, problem: store.problem })
    };
  }

  /** What belongs into fdDone. all: the events as they are stored, without what the automation did. */
  function doneOf(store, all) {
    const acts = {};
    all.forEach((event) => {
      const key = eventKey(event);
      const open = store.events.filter((e) => eventKey(e) === key)[0];
      const act = { rules: event.rules.filter((id) => !open || open.rules.indexOf(id) < 0), sure: (open && open.sure) || [], late: (open && open.late) || {} };
      if (act.rules.length || act.sure.length || Object.keys(act.late).length) acts[key] = act;
    });
    return Object.keys(acts).length || store.tries ? JSON.stringify({ go: store.go, tries: store.tries, what: store.what, events: acts }) : null;
  }

  function find(store, id) {
    return store.items.filter((item) => item.id === id)[0] || null;
  }

  function newItem(link, info) {
    return Object.assign({ id: link.id, key: link.key, main: link.main, node: link.node, kind: link.kind, slug: link.slug, url: link.url,
      added: info.now, source: info.source }, OF_FIGMA);
  }

  /** Adds a design. Returns the item, or null when it is linked already or the issue has too many. */
  function add(store, link, info) {
    if (find(store, link.id) || store.items.length >= MAX_DESIGNS) return null;
    const item = newItem(link, info);
    store.items.push(item);
    store.gone = store.gone.filter((id) => id !== link.id);
    return item;
  }

  function remove(store, id) {
    const item = find(store, id);
    if (!item) return null;
    store.items = store.items.filter((i) => i !== item);
    store.events = store.events.filter((e) => e.id !== id);
    store.gone = store.gone.concat(id).slice(-60);
    return item;
  }

  /** Shows a design before all others. */
  function first(store, item) {
    store.items = [item].concat(store.items.filter((other) => other !== item));
  }

  /**
   * Something happened to a design, and rules of the automation have to act on it: more.rules. A design that changes again and again is one
   * event for a rule until the rule acts. If its message did not arrive (late, see readStore), the next change is a new event for this
   * rule, with all attempts, and takes the place of the old one.
   */
  function addEvent(store, type, id, now, more) {
    const old = store.events.filter((e) => e.id === id && e.type === type);
    const waits = (rule, e) => e.rules.indexOf(rule) >= 0;
    const since = {};
    more.rules.forEach((rule) => {
      const open = old.filter((e) => waits(rule, e) && !(e.late && e.late[rule]))[0];
      const first = open ? open.first : now;
      since[first] = (since[first] || []).concat(rule);
    });
    const sure = old.reduce((all, e) => all.concat((e.sure || []).filter((rule) => waits(rule, e))), []);
    store.events = store.events.filter((e) => old.indexOf(e) < 0);
    Object.keys(since).forEach((first, n) => {
      // now + n: no two events have the same key
      const event = Object.assign({ type: type, id: id, at: now + n, first: Number(first) }, more, { rules: since[first], sure: sure });
      store.events.push(event);
      // each list has its own limit, so that a check never writes the one of people
      const same = store.events.filter((e) => isOfPeople(e) === isOfPeople(event));
      if (same.length > MAX_EVENTS) store.events = store.events.filter((e) => e !== same[0]);
    });
  }

  /** Names that the Figma plugin sends along. */
  function addNames(item, names) {
    const given = names && typeof names === 'object' ? names : {};
    const [title, file] = [item.node ? clean(given.title, 300) : '', clean(given.file, 300)];
    if (title || file) item.given = { title: title, file: file };
    fillNames(item);
  }

  /** They only fill what Figma has not told the app itself. */
  function fillNames(item) {
    if (item.given) Object.assign(item, { title: item.title || item.given.title || '', file: item.file || item.given.file || '' });
    return item;
  }

  /** The status of an issue: the one that needs attention first. */
  function overall(store) {
    if (!store.items.length) return '';
    if (store.items.some((i) => i.status === 'ready')) return 'ready';
    if (store.items.some((i) => i.status === 'completed')) return 'completed';
    return 'linked';
  }

  function title(item) {
    return item.title || item.file || item.slug || 'Figma';
  }

  // ------------------------------------------------------------------ other views of a design

  /** The design in Figma's Dev Mode; '' for what Dev Mode cannot show. */
  function inspectUrl(item) {
    return item.kind === 'design' ? item.url + (item.url.indexOf('?') < 0 ? '?' : '&') + 'm=dev' : '';
  }

  const isBranch = (item) => item.url.indexOf('/branch/') >= 0;

  /** The prototype that starts at a frame; '' for anything else. Branches have none. */
  function prototypeUrl(item) {
    return item.kind === 'proto' ? item.url : item.kind === 'design' && item.node && !isBranch(item) ? item.url.replace('figma.com/design/', 'figma.com/proto/') : '';
  }

  // ------------------------------------------------------------------ Figma's answers

  function time(value) {
    const ms = Date.parse(String(value || ''));
    return Number.isFinite(ms) ? ms : 0;
  }

  /**
   * Finds a node in a file answer. Figma gives the last change only for top-level nodes, and the status of a section
   * applies to what is inside it, so both come from the closest parent that has them.
   */
  function findNode(node, id, inherited) {
    if (!node || typeof node !== 'object') return null;
    const own = {
      modified: node.lastModified || inherited.modified,
      status: node.devStatus && node.devStatus.type ? node.devStatus.type : inherited.status
    };
    if (node.id === id) return { node: node, modified: own.modified, status: own.status };
    const children = Array.isArray(node.children) ? node.children : [];
    for (let i = 0; i < children.length; i++) {
      const found = findNode(children[i], id, own);
      if (found) return found;
    }
    return null;
  }

  function readStatus(type) {
    return type === 'READY_FOR_DEV' ? 'ready' : type === 'COMPLETED' ? 'completed' : '';
  }

  /** A design that is gone, or that the account of the app can no longer open. Its picture must not stay for people who come later. */
  function setError(item, code, now) {
    Object.assign(item, { err: code, checked: now, nodeAt: now, status: '', thumb: '', thumbAt: 0, by: '' });
  }

  /**
   * Takes what Figma said about a design. meta: { name, version, at, by } of its file. found: the result of findNode,
   * null when the node is gone, undefined when it was not asked for.
   * Returns { changed, changedReady, ready, completed }: what happened since the last check (nothing on the first one).
   */
  function applyFigma(item, meta, found, now) {
    const known = item.checked > 0 && !item.err;
    const before = { at: item.at, status: item.status };
    item.file = clean(meta.name, 300) || item.file;
    item.version = String(meta.version || '');
    item.checked = now;
    item.err = '';
    // Figma names only the person who changed the file last. That is the person of this change if the times agree
    // and a name that was there already was read closer to the change
    const by = (same) => (item.at === before.at && item.by) || (same && clean(meta.by, 200)) || '';
    if (!item.node) {
      item.at = time(meta.at) || item.at;
      item.by = by(true);
    } else if (found === null) {
      setError(item, 'notFound', now);
    } else if (found) {
      const box = found.node.absoluteBoundingBox;
      item.title = clean(found.node.name, 300);
      item.type = clean(found.node.type, 40);
      item.w = Math.round(Number(box && box.width) || 0);
      item.at = time(found.modified) || time(meta.at) || item.at;
      item.by = by(Math.abs(item.at - time(meta.at)) <= SAME_CHANGE_MS);
      item.status = readStatus(found.status);
      item.nodeAt = now;
    }
    const becomes = (status) => known && item.status === status && before.status !== status;
    const changed = known && before.at > 0 && item.at > before.at;
    return { changed: changed, changedReady: changed && before.status === 'ready' && item.status === 'ready', ready: becomes('ready'), completed: becomes('completed') };
  }

  // ------------------------------------------------------------------ texts for YouTrack

  /** Text of other people inside Markdown: no formatting, no links, no mentions, no codes such as &commat; that become one of them. */
  function plain(text) {
    return String(text || '').replace(/\s+/g, ' ').replace(/[\\`*_{}[\]()#+!|<>~&]/g, '\\$&').replace(/@/g, '@\u200b')
      .replace(/:\/\//g, ':\u200b//').replace(/\bwww\./gi, '$&\u200b').trim();
  }

  /**
   * Markdown that YouTrack turns into Figma's live view, or with asPrototype into the prototype that starts at the frame. YouTrack
   * embeds links to designs and prototypes, and figma.com/embed for everything else.
   */
  function liveMarkdown(item, asPrototype) {
    const url = item.kind === 'design' || item.kind === 'proto' ? (asPrototype && prototypeUrl(item)) || item.url
      : 'https://www.figma.com/embed?embed_host=design-links&url=' + encodeURIComponent(item.url);
    return '![' + plain(title(item)) + '](' + url + ')';
  }

  // ------------------------------------------------------------------ addresses of YouTrack

  const APP = 'design-links';
  const LINK_PAGE = 'link-design';
  // Windows opens addresses of up to 2081 characters from desktop apps such as Figma
  const MAX_ADDRESS = 1900;
  const MAX_NAME = 120;
  const PAGES = ['issue', 'issues', 'newissue', 'projects', 'agiles', 'dashboard', 'dashboards', 'articles', 'search', 'reports',
    'gantt-charts', 'timesheets', 'whiteboards', 'notifications', 'star', 'tag', 'ask', 'users', 'admin', 'app', 'hub', 'api', 'tickets', 'form', 'login', 'oauth'];

  /**
   * The address of a YouTrack from what people paste: any page of it, with or without https. A path in front of the page
   * stays, because YouTrack Server can live in one: https://example.com/youtrack. Returns '' for anything else.
   */
  function readBase(text) {
    let address = String(text || '').trim();
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(address)) address = 'https://' + address;
    const m = /^(https?):\/\/([^\s\/?#@\\"'<>]+)((?:\/[^\s?#"'<>\\]*)?)(?:[?#]\S*)?$/i.exec(address);
    if (!m || !/^(?:\[[0-9a-f:.]+\]|[^:[\]]+)(?::\d{1,5})?$/i.test(m[2]) || address.length > 1000) return '';
    const host = m[2].toLowerCase();
    // one word is a name in a company network, or somebody has not finished typing
    if (host.indexOf('.') < 0 && host.indexOf(':') < 0 && !/^https?:/i.test(String(text).trim())) return '';
    const path = [];
    m[3].split('/').filter(Boolean).every((part) => PAGES.indexOf(part.toLowerCase()) < 0 && path.push(part));
    if (!path.length && /\.myjetbrains\.com$/.test(host)) path.push('youtrack');
    return m[1].toLowerCase() + '://' + [host].concat(path).join('/');
  }

  /** SHOP-42 from the ID or the address of an issue; '' when the text is neither. */
  function issueId(text) {
    const m = /^(?:https?:\/\/\S+\/(?:issues?|tickets)\/)?([^\s\/\\?#:"'-]+-\d+)(?:[\/?#]\S*)?$/i.exec(String(text || '').slice(0, 1000).trim());
    return m ? m[1] : '';
  }

  /** The same design with a shorter name of the file in its address. */
  function shortUrl(url, max) {
    const link = parseUrl(url);
    return link ? url.replace(/\/[^\/?]*(?=\?|$)/, '/' + encode(cut(link.slug, max).trim().replace(/ /g, '-') || 'Untitled')) : url;
  }

  /**
   * Adds designs to an address as long as it is not too long. Names of a single design get shorter: one letter of Chinese or
   * Russian takes up to nine characters in an address. Returns { url, left }: how many designs did not fit.
   */
  function fill(designs, build) {
    let count = designs.length;
    let max = MAX_NAME;
    const address = () => build(designs.slice(0, count).map((d) => ({
      url: max < MAX_NAME ? shortUrl(d.url, max) : d.url,
      title: clean(d.title, max) || 'Figma'
    })), max);
    let url = address();
    while (url.length > MAX_ADDRESS && (count > 1 || max > 15)) {
      if (count > 1) count -= 1;
      else max = Math.floor(max / 2);
      url = address();
    }
    return { url: url, left: designs.length - count };
  }

  /**
   * YouTrack's page for a new issue, filled in. The rule autolink.js links the designs once the issue is created, if the person
   * may update issues of the project.
   */
  function newIssueUrl(base, project, designs) {
    return fill(designs, (list) => {
      const lines = list.map((d) => (list.length > 1 ? '- ' : '') + '[' + plain(d.title) + '](' + d.url + ')');
      const more = list.length > 1 ? ' +' + (list.length - 1) : '';
      return base + '/newIssue?' + (project ? 'project=' + encodeURIComponent(project) + '&' : '') +
        'summary=' + encodeURIComponent(list[0].title + more) + '&description=' + encodeURIComponent(lines.join('\n'));
    });
  }

  /** The app's own page, where people choose the issue. YouTrack hands parameters to an app only with the prefix app_. */
  function linkPageUrl(base, file, designs) {
    return fill(designs, (list, max) => base + '/app/' + APP + '/' + LINK_PAGE +
      '?app_url=' + encodeURIComponent(list.map((d) => d.url).join(' ')) +
      '&app_title=' + encodeURIComponent(list.map((d) => d.title).join('\n')) +
      '&app_file=' + encodeURIComponent(cut(file || '', max)));
  }

  /** The other end of linkPageUrl. search: what YouTrack hands to the page, without the prefixes. */
  function readLinkPage(search) {
    const params = readQuery(String(search || '').replace(/^\?/, ''));
    const titles = String(params.title || '').split('\n');
    const designs = [];
    String(params.url || '').split(/\s+/).forEach((raw, i) => {
      const link = parseUrl(raw);
      if (link && !designs.some((d) => d.id === link.id) && designs.length < MAX_DESIGNS) {
        designs.push({ id: link.id, key: link.key, node: link.node, url: link.url,
          title: clean(titles[i], MAX_NAME) || clean(link.slug, MAX_NAME) || 'Figma', file: clean(params.file, MAX_NAME) || clean(link.slug, MAX_NAME) });
      }
    });
    return designs;
  }

  /** The app's own page with a design of an issue in the viewer. */
  function viewerUrl(base, issue, design) {
    return base + '/app/' + APP + '/' + LINK_PAGE + '?app_view=' + encodeURIComponent(issue) + '&app_design=' + encodeURIComponent(design);
  }

  /** The other end of viewerUrl: { issue, design }, or null for other addresses of the page. */
  function readViewer(search) {
    const params = readQuery(String(search || '').replace(/^\?/, ''));
    // the page shows this ID, and anybody can prepare the address
    const issue = issueId(clean(params.view, 1000));
    return issue && issue.length <= MAX_ID ? { issue: issue, design: clean(params.design, 500) } : null;
  }

  return {
    MAX_DESIGNS: MAX_DESIGNS,
    MAX_NOTE: MAX_NOTE,
    APP: APP,
    LINK_PAGE: LINK_PAGE,
    cut: cut,
    readBase: readBase,
    issueId: issueId,
    newIssueUrl: newIssueUrl,
    linkPageUrl: linkPageUrl,
    readLinkPage: readLinkPage,
    viewerUrl: viewerUrl,
    readViewer: readViewer,
    nodeId: nodeId,
    readQuery: readQuery,
    parseUrl: parseUrl,
    shortUrl: shortUrl,
    findLinks: findLinks,
    parse: parse,
    readStore: readStore,
    storeParts: storeParts,
    doneOf: doneOf,
    eventKey: eventKey,
    find: find,
    add: add,
    remove: remove,
    first: first,
    addEvent: addEvent,
    addNames: addNames,
    clean: clean,
    time: time,
    setError: setError,
    overall: overall,
    title: title,
    findNode: findNode,
    readStatus: readStatus,
    applyFigma: applyFigma,
    plain: plain,
    liveMarkdown: liveMarkdown,
    isBranch: isBranch,
    inspectUrl: inspectUrl,
    prototypeUrl: prototypeUrl
  };
});
