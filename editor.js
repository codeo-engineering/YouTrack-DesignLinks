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
 * An endpoint for the plugins in the Figma editor: which issues does a file have? It is in a file of its own, because YouTrack
 * does not mix endpoints for all projects with those of a single issue or project.
 */
const search = require('@jetbrains/youtrack-scripting-api/search');
const core = require('./figma-core');
const { unique } = require('./common');

const MAX_ISSUES = 1000;
// extension properties have no index for the key of a file, so the app looks only at the issues that were updated last
const MAX_LOOKS = 5000;

/** { issues: [{ id, summary, resolved, nodes }], more }: only issues that the person can see. nodes: IDs of frames, '' for the whole file. */
function linkedIssues(ctx) {
  const key = String(ctx.request.getParameter('key') || '');
  if (!/^[0-9A-Za-z]{10,128}$/.test(key)) {
    ctx.response.code = 400;
    ctx.response.json({ error: 'key' });
    return;
  }
  const issues = [];
  let more = false;
  let looks = 0;
  search.search(null, { query: 'sort by: updated desc', extensionPropertiesQuery: { fdLinked: 'yes' } }, ctx.currentUser).find((issue) => {
    looks += 1;
    if (looks > MAX_LOOKS) more = true;
    const json = more ? '' : String(issue.extensionProperties.fdDesigns || '');
    if (json.indexOf(key) < 0) return more;
    const items = core.readStore(json).items.filter((item) => item.key === key || item.main === key);
    if (!items.length || !issue.isVisibleTo(ctx.currentUser)) return false;
    if (issues.length === MAX_ISSUES) more = true;
    else issues.push({ id: issue.id, summary: String(issue.summary || ''), resolved: !!issue.isResolved, nodes: unique(items.map((item) => item.node)) });
    return more;
  });
  ctx.response.json({ issues: issues, more: more });
}

exports.httpHandler = {
  endpoints: [{ scope: 'global', method: 'GET', path: 'file', permissions: ['READ_ISSUE'], handle: linkedIssues }]
};
