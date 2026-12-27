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
/** What several scripts of the app need: settings, issues and the designs stored in them, the log. */
const entities = require('@jetbrains/youtrack-scripting-api/entities');
const core = require('./figma-core');

const LONGEST_DOWN_MS = 60 * 60 * 1000;

/** Without what follows "?" in addresses: the signature of a Teams workflow is there. */
function log(what, error) {
  console.warn('Design Links: ' + what + (error ? ': ' + String(error.message || error).replace(/\?\S+/g, '?…') : ''));
}

/** A setting without a value is off, as the settings page shows it: YouTrack Server 2025.3 does not apply defaults. */
function on(ctx, name) {
  return !!(ctx.settings && ctx.settings[name] === true);
}

function text(ctx, name) {
  const value = ctx.settings ? ctx.settings[name] : '';
  return typeof value === 'string' ? value.trim() : '';
}

/** The issue for which a script or an async function runs. */
const issueOf = (ctx) => ctx.issue || ctx.load('issue');

/** Another issue, or null when it is gone. */
const findIssue = (ctx, id) => (issueOf(ctx).id === id ? issueOf(ctx) : entities.Issue.findById(id));

/** What is stored about an issue, see figma-core.js. */
function load(issue) {
  const stored = issue.extensionProperties;
  return core.readStore(stored.fdDesigns, stored.fdFigma, stored.fdDone);
}

/**
 * Issues have marks by which searches find them: fdLinked, there are designs, and fdEvents, the automation has something to do. YouTrack keeps
 * the result of such a search until somebody makes or removes an extension property, and does not notice that the value of one has changed. So
 * every mark has a second property, which is made or removed whenever the mark changes. It is there as long as the mark says 'no'. Two scripts
 * at the same moment can leave a mark without it. Then it is made when the mark comes back, with the value 'new', and sync.js puts that in
 * order later.
 */
const SECOND = { fdLinked: 'fdNotLinked', fdEvents: 'fdNoEvents' };

/** Not if one script has taken the mark away while another one left it as it was, because YouTrack may have searched in between. */
const isMarked = (issue, name) => issue.extensionProperties[name] === 'yes' && issue.extensionProperties[SECOND[name]] !== 'yes';

const isIncomplete = (issue, name) => issue.extensionProperties[name] === 'no' && !issue.extensionProperties[SECOND[name]];

function secondOf(isOn, was, second) {
  if (isOn && was === 'no') return second ? null : 'new';
  if (isOn) return second === 'new' ? second : null;
  return second && was === 'yes' ? null : second || 'yes';
}

/** Returns whether that changes something. A mark that is there already is written again, because the last one of two scripts wins. */
function mark(issue, name, isOn) {
  const stored = issue.extensionProperties;
  const was = stored[name];
  const second = stored[SECOND[name]] || null;
  const next = secondOf(isOn, was, second);
  stored[name] = isOn ? 'yes' : 'no';
  if (next !== second) stored[SECOND[name]] = next;
  return next !== second || was !== stored[name];
}

/**
 * Saves what people did and what checks found out, each only when it has changed. While a check waits for Figma somebody may link
 * another design, and the check must not write the old list over the new one.
 */
function save(issue, store) {
  const stored = issue.extensionProperties;
  const before = core.storeParts(load(issue));
  const next = core.storeParts(store);
  // version 1.0.0 kept all of it in fdDesigns, so what is not written now would be lost
  if (next.figma !== before.figma || (next.designs !== before.designs && !stored.fdFigma)) stored.fdFigma = next.figma;
  if (store.filled && !stored.fdField) stored.fdField = store.filled;
  if (next.designs !== before.designs) stored.fdDesigns = next.designs;
  // only the scheduled rules take the marks away, in a run that does nothing else. When something comes in just then, sync.js finds it
  if (store.items.length || store.left.length) mark(issue, 'fdLinked', true);
  // this one is there from the first design on: when two scripts make it at the same moment, YouTrack undoes all that one of them did
  if (store.events.length || !stored.fdEvents) mark(issue, 'fdEvents', store.events.length > 0);
}

/** Saves what the automation has done. */
function saveDone(issue, store) {
  const stored = issue.extensionProperties;
  const next = core.doneOf(store, core.readStore(stored.fdDesigns, stored.fdFigma).events);
  if ((stored.fdDone || null) !== next) stored.fdDone = next;
}

// ------------------------------------------------------------------ servers that do not answer

/**
 * What a project leaves alone for some time: fdDown, { what: until }. figma: it did not answer, so nobody who only opens an issue has to wait for
 * it. entries: Figma does not let the token write Dev resources. The ID of a rule: its channel wants no more messages now. For services
 * that do not answer the scheduled rules see isSilent in turns.js.
 */
const isDown = (project, service) => isBefore(core.parse(project.extensionProperties.fdDown)[service], LONGEST_DOWN_MS);

function setDown(project, service, ms) {
  const seen = core.parse(project.extensionProperties.fdDown);
  const down = { [service]: Date.now() + ms };
  Object.keys(seen).forEach((name) => { if (name !== service && isBefore(seen[name], LONGEST_DOWN_MS)) down[name] = seen[name]; });
  project.extensionProperties.fdDown = JSON.stringify(down);
}

// ------------------------------------------------------------------ small things

/** Is it too early? Nobody has to wait longer than that. A later time is from a moment when the clock of the server was wrong. */
function isBefore(time, longest) {
  const now = Date.now();
  return time > now && time <= now + longest;
}

function unique(list) {
  return list.filter((value, i) => list.indexOf(value) === i);
}

/** An issue or a comment that not everybody can see who can see the project. */
function isRestricted(entity) {
  return !!entity.permittedGroup || (!!entity.permittedGroups && entity.permittedGroups.isNotEmpty()) ||
    (!!entity.permittedUsers && entity.permittedUsers.isNotEmpty());
}

module.exports = {
  log: log, on: on, text: text, issueOf: issueOf, findIssue: findIssue, load: load, isIncomplete: isIncomplete, isMarked: isMarked, mark: mark, save: save, saveDone: saveDone,
  isDown: isDown, setDown: setDown, isBefore: isBefore, unique: unique, isRestricted: isRestricted
};
