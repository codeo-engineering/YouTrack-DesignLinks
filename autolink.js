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
 * waits for Figma: names and previews come when somebody opens the issue, or with the next run of the scheduled rule.
 *
 * The same people as in the panel can link designs: those who may update issues of the project. Only links that this edit adds
 * count. Otherwise somebody who corrects a typo or quotes a comment would link, with their own rights, what a stranger wrote before.
 */
const entities = require('@jetbrains/youtrack-scripting-api/entities');
const automation = require('./automation');
const core = require('./figma-core');
const { isRestricted, load, on, save } = require('./common');
const sync = require('./design-sync');
const paces = require('./paces');

const mayLink = (person, issue) => !!person && person.hasPermission('UPDATE_ISSUE', issue.project);

/**
 * The links of a text that were not in the text before. When its writer may not link designs, a file that the text named before is
 * not new either: whoever puts the missing space into "…/KEY,please" adds nothing.
 */
function newLinks(issue, writer, text, before) {
  const was = String(before || '');
  const old = Object.create(null);
  // all of them: a link beyond the limit of an issue is not new when another one makes room for it
  core.findLinks(was, Infinity).forEach((link) => { old[link.id] = true; });
  const trusted = mayLink(writer, issue);
  // also a key that a line break or an invisible sign divides
  const keys = was.replace(/[^0-9A-Za-z]/g, '');
  return core.findLinks(text, Infinity).filter((link) => !old[link.id] && (trusted || keys.indexOf(link.main) < 0));
}

exports.rule = entities.Issue.onChange({
  title: 'Link Figma designs from descriptions and comments',
  guard: (ctx) => {
    const issue = ctx.issue;
    // while somebody creates an issue, only becomesReported is true; isReported comes with the next change
    return on(ctx, 'autoLink') && (issue.becomesReported || (issue.isReported &&
      (issue.isChanged('description') || issue.comments.added.isNotEmpty() || issue.editedComments.isNotEmpty()))) && mayLink(ctx.currentUser, issue);
  },
  action: (ctx) => {
    const issue = ctx.issue;
    let links = [];
    if (issue.becomesReported) links = core.findLinks(issue.description);
    else if (issue.isChanged('description')) links = newLinks(issue, issue.reporter, issue.description, issue.oldValue('description'));
    // everybody who can read the issue sees the panel, so designs from restricted comments stay out of it
    issue.comments.added.forEach((comment) => {
      if (!isRestricted(comment) && !automation.hasWritten(issue.project, comment.text)) links = links.concat(core.findLinks(comment.text));
    });
    issue.editedComments.forEach((comment) => {
      if (!isRestricted(comment) && comment.isChanged('text')) {
        links = links.concat(newLinks(issue, comment.author, comment.text, comment.oldValue('text')));
      }
    });
    if (!links.length) return;

    const store = load(issue);
    const added = sync.add(ctx, issue, store, links.filter((link) => store.gone.indexOf(link.id) < 0), ctx.currentUser.login, 'text');
    if (!added.length) return;
    save(issue, store);
    paces.wish(issue.project);
  },
  requirements: {}
});
