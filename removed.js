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
/** Somebody deletes an issue: the entries with its summary have to leave Figma, too. The scheduled rule in sync.js deletes them there. */
const entities = require('@jetbrains/youtrack-scripting-api/entities');
const { load, on } = require('./common');
const sync = require('./design-sync');
const paces = require('./paces');

exports.rule = entities.Issue.onChange({
  title: 'Take deleted issues out of Figma',
  guard: (ctx) => ctx.issue.becomesRemoved && ctx.issue.extensionProperties.fdLinked === 'yes',
  action: (ctx) => {
    const { issue } = ctx;
    const store = load(issue);
    store.items.forEach((item) => {
      sync.leave(store, item, on(ctx, 'backlinks') ? issue : null);
    });
    if (!store.left.length) return;
    sync.keepLeft(issue.project, store.left);
    paces.wish(issue.project);
  },
  runOn: { removal: true },
  requirements: {}
});
