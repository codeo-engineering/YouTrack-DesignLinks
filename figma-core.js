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
 * Store of an issue (JSON in the extension property fdDesigns)
 *   { v: 1, items: [Item], gone: [id], events: [{ type, id, at }], left: [{ main, node, dev, devFor, at, wait }], busy, problem }
 *   gone     designs that somebody removed: the auto-link rule does not add them again
 *   events   what the scheduled rule still has to announce: 'ready' | 'changed'
 *   left     Dev resources in Figma that have to go: of removed designs, or of all after 'backlinks' was switched off
 *   busy     when the check that somebody asked for started (epoch ms), 0 when it is done
 *   filled   name and type of the custom field in which the app has written the status. From then on, what people choose there
 *            stays until the status changes
 *   problem  what stopped that check: null or { code, until }
 * Item
 *   { id, key, main, node, kind, slug, url,        from the link; key is the branch key for links to a branch
 *     title, file, type,                           names of the node and the file, node type
 *     status,                                      '' | 'ready' | 'completed'
 *     at, by,                                      last change in Figma (epoch ms), name of the person
 *     thumb, thumbAt, w,                           address of the preview, when it was made, width of the design
 *     version, checked, nodeAt,                    file version, last check of the file and of the node
 *     dev, devFor,                                 Dev resource in Figma; its address and name. '' | id | 'failed' |
 *                                                  'exists': one was there already | 'other': it belongs to a person
 *     devWait, devNot,                             not before this time (epoch ms), because Figma refused this address and name
 *     err,                                         '' | 'notFound' | 'forbidden'
 *     added, addedBy, source }                     source: 'panel' | 'text' | 'figma'
 */
