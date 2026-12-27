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
 * Sends a request again when two scripts of the app have stored something for the first time at the same moment, for example because two people
 * have opened a new issue. YouTrack undoes what the second script did. The next time it finds the place there.
 */
import { problemOf } from './i18n.js';

const TRIES = 3;
const PAUSE_MS = 400;

export async function again(send) {
  for (let n = 1; ; n++) {
    try {
      return await send();
    } catch (e) {
      if (n === TRIES || !problemOf(e).isClash) throw e;
      await new Promise((resolve) => { setTimeout(resolve, PAUSE_MS * (n + Math.random()) / 2); });
    }
  }
}
