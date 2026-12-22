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
 * Requests to the Figma REST API with the token from the app settings, and how to read the answers.
 *
 * `send` is for everything that changes YouTrack: the request goes out after the transaction, and the answer comes to an async
 * function. `ask` waits for the answer. Only endpoints that hand an answer on to a widget and change nothing use it.
 *
 * Every failure is an error with `figma`, one of: noToken, token (wrong, expired or without a scope), forbidden, notFound,
 * rate, network, figma. For rate, `until` says how long to wait, and `own` that only this file has to: a long wait is the limit
 * of the plan in which the file lives.
 */
const http = require('@jetbrains/youtrack-scripting-api/http');

const BASE = 'https://api.figma.com';
const TIMEOUT_MS = 15000;
const MAX_WAIT_MS = 7 * 24 * 3600 * 1000;
const OWN_WAIT_MS = 15 * 60 * 1000;

function failure(code, message, more) {
  return Object.assign(new Error('Figma: ' + message), { figma: code }, more);
}

function header(response, name) {
  let value = '';
  const headers = response.headers;
  if (headers && typeof headers.forEach === 'function') {
    headers.forEach((h) => {
      if (h && String(h.name).toLowerCase() === name) value = String(h.value);
    });
  }
  return value;
}

// ------------------------------------------------------------------ the pause after "too many requests"

function pausedUntil(project) {
  const until = Number(project.extensionProperties.fdPause);
  return until > Date.now() ? until : 0;
}

function pause(project, until) {
  project.extensionProperties.fdPause = String(until);
}

// ------------------------------------------------------------------ requests

const file = (key) => '/v1/files/' + encodeURIComponent(key);

const requests = {
  me: () => ({ path: '/v1/me' }),
  /** Name, version, last change and preview of a file. */
  meta: (key) => ({ path: file(key) + '/meta' }),
  /** The nodes with their parents and without their children. Figma's own app for another issue tracker asks with the same parameters. */
  nodes: (key, ids) => ({ path: file(key), query: { ids: ids.join(','), depth: '0', node_last_modified: 'true' } }),
  /** Nodes with their direct children, only with parameters from Figma's documentation. */
  children: (key, ids) => ({ path: file(key) + '/nodes', query: { ids: ids.join(','), depth: '1' } }),
  /** Pages and what is directly on them. */
  pages: (key) => ({ path: file(key), query: { depth: '2' } }),
  /** Addresses of PNG pictures by node id; null for nodes that cannot be drawn. */
  images: (key, ids, scale) => ({ path: '/v1/images/' + encodeURIComponent(key), query: { ids: ids.join(','), format: 'png', scale: String(scale) } }),
  devResources: (key, node) => ({ path: file(key) + '/dev_resources', query: { node_ids: node } }),
  addDevResource: (key, node, name, url) => ({ method: 'POST', path: '/v1/dev_resources',
    body: { dev_resources: [{ name: name, url: url, file_key: key, node_id: node }] } }),
  changeDevResource: (id, name, url) => ({ method: 'PUT', path: '/v1/dev_resources', body: { dev_resources: [{ id: id, name: name, url: url }] } }),
  removeDevResource: (key, id) => ({ method: 'DELETE', path: file(key) + '/dev_resources/' + encodeURIComponent(id) })
};

function hasToken(ctx) {
  return !!(ctx.settings && ctx.settings.figmaToken);
}

function connect(ctx, request) {
  if (!hasToken(ctx)) throw failure('noToken', 'no access token in the settings of the app');
  const connection = new http.Connection(BASE, null, TIMEOUT_MS);
  // a secret stays masked for scripts, so it goes in as it is
  connection.addHeader('X-Figma-Token', ctx.settings.figmaToken);
  if (request.body) connection.addHeader('Content-Type', 'application/json');
  return connection;
}

/** Sends the request after the transaction; YouTrack calls the async function `name` with the answer. kept: what it needs then. */
function send(ctx, request, name, kept) {
  Object.keys(kept).forEach((key) => ctx.store(key, kept[key]));
  connect(ctx, request).doAsync(request.method || 'GET', request.path, request.query || {}, request.body ? JSON.stringify(request.body) : null, name);
}

/** Sends the request and waits. project: where a pause may be noted; `ask` itself changes nothing. */
function ask(ctx, project, request) {
  const connection = connect(ctx, request);
  const until = pausedUntil(project);
  if (until) throw failure('rate', 'too many requests', { until: until });
  let response;
  try {
    response = connection.doSync(request.method || 'GET', request.path, request.query || {}, request.body ? JSON.stringify(request.body) : undefined);
  } catch (e) {
    throw notFigma('no connection', e && e.message ? e.message : e);
  }
  return read(response);
}

// ------------------------------------------------------------------ answers

/** On a Server this is mostly a proxy, a firewall or a certificate. The details go to the log, people get only `reason`. */
function notFigma(what, cause) {
  const text = String(cause || '');
  console.warn('Design Links: ' + BASE + ' cannot be reached, ' + what + (text ? ': ' + text.slice(0, 500) : ''));
  const reason = /pkix|certificat|ssl|handshake/i.test(text) ? 'certificate' : /unknownhost|resolve|name or service/i.test(text) ? 'address'
    : /tim(?:ed|e) ?out/i.test(text) ? 'timeout' : /answer|407|proxy/i.test(what + ' ' + text) ? 'proxy' : '';
  return failure('network', what, { reason: reason });
}

/** The parsed answer, or an error with `figma`. */
function read(response) {
  // code 0 or missing: the request did not get an answer
  if (!response || !response.code) {
    throw notFigma('no answer', response && response.exception ? response.exception.message || response.exception : '');
  }
  const code = response.code;
  const text = String(response.response || response.body || '');
  const page = () => notFigma('answer ' + code + ' that is not from Figma', text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim());
  if (code >= 200 && code < 300) {
    if (!text) return {};
    try {
      return JSON.parse(text);
    } catch (e) {
      throw page();
    }
  }
  if (code === 429) {
    const wait = Math.min(Math.max(Number(header(response, 'retry-after')) || 60, 1) * 1000, MAX_WAIT_MS);
    throw failure('rate', 'too many requests', { until: Date.now() + wait, own: wait > OWN_WAIT_MS });
  }
  // Figma answers with JSON, a proxy with a page of its own
  if (!/^\s*\{/.test(text)) throw page();
  if (code === 401) throw failure('token', 'token refused');
  if (code === 403) {
    // the same code for a bad token, a missing scope and a file that the account cannot open
    throw /token|scope/i.test(text) ? failure('token', 'token refused') : failure('forbidden', 'no access');
  }
  if (code === 404) throw failure('notFound', 'not found');
  throw failure('figma', 'answer ' + code, { code: code });
}

module.exports = {
  requests: requests,
  hasToken: hasToken,
  pausedUntil: pausedUntil,
  pause: pause,
  send: send,
  ask: ask,
  read: read
};
