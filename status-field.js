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
 * The custom field that shows the status of the designs of an issue, for searches and boards.
 *
 * The app writes it when the status changes; what people choose or empty stays until then. For this the issue keeps in fdField what the
 * app has written last: name and type of the field and the status. "?" in place of the status: the field has no value for it, which
 * changes when a project admin adds the values. "-": there was nothing to show. "closed" at the end: a workflow did not allow it while
 * the issue was resolved, so the field follows when it is open again.
 */
const core = require('./figma-core');
const { log, text } = require('./common');

const VALUES = { linked: 'Linked', ready: 'Ready for dev', completed: 'Completed' };
const LABELS = Object.keys(VALUES).map((status) => VALUES[status]);
const NOTHING = '-';
const CLOSED = ' closed';

/** What the field should show: { name, isList, value, note }. value: for issue.fields, null when the field should be empty. */
function wanted(ctx, issue, store) {
  const name = text(ctx, 'statusField');
  const status = core.overall(store);
  const field = name ? issue.project.findFieldByName(name) : null;
  if (!field || !status) return { name: field ? name : '', isList: true, value: null, note: NOTHING };
  const label = VALUES[status];
  // a field without a list of values takes the text
  const isList = typeof field.findValueByName === 'function';
  const value = isList ? field.findValueByName(label) || null : label;
  // somebody may delete the field and make another one with the same name
  return { name: name, isList: isList, value: value, note: name + ' ' + (field.typeName || '') + ' ' + (value ? status : '?') };
}

function keep(issue, note) {
  if (issue.extensionProperties.fdField !== note) issue.extensionProperties.fdField = note;
}

function noted(issue, store) {
  const note = issue.extensionProperties.fdField || store.filled || NOTHING;
  if (note.slice(-CLOSED.length) !== CLOSED) return note;
  return issue.isResolved ? note.slice(0, -CLOSED.length) : '';
}

/** Did a workflow refuse the last status, and it still would, because the issue is resolved? */
const isClosed = (issue) => !!issue.isResolved && String(issue.extensionProperties.fdField || '').slice(-CLOSED.length) === CLOSED;

/** Has the status changed since the app has written it last? */
const isDue = (ctx, issue, store) => wanted(ctx, issue, store).note !== noted(issue, store);

/** Writes the status if it is due. Another workflow may refuse that; then YouTrack undoes everything that the script has done. */
function write(ctx, issue, store) {
  const next = wanted(ctx, issue, store);
  if (next.note === noted(issue, store)) return;
  try {
    const now = next.name ? issue.fields[next.name] : null;
    const current = (now && typeof now === 'object' ? now.name : now) || null;
    // a project may use a field of this name for values or words of its own. Nobody gets those back once they are gone
    const mayGo = !current || LABELS.indexOf(current) >= 0 || (next.isList && !!next.value);
    if (mayGo && current !== (next.value ? next.value.name || next.value : null)) issue.fields[next.name] = next.value;
  } catch (e) {
    log('the field "' + next.name + '" of ' + issue.id + ' was not set', e);
  }
  keep(issue, next.note);
}

/** The field cannot be written, so it stays as it is until the status changes again, or until a resolved issue is open again. */
function skip(ctx, issue, store) {
  log('the field "' + text(ctx, 'statusField') + '" of ' + issue.id + ' was not set, because a workflow does not allow it');
  keep(issue, wanted(ctx, issue, store).note + (issue.isResolved ? CLOSED : ''));
}

/** Somebody wants an empty field to be filled again. */
function refill(ctx, issue) {
  const name = text(ctx, 'statusField');
  if (name && issue.project.findFieldByName(name) && !issue.fields[name]) keep(issue, NOTHING);
}

module.exports = { VALUES: VALUES, isClosed: isClosed, isDue: isDue, write: write, skip: skip, refill: refill };
