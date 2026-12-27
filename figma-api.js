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
 * function. `ask` waits for the answer. Only endpoints that hand it on to a widget use it, see backend.js.
 *
 * A project may use a second Figma account, for the files of another company for example. Requests with `second` go out with its token.
 *
 * Every failure is an error with `figma`, one of: noToken, token (wrong, expired or without a scope), forbidden, notFound,
 * rate, network, figma. For rate, `until` says how long to wait, and `own` that only this file has to: a long wait is the limit
 * of the plan in which the file lives. For network, `silent` says that nobody has answered at all, and `late` not in time. For token,
 * `scope` says that the token lacks a scope for this request.
 */
const web = require('./web');

const BASE = 'https://api.figma.com';
// Figma may say a week. But an administrator may have entered a better token in the meantime
const MAX_WAIT_MS = 24 * 3600 * 1000;
const OWN_WAIT_MS = 15 * 60 * 1000;

function failure(code, message, more) {
  return Object.assign(new Error('Figma: ' + message), { figma: code }, more);
}

// ------------------------------------------------------------------ who may ask when

/*
 * Figma counts the requests of a token, and all projects may share one. So the scheduled rule has a minute of its own for each project
 * in every five, and one more after "too many requests". It looks after all designs of the project. So when a limit has stopped it,
 * people wait until it has had that run: nobody can keep it from its work by asking again and again. They wait once in five minutes. When
 * the next attempt is in vain, too, others use up the limit, and a request of a person may have better luck.
 * fdPause is the time until which Figma wants no requests. fdHeld is the same for the scheduled rule alone, and nobody else writes it.
 */
const EVERY_MINUTES = 5;
const MINUTE_MS = 60 * 1000;
// a little more than a minute, because scheduled rules do not begin on the second
const NEXT_RUN_MS = 70 * 1000;
const RULE_FIRST_MS = 75 * 1000;

function pauseOf(project) {
  const times = ['fdPause', 'fdHeld'].map((name) => Number(project.extensionProperties[name]) || 0);
  // nobody waits longer: the clock of the server was wrong
  const [until, held] = times.map((time) => (time > Date.now() + OWN_WAIT_MS ? 0 : time));
  // requests of people that were on their way may have noted another time since
  return { until: Math.max(until, held), held: held, ofRule: until - held < MINUTE_MS };
}

/** Until when somebody has to wait, or 0. isRule: the scheduled rule asks. more: how much longer people wait who let others go first. */
function pausedUntil(project, isRule, more) {
  const pause = pauseOf(project);
  const until = pause.until + (isRule ? 0 : (more || 0) + (pause.ofRule ? RULE_FIRST_MS : 0));
  return until > Date.now() ? until : 0;
}

/** A number for a text, so that not everything has its turn at the same time. */
const sumOf = (text) => String(text).split('').reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9973, 7);

/** When the last minute of the project began. A round of checks begins there and may need the next minutes, too. */
function roundOf(project) {
  const minute = Math.floor(Date.now() / MINUTE_MS);
  return (minute - (minute - sumOf(project.key)) % EVERY_MINUTES) * MINUTE_MS;
}

function pause(project, until, isRule) {
  const mayHold = isRule && pauseOf(project).held < roundOf(project);
  project.extensionProperties.fdPause = String(until);
  if (mayHold) project.extensionProperties.fdHeld = String(until);
}

/** Has a limit stopped the project in the last minutes? Then people need the requests more than the rule. */
const wasPaused = (project) => Date.now() - pauseOf(project).until < EVERY_MINUTES * MINUTE_MS;

/** Is this minute one in which the scheduled rule checks the designs of the project? */
function isTurn(project) {
  const now = Date.now();
  const { until, ofRule } = pauseOf(project);
  return now - roundOf(project) < MINUTE_MS || (ofRule && now >= until && now - until < NEXT_RUN_MS);
}

// ------------------------------------------------------------------ requests

const file = (key) => '/v1/files/' + encodeURIComponent(key);

/** parts: the answer has one of them, or it is not from Figma. */
const requests = {
  me: () => ({ path: '/v1/me', parts: ['id'] }),
  /** Name, version, last change and preview of a file. */
  meta: (key) => ({ path: file(key) + '/meta', parts: ['file'] }),
  /** The nodes with their parents and without their children. Figma's own apps ask with the same parameters. */
  nodes: (key, ids) => ({ path: file(key), query: { ids: ids.join(','), depth: '0', node_last_modified: 'true' }, parts: ['document'] }),
  /** Nodes with their direct children, only with parameters from Figma's documentation. */
  children: (key, ids) => ({ path: file(key) + '/nodes', query: { ids: ids.join(','), depth: '1' }, parts: ['nodes'] }),
  /** A node with its parents and with everything inside it. */
  layers: (key, id) => ({ path: file(key), query: { ids: id }, parts: ['document'] }),
  /** All comments of a file. The only request that needs the scope file_comments:read. */
  comments: (key) => ({ path: file(key) + '/comments', parts: ['comments'] }),
  /** Pages and what is directly on them. */
  pages: (key) => ({ path: file(key), query: { depth: '2' }, parts: ['document'] }),
  /** Addresses of pictures by node id; null for nodes that cannot be drawn. format: png, or jpg for large pictures, which are about half as large then. */
  images: (key, ids, scale, format) => ({ path: '/v1/images/' + encodeURIComponent(key), query: { ids: ids.join(','), format: format || 'png', scale: String(scale) }, parts: ['images'] }),
  devResources: (key, node) => ({ path: file(key) + '/dev_resources', query: { node_ids: node }, parts: ['dev_resources'] }),
  addDevResource: (key, node, name, url) => ({ method: 'POST', path: '/v1/dev_resources',
    body: { dev_resources: [{ name: name, url: url, file_key: key, node_id: node }] }, parts: ['links_created', 'errors'] }),
  changeDevResource: (id, name, url) => ({ method: 'PUT', path: '/v1/dev_resources', body: { dev_resources: [{ id: id, name: name, url: url }] },
    parts: ['links_updated', 'errors'] }),
  removeDevResource: (key, id) => ({ method: 'DELETE', path: file(key) + '/dev_resources/' + encodeURIComponent(id) })
};

