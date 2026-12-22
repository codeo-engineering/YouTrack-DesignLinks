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
 * Adds designs that people link to in the description or in a comment. The rule sends no requests, so saving an issue never
 * waits for Figma: names and previews come when somebody opens the issue, or with the scheduled rule.
 *
 * The same people as in the panel can link designs: those who may update issues of the project. Only links that this edit adds
 * count. Otherwise somebody who corrects a typo would link, with their own rights, what a stranger wrote before.
 */
const entities = require('@jetbrains/youtrack-scripting-api/entities');
const core = require('./figma-core');
const sync = require('./design-sync');

function canLink(ctx) {
  return !!ctx.currentUser && ctx.currentUser.hasPermission('UPDATE_ISSUE', ctx.issue.project);
}

/** The links of a text that were not in the text before. */
function newLinks(text, before) {
  // all of them: a link beyond the limit of an issue is not new when another one makes room for it
  const old = core.findLinks(before, Infinity).map((link) => link.id);
  return core.findLinks(text, Infinity).filter((link) => old.indexOf(link.id) < 0);
}

exports.rule = entities.Issue.onChange({
  title: 'Link Figma designs from descriptions and comments',
  guard: (ctx) => {
    const issue = ctx.issue;
    // while somebody creates an issue, only becomesReported is true; isReported comes with the next change
    return sync.on(ctx, 'autoLink') && (issue.becomesReported || (issue.isReported &&
      (issue.isChanged('description') || issue.comments.added.isNotEmpty() || issue.editedComments.isNotEmpty()))) && canLink(ctx);
  },
  action: (ctx) => {
    const issue = ctx.issue;
    let links = [];
    if (issue.becomesReported) links = core.findLinks(issue.description);
    else if (issue.isChanged('description')) links = newLinks(issue.description, issue.oldValue('description'));
    // everybody who can read the issue sees the panel, so designs from restricted comments stay out of it
    issue.comments.added.forEach((comment) => {
      if (!sync.isRestricted(comment)) links = links.concat(core.findLinks(comment.text));
    });
    issue.editedComments.forEach((comment) => {
      if (!sync.isRestricted(comment) && comment.isChanged('text')) links = links.concat(newLinks(comment.text, comment.oldValue('text')));
    });
    if (!links.length) return;

    const store = sync.load(issue);
    const added = links.filter((link) => store.gone.indexOf(link.id) < 0 &&
      core.add(store, link, { now: Date.now(), by: ctx.currentUser.login, source: 'text' }));
    if (!added.length) return;
    sync.setField(ctx, issue, store);
    sync.save(issue, store);
  },
  requirements: {}
});
