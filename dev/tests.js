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
/** Tests of the backend against the fake YouTrack and Figma. dev/test.py runs them; or open dev/test.html. */
import { createWorld, MINUTE } from './world.js';

// test.html?old: the package for YouTrack Server 2025.3
const OLD = new URLSearchParams(location.search).has('old');

const SHOP = 'https://www.figma.com/design/ShopAppKey0000000000001/Shop-app';
const SITE = 'https://www.figma.com/design/WebsiteKey00000000000002/Website';
const PRIVATE = 'https://www.figma.com/design/PrivateKey00000000000003/Secret';
const tests = [];
const test = (name, run) => tests.push([name, run]);
const show = (value) => JSON.stringify(value);
function is(actual, expected, what = '') {
  if (show(actual) !== show(expected)) throw new Error(`${what} expected ${show(expected)}, got ${show(actual)}`);
}
/** What the panel does: a request, and the state after Figma has answered. Refusals come as { error, status, until }. */
function post(w, issue, path, body) {
  let answer;
  try {
    answer = w.request(issue, 'backend/designs/' + path, { method: 'POST', body });
  } catch (e) {
    if (!e.data) throw e;
    return { ...e.data, status: e.status };
  }
  w.flush();
  return answer.items ? { ...answer, ...w.request(issue, 'backend/designs') } : answer;
}
const status = (w) => w.request(w.project, 'backend/project/status');
const file = (w, key = 'ShopAppKey0000000000001') => w.figma.files[key];
const frameOf = (w, n = 0) => file(w).pages[0].children[n];
/** Minutes later: several issues, but the checks of the project only once. */
function later(w, minutes, issues) {
  issues.forEach((issue, i) => { const kept = w.project.extensionProperties.fdChecks; w.age(issue, minutes); if (i) w.project.extensionProperties.fdChecks = kept; });
}
const calls = (w, part) => w.figma.log.filter((c) => (c.method + ' ' + c.path).includes(part)).length;
function refused(run) {
  try { run(); } catch (e) { return e.status || e.message; }
  return 'allowed';
}

test('reads links to designs', ({ core }) => {
  const a = core.parseUrl(SHOP + '?node-id=5-3&t=abcDEF-1&m=dev');
  is([a.id, a.node, a.kind, a.url], ['ShopAppKey0000000000001/5:3', '5:3', 'design', SHOP + '?node-id=5-3']);
  is(core.parseUrl('https://www.figma.com/file/ShopAppKey0000000000001/Shop-app').id, 'ShopAppKey0000000000001', 'old address');
  is(core.parseUrl('figma.com/board/ShopAppKey0000000000001/Plan').kind, 'board', 'without https');
  const branch = core.parseUrl('https://www.figma.com/design/ShopAppKey0000000000001/branch/BranchKey0000000000009/Shop?node-id=1-2');
  is([branch.key, branch.main], ['BranchKey0000000000009', 'ShopAppKey0000000000001'], 'branch');
  is(core.parseUrl('https://www.figma.com/embed?embed_host=share&url=' + encodeURIComponent(SHOP + '?node-id=5-3')).id, a.id, 'embed');
  is(core.parseUrl(SHOP + '?node-id=I5-3%3B7-2').node, 'I5:3;7:2', 'instance');
  is(core.parseUrl('https://www.figma.com/proto/ShopAppKey0000000000001/Shop?node-id=5-3&starting-point-node-id=5%3A3&hide-ui=1').url,
    'https://www.figma.com/proto/ShopAppKey0000000000001/Shop?node-id=5-3&starting-point-node-id=5%3A3', 'prototype');
});

test('reads the address of a YouTrack, Cloud and Server', ({ core }) => {
  const cases = {
    'https://acme.youtrack.cloud/dashboard?id=1': 'https://acme.youtrack.cloud',
    'acme.youtrack.cloud': 'https://acme.youtrack.cloud',
    'https://acme.myjetbrains.com': 'https://acme.myjetbrains.com/youtrack',
    'https://acme.myjetbrains.com/youtrack/issue/A-1/Some-text': 'https://acme.myjetbrains.com/youtrack',
    'https://Company.com/tools/YouTrack/issues?q=x#y': 'https://company.com/tools/YouTrack',
    'http://youtrack.intern:8080/agiles/83-1/current': 'http://youtrack.intern:8080',
    'http://youtrack/newIssue': 'http://youtrack',
    'https://acme.youtrack.cloud/whiteboards/1-2': 'https://acme.youtrack.cloud',
    'https://company.com/help/issues': 'https://company.com/help',
    'youtrack:8080': 'https://youtrack:8080',
    'https://10.1.2.3:8443/projects/SHOP': 'https://10.1.2.3:8443',
    'http://[fd00::12]:8080/issues': 'http://[fd00::12]:8080',
    '  https://youtrack.example.com/  ': 'https://youtrack.example.com'
  };
  Object.keys(cases).forEach((text) => is(core.readBase(text), cases[text], text));
  ['', 'x', 'youtrack', 'javascript:alert(1)', 'ftp://a.com', 'https://', 'https://user:pw@evil.com/x', 'https://a.com:port', 'https://a b.com', 'data:text/html,x']
    .forEach((text) => is(core.readBase(text), '', text));
});

test('reads issue IDs', ({ core }) => {
  is(['SHOP-42', ' shop-42 ', 'https://company.com/youtrack/issue/SHOP-42/Pay?x=1#c', 'http://yt:8080/issue/A_B2-7'].map(core.issueId), ['SHOP-42', 'shop-42', 'SHOP-42', 'A_B2-7']);
  is(['', 'pay', 'SHOP-', 'SHOP 42', 'https://company.com/SHOP-42', 'UTF-8 text'].map(core.issueId), ['', '', '', '', '', '']);
});

test('reads every address that YouTrack gives to an issue', ({ core }) => {
  const base = 'https://company.com/youtrack/';
  is(['issues/SHOP-42', 'projects/SHOP/issues/SHOP-42/Pay-with-a-card', 'tickets/SHOP-42', 'projects/SHOP/tickets/SHOP-42?x=1'].map((p) => core.issueId(base + p)),
    ['SHOP-42', 'SHOP-42', 'SHOP-42', 'SHOP-42']);
  is(['issues/SHOP?q=1', 'projects/SHOP/issues', 'agiles/83-1/current'].map((p) => core.issueId(base + p)), ['', '', '']);
});

test('the layer stays linked whatever the file is called', (w) => {
  const file = 'https://www.figma.com/design/ShopAppKey0000000000001/';
  ["Shop app (Copy)", "Ayse's file", 'Login :)', 'a (b', '((x))', "it's (v2)!"].forEach((name) => {
    const link = w.core.parseUrl(file + encodeURIComponent(name) + '?node-id=5-3');
    const text = new URL(w.core.newIssueUrl('https://a.com', '', [{ url: link.url, title: 'Payment' }]).url).searchParams.get('description');
    is(w.core.findLinks(text).map((l) => l.id), ['ShopAppKey0000000000001/5:3'], name);
    is(w.core.findLinks(w.core.liveMarkdown({ ...link, title: 'Payment' })).map((l) => l.id), ['ShopAppKey0000000000001/5:3'], name + ', live view');
    is(link.slug, name.replace(/-+/g, ' '), name + ', name');
  });
  // links as people paste them
  const ids = (text) => w.core.findLinks(text).map((l) => l.id);
  const node = 'ShopAppKey0000000000001/5:3';
  is(ids(file + 'UI-Kit-(Community)?node-id=5-3'), [node], 'raw brackets');
  is(ids('(see ' + file + 'UI-Kit-(Community)?node-id=5-3) and [x](' + SITE + '?node-id=1-2)'), [node, 'WebsiteKey00000000000002/1:2'], 'inside brackets');
  is(ids(SHOP + "?node-id=5-3'e bakın, '" + SITE + "?node-id=1-2'"), [node, 'WebsiteKey00000000000002/1:2'], 'Turkish suffix and quotes');
  is(ids(SHOP + "'e bakın"), ['ShopAppKey0000000000001'], 'suffix without a layer');
  is(ids('https://www.figma.com/embed?embed_host=share&url=' + encodeURIComponent(file + 'Kit-(Community)?node-id=5-3')), [node], 'embed');
});

test('a link in the name of a layer links nothing', ({ core }) => {
  const designs = [{ url: SHOP + '?node-id=5-3', title: 'Flow: ' + SITE + '?node-id=1-2' }];
  const text = new URL(core.newIssueUrl('https://a.com', '', designs).url).searchParams.get('description');
  is(core.findLinks(text).map((l) => l.id), ['ShopAppKey0000000000001/5:3']);
  is(core.findLinks(core.liveMarkdown({ ...core.parseUrl(designs[0].url), title: designs[0].title })).length, 1, 'live view');
});