const hasToken = (ctx) => !!(ctx.settings && ctx.settings.figmaToken);

const hasSecond = (ctx) => !!(ctx.settings && ctx.settings.figmaToken2);

/** The same request from the account that can open the file: the second one, or the first. */
const from = (request, second) => Object.assign(request, { second: !!second });

/** The request with the address of Figma and the token. */
function signed(ctx, request) {
  const token = ctx.settings && ((request.second && ctx.settings.figmaToken2) || ctx.settings.figmaToken);
  if (!token) throw failure('noToken', 'no access token in the settings of the app');
  return Object.assign({ base: BASE, headers: { 'X-Figma-Token': token } }, request);
}

/** Sends the request after the transaction. answer, kept: see web.js. */
function send(ctx, request, answer, kept) {
  web.send(ctx, signed(ctx, request), answer, kept);
}

/** Sends the request and waits. project: where a pause may be noted; `ask` itself changes nothing. more: see pausedUntil. least: not before this time. */
function ask(ctx, project, request, more, least) {
  const whole = signed(ctx, request);
  const until = Math.max(pausedUntil(project, false, more), least || 0);
  if (until > Date.now()) throw failure('rate', 'too many requests', { until: until });
  let response;
  try {
    response = web.wait(whole);
  } catch (e) {
    response = { exception: e };
  }
  return read(response, request.parts);
}

// ------------------------------------------------------------------ answers

// what an error text says about the reason. A proxy that speaks no TLS comes before the certificates, because its text names SSL, too
const REASONS = [['proxy', /unrecognized ssl|plaintext|\b407\b|proxy/i], ['certificate', /pkix|certificat|ssl|handshake/i],
  ['address', /unknownhost|no such host|resolve|resolution|name or service/i], ['timeout', /tim(?:ed|e) ?out/i]];

/** On a Server this is mostly a proxy, a firewall or a certificate. The details go to the log, people get only `reason`. */
function notFigma(what, details, more) {
  console.warn('Design Links: ' + BASE + ' cannot be reached, ' + what + (details ? ': ' + details.slice(0, 500) : ''));
  return failure('network', what, more);
}

/** The parsed answer, or an error with `figma`. parts: see requests. */
function read(response, parts) {
  const code = (response && response.code) || 0;
  if (!code) {
    const cause = web.cause(response);
    const reason = REASONS.filter((one) => one[1].test(cause))[0];
    throw notFigma('no answer', cause, { silent: true, late: web.isLate(response), reason: reason ? reason[0] : '' });
  }
  const text = String(response.response || response.body || '');
  const page = () => notFigma('answer ' + code + ' that is not from Figma', text.slice(0, 5000).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(), { reason: 'proxy' });
  if (code >= 200 && code < 300) {
    let answer = null;
    try {
      answer = JSON.parse(text || '{}');
    } catch (e) {
      throw page();
    }
    if (parts && !(answer && parts.some((part) => answer[part]))) throw page();
    return answer || {};
  }
  if (code === 429) {
    const wait = web.restMs(response, MAX_WAIT_MS);
    throw failure('rate', 'too many requests', { until: Date.now() + wait, own: wait > OWN_WAIT_MS });
  }
  // Figma answers with JSON, a proxy with a page of its own
  if (!/^\s*\{/.test(text)) throw page();
  if (code === 401) throw failure('token', 'token refused');
  if (code === 403) {
    // the same code for a bad token, a missing scope and a file that the account cannot open
    throw /token|scope/i.test(text) ? failure('token', 'token refused', { scope: /scope/i.test(text) }) : failure('forbidden', 'no access');
  }
  if (code === 404) throw failure('notFound', 'not found');
  throw failure('figma', 'answer ' + code, { code: code });
}

module.exports = {
  requests: requests,
  hasToken: hasToken,
  hasSecond: hasSecond,
  from: from,
  ROUND_MS: EVERY_MINUTES * MINUTE_MS,
  RULE_FIRST_MS: RULE_FIRST_MS,
  sumOf: sumOf,
  roundOf: roundOf,
  isTurn: isTurn,
  pausedUntil: pausedUntil,
  pause: pause,
  wasPaused: wasPaused,
  send: send,
  ask: ask,
  read: read
};
