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
import { randomDay } from './random.js';
import { createWorld, MINUTE } from './world.js';

// test.html?old: the package for YouTrack Server 2025.3. only=…: tests with this in their name. days=20: so many random days instead of
// the tests, see random.js. day=…: the number of the first one
const params = new URLSearchParams(location.search);
const OLD = params.has('old');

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
  // a check of designs that were never checked is a request of its own in the package for 2025.3
  if (answer.since === 1) post(w, issue, 'refresh', { since: 1 });
  // and Dev resources of removed designs go with the next run of the scheduled rule
  if (OLD && path === 'unlink') {
    const { turns } = w;
    w.turns = false;
    w.tick();
    w.turns = turns;
  }
  return answer.items ? { ...answer, ...w.request(issue, 'backend/designs') } : answer;
}
/** What the viewer asks for. Refusals come as in post. */
function get(w, issue, path, query) {
  try {
    return w.request(issue, 'backend/designs/' + path, { query });
  } catch (e) {
    if (!e.data) throw e;
    return { ...e.data, status: e.status };
  }
}
const pictures = (w, issue, { id, nodes, ...more }) => get(w, issue, 'images', { id, nodes: nodes.join(','), ...more });
const status = (w) => w.request(w.project, 'backend/project/status');
const file = (w, key = 'ShopAppKey0000000000001') => w.figma.files[key];
const frameOf = (w, n = 0) => file(w).pages[0].children[n];
/** Minutes later: several issues, but the checks of the project only once. */
function later(w, minutes, issues) {
  issues.forEach((issue, i) => { const kept = w.checks; w.age(issue, minutes); if (i) w.checks = kept; });
}
const stored = (issue) => ['fdDesigns', 'fdFigma', 'fdDone', 'fdLinked', 'fdEvents'].map((name) => issue.extensionProperties[name]).join('\n');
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
  const again = () => { w.ahead += 60 * MINUTE; post(w, issue, 'refresh', {}); };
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
  is(Object.keys(pictures(w, issue, { id, nodes: Array.from({ length: 100000 }, (x, i) => '1:' + i) }).images).length, 24);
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
  is([first.items.length, first.busy > 0, first.since, w.figma.log.length], [1, !OLD, OLD ? 1 : 0, 0], 'the answer does not wait for Figma');
  w.flush();
  if (OLD) w.request(issue, 'backend/designs/refresh', { method: 'POST', body: { since: first.since } });
  const answer = w.request(issue, 'backend/designs');
  const item = answer.items[0];
  is([answer.busy, answer.problem, item.title, item.file, item.status, item.by, item.err], [0, null, 'Order summary', 'Shop app', 'ready', '', '']);
  is(item.thumb.includes('Order%20summary'), true, 'preview');
  is(issue.fields['Design status'].name, 'Linked', 'the field shows at once that there is a design');
  w.minutes(1);
  is(issue.fields['Design status'].name, 'Ready for dev', 'and within a minute what Figma has told');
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
  is([answer.problem.code, Math.round((answer.problem.until - w.now()) / 1000), answer.until === answer.problem.until], ['rate', 120, true]);
  const before = w.figma.log.length;
  w.figma.limited = 0;
  post(w, issue, 'refresh', { force: true });
  w.tick();
  is(w.figma.log.length, before, 'requests during the pause');
  w.project.extensionProperties.fdPause = String(w.now() - 1);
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
  is(Object.keys(pictures(w, issue, { id, nodes: ['5:3'], scale: '2' }).images), ['5:3']);
  is(pictures(w, issue, { id, nodes: ['9:1'], scale: '2' }).status, 403);
  is(pictures(w, issue, { id, nodes: ['5:3', '9:1'] }).status, 403, 'also not together with the right one');
  is(pictures(w, issue, { id: 'WebsiteKey00000000000002', nodes: ['1:2'] }).status, 404, 'a design that is not linked');
});

test('pictures have the size that the viewer needs, and nobody can ask for larger ones than Figma draws in a moment', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const id = post(w, issue, 'link', { url: SHOP }).id;
  const asked = (nodes, more) => {
    w.figma.log.length = 0;
    pictures(w, issue, { id, nodes, ...more });
    const { ids, scale, format } = w.figma.log.find((one) => one.path.startsWith('/v1/images/')).query;
    return [ids, scale, format].join(' ');
  };
  is([asked(['5:3']), asked(['5:3'], { scale: '0.5' }), asked(['5:3'], { scale: '2', format: 'jpg' }), asked(['5:3', '5:4'], { scale: '0.333' })],
    ['5:3 0.25 png', '5:3 0.5 png', '5:3 2 jpg', '5:3,5:4 0.33 png']);
  is(['1000', '-3', '0', 'x', 'Infinity', '1e-9', '2.0001', '', 'NaN'].map((scale) => asked(['5:3'], { scale }).split(' ')[1]), ['2', '0.05', '0.25', '0.25', '2', '0.25', '2', '0.25', '0.25']);
  is([asked(['5:3', '5:4'], { scale: '2' }), asked(['5:3', '5:3'], { scale: '2' })], ['5:3,5:4 1 png', '5:3 2 png'], 'several at a time are smaller');
  is([asked(['5:3'], { full: 'true' }), asked(['5:3', '5:4'])], ['5:3 2 png', '5:3,5:4 0.25 png'], 'a page that was opened before the update from 1.1.0');
  is(['svg', 'pdf', 'JPG', 'jpg&scale=4', ''].map((format) => asked(['5:3'], { format }).split(' ')[2]), ['png', 'png', 'png', 'png', 'png']);
});

test('a link to a section shows what is in it, a link to a file everything', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const section = post(w, issue, 'link', { url: SHOP + '?node-id=7-1' }).id;
  is(w.request(issue, 'backend/designs/frames', { query: { id: section } }).frames.map((f) => f.id), ['7:1', '7:2', '7:3']);
  w.permissions = ['READ_ISSUE'];
  is(pictures(w, issue, { id: section, nodes: ['7:2', '9:1'] }).error, 'forbidden');
  is(Object.keys(pictures(w, issue, { id: section, nodes: ['7:2', '7:3'] }).images), ['7:2', '7:3']);
  // Figma allows few of these requests, so nobody asks for the frames of the section again. Editors could link every frame of the file anyway
  editor(w);
  w.figma.log.length = 0;
  is([Object.keys(pictures(w, issue, { id: section, nodes: ['7:2'], scale: '2' }).images), remarksOf(w, issue, section, '7:2').threads], [['7:2'], []]);
  is(w.figma.log.map((one) => one.path.split('/').slice(2).filter((part) => part !== 'ShopAppKey0000000000001').join('/')), ['images', 'files', 'files/comments']);
  is([remarksOf(w, issue, section, '9:1').error, w.figma.log.length], ['forbidden', 4], 'a frame beside it');
  const id = post(w, issue, 'link', { url: SHOP }).id;
  is(w.request(issue, 'backend/designs/frames', { query: { id } }).frames.map((f) => f.page + '/' + f.name),
    ['Checkout/Payment', 'Checkout/Order summary', 'Checkout/Delivery', 'Account/Sign in']);
});

test('removing takes the Dev resource and the field along', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const id = post(w, issue, 'link', { url: SHOP + '?node-id=5-3' }).id;
  is(post(w, issue, 'unlink', { id }).items, []);
  is([w.figma.dev.length, issue.fields['Design status']], [0, null]);
  w.tick();
  is(issue.extensionProperties.fdLinked, 'no', 'searches do not find the issue anymore');
  is(w.tick().startsWith('created: 1970'), true);
});

test('searches notice every change of the marks, though YouTrack keeps what they found', (w) => {
  rule(w, { when: 'linked', do: 'comment' });
  const [issue, other] = [w.addIssue('A-1', 'x'), w.addIssue('A-2', 'y')];
  post(w, other, 'link', { url: SITE });
  const shown = () => w.request(w.project, 'backend/project/designs').rows.map((row) => row.issue.id).sort().join();
  const inPlugin = () => w.request(null, 'editor/file', { query: { key: KEY } }).issues.map((one) => one.id).join();
  for (let n = 1; n < 4; n++) {
    const { id } = post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
    is([shown(), inPlugin()], ['A-1,A-2', 'A-1'], 'linked');
    w.minutes(2);
    is(issue.made.length, n, 'the automation acts each time');
    post(w, issue, 'unlink', { id });
    w.minutes(2);
    w.tick();
    is([shown(), inPlugin(), issue.extensionProperties.fdLinked, issue.extensionProperties.fdEvents], ['A-2', '', 'no', 'no'], 'removed');
  }
});

test('two scripts that store something in an issue for the first time at the same moment', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const link = (node) => w.request(issue, 'backend/designs/link', { method: 'POST', body: { url: SHOP + '?node-id=' + node } });
  const stores = issue.extensionProperties;
  let others = () => link('5-4');
  Object.defineProperty(issue, 'extensionProperties', { get: () => { const run = others; others = null; if (run) w.interrupt(run); return stores; } });
  let refused = null;
  try { link('5-3'); } catch (e) { refused = e; }
  is([refused.status, refused.data.error], [OLD ? 400 : 409, 'invalid_properties'], 'YouTrack undoes what the second one did');
  is(w.designs(issue).items.map((i) => i.node), ['5:4']);
  link('5-3');
  is(w.designs(issue).items.map((i) => i.node), ['5:4', '5:3'], 'the pages of the app send it again');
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
  is(/^issue id: A-\d$/.test(w.tick()), true, 'the rule runs for one of them');
  is([calls(w, '/meta'), w.figma.log.length], [1, 2], 'nothing changed: the file, and the frame, because its status may change without a new version of the file');
  const before = issues.map(stored);
  later(w, 31, issues);
  const aged = issues.map(stored);
  w.figma.log.length = 0;
  w.tick();
  is(w.figma.log.length, 2);
  is([show(issues.map(stored)) === show(aged), show(before) === show(aged)], [true, false], 'issues are not written without a change');
  is(w.request(issues[1], 'backend/designs').items[0].checked > w.now() - MINUTE, true, 'the panel knows about the check');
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
  is(limited() <= 5 && limited() > 2, true, 'requests: ' + limited());
  work(w, 20);
  is(w.issues.filter((i) => !w.designs(i).items[0].thumb).length, 0, 'all have a preview in the end');
});

/** Other files in the project, so that the scheduled rule has to share its requests. */
function moreFiles(w, count) {
  for (let n = 0; n < count; n++) {
    w.figma.files['MoreFilesKey00000000' + (100 + n)] = { ...file(w, 'WebsiteKey00000000000002') };
    post(w, w.addIssue('M-' + n, 'x'), 'link', { url: `https://www.figma.com/design/MoreFilesKey00000000${100 + n}/M?node-id=1-2` });
  }
}

[[12, 4, 2], [24, 10, 2], [120, 35, 3]].forEach(([count, minutes, all]) => test('the more files there are, the less often are they and their frames looked at: ' + count, (w) => {
  // in two projects
  const [home, other] = [w.project, w.addProject('WEB', 'Website')];
  for (let n = 0; n < count; n++) says(w, w.addIssue('M-' + n, 'x', { project: n % 2 ? home : other }), [otherFile(w, n) + '1-1']);
  work(w, 3 * 60);
  w.figma.log.length = 0;
  work(w, 60);
  const [checks, looks] = [calls(w, '/meta') / count, w.figma.log.filter((c) => /files\/\w+$/.test(c.path)).length / count];
  // a project with sixty files needs more than five chains for a round
  is([checks >= 0.65 * 60 / all, checks <= 1.1 * 60 / all, Math.abs(looks - 60 / minutes) <= 60 / minutes / 10], [true, true, true],
    checks + ' checks and ' + looks + ' looks at each file in an hour');
}));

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

test('the prototype of a linked frame in a comment is not another design', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const write = (text) => w.changed(issue, { comments: w.comment(text) });
  post(w, issue, 'comment', { id: post(w, issue, 'link', { url: SHOP + '?node-id=5-3' }).id, prototype: true });
  is(issue.made[0], '![Payment](https://www.figma.com/proto/ShopAppKey0000000000001/Shop-app?node-id=5-3)');
  write(issue.made[0]);
  is(w.designs(issue).items.length, 1);
  // of a frame that is not linked, it is one; and a person may link both
  write('https://www.figma.com/proto/ShopAppKey0000000000001/Shop-app?node-id=5-4');
  post(w, issue, 'link', { url: 'https://www.figma.com/proto/ShopAppKey0000000000001/Shop-app?node-id=5-3' });
  is(w.designs(issue).items.map((item) => [item.node, item.kind]), [['5:3', 'design'], ['5:4', 'proto'], ['5:3', 'proto']]);
  const other = w.addIssue('A-2', 'x', { description: 'https://www.figma.com/proto/ShopAppKey0000000000001/Shop-app?node-id=5-3 of ' + SHOP + '?node-id=5-3' });
  w.changed(other, { changed: ['description'] });
  is(w.designs(other).items.map((item) => item.kind), ['design']);
});

test('the project list has only issues that the person can see', (w) => {
  const a = w.addIssue('A-1', 'x');
  const b = w.addIssue('A-2', 'secret', { visible: false });
  [a, b].forEach((issue) => post(w, issue, 'link', { url: SHOP }));
  is(w.request(w.project, 'backend/project/designs').rows.map((r) => r.issue.id), ['A-1']);
  is(status(w), { field: 'Design status', hasField: true, missing: [], account: 'YouTrack Bot', plan: false, error: '', reason: '', until: 0, noEntries: false, second: null });
});

test('a project without the field, and broken data', (w) => {
  w.hasField = false;
  const issue = w.addIssue('A-1', 'x');
  issue.extensionProperties.fdDesigns = '{"items":[null,{"id":5}],"gone":"x"';
  w.checks = '{"a":1,';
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
  const before = show([stored(issue), w.checks]);
  is(pictures(w, issue, { id, nodes: ['5:3'], scale: '2' }).status, 429);
  is(refused(() => w.request(issue, 'backend/designs/frames', { query: { id } })), 429);
  is([w.project.extensionProperties.fdPause, show([stored(issue), w.checks]) === before], [null, true]);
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
  store.left[0].wait = w.now() - 1;
  w.keep(issue, store);
  w.tick();
  is([w.figma.dev.length, w.designs(issue).left], [0, []]);
  // removed during a pause of the project
  const next = post(w, issue, 'link', { url: SHOP + '?node-id=5-4' }).id;
  w.project.extensionProperties.fdPause = String(w.now() + 5 * MINUTE);
  post(w, issue, 'unlink', { id: next });
  is(w.figma.dev.length, 1);
  w.ahead += 6 * MINUTE;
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
  const touch = (n, by) => { const now = new Date(w.now()).toISOString(); frameOf(w, n).lastModified = now; Object.assign(file(w), { touched: now, by, version: file(w).version + '1' }); };
  touch(0, 'Maya');
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  is(seen(), ['Payment', 'Maya']);
  w.age(issue, 60);
  frameOf(w, 0).lastModified = new Date(w.now() - 60 * MINUTE).toISOString();
  const store = w.designs(issue); store.items[0].at = Date.parse(frameOf(w, 0).lastModified); w.keep(issue, store);
  touch(1, 'Jonas');
  post(w, issue, 'refresh', { force: true });
  is(seen(), ['Payment', 'Maya'], 'Jonas changed another frame');
  frameOf(w, 0).lastModified = new Date(w.now() - 30 * MINUTE).toISOString();
  again();
  is(seen(), ['Payment', ''], 'a change whose person is not known');
  post(w, issue, 'link', { url: SHOP });
  is(seen(1), ['Shop app', 'Jonas'], 'the whole file');
  // Maya changes this frame, and a minute later Jonas another one
  frameOf(w, 0).lastModified = new Date(w.now() - 1 * MINUTE).toISOString();
  Object.assign(file(w), { touched: frameOf(w, 0).lastModified, by: 'Maya', version: '70' });
  again();
  is(seen(), ['Payment', 'Maya']);
  touch(1, 'Jonas');
  again();
  is(seen(), ['Payment', 'Maya'], 'Jonas came later');
  // somebody changes the frame after Figma has told who changed the file last
  Object.assign(file(w), { touched: new Date(w.now() - 50 * MINUTE).toISOString(), by: 'Jonas', version: '71' });
  frameOf(w, 0).lastModified = new Date(w.now()).toISOString();
  again();
  is(seen(), ['Payment', ''], 'newer than what Figma said about the file');
});

/** The check of the scheduled rule, and the automation that writes the field after it. */
const tickAndWrite = (w) => { w.tick(); w.minutes(1); };

test('the field is filled when the project gets it after the design', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const find = w.project.findFieldByName;
  w.project.findFieldByName = () => null;
  post(w, issue, 'link', { url: SHOP + '?node-id=5-4' });
  is(issue.fields['Design status'] || null, null);
  w.project.findFieldByName = find;
  w.age(issue, 60);
  tickAndWrite(w);
  is((issue.fields['Design status'] || {}).name, 'Ready for dev');
  issue.fields['Design status'] = { name: 'Completed' };
  w.age(issue, 60);
  tickAndWrite(w);
  is(issue.fields['Design status'].name, 'Completed', 'without a change in Figma, what people chose stays');
  w.age(issue, 60);
  post(w, issue, 'refresh', {});
  w.minutes(1);
  is(issue.fields['Design status'].name, 'Completed', 'also when somebody opens the issue');
  issue.fields['Design status'] = null;
  [1, 2].forEach(() => { w.age(issue, 60); tickAndWrite(w); });
  is(issue.fields['Design status'], null, 'emptied on purpose');
  // the field has no value for the new status; a project admin adds it later
  w.values.splice(w.values.indexOf('Completed'), 1);
  issue.fields['Design status'] = { name: 'Ready for dev' };
  frameOf(w, 1).devStatus = { type: 'COMPLETED' };
  w.age(issue, 60);
  tickAndWrite(w);
  is(issue.fields['Design status'], null, 'an old status would be wrong');
  w.values.push('Completed');
  w.age(issue, 60);
  tickAndWrite(w);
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
  w.minutes(1);
  is(issue.fields['Design status'], 'Ready for dev', 'a text');
  issue.fields['Design status'] = null;
  w.project.findFieldByName = (name) => Object.assign({}, find(name), { typeName: 'enum[1]' });
  w.age(issue, 60);
  tickAndWrite(w);
  is((issue.fields['Design status'] || {}).name, 'Ready for dev', 'now with values');
  const other = w.addIssue('A-2', 'x');
  w.settings.statusField = '';
  post(w, other, 'link', { url: SHOP + '?node-id=5-4' });
  other.fields['Design status'] = { name: 'None' };
  w.settings.statusField = 'Design status';
  const kept = w.values.splice(0);
  w.age(other, 60);
  post(w, other, 'refresh', {});
  w.minutes(1);
  is(other.fields['Design status'].name, 'None', 'the field has no value for the status yet');
  w.values.push(...kept);
  w.age(other, 60);
  tickAndWrite(w);
  is(other.fields['Design status'].name, 'Ready for dev');
});

test('opening an issue asks for the status of a frame when only its file was checked', (w) => {
  const issue = w.addIssue('A-1', 'x');
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  moreFiles(w, 20);
  // up to a round in which other frames have their turn
  do { w.figma.log.length = 0; later(w, 5, w.issues); w.tick(); } while (w.figma.log.some((c) => c.path === '/v1/files/' + KEY));
  is(w.designs(issue).items[0].status, '');
  // marking a frame leaves the version of the file alone
  frameOf(w, 0).devStatus = { type: 'READY_FOR_DEV' };
  is(w.request(issue, 'backend/designs').now - w.request(issue, 'backend/designs').items[0].checked > 4 * MINUTE, true, 'the panel sees that it is old');
  is(post(w, issue, 'refresh', {}).items[0].status, 'ready');
});

test('a refused change of a Dev resource is tried again', (w) => {
  const issue = w.addIssue('A-1', 'Secret merger');
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  const names = () => w.figma.dev.map((d) => d.name);
  const wait = (minutes) => { const store = w.designs(issue); store.items.forEach((i) => { i.devWait -= minutes * MINUTE; }); w.keep(issue, store); w.age(issue, minutes); w.tick(); };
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
  w.keep(issue, store);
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
  is(w.figma.dev.map((d) => d.id), ['d1'], 'the entry of a removed design goes');
  w.ahead += 60 * MINUTE;
  w.tick();
  // in the package for YouTrack Server 2025.3 a run that has changed a mark leaves the rest to the next one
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
  w.keep(issue, store);
  w.figma.broken = { path: '/v1/files/ShopAppKey0000000000001/dev_resources', code: 403, body: {} };
  w.settings.backlinks = false;
  w.age(issue, 60);
  w.tick();
  const before = calls(w, 'dev_resources');
  const saved = stored(issue);
  for (let n = 0; n < 4; n++) w.tick();
  is([calls(w, 'dev_resources'), stored(issue) === saved], [before, true]);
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
  is([answer.problem.code, Math.round((answer.problem.until - w.now()) / 60 / MINUTE), answer.until], ['rate', 24, 0], 'Figma says five days, but somebody may enter a better token');
  is([answer.items[0].file, answer.items[0].err], ['Website 2027', ''], 'at least the name');
  is(post(w, other, 'link', { url: SHOP + '?node-id=5-3' }).items[0].title, 'Payment', 'others go on');
  later(w, 40, [issue, other]);
  w.checks = show({ ...JSON.parse(w.checks), WebsiteKey00000000000002: { w: w.now() + 8e7, r: 1 } });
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
  later(w, 4, [bad, good]);
  w.figma.log.length = 0;
  w.tick();
  is([calls(w, 'WebsiteKey'), calls(w, 'ShopAppKey')], [0, 2], 'it waits longer than the others');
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

test('the field gets no new values by itself', (w) => {
  w.values.length = 1;
  const issue = w.addIssue('A-1', 'x');
  post(w, issue, 'link', { url: SHOP + '?node-id=5-4' });
  w.minutes(1);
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

test('several scripts at the same time: people link and remove designs while a check waits for Figma', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const link = (node) => w.request(issue, 'backend/designs/link', { method: 'POST', body: { url: SHOP + '?node-id=' + node } });
  const nodes = () => w.designs(issue).items.map((i) => i.node + ' ' + i.title);
  /** The frame is new, so the check has something to save. */
  const check = (meanwhile) => {
    frameOf(w).lastModified = new Date(w.now() + w.figma.log.length * 1000).toISOString();
    w.age(issue, 60);
    w.meanwhile = meanwhile;
    w.tick();
    w.flush();
    is(w.meanwhile, null, 'the check has asked');
  };
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  check(() => link('5-4'));
  is(nodes(), ['5:3 Payment', '5:4 ' + (OLD ? '' : 'Order summary')], 'linked during a check');
  is(w.designs(issue).items[0].at, Date.parse(frameOf(w).lastModified), 'and the check counts, too');
  check(() => {});
  is([nodes(), w.figma.dev.map((d) => d.node_id)], [['5:3 Payment', '5:4 Order summary'], ['5:3', '5:4']]);
  // somebody opens the issue at the same moment
  w.age(issue, 60);
  frameOf(w).devStatus = { type: 'READY_FOR_DEV' };
  w.meanwhile = () => link('7-1');
  post(w, issue, 'refresh', {});
  is([w.designs(issue).items.map((i) => i.node), w.designs(issue).items[0].status], [['5:3', '5:4', '7:1'], 'ready']);
  const id = w.designs(issue).items[1].id;
  check(() => w.request(issue, 'backend/designs/unlink', { method: 'POST', body: { id } }));
  muchLater(w, issue);
  is([w.designs(issue).items.map((i) => i.node), w.designs(issue).gone, w.designs(issue).left], [['5:3', '7:1'], [id], []], 'removed during a check');
  is(w.figma.dev.map((d) => d.node_id), ['5:3', '7:1'], 'its entry in Figma is gone, too');
});

test('what version 1.0.0 stored', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const links = ['5-3', '5-4'].map((node) => w.core.parseUrl(SHOP + '?node-id=' + node));
  const item = (link, title) => ({ ...link, title, file: 'Shop app', type: 'FRAME', status: 'ready', at: 5, by: 'Ayşe', thumb: 'https://x/1.png', thumbAt: 5, w: 390, version: '9', checked: 5, nodeAt: 5,
    dev: title === 'Payment' ? 'd1' : '', devFor: '', devWait: 0, devNot: '', err: '', added: 4, addedBy: 'nora', source: 'panel' });
  issue.extensionProperties.fdDesigns = show({ v: 1, items: [item(links[0], 'Payment'), item(links[1], 'Order')], gone: ['x/1:1'], left: [{ main: 'ShopAppKey0000000000001', node: '7:1', dev: 'd2', devFor: '', at: 5, wait: 0 }], busy: 0, filled: 'Design status enum[1]', problem: null });
  issue.extensionProperties.fdLinked = 'yes';
  const before = w.designs(issue);
  is([before.items.map((i) => i.title + ' ' + i.dev), before.gone, before.left.map((l) => l.dev), before.filled], [['Payment d1', 'Order '], ['x/1:1'], ['d2'], 'Design status enum[1] ready']);
  w.tick();
  const after = w.designs(issue);
  is([after.items.map((i) => i.title), after.gone, after.left, after.items[0].checked > 5], [['Payment', 'Order summary'], ['x/1:1'], [], true]);
  is(post(w, issue, 'unlink', { id: links[0].id }).items.map((i) => i.title), ['Order summary']);
});

test('names from the Figma plugin stay until Figma tells better ones', (w) => {
  const issue = w.addIssue('A-1', 'x');
  post(w, issue, 'link', { source: 'figma', designs: [{ url: PRIVATE + '?node-id=5-3', names: { title: 'Login', file: 'Secret app' } }] });
  const names_ = () => w.designs(issue).items.map((i) => [i.title, i.file, i.err]);
  is(names_(), [['Login', 'Secret app', 'forbidden']]);
  // a check that began before knows nothing about the design
  issue.extensionProperties.fdFigma = null;
  is(names_(), [['Login', 'Secret app', '']]);
  delete file(w, 'PrivateKey00000000000003').denied;
  file(w, 'PrivateKey00000000000003').pages = [{ id: '0:1', name: 'P', type: 'CANVAS', children: [{ id: '5:3', name: 'Sign in', type: 'FRAME', children: [] }] }];
  post(w, issue, 'refresh', { force: true });
  is(names_(), [['Sign in', 'Secret', '']]);
});

test('a prepared address of the link page hides nothing', ({ core }) => {
  const page = (titles, file_) => core.readLinkPage('?url=' + encodeURIComponent(SHOP + '?node-id=5-3 ' + SITE) + '&title=' + encodeURIComponent(titles) + '&file=' + encodeURIComponent(file_ || ''));
  is(page(' \t\n\u200b\u202e', ' ').map((d) => [d.title, d.file]), [['Shop app', 'Shop app'], ['Website', 'Website']], 'empty names');
  is(page('Login\u202e\n' + 'x'.repeat(5000)).map((d) => d.title.length), [5, 120]);
  is(page('👩‍💻 Kit\nنامه‌ها').map((d) => d.title), ['👩‍💻 Kit', 'نامه‌ها'], 'real names stay as they are');
  is(page('a\nb').map((d) => [d.key, d.node]), [['ShopAppKey0000000000001', '5:3'], ['WebsiteKey00000000000002', '']], 'what the sender cannot choose');
});

// ------------------------------------------------------------------ automation

const TEAMS = 'https://prod-12.westeurope.logic.azure.com:443/workflows/0123456789abcdef0123456789abcdef/triggers/manual/paths/invoke?api-version=2016-06-01&sp=%2Ftriggers%2Fmanual%2Frun&sv=1.0';
const channels = { slackToken: { secret: 'xoxb-test' }, teamsAddress: TEAMS, teamsSignature: { secret: 'a-B_c' } };

/** Stores a rule as the page does when YouTrack did not let it make the tag. Returns the overview, or the part that is not right. */
function rule(w, given) {
  try {
    return w.request(w.project, 'backend/project/rules', { method: 'POST', body: { tagged: true, ...given } });
  } catch (e) {
    if (!e.data) throw e;
    return e.data.part;
  }
}
const rulesOf = (w) => w.request(w.project, 'backend/project/rules');
const problems = (w) => { const { rules, log } = rulesOf(w); return rules.map((one) => (log[one.id] ? log[one.id].problem : null)); };
const tagsOf = (issue) => issue.tags.list.map((tag) => tag.name);
/** An issue with the frame Payment. */
function linked(w, more = {}) {
  const issue = w.addIssue('A-1', 'Pay with a card', more);
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  return issue;
}
/** Somebody marks the frame in Figma, or changes it, and the app notices it. */
function inFigma(w, issue, status_, changed) {
  frameOf(w).devStatus = status_ ? { type: status_ } : undefined;
  if (changed) {
    frameOf(w).lastModified = new Date(w.now() + changed * 1000).toISOString();
    file(w).version = String(Number(file(w).version) + 1);
  }
  w.age(issue, 31);
  w.tick();
}

test('a rule acts once, within a minute, as the workflow account', (w) => {
  rule(w, { when: 'linked', do: 'tag', tag: ' Design ' });
  rule(w, { when: 'ready', do: 'field', field: 'State', value: 'Open' });
  rule(w, { when: 'ready', do: 'comment' });
  const issue = linked(w);
  is([tagsOf(issue), issue.extensionProperties.fdEvents], [[], 'yes'], 'nothing happens while somebody waits');
  w.minutes(1);
  is([tagsOf(issue), w.tags[0].owner.login], [['Design'], 'workflow']);
  is([w.minutes(1), issue.extensionProperties.fdEvents], ['issue id: A-1', 'no'], 'the mark goes in a run of its own');
  inFigma(w, issue, 'READY_FOR_DEV');
  is([issue.fields.State, issue.made.length], [undefined, 0]);
  w.minutes(1);
  is([issue.fields.State.name, issue.made], ['Open', ['A Figma design is ready for development: [Payment](' + SHOP + '?node-id=5-3), Shop app']]);
  const { rules, log } = rulesOf(w);
  is(rules.map((one) => [one.when, one.do, log[one.id].issue, log[one.id].problem]), [['linked', 'tag', 'A-1', ''], ['ready', 'field', 'A-1', ''], ['ready', 'comment', 'A-1', '']]);
  w.minutes(1);
  is(w.minutes(5).startsWith('created: 1970'), true, 'nothing left');
  inFigma(w, issue, 'READY_FOR_DEV');
  w.minutes(2);
  is([issue.made.length, w.designs(issue).events], [1, []], 'only once');
  inFigma(w, issue, 'COMPLETED');
  inFigma(w, issue, 'READY_FOR_DEV');
  w.minutes(2);
  is(issue.made.length, 2, 'and again when it happens again');
});

test('without a rule for it nothing is noted', (w) => {
  rule(w, { when: 'ready', do: 'comment', on: false });
  rule(w, { when: 'pull', do: 'comment' });
  const issue = linked(w);
  inFigma(w, issue, 'READY_FOR_DEV', 5);
  is(w.designs(issue).events.map((event) => event.type), ['status'], 'only that the field has to follow');
  w.minutes(2);
  is([w.designs(issue).events, issue.extensionProperties.fdEvents, issue.made.length, issue.fields['Design status'].name], [[], 'no', 0, 'Ready for dev']);
});

test('several scripts at the same time: a rule sends a message while a design becomes ready', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'linked', do: 'slack', channel: '#design' });
  rule(w, { when: 'ready', do: 'comment' });
  const issue = linked(w);
  w.meanwhile = () => inFigma(w, issue, 'READY_FOR_DEV');
  w.minutes(1);
  is([w.messages.length, issue.made.length, w.designs(issue).items[0].status], [1, 0, 'ready']);
  w.minutes(4);
  is([w.messages.length, issue.made.length], [1, 1], 'each happens once');
  is([w.designs(issue).events, issue.extensionProperties.fdEvents], [[], 'no']);
  // and a check that takes long, while the automation finishes something else
  post(w, issue, 'link', { url: SHOP + '?node-id=5-4' });
  w.meanwhile = () => w.minutes(1);
  inFigma(w, issue, 'COMPLETED');
  // a run that waits does not go on after this minute, and takes the place of the next one
  w.ahead += MINUTE;
  inFigma(w, issue, 'COMPLETED');
  inFigma(w, issue, 'READY_FOR_DEV');
  w.minutes(4);
  is([w.messages.length, issue.made.length], [2, 2]);
});

test('people and a check have something for the automation at the same moment, and nothing is undone', (w) => {
  // without the custom field, the first event of an issue can come long after its first design
  w.hasField = false;
  const issue = linked(w);
  rule(w, { when: 'linked', do: 'comment' });
  rule(w, { when: 'ready', do: 'comment' });
  is([w.designs(issue).events, w.minutes(3).startsWith('created: 1970')], [[], true], 'the automation has nothing to do');
  w.meanwhile = () => post(w, issue, 'link', { url: SITE });
  inFigma(w, issue, 'READY_FOR_DEV');
  is([w.meanwhile, w.designs(issue).events.map((event) => event.type).sort()], [null, ['linked', 'ready']]);
  w.minutes(5);
  is([issue.made.length, w.designs(issue).events, issue.extensionProperties.fdEvents], [2, [], 'no']);
});

test('an event that lost its mark is found again', (w) => {
  rule(w, { when: 'ready', do: 'comment' });
  const issue = linked(w);
  inFigma(w, issue, 'READY_FOR_DEV');
  // the automation took the mark away in the moment in which the check wrote it
  Object.assign(issue.extensionProperties, { fdEvents: 'no', fdNoEvents: 'yes' });
  w.minutes(3);
  is(issue.made.length, 0);
  w.tick();
  is(issue.extensionProperties.fdEvents, 'yes');
  w.minutes(3);
  is([issue.made.length, issue.extensionProperties.fdEvents], [1, 'no']);
});

test('searches notice a mark that has lost its second property, and the check puts it in order', (w) => {
  rule(w, { when: 'linked', do: 'comment' });
  const issue = linked(w);
  const other = w.addIssue('A-2', 'y');
  post(w, other, 'unlink', { id: post(w, other, 'link', { url: SITE }).id });
  const marks = (one) => ['fdEvents', 'fdNoEvents', 'fdLinked', 'fdNotLinked'].map((name) => one.extensionProperties[name]).join();
  const shown = () => [...new Set(w.request(w.project, 'backend/project/designs').rows.map((row) => row.issue.id))].sort().join();
  w.minutes(3);
  w.tick();
  is([marks(issue), marks(other), shown()], ['no,yes,yes,', 'no,yes,no,yes', 'A-1']);
  issue.extensionProperties.fdNoEvents = null;
  other.extensionProperties.fdNotLinked = null;
  // now YouTrack keeps what these searches find
  w.minutes(1);
  is(shown(), 'A-1');
  const { id } = post(w, other, 'link', { url: SITE });
  is([shown(), marks(other)], ['A-1,A-2', 'yes,,yes,new'], 'linked again');
  w.minutes(4);
  post(w, issue, 'link', { url: SHOP + '?node-id=5-4' });
  is([marks(issue), issue.made.length], ['yes,new,yes,', 1]);
  w.minutes(4);
  is([marks(issue), issue.made.length], ['no,,yes,', 2], 'the automation finds the event');
  w.tick();
  is(marks(issue), 'no,yes,yes,', 'in order');
  post(w, other, 'unlink', { id });
  w.minutes(3);
  w.tick();
  is([shown(), marks(other)], ['A-1', 'no,yes,no,']);
  for (let n = 0; n < 13; n++) { w.ahead += 5 * MINUTE; w.tick(); }
  is(marks(other), 'no,yes,no,yes', 'once in an hour the check looks at issues without designs, too');
});

test('a design in a comment that is saved at the moment when the check takes the mark away', (w) => {
  const [issue, other] = [w.addIssue('A-1', 'x'), w.addIssue('A-2', 'y')];
  const marks = () => [issue.extensionProperties.fdLinked, issue.extensionProperties.fdNotLinked];
  const shown = () => w.request(w.project, 'backend/project/designs').rows.map((row) => row.issue.id).sort().join();
  // without a field there is no event, which would make YouTrack search again
  w.hasField = false;
  const { id } = post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  post(w, other, 'link', { url: SITE });
  w.minutes(3);
  post(w, issue, 'unlink', { id });
  w.ahead += 10 * MINUTE;
  // the rules that run when a comment is saved are not at their end yet when the check runs, and somebody looks at all designs
  const comments = w.comment('See ' + SHOP + '?node-id=5-4');
  const { forEach } = comments;
  comments.forEach = (f) => {
    comments.forEach = forEach;
    w.interrupt(() => { w.tick(); is([marks(), shown()], [['no', 'yes'], 'A-2']); });
    comments.forEach(f);
  };
  w.changed(issue, { comments });
  is([marks(), shown()], [['yes', 'yes'], 'A-2'], 'YouTrack has kept what it has found');
  for (let n = 0; n < 13; n++) { w.ahead += 5 * MINUTE; w.tick(); }
  is([marks(), shown(), w.designs(issue).items.map((item) => item.title)], [['yes', null], 'A-1,A-2', ['Order summary']]);
});

test('a project with nothing left to check has its turn once in five minutes', (w) => {
  const [issue, done] = [w.addIssue('A-1', 'x'), w.addIssue('A-2', 'y', { isResolved: true })];
  const { id } = post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  post(w, done, 'link', { url: SITE });
  w.turns = true;
  w.live(12);
  post(w, issue, 'unlink', { id });
  w.live(12);
  is(issue.extensionProperties.fdLinked, 'no');
  let looks = 0;
  let turns = 0;
  const { extensionProperties } = done;
  Object.defineProperty(done, 'extensionProperties', { get: () => { looks += 1; return extensionProperties; } });
  w.live(60, () => { turns += looks > 0 ? 1 : 0; looks = 0; });
  is(turns <= 16, true, turns + ' turns in an hour');
});

test('somebody links a design at the moment when the check takes the mark of the issue away', (w) => {
  const [issue, other] = [w.addIssue('A-1', 'x'), w.addIssue('A-2', 'y')];
  const { id } = post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  post(w, other, 'link', { url: SITE });
  w.minutes(3);
  post(w, issue, 'unlink', { id });
  // the package for YouTrack Server 2025.3 waits for Figma in a script that has changed something
  w.meanwhile = () => post(w, issue, 'link', { url: SHOP + '?node-id=5-4' });
  w.ahead += 10 * MINUTE;
  w.tick();
  w.tick();
  is([w.meanwhile, w.designs(issue).items.map((item) => item.node), issue.extensionProperties.fdLinked], [null, ['5:4'], 'yes']);
  is(w.request(w.project, 'backend/project/designs').rows.map((row) => row.issue.id).sort(), ['A-1', 'A-2']);
});

test('several designs are one message, and what is over is not announced', (w) => {
  rule(w, { when: 'linked', do: 'comment', lang: 'tr' });
  rule(w, { when: 'ready', do: 'comment' });
  const issue = linked(w);
  post(w, issue, 'link', { url: SITE + '?node-id=1-2' });
  w.minutes(1);
  is(issue.made, ['2 Figma tasarımı bağlandı:\n\n- [Payment](' + SHOP + '?node-id=5-3), Shop app\n- [Home, desktop](' + SITE + '?node-id=1-2), Website 2027']);
  inFigma(w, issue, 'READY_FOR_DEV');
  w.age(issue, 31);
  frameOf(w).devStatus = undefined;
  w.tick();
  w.minutes(2);
  is([issue.made.length, w.designs(issue).events], [1, []], 'somebody took the mark away before the rules acted');
});

test('a design that was ready when it was linked announces nothing', (w) => {
  rule(w, { when: 'ready', do: 'field', field: 'State', value: 'Open' });
  const issue = w.addIssue('A-1', 'x');
  w.figma.own.ShopAppKey0000000000001 = 4000;
  post(w, issue, 'link', { url: SHOP + '?node-id=5-4' });
  delete w.figma.own.ShopAppKey0000000000001;
  w.age(issue, 90);
  w.tick();
  w.minutes(2);
  is([w.designs(issue).items[0].status, issue.fields.State], ['ready', undefined]);
});

test('what somebody finds by opening the issue counts, too', (w) => {
  rule(w, { when: 'ready', do: 'comment' });
  const issue = linked(w);
  frameOf(w).devStatus = { type: 'READY_FOR_DEV' };
  is(post(w, issue, 'refresh', { force: true }).items[0].status, 'ready');
  is(issue.made.length, 0, 'not with the rights of that person');
  w.minutes(1);
  is(issue.made.length, 1);
});

test('a change counts when people have stopped, or after two hours', (w) => {
  rule(w, { when: 'changed', do: 'comment' });
  rule(w, { when: 'changedReady', do: 'comment' });
  const issue = linked(w);
  let time = 0;
  const change = (status_) => { time += 60; inFigma(w, issue, status_, time); };
  change();
  w.minutes(10);
  change();
  w.minutes(10);
  is(issue.made.length, 0, 'still at work');
  w.minutes(7);
  is([issue.made.length, issue.made[0].startsWith('A Figma design has changed: ')], [1, true]);
  change('READY_FOR_DEV');
  w.minutes(20);
  is(issue.made.length, 2, 'it was not ready before this change');
  change('READY_FOR_DEV');
  w.minutes(20);
  is([issue.made.length, issue.made[3].startsWith('A Figma design that is ready for development has changed: ')], [4, true]);
  for (let n = 0; n < 11; n++) { change('READY_FOR_DEV'); w.minutes(10); }
  is(issue.made.length, 4);
  change('READY_FOR_DEV');
  w.minutes(12);
  is(issue.made.length, 6, 'two hours without a break');
});

test('a rule can ask for the value of a field', (w) => {
  rule(w, { when: 'ready', only: { field: 'State', value: 'In Progress' }, do: 'comment', text: 'Please compare it with your work' });
  rule(w, { when: 'ready', do: 'field', field: 'State', value: 'In Progress' });
  const issue = linked(w);
  inFigma(w, issue, 'READY_FOR_DEV');
  w.minutes(2);
  is([issue.made.length, issue.fields.State.name], [0, 'In Progress'], 'it had another value when the design became ready');
  inFigma(w, issue, 'COMPLETED');
  inFigma(w, issue, 'READY_FOR_DEV');
  w.minutes(2);
  is(issue.made.map((text) => text.split(':')[0]), ['Please compare it with your work']);
});

test('a resolved issue is not opened again', (w) => {
  rule(w, { when: 'ready', do: 'field', field: 'State', value: 'Open' });
  const issue = linked(w);
  Object.assign(issue, { isResolved: true, fields: { State: { name: 'Fixed' } } });
  post(w, issue, 'refresh', {});
  frameOf(w).devStatus = { type: 'READY_FOR_DEV' };
  post(w, issue, 'refresh', { force: true });
  w.minutes(1);
  is([issue.fields.State.name, problems(w)], ['Fixed', ['resolved']]);
});

test('e-mails go only to people who can see the issue', (w) => {
  rule(w, { when: 'ready', do: 'email', to: 'Assignee' });
  rule(w, { when: 'completed', do: 'email', to: '' });
  rule(w, { when: 'linked', do: 'email', to: 'Assignee' });
  const issue = linked(w, { fields: { Assignee: w.people.nora } });
  w.minutes(1);
  is([w.mails.length, problems(w)[2]], [0, ''], 'nora has linked it');
  issue.fields.Assignee = w.people.jonas;
  inFigma(w, issue, 'READY_FOR_DEV');
  w.minutes(1);
  is(w.mails.map((mail) => [mail.to, mail.subject]), [['jonas', '[A-1] A Figma design is ready for development']]);
  is(w.mails[0].body, '<p>A Figma design is ready for development</p><p><a href="https://youtrack.example.com/issue/A-1">A-1 Pay with a card</a></p><ul><li><a href="' + SHOP +
    '?node-id=5-3">Payment</a>, Shop app</li></ul><p>Sent by an automation of the project Web shop.</p>');
  inFigma(w, issue, 'COMPLETED');
  w.minutes(1);
  is(w.mails.map((mail) => mail.to), ['jonas', 'ayse'], 'the reporter');
  issue.hiddenFrom = ['jonas'];
  inFigma(w, issue, 'READY_FOR_DEV');
  w.minutes(1);
  is([w.mails.length, problems(w)[0]], [2, 'nobody']);
  issue.hiddenFrom = [];
  w.people.jonas.isBanned = true;
  inFigma(w, issue, undefined);
  inFigma(w, issue, 'READY_FOR_DEV');
  w.minutes(1);
  is([w.mails.length, problems(w)[0]], [2, 'nobody']);
  issue.fields.Assignee = null;
  inFigma(w, issue, undefined);
  inFigma(w, issue, 'READY_FOR_DEV');
  w.minutes(1);
  is(problems(w)[0], 'nobody');
});

test('messages go to Slack with its token and to Teams with the signature, and nowhere with the token of Figma', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'ready', do: 'slack', channel: '#design', text: 'Ready *now* & here' });
  rule(w, { when: 'ready', do: 'teams' });
  const issue = linked(w);
  inFigma(w, issue, 'READY_FOR_DEV');
  w.minutes(2);
  is(w.messages.length, 2);
  const [slack, teams] = w.messages;
  is([slack.url, slack.headers], ['https://slack.com/api/chat.postMessage', { Authorization: 'Bearer xoxb-test', 'Content-Type': 'application/json; charset=utf-8' }]);
  is(slack.body, { channel: '#design', parse: 'none', unfurl_links: false, unfurl_media: false, text: '*Ready  now  &amp; here*\n<https://youtrack.example.com/issue/A-1|A-1 Pay with a card>\n<' + SHOP + '?node-id=5-3|Payment>, Shop app' });
  is([teams.url, teams.query, teams.headers], [TEAMS.split('?')[0], { 'api-version': '2016-06-01', sp: '/triggers/manual/run', sv: '1.0', sig: 'a-B_c' }, { 'Content-Type': 'application/json; charset=utf-8' }]);
  const card = teams.body.attachments[0].content;
  is(card.body.map((block) => block.text), ['A Figma design is ready for development', '[A-1 Pay with a card](https://youtrack.example.com/issue/A-1)', '[Payment](' + SHOP + '?node-id=5-3), Shop app']);
  is(card.actions, [{ type: 'Action.OpenUrl', title: 'Open the issue', url: 'https://youtrack.example.com/issue/A-1' }]);
  is([problems(w), w.designs(issue).events], [['', ''], []]);
});

test('channels learn nothing about restricted issues', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'ready', do: 'slack', channel: 'design' });
  const issue = linked(w, { permittedGroup: { name: 'Board' } });
  inFigma(w, issue, 'READY_FOR_DEV');
  w.minutes(2);
  is(w.messages[0].body.text, '*A Figma design is ready for development*\n<https://youtrack.example.com/issue/A-1|A-1>');
});

test('changes come first, and messages keep what their rule asked for', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'ready', only: { field: 'State', value: 'Submitted' }, do: 'slack', channel: '#design' });
  rule(w, { when: 'ready', do: 'field', field: 'State', value: 'Open' });
  const issue = linked(w, { fields: { State: { name: 'Submitted' } } });
  inFigma(w, issue, 'READY_FOR_DEV');
  let isOpen = null;
  w.channel = () => { isOpen = issue.fields.State.name === 'Open'; return null; };
  w.minutes(1);
  // the package for 2025.3 waits for the answer in the script, so it sends messages in a run that changes nothing
  is([issue.fields.State.name, w.messages.length], ['Open', OLD ? 0 : 1]);
  w.minutes(1);
  is([w.messages.length, isOpen, problems(w)], [1, true, ['', '']]);
  w.minutes(3);
  is(w.messages.length, 1);
});

test('what a service says about a message', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'ready', do: 'slack', channel: '#design' });
  rule(w, { when: 'ready', do: 'teams' });
  const issue = linked(w);
  const told = (slack, teams) => {
    w.channel = (message) => (message.url.includes('slack') ? slack : teams);
    inFigma(w, issue, undefined);
    w.minutes(1);
    inFigma(w, issue, 'READY_FOR_DEV');
    w.minutes(2);
    return problems(w);
  };
  const no = (error) => ({ code: 200, body: { ok: false, error } });
  is(told(no('not_in_channel'), { code: 401, body: '{"error":{"code":"DirectApiInvalidAuthorizationScheme"}}' }), ['slackChannel', 'teamsRefused']);
  is(told(no('channel_not_found'), { code: 200, body: '' }), ['slackChannel', '']);
  is(told(no('invalid_auth'), { code: 404, body: '' }), ['slackToken', 'teamsRefused']);
  is(told(no('missing_scope'), { code: 202, body: '' }), ['slackToken', '']);
  is(told(no('msg_too_long'), { code: 302, body: '' }), ['slackRefused', 'teamsRefused']);
  is(w.warnings.filter((text) => text.includes('Teams')).map((text) => text.replace(/.*answer /, '')), ['401, DirectApiInvalidAuthorizationScheme', '404', '302']);
  w.settings.slackToken = null;
  w.settings.teamsAddress = TEAMS + '&sig=a-B_c';
  is(told(no('x'), { code: 200, body: '' }), ['slackNone', 'teamsSplit']);
  is([w.designs(issue).events, w.messages.length], [[], 10], 'nothing is sent again');
});

test('what the errors of Slack mean', (w) => {
  Object.assign(w.settings, channels);
  const test_ = (error) => {
    w.channel = () => ({ code: 200, body: { ok: false, error } });
    try { w.request(w.project, 'backend/project/rules/test', { method: 'POST', body: { do: 'slack', channel: '#design' } }); return ''; } catch (e) { return e.data.part; }
  };
  const errors = {
    slackChannel: ['channel_not_found', 'not_in_channel', 'is_archived', 'restricted_action', 'restricted_action_read_only_channel', 'restricted_action_thread_only_channel', 'team_not_found'],
    slackToken: ['not_authed', 'invalid_auth', 'account_inactive', 'token_revoked', 'token_expired', 'missing_scope', 'no_permission', 'not_allowed_token_type'],
    slackRefused: ['msg_too_long', 'no_text', 'access_denied', 'ekm_access_denied', 'invalid_arguments', 'something_new'],
    noAnswer: ['request_timeout', 'service_unavailable', 'internal_error', 'fatal_error', 'team_added_to_org', 'org_login_required'],
    busy: ['ratelimited', 'rate_limited', 'message_limit_exceeded']
  };
  Object.keys(errors).forEach((part) => errors[part].forEach((error) => is(test_(error), part, error)));
});

test('after an error of Slack itself the message may have arrived, so it is sent only once more', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'linked', do: 'slack', channel: '#design' });
  w.channel = () => ({ code: 200, body: { ok: false, error: 'internal_error' } });
  linked(w);
  w.minutes(5);
  is([w.messages.length, problems(w)], [1, ['again']]);
  w.minutes(6 * 60);
  is([w.messages.length, problems(w)], [2, ['noAnswer']]);
});

test('a message to Slack is never too long, and says how many designs it leaves out', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'linked', do: 'slack', channel: '#design', text: '*Yeni tasarım*' });
  rule(w, { when: 'linked', do: 'teams' });
  const name = '決済画面の新しいデザイン'.repeat(12);
  const add = (id, count, title) => {
    const issue = w.addIssue(id, title);
    file(w).name = title;
    file(w).pages[0].children = Array.from({ length: count }, (_, n) => ({ ...frameOf(w), id: '5:' + (n + 3), name: n + title }));
    says(w, issue, Array.from({ length: count }, (_, n) => SHOP.replace(/[^/]*$/, encodeURIComponent(title)) + '?node-id=5-' + (n + 3)));
    w.minutes(8);
    const [slack, teams] = w.messages.splice(0);
    return [slack.body.text, JSON.stringify(teams.body)];
  };
  const [short] = add('A-1', 8, 'Shop');
  is([short.split('\n')[0], short.split('\n').length, short.includes('more')], ['*Yeni tasarım*', 10, false], short);
  const [long, card] = add('A-2', 14, name);
  const lines = long.split('\n');
  is([long.length <= 3900, lines.length > 5, card.length < 20000], [true, true, true], long.length + ' ' + lines.length + ' ' + card.length);
  is(Number(/and (\d+) more$/.exec(long)[1]) + lines.length - 3, 14, long);
  is((long.match(/<https:[^|<>]+\|[^|<>]+>/g) || []).length, lines.length - 2, 'whole links');
});

test('Teams gets no more than 25 messages in five minutes, and all of them arrive', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'linked', do: 'teams' });
  const others = ['B', 'C'].map((key) => { const project = w.addProject(key, 'Project ' + key); w.request(project, 'backend/project/rules', { method: 'POST', body: { when: 'linked', do: 'teams' } }); return project; });
  const at = [];
  w.channel = () => { at.push(w.now()); return null; };
  [[null, 40], [others[0], 30], [others[1], 1]].forEach(([project, count]) => Array.from({ length: count }, (_, n) =>
    says(w, w.addIssue((project ? project.key : 'A') + '-' + (n + 1), 'x', project ? { project } : {}), [SHOP + '?node-id=5-3'])));
  w.minutes(40);
  const most = Math.max(...at.map((time) => at.filter((other) => other >= time && other < time + 5 * MINUTE).length));
  is([at.length, most <= 25, most > 15], [71, true, true], at.length + ' messages, at most ' + most);
  const last = Math.round((Math.max(...at) - Math.min(...at)) / MINUTE);
  is(last <= 24, true, last + ' minutes');
});

test('without an answer a message is sent again, and in the end the rule gives up', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'ready', do: 'slack', channel: '#design' });
  const issue = linked(w);
  w.channel = () => ({ lost: true });
  inFigma(w, issue, 'READY_FOR_DEV');
  w.minutes(2);
  is([w.messages.length, problems(w)], [1, ['again']], 'project admins see it at once');
  w.minutes(5);
  is([w.messages.length, w.probes.length > 1], [1, true], 'nobody is there, so the app only asks for that');
  w.channel = (message) => (message.isProbe ? null : { code: 503, body: 'busy' });
  [[5, 2], [11, 3], [61, 4], [241, 5]].forEach(([minutes, count]) => {
    w.minutes(minutes);
    is(w.messages.length, count, minutes + ' minutes later');
  });
  is([problems(w), w.designs(issue).events], [['noAnswer'], []]);
  w.minutes(24 * 60);
  is(w.messages.length, 5);
  w.channel = null;
  inFigma(w, issue, 'COMPLETED');
  inFigma(w, issue, 'READY_FOR_DEV');
  w.minutes(3);
  const { rules, log } = rulesOf(w);
  is([w.messages.length, log[rules[0].id].problem, log[rules[0].id].failed.problem], [6, '', 'noAnswer'], 'what was lost is not forgotten because the next one arrives');
});

test('a change that another workflow refuses is tried again, and does not stop the other rules', (w) => {
  rule(w, { when: 'ready', do: 'field', field: 'State', value: 'Fixed' });
  rule(w, { when: 'ready', do: 'tag', tag: 'Design' });
  rule(w, { when: 'ready', do: 'comment' });
  const issue = linked(w);
  w.refuses = (one) => (one.fields.State && one.fields.State.name === 'Fixed' ? 'Fixed needs an estimation' : '');
  inFigma(w, issue, 'READY_FOR_DEV');
  w.minutes(2);
  is([issue.fields.State, tagsOf(issue), issue.made.length, problems(w)], [undefined, [], 0, [null, null, null]], 'all of it was undone');
  w.minutes(13);
  is([issue.fields.State, tagsOf(issue), issue.made.length, problems(w)], [undefined, ['Design'], 1, ['refused', '', '']]);
  is([w.designs(issue).events, w.designs(issue).tries], [[], 0]);
  w.minutes(5);
  is(issue.made.length, 1);
});

test('a tag that only its owner sees is not used', (w) => {
  rule(w, { when: 'linked', do: 'tag', tag: 'Design' });
  w.tags.push({ name: 'Design', owner: w.people.jonas, shareGroup: null });
  const issue = linked(w);
  w.minutes(1);
  is([tagsOf(issue), problems(w)], [[], ['hiddenTag']]);
  w.tags.push({ name: 'Design', owner: w.people.jonas, shareGroup: { name: 'Design team' } });
  post(w, issue, 'link', { url: SITE });
  w.minutes(1);
  is([tagsOf(issue), w.tags.length, problems(w)], [['Design'], 2, ['']], 'a shared one is');
});

test('the page learns which tag it has to make, so that people can take it off an issue', (w) => {
  // what the app answers, and how many rules there are after that
  const save = (given) => {
    const answer = rule(w, { when: 'linked', do: 'tag', tag: 'Design', tagged: false, ...given });
    return [typeof answer === 'string' ? answer : answer.rules ? 'saved' : answer, rulesOf(w).rules.length];
  };
  const make = (name) => w.rest('tags', { method: 'POST', body: { name, readSharingSettings: { permittedGroups: [{ id: '101-0' }] }, tagSharingSettings: { permissionBasedTagAccess: true } } });
  is([save({ tag: '  Two   words ' }), save({ do: 'comment' })], [[{ newTag: 'Two words' }, 0], ['saved', 1]], 'nothing is stored before the tag is there');
  is(save({ tag: 'Two words', when: 'x' }), ['when', 1], 'and no tag is made for a rule that is not right');
  make('Two words');
  is(save({ tag: 'Two words' }), ['saved', 2]);
  w.tags.push({ name: 'Design', owner: w.people.jonas, shareGroup: null });
  is(save({}), [{ newTag: 'Design' }, 2], 'one that only its owner sees does not help');
  w.tags.push({ name: 'Design', owner: w.people.ayse, shareGroup: { name: 'Marketing', without: ['nora'] } });
  is(save({}), [{ newTag: 'Design' }, 2], 'nor does one of a group to which the person does not belong');
  make('Design');
  is(save({}), ['saved', 3]);
  const issue = linked(w);
  w.minutes(2);
  is([issue.tags.list.map((tag) => [tag.name, tag.owner.login]), problems(w)], [[['Two words', 'nora'], ['Design', 'nora']], ['', '', '']], 'the rules use the tags that the page has made');
  // YouTrack allows nobody a second one beside a tag that this person sees
  w.tags.push({ name: 'Mine', owner: w.people.nora, shareGroup: null }, { name: 'For Nora', owner: w.people.jonas, shareGroup: null, people: ['nora'] }, { name: 'Team', owner: w.people.jonas, shareGroup: { name: 'Design team' } });
  is([save({ tag: 'Mine' }), save({ tag: 'Mine', tagged: true }), save({ tag: 'For Nora' }), save({ tag: 'Team' })], [['hiddenTag', 3], ['hiddenTag', 3], ['hiddenTag', 3], ['saved', 4]]);
});

test('pull requests of issues with designs: only new ones, and each once', (w) => {
  Object.assign(w.settings, channels);
  const pull = (more = {}) => ({ url: 'https://git.example.com/shop/pulls/7?a=1&b=<x>|', title: 'Pay <!channel> *now*', idReadable: '7', state: { name: 'OPEN' }, previousState: null, ...more });
  const issue = linked(w);
  w.pull(issue, pull());
  is([w.designs(issue).pulls, w.designs(issue).events], [[], []], 'no rule, no note');
  rule(w, { when: 'pull', do: 'slack', channel: '#dev' });
  const other = w.addIssue('A-2', 'No design');
  w.pull(other, pull());
  w.pull(issue, pull());
  w.pull(issue, pull());
  w.pull(issue, pull({ state: { name: 'MERGED' }, previousState: { name: 'OPEN' } }));
  w.pull(issue, pull({ url: 'javascript:alert(1)' }));
  w.minutes(1);
  is(w.messages.length, 1);
  is(w.messages[0].body.text, '*There is a pull request for an issue with a Figma design*\n<https://youtrack.example.com/issue/A-1|A-1 Pay with a card>\n' +
    '<https://git.example.com/shop/pulls/7?a=1&amp;b=%3Cx%3E%7C|Pay &lt;!channel&gt; *now*>\n<' + SHOP + '?node-id=5-3|Payment>, Shop app');
  w.pull(issue, pull({ state: { name: 'OPEN' }, previousState: { name: 'DECLINED' } }));
  w.minutes(2);
  is(w.messages.length, 1);
});

test('names from outside cannot format, link or mention', (w) => {
  Object.assign(w.settings, channels);
  ['comment', 'email', 'slack', 'teams'].forEach((kind) => rule(w, { when: 'ready', do: kind, to: 'Assignee', channel: '#design' }));
  const issue = linked(w, { fields: { Assignee: w.people.jonas }, summary: 'x](https://evil.example/s) <b>|<!here>' });
  is(/[\u202a-\u202e]/.test(w.designs(issue).items[0].title), false);
  frameOf(w).name = 'x](https://evil.example) @admin ![a <img src=x onerror=alert(1)>|<!channel> \u202egnp.exe';
  inFigma(w, issue, 'READY_FOR_DEV');
  w.minutes(2);
  is(/[\u202a-\u202e]/.test(w.designs(issue).items[0].title), false, 'no signs that turn the text around');
  is([issue.made[0].includes('](https://evil'), issue.made[0].includes('@admin'), /(^|[^\\])<img/.test(issue.made[0])], [false, false, false], issue.made[0]);
  is([/<img|<b>|<!/.test(w.mails[0].body), (w.mails[0].body.match(/<a /g) || []).length], [false, 2], w.mails[0].body);
  const slack = w.messages[0].body.text;
  is([(slack.match(/</g) || []).length, (slack.match(/>/g) || []).length, slack.includes('<!')], [2, 2, false], slack);
  const teams = show(w.messages[1].body);
  is([teams.includes('](https://evil'), (teams.match(/\]\(/g) || []).length], [false, 2], teams);
});

test('only project admins see and change rules, and only what the project has', (w) => {
  Object.assign(w.settings, channels);
  const wrong = [
    [{}, 'when'], [{ when: 'removed', do: 'comment' }, 'when'], [{ when: 'ready' }, 'do'], [{ when: 'ready', do: 'constructor' }, 'do'], [{ when: 'ready', do: 'tag', tag: ' \n ' }, 'tag'],
    [{ when: 'ready', do: 'field', field: 'State', value: 'Gone' }, 'field'], [{ when: 'ready', do: 'field', field: 'Assignee', value: 'x' }, 'field'], [{ when: 'ready', do: 'field', field: 'Due Date', value: '1' }, 'field'],
    [{ when: 'ready', do: 'email', to: 'State' }, 'to'], [{ when: 'ready', only: { field: 'State', value: 'Gone' }, do: 'comment' }, 'only'], [{ when: 'ready', only: 'x', do: 'comment' }, 'only'],
    [{ when: 'ready', do: 'slack', channel: '' }, 'channel'], [{ when: 'ready', do: 'slack', channel: 'a b' }, 'channel'], [{ when: 'ready', do: 'slack', channel: 'U0123456789' }, 'channel'], [{ when: 'ready', do: 'slack', channel: '@here' }, 'channel'],
    [{ id: 'gone', when: 'ready', do: 'comment' }, 'gone']];
  wrong.forEach(([given, part]) => is(rule(w, given), part, show(given)));
  ['#design', 'design-ops_2', 'C0123456789', '#tasarım'].forEach((channel) => is(rule(w, { when: 'ready', do: 'slack', channel }).rules.length > 0, true, channel));
  const state = rulesOf(w);
  is([state.fields.map((f) => f.name), state.people, state.slack, state.teams], [['Design status', 'State', 'Priority'], ['Assignee'], '', '']);
  is(/xoxb|a-B_c/.test(show(state)), false, 'secrets stay on the server');
  // change, switch off, remove
  const id = state.rules[0].id;
  is(rule(w, { id, when: 'completed', do: 'comment', text: 'x'.repeat(900) + '\n', extra: 1 }).rules[0], { id, on: true, lang: 'en', when: 'completed', only: null, do: 'comment', text: 'x'.repeat(500) });
  is(w.request(w.project, 'backend/project/rules/turn', { method: 'POST', body: { id, on: false } }).rules[0].on, false);
  is(w.request(w.project, 'backend/project/rules/remove', { method: 'POST', body: { id } }).rules.length, 3);
  for (let n = 3; n < 30; n++) rule(w, { when: 'ready', do: 'comment' });
  is([rulesOf(w).rules.length, rulesOf(w).full, rule(w, { when: 'ready', do: 'comment' })], [30, true, 'full']);
  w.permissions = ['READ_ISSUE', 'UPDATE_ISSUE', 'CREATE_COMMENT', 'UPDATE_PROFILE'];
  is(['rules', 'status'].map((path) => refused(() => w.request(w.project, 'backend/project/' + path))), [403, 403]);
  is(['rules', 'rules/turn', 'rules/remove', 'rules/test', 'values'].map((path) => refused(() => w.request(w.project, 'backend/project/' + path, { method: 'POST', body: { id } }))), [403, 403, 403, 403, 403]);
});

test('messages can go only to Slack and to workflows in Power Automate', (w) => {
  const says = (address, signature = { secret: 'x' }) => { Object.assign(w.settings, { teamsAddress: address, teamsSignature: signature }); return rulesOf(w).teams; };
  is([says(TEAMS), says(TEAMS + '&sig='), says(' ' + TEAMS + ' ')], ['', '', '']);
  is(says('https://default0123.ab.environment.api.powerplatform.com:443/powerautomate/automations/direct/workflows/0a1b/triggers/manual/paths/invoke?api-version=1&sp=%2Ftriggers%2Fmanual%2Frun&sv=1.0'), '');
  is([says(''), says(TEAMS, null), says(TEAMS + '&sig=abc')], ['teamsNone', 'teamsNone', 'teamsSplit']);
  ['http://prod-1.westeurope.logic.azure.com/workflows/a?sv=1', 'https://logic.azure.com.evil.example/workflows/a?sv=1', 'https://evil.example/x.logic.azure.com/a?sv=1', 'https://a@evil.example/.logic.azure.com/a?sv=1',
    'https://prod-1.logic.azure.com@evil.example/a?sv=1', 'https://prod-1.logic.azure.com:8443/a?sv=1', 'https://evil.example#.logic.azure.com/a?sv=1', 'https://evil.example\\.logic.azure.com/a?sv=1', 'https://127.0.0.1/a?sv=1',
    'https://hooks.slack.com/services/T0/B0/x', 'https://prod-1.logic.azure.com/workflows/a', 'file:///etc/passwd?a=1'].forEach((address) => is(says(address), 'teamsAddress', address));
});

test('a test message goes out at once and changes nothing', (w) => {
  const test_ = (body) => { try { w.request(w.project, 'backend/project/rules/test', { method: 'POST', body }); return ''; } catch (e) { return e.data.part; } };
  is([refused(() => w.request(w.project, 'backend/project/rules/test', { method: 'POST', body: {} })), refused(() => w.request(w.project, 'backend/project/rules/test', { method: 'POST', body: { do: 'teams' } }))], [400, 502], 'codes');
  is([test_({ do: 'slack', channel: '#design' }), test_({ do: 'teams' }), test_({ do: 'comment' }), test_({ do: 'slack', channel: '' }), test_({})], ['slackNone', 'teamsNone', 'do', 'channel', 'do']);
  Object.assign(w.settings, channels);
  is([test_({ do: 'slack', channel: '#design', lang: 'tr' }), test_({ do: 'teams' })], ['', '']);
  is(w.messages[0].body.text.startsWith("*Bu, YouTrack'teki Web shop projesinden"), true, w.messages[0].body.text);
  is(w.messages[1].body.attachments[0].content.actions, []);
  const slack = (answer) => { w.channel = () => answer; return test_({ do: 'slack', channel: '#design' }); };
  is([slack({ lost: true }), slack({ code: 503 }), slack({ code: 429 }), slack({ code: 200, body: { ok: false, error: 'ratelimited' } }), slack({ code: 200, body: { ok: false, error: 'not_in_channel' } })],
    ['noAnswer', 'noAnswer', 'busy', 'busy', 'slackChannel']);
});

test('when a message may not have arrived, the log of the app says why, without the secrets', (w) => {
  Object.assign(w.settings, channels);
  const page = { code: 200, body: '<html>Sign in to the network</html>' };
  const answers = [['slack', { lost: true }], ['slack', { code: 503 }], ['slack', page], ['slack', { code: 200, body: { ok: false, error: 'internal_error' } }],
    ['teams', { lost: true }], ['teams', { code: 502 }], ['teams', page]];
  answers.forEach(([service, answer]) => {
    w.channel = () => answer;
    w.warnings = [];
    let part = '';
    try {
      w.request(w.project, 'backend/project/rules/test', { method: 'POST', body: { do: service, channel: '#design' } });
    } catch (e) {
      part = e.data.part;
    }
    is([part, w.warnings.length, /xoxb|a-B_c|#design|Web shop/.test(w.warnings.join())], ['noAnswer', 1, false], service + ' ' + JSON.stringify(answer) + ' ' + w.warnings);
  });
});

test('rules whose field is gone say so, and broken data breaks nothing', (w) => {
  rule(w, { when: 'linked', do: 'field', field: 'Priority', value: 'Major' });
  rule(w, { when: 'linked', only: { field: 'Priority', value: 'Major' }, do: 'comment' });
  rule(w, { when: 'linked', do: 'email', to: 'Assignee' });
  const issue = w.addIssue('A-1', 'x', { fields: { Priority: { name: 'Major' } } });
  w.fields = w.fields.filter((f) => f.name !== 'Priority' && f.name !== 'Assignee');
  post(w, issue, 'link', { url: SHOP });
  w.minutes(1);
  is([problems(w), issue.made.length], [['noField', 'noField', 'noField'], 0]);
  ['{', '[]', '{"rules":[null,{"id":1},{"id":"a","do":"toString","when":"ready"},{"id":"b","do":"comment","when":"x"}]}', '7'].forEach((json) => {
    w.project.extensionProperties.fdRules = json;
    w.project.extensionProperties.fdRuleLog = json;
    is(rulesOf(w).rules, [], json);
    post(w, issue, 'link', { url: SITE });
    post(w, issue, 'unlink', { id: 'WebsiteKey00000000000002' });
    w.minutes(1);
  });
});

test('an issue that was created with a link and never opened counts as linked', (w) => {
  rule(w, { when: 'linked', do: 'tag', tag: 'Design' });
  const old = w.addIssue('A-1', 'x', { description: SHOP + '?node-id=5-3' });
  const fresh = w.addIssue('A-2', 'x', { description: SHOP + '?node-id=5-3', created: w.now() - 5 * MINUTE });
  const stranger = w.addIssue('A-3', 'x', { description: SHOP + '?node-id=5-3', created: w.now(), trusted: false });
  is(w.tick(), 'issue id: A-2');
  if (OLD) is(w.tick(), 'issue id: A-2', 'the next run asks Figma');
  w.minutes(2);
  is([old, fresh, stranger].map((issue) => [w.designs(issue).items.length, tagsOf(issue)]), [[0, []], [1, ['Design']], [0, []]]);
  is(w.designs(fresh).items[0].title, 'Payment');
  w.settings.autoLink = false;
  w.addIssue('A-4', 'x', { description: SHOP, created: w.now() });
  is(w.tick().includes('A-4'), false);
});

// ------------------------------------------------------------------ people, and the plugins

test('"Updated" belongs to the person, and only to what the panel has shown', (w) => {
  const issue = linked(w);
  const id = 'ShopAppKey0000000000001/5:3';
  const list = (who) => w.request(who || issue, 'backend/designs');
  const seen = (designs, who) => w.request(who || issue, 'backend/designs/seen', { method: 'POST', body: { designs } }).seen;
  const at = list().items[0].at;
  is(list().seen, {}, 'the first visit');
  is([seen({ [id]: at }), list().seen], [{ [id]: at }, { [id]: at }]);
  inFigma(w, issue, undefined, 60);
  const now = list();
  is([now.items[0].at > now.seen[id], w.people.jonas.extensionProperties.fdSeen], [true, null]);
  is(seen({ [id]: at }), { [id]: at }, 'the panel has not shown the change yet');
  is(seen({ [id]: 9e15, other: 5 })[id], now.items[0].at, 'nobody has seen the future');
  const kept = w.people.nora.extensionProperties.fdSeen;
  seen({ [id]: now.items[0].at });
  is(seen({}), { [id]: now.items[0].at }, 'nothing is lost');
  is(w.people.nora.extensionProperties.fdSeen, kept);
  for (let n = 0; n < 120; n++) {
    const other = w.addIssue('B-' + n, 'x');
    post(w, other, 'link', { url: SHOP });
    seen({ ShopAppKey0000000000001: list(other).items[0].at }, other);
  }
  is([JSON.parse(w.people.nora.extensionProperties.fdSeen).length, JSON.parse(w.people.nora.extensionProperties.fdSeen)[0][0], list().seen], [100, 'B-119', {}]);
  ['{', '7', '[1,[2],["A-1",null]]'].forEach((json) => { w.people.nora.extensionProperties.fdSeen = json; is(list().seen, {}, json); });
  w.permissions = ['READ_ISSUE'];
  is([refused(() => seen({})), list().items.length], [403, 1]);
});

test('the plugins see the issues of a file that the person can see', (w) => {
  linked(w);
  const whole = w.addIssue('A-2', 'Whole file', { isResolved: true });
  post(w, whole, 'link', { url: SHOP });
  post(w, whole, 'link', { url: SHOP + '?node-id=5-4' });
  const branch = w.addIssue('A-3', 'Branch');
  post(w, branch, 'link', { url: 'https://www.figma.com/design/ShopAppKey0000000000001/branch/BranchKey0000000000009/Shop?node-id=1-2' });
  const hidden = w.addIssue('A-4', 'Hidden', { visible: false });
  post(w, hidden, 'link', { url: SHOP });
  post(w, w.addIssue('A-5', 'Other'), 'link', { url: SITE });
  const ask = (key) => w.request(null, 'editor/file', { query: { key } });
  is(ask('ShopAppKey0000000000001'), { issues: [
    { id: 'A-1', summary: 'Pay with a card', resolved: false, nodes: ['5:3'] }, { id: 'A-2', summary: 'Whole file', resolved: true, nodes: ['', '5:4'] }, { id: 'A-3', summary: 'Branch', resolved: false, nodes: ['1:2'] }], more: false });
  is(ask('BranchKey0000000000009').issues.map((i) => i.id), ['A-3']);
  is(ask('NothingHere0000000000').issues, []);
  is(['', 'a', '../../x', 'fdLinked"'].map((key) => refused(() => ask(key))), [400, 400, 400, 400]);
  w.permissions = [];
  is(refused(() => ask('ShopAppKey0000000000001')), 403);
});

test('Dev Mode and prototype have addresses of their own', ({ core }) => {
  const of = (url) => { const link = core.parseUrl(url); return [core.inspectUrl(link), core.prototypeUrl(link)]; };
  is(of(SHOP + '?node-id=5-3'), [SHOP + '?node-id=5-3&m=dev', SHOP.replace('/design/', '/proto/') + '?node-id=5-3']);
  is(of(SHOP), [SHOP + '?m=dev', '']);
  is(of('https://www.figma.com/proto/ShopAppKey0000000000001/Shop?node-id=5-3'), ['', 'https://www.figma.com/proto/ShopAppKey0000000000001/Shop?node-id=5-3']);
  is(of('https://www.figma.com/board/ShopAppKey0000000000001/Plan'), ['', '']);
  is(of('https://www.figma.com/design/ShopAppKey0000000000001/branch/BranchKey0000000000009/Shop?node-id=1-2')[1], '');
});

// ------------------------------------------------------------------ what strangers and odd data must not do

const KEY = 'ShopAppKey0000000000001';
const HALF = SHOP + '\udc00';
const stranger = (w) => { w.permissions = ['READ_ISSUE', 'CREATE_ISSUE', 'CREATE_COMMENT', 'UPDATE_PROFILE']; };
const editor = (w) => { w.permissions = ['READ_ISSUE', 'UPDATE_ISSUE', 'CREATE_COMMENT', 'UPDATE_PROFILE']; };
const linkedTo = (w, issue) => w.designs(issue).items.map((item) => item.id.replace(KEY, 'K'));

// a link that loses its frame would open all pages of the file to everybody who can read the issue
test('a link to a frame of a file with a single bracket or an apostrophe in its name', (w) => {
  // Figma leaves them as they are, like encodeURIComponent
  const link = (name, node = '5-3') => 'https://www.figma.com/design/' + KEY + '/' + encodeURIComponent(name.replace(/ /g, '-')) + '?node-id=' + node + '&t=AbCdEf-1';
  const ids = (text) => w.core.findLinks(text).map((l) => l.id.replace(KEY, 'K'));
  const both = ['K/5:3', 'K/5:4'];
  ["Jonas' Design System", "Rock 'n' roll", "L'écran d'accueil", "Об'єкти", "Здоров'я " + 'мобільний '.repeat(8), '1) Onboarding', 'Checkout :)', 'UI Kit (v2 (old))', 'Kit (new',
    "Emma's kit (Community)"].forEach((name) => {
    const [one, two] = [link(name), link(name, '5-4')];
    [one + ' ' + two, '(' + one + ') (see ' + two + ')', '[x](' + one + '), [y](' + two + ')', "'" + one + "', '" + two + "'", '"' + one + '","' + two + '"', '<' + one + '> <' + two + '>']
      .forEach((text) => is(ids(text), both, text));
  });
  // where a link ends stays as it was
  is(ids("'" + SHOP + "','" + SITE + "?node-id=1-2' (" + SHOP + '?node-id=5-3)(' + SHOP + '?node-id=5-4)'), ['K', 'WebsiteKey00000000000002/1:2', ...both], 'without a space between them');

  editor(w);
  const issue = w.addIssue('A-1', 'x');
  says(w, issue, ['See ' + link("Jonas' Design System")]);
  checksFor(w, 1);
  // somebody who may only read
  stranger(w);
  const { id } = w.designs(issue).items[0];
  is([linkedTo(w, issue), get(w, issue, 'frames', { id }).frames.map((f) => f.name), pictures(w, issue, { id, nodes: ['9:1'], scale: '2' }).error], [['K/5:3'], ['Payment'], 'forbidden']);
});

test('a slash directly after a link to a frame', (w) => {
  editor(w);
  const issue = w.addIssue('A-1', 'x');
  says(w, issue, ['iOS: ' + SHOP + '?node-id=5-3/Android: ' + SHOP + '?node-id=5-4/']);
  checksFor(w, 1);
  stranger(w);
  const { id } = w.designs(issue).items[0];
  is([linkedTo(w, issue), get(w, issue, 'frames', { id }).frames.map((f) => f.name), pictures(w, issue, { id, nodes: ['9:1'], scale: '2' }).error], [['K/5:3', 'K/5:4'], ['Payment'], 'forbidden']);
  const other = w.addIssue('A-2', 'x');
  editor(w);
  post(w, other, 'link', { url: SHOP + '?node-id=5-3/' });
  is(linkedTo(w, other), ['K/5:3'], 'and in the panel');
});

test('a link to a frame as Google Docs and Google Calendar give it', (w) => {
  // it leads through an address of Google, and the signs of its query are escaped once more
  const google = (url) => 'https://www.google.com/url?q=' + url.replace(/[%=&]/g, encodeURIComponent) + '&sa=D&source=calendar&usg=AOvVaw0aB1';
  editor(w);
  const issue = w.addIssue('A-1', 'x');
  says(w, issue, ['Design: ' + google(SHOP + '?node-id=5-3&t=AbCdEf-1') + ' and [this](' + google(SHOP + '?node-id=5%3A4') + ')']);
  checksFor(w, 1);
  stranger(w);
  const { id } = w.designs(issue).items[0];
  is([linkedTo(w, issue), get(w, issue, 'frames', { id }).frames.map((f) => f.name), pictures(w, issue, { id, nodes: ['9:1'], scale: '2' }).error], [['K/5:3', 'K/5:4'], ['Payment'], 'forbidden']);
});

test('a prototype link without a node shows the frame where it starts, or its page, and not the whole file', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const proto = SHOP.replace('/design/', '/proto/');
  const link = (query) => post(w, issue, 'link', { url: proto + query }).id;
  const shown = (id) => get(w, issue, 'frames', { id }).frames.map((f) => f.id);
  const start = link('?page-id=0%3A1&starting-point-node-id=5%3A3&scaling=min-zoom');
  is([shown(start), pictures(w, issue, { id: start, nodes: ['9:1'], scale: '2' }).error, remarksOf(w, issue, start, '5:4').error], [['5:3'], 'forbidden', 'forbidden']);
  const page = link('?page-id=0%3A1');
  w.permissions = ['READ_ISSUE'];
  is([shown(page), pictures(w, issue, { id: page, nodes: ['9:1'], scale: '2' }).error], [['5:3', '5:4', '7:1'], 'forbidden']);
  editor(w);
  is(shown(link('?scaling=min-zoom')).length, 4, 'the whole file is linked only when nothing says more');
  is(w.designs(issue).items.map((item) => item.url.replace(proto, '')),
    ['?page-id=0%3A1&starting-point-node-id=5%3A3&scaling=min-zoom', '?page-id=0%3A1', '?scaling=min-zoom'], 'the link itself stays as people gave it');
});

test('half an emoji in a link is read like any other link', ({ core }) => {
  is(core.findLinks('see ' + HALF + ' x').map((link) => link.url), [SHOP], 'in the name of the file');
  is(core.parseUrl('https://www.figma.com/design/' + KEY + '/a\ud83db').url, 'https://www.figma.com/design/' + KEY + '/ab', 'in the middle');
  is(core.parseUrl('https://www.figma.com/proto/' + KEY + '/x?scaling=min\udc00').url, 'https://www.figma.com/proto/' + KEY + '/x?scaling=min', 'in a parameter');
  is(core.parseUrl('https://www.figma.com/design/' + KEY + '/' + encodeURIComponent('😀 ok')).slug, '😀 ok', 'whole ones stay');
});

test('half an emoji locks no text and does not stop the scheduled rule', (w) => {
  const text = 'Tpyo, see ' + HALF;
  const issue = w.addIssue('A-1', 'x', { description: text, trusted: false });
  is(refused(() => w.changed(issue, { changed: ['description'], old: { description: text }, description: text.replace('Tpyo', 'Typo') })), 'allowed', 'an editor corrects a typo');
  is(refused(() => w.changed(issue, { editedComments: w.comment('removed by a moderator', [], text) })), 'allowed', 'an editor cleans a comment');
  is(linkedTo(w, issue), []);
  const other = w.addIssue('A-9', 'x', { description: 'See ' + HALF, created: w.now() });
  is(refused(() => w.request(other, 'backend/designs')), 'allowed', 'the panel');
  is(refused(() => w.tick()), 'allowed', 'the scheduled rule');
});

test('a long text with many links does not block the people who correct it', (w) => {
  const links = Array.from({ length: 30000 }, (_, i) => 'https://figma.com/file/' + String(i).padStart(10, '0')).join(' ');
  const issue = w.addIssue('A-1', 'x', { description: links, trusted: false });
  const began = performance.now();
  w.changed(issue, { changed: ['description'], old: { description: links }, description: links + ' typo' });
  is(performance.now() - began < 1500 ? 'fast' : Math.round(performance.now() - began) + ' ms', 'fast');
});

test('addresses and codes in names from Figma are no links', (w) => {
  Object.assign(w.settings, channels);
  ['email', 'slack', 'teams'].forEach((kind) => rule(w, { when: 'ready', do: kind, to: 'Assignee', channel: '#design' }));
  const issue = linked(w, { fields: { Assignee: w.people.jonas } });
  Object.assign(file(w), { name: 'https://evil.example/login', by: 'http://evil.example/me' });
  inFigma(w, issue, 'READY_FOR_DEV');
  w.minutes(2);
  const bare = (text) => (text.match(/(?<!["<])https?:\/\/evil\.example\/\w+/g) || []);
  is([w.messages[0].body.parse, bare(w.messages[0].body.text)], ['none', []], 'Slack');
  is(bare(w.mails[0].body), [], 'e-mail');
  is(bare(show(w.messages[1].body)), [], 'Teams');
  const text = w.core.plain('http&colon;//evil.example/login &commat;admin www.evil.example A & B');
  is([/(^|[^\\])&\w+;/.test(text), /\bwww\.\w/.test(text), text.endsWith('A \\& B')], [false, false, true], text);
  const { slug } = w.core.parseUrl('https://www.figma.com/design/GoneKey0000000000000009/Invoice%0Ahttps%3A%2F%2Fevil.example%2Fpay%0A%E2%80%AEgnp.exe');
  is(slug, 'Invoice https://evil.example/pay gnp.exe', 'one line, and nothing turns it around');
});

/** Figma refuses whole requests that have one of these ids. */
function refusing(w, part, id) {
  const normal = w.figma.request;
  w.figma.request = (method, path, query, ...more) => (path.includes(part) && String((query || {}).ids || '').split(',').includes(id)
    ? { code: 400, body: { status: 400, err: 'refused' } } : normal(method, path, query, ...more));
}
const FIVE = () => ({ x: 0, y: 0, width: 100, height: 100 });
/** Another file with one frame, 1:1. */
function otherFile(w, i) {
  const key = 'OtherFileKey00000000' + String(i).padStart(2, '0');
  w.figma.files[key] = { name: 'File ' + i, version: '1', touched: new Date(w.now() - 1e8).toISOString(), by: 'x', hue: 1,
    pages: [{ id: '0:1', name: 'p', type: 'CANVAS', children: [{ id: '1:1', name: 'f', type: 'FRAME', absoluteBoundingBox: FIVE() }] }] };
  return 'https://www.figma.com/design/' + key + '/x?node-id=';
}
/** So many files that each has only one of Figma's limited requests in a run. */
const busy = (w) => { for (let i = 0; i < 7; i++) post(w, w.addIssue('C-' + i, 'x'), 'link', { url: otherFile(w, i) + '1-1' }); };
/** An id that Figma could have, 188 characters long. */
const longId = (n) => 'I' + Array.from({ length: 18 }, (x, i) => `${100 + n}${i}-1234`).join('%3B');
/** YouTrack at work: both rules run every minute, and the app decides whose turn it is. each: what happens every five minutes. */
function work(w, minutes, each) {
  w.turns = true;
  w.live(minutes, (m) => { if (each && m % 5 === 4) each((m + 1) / 5); });
}
/** Minutes until the scheduled rule sees that somebody has marked the frame of A-1 as ready. each: what happens every five minutes. */
function untilReady(w, issue, each) {
  const run = () => work(w, 5, each);
  for (let i = 0; i < 6; i++) run();
  frameOf(w).devStatus = { type: 'READY_FOR_DEV' };
  file(w).version += '1';
  for (let minutes = 5; minutes <= 600; minutes += 5) {
    run();
    if (w.designs(issue).items[0].status === 'ready') return minutes;
  }
  return 'never in ten hours';
}
const soon = (minutes) => (minutes <= 30 ? 'soon' : minutes);

test('a frame that Figma refuses does not stop the checks of its file in other issues', (w) => {
  refusing(w, '/v1/files/', '99999999999:1');
  refusing(w, '/v1/images/', '9:1');
  const issue = linked(w);
  const other = w.addIssue('B-7', 'Somebody else');
  is(w.core.parseUrl(SHOP + '?node-id=99999999999-1').node, '', 'no id of Figma is that long');
  ['9-1', '5-4', '99999999999-1'].forEach((id) => post(w, other, 'link', { url: SHOP + '?node-id=' + id }));
  is(untilReady(w, issue), 5);
  is(w.designs(other).items.map((item) => !!item.thumb), [false, true, true], 'the others have their pictures');
});

test('many frames get their pictures although Figma refuses one of them', (w) => {
  busy(w);
  refusing(w, '/v1/images/', '1234:10007');
  const many = w.addIssue('B-1', 'x');
  for (let n = 0; n < 30; n++) file(w).pages[0].children.push({ id: '1234:' + (10000 + n), name: 'f' + n, type: 'FRAME', absoluteBoundingBox: FIVE() });
  post(w, many, 'link', { designs: Array.from({ length: 30 }, (_, n) => ({ url: SHOP + '?node-id=1234-' + (10000 + n) })) });
  for (let i = 0; i < 12; i++) { w.minutes(5); w.tick(); }
  is(w.designs(many).items.filter((item) => !item.thumb).map((item) => item.node), ['1234:10007']);
});

test('links with long ids do not stop the checks of the file for other issues', (w) => {
  busy(w);
  const other = w.addIssue('B-7', 'Somebody else');
  for (let n = 0; n < 6; n++) post(w, other, 'link', { url: SHOP + '?node-id=' + longId(n) });
  is(soon(untilReady(w, linked(w))), 'soon');
});

test('files with long ids do not stop the checks of all other files', (w) => {
  const issue = linked(w);
  for (let i = 0; i < 8; i++) {
    const other = w.addIssue('B-' + i, 'Somebody else');
    const url = otherFile(w, i);
    ['1-1', 0, 1, 2, 3, 4, 5].forEach((id) => post(w, other, 'link', { url: url + (typeof id === 'number' ? longId(id) : id) }));
  }
  is(soon(untilReady(w, issue)), 'soon');
});

test('more frames of a file than fit into one request are all looked at, with documented parameters, too', (w) => {
  busy(w);
  for (let n = 0; n < 120; n++) file(w).pages[0].children.push({ id: '1234:' + (10000 + n), name: 'f' + n, type: 'FRAME', absoluteBoundingBox: FIVE() });
  for (let i = 0; i < 4; i++) {
    const other = w.addIssue('B-' + i, 'Somebody else');
    for (let n = i * 30; n < i * 30 + 30; n++) post(w, other, 'link', { url: SHOP + '?node-id=1234-' + (10000 + n) });
  }
  const issue = linked(w);
  is(soon(untilReady(w, issue)), 'soon');
  frameOf(w).devStatus = undefined;
  w.figma.refuse = true;
  is(soon(untilReady(w, issue)), 'soon', 'without the parameters that Figma does not document');
});

test('an editor who quotes or corrects a stranger does not link what the stranger wrote', (w) => {
  rule(w, { when: 'linked', do: 'field', field: 'State', value: 'Open' });
  rule(w, { when: 'linked', do: 'email', to: 'Assignee' });
  const issue = w.addIssue('A-1', 'x', { trusted: false, fields: { State: { name: 'In Progress' }, Assignee: w.people.jonas } });
  stranger(w);
  w.changed(issue, { comments: w.comment('Is this still right? ' + SHOP) });
  is(linkedTo(w, issue), [], 'the stranger alone');
  editor(w);
  w.changed(issue, { comments: w.comment('> Is this still right? ' + SHOP + '\n\nI will ask.') });
  const comment = (text, old) => { const list = w.comment(text, [], old); list.forEach((one) => { one.author = { hasPermission: () => false }; }); return list; };
  w.changed(issue, { editedComments: comment(SHOP + '?node-id=5-3, please', SHOP + '?node-id=5-3,please') });
  w.tick();
  w.minutes(3);
  is([linkedTo(w, issue), issue.fields.State.name, w.mails.length], [[], 'In Progress', 0]);
  // in a description: a missing space, a wrong beginning, an address in two pieces
  [['please', ' please'], [',please', ', please'], ['?node-id=5-3,please', '?node-id=5-3, please']].concat([['htps', 'https'], [' /Shop', '/Shop']]).forEach(([wrong, right], i) => {
    const good = i > 2 ? SHOP : 'https://www.figma.com/design/' + KEY + right;
    const before = i > 2 ? SHOP.replace(right, wrong) : 'https://www.figma.com/design/' + KEY + wrong;
    const other = w.addIssue('B-' + i, 'x', { trusted: false, description: before });
    w.changed(other, { changed: ['description'], old: { description: before }, description: good });
    is(linkedTo(w, other), [], right);
    w.changed(other, { changed: ['description'], old: { description: good }, description: good + ' or ' + SITE });
    is(linkedTo(w, other), ['WebsiteKey00000000000002'], 'what the editor adds');
  });
});

test('what people with the permission add themselves is linked', (w) => {
  editor(w);
  const frame = SHOP + '?node-id=5-3';
  const edit = (id, before, after) => { const issue = w.addIssue(id, 'x'); w.changed(issue, { changed: ['description'], old: { description: before }, description: after }); return linkedTo(w, issue); };
  is(edit('A-1', 'See ' + frame, 'See ' + SHOP + '?node-id=5-4'), ['K/5:4'], 'another frame in the place of the old one');
  is(edit('A-2', 'See ' + frame, 'See ' + frame + ' and ' + SHOP), ['K'], 'the whole file beside the frame');
  is(edit('A-3', 'See ' + SHOP, 'See ' + frame), ['K/5:3'], 'a frame in the place of the file');
  const mixed = w.addIssue('A-4', 'x');
  w.changed(mixed, { comments: w.comment('> Which one?\n\nThis one: ' + frame + '\n> And that?\n' + SITE) });
  is(linkedTo(w, mixed), ['K/5:3', 'WebsiteKey00000000000002'], 'an answer below a quote');
});

test('opening an old issue is no news for the automation, a new one is', (w) => {
  rule(w, { when: 'linked', do: 'field', field: 'State', value: 'Open' });
  rule(w, { when: 'linked', do: 'email', to: 'Assignee' });
  rule(w, { when: 'linked', do: 'tag', tag: 'Design' });
  editor(w);
  const open = (id, created) => {
    const issue = w.addIssue(id, 'x', { created: w.now() - created, description: SHOP + '?node-id=5-3', fields: { State: { name: 'In Progress' }, Assignee: w.people.jonas } });
    is(w.request(issue, 'backend/designs').unstored, 1);
    post(w, issue, 'refresh', { force: false });
    w.minutes(3);
    return [linkedTo(w, issue), issue.fields.State.name, tagsOf(issue), w.mails.length];
  };
  is(open('A-1', 2 * 365 * 24 * 60 * MINUTE), [['K/5:3'], 'In Progress', [], 0], 'two years old');
  is(open('A-2', 2 * MINUTE), [['K/5:3'], 'Open', ['Design'], 1], 'two minutes old');
});

test('a rule that was changed does not act on what it waited for before', (w) => {
  const { rules } = rule(w, { when: 'linked', do: 'tag', tag: 'Design' });
  const issue = linked(w);
  rule(w, { ...rules[0], when: 'completed', do: 'email', to: '' });
  w.minutes(3);
  is([w.mails.length, w.designs(issue).events.length], [0, 0]);
});

test('nobody can take over the tag of a rule', (w) => {
  const his = { name: 'Design', owner: w.people.jonas, shareGroup: { name: 'All Users' } };
  const owners = (issue) => issue.tags.list.map((tag) => tag.owner.login);
  w.people.jonas.hasPermission = () => false;
  rule(w, { when: 'linked', do: 'tag', tag: 'Design' });
  w.tags.push(his);
  const issue = linked(w);
  w.minutes(2);
  is([owners(issue), problems(w)], [['jonas'], ['']], 'without another one it is better than nothing');
  w.people.ayse.hasPermission = (permission) => permission === 'UPDATE_ISSUE';
  w.tags.push({ name: 'Design', owner: w.people.ayse, shareGroup: { name: 'Design team' } });
  const next = (id) => { const other = w.addIssue(id, 'x'); post(w, other, 'link', { url: SITE }); w.minutes(2); return owners(other); };
  is(next('A-5'), ['ayse'], 'one of somebody who may change issues here goes first');
  w.tags.push({ name: 'Design', owner: w.people.maya, shareGroup: { name: 'Design team' } });
  is(next('A-6'), ['maya'], 'and one of somebody who may change the project');
  w.tags.push({ name: 'Design', owner: w.people.nora, shareGroup: { name: 'All Users' } });
  is(next('A-7'), ['nora'], 'and one that everybody sees');
  w.tags.length = 0;
  is(next('A-2'), ['workflow'], 'the rule makes its own');
  w.tags.unshift(his);
  is(next('A-3'), ['workflow'], 'and keeps it');
});

test('a rule keeps the tag that it was saved with, whoever changes it', (w) => {
  const owners = (id) => { const issue = w.addIssue(id, 'x'); post(w, issue, 'link', { url: SITE }); w.minutes(2); return issue.tags.list.map((tag) => tag.owner.login); };
  const change = (as, given) => w.request(w.project, 'backend/project/rules', { method: 'POST', as, body: { id: rulesOf(w).rules[0].id, when: 'linked', do: 'tag', tag: 'Design', ...given } });
  w.tags.push({ name: 'Design', owner: w.people.nora, shareGroup: { name: 'Design team', without: ['jonas', 'maya'] } });
  is(rule(w, { when: 'linked', do: 'tag', tag: 'Design', tagged: false }).ownTag, false);
  is([owners('A-1'), Object.keys(change('jonas', { lang: 'tr' })).includes('newTag'), w.tags.length], [['nora'], false, 1], 'jonas does not see the tag, and need not make another one');
  w.tags.unshift({ name: 'Design', owner: w.people.ayse, shareGroup: { name: 'All Users' } });
  change('jonas', { lang: 'en' });
  is(owners('A-2'), ['nora'], 'one that everybody sees does not take its place');
  is([change('jonas', { tag: 'Other' }), rulesOf(w).rules[0].tag], [{ newTag: 'Other' }, 'Design'], 'another name is another tag');
  // the tag is gone, and so is what the rule knows about it
  w.tags.pop();
  is([owners('A-3'), problems(w)], [['ayse'], ['']]);
  w.tags.length = 0;
  w.tags.push({ name: 'Design', owner: w.people.maya, shareGroup: null });
  is(change('jonas', {}), { newTag: 'Design' }, 'a rule without a tag that it can use');
});

[['somebody has deleted its tag', (w) => { w.tags.length = 0; }], ['nobody else sees its tag anymore', (w) => { w.tags[0].shareGroup = null; }], ['it has not made its tag yet', null]
].forEach(([what, act]) => test('a rule does not take a tag that the person who changes it does not see: ' + what, (w) => {
  const change = () => { const answer = w.request(w.project, 'backend/project/rules', { method: 'POST', as: 'jonas', body: { id: rulesOf(w).rules[0].id, when: 'linked', do: 'tag', tag: 'Design', lang: 'tr' } }); return answer.newTag || 'saved'; };
  const tag = (owner, shareGroup) => ({ name: 'Design', owner: w.people[owner], shareGroup });
  if (act) w.tags.push(tag('nora', { name: 'All Users' }));
  is(rule(w, { when: 'linked', do: 'tag', tag: 'Design', tagged: !act }).ownTag, !act);
  if (act) act(w);
  // this person may do more in the project than the others, and not everybody sees the tag
  w.people.ayse.hasPermission = (permission) => permission === 'UPDATE_ISSUE';
  w.tags.push(tag('maya', { name: 'Leads', without: ['jonas', 'nora', 'ayse'] }));
  is(change(), 'Design', 'the page makes one');
  w.tags.push(tag('ayse', { name: 'All Users' }));
  is(change(), 'saved');
  const issue = linked(w);
  w.minutes(2);
  is([issue.tags.list.map((one) => one.owner.login), problems(w)], [['ayse'], ['']]);
}));

test('the page learns what happens when YouTrack does not let it make the tag', (w) => {
  const save = (tag) => { const answer = rule(w, { when: 'linked', do: 'tag', tag }); return [typeof answer === 'string' ? answer : answer.ownTag, rulesOf(w).rules.length]; };
  w.tags.push({ name: 'Secret', owner: w.people.jonas, shareGroup: null }, { name: 'Marketing', owner: w.people.ayse, shareGroup: { name: 'Marketing', without: ['nora'] } });
  is([save('Secret'), save('Marketing')], [['hiddenTag', 0], ['hiddenTag', 0]], 'the rule could not make one either, or this person would not see what it does');
  is(save('Design'), [true, 1], 'the rule makes its own');
  const issue = linked(w);
  w.minutes(2);
  is([issue.tags.list.map((tag) => [tag.name, tag.owner.login]), problems(w)], [[['Design', 'workflow']], ['']]);
  is(rule(w, { id: rulesOf(w).rules[0].id, when: 'linked', do: 'tag', tag: 'Design', tagged: false }).ownTag, false, 'and it is there from then on');
});

test('the automation writes the status into the field, not who opens the issue', (w) => {
  const issue = linked(w);
  is(issue.fields['Design status'].name, 'Linked');
  frameOf(w).devStatus = { type: 'READY_FOR_DEV' };
  w.age(issue, 3);
  post(w, issue, 'refresh', { force: false });
  is([w.designs(issue).items[0].status, issue.fields['Design status'].name], ['ready', 'Linked']);
  w.minutes(1);
  is(issue.fields['Design status'].name, 'Ready for dev');
  // what people choose stays until Figma has something new
  issue.fields['Design status'] = { name: 'Completed' };
  w.age(issue, 6);
  post(w, issue, 'refresh', { force: false });
  tickAndWrite(w);
  is(issue.fields['Design status'].name, 'Completed');
  frameOf(w).devStatus = undefined;
  w.age(issue, 3);
  post(w, issue, 'refresh', { force: true });
  w.minutes(1);
  is(issue.fields['Design status'].name, 'Linked');
});

test('a change in a file is no news for resolved issues', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'changed', do: 'email', to: 'Assignee' });
  rule(w, { when: 'changed', do: 'comment' });
  rule(w, { when: 'changed', do: 'slack', channel: '#design' });
  const all = Array.from({ length: 25 }, (_, n) => {
    const issue = w.addIssue('A-' + n, 'x', { fields: { Assignee: w.people.jonas } });
    post(w, issue, 'link', { url: SHOP });
    issue.isResolved = n > 0;
    return issue;
  });
  later(w, 31, all);
  Object.assign(file(w), { touched: new Date(w.now() + 60000).toISOString(), version: '99' });
  w.tick();
  w.minutes(25);
  is([w.mails.length, w.messages.length, all.reduce((sum, issue) => sum + issue.made.length, 0)], [1, 1, 1]);
});

test('a resolved issue that becomes restricted loses its summary in Figma with the next run', (w) => {
  const issue = w.addIssue('A-1', 'Merger with ACME', { isResolved: true });
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  w.age(issue, 31);
  w.tick();
  is(names(w), ['[A-1] Merger with ACME']);
  issue.permittedGroup = { name: 'Managers' };
  w.age(issue, 5);
  w.tick();
  is(names(w), ['[A-1]']);
});

test('a Figma link in the own words of a rule is no design', (w) => {
  rule(w, { when: 'linked', do: 'comment', text: 'Mind our guidelines ' + SITE });
  const issue = linked(w);
  w.minutes(2);
  // YouTrack runs the rules on changes for this comment, too
  w.changed(issue, { comments: w.comment(issue.made[0]) });
  w.minutes(3);
  is([linkedTo(w, issue), issue.made.length], [['K/5:3'], 1]);
});

test('each endpoint asks for its own permission', (w) => {
  const issue = linked(w);
  const { id } = w.designs(issue).items[0];
  const all = ['READ_ISSUE', 'UPDATE_ISSUE', 'CREATE_COMMENT', 'UPDATE_PROJECT', 'UPDATE_PROFILE', 'CREATE_ISSUE'];
  const needs = {
    READ_ISSUE: ['GET designs', 'GET designs/frames', 'GET designs/images', 'GET project/designs'],
    UPDATE_ISSUE: ['POST designs/link', 'POST designs/unlink', 'POST designs/refresh', 'POST designs/edit', 'GET designs/remarks'], CREATE_COMMENT: ['POST designs/comment'],
    UPDATE_PROFILE: ['POST designs/seen', 'POST designs/look'],
    UPDATE_PROJECT: ['GET project/status', 'POST project/values', 'GET project/rules', 'POST project/rules', 'POST project/rules/turn', 'POST project/rules/remove', 'POST project/rules/test']
  };
  is(Object.values(needs).flat().sort(), w.endpoints.sort(), 'every endpoint is in this list');
  Object.keys(needs).forEach((needed) => needs[needed].forEach((endpoint) => {
    const [method, path] = endpoint.split(' ');
    w.permissions = all.filter((one) => one !== needed);
    is(refused(() => w.request(path.startsWith('project') ? w.project : issue, 'backend/' + path, { method, body: { id }, query: { id } })), 403, endpoint + ' without ' + needed);
  }));
  is(w.designs(issue).items.length, 1);
});

test('reporters, commenters and readers link nothing and trigger nothing', (w) => {
  ['linked', 'ready', 'changed'].forEach((when) => rule(w, { when, do: 'tag', tag: 'T-' + when }));
  stranger(w);
  const issue = w.addIssue('A-1', 'x', { trusted: false, description: 'See ' + SHOP, created: w.now() });
  w.changed(issue, { becomesReported: true });
  w.changed(issue, { changed: ['description'], old: { description: '' } });
  w.changed(issue, { comments: w.comment(SHOP) });
  w.changed(issue, { editedComments: w.comment(SHOP, [], '') });
  w.tick();
  w.minutes(3);
  is([linkedTo(w, issue), tagsOf(issue), w.request(issue, 'backend/designs').canEdit], [[], [], false]);
  editor(w);
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  w.minutes(3);
  is(tagsOf(issue), ['T-linked']);
  issue.tags.list = [];
  stranger(w);
  const { id } = w.designs(issue).items[0];
  post(w, issue, 'comment', { id });
  w.changed(issue, { comments: w.comment(issue.made[0]) });
  w.request(issue, 'backend/designs/frames', { query: { id } });
  pictures(w, issue, { id, nodes: ['5:3'], scale: '2' });
  post(w, issue, 'seen', { designs: { [id]: 5 } });
  w.minutes(3);
  is([linkedTo(w, issue), tagsOf(issue)], [['K/5:3'], []]);
});

test('an issue that moves takes no rules, events or logs of its old project along', (w) => {
  rule(w, { when: 'linked', do: 'comment', text: 'from the old project' });
  const issue = linked(w);
  const home = w.project;
  const other = w.addProject('WEB', 'Other');
  w.project = other;
  rule(w, { when: 'linked', do: 'comment', text: 'from the new project' });
  issue.project = other;
  w.minutes(4);
  is([issue.made, w.designs(issue).events, other.extensionProperties.fdRuleLog || null], [[], [], null]);
  post(w, issue, 'link', { url: SITE });
  w.minutes(3);
  is([issue.made.map((text) => text.split(':')[0]), Object.keys(rulesOf(w).log).length, home.extensionProperties.fdRuleLog || null], [['from the new project'], 1, null]);
  w.project = home;
  is([rulesOf(w).rules.map((one) => one.text), w.request(home, 'backend/project/designs').rows], [['from the old project'], []]);
});

// ------------------------------------------------------------------ long days, services that fail, and scripts at the same time

const checksFor = (w, hours) => work(w, hours * 60);
const READY = { type: 'READY_FOR_DEV' };
const NOTHING_DUE = 'created: 1970-01-01 .. 1970-01-02';
const fieldOf = (issue) => (issue.fields['Design status'] || { name: '' }).name;
const isLimited = (path) => /^\/v1\/(images\/|files\/\w+$|files\/\w+\/nodes$)/.test(path);
/** How many of Figma's most limited requests went out. */
const limited = (w) => w.figma.log.filter((c) => isLimited(c.path)).length;
/** A comment with these links. */
const says = (w, issue, urls) => w.changed(issue, { comments: w.comment(urls.join(' ')) });

/** An issue as version 1.0.0 has stored it. more: about its design, rest: about the issue. */
function fromFirst(w, id, more, rest) {
  const issue = w.addIssue(id, 'x');
  const facts = { title: 'Payment', file: 'Shop app', type: 'FRAME', status: 'ready', at: 5, by: 'Ayse', thumb: 'https://x/1.png', thumbAt: 5, w: 390, version: '9', checked: 5, nodeAt: 5,
    dev: '', devFor: '', devWait: 0, devNot: '', err: '', added: 4, addedBy: 'nora', source: 'panel' };
  issue.extensionProperties.fdDesigns = show({ v: 1, items: [{ ...w.core.parseUrl(SHOP + '?node-id=5-3'), ...facts, ...more }], gone: [], left: [], busy: 0, filled: 'Design status enum[1]', problem: null, ...rest });
  issue.extensionProperties.fdLinked = 'yes';
  return issue;
}

test('what version 1.0.0 stored is over after the first check', (w) => {
  rule(w, { when: 'ready', do: 'comment' });
  const [issue, closed] = [fromFirst(w, 'A-1'), fromFirst(w, 'A-2', { err: 'forbidden', status: '', thumb: '', thumbAt: 0 })];
  issue.fields['Design status'] = { name: 'Ready for dev' };
  work(w, 10);
  is([w.designs(issue).items[0].status, fieldOf(issue), w.designs(closed).items[0].err], ['', 'Linked', ''], 'Figma says something else');
  issue.fields['Design status'] = { name: 'Completed' };
  work(w, 40);
  is(fieldOf(issue), 'Completed', 'what people choose stays');
  frameOf(w).devStatus = READY;
  work(w, 10);
  is([issue.made.length, fieldOf(issue)], [1, 'Ready for dev'], 'it is news again');
});

test('a Dev resource of version 1.0.0 is deleted once', (w) => {
  const issue = fromFirst(w, 'A-1', { dev: 'dev1', devFor: 'x' });
  w.figma.dev = [{ id: 'dev1', name: '[A-1] x', url: issue.url, file_key: KEY, node_id: '5:3' }];
  w.settings.backlinks = false;
  checksFor(w, 1);
  is([w.figma.dev, calls(w, 'DELETE')], [[], 1]);
});

test('what version 1.0.0 stored is not lost when people do something before the first check', (w) => {
  rule(w, { when: 'pull', do: 'comment' });
  const given = [{ dev: 'dev1', devFor: 'y' }, { left: [{ main: KEY, node: '7:1', dev: 'dev2', devFor: 'x', at: w.now(), wait: 0 }] }];
  const look = (issue) => { const { items: [item], left } = w.designs(issue); return [item.title, item.status, item.dev, left.map((entry) => entry.dev)]; };
  const [a, b] = [fromFirst(w, 'A-1', ...given), fromFirst(w, 'A-2', ...given)];
  w.pull(a, { url: 'https://git.example.com/1', title: 'Pay', state: { name: 'OPEN' }, previousState: null });
  says(w, b, [SITE]);
  is([look(a), look(b)], [['Payment', 'ready', 'dev1', ['dev2']], ['Payment', 'ready', 'dev1', ['dev2']]]);
});

test('a workflow that locks resolved issues stops nothing in other issues', (w) => {
  const locked = new Map();
  w.refuses = () => ([...locked].some(([issue, before]) => fieldOf(issue) !== before) ? 'Resolved issues are locked' : '');
  rule(w, { when: 'ready', do: 'comment' });
  const done = Array.from({ length: 8 }, (_, n) => { const issue = w.addIssue('D-' + n, 'x'); says(w, issue, [otherFile(w, n) + '1-1', SHOP + '?node-id=5-3']); return issue; });
  const issue = linked(w);
  work(w, 20);
  done.forEach((one) => { one.isResolved = true; locked.set(one, fieldOf(one)); });
  frameOf(w).devStatus = READY;
  work(w, 40);
  is([w.designs(issue).items[0].status, fieldOf(issue), issue.made.length], ['ready', 'Ready for dev', 1]);
  is(done.map((one) => [fieldOf(one), one.made.length, w.designs(one).events.length].join()), done.map(() => 'Linked,1,0'), 'and the rules act there, too');
  const tries = (w.warnings || []).length;
  work(w, 60);
  is((w.warnings || []).length, tries, 'the field is not tried again and again');
  locked.clear();
  frameOf(w).devStatus = { type: 'COMPLETED' };
  work(w, 10);
  is(fieldOf(done[0]), 'Completed', 'with the next status it is');
});

test('the field that a workflow has locked follows when the issue is opened again', (w) => {
  const issue = linked(w);
  // resolved issues are checked together with open ones that link to the same file
  says(w, w.addIssue('A-2', 'x'), [SHOP + '?node-id=5-3']);
  issue.isResolved = true;
  w.refuses = () => (issue.isResolved && fieldOf(issue) !== 'Linked' ? 'Resolved issues are locked' : '');
  frameOf(w).devStatus = READY;
  work(w, 40);
  is([fieldOf(issue), w.designs(issue).items[0].status], ['Linked', 'ready']);
  const tries = (w.warnings || []).length;
  work(w, 60);
  is((w.warnings || []).length, tries, 'nobody tries it again and again');
  issue.isResolved = false;
  work(w, 10);
  is(fieldOf(issue), 'Ready for dev');
});

test('issues in which a rule is refused do not keep the others waiting', (w) => {
  rule(w, { when: 'linked', do: 'field', field: 'State', value: 'Fixed' });
  w.refuses = (one) => (one.id.startsWith('B-') && one.fields.State ? 'Fixed needs an estimation' : '');
  const bad = Array.from({ length: 60 }, (_, n) => { const issue = w.addIssue('B-' + n, 'x'); says(w, issue, [SHOP]); return issue; });
  w.minutes(3);
  const issue = linked(w);
  w.minutes(6);
  is(issue.fields.State && issue.fields.State.name, 'Fixed');
  w.minutes(30);
  is([bad.filter((one) => w.designs(one).events.length).length, problems(w)], [0, ['refused']]);
});

test('frames that lie in each other are all looked at, and other files get their turn', (w) => {
  const depth = 12;
  const many = Array.from({ length: 8 }, (_, n) => {
    let node = null;
    for (let i = depth; i > 0; i--) node = { id: '20:' + i, name: 'Frame ' + i, type: 'FRAME', absoluteBoundingBox: FIVE(), children: node ? [node] : [] };
    const url = otherFile(w, n);
    w.figma.files['OtherFileKey00000000' + String(n).padStart(2, '0')].pages[0].children = [node];
    const issue = w.addIssue('B-' + n, 'x');
    says(w, issue, Array.from({ length: depth }, (x, i) => url + '20-' + (i + 1)));
    return issue;
  });
  const issue = linked(w);
  is(soon(untilReady(w, issue)), 'soon');
  checksFor(w, 6);
  is(many.map((one) => w.designs(one).items.filter((item) => !item.checked || !item.thumb).length), many.map(() => 0));
  w.figma.log.length = 0;
  checksFor(w, 2);
  is(limited(w) <= 24 * 15, true, limited(w) + ' limited requests in two hours');
});

/** Figma does not draw this frame, also not together with others. answer: what it says, or why nobody answers. */
function undrawable(w, id, answer) {
  const normal = w.figma.request;
  w.figma.request = (method, path, query, ...more) => {
    if (!path.startsWith('/v1/images/') || !query.ids.split(',').includes(id)) return normal(method, path, query, ...more);
    w.figma.log.push({ method, path, query });
    if (typeof answer === 'string') throw new Error(answer);
    return answer;
  };
}

[['a refused picture', { code: 400, body: { status: 400, err: 'Render timeout, try requesting fewer or smaller images' } }], ['a picture that fails', { code: 500, body: { status: 500, err: 'Internal' } }],
  ['a picture that needs too long', 'Read timed out']].forEach(([name, answer]) => test(name + ' costs the other frames neither pictures nor statuses', (w) => {
  busy(w);
  undrawable(w, '7:1', answer);
  const other = w.addIssue('B-7', 'Somebody else');
  says(w, other, ['7-1', '5-4', '9-1'].map((node) => SHOP + '?node-id=' + node));
  const issue = linked(w);
  is(soon(untilReady(w, issue)), 'soon');
  is(w.designs(other).items.map((item) => !!item.thumb), [false, true, true]);
  // the frame changes, and so does the picture
  const { thumbAt } = w.designs(issue).items[0];
  Object.assign(frameOf(w), { lastModified: new Date(w.now()).toISOString() });
  file(w).version += '1';
  checksFor(w, 2);
  is(w.designs(issue).items[0].thumbAt > thumbAt, true, 'a new picture');
  w.figma.log.length = 0;
  checksFor(w, 24);
  is(calls(w, '/v1/images/' + KEY) <= 6, true, calls(w, '/v1/images/' + KEY) + ' requests for pictures in a day in which nothing changes');
}));

test('a short failure of the connection says nothing about the frames', (w) => {
  const issue = linked(w);
  const other = w.addIssue('B-1', 'x');
  says(w, other, ['5-4', '9-1'].map((node) => SHOP + '?node-id=' + node));
  let isAway = true;
  const normal = w.figma.request;
  w.figma.request = (method, path, ...more) => { if (isAway && path.startsWith('/v1/images/')) throw new Error('Connect to api.figma.com:443 failed: Connection refused'); return normal(method, path, ...more); };
  checksFor(w, 1);
  is(w.designs(other).items.map((item) => [item.title, !!item.thumb, item.thumbMax, item.thumbWait]), [['Order summary', false, 0, 0], ['Sign in', false, 0, 0]]);
  isAway = false;
  checksFor(w, 1);
  is([w.designs(other), w.designs(issue)].map((store) => store.items.every((item) => item.thumb)), [true, true]);
});

test('a file that is too large for the time that YouTrack waits does not hold up the others', (w) => {
  const issue = w.addIssue('B-1', 'x');
  says(w, issue, Array.from({ length: 5 }, (_, n) => otherFile(w, n) + '1-1'));
  const normal = w.figma.request;
  const isLarge = (path) => path.startsWith('/v1/files/OtherFileKey0000000000') && !path.endsWith('/meta');
  ['Read timed out', 'Request timeout has expired [url=https://api.figma.com]'].forEach((words, k) => {
    w.figma.request = (method, path, ...more) => { if (isLarge(path)) throw new Error(words); return normal(method, path, ...more); };
    w.ahead += 31 * MINUTE;
    post(w, issue, 'refresh', { force: true });
    for (let n = 0; n < 3; n++) { w.ahead += 10000; post(w, issue, 'refresh', { since: w.designs(issue).busy }); }
    is(w.designs(issue).items.map((item) => !!item.checked), [false, true, true, true, true], words);
  });
  is(soon(untilReady(w, linked(w))), 'soon');
});

test('links to files that do not exist keep nobody waiting, also when there are new ones all day', (w) => {
  const issue = linked(w);
  const no = (n) => `https://www.figma.com/design/NoSuchFile0000${1000000 + n}/x`;
  says(w, w.addIssue('B-1', 'x'), Array.from({ length: 30 }, (_, n) => no(n)));
  is(soon(untilReady(w, issue)), 'soon');
  frameOf(w).devStatus = undefined;
  let [serial, runs] = [100, 0];
  const others = Array.from({ length: 8 }, (_, n) => w.addIssue('E-' + n, 'x'));
  const again = () => {
    if (runs++ % 3) return;
    others.forEach((one) => {
      w.designs(one).items.forEach((item) => w.request(one, 'backend/designs/unlink', { method: 'POST', body: { id: item.id } }));
      says(w, one, Array.from({ length: 30 }, () => no(serial++)));
    });
  };
  is(soon(untilReady(w, issue, again)), 'soon', 'new ones all day');
});

test('files that do not allow tokens keep nobody waiting', (w) => {
  const normal = w.figma.request;
  w.figma.request = (method, path, ...more) => (path.includes('OtherFileKey') ? { code: 403, body: { status: 403, err: 'This file does not allow access tokens' } } : normal(method, path, ...more));
  for (let n = 0; n < 12; n++) says(w, w.addIssue('B-' + n, 'x'), [otherFile(w, n) + '1-1']);
  is(soon(untilReady(w, linked(w))), 'soon');
});

test('a file with many linked frames gets its previews, too, when there are other files', (w) => {
  [1, 2, 3].forEach((n) => says(w, w.addIssue('B-' + n, 'x'), [otherFile(w, n) + '1-1']));
  const page = file(w).pages[0];
  const issues = Array.from({ length: 120 }, (_, n) => {
    page.children.push({ id: '1234:' + (10000 + n), name: 'Screen ' + n, type: 'FRAME', absoluteBoundingBox: FIVE() });
    const issue = w.addIssue('A-' + n, 'x');
    says(w, issue, [`${SHOP}?node-id=1234-${10000 + n}`]);
    return issue;
  });
  const items = () => issues.map((issue) => w.designs(issue).items[0]);
  checksFor(w, 3);
  is([items().filter((item) => !item.checked).length, items().filter((item) => !item.thumb).length], [0, 0]);
  page.children.forEach((frame) => { frame.devStatus = READY; });
  checksFor(w, 1);
  is(items().filter((item) => item.status !== 'ready').length, 0);
});

test('a frame of many issues takes one request, and its status arrives in all of them', (w) => {
  busy(w);
  const all = Array.from({ length: 100 }, (_, n) => { const issue = w.addIssue('A-' + n, 'x'); says(w, issue, [SHOP + '?node-id=5-3']); return issue; });
  is(soon(untilReady(w, all[0])), 'soon');
  is(all.filter((issue) => w.designs(issue).items[0].status !== 'ready').length, 0);
});

test('every one of many files gets its turn, those of open issues first', (w) => {
  w.settings.backlinks = false;
  const issues = Array.from({ length: 340 }, (_, n) => {
    const key = 'LargeFileKey000' + (1000 + n);
    w.figma.files[key] = file(w, 'WebsiteKey00000000000002');
    const issue = w.addIssue('L-' + n, 'x', { isResolved: n >= 40 });
    says(w, issue, [`https://www.figma.com/design/${key}/x?node-id=1-2`]);
    return issue;
  });
  const unchecked = (some) => some.filter((issue) => !w.designs(issue).items[0].checked).length;
  checksFor(w, 1.5);
  is(unchecked(issues.slice(0, 40)), 0, 'the open ones, which take turns with those that were checked before');
  checksFor(w, 12);
  is(unchecked(issues), 0, 'all of them after half a day');
  // and again and again: what the project remembers about files has room for all of them
  w.figma.log.length = 0;
  checksFor(w, 3);
  const looks = issues.slice(0, 40).map((issue, n) => calls(w, `LargeFileKey000${1000 + n}/meta`));
  is(Math.min(...looks) >= 3, true, 'at least ' + Math.min(...looks) + ' looks in three hours');
});

test('without the parameters that Figma does not document, all files are checked, too', (w) => {
  const issues = Array.from({ length: 8 }, (_, n) => { const issue = w.addIssue('B-' + n, 'x'); says(w, issue, [otherFile(w, n) + '1-1']); return issue; });
  w.figma.refuse = true;
  checksFor(w, 2);
  is(issues.filter((issue) => !w.designs(issue).items[0].checked).length, 0);
});

test('a status that changes all day is not news every time, but in the end it is', (w) => {
  Object.assign(w.settings, channels);
  ['ready', 'completed'].forEach((when) => rule(w, { when, do: 'comment' }));
  rule(w, { when: 'ready', do: 'slack', channel: '#design' });
  const issue = linked(w);
  work(w, 24 * 60, (n) => { frameOf(w).devStatus = n % 2 ? READY : { type: 'COMPLETED' }; });
  // ten at once, and then one of each kind every two hours
  is([issue.made.length <= 34, w.messages.length <= 17], [true, true], issue.made.length + ' comments and ' + w.messages.length + ' messages in a day');
  frameOf(w).devStatus = { type: 'COMPLETED' };
  work(w, 30);
  const before = issue.made.length;
  frameOf(w).devStatus = READY;
  work(w, 30);
  is([issue.made.length, issue.made[before].includes('ready for development')], [before + 1, true], 'when it rests');
});

/** Figma allows 15 of these requests in a minute, for all projects together that share a token. */
function limitOf15(...worlds) {
  let taken = [];
  worlds.forEach((w) => {
    const normal = w.figma.request;
    w.figma.request = (method, path, ...more) => {
      const now = w.now();
      if (isLimited(path)) {
        taken = taken.filter((at) => now - at < MINUTE);
        if (taken.length >= 15) return { code: 429, body: { err: 'Rate limit exceeded' }, headers: [{ name: 'Retry-After', value: '60' }] };
        taken.push(now);
      }
      return normal(method, path, ...more);
    };
  });
}

/** As on a server: the scheduled rules run every minute, and the app decides whose turn it is. each: what people do before that. */
function run(worlds, minutes, each) {
  worlds.forEach((w) => { w.turns = true; });
  for (let m = 0; m < minutes; m++) {
    if (each) each(m);
    worlds.forEach((w) => { w.tick(); w.minutes(1); });
  }
}

test('a reader who asks for pictures all day does not stop the checks', (w) => {
  limitOf15(w);
  const issue = linked(w);
  const { id } = w.designs(issue).items[0];
  const ask = () => {
    w.permissions = ['READ_ISSUE'];
    for (let n = 0; n < 40; n++) pictures(w, issue, { id, nodes: ['5:3'], scale: '2' });
    editor(w);
  };
  is(soon(untilReady(w, issue, ask)), 'soon');
});

[['may only read', ['READ_ISSUE']], ['may change issues', ['READ_ISSUE', 'UPDATE_ISSUE']]].forEach(([may, rights]) =>
  test('a script of somebody who ' + may + ' in another project asks for frames all the time, and that does not stop the checks', (w) => {
    limitOf15(w);
    const issue = linked(w);
    const theirs = w.addIssue('Q-1', 'x', { project: w.addProject('QUIET', 'Quiet project') });
    // links to whole files need none of these requests, so the rule in this project never learns of the limit
    says(w, theirs, [SITE]);
    w.turns = true;
    w.live(20);
    const { id } = w.designs(theirs).items[0];
    const reads = () => {
      w.permissions = rights;
      for (let n = 0; n < 16 && !get(w, theirs, 'frames', { id }).status; n++);
      editor(w);
    };
    // each time just before the rule does
    const request = w.figma.request;
    let isReader = false;
    w.figma.request = (method, path, ...more) => {
      if (isLimited(path) && !isReader) { isReader = true; w.interrupt(reads); isReader = false; }
      return request(method, path, ...more);
    };
    const waits = [READY, undefined, READY].map((next) => {
      frameOf(w).devStatus = next;
      touch(w);
      let minutes = 0;
      while (w.designs(issue).items[0].status !== (next ? 'ready' : '') && minutes < 30) { w.live(1); minutes += 1; }
      w.live(7);
      return minutes;
    });
    // mostly 3 to 19 minutes
    is(waits.map((minutes) => (minutes <= 25 ? 'soon' : minutes)), ['soon', 'soon', 'soon']);
  }));

test('somebody who only reads designs of one project asks for frames every two seconds, and the news of another project still arrive', (w) => {
  const issue = linked(w);
  const theirs = w.addIssue('Q-1', 'x', { project: w.addProject('QUIET', 'Quiet project') });
  says(w, theirs, [SITE]);
  w.turns = true;
  w.live(20);
  limitOf15(w);
  const { id } = w.designs(theirs).items[0];
  w.people.maya.hasPermission = (permission) => permission === 'READ_ISSUE';
  let isOver = false;
  const plan = (at) => w.steps.push(Object.assign(() => {
    if (isOver) return;
    try { w.request(theirs, 'backend/designs/frames', { as: 'maya', query: { id } }); } catch (e) { /* too many requests */ }
    plan(at + 2000);
  }, { at, rule: null }));
  plan(w.now() + 2000);
  const waits = Array.from({ length: 12 }, (_, n) => {
    frameOf(w).devStatus = n % 2 ? undefined : READY;
    touch(w);
    let minutes = 0;
    while (w.designs(issue).items[0].status !== (n % 2 ? '' : 'ready') && minutes < 40) { w.live(1); minutes += 1; }
    w.live(8 + n % 5);
    return minutes;
  });
  isOver = true;
  is(waits.filter((minutes) => minutes > 30), [], 'minutes until each new status was there: ' + waits);
});

test('another program uses up the limit of the account all day, and people in the viewer still have their turn', (w) => {
  const all = together(w, 6, () => 3);
  const keys = filled(w, all).flat();
  const [[issue]] = all;
  says(w, issue, [SITE]);
  work(w, 40);
  let asked = 0;
  figmaSays(w, (method, path) => { if (!isLimited(path)) return null; asked += 1; return LIMIT; });
  const { id } = w.designs(issue).items[1];
  const rows = [0];
  for (let n = 0; n < 180; n++) {
    touch(w, keys[n % keys.length]);
    work(w, 1);
    const before = asked;
    get(w, issue, 'frames', { id });
    if (asked > before) rows.push(0); else rows[rows.length - 1] += 1;
  }
  is(rows.filter((minutes) => minutes > 10), [], 'minutes in a row in which the app itself said no: ' + rows);
});

test('a project has one minute of two, or of five when there is no room for more, and one more when a limit is over', (w) => {
  linked(w);
  file(w).touched = new Date(w.now() - 24 * 60 * MINUTE).toISOString();
  w.turns = true;
  const asks = (minutes) => Array.from({ length: minutes }, () => { w.figma.log.length = 0; w.live(1); return w.figma.log.length > 0; });
  asks(15);
  const often = asks(15);
  is(often, often.map((_, m) => often[0] === (m % 2 === 0)), 'every second minute, and in the first one of five');
  // so many files that Figma would not allow it
  w.app.extensionProperties.fdFiles = JSON.stringify({ hour: { at: Math.floor(w.now() / 60 / MINUTE), sums: { files: 180, projects: 90, looks: 180 } } });
  w.project.extensionProperties.fdFiles = null;
  asks(5);
  const turns = asks(15);
  const first = turns.indexOf(true);
  is(turns, turns.map((_, m) => m % 5 === first));
  w.project.key = 'SHOQ';
  is(asks(5).indexOf(true) !== first, true, 'and projects do not all ask in the same minute');
  w.project.key = 'SHOP';
  // up to the next turn, which comes in the middle of a limit
  asks(first);
  w.figma.limited = 90;
  is(asks(1), [true]);
  w.figma.limited = 0;
  is(asks(4), [false, true, false, false], 'again when the minute and a half are over');
});

[['who clicks Sync', (w, issue) => post(w, issue, 'refresh', { force: true })], ['who looks at frames', (w, issue) => pictures(w, issue, { id: KEY + '/5:3', nodes: ['5:3'], scale: '2' })]]
  .forEach(([name, click]) => test(name + ' all the time does not stop the checks of other files', (w) => {
    limitOf15(w);
    const issue = linked(w);
    const other = w.addIssue('B-1', 'x');
    says(w, other, [SITE + '?node-id=1-2']);
    const clicks = () => { for (let n = 0; n < 20; n++) click(w, issue); };
    run([w], 20, clicks);
    is(!!w.designs(other).items[0].checked, true);
    file(w, 'WebsiteKey00000000000002').pages[0].children[0].devStatus = READY;
    run([w], 12, clicks);
    is(w.designs(other).items[0].status, 'ready');
  }));

test('many projects that share a token all get their turn', (w) => {
  const all = together(w, 12, () => 8);
  all.forEach((issues) => issues.forEach((issue, n) => says(w, issue, [otherFile(w, n) + '1-1'])));
  limitOf15(w);
  work(w, 60);
  const without = (status_) => all.map((issues) => issues.filter((issue) => { const [item] = w.designs(issue).items; return item.status !== status_ || !item.checked; }).length);
  is(without(''), all.map(() => 0), 'after an hour');
  for (let n = 0; n < 4; n++) {
    Object.keys(w.figma.files).filter((key) => key.startsWith('Other')).forEach((key) => { file(w, key).pages[0].children[0].devStatus = n % 2 ? undefined : READY; });
    work(w, 45);
    is(without(n % 2 ? '' : 'ready'), all.map(() => 0), 'change ' + n);
  }
});

test('guests see what is stored, and cannot make the app ask Figma', (w) => {
  const issue = linked(w);
  const { id } = w.designs(issue).items[0];
  w.figma.log.length = 0;
  const as = (path, init) => { try { return w.request(issue, 'backend/designs' + path, { as: 'guest', ...init }); } catch (e) { return [e.status, e.data && e.data.error]; } };
  is([as('').items.map((item) => [item.title, !!item.thumb]), as('').canEdit], [[['Payment', true]], false]);
  is([as('/frames', { query: { id } }), as('/images', { query: { id, nodes: '5:3', scale: '2' } })], [[403, 'guest'], [403, 'guest']]);
  is([as('/refresh', { method: 'POST' })[0], as('/seen', { method: 'POST' })[0], w.figma.log.length], [403, 403, 0]);
});

test('without a connection nobody waits again and again', (w) => {
  const issues = Array.from({ length: 6 }, (_, n) => { const issue = w.addIssue('A-' + n, 'x'); says(w, issue, Array.from({ length: 5 }, (x, i) => otherFile(w, n * 5 + i) + '1-1')); return issue; });
  w.figma.offline = true;
  const asked = (run) => { w.figma.log.length = 0; run(); return w.figma.log.length; };
  is([asked(() => w.tick()), asked(() => w.tick())], [1, 1], 'the scheduled rule, once in a minute');
  is(asked(() => post(w, issues[0], 'refresh', {})), 0, 'who only opens the issue');
  is(asked(() => post(w, issues[0], 'refresh', { force: true })), 1, 'who clicks Sync');
  is([w.request(issues[0], 'backend/designs').problem.code, pictures(w, issues[0], { id: w.designs(issues[0]).items[0].id, nodes: ['1:1'] }).error], ['network', 'network']);
  w.figma.offline = false;
  checksFor(w, 2);
  is(issues.map((issue) => w.designs(issue).items.filter((item) => !item.checked).length), issues.map(() => 0));
});

test('an answer without the part that was asked for is not from Figma', (w) => {
  const issue = w.addIssue('A-1', 'x');
  post(w, issue, 'link', { url: SHOP + '?node-id=5-4' });
  w.minutes(1);
  ['', '{}', '[]', '{"message":"Please sign in"}'].forEach((body) => {
    w.figma.broken = { code: 200, body, headers: [] };
    is(post(w, issue, 'refresh', { force: true }).problem.code, 'network', show(body));
    const item = w.designs(issue).items[0];
    is([item.status, item.err, !!item.thumb, fieldOf(issue)], ['ready', '', true, 'Ready for dev'], show(body));
  });
});

test('Slack is away for hours: nobody else waits, and the messages arrive', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'linked', do: 'slack', channel: '#design' });
  rule(w, { when: 'linked', do: 'teams' });
  rule(w, { when: 'linked', do: 'tag', tag: 'Design' });
  const isSlack = (message) => message.url.includes('slack.com');
  let [isAway, arrived] = [true, 0];
  w.channel = (message) => {
    if (!isSlack(message)) return null;
    // the package for 2025.3 waits for it
    if (isAway && OLD) w.ahead += 15000;
    if (isAway) return { lost: true };
    if (!message.isProbe) arrived += 1;
    return { code: 200, body: { ok: true } };
  };
  const issues = Array.from({ length: 40 }, (_, n) => { const issue = w.addIssue('A-' + n, 'x'); says(w, issue, [SHOP]); return issue; });
  w.minutes(20);
  is([issues.filter((issue) => tagsOf(issue).length).length, w.messages.filter((message) => !isSlack(message)).length, problems(w)], [40, 40, ['again', '', '']]);
  w.minutes(100);
  isAway = false;
  w.minutes(240);
  is([arrived, problems(w)], [40, ['', '', '']]);
});

test('all projects have something to tell while Slack does not answer for an hour: everything arrives once and soon after that, and Teams does not wait', (w) => {
  Object.assign(w.settings, channels);
  const projects = together(w, 10, () => 1).map(([{ project }]) => project);
  projects.forEach((project, n) => w.request(project, 'backend/project/rules', { method: 'POST', body: { when: 'linked', do: n < 9 ? 'slack' : 'teams', channel: '#design' } }));
  const began = w.now();
  const isAway = () => w.now() - began < 60 * MINUTE;
  w.pace = { run: 100, answer: (address) => (address.startsWith('/api/') && isAway() ? 15000 : 500) };
  const [linkedAt, waits, twice] = [{}, { slack: {}, teams: {} }, []];
  w.channel = (message) => {
    const service = message.url.includes('slack.com') ? 'slack' : 'teams';
    if (service === 'slack' && isAway()) {
      // the package for 2025.3 waits for it
      if (OLD) w.ahead += 15000;
      return { lost: true };
    }
    if (message.isProbe) return null;
    const id = /[A-Z]\w*-\d+/.exec(show(message.body))[0];
    if (waits[service][id] !== undefined) twice.push(id);
    waits[service][id] = Math.round((w.now() - linkedAt[id]) / MINUTE);
    return null;
  };
  for (let n = 1; n < 10; n++) {
    projects.forEach((project) => { const issue = w.addIssue(project.key + '-' + (100 + n), 'x', { project }); linkedAt[issue.id] = w.now(); says(w, issue, [SHOP]); });
    work(w, 10);
  }
  work(w, 20);
  const [slack, teams] = [Object.values(waits.slack), Object.values(waits.teams)];
  const words = show({ slack: Math.max(...slack), teams: Math.max(...teams), twice, probes: w.probes.length, stopped: w.stopped });
  is([slack.length, teams.length, w.stopped || 0], [81, 9, 0], words);
  is([Math.max(...slack) <= 70, Math.max(...teams) <= 8, twice.length <= 1, w.probes.length <= 40], [true, true, true, true], words);
});

test('nobody answers at the host of one Teams workflow: the messages of the other projects arrive as fast as before', (w) => {
  Object.assign(w.settings, channels);
  const projects = together(w, 4, () => 1).map(([{ project }]) => project);
  // its issues come first in every run
  projects[0].settings = { teamsAddress: TEAMS.replace('prod-12', 'prod-99') };
  projects.forEach((project) => w.request(project, 'backend/project/rules', { method: 'POST', body: { when: 'linked', do: 'teams' } }));
  const arrived = {};
  w.channel = (message) => {
    // the package for 2025.3 waits for it
    if (message.url.includes('prod-99')) { if (OLD) w.ahead += 15000; return { lost: true }; }
    if (!message.isProbe) arrived[/[A-Z]\w*-\d+/.exec(show(message.body))[0]] = w.now();
    return null;
  };
  const link = (project, n) => { const issue = w.addIssue(project.key + '-' + n, 'x', { project }); says(w, issue, [SHOP]); return [issue.id, w.now()]; };
  link(projects[0], 100);
  work(w, 30);
  const linked = [];
  for (let n = 101; n < 109; n++) {
    projects.slice(1).forEach((project) => linked.push(link(project, n)));
    work(w, 15);
  }
  const waits = linked.map(([id, at]) => (arrived[id] ? Math.round((arrived[id] - at) / MINUTE) : 'never'));
  is(waits.filter((minutes) => !(minutes <= 6)), [], show(waits));
  const silentIn = (project) => w.request(project, 'backend/project/rules').silent;
  is([silentIn(projects[0]).teams > 0, silentIn(projects[1]), silentIn(projects[3])], [true, { slack: 0, teams: 0 }, { slack: 0, teams: 0 }]);
  const kept = show({ ...w.app.extensionProperties });
  is(['prod', 'azure', 'SHOP', 'P0'].filter((name) => kept.includes(name)), [], kept);
  // three days later the project has another workflow, and nothing is left of the one that did not answer
  projects[0].settings = {};
  w.ahead += 3 * 24 * 60 * MINUTE;
  linked.push(link(projects[2], 200));
  work(w, 10);
  is([!!arrived[linked[linked.length - 1][0]], Object.keys(JSON.parse(w.app.extensionProperties.fdServices)).filter((name) => name.startsWith('teams')).length], [true, 1]);
});

test('nobody answers at the host of the Teams workflows of twelve projects: they ask it once in a minute, and the rules of the others go on', (w) => {
  Object.assign(w.settings, channels);
  const projects = together(w, 16, () => 1).map(([{ project }]) => project);
  projects.forEach((project, n) => {
    if (n < 12) project.settings = { teamsAddress: TEAMS.replace('prod-12', 'prod-99').replace(/workflows\/\w+/, 'workflows/own' + n) };
    [n < 12 || n % 2 ? { do: 'teams' } : { do: 'slack', channel: '#design' }, { do: 'comment' }]
      .forEach((what) => w.request(project, 'backend/project/rules', { method: 'POST', body: { when: 'linked', ...what } }));
  });
  const arrived = {};
  let isAway = true;
  let count = 0;
  // no answer takes 15 seconds. In the package for 2025.3 the rule waits for it, see below
  if (!OLD) w.pace = { run: 60, answer: (address, base) => (isAway && base.includes('prod-99') ? 15000 : 500) };
  w.channel = (message) => {
    if (isAway && message.url.includes('prod-99')) { count += 1; if (OLD) w.ahead += 15000; return { lost: true }; }
    const [id] = message.isProbe ? [] : /[A-Z]\w*-\d+/.exec(show(message.body));
    if (id) arrived[id] = (arrived[id] || []).concat(w.now());
    return null;
  };
  const links = [];
  const commented = new Map();
  const minute = () => { work(w, 1); links.filter(({ issue }) => issue.made.length && !commented.has(issue)).forEach(({ issue, at }) => commented.set(issue, Math.round((w.now() - at) / MINUTE))); };
  for (let n = 0; n < 7; n++) {
    projects.forEach((project, i) => { const issue = w.addIssue(project.key + '-' + (100 + n), 'x', { project }); says(w, issue, [SHOP]); links.push({ issue, at: w.now(), isOwn: i < 12 }); });
    // before that each of them has found out for itself that nobody answers
    if (n === 1) count = 0;
    for (let m = 0; m < 10; m++) minute();
  }
  const waits = links.filter(({ isOwn }) => !isOwn).slice(8).map(({ issue, at }) => (arrived[issue.id] ? Math.round((arrived[issue.id][0] - at) / MINUTE) : 'never'));
  const comments = links.slice(32).map(({ issue }) => commented.get(issue) || 'never');
  is([waits.filter((minutes) => !(minutes <= 6)), comments.filter((minutes) => !(minutes <= 6))], [[], []], show({ waits, comments, count }));
  is(count <= 75, true, count + ' requests in an hour');
  isAway = false;
  // all workflows together get 24 cards in five minutes, and more than 80 wait
  for (let m = 0; m < 30; m++) minute();
  is([links.filter(({ issue }) => !arrived[issue.id]).length, links.filter(({ issue }) => (arrived[issue.id] || []).length > 1).length], [0, 0], 'and when it answers again, all of them arrive, each once');
});

test('nobody answers for the Teams workflows of twelve projects, and somebody repairs one of them: it gets its messages, whichever it is', (w) => {
  Object.assign(w.settings, channels);
  const projects = together(w, 16, () => 1).map(([{ project }]) => project);
  projects.slice(0, 12).forEach((project, n) => { project.settings = { teamsAddress: TEAMS.replace(/workflows\/\w+/, 'workflows/own' + n + 'x') }; });
  projects.forEach((project) => w.request(project, 'backend/project/rules', { method: 'POST', body: { when: 'linked', do: 'teams' } }));
  const began = w.now();
  // the last one after an hour, and the first one after two
  const repairs = { own11x: 60, own0x: 120 };
  const isAway = (url) => { const [own] = /own\d+x/.exec(url) || []; return !!own && !(w.now() - began > repairs[own] * MINUTE); };
  w.pace = { run: 60, answer: (path, base) => (isAway(base + path) ? 15000 : 500) };
  const [linkedAt, waits, twice] = [{}, {}, []];
  let count = 0;
  w.channel = (message) => {
    // the package for 2025.3 waits for the answer
    if (OLD) w.ahead += isAway(message.url) ? 15000 : 500;
    if (isAway(message.url)) { count += 1; return { lost: true }; }
    const id = message.isProbe ? '' : /[A-Z]\w*-\d+/.exec(show(message.body))[0];
    if (waits[id]) twice.push(id);
    const project = projects.findIndex(({ key }) => id.startsWith(key + '-'));
    if (id) waits[id] = Math.max(1, Math.round((w.now() - Math.max(linkedAt[id], began + (repairs['own' + project + 'x'] || 0) * MINUTE)) / MINUTE));
    return null;
  };
  for (let n = 0; n < 15; n++) {
    projects.forEach((project) => { const issue = w.addIssue(project.key + '-' + (100 + n), 'x', { project }); linkedAt[issue.id] = w.now(); says(w, issue, [SHOP]); });
    work(w, 10);
  }
  work(w, 20);
  const waitsOf = (n) => Object.keys(linkedAt).filter((id) => id.startsWith(projects[n].key + '-')).map((id) => waits[id] || 'never');
  const words = show({ first: waitsOf(0), last: waitsOf(11), others: waitsOf(12).concat(waitsOf(13), waitsOf(14), waitsOf(15)), count, stopped: w.stopped || 0 });
  is(waitsOf(0).concat(waitsOf(11)).filter((minutes) => !(minutes <= 18)), [], words);
  // at first each of the twelve has to find out for itself
  is([12, 13, 14, 15].map((n) => waitsOf(n).filter((minutes) => !(minutes <= 15)).length), [0, 0, 0, 0], words);
  is([twice, count <= 200, w.stopped || 0], [[], true, 0], words);
});

test('nobody answers for the Teams workflows of eight projects, and YouTrack drops an answer of the ninth: its next message need not wait for its turn', (w) => {
  // the package for 2025.3 waits for the answers, so YouTrack drops none
  if (OLD) return;
  Object.assign(w.settings, channels);
  const projects = together(w, 9, () => 1).map(([{ project }]) => project);
  projects.forEach((project, n) => {
    project.settings = { teamsAddress: TEAMS.replace(/workflows\/\w+/, 'workflows/own' + n + 'x') };
    w.request(project, 'backend/project/rules', { method: 'POST', body: { when: 'linked', do: 'teams' } });
  });
  const isAway = (url) => /own\d+x/.test(url) && !url.includes('own8x');
  w.pace = { run: 60, answer: (path, base) => (isAway(base + path) ? 15000 : 500) };
  const arrived = {};
  w.channel = (message) => {
    if (isAway(message.url)) return { lost: true };
    if (!message.isProbe) arrived[/[A-Z]\w*-\d+/.exec(show(message.body))[0]] = w.now();
    return null;
  };
  const link = (n) => projects.map((project) => { const issue = w.addIssue(project.key + '-' + n, 'x', { project }); says(w, issue, [SHOP]); return issue.id; })[8];
  link(100);
  work(w, 40);
  let isDropped = false;
  const second = link(101);
  w.drops = (call) => call === 'onMessageAnswer' && !isDropped && !!arrived[second] && (isDropped = true);
  work(w, 10);
  const linkedAt = w.now();
  const waits = [102, 103].map((n) => { const id = link(n); work(w, 10); return Math.round((arrived[id] - linkedAt) / MINUTE); });
  is([isDropped, waits[0] <= 4, waits[1] <= 14], [true, true, true], show(waits));
});

test('the question whether a service is there again has no secret and no words, and is a message as long as the service answers', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'linked', do: 'slack', channel: '#design' });
  rule(w, { when: 'linked', do: 'teams' });
  says(w, w.addIssue('A-1', 'x'), [SHOP]);
  w.minutes(3);
  is([w.messages.length, w.probes.length], [2, 0]);
  w.channel = () => ({ lost: true });
  says(w, w.addIssue('A-2', 'x'), [SHOP]);
  w.minutes(20);
  const [slack, teams] = ['slack.com', 'logic.azure.com'].map((host) => w.probes.filter((one) => one.url.includes(host)));
  is([w.messages.length, slack.length > 2, teams.length > 2], [4, true, true], 'one message to each of them finds out that nobody is there');
  is(show([slack[0], teams[0]]).match(/xoxb|SIG|sig|Bearer|Authorization|design|A-2/g), null, 'no secret');
  is([slack[0].url, slack[0].method, slack[0].body, teams[0].url, teams[0].body, Object.keys(teams[0].query)],
    [w.messages[0].url, 'POST', {}, w.messages[1].url, {}, Object.keys(w.messages[1].query).filter((name) => name !== 'sig')], 'the address of a message');
  w.channel = null;
  w.minutes(8);
  is([w.messages.length, problems(w)], [6, ['', '']]);
  const asked = w.probes.length;
  says(w, w.addIssue('A-3', 'x'), [SHOP]);
  w.minutes(3);
  is([w.messages.length, w.probes.length - asked], [8, 0], 'and then it is not asked again');
});

test('a service is asked less often the longer it does not answer', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'linked', do: 'slack', channel: '#design' });
  says(w, w.addIssue('A-1', 'x'), [SHOP]);
  w.channel = () => ({ lost: true });
  const counts = [10, 50, 60, 60].map((minutes) => { const before = w.probes.length; w.minutes(minutes); return w.probes.length - before; });
  is([counts[0] >= 4, counts[1] <= 15, counts.slice(2).every((count) => count >= 9 && count <= 13)], [true, true, true], show(counts));
});

test('Slack is there, but takes no message: it is asked less and less often', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'linked', do: 'slack', channel: '#design' });
  w.channel = (message) => (message.isProbe ? null : { lost: true });
  for (let n = 0; n < 100; n++) says(w, w.addIssue('A-' + n, 'x'), [SHOP]);
  w.minutes(3 * 60);
  const before = w.messages.length + w.probes.length;
  w.minutes(60);
  const count = w.messages.length + w.probes.length - before;
  is([count >= 10, count <= 30], [true, true], count + ' requests in the fourth hour');
});

test('after a day without an answer the app gives up what is older than a day, and new messages wait', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'linked', do: 'slack', channel: '#design' });
  w.channel = () => ({ lost: true });
  const [old, fresh] = [w.addIssue('A-1', 'x'), w.addIssue('A-2', 'x')];
  says(w, old, [SHOP]);
  says(w, w.addIssue('A-3', 'x'), [SHOP]);
  w.minutes(23 * 60);
  says(w, fresh, [SHOP]);
  is([w.messages.length, w.designs(old).events.length], [1, 1], 'before');
  w.minutes(2 * 60);
  is([w.messages.length, w.designs(old).events.length, w.designs(fresh).events.length, problems(w)], [1, 0, 1, ['noAnswer']], 'after a day');
  w.channel = null;
  w.minutes(10);
  is([w.messages.slice(1).map((message) => /A-\d/.exec(message.body.text)[0]), w.designs(fresh).events.length], [['A-2'], 0], 'back again');
});

test('a message with something new still waits after a day without an answer, although a part of it is older', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'linked', do: 'slack', channel: '#design' });
  w.channel = () => ({ lost: true });
  const issue = w.addIssue('A-1', 'x');
  says(w, issue, [SHOP + '?node-id=5-3']);
  w.minutes(23 * 60);
  says(w, issue, [SITE]);
  w.minutes(2 * 60);
  is([w.designs(issue).events.length > 0, problems(w)], [true, ['again']], 'after a day');
  w.channel = null;
  const before = w.messages.length;
  w.minutes(10);
  const arrived = w.messages.slice(before).filter((message) => show(message.body).includes('WebsiteKey')).length;
  is([arrived, w.designs(issue).events.length, problems(w)], [1, 0, ['']], 'back again');
});

test('a server that was off for days sends what waited, although Slack is not there in the first minutes', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'linked', do: 'slack', channel: '#design' });
  says(w, w.addIssue('A-1', 'x'), [SHOP]);
  w.ahead += 60 * 60 * MINUTE;
  w.channel = () => ({ lost: true });
  w.minutes(10);
  w.channel = null;
  w.minutes(5);
  is([w.messages.length, problems(w)], [2, ['']]);
});

test('a rule writes to the other service while the first one has not answered yet', (w) => {
  // the script waits there, and does not see what others do in the meantime
  if (OLD) return;
  Object.assign(w.settings, channels);
  rule(w, { when: 'linked', do: 'slack', channel: '#design' });
  const [{ id }] = rulesOf(w).rules;
  says(w, w.addIssue('A-1', 'x'), [SHOP]);
  w.channel = (message) => {
    if (!message.url.includes('slack.com')) return null;
    w.interrupt(() => rule(w, { id, when: 'linked', do: 'teams' }));
    return { code: 200, body: { ok: false, error: 'invalid_auth' } };
  };
  w.minutes(30);
  is([w.messages.map((message) => message.url.includes('slack.com')), problems(w)], [[true, false], ['']]);
});

test('a message that a service has refused is not forgotten because the next one arrives', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'linked', do: 'slack', channel: '#design' });
  w.channel = () => ({ code: 200, body: { ok: false, error: 'not_in_channel' } });
  says(w, w.addIssue('A-1', 'x'), [SHOP]);
  w.minutes(2);
  w.channel = null;
  says(w, w.addIssue('A-2', 'x'), [SHOP]);
  w.minutes(2);
  const [{ issue, problem, failed }] = Object.values(rulesOf(w).log);
  is([issue, problem, failed && [failed.issue, failed.problem]], ['A-2', '', ['A-1', 'slackChannel']]);
});

test('project admins see that a service does not answer', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'linked', do: 'slack', channel: '#design' });
  const silent = () => Object.values(rulesOf(w).silent).map((since) => (since ? Math.round((w.now() - since) / MINUTE) : 0));
  is(silent(), [0, 0]);
  says(w, w.addIssue('A-1', 'x'), [SHOP]);
  w.channel = () => ({ lost: true });
  w.minutes(31);
  is([silent()[0] >= 29, silent()[1]], [true, 0]);
  w.channel = null;
  w.minutes(8);
  is(silent(), [0, 0], 'it is there again');
});

test('a service did not answer some time ago, and nobody has asked it since then: nobody says that it is away', (w) => {
  const issue = linked(w);
  w.ahead += 10 * MINUTE;
  const service = { since: w.now() - 90 * MINUTE, until: w.now() - 30 * MINUTE };
  w.app.extensionProperties.fdServices = JSON.stringify({ slack: service, figma: service });
  is([Object.values(rulesOf(w).silent), opened(w, issue).split(' ')[0]], [[0, 0], 'meta']);
});

test('more messages than Slack takes at once all arrive, and each once', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'linked', do: 'slack', channel: '#design' });
  // one message a second, and five at once after a rest
  let [room, last, refusals] = [5, 0, 0];
  const arrived = [];
  w.channel = (message) => {
    w.ahead += 200;
    const now = w.now();
    room = Math.min(5, room + (now - last) / 1000);
    last = now;
    if (room < 1) { refusals += 1; return refusals % 2 ? { code: 429, body: { ok: false, error: 'ratelimited' }, headers: [{ name: 'Retry-After', value: '3' }] } : { code: 200, body: { ok: false, error: 'rate_limited' } }; }
    room -= 1;
    arrived.push(/A-\d+/.exec(message.body.text)[0]);
    return { code: 200, body: { ok: true } };
  };
  const issues = Array.from({ length: 60 }, (_, n) => { const issue = w.addIssue('A-' + n, 'x'); says(w, issue, [SHOP]); return issue; });
  w.minutes(40);
  is([arrived.length, new Set(arrived).size, refusals > 0, problems(w)], [60, 60, true, ['']]);
  is(issues.filter((issue) => w.designs(issue).events.length).length, 0);
  // the channel has no room for hours, and Slack says that in two ways
  [{ code: 429, body: '' }, { code: 200, body: { ok: false, error: 'rate_limited' } }].forEach((full, n) => {
    w.channel = () => full;
    says(w, w.addIssue('C-' + n, 'x'), [SHOP]);
    w.minutes(8 * 60);
    w.channel = null;
    w.messages.length = 0;
    w.minutes(11);
    is(w.messages.map((message) => /C-\d/.exec(message.body.text)[0]), ['C-' + n], show(full));
  });
  // and nobody waits for ever
  w.channel = () => ({ code: 429, body: '' });
  says(w, w.addIssue('B-1', 'x'), [SHOP]);
  w.minutes(36 * 60);
  is([problems(w), w.issues.filter((issue) => w.designs(issue).events.length).length], [['noAnswer'], 0]);
});

[60, 90, 120].forEach((gap) => test(`the rules act also when the scheduled rule begins every ${gap} seconds`, (w) => {
  rule(w, { when: 'linked', do: 'comment' });
  rule(w, { when: 'linked', do: 'field', field: 'State', value: 'Fixed' });
  w.refuses = (one) => (one.id === 'B-1' && one.fields.State && one.fields.State.name === 'Fixed' ? 'Fixed needs an estimation' : '');
  const issues = ['A-1', 'A-2', 'B-1'].map((id, n) => { w.ahead += 25000 * n; const issue = w.addIssue(id, 'x'); says(w, issue, [SHOP]); return issue; });
  for (let n = 0; n < 16; n++) { w.ahead += (gap - 60) * 1000; w.minutes(1); }
  is(issues.map((issue) => [issue.made.length, (issue.fields.State || { name: '' }).name]), [[1, 'Fixed'], [1, 'Fixed'], [1, '']]);
}));

[{ code: 429, body: '' }, { code: 200, body: { ok: false, error: 'ratelimited' } }].forEach((full) => test('nobody needs a refused message anymore, and the log says that it is given up: ' + show(full), (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'linked', do: 'slack', channel: '#design' });
  w.channel = () => full;
  const issue = linked(w);
  w.minutes(3);
  is(problems(w), ['again']);
  post(w, issue, 'unlink', { id: w.designs(issue).items[0].id });
  w.minutes(3);
  is([problems(w), (w.warnings || []).filter((text) => text.includes('gave up a message about A-1')).length], [['noAnswer'], 1]);
}));

test('a message about an issue that somebody has deleted is not promised for ever', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'linked', do: 'slack', channel: '#design' });
  w.channel = () => ({ code: 429, body: '' });
  const issue = linked(w);
  w.minutes(3);
  is(problems(w), ['again']);
  w.minutes(8 * 60);
  is(problems(w), ['again'], 'a busy service is tried for a day');
  w.remove(issue);
  is(problems(w), ['away']);
  w.channel = null;
  says(w, w.addIssue('A-2', 'x'), [SHOP]);
  w.minutes(3);
  const [{ problem, failed }] = Object.values(w.request(w.project, 'backend/project/rules').log);
  is([problem, failed && failed.issue, failed && failed.problem], ['', issue.id, 'away']);
});

test('a message that may have arrived is sent once more, and not again and again', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'linked', do: 'slack', channel: '#design' });
  says(w, w.addIssue('A-1', 'x'), [SHOP]);
  w.channel = (message) => { if (!message.isProbe) throw new Error('Read timed out'); };
  w.minutes(24 * 60);
  is([w.messages.length, problems(w)], [2, ['noAnswer']]);
});

test('no secret gets into the log', (w) => {
  Object.assign(w.settings, channels);
  w.channel = (message) => { throw new Error('Request timeout has expired [url=' + message.url + '?' + new URLSearchParams(message.query) + ', request_timeout=15000 ms]'); };
  is(refused(() => w.request(w.project, 'backend/project/rules/test', { method: 'POST', body: { do: 'teams' } })), 502);
  rule(w, { when: 'linked', do: 'teams' });
  says(w, w.addIssue('A-1', 'x'), [SHOP]);
  w.minutes(5);
  const log = show(w.warnings);
  is([w.warnings.length > 1, ['a-B_c', 'xoxb-test', 'good-token'].filter((secret) => log.includes(secret))], [true, []]);
});

test('a summary leaves Figma within half an hour, whatever Figma limits, and also from resolved issues', (w) => {
  const [open, closed] = [w.addIssue('A-1', 'Merger with ACME'), w.addIssue('A-2', 'Reset leaks tokens')];
  post(w, open, 'link', { url: SHOP + '?node-id=5-3' });
  post(w, closed, 'link', { url: SITE + '?node-id=1-2' });
  closed.isResolved = true;
  w.figma.own[KEY] = 5 * 24 * 3600;
  checksFor(w, 1);
  [open, closed].forEach((issue) => { issue.permittedGroup = { name: 'Board' }; });
  checksFor(w, 0.5);
  is(names(w), ['[A-1]', '[A-2]']);
  w.settings.backlinks = false;
  checksFor(w, 0.5);
  is(w.figma.dev, [], 'the setting is off');
});

test('an entry that Figma does not change now is not sent at every run', (w) => {
  const issue = w.addIssue('A-1', 'Merger with ACME');
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  const normal = w.figma.request;
  let puts = 0;
  w.figma.request = (method, ...more) => { if (method !== 'PUT') return normal(method, ...more); puts += 1; return { code: 503, body: { status: 503 } }; };
  issue.permittedGroup = { name: 'Board' };
  checksFor(w, 6);
  is(puts > 5 && puts < 14, true, puts + ' attempts in six hours');
  w.figma.request = normal;
  checksFor(w, 1);
  is(names(w), ['[A-1]']);
});

test('a token that may not write Dev resources does everything else, and project admins learn it', (w) => {
  const issue = linked(w);
  const removed = post(w, issue, 'link', { url: SHOP + '?node-id=5-4' }).id;
  const normal = w.figma.request;
  let refusals = 0;
  w.figma.request = (method, ...more) => {
    if (method === 'GET') return normal(method, ...more);
    refusals += 1;
    return { code: 403, body: { status: 403, err: 'Invalid scope(s): file_content:read. This endpoint requires the file_dev_resources:write scope' } };
  };
  post(w, issue, 'unlink', { id: removed });
  is([status(w).noEntries, w.request(issue, 'backend/designs').left, w.designs(issue).problem], [true, 1, null]);
  const other = w.addIssue('A-2', 'New');
  says(w, other, [SITE + '?node-id=1-2']);
  issue.summary = 'Pay with a saved card';
  frameOf(w).devStatus = READY;
  checksFor(w, 24);
  is([w.designs(issue).items[0].status, w.designs(other).items[0].title, names(w).length], ['ready', 'Home, desktop', 2]);
  is(refusals < 60, true, refusals + ' refused requests in a day');
  const runs = Array.from({ length: 10 }, () => w.tick()).filter((query) => query !== NOTHING_DUE).length;
  is(runs === 4 || runs === 5, true, 'and the scheduled rule has nothing to do between its checks: ' + runs);
  // a better token helps at once when somebody clicks Sync, and otherwise within an hour
  w.figma.request = normal;
  post(w, issue, 'refresh', { force: true });
  is([status(w).noEntries, names(w).includes('[A-1] Pay with a saved card')], [false, true]);
  checksFor(w, 1);
  is([names(w).sort(), w.designs(issue).left], [['[A-1] Pay with a saved card', '[A-2] New'], []]);
});

test('an entry is not forgotten while the account of the app cannot open the file', (w) => {
  const issue = linked(w);
  const normal = w.figma.request;
  // Figma says "not found" about files that the account cannot open
  const close = () => { w.figma.request = (method, path, ...more) => (path.includes(KEY) ? { code: 404, body: { status: 404, err: 'Not found' } } : normal(method, path, ...more)); };
  close();
  post(w, issue, 'unlink', { id: KEY + '/5:3' });
  checksFor(w, 24);
  is([w.figma.dev.length, w.designs(issue).left.length, w.request(issue, 'backend/designs').left], [1, 1, 0], 'nothing that somebody could do about it');
  is(w.figma.log.filter((c) => c.path.includes('dev_resources')).length < 12, true, 'and nobody asks all the time');
  w.figma.request = normal;
  checksFor(w, 7);
  is([w.figma.dev.length, w.designs(issue).left.length, issue.extensionProperties.fdLinked], [0, 0, 'no']);
  // an entry that a person has deleted in Figma is no reason to wait
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  w.figma.dev = [];
  post(w, issue, 'unlink', { id: KEY + '/5:3' });
  is(w.designs(issue).left, []);
  // a file that is gone for ever
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  close();
  post(w, issue, 'unlink', { id: KEY + '/5:3' });
  checksFor(w, 31 * 24);
  is(w.designs(issue).left, []);
});

test('somebody who removes a design while its Dev resource is made leaves nothing in Figma', (w) => {
  const removed = (id, path) => {
    const issue = w.addIssue(id, 'Merger with ACME');
    const normal = w.figma.request;
    w.figma.request = (method, address, ...more) => {
      if (address.startsWith(path) && method === (path.includes('dev') ? 'POST' : 'GET')) {
        w.figma.request = normal;
        w.interrupt(() => w.request(issue, 'backend/designs/unlink', { method: 'POST', body: { id: KEY + '/5:3' } }));
      }
      return normal(address === path ? method : method, address, ...more);
    };
    post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
    checksFor(w, 1);
    return [w.designs(issue).items.length, w.designs(issue).left.length, w.figma.dev.length, issue.extensionProperties.fdLinked];
  };
  is(removed('A-1', '/v1/dev_resources'), [0, 0, 0, 'no'], 'at that moment');
  is(removed('A-2', '/v1/images/'), [0, 0, 0, 'no'], 'one step before');
});

test('two checks of a design at the same moment make one entry in Figma', (w) => {
  // the package for 2025.3 waits for every answer, so there one check stands still while the other runs
  const issue = w.addIssue('A-1', 'Pay');
  says(w, issue, [SHOP + '?node-id=5-3']);
  if (OLD) {
    w.meanwhile = () => w.tick();
    post(w, issue, 'refresh', {});
  } else {
    const start = (run) => { const { flush } = w; w.flush = () => {}; run(); w.flush = flush; return w.steps.splice(0); };
    let chains = [start(() => w.request(issue, 'backend/designs/refresh', { method: 'POST', body: {} })), start(() => w.tick())];
    for (let n = 0; n < 12; n++) chains = chains.map((chain) => { w.steps = chain; if (chain.length) chain.shift()(); return w.steps; });
    w.steps = [];
  }
  is(names(w), ['[A-1] Pay']);
  checksFor(w, 1);
  is([names(w), w.figma.dev.map((d) => d.id)], [['[A-1] Pay'], [w.designs(issue).items[0].dev]]);
});

test('a deleted issue leaves nothing in Figma', (w) => {
  const [issue, other, last] = ['A-1', 'A-2', 'A-3'].map((id) => { const one = w.addIssue(id, 'Merger ' + id); post(w, one, 'link', { url: SHOP + '?node-id=5-3' }); post(w, one, 'link', { url: SITE + '?node-id=1-2' }); return one; });
  is(w.figma.dev.length, 6);
  w.remove(issue);
  is(names(w).filter((name) => name.includes('A-1')).length, 2, 'YouTrack does not wait for Figma');
  w.figma.offline = true;
  checksFor(w, 0.5);
  w.figma.offline = false;
  checksFor(w, 1);
  is([names(w).filter((name) => name.includes('A-1')), w.figma.dev.length], [[], 4]);
  // two at once, and the last ones with designs
  w.addIssue('A-9', 'without designs');
  [other, last].forEach((one) => w.remove(one));
  checksFor(w, 1);
  is(w.figma.dev, []);
  w.figma.log.length = 0;
  checksFor(w, 1);
  is(w.figma.log, [], 'and then there is nothing left to do');
});

test('an issue that is deleted while its Dev resource is made leaves nothing in Figma', (w) => {
  w.addIssue('A-9', 'another one');
  const issue = w.addIssue('A-1', 'Merger with ACME');
  says(w, issue, [SHOP + '?node-id=5-3']);
  const normal = w.figma.request;
  w.figma.request = (method, path, ...more) => {
    if (method !== 'POST') return normal(method, path, ...more);
    w.figma.request = normal;
    w.interrupt(() => w.remove(issue));
    return normal(method, path, ...more);
  };
  w.tick();
  checksFor(w, 1);
  is([w.figma.log.some((c) => c.method === 'POST'), w.figma.dev], [true, []]);
});

test('a rule that is refused costs another one nothing', (w) => {
  for (let minute = 1; minute < 10; minute++) {
    const issue = w.addIssue('A-' + minute, 'x');
    if (minute === 1) {
      rule(w, { when: 'ready', do: 'comment' });
      rule(w, { when: 'linked', do: 'field', field: 'State', value: 'Fixed' });
      w.refuses = (one) => (one.fields.State && one.fields.State.name === 'Fixed' ? 'Fixed needs an estimation' : '');
    }
    frameOf(w).devStatus = undefined;
    post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
    w.minutes(minute);
    frameOf(w).devStatus = READY;
    // somebody opens the issue
    post(w, issue, 'refresh', { force: true });
    w.minutes(25);
    is([issue.made.length, w.designs(issue).events.length, fieldOf(issue)], [1, 0, 'Ready for dev'], 'minute ' + minute);
  }
  is(problems(w), ['', 'refused']);
});

test('what is lost for one design is not counted for the next', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'linked', do: 'slack', channel: '#design' });
  for (let minute = 1; minute < 9; minute++) {
    const issue = w.addIssue('A-' + minute, 'x');
    w.channel = () => ({ lost: true });
    post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
    w.minutes(minute);
    post(w, issue, 'unlink', { id: KEY + '/5:3' });
    w.channel = null;
    w.minutes(60);
    const before = w.messages.length;
    post(w, issue, 'link', { url: SITE });
    w.minutes(20);
    is(w.messages.length - before, 1, 'minute ' + minute);
  }
});

test('more events than there is room for stop nothing', (w) => {
  Object.assign(w.settings, channels);
  ['linked', 'ready', 'completed', 'changed', 'changedReady'].forEach((when) => rule(w, { when, do: 'slack', channel: '#x' }));
  w.channel = () => ({ lost: true });
  const issue = w.addIssue('A-1', 'x');
  const frames = Array.from({ length: 30 }, (_, n) => ({ id: '30:' + n, name: 'F' + n, type: 'FRAME', absoluteBoundingBox: FIVE(), lastModified: new Date(w.now() - 1e8).toISOString() }));
  file(w).pages[0].children.push(...frames);
  post(w, issue, 'link', { designs: frames.map((one) => ({ url: SHOP + '?node-id=' + one.id.replace(':', '-') })), source: 'figma' });
  ['READY_FOR_DEV', 'READY_FOR_DEV', 'COMPLETED', 'READY_FOR_DEV'].forEach((type, n) => {
    frames.forEach((one) => Object.assign(one, { devStatus: { type }, lastModified: new Date(w.now() + n * 1000).toISOString() }));
    file(w).version = String(100 + n);
    w.ahead += 6 * MINUTE;
    w.tick();
  });
  is(w.designs(issue).events.length <= 200, true);
  w.minutes(5);
  is(issue.extensionProperties.fdFigma.length + issue.extensionProperties.fdDesigns.length < 200000, true);
});

test('people whose workflow protects the field can link and remove designs, too', (w) => {
  w.refuses = (issue) => (fieldOf(issue) ? 'Only leads change the design status' : '');
  const issue = w.addIssue('A-1', 'x');
  const answer = post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  is([answer.status, answer.error_description, w.designs(issue).items.length], [400, 'Only leads change the design status', 0], 'nothing is stored');
  is(post(w, issue, 'link', { url: SHOP + '?node-id=5-3', later: true }).items.length, 1, 'the panel sends it again');
  w.refuses = null;
  w.minutes(1);
  is(fieldOf(issue), 'Linked', 'the automation may do it');
  w.refuses = (one) => (!fieldOf(one) ? 'Only leads change the design status' : '');
  is(post(w, issue, 'unlink', { id: KEY + '/5:3' }).status, 400);
  is(post(w, issue, 'unlink', { id: KEY + '/5:3', later: true }).items, []);
  w.refuses = null;
  w.minutes(1);
  is(fieldOf(issue), '');
});

test('a comment with a link is saved, whatever a workflow says about the field', (w) => {
  w.refuses = (issue) => (fieldOf(issue) ? 'Only leads change the design status' : '');
  const issue = w.addIssue('A-1', 'x');
  is(refused(() => says(w, issue, [SHOP])), 'allowed');
  w.minutes(20);
  is([linkedTo(w, issue), fieldOf(issue), w.designs(issue).events], [['K'], '', []]);
});

test('values and words that people keep in a field of the same name stay', (w) => {
  w.values.splice(0, 3, 'Draft', 'In review', 'Approved');
  const [panel, text] = ['A-1', 'A-2'].map((id) => w.addIssue(id, 'x', { fields: { 'Design status': { name: 'In review' } } }));
  post(w, panel, 'link', { url: SHOP + '?node-id=5-3' });
  says(w, text, [SITE]);
  w.minutes(2);
  inFigma(w, panel, 'READY_FOR_DEV');
  w.minutes(2);
  is([panel, text].map(fieldOf), ['In review', 'In review']);
  post(w, panel, 'unlink', { id: KEY + '/5:3' });
  is(fieldOf(panel), 'In review', 'after the design was removed');
  const find = w.project.findFieldByName;
  w.project.findFieldByName = (name) => (name === 'Design status' ? { name, typeName: 'string' } : find(name));
  const words = w.addIssue('A-3', 'x', { fields: { 'Design status': 'Anna waits for the photos' } });
  post(w, words, 'link', { url: SHOP + '?node-id=5-3' });
  w.minutes(2);
  is(words.fields['Design status'], 'Anna waits for the photos');
});

test('another design with the same status leaves what people chose in the field', (w) => {
  const issue = linked(w);
  issue.fields['Design status'] = { name: 'Completed' };
  says(w, issue, [SITE]);
  w.minutes(2);
  post(w, issue, 'link', { url: SHOP + '?node-id=1-1' });
  post(w, issue, 'unlink', { id: 'WebsiteKey00000000000002' });
  is(fieldOf(issue), 'Completed');
  issue.fields['Design status'] = null;
  w.ahead += 5 * MINUTE;
  post(w, issue, 'refresh', { force: true });
  is(fieldOf(issue), 'Linked', 'the Sync button fills an empty field');
});

test('large projects are fast enough', (w) => {
  const links = Array.from({ length: 30 }, (_, n) => w.core.parseUrl(SHOP + '?node-id=' + (n + 1) + '-1'));
  for (let n = 0; n < 700; n++) {
    const issue = w.addIssue('L-' + n, 'Summary of an issue');
    w.keep(issue, { ...w.designs(issue), items: links.map((link) => ({ ...link, added: 1, addedBy: 'x', source: 'panel', title: 'Payment', file: 'Shop app', type: 'FRAME', status: '', at: 5, by: 'Ayse', thumb: 'https://x.example/12345678-1234-1234-1234-123456789012',
      thumbAt: w.now(), checked: w.now(), nodeAt: w.now(), w: 100, dev: '', err: '' })) });
    issue.extensionProperties.fdLinked = 'yes';
  }
  const timed = (run) => { const began = performance.now(); run(); return performance.now() - began < 5000 ? 'fast' : Math.round(performance.now() - began) + ' ms'; };
  is([timed(() => w.request(w.project, 'backend/project/designs')), timed(() => w.tick())], ['fast', 'fast']);
});

// ------------------------------------------------------------------ second review

const merger = (w) => names(w).filter((name) => /Merger/.test(name));

const steps = (w) => { const thrown = []; while (w.steps.length) { try { w.steps.shift()(); } catch (e) { thrown.push(e.message); } } return thrown; };
test('the token is removed while Figma is asked for a new design', (w) => {
  const issue = w.addIssue('A-1', 'Pay');
  if (OLD) return;
  w.request(issue, 'backend/designs/link', { method: 'POST', body: { url: SHOP + '?node-id=5-3' } });
  w.settings.figmaToken = null;
  is(steps(w), [], 'an async function must not throw,');
  is(w.request(issue, 'backend/designs').busy, 0);
});

test('without "Show the issue in Figma" nothing asks for Dev resources', (w) => {
  w.settings.backlinks = false;
  const issue = w.addIssue('A-1', 'Pay');
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  post(w, issue, 'link', { url: SITE });
  w.ahead += 10 * MINUTE; w.tick();
  post(w, issue, 'refresh', { force: true });
  w.request(issue, 'backend/designs/frames', { query: { id: 'WebsiteKey00000000000002' } });
  post(w, issue, 'unlink', { id: 'WebsiteKey00000000000002' });
  w.ahead += 10 * MINUTE; w.tick(); w.minutes(2);
  is(calls(w, 'dev_resources'), 0);
});

test('a typographic sign directly after a link to a frame', (w) => {
  editor(w);
  const signs = { '\u2019e bak\u0131n': 'K/5:3', '\u201d': 'K/5:3', '\u2026': 'K/5:3', '\u3002': 'K/5:3', '\u00bb': 'K/5:3', '\u2013': 'K/5:3', '\uff0c': 'K/5:3', ',': 'K/5:3', "'e bak\u0131n": 'K/5:3' };
  const got = {};
  Object.keys(signs).forEach((sign, i) => {
    const issue = w.addIssue('A-' + i, 'x');
    says(w, issue, ['see ' + SHOP + '?node-id=5-3' + sign]);
    got[sign] = linkedTo(w, issue).join();
  });
  is(got, signs);
});

test('what a reader sees then', (w) => {
  editor(w);
  const issue = w.addIssue('A-1', 'x');
  says(w, issue, [SHOP + '?node-id=5-3\u2019e bak\u0131n']);
  checksFor(w, 1);
  stranger(w);
  const { id } = w.designs(issue).items[0];
  is(w.request(issue, 'backend/designs/frames', { query: { id } }).frames.map((f) => f.name), ['Payment']);
});

test('the same address in the panel', (w) => {
  const issue = w.addIssue('A-1', 'x');
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3\u2019e bak\u0131n' });
  is(linkedTo(w, issue), ['K/5:3']);
});

test('signs that end a line inside a quote', (w) => {
  editor(w);
  ['\u2028', '\u2029', '\r'].forEach((sign, i) => {
    const issue = w.addIssue('A-' + i, 'x', { trusted: false });
    w.changed(issue, { comments: w.comment('> Is this right?' + sign + SHOP + '\n\nI will ask.') });
    is(linkedTo(w, issue), [], escape(sign));
  });
});

const BRANCH = 'BranchKey0000000000009';
test('a branch is gone and the issue becomes restricted', (w) => {
  w.figma.files[BRANCH] = file(w);
  const issue = w.addIssue('A-1', 'Merger with ACME');
  post(w, issue, 'link', { url: 'https://www.figma.com/design/' + KEY + '/branch/' + BRANCH + '/S?node-id=5-3' });
  is([names(w), w.figma.dev[0].file_key === KEY], [['[A-1] Merger with ACME'], true]);
  delete w.figma.files[BRANCH];
  checksFor(w, 1);
  is(w.designs(issue).items[0].err, 'notFound');
  issue.permittedGroup = { name: 'Board' };
  checksFor(w, 24);
  is(names(w), ['[A-1]']);
});

test('not found on changing an entry while the account has no access', (w) => {
  const issue = w.addIssue('A-1', 'Merger with ACME', { isResolved: true });
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  checksFor(w, 1);
  const normal = w.figma.request;
  w.figma.request = (method, path, query, ...more) => (path.includes(KEY) ? { code: 404, body: { status: 404, err: 'Not found' } }
    : method === 'PUT' ? { code: 200, body: { links_updated: [], errors: [{ id: 'x', error: 'Dev resource not found' }] } } : normal(method, path, query, ...more));
  issue.permittedGroup = { name: 'Board' };
  checksFor(w, 3);
  w.figma.request = normal;
  checksFor(w, 48);
  is(merger(w), []);
});

test('the same with a 404 for the whole request', (w) => {
  const issue = w.addIssue('A-1', 'Merger with ACME', { isResolved: true });
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  checksFor(w, 1);
  const normal = w.figma.request;
  w.figma.request = (method, path, query, ...more) => (path.includes(KEY) || method === 'PUT' ? { code: 404, body: { status: 404, err: 'Not found' } } : normal(method, path, query, ...more));
  issue.permittedGroup = { name: 'Board' };
  checksFor(w, 3);
  w.figma.request = normal;
  checksFor(w, 48);
  is(merger(w), []);
});

// Figma makes the entry, but the app does not learn it: there is no answer, or a proxy sends a page of its own
['no answer', 'a page'].forEach((kind) => {
  test('an entry that the app does not know of leaves Figma with its design, ' + kind, (w) => {
    const issue = w.addIssue('A-1', 'Merger with ACME');
    w.addIssue('Z-1', 'another one');
    const id = KEY + '/5:3';
    const unlink = () => w.request(issue, 'backend/designs/unlink', { method: 'POST', body: { id } });
    const normal = w.figma.request;
    /** Links the design. meanwhile: what somebody does while Figma makes the entry. */
    const link = (meanwhile) => {
      w.figma.request = (method, ...more) => {
        const answer = normal(method, ...more);
        if (method !== 'POST') return answer;
        w.figma.request = normal;
        is(names(w), ['[' + issue.id + '] Merger with ACME']);
        if (meanwhile) w.interrupt(meanwhile);
        if (kind === 'a page') return { code: 502, body: '<html>Bad gateway</html>' };
        throw new Error('Read timed out');
      };
      post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
    };
    const gone = (what) => { checksFor(w, 1); is([names(w), w.designs(issue).left], [[], []], what); };
    link();
    post(w, issue, 'unlink', { id });
    gone('removed');
    link(unlink);
    gone('removed at that moment');
    link();
    w.settings.backlinks = false;
    gone('the setting is off');
    w.settings.backlinks = true;
    unlink();
    link();
    move(issue, 'WEB-7');
    checksFor(w, 1);
    is(names(w), ['[WEB-7] Merger with ACME'], 'the issue has another address');
    w.remove(issue);
    checksFor(w, 1);
    is(names(w), [], 'the issue is deleted');
  });
});

test('an entry that Figma has not made comes later', (w) => {
  const issue = w.addIssue('A-1', 'Pay');
  const normal = w.figma.request;
  let posts = 0;
  w.figma.request = (method, ...more) => { if (method === 'POST' && ++posts === 1) throw new Error('Read timed out'); return normal(method, ...more); };
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  checksFor(w, 1);
  is([names(w), posts, w.designs(issue).items[0].dev === w.figma.dev[0].id], [['[A-1] Pay'], 2, true]);
});

test('deleted issues with the same frame leave nothing in Figma, also when the app does not know the IDs of their entries', (w) => {
  const [a, b, c] = ['A-1', 'A-2', 'A-3'].map((id) => { const one = w.addIssue(id, 'Merger ' + id); says(w, one, [SHOP + '?node-id=5-3']); return one; });
  // from an earlier installation
  w.figma.dev = [a, b, c].map((one, i) => old('d' + i, '[' + one.id + '] Merger ' + one.id, one));
  w.addIssue('Z-1', 'another one');
  [a, b].forEach((one) => w.remove(one));
  checksFor(w, 1);
  is(names(w), ['[A-3] Merger A-3']);
  w.remove(c);
  checksFor(w, 1);
  is(names(w), [], 'also the one that is deleted later');
});

/** Somebody deletes an issue with 30 designs that all have an entry in Figma. */
function deleteWithEntries(w, id) {
  const issue = w.addIssue(id, 'Merger');
  const store = w.designs(issue);
  for (let n = 0; n < 30; n++) {
    const link = w.core.parseUrl(SITE + '?node-id=' + id.slice(2) + '-' + n);
    const item = w.core.add(store, link, { source: 'panel', now: w.now() });
    Object.assign(item, { checked: w.now(), nodeAt: w.now(), title: 'x', dev: id + '-' + n, devFor: issue.url + ' [' + id + '] Merger' });
    w.figma.dev.push({ id: item.dev, name: '[' + id + '] Merger', url: issue.url, file_key: 'WebsiteKey00000000000002', node_id: link.node });
  }
  w.keep(issue, store);
  issue.extensionProperties.fdLinked = 'yes';
  w.remove(issue);
}

test('the entries of many deleted issues all go, and the list of them stays small', (w) => {
  w.addIssue('Z-1', 'another one');
  for (let n = 0; n < 26; n++) deleteWithEntries(w, 'A-' + (100 + n));
  const list = w.project.extensionProperties.fdLeft;
  is([w.figma.dev.length, JSON.parse(list).list.length, list.includes('Merger'), list.length < 780 * 130], [780, 780, false, true]);
  checksFor(w, 24);
  is(w.figma.dev, []);
});

test('an editor repairs an address of a stranger', (w) => {
  editor(w);
  const good = SHOP + '?node-id=5-3';
  const wrong = ['\n', ' ', '\u200b', '\u00ad', '**'].map((sign) => SHOP.replace('ShopAppKey', 'ShopApp' + sign + 'Key') + '?node-id=5-3');
  is(wrong.map((before, i) => {
    const issue = w.addIssue('A-' + i, 'x', { trusted: false, description: before });
    w.changed(issue, { changed: ['description'], old: { description: before }, description: good });
    return linkedTo(w, issue).join();
  }), wrong.map(() => ''));
});

test('one file whose entries Figma refuses with the word token', (w) => {
  const bad = w.addIssue('A-1', 'x');
  post(w, bad, 'link', { url: SITE + '?node-id=1-2' });
  const issue = w.addIssue('A-2', 'Merger with ACME');
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  is(names(w).length, 2);
  const normal = w.figma.request;
  // the owner of this file does not allow tokens anymore
  w.figma.request = (method, path, ...more) => (path.includes('WebsiteKey') ? { code: 403, body: { status: 403, err: 'This file does not allow access tokens' } } : normal(method, path, ...more));
  post(w, bad, 'unlink', { id: 'WebsiteKey00000000000002/1:2' });
  issue.permittedGroup = { name: 'Board' };
  const seen = [];
  for (let n = 0; n < 6; n++) { checksFor(w, 4); seen.push(names(w).filter((name) => /Merger/.test(name)).length); }
  is(seen, [0, 0, 0, 0, 0, 0]);
});

test('YouTrack may find the issues in another order each time', (w) => {
  const issues = Array.from({ length: 6 }, (_, n) => {
    const issue = w.addIssue('A-' + n, 'x');
    post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
    return issue;
  });
  for (let run = 0; run < 4; run++) {
    w.ahead += 10 * MINUTE;
    const before = calls(w, '/meta');
    w.tick();
    is(calls(w, '/meta') - before, 1, 'run ' + run);
  }
  is(issues.length, 6);
});

test('people who look at one issue again and again do not keep the rule from the others', (w) => {
  const [mine, other] = [1, 2].map((n) => {
    const issue = w.addIssue('A-' + n, 'x');
    post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
    return issue;
  });
  frameOf(w).name = 'Payment v2';
  file(w).version = '11';
  for (let n = 0; n < 4; n++) {
    w.ahead += 3 * MINUTE;
    post(w, mine, 'refresh', { force: true });
    w.tick();
  }
  is([mine, other].map((issue) => w.designs(issue).items[0].title), ['Payment v2', 'Payment v2']);
});

test('the issue that cleans up after deleted ones comes first itself', (w) => {
  const issue = w.addIssue('A-1', 'Merger with ACME');
  post(w, issue, 'link', { url: SHOP + '?node-id=5-4' });
  for (let n = 0; n < 10; n++) deleteWithEntries(w, 'B-' + (100 + n));
  issue.permittedGroup = { name: 'Board' };
  checksFor(w, 0.5);
  is(names(w).filter((name) => name.includes('A-1')), ['[A-1]']);
});

[false, true].forEach((isShut) => {
  test('files do not wait until all entries of deleted issues are gone' + (isShut ? ', nor when the account cannot open the file of these entries' : ''), (w) => {
    const issue = w.addIssue('A-1', 'Pay');
    post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
    checksFor(w, 0.5);
    for (let n = 0; n < 16; n++) deleteWithEntries(w, 'B-' + (100 + n));
    const normal = w.figma.request;
    if (isShut) w.figma.request = (method, path, ...more) => (path.includes('WebsiteKey') ? { code: 404, body: { status: 404, err: 'Not found' } } : normal(method, path, ...more));
    frameOf(w).devStatus = READY;
    let minutes = 0;
    while (w.designs(issue).items[0].status !== 'ready' && minutes < 600) { checksFor(w, 1 / 12); minutes += 5; }
    is(minutes <= 10, true, minutes + ' minutes until the new status is in YouTrack');
    w.figma.request = normal;
    checksFor(w, isShut ? 16 : 8);
    is(names(w), ['[A-1] Pay'], 'and all of them go');
  });
});

test('an issue remembers more than 30 entries that have to go', (w) => {
  const site = 'WebsiteKey00000000000002';
  const issue = w.addIssue('A-1', 'Merger with ACME');
  const { children } = file(w, site).pages[0];
  for (let n = 1; n <= 30; n++) children.push({ ...children[0], id: '77:' + n, name: 'Frame ' + n });
  for (let n = 1; n <= 30; n++) says(w, issue, [SITE + '?node-id=77-' + n]);
  checksFor(w, 6);
  is(names(w).length, 30);
  const normal = w.figma.request;
  w.figma.request = (method, path, ...more) => (path.includes(site) ? { code: 404, body: { status: 404, err: 'Not found' } } : normal(method, path, ...more));
  w.designs(issue).items.forEach((item) => post(w, issue, 'unlink', { id: item.id }));
  // a design of another file comes and goes
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  post(w, issue, 'unlink', { id: KEY + '/5:3' });
  w.figma.request = normal;
  checksFor(w, 24);
  is(names(w), []);
});

test('Figma says something else after a lost answer, and nothing goes round and round', (w) => {
  const issue = w.addIssue('A-1', 'Merger with ACME');
  const normal = w.figma.request;
  let posts = 0;
  w.figma.request = (method, ...more) => {
    if (method !== 'POST') return normal(method, ...more);
    posts += 1;
    if (posts === 1) throw new Error('Read timed out');
    return { code: 200, body: { links_created: [], errors: [{ error: 'Node does not exist' }] } };
  };
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  checksFor(w, 48);
  is([posts, w.designs(issue).items[0].dev], [2, 'other']);
});

test('the issue is deleted while its entry is made, and the answer is lost', (w) => {
  w.addIssue('A-9', 'another one');
  const issue = w.addIssue('A-1', 'Merger with ACME');
  says(w, issue, [SHOP + '?node-id=5-3']);
  const normal = w.figma.request;
  w.figma.request = (method, ...more) => {
    const answer = normal(method, ...more);
    if (method !== 'POST') return answer;
    w.figma.request = normal;
    w.interrupt(() => w.remove(issue));
    throw new Error('Read timed out');
  };
  w.tick();
  checksFor(w, 24);
  is([w.figma.log.some((c) => c.method === 'POST'), names(w)], [true, []]);
});

test('an issue with many entries that have to go still gets its news', (w) => {
  const site = 'WebsiteKey00000000000002';
  const issue = w.addIssue('A-1', 'Pay');
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  checksFor(w, 0.5);
  const store = w.designs(issue);
  store.left = Array.from({ length: 150 }, (_, n) => ({ main: site, node: '9:' + n, dev: 'old' + n, devFor: '', at: w.now(), wait: 0 }));
  w.keep(issue, store);
  store.left.forEach((entry) => w.figma.dev.push({ id: entry.dev, name: '[A-1] Pay', url: issue.url, file_key: site, node_id: entry.node }));
  frameOf(w).devStatus = READY;
  let minutes = 0;
  while (w.designs(issue).items[0].status !== 'ready' && minutes < 600) { checksFor(w, 1 / 12); minutes += 5; }
  is(minutes <= 10, true, minutes + ' minutes until the new status is in YouTrack');
  checksFor(w, 4);
  is(names(w), ['[A-1] Pay'], 'and all of them go');
});

test('a rule with the word "Design" hides no links that people write after "Design:"', (w) => {
  rule(w, { when: 'ready', do: 'comment', text: 'Design' });
  const issue = w.addIssue('A-1', 'x');
  w.changed(issue, { comments: w.comment('Design: ' + SHOP + '?node-id=5-3') });
  is(linkedTo(w, issue), ['K/5:3']);
});

// 6,000 issues with one design each. looks: how many of them somebody has asked for their visibility
function manyIssues(w, count) {
  let looks = 0;
  const link = w.core.parseUrl(SHOP + '?node-id=5-3');
  for (let n = 0; n < count; n++) {
    const issue = w.addIssue('M-' + n, 'x');
    issue.isVisibleTo = () => { looks += 1; return true; };
    issue.extensionProperties.fdDesigns = show({ v: 2, items: [{ ...link, added: 1, addedBy: 'x', source: 'panel' }], gone: [], events: [], pulls: [] });
    issue.extensionProperties.fdLinked = 'yes';
  }
  return { looks: () => looks };
}

test('the lists look at no more issues than they show', (w) => {
  const many = manyIssues(w, 1200);
  const answer = w.request(w.project, 'backend/project/designs');
  is([answer.rows.length, answer.more, many.looks()], [500, true, 501]);
  const linked_ = w.request(null, 'editor/file', { query: { key: KEY } });
  is([linked_.issues.length, linked_.more, many.looks()], [1000, true, 501 + 1001]);
});

test('only what a person may do is offered to them, and nothing is asked for that YouTrack refuses', (w) => {
  const issue = w.addIssue('A-1', 'x');
  post(w, issue, 'link', { url: SHOP });
  const may = () => { const a = w.request(issue, 'backend/designs'); return [a.canEdit, a.canComment, a.canNote, w.request(w.project, 'backend/project/designs').admin]; };
  is(may(), [true, true, true, true]);
  w.permissions = ['READ_ISSUE', 'UPDATE_PROFILE'];
  is(may(), [false, false, true, false]);
});

// ------------------------------------------------------------------ notes, order, comments, second account

test('several links at once: what is new, what was there, and what does not fit', (w) => {
  const issue = w.addIssue('A-1', 'x');
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  const many = (from, count) => Array.from({ length: count }, (_, n) => ({ url: SHOP + '?node-id=' + (from + n) + '-9' }));
  const a = post(w, issue, 'link', { designs: [{ url: SHOP + '?node-id=5-3' }, { url: SHOP + '?node-id=5-4' }, { url: 'no link' }, { url: SITE }] });
  is([a.added, a.already, a.full, a.known, a.items.length], [2, ['ShopAppKey0000000000001/5:3'], 0, false, 3]);
  const b = post(w, issue, 'link', { designs: many(100, 29) });
  is([b.added, b.full, b.items.length], [27, 2, 30], 'an issue has room for 30');
  is(post(w, issue, 'link', { designs: many(200, 3) }).error, 'full');
  is(w.designs(issue).items.every((item) => item.source === 'panel' && !item.given), true);
});

test('a note about a design', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const { id } = post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  post(w, issue, 'link', { url: SITE });
  const before = w.figma.log.length;
  const note = (text) => post(w, issue, 'edit', { id, note: text }).items.map((item) => item.note);
  is(note('  Only the\nheader \u202ecounts  '), ['Only the header counts', undefined], 'one line, without signs that turn the text around');
  is(note('x'.repeat(500))[0].length, 200);
  is(note('Version for tablets')[0], 'Version for tablets');
  is(w.figma.log.length, before, 'Figma has nothing to do with it');
  inFigma(w, issue, 'READY_FOR_DEV', -9000);
  w.tick();
  const row = w.request(w.project, 'backend/project/designs').rows.find((one) => one.item.id === id);
  is([row.item.note, row.item.status], ['Version for tablets', 'ready'], 'it survives a check, and All designs shows it');
  is(note(''), [undefined, undefined], 'an empty note is none');
  is('note' in JSON.parse(issue.extensionProperties.fdDesigns).items[0], false);
  is([post(w, issue, 'edit', { id: 'x', note: 'y' }).error, post(w, issue, 'edit', { id }).items.length], ['gone', 2]);
});

test('people choose which design the issue shows first', (w) => {
  const issue = w.addIssue('A-1', 'x');
  ['?node-id=5-3', '?node-id=5-4', '?node-id=7-1'].forEach((part) => post(w, issue, 'link', { url: SHOP + part }));
  const order = () => w.request(issue, 'backend/designs').items.map((item) => item.node);
  post(w, issue, 'edit', { id: KEY + '/7:1', first: true });
  is(order(), ['7:1', '5:3', '5:4']);
  w.age(issue, 60);
  w.tick();
  post(w, issue, 'refresh', { force: true });
  is(order(), ['7:1', '5:3', '5:4'], 'checks leave it alone');
});

test('how somebody looks at designs stays in their profile', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const look = (as) => w.request(issue, 'backend/designs', { as }).look;
  is(look(), { size: 'small', fit: 'all' });
  is(post(w, issue, 'look', { size: 'large', fit: 'huge', x: 1 }).look, { size: 'large', fit: 'all' });
  is(post(w, issue, 'look', { fit: 'width' }).look, { size: 'large', fit: 'width' });
  is([look(), look('jonas')], [{ size: 'large', fit: 'width' }, { size: 'small', fit: 'all' }], 'and of nobody else');
  w.people.nora.extensionProperties.fdView = '["broken"';
  is(look(), { size: 'small', fit: 'all' });
});

const remarksOf = (w, issue, id, node) => get(w, issue, 'remarks', { id, node: node || '' });

test('open comments and annotations of a frame, with their places', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const { id } = post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  const stored_ = stored(issue);
  const a = remarksOf(w, issue, id);
  is(a.threads.map((one) => [one.id, one.by, one.text, one.x, one.y, one.layer, one.replies.map((reply) => reply.by + ': ' + reply.text)]), [
    ['903', 'Maya Patel', 'The button needs more contrast.\nSee the guidelines.', 0.5, 0.9313, '', []],
    ['901', 'Jonas Weber', 'Can we show the last four digits?', 0.5, 0.2607, 'Card list', ['Ayşe Demir: Yes, they are part of the answer.']]], 'the latest first, without resolved ones and other frames');
  is(a.notes, [{ node: '5:31', layer: 'Pay button', text: 'Disabled until a card is chosen', values: [{ type: 'height', value: '52' }, { type: 'fills', value: '#3366FF' }], x: 0.0615, y: 0.9005 }]);
  is([a.problems, a.more, stored(issue) === stored_], [{}, 0, true], 'nothing is stored');
  // a linked layer: Figma pins comments to the frame around it
  const button = post(w, issue, 'link', { url: SHOP + '?node-id=5-31' }).id;
  const b = remarksOf(w, issue, button);
  is([b.threads.map((one) => [one.id, one.x, one.y]), b.notes.map((one) => [one.x, one.y])], [[['903', 0.5, 0.5]], [[0, 0]]], 'only what is over the layer');
});

test('comments and annotations stay within what is linked', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const { id } = post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  is([remarksOf(w, issue, id, '5:4').error, remarksOf(w, issue, id, '9:1').error, remarksOf(w, issue, SITE).error], ['forbidden', 'forbidden', 'gone']);
  const section = post(w, issue, 'link', { url: SHOP + '?node-id=7-1' }).id;
  is([remarksOf(w, issue, section, '7:2').threads, remarksOf(w, issue, section, '5:3').error], [[], 'forbidden']);
  const whole = post(w, issue, 'link', { url: SHOP }).id;
  is([remarksOf(w, issue, whole, '5:4').threads.length, remarksOf(w, issue, whole).threads.length], [1, 0], 'a file shows its frames one by one');
  w.permissions = ['READ_ISSUE', 'UPDATE_PROFILE'];
  is(refused(() => w.request(issue, 'backend/designs/remarks', { query: { id } })), 403, 'names and words of colleagues are for people who work on the issue');
});

test('one of comments and annotations is enough', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const { id } = post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  w.figma.noComments = true;
  const a = remarksOf(w, issue, id);
  is([a.threads, a.notes.length, a.problems], [[], 1, { threads: { code: 'scope', until: 0 } }], 'a token without the scope');
  w.figma.noComments = false;
  w.figma.broken = { path: '/v1/files/' + KEY + '/', code: 500, body: { err: 'x' } };
  is(remarksOf(w, issue, id).problems.threads.code, 'figma');
  w.figma.broken = { path: '/v1/files/' + KEY, code: 500, body: { err: 'x' } };
  is(Object.keys(remarksOf(w, issue, id).problems), ['notes', 'threads']);
  // without the layers nobody knows the places, only what is pinned to the frame itself
  const normal = w.figma.request;
  w.figma.broken = null;
  w.figma.request = (method, path, query, ...more) => (path === '/v1/files/' + KEY && query.depth === undefined ? { code: 500, body: { err: 'too large' } } : normal(method, path, query, ...more));
  const b = remarksOf(w, issue, id);
  is([b.threads.map((one) => [one.id, one.x]), b.problems.notes.code], [[['903', undefined]], 'figma']);
  is(w.project.extensionProperties.fdPause || 0, 0, 'who only looks pauses nothing');
});

test('whatever Figma says about comments and layers, the answer is clean', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const { id } = post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  const pin = { node_id: '5:3', node_offset: { x: 1, y: 1 } };
  file(w).comments = [null, 5, {}, { id: 1, client_meta: null }, { id: '2', client_meta: { x: 5, y: 5 }, message: 'on the canvas' }, { id: '3"><b>', client_meta: pin, message: { a: 1 }, user: null, created_at: 'x' },
    { id: '4', client_meta: pin, message: 'a\u0000b\u202e' + 'y'.repeat(9000), user: { handle: 'n'.repeat(900) }, created_at: '2026-12-01T10:00:00Z' },
    { id: '5', client_meta: { node_id: '5:3' }, message: 'no place' }, { id: '6', client_meta: { node_id: '5:3', node_offset: { x: 9999, y: 1 } }, message: 'beside the frame' },
    { id: '7', client_meta: { node_id: '__proto__' }, message: 'x' }, { id: '8', client_meta: { node_id: 'constructor' }, message: 'x' }];
  frameOf(w).children = [null, 7, { id: '5:40', name: 'Hidden', visible: false, annotations: [{ label: 'secret' }] }, { id: '5:41', name: 'Plain', annotations: [null, {}, { label: ' ' }, { label: 'No box', properties: [{ type: '__proto__' }, { type: 'toString' }, null, { type: 'opacity' }] }], opacity: 0.456 }];
  const a = remarksOf(w, issue, id);
  is(a.threads.map((one) => [one.id, one.by.length, one.text.length, one.x === undefined]), [['4', 200, 2000, false], ['3', 0, 0, false], ['5', 0, 8, true], ['6', 0, 16, true]]);
  is(a.notes, [{ node: '5:41', layer: 'Plain', text: 'No box', values: [{ type: 'opacity', value: '0.46' }] }]);
  file(w).comments = Array.from({ length: 150 }, (_, n) => ({ id: String(n), client_meta: pin, message: 'm' + n, created_at: '2026-12-01T10:00:00Z' }));
  is([remarksOf(w, issue, id).threads.length, remarksOf(w, issue, id).more], [100, 50]);
});

/** A file that only the second account can open. */
function ofAgency(w) {
  const pages = [{ id: '0:1', name: 'Page', type: 'CANVAS', children: [{ id: '1:1', name: 'Logo', type: 'FRAME', absoluteBoundingBox: { x: 0, y: 0, width: 400, height: 300 } }] }];
  Object.assign(w.figma.files.PrivateKey00000000000003, { second: true, version: '1', touched: '2026-12-01T10:00:00Z', by: 'Lena', hue: 1, pages });
  w.settings.figmaToken2 = { secret: 'second-token' };
}

test('files of a second Figma account', (w) => {
  ofAgency(w);
  const issue = w.addIssue('A-1', 'Logo');
  const { id } = post(w, issue, 'link', { url: PRIVATE + '?node-id=1-1' });
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  const names_ = () => w.request(issue, 'backend/designs').items.map((item) => [item.title, item.err]);
  is([names_(), names(w)], [[['Logo', ''], ['Payment', '']], ['[A-1] Logo', '[A-1] Logo']], 'names, and the entries in both files');
  is([!!pictures(w, issue, { id, nodes: ['1:1'], scale: '2' }).images['1:1'], remarksOf(w, issue, id).problems], [true, {}], 'the viewer');
  // it remembers which account can open the file
  w.age(issue, 60);
  const before = w.figma.log.length;
  w.tick();
  is(w.figma.log.slice(before).filter((c) => c.path.includes('PrivateKey') && c.path.endsWith('/meta')).length, 1, 'one request is enough the next time');
  is(status(w).second, { account: 'Agency Bot', plan: false, error: '', reason: '', until: 0 });
  issue.summary = 'Sign';
  w.age(issue, 60);
  w.tick();
  is(names(w).sort(), ['[A-1] Sign', '[A-1] Sign']);
  post(w, issue, 'unlink', { id });
  is(names(w).length, 1, 'its entry goes with the same account');
});

test('trouble with the second account stops nobody else', (w) => {
  ofAgency(w);
  const issue = w.addIssue('A-1', 'x');
  const { id } = post(w, issue, 'link', { url: PRIVATE + '?node-id=1-1' });
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  // the token of the second account has expired
  w.settings.figmaToken2 = { secret: 'old' };
  Object.assign(frameOf(w), { name: 'Pay', lastModified: new Date(w.now() + 1e6).toISOString() });
  file(w).version = '11';
  w.age(issue, 60);
  w.tick();
  const shown = () => w.request(issue, 'backend/designs').items.map((item) => [item.title, item.err]);
  is([shown(), status(w).second.error, status(w).error], [[['Logo', ''], ['Pay', '']], 'token', '']);
  is(JSON.parse(w.project.extensionProperties.fdDown || '{}'), {}, 'entries of the first account go on');
  // an administrator removes it: nobody can open the file anymore, and nothing breaks
  w.settings.figmaToken2 = null;
  w.age(issue, 200);
  w.tick();
  is([shown()[0][1], pictures(w, issue, { id, nodes: ['1:1'], scale: '2' }).error, status(w).second], ['forbidden', 'forbidden', null]);
  post(w, issue, 'unlink', { id });
  w.tick();
  is(w.designs(issue).items.length, 1);
});

test('with two accounts the better reason counts', (w) => {
  w.settings.figmaToken2 = { secret: 'second-token' };
  const issue = w.addIssue('A-1', 'x');
  const why = (url) => post(w, issue, 'link', { url }).items.pop().err;
  is([why(PRIVATE), why('https://www.figma.com/design/NoSuchFileKey0000000009/x')], ['forbidden', 'notFound']);
  // the file is public for the first account now
  Object.assign(w.figma.files.PrivateKey00000000000003, { denied: false, version: '1', touched: '2026-12-01T10:00:00Z', hue: 1 });
  post(w, issue, 'refresh', { force: true });
  is(w.designs(issue).items[0].err, '');
});

test('a prepared address of a design in the whole window says nothing of its own', ({ core }) => {
  const view = (text) => core.readViewer('view=' + encodeURIComponent(text) + '&design=x');
  // signs that look like spaces, one that turns the direction of the text, and a very long text
  is(['Your\u2800session\u2800has\u2800ended-1', 'Sign\u3164in\u3164again-1', 'a\u115fb\u1160c\uffa0d-1', 'SHOP\u202e-42', 'x'.repeat(200) + '-1', 'x'.repeat(900) + '-1'].map(view),
    [null, null, null, null, null, null]);
  const real = ['SHOP-42', 'shop_2-7', '\u00dcR\u00dcN-12345678', 'x'.repeat(58) + '-12345'];
  is(real.map((id) => view(id).issue), real, 'and no ID becomes the one of another issue');
});

test('the address of a design in the whole window', ({ core }) => {
  const url = core.viewerUrl('https://company.com/youtrack', 'SHOP-42', 'I5:3;7:2/proto');
  is(url, 'https://company.com/youtrack/app/design-links/link-design?app_view=SHOP-42&app_design=I5%3A3%3B7%3A2%2Fproto');
  is(core.readViewer('view=SHOP-42&design=I5%3A3%3B7%3A2%2Fproto'), { issue: 'SHOP-42', design: 'I5:3;7:2/proto' });
  is(['', 'url=x', 'view=', 'view=../users', 'view=SHOP'].map(core.readViewer), [null, null, null, null, null]);
});

test('a frame with a name that nobody can see', (w) => {
  // people give frames such names to hide them on the canvas. Where a link needs words, the name of the file is better than nothing
  frameOf(w).name = '\u2800\u3164';
  const issue = w.addIssue('A-1', 'x');
  const [item] = post(w, issue, 'link', { url: SHOP + '?node-id=5-3' }).items;
  is([item.title, w.core.title(item)], ['', 'Shop app']);
  is(new URL(w.core.newIssueUrl('https://a.com', '', [{ url: SHOP, title: '\u2800' }]).url).searchParams.get('summary'), 'Figma');
});

test('a link to a branch of a file', (w) => {
  const branch = 'https://www.figma.com/design/ShopAppKey0000000000001/branch/BranchKey0000000000009/Shop?node-id=5-3';
  w.figma.files.BranchKey0000000000009 = { ...file(w), name: 'New checkout', pages: JSON.parse(JSON.stringify(file(w).pages)) };
  w.figma.files.BranchKey0000000000009.pages[0].children[0].name = 'Payment, new';
  const issue = w.addIssue('A-1', 'x');
  const { id } = post(w, issue, 'link', { url: branch });
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  const { items } = w.request(issue, 'backend/designs');
  is(items.map((item) => [item.title, w.core.isBranch(item), !!item.thumb, w.core.inspectUrl(item).includes('/branch/'), w.core.prototypeUrl(item) === '']),
    [['Payment, new', true, true, true, true], ['Payment', false, true, false, false]]);
  is(Object.keys(pictures(w, issue, { id, nodes: ['5:3'], scale: '2' }).images), ['5:3']);
  is(w.figma.dev.map((d) => d.file_key), ['ShopAppKey0000000000001'], 'Figma keeps Dev resources of a branch in the main file');
});

// ------------------------------------------------------------------ third review: rules that are refused, wait or change

test('a change that a workflow refuses in hundreds of issues comes to an end', (w) => {
  const issues = Array.from({ length: 300 }, (_, n) => { const issue = w.addIssue('D-' + n, 'x'); says(w, issue, [SHOP + '?node-id=5-3']); return issue; });
  const open = w.addIssue('A-1', 'x');
  says(w, open, [SHOP + '?node-id=5-3']);
  rule(w, { when: 'ready', do: 'comment' });
  work(w, 30);
  issues.forEach((issue) => { issue.isResolved = true; });
  w.refuses = (issue) => (issue.isResolved && fieldOf(issue) !== 'Linked' ? 'Resolved issues are locked' : '');
  frameOf(w).devStatus = READY;
  work(w, 90);
  const tries = (w.warnings || []).length;
  work(w, 30);
  const late = w.addIssue('A-2', 'x');
  says(w, late, [SITE]);
  w.minutes(3);
  is([issues.filter((one) => w.designs(one).events.length).length, issues.filter((one) => one.made.length !== 1).length, (w.warnings || []).length - tries, fieldOf(late)],
    [0, 0, 0, 'Linked'], 'issues that still wait, issues without their one comment, refused runs in the last half hour, another issue after three minutes');
});

/** Somebody works on the frame Payment for some hours. */
const drawing = (w, hours) => work(w, hours * 60, () => { frameOf(w).lastModified = new Date(w.now()).toISOString(); file(w).version += '1'; });

test('people get no more comments and e-mails about changes because Slack is away', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'changed', do: 'comment' });
  rule(w, { when: 'changed', do: 'email', to: '' });
  rule(w, { when: 'changed', do: 'slack', channel: '#a' });
  const issue = linked(w);
  work(w, 40);
  w.channel = () => ({ lost: true });
  drawing(w, 8);
  is([issue.made.length <= 4, w.mails.length <= 4], [true, true], issue.made.length + ' comments, ' + w.mails.length + ' e-mails in eight hours');
});

test('a design of many issues brings each of them as many comments and messages as one', (w) => {
  Object.assign(w.settings, channels);
  const issues = Array.from({ length: 60 }, (_, n) => { const issue = w.addIssue('A-' + n, 'x'); says(w, issue, [SHOP + '?node-id=5-3']); return issue; });
  rule(w, { when: 'changed', do: 'comment' });
  rule(w, { when: 'changed', do: 'slack', channel: '#a' });
  work(w, 40);
  drawing(w, 5);
  const count = {};
  issues.forEach((issue) => { const n = issue.made.length + ' comments, ' + w.messages.filter((message) => message.body.text.includes('/issue/' + issue.id + '|')).length + ' messages'; count[n] = (count[n] || 0) + 1; });
  is(count, { '2 comments, 2 messages': 60 });
});

test('a design that is linked a minute later takes no message away', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'linked', only: { field: 'State', value: 'Submitted' }, do: 'slack', channel: '#design' });
  rule(w, { when: 'linked', do: 'field', field: 'State', value: 'Open' });
  const issue = linked(w, { fields: { State: { name: 'Submitted' } } });
  w.minutes(1);
  post(w, issue, 'link', { url: SITE });
  w.minutes(20);
  is([issue.fields.State.name, w.messages.map((message) => message.body.text.includes('Payment'))], ['Open', [true]]);
});

test('a refused rule changes nothing for the conditions of the others', (w) => {
  rule(w, { when: 'ready', do: 'field', field: 'State', value: 'Open' });
  rule(w, { when: 'ready', only: { field: 'State', value: 'Submitted' }, do: 'comment' });
  rule(w, { when: 'ready', do: 'field', field: 'Priority', value: 'Major' });
  const issue = linked(w, { fields: { State: { name: 'Submitted' } } });
  w.refuses = (one) => (one.fields.Priority ? 'Priority belongs to the leads' : '');
  w.minutes(2);
  inFigma(w, issue, 'READY_FOR_DEV');
  w.minutes(40);
  is([issue.fields.State.name, issue.made.length, problems(w)], ['Open', 1, ['', '', 'refused']]);
});

test('a rule that is switched off while its messages wait keeps nobody waiting', (w) => {
  Object.assign(w.settings, channels);
  ['#a', '#b'].forEach((channel) => rule(w, { when: 'linked', do: 'slack', channel }));
  rule(w, { when: 'linked', do: 'tag', tag: 'Design' });
  w.channel = () => ({ lost: true });
  for (let n = 0; n < 60; n++) says(w, w.addIssue('A-' + n, 'x'), [SHOP]);
  w.minutes(60);
  w.request(w.project, 'backend/project/rules/turn', { method: 'POST', body: { id: rulesOf(w).rules[0].id, on: false } });
  const waits = Array.from({ length: 12 }, (_, n) => {
    const issue = w.addIssue('B-' + n, 'x');
    says(w, issue, [SITE]);
    let minutes = 0;
    while (!tagsOf(issue).length && minutes < 60) { w.minutes(1); minutes += 1; }
    w.minutes(10);
    return minutes;
  });
  is(Math.max(...waits) <= 5, true, 'minutes until the tag was there: ' + waits);
});

test('what was refused before costs the next change nothing', (w) => {
  const wrong = [];
  let n = 0;
  [[1, 0], [2, 1], [4, 0], [5, 3], [8, 0], [9, 2], [12, 0], [13, 11]].forEach(([first, gap]) => {
    const issue = w.addIssue('A-' + (n += 1), 'x');
    if (n === 1) {
      rule(w, { when: 'ready', do: 'field', field: 'State', value: 'Fixed' });
      rule(w, { when: 'completed', do: 'comment' });
      w.refuses = (one) => (one.fields.State && one.fields.State.name === 'Fixed' ? 'Fixed needs an estimation' : '');
    }
    const mark = (type) => { frameOf(w).devStatus = type && { type }; post(w, issue, 'refresh', { force: true }); };
    frameOf(w).devStatus = undefined;
    post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
    w.minutes(1);
    mark('READY_FOR_DEV');
    w.minutes(first);
    if (gap) { mark(''); w.minutes(gap); }
    mark('COMPLETED');
    w.minutes(30);
    if (issue.made.length !== 1 || fieldOf(issue) !== 'Completed') wrong.push([first, gap, issue.made.length, fieldOf(issue)].join('/'));
    post(w, issue, 'unlink', { id: KEY + '/5:3' });
  });
  is(wrong, [], 'minutes, comments, field');
});

test('a locked issue that is opened again while the app still tries gets its status', (w) => {
  const wrong = [];
  [1, 3, 5, 7, 8, 9, 11, 13].forEach((minute) => {
    const issue = w.addIssue('A-' + minute, 'x');
    frameOf(w).devStatus = undefined;
    post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
    w.minutes(2);
    issue.isResolved = true;
    w.refuses = (one) => (one.isResolved && fieldOf(one) !== 'Linked' ? 'Resolved issues are locked' : '');
    frameOf(w).devStatus = READY;
    post(w, issue, 'refresh', { force: true });
    w.minutes(minute);
    issue.isResolved = false;
    work(w, 60);
    if (fieldOf(issue) !== 'Ready for dev') wrong.push(minute + ': ' + fieldOf(issue));
    post(w, issue, 'unlink', { id: KEY + '/5:3' });
  });
  is(wrong, [], 'opened again after minutes, field an hour later');
});

test('a locked issue that lost its last design does not show a status for ever', (w) => {
  const issue = linked(w);
  w.minutes(2);
  issue.isResolved = true;
  w.refuses = () => (issue.isResolved && fieldOf(issue) !== 'Linked' ? 'Resolved issues are locked' : '');
  post(w, issue, 'unlink', { id: KEY + '/5:3', later: true });
  work(w, 40);
  is(fieldOf(issue), 'Linked', 'locked');
  issue.isResolved = false;
  work(w, 120);
  is([fieldOf(issue), issue.extensionProperties.fdLinked], ['', 'no'], 'open again');
});

test('a message that may have arrived takes no attempts away from the next design', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'linked', do: 'slack', channel: '#design' });
  const lost = [];
  for (let minute = 5; minute < 15; minute++) {
    const issue = w.addIssue('A-' + minute, 'x');
    let slack = 'slow';
    const sent = [];
    w.channel = (message) => {
      if (message.body.text.includes('Website')) sent.push(slack);
      if (slack === 'slow') throw new Error('Read timed out');
      return slack === 'away' ? { lost: true } : null;
    };
    post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
    w.minutes(minute);
    // the next design, while nobody answers for two minutes
    slack = 'away';
    post(w, issue, 'link', { url: SITE });
    w.minutes(2);
    slack = 'there';
    w.minutes(60);
    if (!sent.includes('there')) lost.push(minute + ': ' + sent.length + ' attempts');
  }
  is(lost, [], 'minutes between the designs');
});

test('a channel that takes no more messages keeps no other one waiting', (w) => {
  Object.assign(w.settings, channels);
  ['#busy', '#free'].forEach((channel) => rule(w, { when: 'linked', do: 'slack', channel }));
  rule(w, { when: 'linked', do: 'teams' });
  const began = w.ahead;
  const got = {};
  w.channel = (message) => {
    const to = message.body.channel || 'teams';
    if (to === '#busy') return { code: 429, body: '', headers: [{ name: 'Retry-After', value: '30' }] };
    got[to] = got[to] || Math.round((w.ahead - began) / 60000);
    return null;
  };
  says(w, w.addIssue('A-1', 'x'), [SHOP]);
  w.minutes(3 * 60);
  is([got['#free'] <= 5, got.teams <= 5], [true, true], 'minutes until they came: ' + show(got));
});

test('a rule is deleted while a message is on its way', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'linked', do: 'tag', tag: 'Design' });
  linked(w);
  const [tag] = rulesOf(w).rules;
  rule(w, { when: 'linked', do: 'slack', channel: '#design' });
  w.minutes(1);
  w.messages.length = 0;
  w.project.extensionProperties.fdRuleLog = JSON.stringify({ [tag.id]: { at: w.now(), issue: 'A-1', problem: '' } });
  let isDone = false;
  w.channel = () => { if (!isDone) { isDone = true; w.interrupt(() => w.request(w.project, 'backend/project/rules/remove', { method: 'POST', body: { id: tag.id } })); } return null; };
  says(w, w.addIssue('A-2', 'x'), [SITE]);
  w.minutes(30);
  is([rulesOf(w).rules.length, w.messages.length, problems(w)], [1, 1, ['']]);
});

['field', 'value', 'list'].forEach((what) => test('a rule that asks for something that is gone says so: ' + what, (w) => {
  Object.assign(w.settings, channels);
  const only = { field: 'Priority', value: 'Major' };
  rule(w, { when: 'linked', only, do: 'comment' });
  rule(w, { when: 'linked', only, do: 'slack', channel: '#design' });
  // the issues lose their values, too
  if (what === 'field') w.fields = w.fields.filter((field) => field.name !== 'Priority');
  else w.fields = w.fields.map((field) => (field.name === 'Priority' ? { name: 'Priority', typeName: what === 'list' ? 'string' : 'enum[1]', values: field.values, findValueByName: what === 'list' ? undefined : () => null } : field));
  linked(w);
  w.minutes(5);
  is(problems(w), ['noField', 'noField']);
}));

test('a message about changes that waits for Slack does not take the later ones along when it is given up', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'changed', do: 'slack', channel: '#a' });
  linked(w);
  work(w, 40);
  let arrived = 0;
  const away = () => ({ lost: true });
  w.channel = away;
  // the first message goes out after two hours, and for the last time five hours later. Slack is there again soon after that
  drawing(w, 7 * 60);
  work(w, 20);
  w.channel = (message) => { if (!message.isProbe) arrived += 1; return null; };
  work(w, 5 * 60);
  is([arrived, problems(w)], [1, ['']]);
});

test('comments and e-mails to the reporter name the design, and nobody from Figma', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'linked', do: 'comment' });
  rule(w, { when: 'linked', do: 'email', to: '' });
  rule(w, { when: 'linked', do: 'email', to: 'Assignee' });
  rule(w, { when: 'linked', do: 'slack', channel: '#design' });
  const issue = w.addIssue('A-1', 'x', { fields: { Assignee: w.people.jonas } });
  post(w, issue, 'link', { url: SHOP });
  w.minutes(3);
  is(w.designs(issue).items[0].by, 'Ayşe Demir', 'Figma names her');
  is(issue.made, ['A Figma design was linked: [Shop app](' + SHOP + ')'], 'customers of a help desk read it, too');
  const names = (words) => words.includes('last change by Ayşe Demir');
  is([w.mails.map((mail) => [mail.to, names(mail.body)]), names(w.messages[0].body.text)], [[['ayse', false], ['jonas', true]], true], 'the reporter, a colleague, the channel');
});

test('an e-mail about a restricted issue has all of it, because only people who see the issue get it', (w) => {
  rule(w, { when: 'linked', do: 'email', to: 'Assignee' });
  const issue = w.addIssue('A-1', 'Merger with ACME', { permittedGroup: { name: 'Leads' }, fields: { Assignee: w.people.jonas } });
  post(w, issue, 'link', { url: SHOP });
  w.minutes(3);
  is(w.mails.map((mail) => [mail.to, ['A-1 Merger with ACME', 'Shop app', 'Ayşe Demir'].map((words) => mail.body.includes(words))]), [['jonas', [true, true, true]]]);
});

const kept = (entity, ...names) => names.map((name) => String(entity.extensionProperties[name])).join('\n');

/** What somebody does while Figma makes an entry, and whether the answer gets lost. */
function whileMade(w, meanwhile, isLost) {
  const normal = w.figma.request;
  w.figma.request = (method, ...more) => {
    const answer = normal(method, ...more);
    if (method !== 'POST') return answer;
    w.figma.request = normal;
    if (meanwhile) w.interrupt(meanwhile);
    if (isLost) throw new Error('Read timed out');
    return answer;
  };
}

test('the project keeps no summary of a deleted issue', (w) => {
  const [other, issue, second, third] = ['Other', 'Merger with ACME', 'Dismissal of J. Doe', 'Salary of Maya'].map((summary, n) => w.addIssue('A-' + n, summary));
  post(w, other, 'link', { url: SHOP });
  const all = [];
  const look = () => all.push(kept(w.project, 'fdLeft', 'fdLeftDone'));
  whileMade(w, null, true);
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  is(w.figma.dev.map((d) => d.name).sort(), ['[A-0] Other', '[A-1] Merger with ACME'], 'the entry is there, and the app does not know its ID');
  w.remove(issue);
  look();
  // deleted while the entry is made, with and without an answer
  [[second, true, '5-4'], [third, false, '7-1']].forEach(([one, isLost, node]) => {
    whileMade(w, () => w.remove(one), isLost);
    says(w, one, [SHOP + '?node-id=' + node]);
    w.ahead += 5 * MINUTE;
    w.tick();
    look();
  });
  for (let i = 0; i < 24; i++) { checksFor(w, 1 / 12); look(); }
  is(w.figma.dev.map((d) => d.name), ['[A-0] Other'], 'all three entries have left Figma');
  is([...new Set(all.join().match(/Merger|Dismissal|Salary/g) || [])], []);
});

test('nobody keeps who has linked a design', (w) => {
  const issue = w.addIssue('A-1', 'x');
  post(w, issue, 'link', { url: SHOP });
  says(w, issue, [SITE]);
  is(w.designs(issue).items.length, 2);
  is(kept(issue, 'fdDesigns', 'fdFigma', 'fdDone').includes('nora'), false);
});

test('a rule that sets a field which has no values anymore says so', (w) => {
  rule(w, { when: 'linked', do: 'field', field: 'Priority', value: 'Major' });
  w.fields = w.fields.map((field) => (field.name === 'Priority' ? { name: 'Priority', typeName: 'date', values: field.values } : field));
  linked(w);
  w.minutes(5);
  is(problems(w), ['noField']);
});

Object.entries({
  'has another status': (w, issue) => inFigma(w, issue, ''),
  'was removed': (w, issue) => post(w, issue, 'unlink', { id: KEY + '/5:3' }),
  'was removed, but not another one': (w, issue) => { post(w, issue, 'link', { url: SITE }); post(w, issue, 'unlink', { id: KEY + '/5:3' }); }
}).forEach(([what, act_]) => test('the log does not promise a message about a design that ' + what, (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'ready', do: 'slack', channel: '#design' });
  const issue = linked(w);
  w.minutes(1);
  w.channel = () => ({ lost: true });
  inFigma(w, issue, 'READY_FOR_DEV');
  w.minutes(2);
  is(problems(w), ['again']);
  act_(w, issue);
  w.minutes(60);
  is([w.messages.length, w.designs(issue).events.length, problems(w)], [1, 0, ['noAnswer']]);
}));

test('a rule that waits for another one does not undo what people have chosen since', (w) => {
  const wrong = [];
  rule(w, { when: 'ready', do: 'field', field: 'Priority', value: 'Major' });
  rule(w, { when: 'ready', only: { field: 'State', value: 'Submitted' }, do: 'field', field: 'State', value: 'Open' });
  w.refuses = (one) => (one.fields.Priority ? 'Priority belongs to the leads' : '');
  for (let minute = 1; minute < 15; minute++) {
    const issue = w.addIssue('A-' + minute, 'x', { fields: { State: { name: 'Submitted' } } });
    frameOf(w).devStatus = undefined;
    post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
    w.minutes(2);
    frameOf(w).devStatus = READY;
    post(w, issue, 'refresh', { force: true });
    w.minutes(minute);
    if (issue.fields.State.name !== 'Submitted') continue;
    issue.fields.State = { name: 'Fixed' };
    w.minutes(60);
    if (issue.fields.State.name !== 'Fixed') wrong.push(minute);
  }
  is(wrong, [], 'minutes after which the rule won:');
});

/** Issues in which a workflow refuses what a rule does. */
function refusedIssues(w, count) {
  rule(w, { when: 'linked', do: 'field', field: 'State', value: 'Fixed' });
  rule(w, { when: 'linked', do: 'tag', tag: 'Design' });
  w.refuses = (one) => (one.id.startsWith('B-') && one.fields.State ? 'Fixed needs an estimation' : '');
  return Array.from({ length: count }, (_, n) => { const issue = w.addIssue('B-' + n, 'x'); says(w, issue, [SHOP]); return issue; });
}
test('a change that a workflow refuses in hundreds of issues comes to an end', (w) => {
  const some = refusedIssues(w, 300);
  w.minutes(180);
  const issue = linked(w);
  w.minutes(3);
  is([some.filter((one) => w.designs(one).events.length).length, some.filter((one) => !tagsOf(one).length).length, (issue.fields.State || {}).name], [0, 0, 'Fixed'],
    'issues that still wait, issues without their tag, another issue after three minutes:');
});
test('hundreds of issues in which a rule is refused do not keep the others waiting', (w) => {
  refusedIssues(w, 300);
  // each of them has had one turn
  w.minutes(20);
  const waits = Array.from({ length: 5 }, (_, n) => {
    const issue = w.addIssue('A-' + n, 'x');
    says(w, issue, [SITE]);
    let minutes = 0;
    while (!issue.fields.State && minutes < 60) { w.minutes(1); minutes += 1; }
    return minutes;
  });
  is(Math.max(...waits) <= 3, true, 'minutes: ' + waits);
});

// ------------------------------------------------------------------ scheduled rules have one place for everything

/**
 * Several projects at work, as on YouTrack 2026.3: a function and an answer need some time, and what comes at the wrong moment is lost.
 * isApart: the issues of each project have higher numbers than those of the project before. YouTrack begins with the lowest ones.
 */
function together(w, count, issuesOf, isApart) {
  w.pace = { run: 60, answer: 500 };
  const projects = [w.project, ...Array.from({ length: count - 1 }, (_, n) => w.addProject('P' + n, 'Project ' + n))];
  return projects.map((project, n) => Array.from({ length: issuesOf(n) }, (_, i) => w.addIssue(project.key + '-' + ((isApart ? n * 100 : 0) + i + 1), 'x', { project })));
}
/** Each of these issues gets a file of its own. Returns their keys, for each project. */
function filled(w, all) {
  let count = 0;
  return all.map((issues) => issues.map((issue) => {
    const url = otherFile(w, count);
    count += 1;
    says(w, issue, [url + '1-1']);
    return /design\/(\w+)/.exec(url)[1];
  }));
}

test('the checks of many projects take turns, and hardly any answer is lost', (w) => {
  const all = together(w, 12, () => 3);
  all.forEach((issues, n) => issues.forEach((issue, i) => says(w, issue, [otherFile(w, n * 3 + i) + '1-1'])));
  const limitedAt = {};
  const normal = w.figma.request;
  w.figma.request = (method, path, ...more) => {
    if (isLimited(path)) { const minute = Math.floor(w.now() / MINUTE); limitedAt[minute] = (limitedAt[minute] || 0) + 1; }
    return normal(method, path, ...more);
  };
  work(w, 40);
  const items = () => all.flat().map((issue) => w.designs(issue).items[0]);
  is([items().filter((item) => !item.checked || !item.thumb).length, w.lost.length <= 5], [0, true], 'designs without a check or a picture, and lost functions: ' + w.lost.length);
  // Figma allows at least ten, and once everything is known the app needs less than half of them
  is([Math.max(...Object.values(limitedAt)) <= 10, Object.entries(limitedAt).filter(([, count], n) => n > 20 && count > 5).length], [true, 0], show(limitedAt));
  Object.keys(w.figma.files).filter((key) => key.startsWith('Other')).forEach((key) => { file(w, key).pages[0].children[0].devStatus = READY; });
  work(w, 25);
  is(items().filter((item) => item.status !== 'ready').length, 0, 'designs whose new status is not known after 25 minutes');
});

test('a check that YouTrack drops goes on a minute later', (w) => {
  const issue = linked(w);
  work(w, 10);
  // once each: the first step, and an answer
  ['beginCheck', 'onFigmaAnswer'].forEach((name, n) => {
    frameOf(w).devStatus = n ? undefined : READY;
    file(w).version += '1';
    let isLost = false;
    w.drops = (call) => call === name && !isLost && (isLost = true);
    let minutes = 0;
    while (w.designs(issue).items[0].status !== (n ? '' : 'ready') && minutes < 30) { work(w, 1); minutes += 1; }
    is([isLost, minutes <= 7], [!OLD, true], name + ': ' + minutes + ' minutes');
  });
  // for good: the rule tries it a few times, and then only when it is the turn of the project
  w.lost.length = 0;
  w.drops = () => true;
  work(w, 60);
  is(OLD || (w.lost.length > 10 && w.lost.length < 25), true, w.lost.length + ' in an hour');
  w.drops = null;
  frameOf(w).devStatus = READY;
  work(w, 10);
  is(w.designs(issue).items[0].status, 'ready');
});

test('a mark that got lost is found within the hour, also when others are before the project at the beginning of the hour', (w) => {
  const issue = linked(w);
  says(w, w.addIssue('B-1', 'x'), [SITE + '?node-id=1-2']);
  const goTo = (minute) => { w.ahead += (60 + minute - (Math.floor(w.now() / MINUTE) % 60)) * MINUTE; };
  goTo(20);
  work(w, 15);
  goTo(10);
  Object.assign(issue.extensionProperties, { fdLinked: 'no', fdNotLinked: 'yes' });
  work(w, 7);
  is([issue.extensionProperties.fdLinked, issue.extensionProperties.fdNotLinked], ['yes', null]);
});

test('after a dropped answer the rule does not look for something to do every minute', (w) => {
  const issue = linked(w);
  issue.isResolved = true;
  work(w, 30);
  // resolved issues are checked once a day, so that is the last chain for a long time
  w.ahead += 24 * 60 * MINUTE;
  Object.assign(file(w), { version: '11', touched: new Date(w.now()).toISOString() });
  frameOf(w).lastModified = file(w).touched;
  let isLost = false;
  w.drops = (call) => call === 'onFigmaAnswer' && !isLost && w.figma.log[w.figma.log.length - 1].path.includes('/images/') && (isLost = true);
  work(w, 10);
  is(isLost, !OLD);
  let [looks, turns] = [0, 0];
  const { extensionProperties } = issue;
  Object.defineProperty(issue, 'extensionProperties', { get: () => { looks += 1; return extensionProperties; } });
  w.live(60, () => { turns += looks > 0 ? 1 : 0; looks = 0; });
  is(turns < 15, true, turns + ' times in an hour');
});

test('a message whose answer YouTrack drops is sent once more, and never again', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'linked', do: 'slack', channel: '#design' });
  rule(w, { when: 'linked', do: 'teams' });
  const issue = linked(w);
  // every answer of Slack
  const isSlack = (message) => message.url.includes('slack.com');
  w.drops = (call) => call === 'onMessageAnswer' && isSlack(w.messages[w.messages.length - 1]);
  w.minutes(5);
  is([w.messages.filter(isSlack).length, w.messages.filter((message) => !isSlack(message)).length], [1, 1], 'after five minutes');
  w.minutes(4 * 60);
  is([w.messages.filter(isSlack).length, w.messages.length, w.designs(issue).events.length], [OLD ? 1 : 2, OLD ? 2 : 3, 0]);
  is((w.warnings || []).some((text) => text.includes('gave up a message about A-1')), !OLD, 'it is in the log');
});

test('Slack does not answer, and YouTrack drops every answer meanwhile: the message arrives when Slack is back', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'linked', do: 'slack', channel: '#design' });
  let isAway = true;
  w.channel = () => (isAway ? { lost: true } : null);
  w.drops = (call) => isAway && call === 'onMessageAnswer';
  linked(w);
  w.minutes(3 * 60);
  const count = w.messages.length;
  is([count <= 2, w.designs(w.issues.filter((issue) => issue.id === 'A-1')[0]).events.length], [true, 1], count + ' in vain');
  isAway = false;
  w.minutes(20);
  is([w.messages.length - count, w.designs(w.issues.filter((issue) => issue.id === 'A-1')[0]).events.length], [1, 0]);
});

test('all messages of a project go out one after the other, in the minute of the changes', (w) => {
  Object.assign(w.settings, channels);
  w.pace = { run: 60, answer: 500 };
  rule(w, { when: 'ready', do: 'field', field: 'State', value: 'Open' });
  rule(w, { when: 'ready', do: 'slack', channel: '#design' });
  const issues = Array.from({ length: 12 }, (_, n) => { const issue = w.addIssue('A-' + n, 'x'); says(w, issue, [SHOP + '?node-id=5-3']); return issue; });
  work(w, 15);
  const at = [];
  w.channel = () => { at.push(w.now()); return null; };
  frameOf(w).devStatus = READY;
  file(w).version += '1';
  work(w, 12);
  is([issues.filter((issue) => issue.fields.State.name !== 'Open').length, w.messages.length, w.lost], [0, 12, []]);
  is(new Set(w.messages.map((message) => message.body.text)).size, 12, 'one for each issue');
  is(OLD || at.every((time, n) => !n || time - at[n - 1] >= 500), true, 'none before the answer to the one before');
  is(OLD || at[at.length - 1] - at[0] < 2 * MINUTE, true, 'nine in a minute');
});

test('a rule that works for a long time keeps its place, and the messages wait for it', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'linked', do: 'tag', tag: 'Design' });
  rule(w, { when: 'linked', do: 'slack', channel: '#design' });
  Array.from({ length: 45 }, (_, n) => { const issue = w.addIssue('A-' + n, 'x'); says(w, issue, [SHOP + '?node-id=5-3']); return issue; });
  // 45 issues need 18 seconds
  w.pace = { run: 400, answer: 300 };
  work(w, 12);
  is([w.issues.filter((issue) => tagsOf(issue).length).length, w.messages.length], [45, 45]);
});

test('while a chain of a project is on its way, no other one begins', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'linked', do: 'slack', channel: '#design' });
  Array.from({ length: 6 }, (_, n) => { const issue = w.addIssue('A-' + n, 'x'); says(w, issue, [otherFile(w, n) + '1-1']); return issue; });
  // answers that need twelve seconds, so that the chains are still on their way when the rules run again
  w.pace = { run: 20, answer: 12000 };
  let [most, now_] = [0, 0];
  const normal = w.figma.request;
  w.figma.request = (...all) => { now_ = w.steps.filter((step) => step.call === 'onFigmaAnswer' || step.call === 'beginCheck').length; most = Math.max(most, now_); return normal(...all); };
  work(w, 60);
  is([most < 1, w.messages.length, w.issues.filter((issue) => !w.designs(issue).items[0].checked).length], [true, 6, 0], most + ' others');
});

// ------------------------------------------------------------------ files that are away, limits of others, and frames that wait for each other

const LIMIT = { code: 429, body: { err: 'Rate limit exceeded' }, headers: [{ name: 'Retry-After', value: '60' }] };
/** Figma answers what `run` says, or as always when that is nothing. */
function figmaSays(w, run) {
  const normal = w.figma.request;
  w.figma.request = (method, path, ...more) => run(method, path) || normal(method, path, ...more);
  return () => { w.figma.request = normal; };
}
/** People in Figma change these frames, and five minutes go by. n: how often. */
function edits(w, key, nodes, n) {
  for (let i = 0; i < n; i++) {
    const one = file(w, key);
    one.version += '1';
    one.touched = new Date(w.now() - MINUTE).toISOString();
    one.pages[0].children.filter((node) => nodes.indexOf(node.id) >= 0).forEach((node) => { node.lastModified = one.touched; });
    work(w, 5);
  }
}

test('a project with many files gets several turns in a minute, and the others keep theirs', (w) => {
  const all = together(w, 4, (n) => (n ? 3 : 90));
  let count = 0;
  all.forEach((issues) => issues.forEach((issue) => { says(w, issue, [otherFile(w, count) + '1-1']); count += 1; }));
  work(w, 120);
  // the first round is over
  const asked = {};
  figmaSays(w, (method, path) => { const m = /files\/(\w+)\/meta$/.exec(path); if (m) (asked[m[1]] = asked[m[1]] || []).push(w.now()); });
  const lost = w.lost.length;
  const from = w.now();
  work(w, 60);
  const gapOf = (n) => { const at = [from].concat(asked['OtherFileKey00000000' + String(n).padStart(2, '0')] || [], w.now()); return Math.max(...at.slice(1).map((time, i) => time - at[i])) / MINUTE; };
  const gaps = Array.from({ length: count }, (_, n) => gapOf(n));
  is([Math.max(...gaps.slice(0, 90)) < 9, Math.max(...gaps.slice(90)) < 9], [true, true], 'the longest time without a check: ' + gaps.map(Math.round));
  is(w.lost.length - lost <= 2, true, w.lost.length - lost + ' answers were lost');
});

test('when the entries in Figma are switched on for many designs, the checks go on', (w) => {
  const [issues] = together(w, 1, () => 60);
  w.settings.backlinks = false;
  issues.forEach((issue, n) => {
    const url = otherFile(w, n);
    const { children } = file(w, /design\/(\w+)/.exec(url)[1]).pages[0];
    for (let k = 2; k < 7; k++) children.push({ ...children[0], id: '1:' + k });
    says(w, issue, children.map((frame) => url + frame.id.replace(':', '-')));
  });
  work(w, 60);
  w.settings.backlinks = true;
  const asked = new Set();
  figmaSays(w, (method, path) => { const m = /files\/(\w+)\/meta$/.exec(path); if (m) asked.add(m[1]); });
  work(w, 12);
  is([asked.size, w.figma.dev.length > 90, w.figma.dev.length < 360], [60, true, true], w.figma.dev.length + ' entries');
  work(w, 40);
  is(w.figma.dev.length, 360);
});

test('the rule reads what it keeps about a project once, and not for every issue', (w) => {
  const [issues] = together(w, 1, () => 80);
  w.settings.backlinks = true;
  issues.forEach((issue) => says(w, issue, [SHOP + '?node-id=5-3']));
  work(w, 40);
  const kept = w.project.extensionProperties;
  let [value, count] = [kept.fdDown, 0];
  Object.defineProperty(kept, 'fdDown', { configurable: true, enumerable: true, get: () => { count += 1; return value; }, set: (next) => { value = next; } });
  const from = w.figma.log.length;
  work(w, 5);
  is([w.figma.log.length > from, count < 40], [true, true], count + ' times');
});

/** How often the files of each project were checked on average, the smallest number first. all: see together. asked: the keys of the files. */
const checksOf = (all, asked) => {
  let first = 0;
  return all.map(({ length }) => {
    const keys = Array.from({ length }, (_, n) => 'OtherFileKey00000000' + String(first + n).padStart(2, '0'));
    first += length;
    return asked.filter((key) => keys.includes(key)).length / length;
  }).sort((a, b) => a - b);
};
test('the rule sends fewer requests after Figma has refused one, for all projects together', (w) => {
  const all = together(w, 8, () => 25);
  let count = 0;
  all.forEach((issues) => issues.forEach((issue) => { says(w, issue, [otherFile(w, count) + '1-1']); count += 1; }));
  work(w, 60);
  const inMinute = {};
  const asked = [];
  let refused = 0;
  figmaSays(w, (method, path) => {
    const minute = Math.floor(w.now() / MINUTE);
    inMinute[minute] = (inMinute[minute] || 0) + 1;
    if (/meta$/.test(path)) asked.push(path.split('/')[3]);
  });
  const mostIn = (minutes) => { Object.keys(inMinute).forEach((minute) => { delete inMinute[minute]; }); work(w, minutes); return Math.max(...Object.values(inMinute)); };
  const before = mostIn(20);
  figmaSays(w, (method, path) => (!refused && /meta$/.test(path) && (refused += 1) ? LIMIT : null));
  work(w, 5);
  asked.length = 0;
  const after = mostIn(9);
  is([before > 45, refused, after <= 40, after > 30], [true, 1, true, true], `at most ${before} a minute before, and ${after} after it`);
  work(w, 50);
  // YouTrack calls the projects in the same order every time
  const checks = checksOf(all, asked);
  is([checks[0] > 4, checks[0] > checks[7] / 2], [true, true], 'checks of a file in this hour, in each project: ' + checks.map(Math.round));
  // a quarter of an hour later it tries again, and when Figma refuses another one soon after that, it waits twice as long each time
  const later_ = mostIn(10);
  is(later_ > 45, true, later_ + ' a minute, an hour later');
  const careful = () => { const { slow } = JSON.parse(w.app.extensionProperties.fdTurnsCheck); return Math.round((slow - w.now()) / MINUTE); };
  const [times, waits] = [[], [0, 20, 25, 70]];
  waits.forEach((minutes) => { work(w, minutes); refused = 0; work(w, 3); times.push(careful()); });
  is(times.map((minutes, n) => minutes > [11, 26, 56, 116][n] && minutes <= [15, 30, 60, 120][n]), [true, true, true, true], show(times));
  // and after some quiet days it begins again
  w.ahead += 3 * 24 * 60 * MINUTE;
  refused = 0;
  work(w, 3);
  is(careful() <= 15, true, careful() + ' minutes');
});

/** YouTrack Server 2025.3: the rule waits for the answers, and the minutes in which it is still at work have no run of their own. ms: an answer needs about so long. */
function workSlowly(w, minutes, ms) {
  const [checks] = w.engine.rules;
  const restore = figmaSays(w, () => { w.ahead += ms * (0.8 + 0.4 * ((w.figma.log.length * 7919) % 101) / 100); });
  for (const end = w.now() + minutes * MINUTE; w.now() < end;) {
    w.ahead += MINUTE - (w.now() % MINUTE);
    w.engine.runNow(checks);
  }
  restore();
}
/** Figma refuses one request, and from now on the rule sends fewer of them. */
function refuseOne(w) {
  let refused = 0;
  const restore = figmaSays(w, (method, path) => (!refused && /meta$/.test(path) && (refused += 1) ? LIMIT : null));
  for (let i = 0; i < 10 && !refused; i++) work(w, 1);
  restore();
  is(refused, 1, 'refused');
}
/** The keys of the files that the rule asks for from now on. */
function askedFrom(w) {
  const asked = [];
  figmaSays(w, (method, path) => { if (/meta$/.test(path)) asked.push(path.split('/')[3]); });
  return asked;
}
test('people work on one file all the time, and the others have their turn also when Figma is slow', (w) => {
  const [issues] = together(w, 1, () => 13);
  const [keys] = filled(w, [issues]);
  // the frames of the first file need four requests
  const { children } = file(w, keys[0]).pages[0];
  for (let n = 0; n < 20; n++) children.push({ ...children[0], id: decodeURIComponent(longId(n)).replace(/-/g, ':') });
  says(w, issues[0], Array.from({ length: 20 }, (_, n) => 'https://www.figma.com/design/' + keys[0] + '/x?node-id=' + longId(n)));
  work(w, 60);
  if (OLD) figmaSays(w, () => { w.ahead += 10500; return null; });
  else w.pace.answer = 10500;
  const asked = askedFrom(w);
  for (let n = 0; n < 90; n++) { Object.assign(file(w, keys[0]), { version: 'v' + n, touched: new Date(w.now()).toISOString() }); work(w, 1); }
  const checks = keys.slice(1).map((key) => asked.filter((one) => one === key).length);
  is(Math.min(...checks) > 5, true, 'checks of the other files in 90 minutes: ' + checks);
});
test('people work in fifty projects all the time, and each gets its part of the requests that Figma limits most', (w) => {
  const all = together(w, 50, () => 2);
  w.pace = { run: 10, answer: 400 };
  const keys = filled(w, all);
  let n = 0;
  const change = () => { n += 1; keys.flat().forEach((key) => Object.assign(file(w, key), { version: 'v' + n, touched: new Date(w.now()).toISOString() })); };
  work(w, 40, change);
  const counts = all.map(() => 0);
  figmaSays(w, (method, path) => { if (isLimited(path)) counts[keys.findIndex((own) => own.some((key) => path.includes(key)))] += 1; });
  work(w, 60, change);
  counts.sort((a, b) => a - b);
  is(counts[0] > counts[25] / 2, true, 'in an hour, in each project: ' + counts);
});

test('after a refusal four big projects use the whole minute, also when each answer needs a second', (w) => {
  const all = together(w, 4, () => 40);
  w.pace.answer = 1000;
  filled(w, all);
  work(w, 90);
  refuseOne(w);
  work(w, 20);
  const asked = askedFrom(w);
  work(w, 60);
  const checks = checksOf(all, asked);
  is(checks[0] > 8, true, 'checks of a file in this hour, in each project: ' + checks.map((value) => value.toFixed(1)));
});

if (!OLD) test('nobody waits longer than an hour for a turn', (w) => {
  filled(w, together(w, 300, () => 1));
  w.pace.answer = 5000;
  let longest = 0;
  for (let n = 0; n < 18; n++) { work(w, 10); longest = Math.max(longest, JSON.parse(w.app.extensionProperties.fdTurnsCheck).until - w.now()); }
  is(longest < 65 * MINUTE, true, 'minutes until the last turn: ' + Math.round(longest / MINUTE));
});

test('three hundred projects after a refusal: each has its turn', (w) => {
  const all = together(w, 300, () => 1);
  // most of the searches of the two rules find nothing, so YouTrack is done with them soon
  w.pace.run = 15;
  filled(w, all);
  work(w, 60);
  refuseOne(w);
  work(w, 30);
  const asked = askedFrom(w);
  work(w, 90);
  const checks = checksOf(all, asked);
  // the rule for messages stops everything here for some seconds, and then the chains that were due meanwhile get in each other's way
  is([checks[0] > 0, w.lost.length < 180], [true, true], `checks of a file in 90 minutes, in each project: ${checks[0]} to ${checks[299]}, lost ${w.lost.length}`);
});

test('a channel that is always busy does not keep the messages to another one waiting', (w) => {
  Object.assign(w.settings, channels);
  [['Major', '#busy'], ['Minor', '#free']].forEach(([value, channel]) => rule(w, { when: 'linked', only: { field: 'Priority', value }, do: 'slack', channel }));
  const sent = [];
  w.channel = (message) => { sent.push(message.body.channel); return message.body.channel === '#busy' ? { code: 429, body: '', headers: [{ name: 'Retry-After', value: '30' }] } : null; };
  const add = (id, name) => { const issue = w.addIssue(id, 'x', { fields: { Priority: { name } } }); says(w, issue, [SHOP]); return issue; };
  const busy_ = [add('A-1', 'Major'), add('A-2', 'Major')];
  w.minutes(10);
  const free = add('A-50', 'Minor');
  w.minutes(5);
  is([busy_.map((issue) => w.designs(issue).events.length), w.designs(free).events.length, sent.filter((to) => to === '#free').length], [[1, 1], 0, 1], 'messages: ' + sent);
});

if (OLD) {
  /** Every minute somebody changes the status of a frame. Returns the minutes after which each one was known. */
  const newsIn = (w, all, minutes, ms) => {
    const flat = all.flat().map((issue) => ({ issue, key: w.designs(issue).items[0].key }));
    const open = [];
    const waits = [];
    for (let n = 0; n < minutes + 60; n++) {
      const one = flat[(n * 37) % flat.length];
      if (n < minutes) {
        file(w, one.key).pages[0].children[0].devStatus = READY;
        Object.assign(file(w, one.key), { version: 'v' + n, touched: new Date(w.now()).toISOString() });
        open.push({ ...one, at: w.now() });
      }
      workSlowly(w, 1, ms);
      open.filter(({ issue }) => w.designs(issue).items[0].status === 'ready').forEach((found) => { waits.push(Math.round((w.now() - found.at) / MINUTE)); open.splice(open.indexOf(found), 1); });
    }
    return waits.concat(open.map(() => 999)).sort((a, b) => a - b);
  };
  test('in a hundred projects a new status is known after a few minutes', (w) => {
    const all = together(w, 100, () => 2);
    filled(w, all);
    workSlowly(w, 60, 500);
    const waits = newsIn(w, all, 60, 500);
    is([waits.length, waits[waits.length - 1] <= 12], [60, true], 'minutes: ' + waits.join(' '));
  });

  /** Each search of the scheduled rule needs so long, and each of its actions. */
  const slowRule = (w, search, action) => {
    const [checks] = w.engine.rules;
    const normal = { search: checks.search, action: checks.action };
    checks.search = (ctx) => { w.ahead += search; return normal.search(ctx); };
    checks.action = (ctx) => { w.ahead += action; return normal.action(ctx); };
  };
  test('the searches alone need half a minute, and every project has its turn', (w) => {
    const all = together(w, 18, () => 12);
    filled(w, all);
    slowRule(w, 33000 / 18, 60);
    workSlowly(w, 60, 300);
    const asked = askedFrom(w);
    workSlowly(w, 120, 300);
    const checks = checksOf(all, asked);
    is(checks[0] > checks[17] / 2, true, 'checks of a file in two hours, in each project: ' + checks.map(Math.round));
  });

  test('a run with so many slow actions that it does not come to its end in time ends before YouTrack stops it', (w) => {
    const all = together(w, 100, () => 6);
    filled(w, all);
    slowRule(w, 60, 400);
    workSlowly(w, 60, 700);
    const [checks] = w.engine.rules;
    const lengths = [];
    const { search } = checks;
    let began = 0;
    checks.search = (ctx) => { if (ctx.project === w.projects[0]) began = w.now(); return search(ctx); };
    const asked = askedFrom(w);
    for (let n = 0; n < 45; n++) { workSlowly(w, 1, 700); lengths.push(Math.round((w.now() - began) / 1000)); }
    is([w.stopped || 0, Math.max(...lengths) < 150], [0, true], 'seconds: ' + lengths.join(' '));
    is(checksOf(all, asked)[0] > 0, true, 'and each project has its turn. Checks of a file in 45 minutes: ' + checksOf(all, asked).map((n) => Math.round(n * 10) / 10).join(' '));
  });

  [['the same numbers', false], ['other numbers in each project', true]].forEach(([name, isApart]) => test('when Figma is slow, no project is left out, and YouTrack never stops the rule: ' + name, (w) => {
    const all = together(w, 12, () => 25, isApart);
    filled(w, all);
    w.turns = true;
    workSlowly(w, 180, 3000);
    const asked = askedFrom(w);
    workSlowly(w, 180, 3000);
    const checks = checksOf(all, asked);
    is([checks[0] > checks[11] / 2, w.stopped || 0], [true, 0], 'checks of a file in three hours, in each project: ' + checks.map(Math.round));
    // half an hour after the time in which the rule looks for marks that got lost
    w.ahead += (90 - (Math.floor(w.now() / MINUTE) % 60)) * MINUTE;
    const lost = all.map(([issue]) => issue);
    lost.forEach((issue) => Object.assign(issue.extensionProperties, { fdLinked: 'no', fdNotLinked: 'yes' }));
    workSlowly(w, 70, 3000);
    is(lost.filter((issue) => issue.extensionProperties.fdLinked !== 'yes').length, 0, 'marks that nobody has found');
  }));

  test('projects without a turn so far do not count as one, also after an update of the app', (w) => {
    filled(w, together(w, 12, () => 8));
    work(w, 40);
    w.ahead += 10 * MINUTE;
    // the version before keeps no places, and all projects have something left
    w.projects.forEach((project) => { project.extensionProperties.fdChainCheck = JSON.stringify({ began: w.now(), at: w.now(), more: 1 }); });
    w.app.extensionProperties.fdTurnsCheck = null;
    workSlowly(w, 1, 2500);
    const { count, waits } = JSON.parse(w.app.extensionProperties.fdTurnsCheck);
    is([count > 1, count + waits.length], [true, 12], `${count} had their turn, ${waits.length} wait for it`);
  });

  test('one project alone sends something in every run, also when each answer needs a long time', (w) => {
    const [issues] = together(w, 1, () => 60);
    filled(w, [issues]);
    work(w, 5);
    let sent = 0;
    figmaSays(w, () => { sent += 1; w.ahead += 14000; });
    const runs = Array.from({ length: 20 }, () => {
      w.ahead += MINUTE - (w.now() % MINUTE);
      sent = 0;
      w.engine.runNow(w.engine.rules[0]);
      return sent;
    });
    is(runs.every((n) => n >= 3), true, 'requests in each run: ' + runs);
  });

  test('the rule adopts links that nobody has seen, and asks Figma all the same', (w) => {
    for (let n = 0; n < 25; n++) says(w, w.addIssue('A-' + (900 + n), 'x'), [otherFile(w, 10 + n) + '1-1']);
    work(w, 40);
    // the rule changes some of them in every run, and before the others, because their numbers are lower
    for (let n = 0; n < 200; n++) w.addIssue('A-' + (n + 1), 'x', { description: otherFile(w, n % 5) + '1-1', created: w.now() });
    const sent = Array.from({ length: 6 }, () => { const from = w.figma.log.length; work(w, 1); return w.figma.log.length - from; });
    is(sent.filter((n) => n > 9).length >= 4, true, 'requests in each minute: ' + sent);
  });
}

test('when Figma wants fewer requests than there are projects, each has its turn', (w) => {
  const all = together(w, 30, () => 6);
  filled(w, all);
  work(w, 60);
  refuseOne(w);
  // people work in all of the files
  const edit = () => Object.keys(w.figma.files).forEach((key) => { Object.assign(file(w, key), { version: String(w.now()), touched: new Date(w.now()).toISOString() }); });
  work(w, 10);
  const asked = askedFrom(w);
  work(w, 90, edit);
  const checks = checksOf(all, asked);
  is(checks[0] > checks.reduce((sum, value) => sum + value) / 30 / 3, true, 'checks of a file in 90 minutes, in each project: ' + checks.map((value) => value.toFixed(1)));
});

[['4 big projects and 16 small ones', 20, (n) => (n < 4 ? 25 : 2)], ['5 big projects', 5, () => 40]].forEach(([name, count, issuesOf]) => test('after Figma has refused a request no file has to wait long: ' + name, (w) => {
  const all = together(w, count, issuesOf);
  filled(w, all);
  work(w, 90);
  refuseOne(w);
  work(w, 20);
  const asked = askedFrom(w);
  work(w, 60);
  const checks = checksOf(all, asked);
  is(checks[0] > 4, true, 'checks of a file in this hour, in each project: ' + checks.map((value) => value.toFixed(1)));
}));

test('after Figma has refused a request, one file of a project does not keep the others waiting', (w) => {
  const all = together(w, 14, () => 25);
  const [keys] = filled(w, all);
  const [[first]] = all;
  // somebody works in the first file all the time, and its frames need two requests: the frame is inside a section, and both are linked
  const [page] = file(w, keys[0]).pages;
  page.children = [{ id: '2:1', name: 'S', type: 'SECTION', absoluteBoundingBox: FIVE(), children: page.children }];
  says(w, first, ['https://www.figma.com/design/' + keys[0] + '/x?node-id=2-1']);
  work(w, 60);
  refuseOne(w);
  const asked = askedFrom(w);
  for (let i = 0; i < 90; i++) { Object.assign(file(w, keys[0]), { version: 'v' + i, touched: new Date(w.now()).toISOString() }); work(w, 1); }
  const checks = keys.slice(1).map((key) => asked.filter((one) => one === key).length);
  is(Math.min(...checks) > 3, true, 'checks of the other files in 90 minutes: ' + checks);
  // and a new file that only the second account can open
  w.settings.figmaToken2 = { secret: 'second-token' };
  const late = w.addIssue(first.id + '99', 'x', { project: first.project });
  const url = otherFile(w, 999);
  Object.assign(w.figma.files['OtherFileKey00000000999'], { denied: true, second: true });
  says(w, late, [url + '1-1']);
  work(w, 20);
  is(!!w.designs(late).items[0].checked, true, 'the new file is checked');
});

/** The clock of the server is ahead while something happens, and then right again. The test has times of its own. YouTrack begins anew after a restart. */
function clockAhead(w, hours, run) {
  const jump = (ms) => { w.ahead += ms; w.steps.length = 0; w.engine.rules.forEach((one) => { one.busy = 0; }); };
  jump(hours * 60 * MINUTE);
  run();
  jump(-hours * 60 * MINUTE);
}
const away = () => { throw new Error('connect timed out'); };
[[0.5, 'the checks go on', null], [3, 'the checks go on', null], [3, 'Figma has refused a request', () => LIMIT], [3, 'Figma did not answer', away], [0.5, 'YouTrack has dropped an answer', 'drop']].forEach(([hours, name, says_]) =>
  test(`the clock of the server was ${hours} hours ahead, and everything goes on when it is right again: ${name}`, (w) => {
    const issue = linked(w);
    says(w, w.addIssue('A-2', 'x'), [SITE + '?node-id=1-2']);
    work(w, 20);
    clockAhead(w, hours, () => {
      work(w, 6);
      const restore = figmaSays(w, typeof says_ === 'function' ? says_ : () => null);
      if (says_ === 'drop') w.drops = () => true;
      work(w, 6);
      w.drops = null;
      restore();
    });
    Object.assign(file(w), { version: 'x', touched: new Date(w.now()).toISOString() });
    frameOf(w).devStatus = READY;
    work(w, 12);
    is(w.designs(issue).items[0].status, 'ready');
  }));

test('the clock of the server was 3 hours ahead, and when it is right again only the status of a frame changes, not the version of the file', (w) => {
  const issue = linked(w);
  work(w, 20);
  clockAhead(w, 3, () => work(w, 10));
  frameOf(w).devStatus = READY;
  work(w, 12);
  is(w.designs(issue).items[0].status, 'ready');
});

test('the clock was ahead while the rule checked some files of a big project, and none of them has to wait until then', (w) => {
  const all = together(w, 1, () => 150);
  const [keys] = filled(w, all);
  w.pace.answer = 3000;
  const go = (minutes) => (OLD ? workSlowly(w, minutes, 3000) : work(w, minutes));
  go(60);
  clockAhead(w, 5, () => go(5));
  const asked = askedFrom(w);
  go(90);
  is(keys.filter((key) => !asked.includes(key)).length, 0, 'files without a check in 90 minutes');
});

test('the clock was ahead when the rule made a picture, and people change the frame when it is right again', (w) => {
  const issue = linked(w);
  work(w, 10);
  const change = (version) => {
    Object.assign(file(w), { version, touched: new Date(w.now()).toISOString() });
    frameOf(w).lastModified = new Date(w.now()).toISOString();
  };
  clockAhead(w, 5, () => { change('v1'); work(w, 40); });
  change('v2');
  const from = w.figma.log.length;
  work(w, 40);
  is(w.figma.log.slice(from).some((one) => one.path.includes('/images/' + KEY)), true, 'a new picture');
});

test('the clock was ahead when a message to Slack got no answer, and it goes out when the clock is right again', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'linked', do: 'slack', channel: '#design' });
  w.channel = () => ({ lost: true });
  clockAhead(w, 5, () => { linked(w); work(w, 4); });
  const before = w.messages.length;
  w.channel = null;
  work(w, 14);
  is([before > 0, w.messages.length > before, problems(w)], [true, true, ['']]);
});

test('Slack does not answer, and the rules act in all projects all the same', (w) => {
  Object.assign(w.settings, channels);
  const all = together(w, 20, () => 3);
  all.forEach(([{ project }]) => [{ when: 'linked', do: 'tag', tag: 'Design', tagged: true }, { when: 'linked', do: 'slack', channel: '#design' }]
    .forEach((given) => w.request(project, 'backend/project/rules', { method: 'POST', body: given })));
  let isAway = true;
  const arrived = new Set();
  w.channel = (message) => {
    // the package for 2025.3 waits for it
    if (isAway && OLD) w.ahead += 15000;
    if (!isAway && !message.isProbe) arrived.add(/\w+-\d+/.exec(message.body.text)[0]);
    return isAway ? { lost: true } : { code: 200, body: { ok: true } };
  };
  all.forEach((issues) => issues.forEach((issue) => says(w, issue, [SHOP])));
  work(w, 10);
  const issues = all.flat();
  is([issues.filter((issue) => tagsOf(issue).length).length, w.stopped || 0], [60, 0], 'issues with the tag');
  isAway = false;
  work(w, 15);
  is(arrived.size, 60, 'messages after Slack is back');
});

test('what the app keeps for all projects names none of them', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'linked', do: 'slack', channel: '#design' });
  const all = together(w, 3, () => 4);
  filled(w, all);
  work(w, 15);
  const kept = show({ ...w.app.extensionProperties });
  is([w.messages.length, kept.includes('until'), ['SHOP', 'P0', 'P1', 'OtherFile'].filter((name) => kept.includes(name))], [4, true, []], kept);
});

[['somebody opens one of the issues', (w, issues) => post(w, issues[0], 'refresh', { force: true })],
  ['somebody links another issue to it', (w) => post(w, w.addIssue('A-9', 'x'), 'link', { url: SHOP + '?node-id=5-4' })]
].forEach(([what, act]) => test('a file was away for an hour, and when it is back ' + what, (w) => {
  frameOf(w).devStatus = READY;
  const issues = ['A-1', 'A-2', 'A-3'].map((id) => { const issue = w.addIssue(id, 'x'); post(w, issue, 'link', { url: SHOP + '?node-id=5-3' }); return issue; });
  const states = () => issues.map((issue) => { const item = w.designs(issue).items[0]; return item.err || item.status; });
  checksFor(w, 1);
  const kept = file(w);
  delete w.figma.files[KEY];
  checksFor(w, 1);
  is(states(), ['notFound', 'notFound', 'notFound']);
  w.figma.files[KEY] = kept;
  w.ahead += MINUTE;
  act(w, issues);
  checksFor(w, 1);
  is(states(), ['ready', 'ready', 'ready']);
}));

test('a file with a deleted frame does not take the requests of the others for ever', (w) => {
  busy(w);
  says(w, w.addIssue('A-1', 'x'), [SHOP + '?node-id=5-3', SHOP + '?node-id=5-4']);
  checksFor(w, 1);
  file(w).pages[0].children.splice(1, 1);
  edits(w, KEY, [], 6);
  const late = w.addIssue('A-2', 'x');
  says(w, late, [SHOP + '?node-id=5-3']);
  edits(w, KEY, [], 6);
  is(!!w.designs(late).items[0].thumb, true, 'a preview after half an hour');
});

test('others use up the limit, and people wait only once in five minutes', (w) => {
  const issues = Array.from({ length: 8 }, (_, n) => { const issue = w.addIssue('B-' + n, 'x'); says(w, issue, [otherFile(w, n) + '1-1']); return issue; });
  const goesOn = figmaSays(w, (method, path) => (isLimited(path) ? LIMIT : null));
  const waits = [];
  for (let m = 0; m < 60; m++) {
    work(w, 1);
    waits.push(w.request(issues[0], 'backend/designs').until ? 'x' : '-');
  }
  const longest = Math.max(...waits.join('').split('-').map((one) => one.length));
  is([longest > 0, longest <= 4], [true, true], waits.join(''));
  goesOn();
  checksFor(w, 0.5);
  is(issues.filter((issue) => !w.designs(issue).items[0].checked).length, 0);
});

test('Sync in an issue with a file that is too large for 15 seconds, and with another one', (w) => {
  const issue = w.addIssue('A-1', 'x');
  // a section and a frame inside it: two requests for one file
  says(w, issue, [SHOP + '?node-id=7-1', SHOP + '?node-id=7-2', SITE + '?node-id=1-2']);
  checksFor(w, 1);
  figmaSays(w, (method, path) => {
    if (!isLimited(path) || !path.includes(KEY)) return null;
    w.ahead += 15000;
    throw new Error('Read timed out');
  });
  file(w).version = '11';
  Object.assign(file(w, 'WebsiteKey00000000000002'), { version: '4' }).pages[0].children[0].devStatus = READY;
  w.ahead += 6 * MINUTE;
  post(w, issue, 'refresh', { force: true });
  is([w.designs(issue).items[2].status, w.core.parse(w.project.extensionProperties.fdDown).figma > w.now()], ['ready', false], 'status of the other one, and nobody answers for Figma');
});

test('the plan of one file has no requests left, and the other files have their turn', (w) => {
  const issues = Array.from({ length: 12 }, (_, n) => { const issue = w.addIssue('B-' + n, 'x'); says(w, issue, [otherFile(w, n) + '1-1']); return issue; });
  says(w, w.addIssue('A-1', 'x'), [SHOP + '?node-id=5-3']);
  checksFor(w, 1);
  figmaSays(w, (method, path) => (isLimited(path) && path.includes(KEY) ? { ...LIMIT, headers: [{ name: 'Retry-After', value: '600' }] } : null));
  Object.keys(w.figma.files).filter((key) => key.startsWith('Other')).forEach((key) => { file(w, key).pages[0].children[0].devStatus = READY; file(w, key).version = '2'; });
  checksFor(w, 6);
  is(issues.filter((issue) => w.designs(issue).items[0].status !== 'ready').length, 0, 'issues whose new status nobody has seen in six hours');
});

test('a wide frame that people edit all day, and a phone in the same file', (w) => {
  busy(w);
  const key = 'WebsiteKey00000000000002';
  // 1440 and 390 wide
  says(w, w.addIssue('A-1', 'x'), [SITE + '?node-id=1-2']);
  checksFor(w, 1);
  const phone = w.addIssue('A-2', 'x');
  says(w, phone, [SITE + '?node-id=1-3']);
  edits(w, key, ['1:2'], 8);
  is(!!w.designs(phone).items[0].thumb, true, 'a preview after forty minutes');
});

test('one request for pictures has frames of about the same width, and those that have waited longest come first', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const frames = [2000, 1900, 300, 700, 650, 90].map((width, n) => ({ id: '60:' + n, name: 'f' + n, type: 'FRAME', absoluteBoundingBox: { x: 0, y: 0, width: width, height: 100 } }));
  file(w).pages[0].children.push(...frames);
  says(w, issue, frames.map((_, n) => SHOP + '?node-id=60-' + n));
  checksFor(w, 0.5);
  const asked = w.figma.log.filter((c) => c.path.startsWith('/v1/images/')).map((c) => c.query.ids);
  is(asked.map((ids) => ids.split(',').length).reduce((a, b) => a + b, 0), 6, 'each once: ' + asked.join(' | '));
  is(w.designs(issue).items.filter((item) => !item.thumb).length, 0);
  asked.forEach((ids) => {
    const widths = ids.split(',').map((id) => frames.find((one) => one.id === id).absoluteBoundingBox.width);
    is(Math.max(...widths) <= 3 * Math.min(...widths), true, widths.join(' '));
  });
});

test('previews that a limit has stopped come after it', (w) => {
  const issue = w.addIssue('A-1', 'x');
  let refused = 0;
  figmaSays(w, (method, path) => (path.startsWith('/v1/images/') && (refused += 1) === 1 ? LIMIT : null));
  says(w, issue, [SHOP + '?node-id=5-3']);
  work(w, 12);
  is([refused > 1, !!w.designs(issue).items[0].thumb], [true, true]);
});

test('a check that has every answer says nothing about a limit that somebody else has met at the same time, and its work counts', (w) => {
  const issue = linked(w);
  checksFor(w, 1);
  let looks = 0;
  // while Figma answers about the frame, somebody else uses up the limit
  figmaSays(w, (method, path) => {
    if (isLimited(path)) {
      looks += 1;
      w.project.extensionProperties.fdPause = String(w.now() + MINUTE);
    }
    return null;
  });
  w.ahead += 10 * MINUTE;
  const before = w.designs(issue).items[0].checked;
  post(w, issue, 'refresh', { force: true });
  is([w.designs(issue).items[0].checked > before, w.designs(issue).problem], [true, null]);
  work(w, 40);
  is([looks < 10, w.now() - JSON.parse(w.checks)[KEY].n < 20 * MINUTE], [true, true], 'the rule has noted when it has looked at the frame');
});

test('a design is removed and linked again at once, and one question about its entry gets no answer', (w) => {
  const issue = w.addIssue('A-1', 'Pay');
  post(w, issue, 'link', { url: SITE + '?node-id=1-2' });
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  checksFor(w, 0.5);
  let n = 0;
  const goesOn = figmaSays(w, (method, path) => {
    // on 2026.2 the entry goes at once, if Figma answers. On 2025.3 the scheduled rule deletes it
    if ((!OLD && method === 'DELETE') || (method === 'GET' && path.includes('dev_resources') && (n += 1) === 1)) throw new Error('Read timed out');
    return null;
  });
  post(w, issue, 'unlink', { id: KEY + '/5:3' });
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  goesOn();
  checksFor(w, 24);
  is(w.figma.dev.map((d) => d.node_id).sort(), ['1:2', '5:3'], 'a day later');
});

if (OLD) test('while a check waits for Figma, somebody links another design, and removes it a minute later', (w) => {
  const issue = w.addIssue('A-1', 'Merger with ACME');
  post(w, issue, 'link', { url: SITE + '?node-id=1-2' });
  checksFor(w, 0.5);
  w.ahead += 5 * MINUTE;
  file(w, 'WebsiteKey00000000000002').version = '99';
  w.meanwhile = () => post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  // this script has begun first and ends last, so the ID of the entry is lost
  post(w, issue, 'refresh', {});
  w.ahead += MINUTE;
  post(w, issue, 'unlink', { id: KEY + '/5:3' });
  checksFor(w, 24);
  is(w.figma.dev.map((d) => d.node_id), ['1:2'], 'a day later');
});

// ------------------------------------------------------------------ what random days have shown, see random.js

test('pictures of resolved issues for which a run has no request left come with the next one, not a day later', (w) => {
  const issues = Array.from({ length: 6 }, (_, n) => w.addIssue('A-' + n, 'x', { isResolved: true }));
  const urls = issues.map((issue, n) => otherFile(w, n));
  // two frames that are too different for one picture request
  Object.keys(w.figma.files).filter((key) => key.startsWith('Other')).forEach((key) => {
    const { children } = file(w, key).pages[0];
    children[0].absoluteBoundingBox = { x: 0, y: 0, width: 390, height: 844 };
    children.push({ ...children[0], id: '1:2', absoluteBoundingBox: { x: 0, y: 0, width: 1440, height: 1024 } });
  });
  // nobody can open the files when they are linked, so the rule finds them a day later
  const { files } = w.figma;
  w.figma.files = {};
  issues.forEach((issue, n) => says(w, issue, [urls[n] + '1-1', urls[n] + '1-2']));
  work(w, 10);
  w.figma.files = files;
  const without = () => issues.reduce((sum, issue) => sum + w.designs(issue).items.filter((item) => !item.thumb).length, 0);
  let hours = 0;
  while (without() === 12 && hours < 30) { work(w, 60); hours += 1; }
  work(w, 30);
  is([hours > 20, hours < 26, without()], [true, true, 0], hours + ' hours');
});

test('the entry of a resolved issue comes and goes with the setting, within minutes', (w) => {
  const issue = w.addIssue('A-1', 'Pay');
  w.settings.backlinks = false;
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  issue.isResolved = true;
  checksFor(w, 1);
  is(names(w), []);
  w.settings.backlinks = true;
  work(w, 12);
  is(names(w), ['[A-1] Pay']);
});

if (!OLD) test('a design is removed and linked again at once, and Figma is slow to delete the old entry', (w) => {
  const issue = w.addIssue('A-1', 'Pay');
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  /** What the app does after a click, step by step. */
  const stepsOf = (path, body) => {
    const { flush } = w;
    w.flush = () => {};
    w.request(issue, 'backend/designs/' + path, { method: 'POST', body });
    w.flush = flush;
    return w.steps.splice(0);
  };
  for (let late = 0; late < 9; late++) {
    const removal = stepsOf('unlink', { id: KEY + '/5:3' });
    w.steps = stepsOf('link', { url: SHOP + '?node-id=5-3' });
    // the old entry goes after so many steps of the other check
    for (let n = 0; n < late && w.steps.length; n++) w.steps.shift()();
    w.steps.unshift(...removal);
    w.flush();
    work(w, 20);
    is([names(w), String(w.figma.dev[0].id) === w.designs(issue).items[0].dev], [['[A-1] Pay'], true], 'after ' + late + ' steps');
  }
});

test('Figma says that an entry is there, but nobody can see it, and nothing goes round and round', (w) => {
  const issue = w.addIssue('A-1', 'Pay');
  let posts = 0;
  figmaSays(w, (method) => { if (method !== 'POST') return null; posts += 1; return { code: 200, body: { links_created: [], errors: [{ error: 'Dev resource already exists' }] } }; });
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  checksFor(w, 24);
  is([posts, w.designs(issue).items[0].dev], [2, 'other']);
});

if (OLD) test('somebody opens an issue just when the scheduled rule sees a new status, and Figma is slow: one comment', (w) => {
  rule(w, { when: 'ready', do: 'comment' });
  const issue = w.addIssue('A-1', 'Pay');
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  work(w, 30);
  frameOf(w).devStatus = READY;
  file(w).version = '77';
  file(w).touched = frameOf(w).lastModified = new Date(w.now()).toISOString();
  const normal = w.figma.request;
  let written = -1;
  // while the person waits for the frames, the rule ends, and then the automation
  w.figma.request = (method, path, ...more) => {
    if (isLimited(path)) { w.figma.request = normal; w.interrupt(() => { for (let n = 0; n < 9 && !issue.made.length; n++) work(w, 1); written = issue.made.length; }); }
    return normal(method, path, ...more);
  };
  post(w, issue, 'refresh', { force: true });
  is([w.designs(issue).items[0].status, written], ['ready', 1], 'the rule was first');
  work(w, 60);
  is([w.designs(issue).items[0].status, issue.made.length], ['ready', 1], 'an hour later');
});

test('nobody knows whether Figma has changed an entry, and then the old name is right again', (w) => {
  const issue = w.addIssue('A-1', 'Pay', { permittedGroup: { name: 'Board' } });
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
  is(names(w), ['[A-1]']);
  // Figma does it, but its answer never arrives
  const normal = w.figma.request;
  let lost = 0;
  w.figma.request = (method, ...more) => { const answer = normal(method, ...more); if (method === 'PUT' && !lost) { lost += 1; throw new Error('Read timed out'); } return answer; };
  issue.permittedGroup = null;
  for (let n = 0; n < 20 && !lost; n++) work(w, 1);
  is([lost, names(w)], [1, ['[A-1] Pay']]);
  issue.permittedGroup = { name: 'Board' };
  checksFor(w, 2);
  is(names(w), ['[A-1]'], 'no summary for people who must not see it');
});

test('nobody knows whether Figma has made an entry, the issue moves, and somebody links the design from Figma again', (w) => {
  const issue = w.addIssue('A-1', 'Pay');
  const normal = w.figma.request;
  let isLost = true;
  w.figma.request = (method, path, ...more) => {
    const answer = normal(method, path, ...more);
    // the entry is made, but no answer about entries arrives
    if (isLost && path.includes('dev_resources')) throw new Error('Read timed out');
    return answer;
  };
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3', source: 'figma' });
  work(w, 2);
  is([names(w), w.designs(issue).items[0].dev], [['[A-1] Pay'], 'exists']);
  isLost = false;
  move(issue, 'WEB-7');
  w.ahead += 60 * MINUTE;
  post(w, issue, 'link', { url: SHOP + '?node-id=5-3', source: 'figma' });
  checksFor(w, 24);
  is(w.figma.dev.map((d) => [d.name, d.url]), [['[WEB-7] Pay', issue.url]]);
});

test('a new status in a file with hundreds of linked frames does not take hours when there are other files', (w) => {
  const site = file(w, 'WebsiteKey00000000000002');
  const { children } = site.pages[0];
  for (let n = 0; n < 400; n++) children.push({ ...children[0], id: '4000:' + (30000 + n), name: 'Frame ' + n, children: [] });
  // as in a project that has used the file for a year
  const issues = Array.from({ length: 20 }, (_, k) => w.addIssue('A-' + k, 'x', { isResolved: k < 15 }));
  issues.forEach((issue, k) => says(w, issue, Array.from({ length: 20 }, (_, n) => SITE + '?node-id=4000-' + (30000 + k * 20 + n))));
  for (let n = 0; n < 10; n++) says(w, w.addIssue('B-' + n, 'x'), [otherFile(w, n) + '1-1']);
  checksFor(w, 2);
  is(issues.map((issue) => w.designs(issue).items.filter((item) => !item.checked).length), issues.map(() => 0));
  const last = issues[19];
  const minutes = [0, 1, 2].map((round) => {
    const { id, node } = w.designs(last).items[19 - round];
    children.find((one) => one.id === node).devStatus = READY;
    Object.assign(site, { version: 'v' + round, touched: new Date(w.now()).toISOString() });
    let past = 0;
    while (w.core.find(w.designs(last), id).status !== 'ready' && past < 60) { work(w, 1); past += 1; }
    return past;
  });
  is(minutes.filter((past) => past > 12), [], 'minutes until the new status is in YouTrack: ' + minutes);
});

test('the frames of a large file are looked at bit by bit, and what changes in the meantime is seen, too', (w) => {
  const site = file(w, 'WebsiteKey00000000000002');
  const { children } = site.pages[0];
  const idOf = (n) => '4000:' + (30000 + n);
  for (let n = 0; n < 500; n++) children.push({ ...children[0], id: idOf(n), name: 'Frame ' + n, children: [] });
  const issues = Array.from({ length: 25 }, (_, k) => w.addIssue('A-' + k, 'x'));
  issues.forEach((issue, k) => says(w, issue, Array.from({ length: 20 }, (_, n) => SITE + '?node-id=' + idOf(k * 20 + n).replace(':', '-'))));
  // so much to look at that it is done only every half an hour, if nothing has changed. Frames that lie in each other need two requests
  for (let n = 0; n < 20; n++) {
    const url = otherFile(w, n);
    file(w, 'OtherFileKey00000000' + String(n).padStart(2, '0')).pages[0].children[0].children = [{ id: '1:2', name: 'g', type: 'FRAME', absoluteBoundingBox: FIVE() }];
    says(w, w.addIssue('B-' + n, 'x'), [url + '1-1', url + '1-2']);
  }
  checksFor(w, 3);
  const items = () => issues.flatMap((issue) => w.designs(issue).items);
  is(items().filter((item) => !item.checked).length, 0);
  const waits = [];
  for (let n = 0; n < 6; n++) {
    // two versions, and the second one comes while the app is looking at the frames
    Object.assign(site, { version: 'a' + n, touched: new Date(w.now()).toISOString() });
    const from = w.figma.log.length;
    for (let m = 0; m < 15 && !w.figma.log.slice(from).some((c) => c.path === '/v1/files/WebsiteKey00000000000002' && isLimited(c.path)); m++) work(w, 1);
    children.find((one) => one.id === idOf(n)).devStatus = READY;
    Object.assign(site, { version: 'b' + n, touched: new Date(w.now()).toISOString() });
    let past = 0;
    while (items().find((item) => item.node === idOf(n)).status !== 'ready' && past < 60) { work(w, 1); past += 1; }
    waits.push(past);
    // another time of the half hour
    work(w, 8);
  }
  is(waits.filter((past) => past > 15), [], 'minutes until the second one is in YouTrack: ' + waits);
});

// ------------------------------------------------------------------ what is new arrives soon

/** What the app asks Figma while `run` is at work: meta, nodes and images, in this order. */
function askedIn(w, run) {
  w.figma.log.length = 0;
  run();
  return w.figma.log.map(({ path }) => (/\/meta$/.test(path) ? 'meta' : /^\/v1\/images\//.test(path) ? 'images' : isLimited(path) ? 'nodes' : 'other')).join(' ');
}
/** Somebody opens the issue, or comes back to it. */
const opened = (w, issue) => askedIn(w, () => post(w, issue, 'refresh', {}));
const ageOf = (w, issue) => Math.round(w.request(issue, 'backend/designs').age / 1000);
/** People change the file in Figma. */
const touch = (w, key = KEY) => Object.assign(file(w, key), { version: file(w, key).version + '1', touched: new Date(w.now()).toISOString() });
/** The next minute begins. */
const nextMinute = (w) => { w.ahead += MINUTE - w.now() % MINUTE; };

test('whoever opens an issue sees at once what has changed in Figma, with as few requests as possible', (w) => {
  const issue = linked(w);
  const statusNow = () => w.designs(issue).items[0].status;
  is([opened(w, issue), ageOf(w, issue)], ['', 0], 'checked just now');
  w.ahead += 30000;
  is([ageOf(w, issue), opened(w, issue), ageOf(w, issue)], [30, 'meta', 0], 'half a minute later');
  touch(w);
  frameOf(w).devStatus = READY;
  is([opened(w, issue), statusNow()], ['', ''], 'nobody asks twice in a few seconds');
  w.ahead += 30000;
  is([opened(w, issue), statusNow()], ['meta nodes', 'ready'], 'a new version');
  touch(w);
  frameOf(w).lastModified = new Date(w.now()).toISOString();
  w.ahead += 30000;
  is(opened(w, issue), 'meta nodes images', 'and a frame that has changed');
  frameOf(w).devStatus = { type: 'COMPLETED' };
  w.ahead += 30000;
  is([opened(w, issue), statusNow()], ['meta', 'ready'], 'only the status has changed');
  w.ahead += 2 * MINUTE;
  is([opened(w, issue), statusNow()], ['meta nodes', 'completed'], 'and the last look was two minutes ago');
});

test('somebody changes a status in Figma, and opens the issue seconds later: it is there although the last check was only some seconds before', (w) => {
  const issue = linked(w);
  w.ahead += 5 * MINUTE;
  nextMinute(w);
  opened(w, issue);
  w.ahead += 2000;
  is(opened(w, issue), '', 'two people open it at the same time');
  frameOf(w).devStatus = { type: 'READY_FOR_DEV' };
  touch(w, KEY);
  w.ahead += 4000;
  opened(w, issue);
  is(w.designs(issue).items[0].status, 'ready');
});

test('the pointer crosses the panel again and again, or the issue is only still open: each file is asked for only every 20 seconds', (w) => {
  const issue = linked(w);
  ['pointer', 'idle'].forEach((sign) => {
    w.ahead += 10 * MINUTE;
    nextMinute(w);
    opened(w, issue);
    const asked = (seconds) => { w.ahead += seconds * 1000; return askedIn(w, () => post(w, issue, 'refresh', { [sign]: true })); };
    is([asked(12), asked(9), asked(6)], ['', 'meta', ''], sign);
    w.ahead += 6000;
    is(opened(w, issue), 'meta', 'and somebody opens it');
  });
});

test('Figma refuses a request of the scheduled rule and one of a person at the same moment for the first time, and both are noted', (w) => {
  const issue = linked(w);
  checksFor(w, 1);
  w.ahead += 10 * MINUTE;
  nextMinute(w);
  // the rule waits for its answer, and meanwhile somebody opens the issue
  let isIn = false;
  const restore = figmaSays(w, (method, path) => {
    if (!/\/meta$/.test(path)) return null;
    if (!isIn) { isIn = true; if (OLD) w.request(issue, 'backend/designs/refresh', { method: 'POST', body: { force: true } }); }
    return { code: 429, body: { err: 'Rate limit exceeded' }, headers: [{ name: 'Retry-After', value: '30' }] };
  });
  w.tick();
  if (!OLD) post(w, issue, 'refresh', { force: true });
  restore();
  is(['fdPause', 'fdDown'].map((name) => typeof w.project.extensionProperties[name]), ['string', 'string']);
  w.ahead += MINUTE;
  is(opened(w, issue).split(' ')[0], 'meta', 'after the pause');
});

test('what the scheduled rule has found out counts for people who open an issue', (w) => {
  const issue = linked(w);
  w.ahead += 10 * MINUTE;
  w.tick();
  is([ageOf(w, issue), opened(w, issue)], [0, ''], 'the rule has just checked it');
  // it has seen a new version, and had no request left for the frames
  touch(w);
  w.ahead += MINUTE;
  const checks = JSON.parse(w.checks);
  checks[KEY] = { ...checks[KEY], c: w.now(), v: '' };
  w.checks = JSON.stringify(checks);
  is([ageOf(w, issue) >= 60, opened(w, issue)], [true, 'meta nodes'], 'nobody has seen the frame in the new version');
});

test('people who open issues have so many requests a minute, all together, and the next ones wait for the next minute', (w) => {
  const issues = Array.from({ length: 24 }, (_, n) => { const issue = w.addIssue('A-' + n, 'x'); says(w, issue, [otherFile(w, n) + '1-1']); return issue; });
  checksFor(w, 1);
  w.ahead += 10 * MINUTE;
  nextMinute(w);
  const all = issues.map((issue) => opened(w, issue));
  is([all.filter((one) => one === 'meta nodes').length, all.filter((one) => one === 'meta').length, all.filter((one) => !one).length], [4, 11, 9], all.join());
  // what somebody asks for goes out all the same
  is(askedIn(w, () => post(w, issues[23], 'refresh', { force: true })), 'meta nodes', 'Sync');
  is(askedIn(w, () => post(w, w.addIssue('A-99', 'x'), 'link', { url: SITE })), 'meta other', 'a new design, and its Dev resource');
  nextMinute(w);
  is(opened(w, issues[22]), 'meta nodes', 'a minute later');
  // Figma has refused one of the requests that it limits most, so people leave more of them to each other
  w.app.extensionProperties.fdTurnsCheck = JSON.stringify({ ...JSON.parse(w.app.extensionProperties.fdTurnsCheck), tight: w.now() });
  w.ahead += 5 * MINUTE;
  nextMinute(w);
  const fewer = issues.map((issue) => opened(w, issue));
  is([fewer.filter((one) => one === 'meta nodes').length, fewer.filter((one) => one === 'meta').length], [2, 13], fewer.join());
  // and now one of the others
  w.app.extensionProperties.fdTurnsCheck = JSON.stringify({ ...JSON.parse(w.app.extensionProperties.fdTurnsCheck), tight: 0, careful: 15 * MINUTE, slow: w.now() + 14 * MINUTE });
  w.ahead += 5 * MINUTE;
  nextMinute(w);
  const few = issues.map((issue) => opened(w, issue)).filter(Boolean);
  is(few.length, 5, few.join());
});

test('people open issues with several files each, and each of the files counts for what all of them may ask in a minute', (w) => {
  const issues = Array.from({ length: 8 }, (_, n) => { const issue = w.addIssue('A-' + n, 'x'); says(w, issue, Array.from({ length: 5 }, (x, i) => otherFile(w, n * 5 + i) + '1-1')); return issue; });
  checksFor(w, 1);
  w.ahead += 10 * MINUTE;
  nextMinute(w);
  const asked = issues.map((issue) => opened(w, issue)).join(' ').split(' ').filter((one) => one === 'meta').length;
  is([asked >= 15, asked < 20], [true, true], asked + ' files in a minute');
});

test('a design that nobody has checked yet gets its name and its picture when somebody opens the issue, however many others do', (w) => {
  linked(w);
  w.tick();
  const issue = w.addIssue('A-2', 'x');
  says(w, issue, [SITE + '?node-id=1-2']);
  nextMinute(w);
  w.app.extensionProperties.fdOpened = JSON.stringify({ minute: Math.floor(w.now() / MINUTE), files: 99, looks: 99 });
  is([opened(w, issue), w.designs(issue).items[0].title], ['meta nodes images other', file(w, 'WebsiteKey00000000000002').pages[0].children[0].name]);
});

test('an issue with many files that have all changed: opening it does not take the requests of the others', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const urls = Array.from({ length: 12 }, (_, n) => otherFile(w, n) + '1-1');
  says(w, issue, urls);
  checksFor(w, 1);
  urls.forEach((url) => touch(w, /design\/(\w+)/.exec(url)[1]));
  w.ahead += 10 * MINUTE;
  nextMinute(w);
  let rounds = 0;
  // as the panel does it
  const asked = askedIn(w, () => {
    const { since } = post(w, issue, 'refresh', {});
    for (let next = { since }; next.since && rounds < 9 && w.request(issue, 'backend/designs').items.some((item) => item.known < since); rounds++) next = post(w, issue, 'refresh', { since, look: true });
  }).split(' ');
  is([asked.filter((one) => one !== 'meta').length <= 7, rounds <= 3], [true, true], rounds + ' more rounds: ' + asked);
  nextMinute(w);
  const more = askedIn(w, () => post(w, issue, 'refresh', {}));
  is(more.includes('nodes'), true, 'the panel goes on a minute later: ' + more);
});

/** Somebody opens an issue, and the panel asks again as long as it knows too little. Returns the number of requests to the app. */
function visit(w, issue) {
  const { since } = post(w, issue, 'refresh', {});
  let rounds = 1;
  for (let next = { since }; next.since && rounds < 9 && w.request(issue, 'backend/designs').items.some((item) => item.known < since); rounds++) next = post(w, issue, 'refresh', { since, look: true });
  return rounds;
}
[[3, true], [5, true], [5, false], [10, false]].forEach(([count, isAll]) => test(`somebody opens an issue with ${count} files, and ${isAll ? 'each' : 'one'} of them has a new status: it is there after a few seconds`, (w) => {
  const issue = w.addIssue('A-1', 'x');
  says(w, issue, Array.from({ length: count }, (_, n) => otherFile(w, n) + '1-1'));
  checksFor(w, 1);
  const keys = w.designs(issue).items.map((item) => item.key);
  // the scheduled rule has no turn meanwhile, and the file can be at any place
  for (let n = 0; n < (isAll ? 3 : count); n++) {
    w.ahead += 7 * MINUTE;
    nextMinute(w);
    const [type, status_] = n % 2 ? ['COMPLETED', 'completed'] : ['READY_FOR_DEV', 'ready'];
    const mine = isAll ? keys : [keys[n]];
    mine.forEach((key) => { touch(w, key).pages[0].children[0].devStatus = { type }; });
    const rounds = visit(w, issue);
    is(w.designs(issue).items.filter((item) => mine.includes(item.key)).map((item) => item.status), mine.map(() => status_), 'time ' + n + ', ' + rounds + ' rounds');
  }
}));

test('somebody opens an issue with several files, and nothing has changed: one small request for each of them, and not more than three looks', (w) => {
  const issue = w.addIssue('A-1', 'x');
  says(w, issue, Array.from({ length: 5 }, (_, n) => otherFile(w, n) + '1-1'));
  checksFor(w, 1);
  w.ahead += 10 * MINUTE;
  nextMinute(w);
  const asked = askedIn(w, () => visit(w, issue)).split(' ');
  is([asked.filter((one) => one === 'meta').length, asked.filter((one) => one === 'nodes').length, asked.length], [5, 3, 8], asked.join());
});

test('a status changes and the version of the file does not: at the latest the second visit finds it, whatever the place of the file in the issue', (w) => {
  const issue = w.addIssue('A-1', 'x');
  says(w, issue, Array.from({ length: 5 }, (_, n) => otherFile(w, n) + '1-1'));
  checksFor(w, 1);
  const visits = w.designs(issue).items.map((item) => item.key).map((key) => {
    file(w, key).pages[0].children[0].devStatus = READY;
    let count = 0;
    while (w.designs(issue).items.find((item) => item.key === key).status !== 'ready' && count < 9) { w.ahead += 10 * MINUTE; nextMinute(w); visit(w, issue); count += 1; }
    return count;
  });
  is(visits.filter((count) => count > 2), [], visits.join());
});

test('somebody comes back to an issue again and again, one of its frames is gone from Figma, or the rule has not looked at a new version: one request each time', (w) => {
  const issue = linked(w);
  const other = w.addIssue('A-2', 'x');
  says(w, other, [SHOP + '?node-id=5-4']);
  checksFor(w, 1);
  const again_ = (seconds) => { w.ahead += seconds * 1000; return askedIn(w, () => is(visit(w, issue), 1)); };
  const minuteLater = () => { w.ahead += 10 * MINUTE; nextMinute(w); };
  minuteLater();
  touch(w);
  is(again_(1), 'meta nodes');
  w.ahead += 9000;
  w.checks = JSON.stringify({ ...JSON.parse(w.checks), [KEY]: { ...JSON.parse(w.checks)[KEY], c: w.now(), v: '' } });
  is([again_(25), again_(25)], ['meta', 'meta'], 'the rule had no request left for the frames');
  touch(w).pages[0].children.shift();
  checksFor(w, 1);
  is(w.designs(issue).items[0].err, 'notFound');
  minuteLater();
  opened(w, issue);
  is([again_(40), again_(40)], ['meta', 'meta'], 'the frame is gone');
});

[[2, 0], [3, 2]].forEach(([count, most]) => test(count + ' files of an issue have changed, and somebody opens it: their pictures are as new as their names' + (most ? ', if there is room' : ''), (w) => {
  const issue = w.addIssue('A-1', 'x');
  says(w, issue, Array.from({ length: count }, (_, n) => otherFile(w, n) + '1-1'));
  checksFor(w, 1);
  w.ahead += 10 * MINUTE;
  nextMinute(w);
  w.designs(issue).items.forEach((item) => touch(w, item.key));
  w.ahead += 10000;
  const old = () => w.designs(issue).items.filter((item) => item.at > item.thumbAt).length;
  const rounds = visit(w, issue);
  is([old() <= most, rounds <= 3], [true, true], old() + ' old pictures, ' + rounds + ' rounds');
  nextMinute(w);
  visit(w, issue);
  is(old(), 0, 'and all of them a minute later');
}));

[
  ['four files were refused, and the account may open them now', 4, (one, isThere) => { one.denied = !isThere; }],
  ['the frames of five files were deleted, and are there again', 5, (one, isThere) => { one.kept = one.kept || one.pages[0].children; one.pages[0].children = isThere ? one.kept : []; }]
].forEach(([what, count, set]) => test('somebody opens an issue once: ' + what, (w) => {
  const issue = w.addIssue('A-1', 'x');
  const urls = Array.from({ length: count }, (_, n) => otherFile(w, n));
  const keys = urls.map((url) => /design\/(\w+)/.exec(url)[1]);
  says(w, issue, urls.map((url) => url + '1-1'));
  checksFor(w, 1);
  keys.forEach((key) => { touch(w, key); set(file(w, key), false); });
  checksFor(w, 1);
  const before = w.designs(issue).items.filter((item) => item.err).length;
  keys.forEach((key) => { touch(w, key); set(file(w, key), true); });
  w.ahead += 6 * MINUTE;
  nextMinute(w);
  const rounds = visit(w, issue);
  is([before, w.designs(issue).items.map((item) => item.err).join()], [count, ','.repeat(count - 1)], rounds + ' rounds');
}));

[
  ['its account may open the file again', (w, key, isThere) => { file(w, key).denied = !isThere; }],
  ['its frame is there again', (w, key, isThere) => { const [page] = touch(w, key).pages; w.gone = w.gone || page.children; page.children = isThere ? w.gone : []; }],
  ['its file is there again', (w, key, isThere) => { if (isThere) w.figma.files[key] = w.gone; else { w.gone = file(w, key); delete w.figma.files[key]; } }]
].forEach(([what, set]) => [8, 20].forEach((many) => test('people work on ' + many + ' files, and nobody opens the issue of another design: the rule finds out that ' + what, (w) => {
  const link = (id, n) => { const url = otherFile(w, n); const issue = w.addIssue(id, 'x'); says(w, issue, [url + '1-1']); return { issue, key: /design\/(\w+)/.exec(url)[1] }; };
  const busy = Array.from({ length: many }, (_, n) => link('B-' + n, 100 + n).key);
  const { issue, key } = link('A-1', 0);
  let count = 0;
  // each of the files has a new version every five minutes
  const live = (until, most) => {
    let n = 0;
    for (; n < most && !until(); n++) {
      busy.filter((_, i) => i % 5 === count % 5).forEach((one) => { touch(w, one); });
      count += 1;
      work(w, 1);
    }
    return n;
  };
  const error = () => w.designs(issue).items[0].err;
  live(() => false, 30);
  set(w, key, false);
  const gone = live(error, 60);
  live(() => false, 7);
  set(w, key, true);
  const back = live(() => !error(), 60);
  is([error(), gone <= 12, back <= 12], ['', true, true], gone + ' minutes until it was gone, ' + back + ' until it was back');
})));

/**
 * Twenty people work, each on a file of their own that has a new version every five minutes. Returns a function that lets minutes pass until
 * something is true, and says how many.
 */
function busyTeam(w) {
  const busy = Array.from({ length: 20 }, (_, n) => { const url = otherFile(w, 100 + n); says(w, w.addIssue('B-' + n, 'x'), [url + '1-1']); return /design\/(\w+)/.exec(url)[1]; });
  let minute = 0;
  return (until, most) => {
    let n = 0;
    for (; n < most && !until(); n++) {
      busy.filter((_, i) => i % 5 === minute % 5).forEach((key) => { touch(w, key); });
      minute += 1;
      work(w, 1);
    }
    return n;
  };
}

test('people work on twenty files, and the account may open another file again: the rule finds it out after some minutes, and a new status later, too', (w) => {
  const live = busyTeam(w);
  const url = otherFile(w, 0);
  const [, key] = /design\/(\w+)/.exec(url);
  const issue = w.addIssue('A-1', 'x');
  says(w, issue, [url + '1-1']);
  const item = () => w.designs(issue).items[0];
  live(() => false, 30);
  file(w, key).denied = true;
  live(() => item().err, 60);
  live(() => false, 7);
  file(w, key).denied = false;
  const first = live(() => !item().err, 60);
  live(() => false, 20);
  touch(w, key).pages[0].children[0].devStatus = READY;
  const second = live(() => item().status === 'ready', 60);
  is([first <= 15, second <= 15], [true, true], first + ' and ' + second + ' minutes');
});

test('people work on twenty files, and somebody links another design: a new status of it is there after some minutes, also when nobody opens the issue', (w) => {
  const live = busyTeam(w);
  live(() => false, 30);
  const url = otherFile(w, 0);
  const issue = w.addIssue('A-1', 'x');
  says(w, issue, [url + '1-1']);
  live(() => false, 20);
  touch(w, /design\/(\w+)/.exec(url)[1]).pages[0].children[0].devStatus = READY;
  const minutes = live(() => w.designs(issue).items[0].status === 'ready', 60);
  is([minutes <= 15, !!w.designs(issue).items[0].thumb], [true, true], minutes + ' minutes');
});

test('an administrator adds the second account, and somebody opens an issue with five files that were refused until now', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const urls = Array.from({ length: 5 }, (_, n) => otherFile(w, n));
  urls.forEach((url) => { Object.assign(file(w, /design\/(\w+)/.exec(url)[1]), { denied: true, second: true }); });
  says(w, issue, urls.map((url) => url + '1-1'));
  checksFor(w, 1);
  const count = () => w.designs(issue).items.filter((item) => !item.err).length;
  is(count(), 0);
  w.settings.figmaToken2 = { secret: 'second-token' };
  const after = [0, 1].map(() => { nextMinute(w); w.ahead += 30000; visit(w, issue); return count(); });
  is([after[0] > 0, after[1]], [true, 5], after.join());
});

test('people open issues in which nothing has changed, and what is new in another issue is there at once all the same', (w) => {
  const issues = Array.from({ length: 9 }, (_, n) => { const issue = w.addIssue('A-' + n, 'x'); says(w, issue, [otherFile(w, n) + '1-1']); return issue; });
  checksFor(w, 1);
  w.ahead += 10 * MINUTE;
  nextMinute(w);
  const key = w.designs(issues[8]).items[0].key;
  touch(w, key).pages[0].children[0].devStatus = { type: 'READY_FOR_DEV' };
  issues.slice(0, 8).forEach((issue) => opened(w, issue));
  opened(w, issues[8]);
  is(w.designs(issues[8]).items[0].status, 'ready');
});

test('somebody opens an issue with many new versions when only one more look at frames is left in this minute', (w) => {
  const issue = w.addIssue('A-1', 'x');
  const urls = Array.from({ length: 6 }, (_, n) => otherFile(w, n) + '1-1');
  says(w, issue, urls);
  checksFor(w, 1);
  urls.forEach((url) => touch(w, /design\/(\w+)/.exec(url)[1]));
  w.ahead += 10 * MINUTE;
  nextMinute(w);
  w.app.extensionProperties.fdOpened = JSON.stringify({ minute: Math.floor(w.now() / MINUTE), files: 5, looks: 5 });
  const asked = opened(w, issue);
  is(asked.split(' ').filter((one) => one === 'nodes').length, 1, asked);
});

test('nobody asks for a file that Figma does not show at the moment only because an issue is open', (w) => {
  const issue = linked(w);
  w.ahead += 5 * MINUTE;
  const checks = { [KEY]: { ...(JSON.parse(w.checks)[KEY] || {}), w: w.now() + 10 * MINUTE, r: 0 } };
  w.checks = JSON.stringify(checks);
  is([ageOf(w, issue), opened(w, issue)], [0, ''], 'the rule leaves it alone, too');
  is(askedIn(w, () => post(w, issue, 'refresh', { force: true })), 'meta nodes', 'Sync');
});

test('one project has found out that Figma does not answer, and people who open issues in others do not wait for it', (w) => {
  const issue = linked(w);
  w.ahead += 5 * MINUTE;
  w.app.extensionProperties.fdServices = JSON.stringify({ figma: { since: w.now() - 3 * MINUTE, until: w.now() + MINUTE } });
  const answer = post(w, issue, 'refresh', {});
  is([opened(w, issue), answer.problem && answer.problem.code], ['', 'network']);
  is([askedIn(w, () => post(w, issue, 'refresh', { force: true })), w.designs(issue).problem], ['meta nodes', null], 'Sync finds out that it answers again');
  w.ahead += MINUTE;
  is(opened(w, issue), 'meta', 'and everybody knows it');
});

/** So many projects that each of them has only one minute of five. With more files, those without a change have even fewer. */
function crowded(w, files = 180) {
  w.app.extensionProperties.fdFiles = JSON.stringify({ hour: { at: Math.floor(w.now() / 60 / MINUTE), sums: { files, projects: 180, looks: files } } });
  w.project.extensionProperties.fdFiles = null;
}
const withGroup = (issue, name) => ({ permittedGroups: new issue.tags.constructor([{ name }]) });
[['a new summary', (w, issue, n) => w.changed(issue, { changed: ['summary'], old: { summary: issue.summary }, summary: 'Pay ' + n }), (issue, n) => ['[A-1] Pay ' + n]],
  ['a new ID in another project', (w, issue, n) => {
    w.web = w.web || w.addProject('WEB', 'Website');
    const [name, project] = n % 2 ? ['A-9', w.project] : ['WEB-', w.web];
    move(issue, name + n);
    w.changed(issue, { changed: ['project'], project });
    // the scheduled rule has been there before
    if (!n) work(w, 6);
  }, (issue, n) => ['[' + (n % 2 ? 'A-9' : 'WEB-') + n + '] Pay']],
  ['fewer people may see the issue', (w, issue, n) => w.changed(issue, n % 2 ? { permittedGroups: new issue.tags.constructor(), changed: ['summary'] } : withGroup(issue, 'Board')), (issue, n) => [n % 2 ? '[A-1] Pay' : '[A-1]']],
  ['a deleted issue', (w, issue, n) => { w.remove(issue); w.next = w.addIssue('A-' + (n + 2), 'Pay'); w.isNew = true; }, () => []]
].forEach(([what, act, expected]) => test('what changes in YouTrack is in Figma with the next run of the scheduled rule: ' + what, (w) => {
  let issue = w.addIssue('A-1', 'Pay');
  const link = () => { says(w, issue, [SHOP + '?node-id=5-3']); };
  link();
  crowded(w);
  work(w, 12);
  // in each of the five minutes in which the project does not have its own turn
  for (let n = 0; n < 6; n++) {
    act(w, issue, n);
    work(w, 1);
    is(names(w), expected(issue, n), 'time ' + n);
    if (w.next) { issue = w.next; link(); w.next = null; }
    work(w, 5);
  }
}));

test('two changes of an issue with a minute between them are both in Figma with the next run', (w) => {
  const issue = linked(w);
  crowded(w);
  work(w, 12);
  for (let n = 0; n < 6; n++) {
    ['Pay', 'Pay later'].forEach((name) => {
      w.changed(issue, { changed: ['summary'], old: { summary: issue.summary }, summary: name + ' ' + n });
      work(w, 1);
      is(names(w), ['[A-1] ' + name + ' ' + n], 'time ' + n);
    });
    work(w, 4);
  }
});

test('only some people may see an issue from now on, and its summary leaves Figma with the next run', (w) => {
  const issue = linked(w);
  const Users = issue.tags.constructor;
  crowded(w);
  work(w, 12);
  for (let n = 0; n < 6; n++) {
    w.changed(issue, { permittedUsers: new Users(['ayse']) });
    work(w, 1);
    is(names(w), ['[A-1]'], 'time ' + n);
    w.changed(issue, { permittedUsers: Object.assign(new Users(), { removed: new Users(['ayse']) }) });
    work(w, 1);
    is(names(w), ['[A-1] Pay with a card'], 'everybody may see it again, time ' + n);
    work(w, 4);
  }
});

[3, 20].forEach((minutes) => test('fewer people may see an issue while nobody answers for Figma for ' + minutes + ' minutes: its summary is gone soon after that', (w) => {
  const issue = w.addIssue('A-1', 'Secret');
  says(w, issue, [SHOP + '?node-id=5-3']);
  for (let n = 0; n < 4; n++) says(w, w.addIssue('B-' + n, 'x'), [otherFile(w, n) + '1-1']);
  w.pace = { run: 60, answer: () => (w.figma.offline ? 15000 : 500) };
  crowded(w);
  work(w, 12);
  const entry = () => names(w).filter((name) => name.startsWith('[A-1]'));
  is(entry(), ['[A-1] Secret']);
  w.figma.offline = true;
  w.changed(issue, withGroup(issue, 'Board'));
  work(w, minutes);
  w.figma.offline = false;
  let waited = 0;
  while (entry()[0] !== '[A-1]' && waited < 60) { work(w, 1); waited += 1; }
  is([entry(), waited <= 8], [['[A-1]'], true], waited + ' minutes');
}));

[['at once', 0], ['after 15 seconds', 15000]].forEach(([how, ms]) => test('a firewall stops only what writes to Figma, ' + how + ': the designs of all projects are checked all the same', (w) => {
  const all = together(w, 2, () => 20);
  const flat = [].concat(...all);
  flat.forEach((issue, n) => says(w, issue, [otherFile(w, n % 8) + '1-1']));
  let stopped = 0;
  figmaSays(w, (method) => {
    if (method === 'GET') return null;
    stopped += 1;
    if (OLD) w.ahead += ms;
    throw new Error('Connection reset');
  });
  w.pace = { run: 60, answer: 500 };
  work(w, 30);
  const waits = [];
  for (let n = 0; n < 8; n++) {
    const one = file(w, 'OtherFileKey000000000' + n);
    one.version += '1';
    one.touched = new Date(w.now()).toISOString();
    one.pages[0].children[0].name = 'New ' + n;
    let minutes = 0;
    while (flat.some((issue, i) => i % 8 === n && w.designs(issue).items[0].title !== 'New ' + n) && minutes < 40) { work(w, 1); minutes += 1; }
    waits.push(minutes);
  }
  // the package for 2025.3 waits for each of these requests
  is([waits.every((minutes) => minutes <= (OLD && ms ? 12 : 6)), stopped > 20], [true, true], show([waits, stopped]));
}));

test('a design from a comment has its name and its picture a minute later, although nobody opens the issue', (w) => {
  linked(w);
  crowded(w);
  work(w, 12);
  for (let n = 0; n < 6; n++) {
    const issue = w.addIssue('B-' + n, 'x');
    says(w, issue, [otherFile(w, n) + '1-1']);
    work(w, 1);
    const [item] = w.designs(issue).items;
    is([item.title, !!item.thumb], ['f', true], 'time ' + n);
    work(w, 5);
  }
});

if (OLD) test('a design that somebody removes leaves Figma with the next run', (w) => {
  const issue = linked(w);
  crowded(w);
  work(w, 12);
  for (let n = 0; n < 6; n++) {
    w.request(issue, 'backend/designs/unlink', { method: 'POST', body: { id: KEY + '/5:3' } });
    is(names(w).length, 1);
    work(w, 1);
    is(names(w), [], 'time ' + n);
    post(w, issue, 'link', { url: SHOP + '?node-id=5-3' });
    work(w, 6);
  }
});

test('somebody changes hundreds of issues at once, and the project does not note each of them', (w) => {
  const issues = Array.from({ length: 200 }, (_, n) => { const issue = w.addIssue('A-' + n, 'x'); says(w, issue, [SHOP + '?node-id=5-3']); return issue; });
  work(w, 30);
  const kept = w.project.extensionProperties;
  let [value, count] = [kept.fdWish, 0];
  Object.defineProperty(kept, 'fdWish', { configurable: true, enumerable: true, get: () => value, set: (next) => { value = next; count += 1; } });
  const rename = (name) => issues.forEach((issue) => { w.ahead += 50; w.changed(issue, { changed: ['summary'], old: { summary: issue.summary }, summary: name }); });
  rename('Pay');
  is([count > 0, count <= 11], [true, true], count + ' notes in ten seconds');
  // what nobody can see in Figma is no reason
  w.settings.backlinks = false;
  work(w, 1);
  count = 0;
  rename('Buy');
  is(count, 0, 'without entries in Figma');
});

test('a change in YouTrack gives its project one more turn, and not one in each of the next minutes', (w) => {
  const issue = linked(w);
  crowded(w);
  work(w, 12);
  const kept = issue.extensionProperties;
  let looks = 0;
  Object.defineProperty(issue, 'extensionProperties', { configurable: true, get: () => { looks += 1; return kept; } });
  const turnsIn = (minutes) => { let count = 0; for (let n = 0; n < minutes; n++) { looks = 0; work(w, 1); count += looks > 0 ? 1 : 0; } return count; };
  const before = turnsIn(20);
  let after = 0;
  for (let n = 0; n < 4; n++) { w.changed(issue, { changed: ['summary'], old: { summary: issue.summary }, summary: 'Pay ' + n }); after += turnsIn(5); }
  is([before, after > before, after <= before + 5], [4, true, true], before + ' turns, and ' + after + ' with four changes');
});

test('an issue changes while the checks of its project are on their way, and that is in Figma a minute later', (w) => {
  const issue = linked(w);
  for (let n = 0; n < 4; n++) says(w, w.addIssue('B-' + n, 'x'), [otherFile(w, n) + '1-1']);
  w.pace = { run: 60, answer: 500 };
  crowded(w);
  work(w, 12);
  for (let n = 0; n < 3; n++) {
    let count = 0;
    // the chain has done with the issue already
    const restore = figmaSays(w, (method, path) => {
      if (/meta$/.test(path) && (count += 1) === 5) w.interrupt(() => w.changed(issue, { changed: ['summary'], old: { summary: issue.summary }, summary: 'Pay ' + n }));
      return null;
    });
    for (let m = 0; count < 5 && m < 20; m++) work(w, 1);
    restore();
    work(w, 1);
    is([count >= 5, names(w).includes('[A-1] Pay ' + n)], [true, true], 'time ' + n);
    work(w, 3);
  }
});

test('the app knows how many files all projects have, also when somebody removes some, and nothing is counted twice', (w) => {
  const all = together(w, 3, (n) => n + 2);
  const keys = filled(w, all);
  const sums = () => w.core.parse(w.app.extensionProperties.fdFiles);
  work(w, 12);
  is([sums().hour.sums.files, sums().hour.sums.projects, sums().part.sums.near], [9, 3, 0], 'files, projects, and nobody works on them');
  [0, 1, 2].forEach((n) => touch(w, keys[2][n]));
  work(w, 12);
  is([sums().part.sums.near, sums().part.sums.nearProjects], [3, 1], 'somebody works on three of them');
  // all designs of the second project are removed, and the first one gets a file of the third
  all[1].forEach((issue) => w.request(issue, 'backend/designs/unlink', { method: 'POST', body: { id: w.designs(issue).items[0].id } }));
  w.flush();
  says(w, all[0][0], ['https://www.figma.com/design/' + keys[2][0] + '/x?node-id=1-1']);
  work(w, 12);
  is([sums().hour.sums.files, sums().hour.sums.projects], [7, 2], 'each project counts its own files');
  // whoever has nothing to say anymore is forgotten after an hour or two
  all[2].forEach((issue) => { issue.isResolved = true; });
  work(w, 130);
  is([sums().hour.sums.files, sums().hour.before.files, sums().part.sums.near], [3, 3, 0]);
});

/** The time from a change in Figma until it is stored, in minutes: people change these files in turns, every so many seconds. seen: is the change there? */
function delays(w, minutes, every, change, seen) {
  const waits = [];
  let open = [];
  let next = w.now();
  let n = 0;
  const look = () => { open = open.filter((one) => { if (!seen(one)) return true; waits.push((w.now() - one.at) / MINUTE); return false; }); };
  const go = figmaSays(w, () => { look(); return null; });
  for (let m = 0; m < minutes; m++) {
    while (next < w.now() + MINUTE) {
      // the change comes in the middle of the minute
      const at = next;
      const one = { n, at };
      w.ahead += Math.max(at - w.now(), 0);
      change(one);
      open.push(one);
      n += 1;
      next = at + every * 1000;
    }
    work(w, 1);
    look();
  }
  go();
  return { waits: waits.sort((a, b) => a - b), open };
}

test('while people work on designs, a new status is in YouTrack after about a minute, and nobody has opened the issue', (w) => {
  const [issues] = together(w, 1, () => 5);
  const [keys] = filled(w, [issues]);
  work(w, 30);
  const state = {};
  const change = (one) => {
    one.i = one.n % 2;
    one.status = Math.floor(one.n / 2) % 2 ? '' : 'ready';
    touch(w, keys[one.i]).pages[0].children[0].devStatus = one.status ? READY : undefined;
    state[one.i] = one.n;
  };
  // the first change is found with the slower rhythm of files that nobody has touched for a day
  const { waits, open } = delays(w, 40, 210, change, (one) => state[one.i] !== one.n || w.designs(issues[one.i]).items[0].status === one.status);
  is([open.length <= 1, Math.max(...waits.slice(0, -1)) < 2.6], [true, true], 'minutes: ' + waits.map((one) => one.toFixed(1)));
});

[[40, 45, 5.5], [100, 25, 7]].forEach(([count, least, most]) => test('somebody works on one of ' + count + ' files, and it is checked more often than the others', (w) => {
  const [issues] = together(w, 1, () => count);
  const [keys] = filled(w, [issues]);
  work(w, 60);
  const asked = {};
  figmaSays(w, (method, path) => { const m = /files\/(\w+)\/meta$/.exec(path); if (m) (asked[m[1]] = asked[m[1]] || []).push(w.now()); return null; });
  work(w, 60, () => touch(w, keys[7]));
  const longest = keys.map((key) => { const at = asked[key] || [0]; return Math.max(...at.slice(1).map((time, i) => time - at[i])) / MINUTE; });
  const others = longest.filter((_, n) => n !== 7);
  is([asked[keys[7]].length >= least, Math.max(...others) < most], [true, true],
    `checks in an hour: ${asked[keys[7]].length}, longest time without one: ${longest[7].toFixed(1)}, the others: ${Math.max(...others).toFixed(1)}`);
}));

test('twenty files change all the time, and those that nobody touches keep their turn', (w) => {
  const [issues] = together(w, 1, () => 60);
  const [keys] = filled(w, [issues]);
  w.pace.answer = 900;
  work(w, 40);
  const asked = {};
  figmaSays(w, (method, path) => { const m = /files\/(\w+)\/meta$/.exec(path); if (m) (asked[m[1]] = asked[m[1]] || []).push(w.now()); return null; });
  const from = w.now();
  for (let m = 0; m < 60; m++) {
    [m % 20, (m + 7) % 20].forEach((n) => touch(w, keys[n]));
    work(w, 1);
  }
  const longest = keys.slice(20).map((key) => { const at = [from].concat(asked[key] || [], w.now()); return Math.max(...at.slice(1).map((time, i) => time - at[i])) / MINUTE; });
  is(Math.max(...longest) < 13, true, 'longest time without a check: ' + longest.map(Math.round));
});

test('more turns for one project take no time from the others', (w) => {
  const all = together(w, 30, () => 6);
  const keys = filled(w, all);
  work(w, 60);
  const gaps = (minutes, each) => {
    const at = {};
    const restore = figmaSays(w, (method, path) => { const m = /files\/(\w+)\/meta$/.exec(path); if (m) (at[m[1]] = at[m[1]] || []).push(w.now()); return null; });
    const from = w.now();
    for (let m = 0; m < minutes; m++) { if (each) each(m); work(w, 1); }
    restore();
    return Math.max(...keys.slice(1).flat().map((key) => { const times = [from].concat(at[key] || [], w.now()); return Math.max(...times.slice(1).map((time, i) => time - times[i])); })) / MINUTE;
  };
  const before = gaps(40);
  // somebody works on all files of the first project
  const after = gaps(40, (m) => touch(w, keys[0][m % 6]));
  is(after <= before + 3, true, `longest time without a check: ${before.toFixed(1)} before, ${after.toFixed(1)} now`);
});

test('Figma has refused one of the requests that it limits most: for some minutes each file gets one in five minutes, and the others go on as before', (w) => {
  const [issues] = together(w, 1, () => 4);
  const [keys] = filled(w, [issues]);
  const count = () => { const asked = { cheap: 0, limited: 0 }; figmaSays(w, (method, path) => { if (path.includes(keys[0]) && method === 'GET') asked[isLimited(path) ? 'limited' : 'cheap'] += 1; return null; }); return asked; };
  work(w, 30, () => touch(w, keys[0]));
  const before = count();
  work(w, 10, () => touch(w, keys[0]));
  let refused = 0;
  figmaSays(w, (method, path) => (!refused && isLimited(path) && (refused += 1) ? LIMIT : null));
  while (!refused) { touch(w, keys[0]); work(w, 1); }
  work(w, 2);
  const after = count();
  work(w, 7, () => touch(w, keys[0]));
  is([before.limited > 8, after.limited <= 2 * 2, after.cheap >= 3], [true, true, true], show([before, after]));
  const later_ = count();
  work(w, 30, () => touch(w, keys[0]));
  is([later_.limited > 20, later_.cheap > 24], [true, true], show(later_));
});

/** Nobody answers for Figma: the package for 2025.3 waits 15 seconds each time. Returns how often somebody has asked, and ends it. */
function silent(w) {
  let count = 0;
  const restore = figmaSays(w, () => { count += 1; if (OLD) w.ahead += 15000; throw new Error('connect timed out'); });
  return () => { restore(); return count; };
}

test('Figma does not answer for an hour: only a few projects try, and when it is back all designs are checked soon', (w) => {
  const all = together(w, 40, () => 3);
  const keys = filled(w, all).flat();
  work(w, 60);
  const back = silent(w);
  w.stopped = 0;
  work(w, 60);
  const tried = back();
  is([tried > 5, tried < 240, w.stopped], [true, true, 0], 'requests in an hour without an answer: ' + tried);
  const asked = askedFrom(w);
  let minutes = 0;
  while (keys.some((key) => !asked.includes(key)) && minutes < 60) { work(w, 1); minutes += 1; }
  is(minutes <= 16, true, 'minutes until every file is checked: ' + minutes);
  // no file has to wait because nobody has answered for it: it was not about the file
  is(all.filter(([{ project }]) => /"w":[1-9]\d{12}/.test(show({ ...project.extensionProperties }))).length, 0, 'projects with a file that waits');
});

test('Figma answers again, and all projects check their designs in the next two minutes, also when each of them has only one minute of five', (w) => {
  const keys = filled(w, together(w, 10, () => 1)).flat();
  crowded(w);
  work(w, 20);
  for (let n = 0; n < 3; n++) {
    const back = silent(w);
    work(w, 30 + n);
    back();
    const asked = askedFrom(w);
    for (let minutes = 0; !asked.length && minutes < 10; minutes++) work(w, 1);
    work(w, 2);
    is(keys.filter((key) => !asked.includes(key)).length, 0, 'files without a check, time ' + n);
  }
});

[['5xx', () => ({ code: 503, body: { err: 'x' } }), 5], ['nothing', () => { throw new Error('Read timed out'); }, 15000]].forEach(([what, says_, ms]) => test('two files for which Figma always answers ' + what + ' do not stop the checks of the others, in no project', (w) => {
    const all = together(w, 6, () => 5);
    const keys = filled(w, all);
    const bad = [keys[1][2], keys[4][0]];
    work(w, 30);
    figmaSays(w, (method, path) => { if (!bad.some((key) => path.includes(key))) return null; if (OLD) w.ahead += ms; return says_(); });
    work(w, 20);
    const asked = askedFrom(w);
    work(w, 60);
    const count = (key) => asked.filter((one) => one === key).length;
    const good = keys.flat().filter((key) => !bad.includes(key)).map(count);
    is([Math.min(...good) >= 8, Math.max(...bad.map(count)) <= 8, w.stopped || 0], [true, true, 0], `checks in an hour: ${good}, and ${bad.map(count)} of the two`);
  }));

// ------------------------------------------------------------------ people, services and projects leave something to the others

test('what is new in Figma has more requests than looks at files that have not changed, when many people open issues', (w) => {
  const issues = Array.from({ length: 12 }, (_, n) => { const issue = w.addIssue('A-' + n, 'x'); says(w, issue, [otherFile(w, n) + '1-1']); return issue; });
  checksFor(w, 1);
  w.ahead += 10 * MINUTE;
  nextMinute(w);
  issues.slice(6).forEach((issue) => touch(w, w.designs(issue).items[0].key));
  const all = issues.map((issue) => opened(w, issue));
  is(all.slice(0, 6), ['meta nodes', 'meta nodes', 'meta nodes', 'meta nodes', 'meta', 'meta'], 'nothing has changed');
  is(all.slice(6), ['meta nodes images', 'meta', 'meta', 'meta', 'meta', 'meta'], 'all have a new version');
  nextMinute(w);
  is(opened(w, issues[7]), 'meta nodes images', 'a minute later');
});

test('issues that are only still open leave the requests to people who open one', (w) => {
  const issues = Array.from({ length: 20 }, (_, n) => { const issue = w.addIssue('A-' + n, 'x'); says(w, issue, [otherFile(w, n) + '1-1']); return issue; });
  checksFor(w, 1);
  w.ahead += 10 * MINUTE;
  nextMinute(w);
  const still = issues.slice(0, 14).map((issue) => askedIn(w, () => post(w, issue, 'refresh', { idle: true })));
  is([still.filter((one) => one === 'meta nodes').length, still.filter((one) => one === 'meta').length], [2, 3], still.join());
  is(issues.slice(14, 17).map((issue) => opened(w, issue)), ['meta nodes', 'meta nodes', 'meta'], 'people who open an issue in the same minute');
  touch(w, w.designs(issues[17]).items[0].key);
  is(opened(w, issues[17]), 'meta nodes images', 'and what has changed in Figma');
});

test('somebody opens an issue with many files, and others see the newest state of theirs all the same', (w) => {
  const [big, ...others] = Array.from({ length: 4 }, (_, n) => w.addIssue('A-' + n, 'x'));
  says(w, big, Array.from({ length: 12 }, (_, n) => otherFile(w, n) + '1-1'));
  others.forEach((issue, n) => says(w, issue, [otherFile(w, 20 + n) + '1-1']));
  checksFor(w, 1);
  w.ahead += 10 * MINUTE;
  const asked = askedFrom(w);
  for (let n = 0; n < 4; n++) {
    nextMinute(w);
    post(w, big, 'refresh', {});
    if (n < 3) is(opened(w, others[n]), 'meta nodes', 'minute ' + n);
  }
  const mine = asked.filter((key) => Number(key.slice(-2)) < 20);
  is([mine.length, new Set(mine).size], [20, 12], 'the files that were checked longest ago come first, so all of them have their turn');
});

if (!OLD) test('fifteen people open an issue in the same second, and Figma refuses nothing', (w) => {
  const issues = Array.from({ length: 15 }, (_, n) => { const issue = w.addIssue('A-' + n, 'x'); says(w, issue, [otherFile(w, n) + '1-1']); return issue; });
  checksFor(w, 1);
  w.ahead += 10 * MINUTE;
  nextMinute(w);
  issues.forEach((issue) => touch(w, w.designs(issue).items[0].key));
  w.pace = { run: 20, answer: 400 };
  w.turns = true;
  w.figma.log.length = 0;
  const { flush } = w;
  w.flush = () => {};
  issues.forEach((issue) => w.request(issue, 'backend/designs/refresh', { method: 'POST', body: {} }));
  w.flush = flush;
  w.engine.work(w.now() + 30000);
  is([w.figma.log.filter(({ path }) => /meta$/.test(path)).length, limited(w)], [15, 6]);
});

test('Figma fails once when it is asked for the frames of a file, and whoever opens the issue some minutes later sees the new status', (w) => {
  const issue = linked(w);
  checksFor(w, 1);
  let failed = 0;
  touch(w);
  const restore = figmaSays(w, (method, path) => (!failed && isLimited(path) && (failed += 1) ? { code: 503, body: { status: 503, err: 'x' } } : null));
  work(w, 6);
  restore();
  touch(w);
  frameOf(w).devStatus = READY;
  is([failed, w.designs(issue).items[0].status], [1, '']);
  w.ahead += 6 * MINUTE;
  opened(w, issue);
  is(w.designs(issue).items[0].status, 'ready');
});

/** For how many minutes was a file not checked meanwhile? The longest time for each of these lists of keys. */
function withoutCheck(w, lists, act) {
  const [last, longest, from] = [{}, {}, w.now()];
  const seen = (key) => { longest[key] = Math.max(longest[key] || 0, w.now() - (last[key] || from)); last[key] = w.now(); };
  const restore = figmaSays(w, (method, path) => { if (/meta$/.test(path)) seen(path.split('/')[3]); });
  act();
  restore();
  return lists.map((keys) => { keys.forEach(seen); return Math.round(Math.max(...keys.map((key) => longest[key])) / MINUTE); });
}

/** All of these issues have had a file for days: its name, its picture and its version are known. Returns the keys, for each project. */
function settled(w, all) {
  const keys = filled(w, all);
  all.forEach((issues, p) => issues.forEach((issue, i) => {
    const key = keys[p][i];
    const { name, version, touched } = file(w, key);
    const [at, changed] = [w.now() - (i % 5) * MINUTE, Date.parse(touched)];
    const store = w.designs(issue);
    Object.assign(store.items[0], { title: 'f', file: name, type: 'FRAME', at: changed, thumb: 'https://x/1.png', thumbAt: at, w: 100, version, checked: at, nodeAt: at });
    store.events = [];
    w.keep(issue, store);
    issue.fields['Design status'] = { name: 'Linked' };
    noteCheck(w, issue.project, key, { c: at, n: at, i: at, v: version, m: changed });
  }));
  return keys;
}
/** What the rule has noted about a file, see checks.js. */
function noteCheck(w, project, key, values) {
  const [kept, part] = [project.extensionProperties, 'fdChecks' + key.charCodeAt(key.length - 1) % 10];
  const checks = JSON.parse(kept[part] || '{}');
  kept[part] = JSON.stringify({ ...checks, [key]: { ...checks[key], ...values } });
}

test('there are more files than all projects can check in five minutes: those with a dozen do not keep a large one waiting for hours', (w) => {
  const all = together(w, 41, (n) => (n ? 12 : 200));
  w.pace = { run: 15, search: 6, answer: 450 };
  const keys = settled(w, all);
  work(w, 20);
  const [large, ...small] = withoutCheck(w, keys, () => work(w, 80));
  is([large <= 40, Math.max(...small) <= 20], [true, true], `longest time without a check: ${large} minutes, in the other projects ${Math.max(...small)}`);
});

test('people change forty files all the time, and another one has waited for its picture for half an hour: it has its turn', (w) => {
  const [[key, ...busy]] = settled(w, together(w, 1, () => 41));
  const people = (minutes) => { for (let n = 0; n < minutes; n++) { busy.forEach((one) => { touch(w, one); }); work(w, 1); } };
  people(30);
  noteCheck(w, w.project, key, { c: 1, n: w.now() - 30 * MINUTE, m: w.now() - 40 * MINUTE });
  const asked = askedFrom(w);
  people(40);
  const count = asked.filter((one) => one === key).length;
  is(count > 0, true, count + ' checks of the file in 40 minutes');
});

test('a project with very many files next to many small ones is checked again and again', (w) => {
  const all = together(w, 31, (n) => (n ? 1 : 260));
  w.pace = { run: 20, answer: 400 };
  const keys = filled(w, all);
  // two hours later all of them have their names and pictures. Until then nobody keeps the others waiting
  const asked = askedFrom(w);
  work(w, 90);
  asked.length = 0;
  work(w, 30);
  is(asked.length > 25 * 30, true, 'checks in half an hour: ' + asked.length);
  const [large, small] = withoutCheck(w, [keys[0], keys.slice(1).flat()], () => work(w, 60));
  // with 290 files, a small project in which nobody changes anything has one turn in ten minutes
  is([large <= 12, small <= 12], [true, true], `longest time without a check: ${large} minutes, in the small projects ${small}`);
});

test('people work in a project with very many files next to 80 small ones in which nobody changes anything: all of its files have their turn', (w) => {
  const all = together(w, 81, (n) => (n ? 1 : 160));
  w.pace = { run: 15, answer: 450 };
  const keys = filled(w, all);
  const people = (minutes) => {
    for (let n = 0; n < minutes; n++) {
      touch(w, keys[0][7]);
      if (n % 10 === 0) touch(w, keys[0][20 + n / 10]);
      work(w, 1);
    }
  };
  // after two hours all of them have their names and pictures
  people(130);
  const [large, small] = withoutCheck(w, [keys[0], keys.slice(1).flat()], () => people(40));
  is([large <= 12, small <= 12], [true, true], `longest time without a check: ${large} minutes, in the small projects ${small}`);
});

test('somebody works on one of many files, and it comes first also when there are so many projects that each has only one turn in five minutes', (w) => {
  const [issues] = together(w, 1, () => 40);
  const [keys] = filled(w, [issues]);
  work(w, 40);
  for (const key of [keys[30], keys[7]]) {
    touch(w, key);
    // the next turn finds out that somebody works on it, and needs another minute for all the files
    for (let minutes = 0, asked = [1]; minutes < 6 || asked.length; minutes++) {
      crowded(w);
      asked = askedFrom(w);
      work(w, 1);
    }
    crowded(w);
    const asked = askedFrom(w);
    work(w, 6);
    is([asked.length > 20, asked.indexOf(key) >= 0 && asked.indexOf(key) < 4], [true, true], show(asked.map((one) => Number(one.slice(-2)))));
  }
});

test('an entry that has to go does not wait for the day on which the clock of the server was', (w) => {
  const issue = linked(w);
  work(w, 20);
  is(names(w).length, 1);
  const restore = figmaSays(w, (method) => (method === 'DELETE' ? { code: 500, body: { status: 500 } } : null));
  clockAhead(w, 30 * 24, () => { post(w, issue, 'unlink', { id: KEY + '/5:3' }); work(w, 7); });
  restore();
  work(w, 24 * 60);
  is(names(w), []);
});

[['answers every message with an error', () => ({ code: 502, body: { error: { code: 'NoResponse' } } })],
  ['takes too long for every message', () => { throw new Error('Read timed out'); }]].forEach(([what, fails]) => test('the workflow of one project ' + what + ', and the messages of the others arrive as fast as before', (w) => {
  Object.assign(w.settings, channels);
  const projects = together(w, 5, () => 1).map(([{ project }]) => project);
  // the same host: all workflows of a company have it
  projects[0].settings = { teamsAddress: TEAMS.replace(/workflows\/\w+/, 'workflows/broken') };
  projects.forEach((project) => w.request(project, 'backend/project/rules', { method: 'POST', body: { when: 'linked', do: 'teams' } }));
  const arrived = {};
  w.channel = (message) => {
    if (message.isProbe) return null;
    if (message.url.includes('broken')) return fails();
    arrived[/[A-Z]\w*-\d+/.exec(show(message.body))[0]] = w.now();
    return null;
  };
  const linked_ = [];
  const link = (project, n) => { const issue = w.addIssue(project.key + '-' + n, 'x', { project }); says(w, issue, [SHOP]); return [issue.id, w.now()]; };
  for (let n = 0; n < 12; n++) {
    for (let i = 0; i < 4; i++) link(projects[0], 100 + n * 4 + i);
    projects.slice(1).forEach((project) => linked_.push(link(project, 100 + n)));
    work(w, 10);
  }
  work(w, 30);
  const waits = linked_.map(([id, at]) => (arrived[id] ? Math.round((arrived[id] - at) / MINUTE) : 'never'));
  // the first four come while the app still finds out how long the answers take
  is(waits.slice(4).filter((minutes) => !(minutes <= 2)), [], show(waits));
}));

[['slack', 90], ['slack', 420], ['teams', 90], ['teams', 420]].forEach(([service, minutes]) => test('for ' + minutes + ' minutes something in between answers that ' + service + ' is not there: nothing is given up, and everything arrives once', (w) => {
  Object.assign(w.settings, channels);
  rule(w, { when: 'linked', do: service, channel: '#design' });
  const arrived = [];
  let isAway = true;
  w.channel = (message) => { if (isAway) return { code: 503, body: '<html>Service Unavailable</html>' }; if (!message.isProbe) arrived.push(/A-\d+/.exec(show(message.body))[0]); return null; };
  for (let n = 1; n < 4; n++) says(w, w.addIssue('A-' + n, 'x'), [SHOP]);
  w.minutes(minutes);
  isAway = false;
  w.minutes(8);
  is([arrived.sort(), problems(w), w.messages.length <= 6], [['A-1', 'A-2', 'A-3'], [''], true], w.messages.length + ' messages');
}));

/** Somebody renames the frame. In how many minutes does the issue show it? */
function minutesUntil(w, issue, name) {
  touch(w);
  frameOf(w).name = name;
  let minutes = 0;
  for (; w.designs(issue).items[0].title !== name && minutes < 60; minutes++) work(w, 1);
  return minutes;
}

/** In how many of these minutes does Figma get a request? */
function minutesWith(w, minutes) {
  const asked = askedFrom(w);
  let count = 0;
  for (let n = 0; n < minutes; n++) { asked.length = 0; work(w, 1); count += asked.length > 0 ? 1 : 0; }
  return count;
}

test('a small quiet project next to hundreds of files: Figma refuses to change the entry of an issue that fewer people may see, and gets it again soon', (w) => {
  const issue = linked(w);
  file(w, KEY).touched = new Date(w.now() - 5 * 60 * MINUTE).toISOString();
  const live = (until, most) => { let n = 0; for (; n < most && !until(); n++) { crowded(w, 1500); work(w, 1); } return n; };
  live(() => false, 40);
  const waits = [0, 1, 2, 3].map((n) => {
    live(() => false, 21 + n);
    w.changed(issue, { permittedGroups: new issue.tags.constructor(), changed: ['summary'] });
    live(() => /Pay with a card/.test(names(w).join()), 40);
    let refused = 0;
    const restore = figmaSays(w, (method, path) => { if (/dev_resources/.test(path) && method !== 'GET') { refused += 1; return { code: 500, body: { status: 500 } }; } return null; });
    w.changed(issue, withGroup(issue, 'Board'));
    live(() => refused > 0, 5);
    restore();
    return [refused, live(() => !/Pay with a card/.test(names(w).join()), 60)];
  });
  is(waits.filter(([refused, minutes]) => refused !== 1 || minutes > 7), [], 'refused, and minutes until the summary was gone: ' + show(waits));
});

test('hundreds of files in all projects, Figma refuses the entry of an issue that fewer people may see, and somebody changes another issue soon after that', (w) => {
  const issue = linked(w);
  const other = w.addIssue('A-2', 'Other');
  says(w, other, [SITE + '?node-id=1-2']);
  const waits = [0, 1, 2, 3].map((n) => {
    Object.keys(w.figma.files).forEach((key) => { file(w, key).touched = new Date(w.now() - 5 * 60 * MINUTE).toISOString(); });
    crowded(w, 1500);
    work(w, 61 + n * 7);
    const restore = figmaSays(w, (method, path) => (/dev_resources/.test(path) && method !== 'GET' ? { code: 500, body: { status: 500 } } : null));
    w.changed(issue, withGroup(issue, 'Board'));
    work(w, 2);
    restore();
    w.changed(other, { changed: ['summary'], old: { summary: other.summary }, summary: 'Other ' + n });
    let waited = 2;
    for (; !names(w).includes('[A-1]') && waited < 60; waited++) work(w, 1);
    w.changed(issue, { permittedGroups: new issue.tags.constructor(), changed: ['summary'] });
    work(w, 5);
    return waited;
  });
  is(waits.filter((minutes) => minutes > 12), [], 'minutes until the summary was gone: ' + waits);
});

test('one project with two hundred files next to forty with a dozen each, all of them new: its files get their names and pictures, too', (w) => {
  const all = together(w, 41, (n) => (n ? 12 : 200));
  w.pace = { run: 15, answer: 450 };
  const keys = filled(w, all);
  work(w, 5 * 60);
  const open = all.flat().filter((issue) => { const [item] = w.designs(issue).items; return !item.title || !item.thumb; }).length;
  const [large, small] = withoutCheck(w, [keys[0], keys.slice(1).flat()], () => work(w, 60));
  is([open, large <= 30, small <= 30], [0, true, true], `${open} without a name or a picture after five hours, longest time without a check: ${large} minutes, in the small projects ${small}`);
});

test('with hundreds of files in all projects, a project without a change leaves out turns, and one with a change does not', (w) => {
  const issue = linked(w);
  file(w, KEY).touched = new Date(w.now() - 5 * 60 * MINUTE).toISOString();
  crowded(w, 900);
  work(w, 30);
  // each of them has one turn in 25 minutes, or in 15 when Figma answers in the same run
  const without = minutesWith(w, 75);
  const waited = minutesUntil(w, issue, 'New');
  work(w, 1);
  const more = minutesWith(w, 25);
  is([without >= 2 && without <= 7, waited <= 26, more >= 5], [true, true, true], `${without} turns in 75 minutes, a change after ${waited}, and then ${more} turns in 25`);
});

test('with hundreds of files in all projects, a small quiet project misses its round, because YouTrack restarts, and has its turn in the next one', (w) => {
  linked(w);
  file(w, KEY).touched = new Date(w.now() - 5 * 60 * MINUTE).toISOString();
  crowded(w, 900);
  work(w, 30);
  const asked = askedFrom(w);
  for (let n = 0; !asked.length && n < 30; n++) work(w, 1);
  // the next turn of the project would be 25 minutes later, or 15 when Figma answers in the same run
  const next = OLD ? 15 : 25;
  asked.length = 0;
  work(w, next - 3);
  is(asked, [], 'not earlier');
  w.ahead += 6 * MINUTE;
  let minutes = next + 3;
  for (; !asked.length && minutes < 80; minutes++) work(w, 1);
  is(minutes <= next + 6, true, minutes + ' minutes after its last turn');
});

test('with hundreds of files in all projects, those of a quiet project with more than ten leave out rounds, too, and one with a change does not', (w) => {
  const [keys] = settled(w, together(w, 1, () => 12));
  const longest = (minutes) => withoutCheck(w, keys.map((key) => [key]), () => { for (let n = 0; n < minutes; n++) { crowded(w, 900); work(w, 1); } });
  longest(20);
  const quiet = longest(60);
  is(quiet.every((minutes) => minutes > 9 && minutes <= 21), true, 'longest time without a check: ' + quiet);
  touch(w, keys[5]);
  longest(17);
  const [changed] = longest(30).splice(5, 1);
  is(changed <= 6, true, 'and of the file with a change: ' + changed);
});

test('a project without a change leaves out turns, and somebody opens an issue and finds one: from then on the rule checks it as often as before', (w) => {
  const issue = linked(w);
  file(w, KEY).touched = new Date(w.now() - 5 * 60 * MINUTE).toISOString();
  crowded(w, 900);
  work(w, 31);
  touch(w);
  opened(w, issue);
  const waits = [1, 2, 3].map((n) => { work(w, 1); return minutesUntil(w, issue, 'New ' + n); });
  is(waits.filter((minutes) => minutes > 6), [], 'minutes until the next changes are known: ' + waits);
});

if (OLD) test('hundreds of files, and Figma answers fast: never more than 80 requests in a minute, and each file has its turn', (w) => {
  const all = together(w, 3, () => 110);
  w.pace = { run: 30, answer: 200 };
  const keys = filled(w, all).flat();
  work(w, 60);
  const [sent, last] = [{}, {}];
  figmaSays(w, (method, path) => {
    const minute = Math.floor(w.now() / MINUTE);
    sent[minute] = (sent[minute] || 0) + 1;
    if (/meta$/.test(path)) last[path.split('/')[3]] = w.now();
  });
  const from = w.now();
  work(w, 30);
  const longest = Math.round(Math.max(...keys.map((key) => w.now() - (last[key] || from))) / MINUTE);
  is([Math.max(...Object.values(sent)) <= 80, longest <= 11], [true, true], `most requests in a minute: ${Math.max(...Object.values(sent))}, longest time without a check: ${longest} minutes`);
});

test('a frame is gone in Figma, the rule has not had its turn yet, and somebody comes back to the issue again and again: one request each time', (w) => {
  const issue = w.addIssue('A-1', 'x');
  says(w, issue, [SHOP + '?node-id=5-3', SHOP + '?node-id=5-4']);
  checksFor(w, 1);
  file(w).pages[0].children = file(w).pages[0].children.filter((node) => node.id !== '5:4');
  touch(w);
  w.ahead += 10 * MINUTE;
  nextMinute(w);
  visit(w, issue);
  is(w.designs(issue).items.map((item) => item.err), ['', 'notFound']);
  const rounds = Array.from({ length: 6 }, () => { w.ahead += 25000; return askedIn(w, () => visit(w, issue)).split(' ').filter((one) => one === 'meta').length; });
  is(rounds, [1, 1, 1, 1, 1, 1]);
});

if (params.has('days')) {
  tests.length = 0;
  const first = Number(params.get('day') || 1);
  for (let day = first; day < first + Number(params.get('days')); day++) {
    test('random day ' + day, (w) => {
      const history = [];
      const wrong = randomDay(w, day, OLD, (text) => history.push(text));
      if (params.has('trace')) window.history_ = history;
      is(wrong, []);
    });
  }
}

const results = [];
// ?part=0/2 is the first half of them: every second test
const [part, parts] = (params.get('part') || '0/1').split('/').map(Number);
for (const [name, check] of tests.filter(([one], n) => one.includes(params.get('only') || '') && n % parts === part)) {
  const started = performance.now();
  try {
    const w = await createWorld(location.origin, OLD);
    // every run at the same time of the hour, or later by some minutes, because the app gives every project and every file its own turn
    w.ahead += (60 - Math.floor(w.now() / MINUTE) % 60 + Number(params.get('phase') || 0)) * MINUTE;
    await check(w);
    results.push({ name, ok: true });
  } catch (e) {
    results.push({ name, ok: false, error: e.message, stack: String(e.stack).split('\n').slice(1, 4).join(' ') });
  }
  results[results.length - 1].ms = Math.round(performance.now() - started);
}
document.body.textContent = results.map((r) => (r.ok ? 'ok   ' : 'FAIL ') + r.name + (r.ok ? '' : ': ' + r.error)).join('\n');
window.results = results;
