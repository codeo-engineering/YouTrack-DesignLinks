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
 * Keeps designs up to date while nobody looks at them. Figma's webhooks cannot be used for this: YouTrack accepts requests to
 * an app only from signed-in users, and Figma cannot sign in.
 *
 * A run takes the files that were checked longest ago. Each file belongs to one of the issues that link to it, its home: the
 * rule runs for the homes, asks once for each file, and gives the result to all issues of the project that link to it.
 */
const entities = require('@jetbrains/youtrack-scripting-api/entities');
const search = require('@jetbrains/youtrack-scripting-api/search');
const sync = require('./design-sync');

const MAX_HOMES = 8;
const MAX_FAILED = 2;
// Figma allows 10 to 20 of these requests a minute, and people who open issues need some of them
const FILE_REQUESTS = 8;
const FILE_AGE_MS = 8 * 60 * 1000;
const NODE_AGE_MS = 30 * 60 * 1000;
const RESOLVED_AGE_MS = 24 * 3600 * 1000;
const NOTHING = 'created: 1970-01-01 .. 1970-01-02';

const waits = (entry, now) => entry.wait > now;

/** { homes: [ID of an issue], files: [{ key, home, rows }] }: what is due now, the most urgent first. */
function plan(project, now) {
  const checks = sync.readChecks(project);
  const files = Object.create(null);
  const homes = [];
  search.search(project, { query: '', extensionPropertiesQuery: { fdLinked: 'yes' } }).forEach((issue) => {
    const store = sync.load(issue);
    if (store.events.length || store.left.some((entry) => !waits(entry, now))) homes.push(issue.id);
    store.items.forEach((item) => {
      const file = files[item.key] || (files[item.key] = { key: item.key, home: issue.id, rows: [], fresh: false, open: false, failed: true });
      file.rows.push([issue.id, item.id]);
      file.fresh = file.fresh || !item.checked;
      file.open = file.open || !issue.isResolved;
      file.failed = file.failed && !!item.err;
    });
  });
  const last = (file) => (file.fresh ? 0 : (checks[file.key] || {}).c || 0);
  const due = Object.keys(files).map((key) => files[key])
    .filter((file) => !((checks[file.key] || {}).w > now) && now - last(file) >= (file.open ? FILE_AGE_MS : RESOLVED_AGE_MS))
    .sort((a, b) => last(a) - last(b));
  // links to files that do not exist must not keep the others waiting
  const good = due.filter((file) => !file.failed).map((file) => file.home);
  const failed = sync.unique(due.filter((file) => file.failed).map((file) => file.home)).slice(0, MAX_FAILED);
  return {
    files: due,
    homes: sync.unique(homes.slice(0, MAX_HOMES).concat(sync.unique(good).slice(0, MAX_HOMES - failed.length), failed))
  };
}

function run(ctx) {
  const issue = ctx.issue;
  const now = Date.now();
  const store = sync.load(issue);
  if (store.events.length) {
    sync.announce(ctx, issue, store);
    sync.save(issue, store);
  }
  const todo = store.left.filter((entry) => !waits(entry, now)).map((entry) => ({ t: 'drop', issue: issue.id, main: entry.main, dev: entry.dev }));
  const work = plan(issue.project, now);
  work.files.forEach((file) => {
    if (file.home === issue.id) todo.push({ t: 'meta', key: file.key, rows: file.rows });
  });
  if (!todo.length) return;
  sync.start(ctx, {
    rule: true, nodeAge: NODE_AGE_MS, files: Math.max(1, Math.floor(FILE_REQUESTS / Math.max(work.homes.length, 1))), todo: todo
  });
}

exports.rule = entities.Issue.onSchedule({
  title: 'Update linked Figma designs',
  cron: '0 0/10 * * * ?',
  search: (ctx) => {
    const homes = plan(ctx.project, Date.now()).homes;
    return homes.length ? 'issue id: ' + homes.join(', ') : NOTHING;
  },
  muteUpdateNotifications: false,
  modifyUpdatedProperties: false,
  action: run,
  asyncFunctions: sync.asyncFunctions,
  requirements: {}
});
