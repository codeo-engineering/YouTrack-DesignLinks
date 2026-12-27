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
/** Does what the automation of a project asks for: see automation.js. Every minute it looks at the issues in which something happened, and there are mostly none. */
const entities = require('@jetbrains/youtrack-scripting-api/entities');
const automation = require('./automation');

const NOTHING = 'created: 1970-01-01 .. 1970-01-02';

exports.rule = entities.Issue.onSchedule({
  title: 'Run the automation for Figma designs',
  // not at the same time as the check in sync.js
  cron: '30 * * * * ?',
  search: (ctx) => {
    const ids = automation.waiting(ctx);
    return ids.length ? 'issue id: ' + ids.join(', ') : NOTHING;
  },
  muteUpdateNotifications: false,
  modifyUpdatedProperties: false,
  action: automation.run,
  asyncFunctions: automation.asyncFunctions,
  requirements: {}
});