(function (root, factory) {
  const core = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = core;
  else root.FigmaCore = core;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  const MAX_DESIGNS = 30;
  const SAME_CHANGE_MS = 2 * 60 * 1000;
  const KINDS = ['file', 'design', 'proto', 'board', 'slides', 'deck', 'make'];
  const KEY = '[0-9A-Za-z]{10,128}';
  const LINK_RE = new RegExp('^https?://(?:www\\.|embed\\.)?figma\\.com/(' + KINDS.join('|') + ')/(' + KEY + ')' +
    '(?:/branch/(' + KEY + '))?(?:/([^/?#]*))?/?(?:\\?([^#]*))?(?:#.*)?$', 'i');
  const EMBED_RE = /^https?:\/\/(?:www\.)?figma\.com\/embed\?([^#]*)/i;
  // names of files may have brackets and apostrophes: /UI-Kit-(Community)?node-id=5-3. A single bracket ends a link in
  // Markdown, and an apostrophe after the "?" is not part of it (…?node-id=5-3'e in Turkish)
  const FIND_RE = /https?:\/\/(?:www\.|embed\.)?figma\.com\/(?:[^\s<>()[\]"'`|\\?#]|\([^\s<>()[\]"'`|\\]*\)|'(?=\w))+(?:[?#](?:[^\s<>()[\]"'`|\\]|\([^\s<>()[\]"'`|\\]*\))*)?/gi;
  const NODE_RE = /^I?\d+:\d+(?:;\d+:\d+)*$/;
  // parts of a prototype link that decide what people see
  const PROTO_PARAMS = ['page-id', 'starting-point-node-id', 'scaling'];

  function decode(text) {
    try {
      return decodeURIComponent(String(text).replace(/\+/g, ' '));
    } catch (e) {
      return '';
    }
  }

  /** Shortens without leaving half an emoji, which encodeURIComponent refuses. */
  function cut(text, max) {
    return String(text).slice(0, max).replace(/[\ud800-\udbff]$/, '');
  }

  /** Names from outside: one line, without control characters and signs that reverse the direction of the text. */
  function clean(text, max) {
    return cut((typeof text === 'string' ? text : '').slice(0, 2000)
      .replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, ' ').replace(/\s+/g, ' ').trim(), max);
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
    const id = String(text || '').replace(/(\d)-(?=\d)/g, '$1:');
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
    const slug = cut(decode(m[4] || '').replace(/-+/g, ' ').trim(), 200);
    const params = readQuery(m[5]);
    const node = nodeId(params['node-id']);
    const query = [];
    if (node) query.push('node-id=' + encodeURIComponent(node.replace(/:/g, '-')));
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

  /** All different designs that a text links to, in the order of the text. max: not more than these. */
  function findLinks(text, max) {
    // without a prototype: "constructor" is a possible file key
    const seen = Object.create(null);
    const links = [];
    (String(text || '').match(FIND_RE) || []).forEach((raw) => {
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

  function readStore(text) {
    let raw = null;
    try {
      raw = JSON.parse(text || 'null');
    } catch (e) {
      raw = null;
    }
    const list = (value) => (Array.isArray(value) ? value : []);
    raw = raw && typeof raw === 'object' ? raw : {};
    return {
      v: 1,
      items: list(raw.items).filter((i) => i && typeof i.id === 'string' && typeof i.key === 'string' && /^https:\/\/www\.figma\.com\//.test(i.url)),
      gone: list(raw.gone).filter((id) => typeof id === 'string'),
      events: list(raw.events).filter((e) => e && typeof e.id === 'string'),
      left: list(raw.left).filter((l) => l && typeof l.main === 'string' && typeof l.dev === 'string'),
      filled: typeof raw.filled === 'string' ? raw.filled : '',
      busy: Number(raw.busy) || 0,
      problem: raw.problem && typeof raw.problem.code === 'string' ? { code: raw.problem.code, until: Number(raw.problem.until) || 0 } : null
    };
  }

  function find(store, id) {
    return store.items.filter((item) => item.id === id)[0] || null;
  }

  function newItem(link, info) {
    return {
      id: link.id, key: link.key, main: link.main, node: link.node, kind: link.kind, slug: link.slug, url: link.url,
      title: '', file: '', type: '', status: '', at: 0, by: '', thumb: '', thumbAt: 0, w: 0,
      version: '', checked: 0, nodeAt: 0, dev: '', devFor: '', devWait: 0, devNot: '', err: '',
      added: info.now, addedBy: info.by || '', source: info.source
    };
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

  function addEvent(store, type, id, now) {
    store.events = store.events.filter((e) => !(e.id === id && e.type === type)).concat({ type: type, id: id, at: now }).slice(-20);
  }

  /** Names that the Figma plugin sends along. They only fill what Figma has not told the app itself. */
  function addNames(item, names) {
    const given = names && typeof names === 'object' ? names : {};
    if (!item.file) item.file = clean(given.file, 300);
    if (!item.title && item.node) item.title = clean(given.title, 300);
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
   * Returns { changed, ready }: what happened since the last check (nothing on the first one).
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
    return {
      changed: known && before.at > 0 && item.at > before.at,
      ready: known && item.status === 'ready' && before.status !== 'ready'
    };
  }

  // ------------------------------------------------------------------ texts for YouTrack

  /** Text of other people inside Markdown: no formatting, no links, no mentions. */
  function plain(text) {
    return String(text || '').replace(/\s+/g, ' ').replace(/[\\`*_{}[\]()#+!|<>~]/g, '\\$&').replace(/@/g, '@\u200b')
      .replace(/:\/\//g, ':\u200b//').trim();
  }

  /**
   * Markdown that YouTrack turns into Figma's live view. YouTrack embeds links to designs and prototypes, and
   * figma.com/embed for everything else.
   */
  function liveMarkdown(item) {
    const url = item.kind === 'design' || item.kind === 'proto' ? item.url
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
   * stays, because YouTrack Server can live in one: https://company.com/youtrack. Returns '' for anything else.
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
    const m = /^(?:https?:\/\/\S+\/(?:issues?|tickets)\/)?([^\s\/\\?#:"'-]+-\d+)(?:[\/?#]\S*)?$/i.exec(String(text || '').trim());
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

  return {
    MAX_DESIGNS: MAX_DESIGNS,
    APP: APP,
    LINK_PAGE: LINK_PAGE,
    cut: cut,
    readBase: readBase,
    issueId: issueId,
    newIssueUrl: newIssueUrl,
    linkPageUrl: linkPageUrl,
    readLinkPage: readLinkPage,
    nodeId: nodeId,
    parseUrl: parseUrl,
    findLinks: findLinks,
    readStore: readStore,
    find: find,
    add: add,
    remove: remove,
    addEvent: addEvent,
    addNames: addNames,
    clean: clean,
    setError: setError,
    overall: overall,
    title: title,
    findNode: findNode,
    readStatus: readStatus,
    applyFigma: applyFigma,
    plain: plain,
    liveMarkdown: liveMarkdown
  };
});