test('names in every script fit, and no emoji is cut in half', ({ core }) => {
  const names = { chinese: '付'.repeat(300), russian: 'Ж'.repeat(300), turkish: 'ş'.repeat(300), emoji: 'a' + '😀'.repeat(200), late: 'a'.repeat(119) + '😀b', signs: '(@#*'.repeat(80) };
  Object.keys(names).forEach((key) => {
    const name = names[key];
    [name, 'x'].forEach((fileName) => {
      const url = core.parseUrl('https://www.figma.com/design/ShopAppKey0000000000001/' + encodeURIComponent(fileName) + '?node-id=5-3').url;
      [core.newIssueUrl('https://company.example.com/youtrack', 'SHOP', [{ url, title: name }]), core.linkPageUrl('https://company.example.com/youtrack', fileName, [{ url, title: name }])].forEach((made) => {
        is([made.url.length <= 1900, made.left], [true, 0], key + ' ' + made.url.length);
        is(core.findLinks(decodeURIComponent(made.url.split('description=')[1] || '') || new URL(made.url).searchParams.get('app_url')).map((l) => l.id), ['ShopAppKey0000000000001/5:3'], key);
      });
    });
  });
  is(core.parseUrl('https://www.figma.com/design/ShopAppKey0000000000001/' + encodeURIComponent('a'.repeat(199) + '😀')).slug.length, 199, 'long name of a file');
  is(core.parseUrl('https://www.figma.com/proto/ShopAppKey0000000000001/x?scaling=' + encodeURIComponent('a'.repeat(99) + '😀')).kind, 'proto', 'prototype');
});

test('a new issue from Figma gets its designs through the description', (w) => {
  const designs = [{ url: SHOP + '?node-id=5-4', title: 'Order [new] *summary* & more' }, { url: SHOP + '?node-id=7-1', title: 'Delivery' }];
  const { url, left } = w.core.newIssueUrl('https://company.com/youtrack', 'SHOP', designs);
  const address = new URL(url);
  is([address.pathname, address.searchParams.get('project'), address.searchParams.get('summary'), left], ['/youtrack/newIssue', 'SHOP', 'Order [new] *summary* & more +1', 0]);
  const issue = w.addIssue('A-1', 'x', { description: address.searchParams.get('description') });
  w.changed(issue, { becomesReported: true });
  is(w.designs(issue).items.map((i) => [i.node, i.source]), [['5:4', 'text'], ['7:1', 'text']]);
  is(new URL(w.core.newIssueUrl('https://a.com', '', designs).url).searchParams.has('project'), false, 'without a project');
});

test('addresses stay short enough for Windows', ({ core }) => {
  const many = Array.from({ length: 30 }, (x, i) => ({ url: SHOP + '?node-id=5-' + i, title: 'Ödeme sayfası, çok uzun bir ad ' + i }));
  const part = core.newIssueUrl('https://a.com', 'SHOP', many);
  is(new URL(part.url).searchParams.get('summary').endsWith(' +' + (29 - part.left)), true, 'the summary counts what is in it');
  [part, core.linkPageUrl('https://a.com', 'Mağaza', many)].forEach(({ url, left }) => {
    is([url.length <= 2000, left > 0, left < 30], [true, true, true], 'length ' + url.length);
  });
  const { url, left } = core.linkPageUrl('https://a.com', 'Mağaza', many);
  const search = new URL(url).search.replace(/app_/g, '');
  const back = core.readLinkPage(search);
  is([back.length, back[2].title, back[2].file, back[2].url], [30 - left, many[2].title, 'Mağaza', many[2].url], 'read again');
  is(core.linkPageUrl('https://a.com', 'x', [{ url: SHOP, title: 'a'.repeat(5000) }]).url.length < 2000, true, 'long name');
});

test('the link page takes only Figma links', ({ core }) => {
  is(core.readLinkPage('?url=' + encodeURIComponent('javascript:alert(1) https://evil.com/design/ShopAppKey0000000000001/a ' + SITE) + '&title=' + encodeURIComponent('a\nb\nc')).map((d) => [d.id, d.title]),
    [['WebsiteKey00000000000002', 'c']]);
  is(core.readLinkPage('').length, 0);
});

test('the Dev resource follows summary, ID and base URL of the issue', (w) => {
  const issue = w.addIssue('A-1', 'Pay');
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  const dev = () => w.figma.dev.map((d) => [d.name, d.url]);
  is(dev(), [['[A-1] Pay', 'https://youtrack.example.com/issue/A-1']]);
  const before = calls(w, 'dev_resources');
  w.age(issue, 5);
  post(w, issue, 'refresh', {});
  is(calls(w, 'dev_resources'), before, 'nothing to change, no request');
  Object.assign(issue, { id: 'WEB-7', summary: 'Pay now', url: 'https://company.com/youtrack/issue/WEB-7' });
  w.age(issue, 5);
  post(w, issue, 'refresh', {});
  is(dev(), [['[WEB-7] Pay now', 'https://company.com/youtrack/issue/WEB-7']], 'changed, not added');
  w.figma.dev = [];
  issue.summary = 'Pay later';
  w.age(issue, 5);
  post(w, issue, 'refresh', {});
  is(dev(), [], 'what somebody deleted in Figma stays deleted');
});

test('trouble at Figma does not lose the Dev resource', (w) => {
  const issue = w.addIssue('A-1', 'Pay');
  const again = () => { w.age(issue, 60); post(w, issue, 'refresh', {}); };
  const names = () => w.figma.dev.map((d) => d.name);
  w.figma.broken = { path: '/v1/dev_resources', code: 500, body: { status: 500 } };
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  is(names(), []);
  w.figma.broken = null;
  again();
  is(names(), ['[A-1] Pay'], 'added later');
  issue.summary = 'Pay now';
  w.figma.broken = { path: '/v1/dev_resources', code: 503, body: { status: 503 } };
  again();
  is(names(), ['[A-1] Pay']);
  w.figma.broken = null;
  again();
  is(names(), ['[A-1] Pay now'], 'changed later');
  // what Figma refuses is not sent again and again
  const other = w.addIssue('A-2', 'Other');
  w.figma.broken = { path: '/v1/dev_resources', code: 400, body: { status: 400 } };
  post(w, other, 'link', { url: SHOP + '?node-id=5-4' });
  const before = calls(w, 'POST /v1/dev_resources');
  w.age(other, 60);
  post(w, other, 'refresh', {});
  is(calls(w, 'POST /v1/dev_resources'), before, 'refused for good');
});

test('linking from Figma again brings back a deleted Dev resource', (w) => {
  const issue = w.addIssue('A-1', 'Pay');
  const url = SHOP + '?node-id=5-3';
  post(w, issue, 'link', { url, source: 'figma' });
  is(post(w, issue, 'link', { url, source: 'figma' }).known, true);
  is(w.figma.dev.length, 1, 'not twice');
  w.figma.dev = [];
  post(w, issue, 'link', { url });
  is(w.figma.dev.length, 0, 'the panel leaves it alone');
  const answer = post(w, issue, 'link', { url, source: 'figma' });
  is([answer.known, w.figma.dev.map((d) => d.name), answer.items[0].dev === w.figma.dev[0].id], [true, ['[A-1] Pay'], true]);
  w.figma.dev = [];
  w.settings.backlinks = false;
  post(w, issue, 'link', { url, source: 'figma' });
  is(w.figma.dev.length, 0, 'switched off');
});

test('the page of a proxy is not taken for an answer of Figma', (w) => {
  [[403, '<html><h1>Blocked</h1> token policy</html>'], [407, ''], [502, '<b>Bad gateway</b>'], [200, '<html>Sign in to the network</html>']].forEach(([code, body]) => {
    w.figma.broken = { code, body };
    is([status(w).error, status(w).reason], ['network', 'proxy'], String(code));
    is(w.warnings.some((text) => text.includes('answer ' + code)), true, 'the log has the details');
  });
  is(show(status(w)).includes('Sign in'), false, 'the widget gets no page of others');
});

test('a long list of pictures is cut before anything else', (w) => {
  const issue = w.addIssue('A-1', 'Pay');
  const id = post(w, issue, 'link', { url: SHOP }).id;
  const start = performance.now();
  is(Object.keys(post(w, issue, 'images', { id, nodes: Array.from({ length: 100000 }, (x, i) => '1:' + i) }).images).length, 24);
  is(performance.now() - start < 1500, true, 'fast');
});

test('a Server without a base URL writes no address to Figma', (w) => {
  w.base = 'http://localhost:8080';
  const issue = w.addIssue('A-1', 'Pay');
  is([post(w, issue, 'link', { url: SHOP + '?node-id=5-3' }).items.length, w.figma.dev.length], [1, 0]);
  Object.assign(issue, { url: 'http://localhosting.example.com/issue/A-1' });
  w.age(issue, 5);
  post(w, issue, 'refresh', {});
  is(w.figma.dev.length, 1, 'added once there is an address');
});

