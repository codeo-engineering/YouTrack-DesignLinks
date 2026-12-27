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
 * The app's own page in a window of its own, on YouTrack Server 2025.3. That version does not tell a page its address, so the page asks
 * the window with the issue, which has opened it. The two listen only to each other, so that other pages learn nothing.
 */
// build.py writes true into the package for YouTrack Server 2025.3
export const IS_2025 = false;
const ASKS = 'design-links: which design?';
const WAIT_MS = 1500;
// the bars of the browser and of YouTrack
const BARS = 190;
const LEAST = 480;

/** Opens the page and answers it as long as this window is there. */
export function openPage(address) {
  const page = window.open(address, '_blank');
  window.addEventListener('message', ({ data, source }) => {
    if (data === ASKS && page && source && source.parent === page) source.postMessage({ [ASKS]: address.replace(/^[^?]*\?/, '').replace(/(^|&)app_/g, '$1') }, '*');
  });
}

/** On the page: what the window that has opened it has put into the address, or ''. */
export function askForAddress() {
  const opener = window.parent.opener;
  if (!opener) return Promise.resolve('');
  return new Promise((resolve) => {
    const late = setTimeout(() => answer(''), WAIT_MS);
    function answer(text) {
      clearTimeout(late);
      window.removeEventListener('message', hear);
      resolve(text);
    }
    function hear({ data, source }) {
      if (source === opener && data && typeof data[ASKS] === 'string') answer(data[ASKS]);
    }
    window.addEventListener('message', hear);
    opener.postMessage(ASKS, '*');
  });
}

/** Newer versions give the page the whole window. This one makes it as high as its content, so the content has to be as high as the window. */
export function fillWindow() {
  if (!IS_2025) return;
  const fill = () => { document.documentElement.style.height = Math.max(window.outerHeight - BARS, LEAST) + 'px'; };
  window.addEventListener('resize', fill);
  fill();
}
