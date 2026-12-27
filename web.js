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
 * Sends requests to other servers. Only this file does: for figma-api.js to Figma, and for messages.js to Slack and Microsoft Teams.
 *
 * Request: { base, path, method, query, headers, bearer, body }. A secret from the settings stays masked for scripts, so it goes in as
 * it is: in headers, as bearer, or as a value of query. body becomes JSON.
 */
const http = require('@jetbrains/youtrack-scripting-api/http');

const TIMEOUT_MS = 15000;
// Do scripts wait in send and later, as in the package for YouTrack Server 2025.3? Then a run that changes the list of designs sends
// nothing, because it would undo what other people do with the list in the meantime
const WAITS = false;

function connect(request) {
  const connection = new http.Connection(request.base, null, TIMEOUT_MS);
  Object.keys(request.headers || {}).forEach((name) => connection.addHeader(name, request.headers[name]));
  if (request.bearer) connection.bearerAuth(request.bearer);
  if (request.body) connection.addHeader('Content-Type', 'application/json; charset=utf-8');
  return connection;
}

const payload = (request) => (request.body ? JSON.stringify(request.body) : null);

/**
 * Why a request got no answer. YouTrack tells it only in the text of the response: "Failed to execute the request. Exception is …".
 * Without an answer there is no code.
 */
function cause(response) {
  const exception = response && response.exception;
  const text = String((exception && (exception.message || exception)) || response || '');
  return /^\[object/.test(text) ? '' : text.replace(/^[^]*Exception is\s+/, '').trim();
}

/** A header of the answer, or ''. */
function header(response, name) {
  let value = '';
  const headers = response && response.headers;
  if (headers && typeof headers.forEach === 'function') {
    headers.forEach((h) => {
      if (h && String(h.name).toLowerCase() === name) value = String(h.value);
    });
  }
  return value;
}

/** How long a service that got too many requests wants to be left alone. */
const restMs = (response, longest) => Math.min(Math.max(Number(header(response, 'retry-after')) || 60, 1) * 1000, longest);

/** The service got the request, or could have got it, but there was no answer in time. */
const isLate = (response) => /tim(?:ed|e)[ -]?out/i.test(cause(response)) && !/connect/i.test(cause(response));

/** Sends the request and waits. */
function wait(request) {
  return connect(request).doSync(request.method || 'GET', request.path || '', request.query || {}, payload(request) || undefined);
}

/** Keeps what an async function needs. */
const keep = (ctx, kept) => Object.keys(kept).forEach((key) => ctx.store(key, kept[key]));

/**
 * Sends the request after the transaction; then YouTrack calls the async function with the answer. answer: { name, run }, the function
 * and its name in asyncFunctions. kept: what it needs then.
 */
function send(ctx, request, answer, kept) {
  keep(ctx, kept);
  connect(request).doAsync(request.method || 'GET', request.path || '', request.query || {}, payload(request), answer.name);
}

/** Calls the async function after the transaction, so many milliseconds later. It takes the place of a call with the same mark that is not due yet. */
function later(ctx, step, ms, kept, mark) {
  keep(ctx, kept);
  ctx.invokeAsync(step.name, ms, step.name + mark);
}

module.exports = { WAITS: WAITS, TIMEOUT_MS: TIMEOUT_MS, send: send, later: later, wait: wait, cause: cause, isLate: isLate, restMs: restMs };