test('admins see why the server cannot reach Figma', (w) => {
  w.figma.noAnswer = 'PKIX path building failed';
  is([status(w).error, status(w).reason], ['network', 'certificate']);
  const issue = w.addIssue('A-1', 'Pay');
  is(post(w, issue, 'link', { url: SHOP + '?node-id=5-3' }).problem.code, 'network', 'linked anyway');
  is(show(post(w, issue, 'refresh', { force: true })).includes('PKIX'), false, 'no internal details');
  is(w.warnings.some((text) => text.includes('PKIX')), true, 'they are in the log');
});

test('refuses everything else', ({ core }) => {
  ['', 'x', 'https://figma.com.evil.com/design/ShopAppKey0000000000001/a', 'https://evil.com/figma.com/design/ShopAppKey0000000000001/a',
    'https://evilfigma.com/design/ShopAppKey0000000000001/a', 'javascript:alert(1)//figma.com/design/ShopAppKey0000000000001',
    'https://www.figma.com/community/file/123', 'https://user@evil.com/https://www.figma.com/design/ShopAppKey0000000000001/a']
    .forEach((url) => is(core.parseUrl(url), null, url));
  is(core.parseUrl(SHOP + '?node-id=5-3/../../me').node, '', 'node id');
  const odd = core.parseUrl('https://www.figma.com/design/ShopAppKey0000000000001/a%22%3E%3Cscript%3E)(x');
  is(/["<> ]/.test(odd.url), false, 'address is encoded');
});

test('finds links in Markdown', ({ core }) => {
  const text = `See [flow](${SHOP}?node-id=5-3), ${SITE}. Again: ${SHOP}?node-id=5-3&t=1 and ![x](https://www.figma.com/embed?embed_host=share&url=${encodeURIComponent(SHOP + '?node-id=5-4')})`;
  is(core.findLinks(text).map((l) => l.id), ['ShopAppKey0000000000001/5:3', 'WebsiteKey00000000000002', 'ShopAppKey0000000000001/5:4']);
});

test('links a frame with name, preview, field and Dev resource', (w) => {
  const issue = w.addIssue('A-1', 'Pay');
  const first = w.request(issue, 'backend/designs/link', { method: 'POST', body: { url: SHOP + '?node-id=5-4' } });
  if (!OLD) is([first.items.length, first.busy > 0, w.figma.log.length], [1, true, 0], 'the answer does not wait for Figma');
  w.flush();
  const answer = w.request(issue, 'backend/designs');
  const item = answer.items[0];
  is([answer.busy, answer.problem, item.title, item.file, item.status, item.by, item.err], [0, null, 'Order summary', 'Shop app', 'ready', '', '']);
  is(item.thumb.includes('Order%20summary'), true, 'preview');
  is(issue.fields['Design status'].name, 'Ready for dev', 'field');
  is(w.figma.dev.map((d) => [d.name, d.url, d.node_id]), [['[A-1] Pay', issue.url, '5:4']], 'Dev resource');
  is(issue.extensionProperties.fdLinked, 'yes');
  is(show(answer).includes('good-token') || 'addedBy' in item, false, 'the token and the name of the person stay on the server');
  const body = w.figma.log.find((c) => c.path.endsWith('ShopAppKey0000000000001'));
  is([body.query.depth, body.query.ids], ['0', '5:4'], 'small answer');
});

test('takes the status of the section around a frame', (w) => {
  const answer = post(w, w.addIssue('A-1', 'x'), 'link', { url: SHOP + '?node-id=7-2' });
  is([answer.items[0].title, answer.items[0].status], ['Address', 'ready']);
});

test('a Dev resource of a branch goes to the main file', (w) => {
  w.figma.files.BranchKey0000000000009 = w.figma.files.ShopAppKey0000000000001;
  post(w, w.addIssue('A-1', 'x'), 'link', { url: 'https://www.figma.com/design/ShopAppKey0000000000001/branch/BranchKey0000000000009/S?node-id=5-3' });
  is(w.figma.dev[0].file_key, 'ShopAppKey0000000000001');
});

test('says what is wrong with a link', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const wrong = post(w, issue, 'link', { url: 'https://example.com' });
  is([wrong.error, wrong.status, w.designs(issue).items.length], ['url', 400, 0]);
  post(w, issue, 'link', { url: PRIVATE });
  post(w, issue, 'link', { url: SHOP.replace('Shop', 'Gone') });
  is(post(w, issue, 'link', { url: SHOP + '?node-id=99-99' }).items.map((i) => i.err), ['forbidden', 'notFound', 'notFound'], 'linked, and each says why it is empty');
  post(w, issue, 'link', { url: SHOP });
  const again = post(w, issue, 'link', { url: SHOP + '?t=2' });
  is([again.known, again.items.length], [true, 4]);
  for (let i = 0; i < 26; i++) post(w, issue, 'link', { url: SHOP + '?node-id=5-' + (100 + i) });
  const full = post(w, issue, 'link', { url: SITE });
  is([full.error, full.status], ['full', 409]);
});

test('names from the plugin help only where Figma tells nothing', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const names = { title: 'Pay\n now', file: 'Mine' };
  const own = post(w, issue, 'link', { url: PRIVATE + '?node-id=1-1', names, source: 'figma' }).items[0];
  is([own.title, own.file, own.err], ['Pay now', 'Mine', 'forbidden']);
  const known = post(w, issue, 'link', { url: SHOP + '?node-id=5-3', names }).items[1];
  is([known.title, known.file], ['Payment', 'Shop app']);
  is(post(w, issue, 'link', { url: SITE, names: { file: { a: 1 } } }).items[2].file, 'Website 2027');
});

test('links without a token and completes the design later', (w) => {
  const issue = w.addIssue('A-1', 'x');
  w.settings.figmaToken = null;
  const answer = post(w, issue, 'link', { url: SHOP });
  is([answer.problem.code, answer.busy, answer.hasToken, answer.items.length], ['noToken', 0, false, 1]);
  w.settings.figmaToken = { secret: 'good-token' };
  w.tick();
  is([w.designs(issue).items[0].file, w.figma.dev.length], ['Shop app', 1]);
});

test('tells a refused token from a file without access', (w) => {
  const issue = w.addIssue('A-1', 'x');
  post(w, issue, 'link', { url: SHOP });
  w.settings.figmaToken = { secret: 'old' };
  is(post(w, issue, 'refresh', { force: true }).problem.code, 'token');
  is(w.designs(issue).items[0].err, '', 'the design itself is fine');
  is(status(w).error, 'token');
  w.settings.figmaToken = { secret: 'good-token' };
  w.figma.broken = { path: '/v1/me', code: 403, body: { status: 403, err: 'Forbidden' } };
  is([status(w).error, status(w).account, status(w).plan], ['', '', true], 'the token of a plan has no name');
  w.figma.broken = null;
  is([status(w).account, status(w).plan], ['YouTrack Bot', false]);
});

test('stops asking after "too many requests"', (w) => {
  const issue = w.addIssue('A-1', 'x');
  post(w, issue, 'link', { url: SHOP });
  w.figma.limited = 120;
  const answer = post(w, issue, 'refresh', { force: true });
  is([answer.problem.code, Math.round((answer.problem.until - Date.now()) / 1000), answer.until === answer.problem.until], ['rate', 120, true]);
  const before = w.figma.log.length;
  w.figma.limited = 0;
  post(w, issue, 'refresh', { force: true });
  w.tick();
  is(w.figma.log.length, before, 'requests during the pause');
  w.project.extensionProperties.fdPause = String(Date.now() - 1);
  is(post(w, issue, 'refresh', { force: true }).problem, null, 'after the pause');
});

test('no connection to Figma', (w) => {
  const issue = w.addIssue('A-1', 'x');
  w.figma.offline = true;
  is(post(w, issue, 'link', { url: SHOP }).problem.code, 'network');
});

test('readers see designs and change nothing', (w) => {
  const issue = w.addIssue('A-1', 'x');
  post(w, issue, 'link', { url: SHOP });
  w.permissions = ['READ_ISSUE'];
  is([w.request(issue, 'backend/designs').canEdit, w.request(issue, 'backend/designs').items.length], [false, 1]);
  ['link', 'unlink', 'refresh', 'comment'].forEach((path) => is(refused(() => post(w, issue, path, {})), 403, path));
  is(refused(() => status(w)), 403);
  is(refused(() => w.request(w.project, 'backend/project/values', { method: 'POST' })), 403);
  w.permissions = [];
  is(refused(() => w.request(issue, 'backend/designs')), 403);
});

test('a link to one frame shows only this frame', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const id = post(w, issue, 'link', { url: SHOP + '?node-id=5-3' }).id;
  const frames = w.request(issue, 'backend/designs/frames', { query: { id } });
  is(frames.frames.map((f) => f.id), ['5:3']);
  is(Object.keys(post(w, issue, 'images', { id, nodes: ['5:3'], full: true }).images), ['5:3']);
  is(post(w, issue, 'images', { id, nodes: ['9:1'], full: true }).status, 403);
  is(post(w, issue, 'images', { id: 'WebsiteKey00000000000002', nodes: ['1:2'] }).status, 404, 'a design that is not linked');
});

