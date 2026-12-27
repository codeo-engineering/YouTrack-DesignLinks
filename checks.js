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
 * What a project knows about the Figma files that its issues link to: { key of the file: check }. So the scheduled rule can
 * take the files in turns without writing to every issue at every check.
 *   c, n   when the rule has checked the file last, and when it has looked at the frames. c is 1 when the file has to be the first one again
 *   i      when it has asked for pictures of the frames
 *   t      when it has asked in vain, because the token was refused, or a limit has stopped it twice in a row
 *   l      when a limit has stopped it
 *   v      the version of the file when it looked at the frames. '' when it has seen a newer one since then, '?' when it never had one: Figma has
 *          only refused the file so far
 *   m      when somebody has changed the file last. Not only the rule finds that out
 *   w      the rule leaves the file alone until then. r: that is a limit of Figma, so asking earlier is useless for everybody
 *   f      how often in a row nobody has answered for it, or somebody else than Figma, see putOff in design-sync.js
 *   p      a run had no request left for all frames, and the next one goes on with this one. o: the version of the file when it began
 *   x      until then Figma gets only the parameters of its documentation, because it has refused the others
 */
const core = require('./figma-core');
const { isBefore } = require('./common');

// a note about one file rewrites only the part with its key, and of two notes at the same moment mostly none is lost
const PARTS = ['fdChecks0', 'fdChecks1', 'fdChecks2', 'fdChecks3', 'fdChecks4', 'fdChecks5', 'fdChecks6', 'fdChecks7', 'fdChecks8', 'fdChecks9'];
// in each part. The parts are not of the same size, see partOf
const MAX_FILES = 500;
const HOUR_MS = 3600 * 1000;

const partOf = (key) => PARTS[key.charCodeAt(key.length - 1) % PARTS.length];

function readPart(project, part, checks) {
  const raw = core.parse(project.extensionProperties[part]);
  Object.keys(raw).forEach((key) => { if (raw[key] && typeof raw[key] === 'object') checks[key] = raw[key]; });
  return checks;
}

// without a prototype: "constructor" is a possible file key
const read = (project) => PARTS.reduce((checks, part) => readPart(project, part, checks), Object.create(null));

function store(project, part, checks, keys) {
  const kept = {};
  keys.forEach((key) => { kept[key] = checks[key]; });
  project.extensionProperties[part] = JSON.stringify(kept);
}

/** Notes something about a file. What it waits for is over then, if values do not say otherwise. */
function write(project, key, values) {
  const part = partOf(key);
  const checks = readPart(project, part, Object.create(null));
  checks[key] = Object.assign({}, checks[key], { w: 0, r: 0 }, values);
  const latest = (check) => Math.max(check.c || 0, check.w || 0, check.t || 0);
  const keys = Object.keys(checks);
  store(project, part, checks, keys.length > MAX_FILES ? keys.sort((a, b) => latest(checks[b]) - latest(checks[a])).slice(0, MAX_FILES) : keys);
}

/** Does the rule have to leave the file alone? */
const isWaiting = (check) => isBefore(check.w, check.r ? 24 * HOUR_MS : HOUR_MS);

/** Forgets files that no issue links to anymore. isLinked: tells it for a key. */
function forget(project, isLinked) {
  PARTS.forEach((part) => {
    const checks = readPart(project, part, Object.create(null));
    const keys = Object.keys(checks);
    const kept = keys.filter(isLinked);
    if (kept.length < keys.length) store(project, part, checks, kept);
  });
}

module.exports = { read: read, write: write, isWaiting: isWaiting, forget: forget };
