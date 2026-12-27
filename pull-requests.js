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
/** Tells the automation about pull requests for issues with designs, so that people compare the code with the design. */
const entities = require('@jetbrains/youtrack-scripting-api/entities');
const automation = require('./automation');

exports.rule = entities.Issue.onChange({
  title: 'Notice pull requests for issues with Figma designs',
  guard: (ctx) => !!ctx.issue.pullRequests && ctx.issue.pullRequests.added.isNotEmpty() && ctx.issue.extensionProperties.fdLinked === 'yes',
  action: (ctx) => {
    const pulls = [];
    ctx.issue.pullRequests.added.forEach((pull) => pulls.push(pull));
    automation.recordPulls(ctx.issue, pulls);
  },
  requirements: {}
});