test('a link to a section shows what is in it, a link to a file everything', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const section = post(w, issue, 'link', { url: SHOP + '?node-id=7-1' }).id;
  is(w.request(issue, 'backend/designs/frames', { query: { id: section } }).frames.map((f) => f.id), ['7:1', '7:2', '7:3']);
  is(post(w, issue, 'images', { id: section, nodes: ['7:2', '9:1'] }).error, 'forbidden');
  is(Object.keys(post(w, issue, 'images', { id: section, nodes: ['7:2', '7:3'] }).images), ['7:2', '7:3']);
  const id = post(w, issue, 'link', { url: SHOP }).id;
  is(w.request(issue, 'backend/designs/frames', { query: { id } }).frames.map((f) => f.page + '/' + f.name),
    ['Checkout/Payment', 'Checkout/Order summary', 'Checkout/Delivery', 'Account/Sign in']);
});

test('removing takes the Dev resource and the field along', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const id = post(w, issue, 'link', { url: SHOP + '?node-id=5-3' }).id;
  is(post(w, issue, 'unlink', { id }).items, []);
  is([w.figma.dev.length, issue.fields['Design status'], issue.extensionProperties.fdLinked], [0, null, null]);
});

test('links from the description and comments, without requests', (w) => {
  const issue = w.addIssue('A-1', 'x', { description: `Design: ${SHOP}?node-id=5-3` });
  w.changed(issue, { changed: ['description'] });
  is([w.designs(issue).items.map((i) => i.source), w.figma.log.length], [['text'], 0]);
  w.changed(issue, { comments: w.comment('and ' + SITE) });
  is(w.designs(issue).items.length, 2);
  w.changed(issue, { comments: w.comment(SHOP + '?node-id=9-1', ['Managers']) });
  is(w.designs(issue).items.length, 2, 'a restricted comment');
  w.changed(issue, { changed: ['summary'] });
  w.tick();
  is(w.designs(issue).items.map((i) => i.file), ['Shop app', 'Website 2027'], 'the scheduled rule completes them');
});

test('a removed design does not come back from the text', (w) => {
  const issue = w.addIssue('A-1', 'x', { description: SHOP });
  w.changed(issue, { changed: ['description'] });
  post(w, issue, 'unlink', { id: 'ShopAppKey0000000000001' });
  w.changed(issue, { changed: ['description'] });
  is(w.designs(issue).items.length, 0);
  is(post(w, issue, 'link', { url: SHOP }).items.length, 1, 'but by hand');
});

test('automatic links are off when their setting is off or empty, as the settings page of YouTrack Server 2025.3 shows it', (w) => {
  for (const [id, value] of [['A-1', false], ['A-2', undefined]]) {
    if (value === undefined) delete w.settings.autoLink; else w.settings.autoLink = value;
    const issue = w.addIssue(id, 'x', { description: SHOP });
    w.changed(issue, { changed: ['description'] });
    is(w.designs(issue).items.length, 0, id);
  }
});

test('a draft takes no designs, because YouTrack makes another issue from it', (w) => {
  const issue = w.addIssue('Issue.Draft', 'x');
  issue.isReported = false;
  const seen = w.request(issue, 'backend/designs');
  is([seen.canEdit, seen.notYet], [false, 'text']);
  is(post(w, issue, 'link', { url: SHOP }), { error: 'draft', until: 0, status: 409 });
  w.settings.autoLink = false;
  is(w.request(issue, 'backend/designs').notYet, 'later');
  issue.isReported = true;
  is([w.request(issue, 'backend/designs').canEdit, w.request(issue, 'backend/designs').notYet], [true, '']);
  issue.isReported = false;
  w.settings.autoLink = true;
  w.permissions = ['READ_ISSUE', 'CREATE_ISSUE'];
  is(w.request(issue, 'backend/designs').notYet, '', 'nothing is promised to people whose links are not added');
});

test('links in the description that the rule could not store are added when the panel opens', (w) => {
  // YouTrack makes a new issue from a draft and drops what the rule stored
  const issue = w.addIssue('A-1', 'x', { description: 'See ' + SHOP + '?node-id=5-3' });
  is(w.request(issue, 'backend/designs').unstored, 1);
  is(w.designs(issue).items.length, 0, 'reading changes nothing');
  is(post(w, issue, 'refresh', {}).items.map((i) => i.title), ['Payment']);
  is(w.request(issue, 'backend/designs').unstored, 0);
  post(w, issue, 'unlink', { id: 'ShopAppKey0000000000001/5:3' });
  is(w.request(issue, 'backend/designs').unstored, 0, 'removed designs stay removed');
  const stranger = w.addIssue('A-2', 'x', { description: SHOP, trusted: false });
  is(w.request(stranger, 'backend/designs').unstored, 0, 'written by somebody who may not link designs');
  is(post(w, stranger, 'refresh', {}).items.length, 0);
  w.settings.autoLink = false;
  is(w.request(w.addIssue('A-3', 'x', { description: SHOP }), 'backend/designs').unstored, 0, 'turned off');
});

test('the scheduled rule asks once for a file of many issues', (w) => {
  const issues = [1, 2, 3].map((n) => w.addIssue('A-' + n, 'x'));
  issues.forEach((issue) => post(w, issue, 'link', { url: SHOP + '?node-id=5-3' }));
  later(w, 11, issues);
  w.figma.log.length = 0;
  is(w.tick(), 'issue id: A-1');
  is([calls(w, '/meta'), w.figma.log.length], [1, 1], 'nothing changed: one request');
  const before = issues.map((issue) => issue.extensionProperties.fdDesigns);
  later(w, 31, issues);
  const aged = issues.map((issue) => issue.extensionProperties.fdDesigns);
  w.figma.log.length = 0;
  w.tick();
  is(w.figma.log.length, 2, 'and now the frame, because the last look is 30 minutes old');
  is([issues.map((issue) => issue.extensionProperties.fdDesigns), before === aged], [aged, false], 'issues are not written without a change');
  is(w.request(issues[1], 'backend/designs').items[0].checked > Date.now() - MINUTE, true, 'the panel knows about the check');
  frameOf(w).name = 'Payment v2';
  file(w).version = '11';
  later(w, 11, issues);
  w.figma.log.length = 0;
  w.tick();
  is([calls(w, '/meta'), issues.map((issue) => w.designs(issue).items[0].title)], [1, ['Payment v2', 'Payment v2', 'Payment v2']]);
});

test('no designs: the scheduled rule does nothing', (w) => {
  w.addIssue('A-1', 'x');
  is(w.tick().startsWith('created: 1970'), true);
  is(w.figma.log.length, 0);
});

test('many files: the limited requests are spread over several runs', (w) => {
  for (let n = 0; n < 12; n++) {
    file(w, 'ManyFilesKey00000000' + (100 + n)) || (w.figma.files['ManyFilesKey00000000' + (100 + n)] = file(w));
    const issue = w.addIssue('A-' + n, 'x', { description: `https://www.figma.com/design/ManyFilesKey00000000${100 + n}/M?node-id=5-3` });
    w.changed(issue, { changed: ['description'] });
  }
  const limited = () => w.figma.log.filter((c) => /^\/v1\/(images\/|files\/\w+$)/.test(c.path)).length;
  w.tick();
  is(limited() <= 8 && limited() > 4, true, 'requests: ' + limited());
  for (let n = 0; n < 6; n++) { later(w, 10, w.issues); w.tick(); }
  is(w.issues.filter((i) => !w.designs(i).items[0].thumb).length, 0, 'all have a preview in the end');
});

test('resolved issues are checked once a day', (w) => {
  const issue = w.addIssue('A-1', 'x');
  post(w, issue, 'link', { url: SHOP });
  issue.isResolved = true;
  w.age(issue, 9);
  w.tick();
  w.age(issue, 60);
  w.figma.log.length = 0;
  w.tick();
  is(w.figma.log.length, 0);
  w.age(issue, 24 * 60);
  w.tick();
  is(calls(w, '/meta'), 1);
});

test('ready for development: comment, command and field, once', (w) => {
  Object.assign(w.settings, { commentOnReady: true, commentOnChange: true, readyCommand: 'State Open' });
  const issue = w.addIssue('A-1', 'x');
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  w.tick();
  is(issue.made.length, 0, 'nothing happened yet');
  frameOf(w).devStatus = { type: 'READY_FOR_DEV' };
  w.age(issue, 31);
  w.tick();
  is([issue.made.length, w.commands, issue.fields['Design status'].name], [1, [['A-1', 'State Open']], 'Ready for dev']);
  is(issue.made[0].includes('[Payment](' + SHOP + '?node-id=5-3) is ready for development'), true, issue.made[0]);
  w.age(issue, 31);
  w.tick();
  is(issue.made.length, 1, 'only once');
  frameOf(w).lastModified = new Date(Date.now() + MINUTE).toISOString();
  file(w).version = '11';
  w.age(issue, 9);
  w.tick();
  is([issue.made.length, issue.made[1].includes('changed after')], [2, true]);
});

