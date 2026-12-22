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
 * Only in the package for YouTrack Server 2025.3, which has no async requests. build.py puts this function in the place of the
 * one in figma-api.js: it waits for the answer and calls the same function with it, inside the same transaction.
 */
function send(ctx, request, name, kept) {
  let response;
  try {
    response = connect(ctx, request).doSync(request.method || 'GET', request.path, request.query || {}, request.body ? JSON.stringify(request.body) : undefined);
  } catch (e) {
    response = { code: 0, headers: [], response: '', exception: e };
  }
  require('./design-sync').asyncFunctions[name]({
    settings: ctx.settings, currentUser: ctx.currentUser, response: response, load: (key) => kept[key]
  });
}
