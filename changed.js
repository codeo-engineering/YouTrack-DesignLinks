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
 * The Dev resources in Figma show the ID and the summary of an issue. When one of them changes, or fewer people may see the issue, the
 * scheduled rule in sync.js changes them with its next run. This rule only tells it that there is something to do.
 */
const entities = require('@jetbrains/youtrack-scripting-api/entities');
const { on } = require('./common');
const paces = require('./paces');

/** Other people may see the issue now. */
const isShared = (issue) => [issue.permittedGroups, issue.permittedUsers].some((set) => !!set && (set.added.isNotEmpty() || set.removed.isNotEmpty()));

exports.rule = entities.Issue.onChange({
  title: 'Bring changes of issues to Figma',
  guard: (ctx) => {
    const { issue } = ctx;
    return issue.extensionProperties.fdLinked === 'yes' && !issue.becomesRemoved && on(ctx, 'backlinks') &&
      (issue.isChanged('summary') || issue.isChanged('project') || isShared(issue));
  },
  action: (ctx) => paces.wish(ctx.issue.project),
  requirements: {}
});