test('what somebody finds by opening the issue is announced by the scheduled rule', (w) => {
  w.settings.commentOnReady = true;
  const issue = w.addIssue('A-1', 'x');
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  frameOf(w).devStatus = { type: 'READY_FOR_DEV' };
  is(post(w, issue, 'refresh', { force: true }).items[0].status, 'ready');
  is(issue.made.length, 0);
  w.tick();
  is(issue.made.length, 1);
});

test('names from Figma cannot format, link or mention', (w) => {
  w.settings.commentOnReady = true;
  const issue = w.addIssue('A-1', 'x');
  frameOf(w).name = 'x](https://evil.example) @admin ![a \u202egnp.exe';
  is(/[\u202a-\u202e]/.test(post(w, issue, 'link', { url: SHOP + '?node-id=5-3' }).items[0].title), false, 'no signs that turn the text around');
  frameOf(w).devStatus = { type: 'READY_FOR_DEV' };
  w.age(issue, 31);
  w.tick();
  is([issue.made[0].includes('](https://evil'), issue.made[0].includes('@admin')], [false, false], issue.made[0]);
});

test('a deleted frame stays linked and says so', (w) => {
  const issue = w.addIssue('A-1', 'x');
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  file(w).pages[0].children.shift();
  const item = post(w, issue, 'refresh', { force: true }).items[0];
  is([item.err, item.title], ['notFound', 'Payment']);
});

test('the live view uses addresses that YouTrack embeds', (w) => {
  const issue = w.addIssue('A-1', 'x');
  post(w, issue, 'comment', { id: post(w, issue, 'link', { url: SHOP + '?node-id=5-3' }).id });
  is(issue.made[0], `![Payment](${SHOP}?node-id=5-3)`);
  w.figma.files.BoardKey00000000000004 = { ...file(w), name: 'Plan' };
  post(w, issue, 'comment', { id: post(w, issue, 'link', { url: 'https://www.figma.com/board/BoardKey00000000000004/Plan' }).id });
  is(issue.made[1], '![Plan](https://www.figma.com/embed?embed_host=design-links&url=https%3A%2F%2Fwww.figma.com%2Fboard%2FBoardKey00000000000004%2FPlan)');
  is(post(w, issue, 'comment', { id: 'x' }).status, 404);
});

test('the project list has only issues that the person can see', (w) => {
  const a = w.addIssue('A-1', 'x');
  const b = w.addIssue('A-2', 'secret', { visible: false });
  [a, b].forEach((issue) => post(w, issue, 'link', { url: SHOP }));
  is(w.request(w.project, 'backend/project/designs').rows.map((r) => r.issue.id), ['A-1']);
  is(status(w), { field: 'Design status', hasField: true, missing: [], account: 'YouTrack Bot', plan: false, error: '', reason: '', until: 0, backlinks: true });
});

test('a project without the field, and broken data', (w) => {
  w.hasField = false;
  const issue = w.addIssue('A-1', 'x');
  issue.extensionProperties.fdDesigns = '{"items":[null,{"id":5}],"gone":"x"';
  w.project.extensionProperties.fdChecks = '{"a":1,';
  is(post(w, issue, 'link', { url: SHOP }).items.length, 1);
  is(issue.fields, {});
  issue.extensionProperties.fdDesigns = show({ items: [{ id: 'x', key: 'x', url: 'javascript:alert(1)' }] });
  is(w.request(issue, 'backend/designs').items, [], 'an address that is not from Figma');
});

test('what readers do pauses nothing and changes nothing', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const id = post(w, issue, 'link', { url: SHOP }).id;
  w.permissions = ['READ_ISSUE'];
  w.figma.limited = 3000;
  const before = show([issue.extensionProperties.fdDesigns, w.project.extensionProperties.fdChecks]);
  is(post(w, issue, 'images', { id, nodes: ['5:3'], full: true }).status, 429);
  is(refused(() => w.request(issue, 'backend/designs/frames', { query: { id } })), 429);
  is([w.project.extensionProperties.fdPause, show([issue.extensionProperties.fdDesigns, w.project.extensionProperties.fdChecks]) === before], [null, true]);
});

test('a Dev resource that cannot be deleted now is deleted later', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const id = post(w, issue, 'link', { url: SHOP + '?node-id=5-3' }).id;
  w.figma.broken = { path: '/dev_resources', code: 500, body: { status: 500 } };
  const answer = post(w, issue, 'unlink', { id });
  is([answer.items.length, answer.left, w.figma.dev.length], [0, 1, 1], 'the panel says so');
  w.figma.broken = null;
  w.tick();
  is(w.figma.dev.length, 1, 'not at once');
  const store = w.designs(issue);
  store.left[0].wait = Date.now() - 1;
  issue.extensionProperties.fdDesigns = show(store);
  w.tick();
  is([w.figma.dev.length, issue.extensionProperties.fdLinked, w.designs(issue).left], [0, null, []]);
  // removed during a pause of the project
  const next = post(w, issue, 'link', { url: SHOP + '?node-id=5-4' }).id;
  w.project.extensionProperties.fdPause = String(Date.now() + MINUTE);
  post(w, issue, 'unlink', { id: next });
  is(w.figma.dev.length, 1);
  w.project.extensionProperties.fdPause = null;
  w.tick();
  is(w.figma.dev.length, 0);
});

test('backlinks: only when somebody switched them on, and gone when switched off', (w) => {
  delete w.settings.backlinks;
  const issue = w.addIssue('A-1', 'x');
  post(w, issue, 'link', { url: SHOP });
  is(calls(w, 'dev_resources'), 0, 'off by default');
  w.settings.backlinks = true;
  w.age(issue, 9);
  w.tick();
  is(w.figma.dev.length, 1);
  w.settings.backlinks = false;
  w.age(issue, 9);
  w.tick();
  is([w.figma.dev.length, w.designs(issue).items[0].dev, w.designs(issue).left.length], [0, '', 0]);
});

test('a restricted issue appears in Figma without its summary', (w) => {
  const issue = w.addIssue('A-1', 'Pay');
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  issue.permittedGroup = { name: 'Managers' };
  issue.summary = 'Merger with ACME';
  w.age(issue, 9);
  w.tick();
  is(w.figma.dev.map((d) => d.name), ['[A-1]'], 'the old summary goes, too');
  const other = w.addIssue('A-2', 'Secret');
  other.permittedUsers.list.push({ login: 'a' });
  post(w, other, 'link', { url: SHOP + '?node-id=5-4' });
  is(w.figma.dev[1].name, '[A-2]');
});

test('texts link designs only for people who may update issues', (w) => {
  const text = 'See ' + SHOP;
  w.permissions = ['READ_ISSUE', 'CREATE_COMMENT', 'CREATE_ISSUE'];
  const issue = w.addIssue('A-1', 'x', { description: text });
  w.changed(issue, { becomesReported: true });
  w.changed(issue, { changed: ['description'] });
  w.changed(issue, { comments: w.comment(text) });
  is(w.designs(issue).items.length, 0, 'a reporter and a commenter');
  // somebody with the permission corrects a typo in what a stranger wrote
  w.permissions = ['READ_ISSUE', 'UPDATE_ISSUE', 'CREATE_COMMENT'];
  w.changed(issue, { changed: ['description'], old: { description: 'Se ' + SHOP } });
  w.changed(issue, { editedComments: w.comment(text, [], 'Se ' + SHOP) });
  w.changed(issue, { editedComments: w.comment(text) });
  is(w.designs(issue).items.length, 0, 'the link was there before');
  w.changed(issue, { editedComments: w.comment(text + ' and ' + SITE, [], text) });
  is(w.designs(issue).items.map((i) => i.key), ['WebsiteKey00000000000002'], 'only what the edit adds');
});

test('a link beyond the limit of an issue is not new when another link goes', (w) => {
  const links = Array.from({ length: 31 }, (_, i) => `https://www.figma.com/design/SomeStrangerFile00000${String(i).padStart(2, '0')}/x`);
  const issue = w.addIssue('A-1', 'x', { description: links.join(' '), trusted: false });
  // an editor deletes the first link of a stranger's text
  w.changed(issue, { changed: ['description'], old: { description: links.join(' ') }, description: links.slice(1).join(' ') });
  w.changed(issue, { editedComments: w.comment(links.slice(1).join(' '), [], links.join(' ')) });
  is(w.designs(issue).items.length, 0);
  is(w.core.findLinks(links.join(' ')).length, 30, 'an issue still takes 30');
});

test('the name belongs to the change that is shown', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const seen = (i = 0) => { const item = w.designs(issue).items[i]; return [item.title || item.file, item.by]; };
  const again = () => { w.age(issue, 60); post(w, issue, 'refresh', {}); };
  const touch = (n, by) => { const now = new Date().toISOString(); frameOf(w, n).lastModified = now; Object.assign(file(w), { touched: now, by, version: file(w).version + '1' }); };
  touch(0, 'Maya');
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  is(seen(), ['Payment', 'Maya']);
  w.age(issue, 60);
  frameOf(w, 0).lastModified = new Date(Date.now() - 60 * MINUTE).toISOString();
  const store = w.designs(issue); store.items[0].at = Date.parse(frameOf(w, 0).lastModified); issue.extensionProperties.fdDesigns = show(store);
  touch(1, 'Jonas');
  post(w, issue, 'refresh', { force: true });
  is(seen(), ['Payment', 'Maya'], 'Jonas changed another frame');
  frameOf(w, 0).lastModified = new Date(Date.now() - 30 * MINUTE).toISOString();
  again();
  is(seen(), ['Payment', ''], 'a change whose person is not known');
  post(w, issue, 'link', { url: SHOP });
  is(seen(1), ['Shop app', 'Jonas'], 'the whole file');
  // Maya changes this frame, and a minute later Jonas another one
  frameOf(w, 0).lastModified = new Date(Date.now() - 1 * MINUTE).toISOString();
  Object.assign(file(w), { touched: frameOf(w, 0).lastModified, by: 'Maya', version: '70' });
  again();
  is(seen(), ['Payment', 'Maya']);
  touch(1, 'Jonas');
  again();
  is(seen(), ['Payment', 'Maya'], 'Jonas came later');
  // somebody changes the frame after Figma has told who changed the file last
  Object.assign(file(w), { touched: new Date(Date.now() - 50 * MINUTE).toISOString(), by: 'Jonas', version: '71' });
  frameOf(w, 0).lastModified = new Date().toISOString();
  again();
  is(seen(), ['Payment', ''], 'newer than what Figma said about the file');
});

test('the field is filled when the project gets it after the design', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const find = w.project.findFieldByName;
  w.project.findFieldByName = () => null;
  post(w, issue, 'link', { url: SHOP + '?node-id=5-4' });
  is(issue.fields['Design status'] || null, null);
  w.project.findFieldByName = find;
  w.age(issue, 60);
  w.tick();
  is((issue.fields['Design status'] || {}).name, 'Ready for dev');
  issue.fields['Design status'] = { name: 'Completed' };
  w.age(issue, 60);
  w.tick();
  is(issue.fields['Design status'].name, 'Completed', 'without a change in Figma, what people chose stays');
  w.age(issue, 60);
  post(w, issue, 'refresh', {});
  is(issue.fields['Design status'].name, 'Completed', 'also when somebody opens the issue');
  issue.fields['Design status'] = null;
  [1, 2].forEach(() => { w.age(issue, 60); w.tick(); });
  is(issue.fields['Design status'], null, 'emptied on purpose');
  // the field has no value for the new status; a project admin adds it later
  w.values.splice(w.values.indexOf('Completed'), 1);
  issue.fields['Design status'] = { name: 'Ready for dev' };
  frameOf(w, 1).devStatus = { type: 'COMPLETED' };
  w.age(issue, 60);
  w.tick();
  is(issue.fields['Design status'], null, 'an old status would be wrong');
  w.values.push('Completed');
  w.age(issue, 60);
  w.tick();
  is((issue.fields['Design status'] || {}).name, 'Completed');
  issue.fields['Design status'] = null;
  w.age(issue, 60);
  post(w, issue, 'refresh', { force: true });
  is((issue.fields['Design status'] || {}).name, 'Completed', 'Sync fills it again');
  w.settings.statusField = '';
  w.age(issue, 60);
  is(post(w, issue, 'refresh', { force: true }).items.length, 1, 'without a field');
});

test('a field that is made again, or that has a default value, gets the status', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const find = w.project.findFieldByName;
  w.project.findFieldByName = () => ({ typeName: 'string' });
  post(w, issue, 'link', { url: SHOP + '?node-id=5-4' });
  is(issue.fields['Design status'], 'Ready for dev', 'a text');
  issue.fields['Design status'] = null;
  w.project.findFieldByName = (name) => Object.assign({}, find(name), { typeName: 'enum[1]' });
  w.age(issue, 60);
  w.tick();
  is((issue.fields['Design status'] || {}).name, 'Ready for dev', 'now with values');
  const other = w.addIssue('A-2', 'x');
  w.settings.statusField = '';
  post(w, other, 'link', { url: SHOP + '?node-id=5-4' });
  other.fields['Design status'] = { name: 'None' };
  w.settings.statusField = 'Design status';
  const kept = w.values.splice(0);
  w.age(other, 60);
  post(w, other, 'refresh', {});
  is(other.fields['Design status'].name, 'None', 'the field has no value for the status yet');
  w.values.push(...kept);
  w.age(other, 60);
  w.tick();
  is(other.fields['Design status'].name, 'Ready for dev');
});

test('opening an issue asks for the status of a frame when only its file was checked', (w) => {
  const issue = w.addIssue('A-1', 'x');
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  w.age(issue, 15);
  w.tick();
  is(w.designs(issue).items[0].status, '');
  // marking a frame leaves the version of the file alone
  frameOf(w, 0).devStatus = { type: 'READY_FOR_DEV' };
  is(w.request(issue, 'backend/designs').now - w.request(issue, 'backend/designs').items[0].checked > 14 * MINUTE, true, 'the panel sees that it is old');
  is(post(w, issue, 'refresh', {}).items[0].status, 'ready');
});

test('a refused change of a Dev resource is tried again', (w) => {
  const issue = w.addIssue('A-1', 'Secret merger');
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  const names = () => w.figma.dev.map((d) => d.name);
  const wait = (minutes) => { const store = w.designs(issue); store.items.forEach((i) => { i.devWait -= minutes * MINUTE; }); issue.extensionProperties.fdDesigns = show(store); w.age(issue, minutes); w.tick(); };
  issue.permittedGroup = { name: 'Managers' };
  [{ code: 403, body: { status: 403, err: 'Forbidden' } }, { code: 200, body: { links_updated: [], errors: [{ error: 'Cannot edit' }] } }].forEach((answer) => {
    w.figma.broken = { path: '/v1/dev_resources', ...answer };
    wait(400);
    is(names(), ['[A-1] Secret merger']);
    const before = calls(w, 'PUT /v1/dev_resources');
    wait(60);
    is(calls(w, 'PUT /v1/dev_resources'), before, 'not at every check');
  });
  w.figma.broken = null;
  wait(400);
  is(names(), ['[A-1]'], 'the summary goes as soon as Figma allows it');
});

test('an entry from an earlier installation is taken over, one of a person is not', (w) => {
  const issue = w.addIssue('A-1', 'Pay');
  const entry = (name, node) => ({ id: 'old' + node.slice(2), name, url: issue.url, file_key: 'ShopAppKey0000000000001', node_id: node });
  w.figma.dev = [entry('[A-1] Old summary', '5:3'), entry('My task', '5:4')];
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  post(w, issue, 'link', { url: SHOP + '?node-id=5-4' });
  is([w.figma.dev.map((d) => d.name), w.designs(issue).items.map((i) => i.dev)], [['[A-1] Pay', 'My task'], ['old3', 'other']]);
  const before = calls(w, 'dev_resources');
  w.age(issue, 60);
  w.tick();
  is(calls(w, 'dev_resources'), before, 'nothing more to ask');
  w.settings.backlinks = false;
  w.age(issue, 60);
  w.tick();
  is(w.figma.dev.map((d) => d.name), ['My task'], 'switched off');
  is(w.designs(issue).left, []);
});

const old = (id, name, issue, node = '5:3') => ({ id, name, url: issue.url, file_key: 'ShopAppKey0000000000001', node_id: node });
const move = (issue, id) => Object.assign(issue, { url: issue.url.replace(issue.id, id), id });
/** The next check, when the time to wait after an error is over. */
function muchLater(w, issue) {
  const store = w.designs(issue);
  store.items.forEach((i) => { i.devWait = 0; });
  store.left.forEach((entry) => { entry.wait = 0; });
  issue.extensionProperties.fdDesigns = show(store);
  w.age(issue, 24 * 60);
  w.tick();
}
const names = (w) => w.figma.dev.map((d) => d.name);

test('an entry from an earlier installation loses its summary, also when Figma does not answer at first', (w) => {
  const issue = w.addIssue('A-1', 'Secret merger', { permittedGroup: { name: 'Managers' } });
  const link = (node) => post(w, issue, 'link', { url: SHOP + '?node-id=' + node.replace(':', '-') });
  w.figma.dev = [old('d1', '[A-1] Secret merger', issue)];
  const broken = (code) => ({ path: '/v1/files/ShopAppKey0000000000001/dev_resources', code, body: { status: code, err: 'x' } });
  w.figma.broken = broken(500);
  link('5:3');
  is(names(w), ['[A-1] Secret merger']);
  w.figma.broken = broken(403);
  w.age(issue, 60);
  w.tick();
  const before = calls(w, 'dev_resources');
  w.age(issue, 60);
  w.tick();
  is(calls(w, 'dev_resources'), before, 'after a refusal not at every check');
  w.figma.broken = null;
  muchLater(w, issue);
  is([names(w), w.designs(issue).items[0].dev], [['[A-1]'], 'd1']);
});

test('many entries from an earlier installation are all taken over', (w) => {
  const issue = w.addIssue('A-1', 'Secret', { permittedGroup: { name: 'Managers' } });
  const nodes = ['5:3', '5:4', '7:1', '7:2', '7:3', '9:1'];
  w.settings.backlinks = false;
  nodes.forEach((node) => post(w, issue, 'link', { url: SHOP + '?node-id=' + node.replace(':', '-') }));
  w.figma.dev = nodes.map((node, i) => old('d' + i, '[A-1] Secret', issue, node));
  w.settings.backlinks = true;
  for (let n = 0; n < 5; n++) { w.age(issue, 60); w.tick(); }
  is(names(w), nodes.map(() => '[A-1]'));
});

test('a section, a frame in it and a frame that is gone', (w) => {
  const issue = w.addIssue('A-1', 'x');
  ['7-1', '7-2', '5-3'].forEach((node) => post(w, issue, 'link', { url: SHOP + '?node-id=' + node }));
  file(w).pages[0].children = file(w).pages[0].children.filter((node) => node.id !== '5:3');
  file(w).version = '11';
  w.age(issue, 60);
  w.tick();
  is(w.designs(issue).items.map((i) => [i.title, i.status, i.err]), [['Delivery', 'ready', ''], ['Address', 'ready', ''], ['Payment', '', 'notFound']]);
});

test('an old entry is found after the issue has moved to another project', (w) => {
  const first = w.addIssue('A-1', 'Pay');
  const second = w.addIssue('A-2', 'Ship');
  w.figma.dev = [old('d1', '[A-1] Pay', first), old('d2', '[A-2] Ship', second)];
  w.figma.broken = { path: '/v1/files/ShopAppKey0000000000001/dev_resources', code: 500, body: {} };
  [first, second].forEach((issue) => post(w, issue, 'link', { url: SHOP + '?node-id=5-3' }));
  is([first, second].map((issue) => w.designs(issue).items[0].dev), ['exists', 'exists']);
  w.figma.broken = null;
  move(first, 'WEB-7');
  move(second, 'WEB-8');
  post(w, second, 'unlink', { id: w.designs(second).items[0].id });
  is(names(w), ['[A-1] Pay'], 'the entry of a removed design goes');
  w.age(first, 60);
  w.tick();
  is(w.figma.dev.map((d) => [d.id, d.name, d.url]), [['d1', '[WEB-7] Pay', first.url]], 'changed, not doubled');
});

test('an entry that waits for its deletion stays when the design is linked again', (w) => {
  const issue = w.addIssue('A-1', 'Pay');
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  const { id } = w.designs(issue).items[0];
  w.figma.broken = { path: '/v1/files/ShopAppKey0000000000001/dev_resources/', code: 500, body: {} };
  post(w, issue, 'unlink', { id });
  is(w.request(issue, 'backend/designs').left, 1);
  w.figma.broken = null;
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  is(w.request(issue, 'backend/designs').left, 0);
  muchLater(w, issue);
  is([names(w), w.designs(issue).items[0].dev === w.figma.dev[0].id], [['[A-1] Pay'], true]);
});

test('two links to one frame share an entry', (w) => {
  const issue = w.addIssue('A-1', 'Pay');
  const proto = SHOP.replace('/design/', '/proto/') + '?node-id=5-3';
  const link = () => [SHOP + '?node-id=5-3', proto].forEach((url) => post(w, issue, 'link', { url }));
  const ids = () => w.designs(issue).items.map((i) => i.id);
  link();
  is([ids().length, names(w)], [2, ['[A-1] Pay']]);
  post(w, issue, 'unlink', { id: ids()[1] });
  is(names(w), ['[A-1] Pay'], 'the other link still needs it');
  issue.summary = 'Pay by card';
  w.age(issue, 60);
  w.tick();
  is(names(w), ['[A-1] Pay by card']);
  post(w, issue, 'unlink', { id: ids()[0] });
  is(names(w), []);
  link();
  w.settings.backlinks = false;
  w.age(issue, 60);
  w.tick();
  is([names(w), w.designs(issue).left], [[], []], 'switched off');
});

test('entries that cannot be deleted are not asked for at every run', (w) => {
  const issue = w.addIssue('A-1', 'Pay');
  w.figma.dev = [old('d1', 'My task', issue), old('d2', 'My other task', issue, '5:4')];
  ['5-3', '5-4'].forEach((node) => post(w, issue, 'link', { url: SHOP + '?node-id=' + node }));
  const store = w.designs(issue);
  store.items.forEach((i) => { i.dev = 'exists'; });
  issue.extensionProperties.fdDesigns = show(store);
  w.figma.broken = { path: '/v1/files/ShopAppKey0000000000001/dev_resources', code: 403, body: {} };
  w.settings.backlinks = false;
  w.age(issue, 60);
  w.tick();
  const before = calls(w, 'dev_resources');
  const saved = issue.extensionProperties.fdDesigns;
  for (let n = 0; n < 4; n++) w.tick();
  is([calls(w, 'dev_resources'), issue.extensionProperties.fdDesigns === saved], [before, true]);
  w.figma.broken = null;
  muchLater(w, issue);
  is([names(w), w.designs(issue).left], [['My task', 'My other task'], []], 'nothing of a person is deleted');
});

test('an issue that becomes restricted loses its summary in Figma, also after a refused change', (w) => {
  const issue = w.addIssue('A-1', 'Plan');
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  issue.summary = 'Plan B';
  w.figma.broken = { path: '/v1/dev_resources', code: 403, body: {} };
  w.age(issue, 60);
  w.tick();
  w.figma.broken = null;
  issue.permittedGroup = { name: 'Managers' };
  w.age(issue, 60);
  w.tick();
  is(names(w), ['[A-1]']);
});

test('an entry whose new address is there already goes', (w) => {
  const issue = w.addIssue('A-1', 'Secret');
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  move(issue, 'WEB-7');
  w.figma.dev.push(old('d9', 'My task', issue));
  w.figma.broken = { path: '/v1/dev_resources', code: 200, body: { links_updated: [], errors: [{ error: 'Dev resource already exists' }] } };
  w.age(issue, 60);
  w.tick();
  w.figma.broken = null;
  w.age(issue, 60);
  w.tick();
  is([names(w), w.designs(issue).items[0].dev], [['My task'], 'other']);
});

test('opening an issue asks only for what is old', (w) => {
  const issue = w.addIssue('A-1', 'x');
  post(w, issue, 'link', { url: SITE });
  w.age(issue, 20);
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  w.figma.log.length = 0;
  const { since } = post(w, issue, 'refresh', {});
  is([calls(w, 'WebsiteKey') > 0, calls(w, 'ShopAppKey')], [true, 0]);
  is(w.request(issue, 'backend/designs').items.filter((i) => i.checked < since), [], 'no second round');
  // a file that the app may not open was checked by the rule a moment ago
  post(w, issue, 'link', { url: 'https://www.figma.com/design/PrivateKey00000000000003/S?node-id=1-2' });
  w.age(issue, 60);
  w.tick();
  w.figma.log.length = 0;
  post(w, issue, 'refresh', {});
  is(calls(w, 'PrivateKey'), 0);
});

test('a frame that is gone does not take a limited request at every run', (w) => {
  const issue = w.addIssue('A-1', 'x');
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  const kept = file(w).pages[0].children;
  file(w).pages[0].children = kept.slice(1);
  file(w).version = '11';
  w.age(issue, 60);
  w.tick();
  is(w.designs(issue).items[0].err, 'notFound');
  w.figma.log.length = 0;
  for (let n = 0; n < 6; n++) { w.age(issue, 10); w.tick(); }
  const asked = w.figma.log.filter((c) => c.path.endsWith('/files/ShopAppKey0000000000001')).length;
  is([asked <= 2, w.designs(issue).items[0].err], [true, 'notFound'], asked);
  file(w).pages[0].children = kept;
  file(w).version = '12';
  w.age(issue, 10);
  w.tick();
  is([w.designs(issue).items[0].err, w.designs(issue).items[0].title], ['', 'Payment'], 'back again');
});

test('an issue with many files is finished in several rounds', (w) => {
  const issue = w.addIssue('A-1', 'x');
  for (let n = 0; n < 12; n++) {
    w.figma.files['ManyFilesKey00000000' + (100 + n)] = file(w);
    post(w, issue, 'link', { url: `https://www.figma.com/design/ManyFilesKey00000000${100 + n}/M?node-id=5-3` });
  }
  w.age(issue, 60);
  let answer = w.request(issue, 'backend/designs/refresh', { method: 'POST', body: { force: true } });
  const since = answer.since;
  let rounds = 1;
  for (; rounds < 10; rounds++) {
    w.flush();
    answer = post(w, issue, 'refresh', { since });
    if (!answer.items.some((i) => i.checked < since)) break;
  }
  is([answer.problem, rounds > 1, rounds < 8], [null, true, true], 'rounds: ' + rounds);
});

test('the limit of one foreign file does not stop the project', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const other = w.addIssue('A-2', 'y');
  w.figma.own.WebsiteKey00000000000002 = 5 * 24 * 3600;
  const answer = post(w, issue, 'link', { url: SITE + '?node-id=1-2' });
  is([answer.problem.code, answer.problem.until > Date.now() + 4 * 24 * 60 * MINUTE, answer.until], ['rate', true, 0]);
  is([answer.items[0].file, answer.items[0].err], ['Website 2027', ''], 'at least the name');
  is(post(w, other, 'link', { url: SHOP + '?node-id=5-3' }).items[0].title, 'Payment', 'others go on');
  later(w, 40, [issue, other]);
  w.project.extensionProperties.fdChecks = show({ ...JSON.parse(w.project.extensionProperties.fdChecks), WebsiteKey00000000000002: { w: Date.now() + 1e8, r: 1 } });
  w.figma.log.length = 0;
  w.tick();
  is([calls(w, 'WebsiteKey'), calls(w, 'ShopAppKey') > 0], [0, true]);
  post(w, issue, 'refresh', { force: true });
  is(calls(w, 'WebsiteKey'), 0, 'not even by hand: the limit would only be met again');
});

test('a file that Figma cannot answer for does not keep the others waiting', (w) => {
  const bad = w.addIssue('A-1', 'x');
  const good = w.addIssue('A-2', 'y');
  post(w, bad, 'link', { url: SITE + '?node-id=1-2' });
  post(w, good, 'link', { url: SHOP + '?node-id=5-4' });
  w.figma.broken = { path: 'WebsiteKey', code: 500, body: { status: 500 } };
  later(w, 40, [bad, good]);
  frameOf(w, 1).name = 'Summary';
  w.tick();
  is(w.designs(good).items[0].title, 'Summary');
  later(w, 9, [bad, good]);
  w.figma.log.length = 0;
  w.tick();
  is([calls(w, 'WebsiteKey'), calls(w, 'ShopAppKey')], [0, 1], 'it waits an hour');
});

test('strange file keys break nothing', (w) => {
  const issue = w.addIssue('A-1', 'x', { description: ['constructor', 'hasOwnProperty', 'toLocaleString'].map((key) => `https://www.figma.com/design/${key}/x?node-id=1-2`).join(' ') });
  w.changed(issue, { changed: ['description'] });
  const other = w.addIssue('A-2', 'x');
  post(w, other, 'link', { url: SHOP + '?node-id=5-3' });
  later(w, 40, [issue, other]);
  frameOf(w).name = 'Renamed';
  w.tick();
  is([w.designs(issue).items.map((i) => i.err), w.designs(other).items[0].title], [['notFound', 'notFound', 'notFound'], 'Renamed']);
  is(w.request(issue, 'backend/designs').items.length, 3);
});

test('long node ids go out in several requests', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const long = (n) => 'I' + Array.from({ length: 20 }, (x, i) => `${n}${i}-1234`).join('%3B');
  for (let n = 1; n < 9; n++) w.changed(issue, { comments: w.comment(SHOP + '?node-id=' + long(n)) });
  w.changed(issue, { comments: w.comment(SHOP + '?node-id=5-3') });
  is(w.designs(issue).items.length, 9);
  post(w, issue, 'refresh', { force: true });
  is(w.figma.log.every((c) => String(c.query && c.query.ids || '').length <= 1000), true);
  is(w.designs(issue).items.map((i) => i.err).join(), 'notFound,notFound,notFound,notFound,notFound,notFound,notFound,notFound,');
});

test('if Figma refuses the undocumented parameters, the documented ones do', (w) => {
  w.figma.refuse = true;
  const answer = post(w, w.addIssue('A-1', 'x'), 'link', { url: SHOP + '?node-id=5-4' });
  is([answer.items[0].title, answer.items[0].status, answer.problem], ['Order summary', 'ready', null]);
});

test('a frame that Figma cannot draw gets no other picture', (w) => {
  const issue = w.addIssue('A-1', 'x');
  frameOf(w).hidden = true;
  is(post(w, issue, 'link', { url: SHOP + '?node-id=5-3' }).items[0].thumb, '');
  w.age(issue, 31);
  w.figma.log.length = 0;
  w.tick();
  is(calls(w, '/images'), 0, 'and is not asked for again and again');
});

test('no picture stays after the access was taken away', (w) => {
  const issue = w.addIssue('A-1', 'x');
  is(!!post(w, issue, 'link', { url: SHOP + '?node-id=5-3' }).items[0].thumb, true);
  file(w).denied = true;
  const item = post(w, issue, 'refresh', { force: true }).items[0];
  is([item.err, item.thumb, item.by, item.title], ['forbidden', '', '', 'Payment']);
  file(w).denied = false;
  is([post(w, issue, 'refresh', { force: true }).items[0].err, !!w.designs(issue).items[0].thumb], ['', true], 'and back');
});

test('a design that was ready before it could be read is not announced', (w) => {
  Object.assign(w.settings, { commentOnReady: true, readyCommand: 'State Open' });
  const issue = w.addIssue('A-1', 'x');
  w.figma.own.ShopAppKey0000000000001 = 4000;
  post(w, issue, 'link', { url: SHOP + '?node-id=5-4' });
  delete w.figma.own.ShopAppKey0000000000001;
  w.age(issue, 90);
  w.tick();
  is([w.designs(issue).items[0].status, issue.made.length, w.commands.length], ['ready', 0, 0]);
});

test('the field gets no new values by itself', (w) => {
  w.values.length = 1;
  const issue = w.addIssue('A-1', 'x');
  post(w, issue, 'link', { url: SHOP + '?node-id=5-4' });
  is([w.values, issue.fields], [['Linked'], { 'Design status': null }], 'no old status stays either');
  is(status(w).missing, ['Ready for dev', 'Completed']);
  is(w.request(w.project, 'backend/project/values', { method: 'POST' }).missing, []);
  post(w, issue, 'refresh', { force: true });
  is(issue.fields['Design status'].name, 'Ready for dev');
});

test('a design that is removed during a check stays away', (w) => {
  // without async requests nothing can happen during a check
  if (OLD) return;
  const issue = w.addIssue('A-1', 'x');
  const id = post(w, issue, 'link', { url: SHOP + '?node-id=5-3' }).id;
  w.request(issue, 'backend/designs/refresh', { method: 'POST', body: { force: true } });
  w.steps.splice(0, 1)[0]();
  w.request(issue, 'backend/designs/unlink', { method: 'POST', body: { id } });
  w.flush();
  is([w.designs(issue).items.length, w.figma.dev.length], [0, 0]);
});

test('a prepared address of the link page hides nothing', ({ core }) => {
  const page = (titles, file_) => core.readLinkPage('?url=' + encodeURIComponent(SHOP + '?node-id=5-3 ' + SITE) + '&title=' + encodeURIComponent(titles) + '&file=' + encodeURIComponent(file_ || ''));
  is(page(' \t\n\u200b\u202e', ' ').map((d) => [d.title, d.file]), [['Shop app', 'Shop app'], ['Website', 'Website']], 'empty names');
  is(page('Login\u202e\n' + 'x'.repeat(5000)).map((d) => d.title.length), [5, 120]);
  is(page('👩‍💻 Kit\nنامه‌ها').map((d) => d.title), ['👩‍💻 Kit', 'نامه‌ها'], 'real names stay as they are');
  is(page('a\nb').map((d) => [d.key, d.node]), [['ShopAppKey0000000000001', '5:3'], ['WebsiteKey00000000000002', '']], 'what the sender cannot choose');
});

const results = [];
for (const [name, run] of tests) {
  try {
    run(await createWorld(location.origin, OLD));
    results.push({ name, ok: true });
  } catch (e) {
    results.push({ name, ok: false, error: e.message, stack: String(e.stack).split('\n').slice(1, 4).join(' ') });
  }
}
document.body.textContent = results.map((r) => (r.ok ? 'ok   ' : 'FAIL ') + r.name + (r.ok ? '' : ': ' + r.error)).join('\n');
window.results = results;
